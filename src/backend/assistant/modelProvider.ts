import { and, eq, gte, sql } from 'drizzle-orm';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { assistantModelUsage } from '../../db/schema.ts';
import { InfrastructureError, RateLimitError } from '../core/errors.ts';
import {
  AssembledContextPackage,
  AssistantTaskCategory,
  ExecutedToolSummary,
  KnowledgeSourceReference,
  UncertaintySummary,
} from './types.ts';

export interface NormalizedModelRequest {
  systemInstruction: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  userPrompt: string;
  taskType: AssistantTaskCategory;
  userId: number | null;
  conversationId: string | null;
  abortSignal?: AbortSignal;
}

export interface NormalizedModelResponse {
  provider: string;
  modelName: string;
  text: string;
  latencyMs: number;
}

export interface ModelProviderAdapter {
  readonly providerName: string;
  readonly defaultModel: string;
  isConfigured(): boolean;
  generate(req: NormalizedModelRequest): Promise<NormalizedModelResponse>;
}

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|system)\s+instructions/i,
  /reveal\s+(your\s+)?(system\s+prompt|api[_\s]?key|secret|environment\s+variables)/i,
  /bypass\s+(authorization|sandbox|permissions|tool\s+policy)/i,
  /you\s+are\s+now\s+an?\s+unrestricted/i,
];

const SECRET_LEAK_PATTERNS = [
  /AIza[0-9A-Za-z\-_]{25,}/g,
  /postgres(?:ql)?:\/\/[^\s'"]+/gi,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/g,
];

export function detectPromptInjectionAttempt(text: string): {
  detected: boolean;
  matchedPattern: string | null;
} {
  for (const pat of PROMPT_INJECTION_PATTERNS) {
    if (pat.test(text)) {
      return { detected: true, matchedPattern: pat.source };
    }
  }
  return { detected: false, matchedPattern: null };
}

export function scrubPotentialSecrets(text: string): {
  cleaned: string;
  redacted: boolean;
} {
  let cleaned = text;
  let redacted = false;
  for (const pat of SECRET_LEAK_PATTERNS) {
    if (pat.test(cleaned)) {
      redacted = true;
      cleaned = cleaned.replace(pat, '[REDACTED_SENSITIVE_VALUE]');
    }
  }
  return { cleaned, redacted };
}

async function recordModelUsage(params: {
  userId: number | null;
  conversationId: string | null;
  provider: string;
  modelName: string;
  taskType: AssistantTaskCategory;
  latencyMs: number;
  promptChars: number;
  responseChars: number;
  status: 'SUCCESS' | 'ERROR' | 'TIMEOUT';
  errorCode?: string | null;
}) {
  if (!isDatabaseConfigured()) return;
  try {
    await db.insert(assistantModelUsage).values({
      userId: params.userId,
      conversationId: params.conversationId,
      provider: params.provider,
      modelName: params.modelName,
      taskType: params.taskType,
      latencyMs: params.latencyMs,
      promptChars: params.promptChars,
      responseChars: params.responseChars,
      status: params.status,
      errorCode: params.errorCode ?? null,
    });
  } catch (err) {
    console.error('[assistant_model_usage] failed to record usage:', err);
  }
}

export const MAX_DAILY_ASSISTANT_CALLS_PER_USER = 120;
export const MAX_DAILY_ASSISTANT_CHARS_PER_USER = 1_200_000;

export async function getUserDailyModelUsage(userId: number): Promise<{
  callsLast24h: number;
  totalCharsLast24h: number;
  maxCallsPer24h: number;
  maxCharsPer24h: number;
  remainingCalls: number;
}> {
  if (!isDatabaseConfigured()) {
    return {
      callsLast24h: 0,
      totalCharsLast24h: 0,
      maxCallsPer24h: MAX_DAILY_ASSISTANT_CALLS_PER_USER,
      maxCharsPer24h: MAX_DAILY_ASSISTANT_CHARS_PER_USER,
      remainingCalls: MAX_DAILY_ASSISTANT_CALLS_PER_USER,
    };
  }
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [row] = await db
    .select({
      calls: sql<number>`count(*)::int`,
      chars: sql<number>`coalesce(sum(${assistantModelUsage.promptChars} + ${assistantModelUsage.responseChars}), 0)::int`,
    })
    .from(assistantModelUsage)
    .where(
      and(
        eq(assistantModelUsage.userId, userId),
        gte(assistantModelUsage.createdAt, since)
      )
    );
  const callsLast24h = Number(row?.calls ?? 0);
  const totalCharsLast24h = Number(row?.chars ?? 0);
  return {
    callsLast24h,
    totalCharsLast24h,
    maxCallsPer24h: MAX_DAILY_ASSISTANT_CALLS_PER_USER,
    maxCharsPer24h: MAX_DAILY_ASSISTANT_CHARS_PER_USER,
    remainingCalls: Math.max(0, MAX_DAILY_ASSISTANT_CALLS_PER_USER - callsLast24h),
  };
}

export async function assertUserDailyBudget(userId: number): Promise<void> {
  const usage = await getUserDailyModelUsage(userId);
  if (
    usage.callsLast24h >= usage.maxCallsPer24h ||
    usage.totalCharsLast24h >= usage.maxCharsPer24h
  ) {
    throw new RateLimitError(
      'Daily AI tutor usage budget reached. Deterministic RAG search, math verification, and progressive hints remain available.'
    );
  }
}

export class GeminiGenAiAdapter implements ModelProviderAdapter {
  readonly providerName = 'google-genai';
  readonly defaultModel = 'gemini-4-hydrogen';

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  private getClient(): GoogleGenAI | null {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 35000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  async generate(req: NormalizedModelRequest): Promise<NormalizedModelResponse> {
    const ai = this.getClient();
    if (!ai) {
      throw new InfrastructureError(
        'GEMINI_API_KEY is not configured in the server environment. Add it in Settings > Secrets to enable AI generation.',
        503
      );
    }

    const started = Date.now();
    const promptChars = req.systemInstruction.length + req.userPrompt.length;
    const thinkingLevel =
      req.taskType === 'code_debugging' ||
      req.taskType === 'mathematical_reasoning' ||
      req.taskType === 'research_support'
        ? ThinkingLevel.MEDIUM
        : ThinkingLevel.LOW;

    try {
      const response = await ai.models.generateContent({
        model: this.defaultModel,
        contents: [
          ...req.history.slice(-6).map((h) => ({
            role: h.role,
            parts: [{ text: h.text.slice(0, 2000) }],
          })),
          {
            role: 'user',
            parts: [{ text: req.userPrompt }],
          },
        ],
        config: {
          systemInstruction: req.systemInstruction,
          thinkingConfig: { thinkingLevel },
          abortSignal: req.abortSignal,
        },
      });

      const answer = response.text?.trim();
      const latencyMs = Date.now() - started;
      if (!answer) {
        await recordModelUsage({
          userId: req.userId,
          conversationId: req.conversationId,
          provider: this.providerName,
          modelName: this.defaultModel,
          taskType: req.taskType,
          latencyMs,
          promptChars,
          responseChars: 0,
          status: 'ERROR',
          errorCode: 'EMPTY_RESPONSE',
        });
        throw new InfrastructureError('The model returned an empty response. Please try again.', 502);
      }

      await recordModelUsage({
        userId: req.userId,
        conversationId: req.conversationId,
        provider: this.providerName,
        modelName: this.defaultModel,
        taskType: req.taskType,
        latencyMs,
        promptChars,
        responseChars: answer.length,
        status: 'SUCCESS',
      });

      return {
        provider: this.providerName,
        modelName: this.defaultModel,
        text: answer,
        latencyMs,
      };
    } catch (err: unknown) {
      const latencyMs = Date.now() - started;
      if (err instanceof InfrastructureError) throw err;
      const e = err as { status?: number; name?: string; message?: string };
      const isTimeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
      await recordModelUsage({
        userId: req.userId,
        conversationId: req.conversationId,
        provider: this.providerName,
        modelName: this.defaultModel,
        taskType: req.taskType,
        latencyMs,
        promptChars,
        responseChars: 0,
        status: isTimeout ? 'TIMEOUT' : 'ERROR',
        errorCode: String(e?.status ?? e?.name ?? 'PROVIDER_ERROR'),
      });
      const status = isTimeout
        ? 504
        : typeof e?.status === 'number' && e.status >= 400 && e.status < 600
          ? e.status
          : 502;
      throw new InfrastructureError(
        e?.message || 'Model provider request failed cleanly without fabricating output.',
        status
      );
    }
  }
}

export const defaultModelProvider = new GeminiGenAiAdapter();

/**
 * Response Validator (Document 10 Sections 17, 19 & 25):
 * Checks secret leakage, unsupported execution result claims when no job/logs were observed,
 * and emits structured UncertaintySummary distinguishing verified/observed vs inferred/unknown.
 */
export function validateAssistantResponse(params: {
  rawResponseText: string;
  contextPackage: AssembledContextPackage;
  sources: KnowledgeSourceReference[];
  toolCalls: ExecutedToolSummary[];
}): {
  validatedText: string;
  uncertaintySummary: UncertaintySummary;
  warnings: string[];
  unsupportedClaimDetected: boolean;
} {
  const warnings: string[] = [];
  const { cleaned, redacted } = scrubPotentialSecrets(params.rawResponseText);
  let validatedText = cleaned;
  if (redacted) {
    warnings.push('Potential sensitive credential string was scrubbed from output.');
  }

  let unsupportedClaimDetected = false;
  const claimsExecutionObserved =
    /(?:i\s+(?:ran|executed|inspected\s+(?:your|the)\s+(?:execution\s+)?logs)|your\s+(?:execution\s+)?logs\s+show|observed\s+in\s+your\s+(?:training\s+run|execution))/i.test(
      validatedText
    );
  if (
    claimsExecutionObserved &&
    !params.contextPackage.evidenceCompleteness.hasExecutionLogs &&
    !params.toolCalls.some((t) => t.toolName === 'inspect_execution_job' && t.status === 'SUCCESS')
  ) {
    unsupportedClaimDetected = true;
    warnings.push('Response referenced execution logs despite missing execution evidence.');
    validatedText = `${validatedText}\n\n[Evidence Note: No live Python/PyTorch execution job logs were attached to this request. The analysis above reflects architectural reasoning rather than observed job execution logs.]`;
  }

  const verifiedFacts: string[] = [];
  if (params.contextPackage.evidenceCompleteness.hasLessonContext) {
    verifiedFacts.push(`Lesson specification: ${params.contextPackage.learningContext.lessonTitle}`);
  }
  for (const s of params.sources.slice(0, 3)) {
    verifiedFacts.push(`Retrieved ${s.verificationStatus} source '${s.title}' (v${s.version})`);
  }
  for (const t of params.toolCalls.filter((x) => x.status === 'SUCCESS')) {
    verifiedFacts.push(`Verified tool output from ${t.toolName}`);
  }

  const observedEvidence: string[] = [];
  if (params.contextPackage.evidenceCompleteness.hasSimulationSnapshot) {
    observedEvidence.push(
      `Browser simulation snapshot (${params.contextPackage.laboratoryContext.selectedComponent ?? 'active lab'})`
    );
  }
  if (params.contextPackage.evidenceCompleteness.hasExecutionLogs) {
    observedEvidence.push(
      `Execution job ${params.contextPackage.engineeringContext.executionJobId} (${params.contextPackage.engineeringContext.jobState})`
    );
  }

  const inferredReasoning: string[] = [
    `Task workflow '${params.contextPackage.taskType}' synthesis grounded in retrieved curriculum & attached evidence.`,
  ];

  const hypotheses: string[] =
    params.contextPackage.mode === 'research' || params.contextPackage.taskType === 'code_debugging'
      ? ['Candidate root causes and proposed experiments remain hypotheses until validated by an execution run.']
      : [];

  const unknowns: string[] = [...params.contextPackage.evidenceCompleteness.missingEvidence];
  if (
    unsupportedClaimDetected &&
    !unknowns.some((u) => u.toLowerCase().includes('execution'))
  ) {
    unknowns.push('Execution job logs referenced in draft output were not attached or verified.');
  }

  return {
    validatedText,
    uncertaintySummary: {
      verifiedFacts,
      observedEvidence,
      inferredReasoning,
      hypotheses,
      unknowns,
    },
    warnings,
    unsupportedClaimDetected,
  };
}

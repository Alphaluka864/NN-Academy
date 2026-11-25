import crypto from 'crypto';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { assistantToolCalls } from '../../db/schema.ts';
import { UserRecord } from '../../db/users.ts';
import { ForbiddenError, ValidationError } from '../core/errors.ts';
import { observability } from '../core/observability.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import { listAssessments } from '../modules/assessment.ts';
import { getDatasetVersionById, getModelById } from '../modules/engineering.ts';
import { addNotebookEntry } from '../modules/laboratory.ts';
import { getLearnerCompetencies, getLessonDetail } from '../modules/learning.ts';
import { addHypothesisToProject } from '../modules/research.ts';
import { computeAuthoritativeForwardPass } from '../modules/simulation.ts';
import { knowledgeBase } from './knowledgeBase.ts';
import { ExecutedToolSummary } from './types.ts';

export interface ToolInvocationRequest {
  toolName: string;
  input: Record<string, unknown>;
  requester: UserRecord | null;
  conversationId?: string | null;
  messageId?: string | null;
  confirmWrite?: boolean;
  correlationId?: string;
  jobManager?: ExecutionJobManager;
}

interface ToolDefinition {
  category:
    | 'curriculum'
    | 'mathematics'
    | 'simulation'
    | 'execution'
    | 'dataset'
    | 'model'
    | 'assessment'
    | 'progress'
    | 'research';
  operationType: 'READ' | 'WRITE';
  requiresAuth: boolean;
}

const TOOL_REGISTRY: Record<string, ToolDefinition> = {
  get_lesson_curriculum: { category: 'curriculum', operationType: 'READ', requiresAuth: false },
  search_knowledge_base: { category: 'curriculum', operationType: 'READ', requiresAuth: false },
  verify_neural_math: { category: 'mathematics', operationType: 'READ', requiresAuth: false },
  run_simulation_forward_pass: { category: 'simulation', operationType: 'READ', requiresAuth: false },
  inspect_execution_job: { category: 'execution', operationType: 'READ', requiresAuth: true },
  get_dataset_metadata: { category: 'dataset', operationType: 'READ', requiresAuth: true },
  get_model_metadata: { category: 'model', operationType: 'READ', requiresAuth: true },
  get_assessment_summary: { category: 'assessment', operationType: 'READ', requiresAuth: true },
  get_learner_competencies: { category: 'progress', operationType: 'READ', requiresAuth: true },
  create_research_hypothesis: { category: 'research', operationType: 'WRITE', requiresAuth: true },
  record_notebook_entry: { category: 'research', operationType: 'WRITE', requiresAuth: true },
};

const fallbackToolAuditLog: Array<ExecutedToolSummary & { userId: number | null; createdAt: string }> = [];

function evaluateActivationNumeric(fn: string, z: number): { value: number; analyticalDerivative: number } {
  switch (fn) {
    case 'sigmoid': {
      const s = 1 / (1 + Math.exp(-z));
      return { value: s, analyticalDerivative: s * (1 - s) };
    }
    case 'tanh': {
      const t = Math.tanh(z);
      return { value: t, analyticalDerivative: 1 - t * t };
    }
    case 'relu':
      return { value: Math.max(0, z), analyticalDerivative: z > 0 ? 1 : 0 };
    case 'leaky_relu':
      return { value: z >= 0 ? z : 0.1 * z, analyticalDerivative: z >= 0 ? 1 : 0.1 };
    case 'linear':
    default:
      return { value: z, analyticalDerivative: 1 };
  }
}

export function verifyNeuralMathExpression(input: Record<string, unknown>): Record<string, unknown> {
  const op = typeof input.operation === 'string' ? input.operation : 'activation_derivative';
  if (op === 'dot_product' || op === 'neuron_z') {
    const x = Array.isArray(input.x) ? input.x.map(Number) : [];
    const w = Array.isArray(input.w) ? input.w.map(Number) : [];
    const b = Number(input.b ?? 0);
    if (x.length === 0 || x.length !== w.length || !x.every(Number.isFinite) || !w.every(Number.isFinite) || !Number.isFinite(b)) {
      throw new ValidationError('Invalid vectors x, w, or scalar b for neuron_z verification.');
    }
    const dot = x.reduce((acc, xi, idx) => acc + xi * w[idx], 0);
    const z = dot + b;
    const activation = typeof input.activation === 'string' ? input.activation : 'sigmoid';
    const act = evaluateActivationNumeric(activation, z);
    return {
      source: 'deterministic_ts_math_verifier',
      operation: op,
      dotProduct: Number(dot.toFixed(8)),
      preActivationZ: Number(z.toFixed(8)),
      activation,
      outputA: Number(act.value.toFixed(8)),
      derivativeDaDz: Number(act.analyticalDerivative.toFixed(8)),
    };
  }

  // Default: verify activation derivative with central finite difference check
  const activation = typeof input.activation === 'string' ? input.activation : 'sigmoid';
  const z = Number(input.z ?? 0);
  if (!Number.isFinite(z)) {
    throw new ValidationError('Input scalar z must be finite.');
  }
  const eps = 1e-6;
  const fPlus = evaluateActivationNumeric(activation, z + eps).value;
  const fMinus = evaluateActivationNumeric(activation, z - eps).value;
  const fd = (fPlus - fMinus) / (2 * eps);
  const analytical = evaluateActivationNumeric(activation, z);
  return {
    source: 'deterministic_ts_math_verifier',
    operation: 'activation_derivative',
    activation,
    z,
    value: Number(analytical.value.toFixed(8)),
    analyticalDerivative: Number(analytical.analyticalDerivative.toFixed(8)),
    finiteDifferenceDerivative: Number(fd.toFixed(8)),
    absDiff: Number(Math.abs(analytical.analyticalDerivative - fd).toExponential(3)),
  };
}

async function persistToolCallRecord(params: {
  toolCallId: string;
  userId: number | null;
  conversationId?: string | null;
  messageId?: string | null;
  toolName: string;
  toolCategory: string;
  operationType: 'READ' | 'WRITE';
  authorized: boolean;
  inputJson: Record<string, unknown>;
  outputSummaryJson: Record<string, unknown>;
  latencyMs: number;
  status: 'SUCCESS' | 'DENIED' | 'FAILED';
  correlationId?: string;
}) {
  if (isDatabaseConfigured()) {
    try {
      await db.insert(assistantToolCalls).values({
        id: params.toolCallId,
        userId: params.userId,
        conversationId: params.conversationId ?? null,
        messageId: params.messageId ?? null,
        toolName: params.toolName,
        toolCategory: params.toolCategory,
        operationType: params.operationType,
        authorized: params.authorized,
        inputJson: params.inputJson,
        outputSummaryJson: params.outputSummaryJson,
        latencyMs: params.latencyMs,
        status: params.status,
      });
    } catch (err) {
      console.error('[assistant_tool_calls] write warning:', err);
    }
  } else {
    fallbackToolAuditLog.unshift({
      toolCallId: params.toolCallId,
      toolName: params.toolName,
      toolCategory: params.toolCategory,
      operationType: params.operationType,
      authorized: params.authorized,
      status: params.status,
      latencyMs: params.latencyMs,
      summary: params.outputSummaryJson,
      userId: params.userId,
      createdAt: new Date().toISOString(),
    });
  }

  await observability.recordAuditEvent({
    userId: params.userId,
    correlationId: params.correlationId ?? 'assistant-gateway',
    action: `ASSISTANT_TOOL_${params.toolName.toUpperCase()}`,
    resourceType: 'assistant_tool',
    resourceId: params.toolCallId,
    outcome: params.status === 'DENIED' ? 'DENIED' : params.status === 'FAILED' ? 'ERROR' : 'SUCCESS',
    metadata: {
      toolCategory: params.toolCategory,
      operationType: params.operationType,
      authorized: params.authorized,
    },
  });
}

export async function invokeControlledTool(req: ToolInvocationRequest): Promise<{
  audit: ExecutedToolSummary;
  result: Record<string, unknown>;
}> {
  const started = Date.now();
  const toolCallId = crypto.randomUUID();

  // Explicitly block direct Python execution bypass attempts per Document 10 Section 12.4
  if (req.toolName === 'execute_python_direct' || req.toolName === 'run_shell') {
    await persistToolCallRecord({
      toolCallId,
      userId: req.requester?.id ?? null,
      conversationId: req.conversationId,
      messageId: req.messageId,
      toolName: req.toolName,
      toolCategory: 'execution',
      operationType: 'WRITE',
      authorized: false,
      inputJson: req.input,
      outputSummaryJson: { deniedReason: 'Direct execution bypassed Document 09 sandbox.' },
      latencyMs: Date.now() - started,
      status: 'DENIED',
      correlationId: req.correlationId,
    });
    throw new ForbiddenError(
      'Direct Python or shell execution inside the AI orchestrator is forbidden. Submit jobs via /api/v1/execution-jobs.'
    );
  }

  const def = TOOL_REGISTRY[req.toolName];
  if (!def) {
    await persistToolCallRecord({
      toolCallId,
      userId: req.requester?.id ?? null,
      conversationId: req.conversationId,
      messageId: req.messageId,
      toolName: req.toolName,
      toolCategory: 'unknown',
      operationType: 'READ',
      authorized: false,
      inputJson: req.input,
      outputSummaryJson: { deniedReason: 'Unregistered tool.' },
      latencyMs: Date.now() - started,
      status: 'DENIED',
      correlationId: req.correlationId,
    });
    throw new ForbiddenError(`Tool '${req.toolName}' is not registered in the controlled Tool Gateway.`);
  }

  if (def.requiresAuth && !req.requester) {
    await persistToolCallRecord({
      toolCallId,
      userId: null,
      conversationId: req.conversationId,
      messageId: req.messageId,
      toolName: req.toolName,
      toolCategory: def.category,
      operationType: def.operationType,
      authorized: false,
      inputJson: req.input,
      outputSummaryJson: { deniedReason: 'Authentication required.' },
      latencyMs: Date.now() - started,
      status: 'DENIED',
      correlationId: req.correlationId,
    });
    throw new ForbiddenError(`Authentication required to invoke '${req.toolName}'.`);
  }

  if (def.operationType === 'WRITE' && !req.confirmWrite) {
    await persistToolCallRecord({
      toolCallId,
      userId: req.requester?.id ?? null,
      conversationId: req.conversationId,
      messageId: req.messageId,
      toolName: req.toolName,
      toolCategory: def.category,
      operationType: def.operationType,
      authorized: false,
      inputJson: req.input,
      outputSummaryJson: { deniedReason: 'Write confirmation required.' },
      latencyMs: Date.now() - started,
      status: 'DENIED',
      correlationId: req.correlationId,
    });
    throw new ForbiddenError(
      `Write tool '${req.toolName}' requires explicit user confirmation (confirmWrite: true).`
    );
  }

  try {
    let result: Record<string, unknown> = {};

    switch (req.toolName) {
      case 'get_lesson_curriculum': {
        const lessonId = String(req.input.lessonId ?? '');
        const detail = getLessonDetail(lessonId);
        result = {
          lessonId: detail.id,
          title: detail.title,
          levelNumber: detail.levelNumber,
          objectives: detail.sections.objectives,
          equation: detail.sections.mathematicalFoundations.equation,
          labId: detail.labId,
        };
        break;
      }
      case 'search_knowledge_base': {
        const query = String(req.input.query ?? '');
        const refs = await knowledgeBase.search({
          query,
          authenticated: Boolean(req.requester),
          preferredLessonId:
            typeof req.input.lessonId === 'string' ? req.input.lessonId : null,
          topK: Number(req.input.topK ?? 4),
        });
        result = { query, references: refs };
        break;
      }
      case 'verify_neural_math': {
        result = verifyNeuralMathExpression(req.input);
        break;
      }
      case 'run_simulation_forward_pass': {
        const sim = computeAuthoritativeForwardPass(
          req.input as unknown as Parameters<typeof computeAuthoritativeForwardPass>[0]
        );
        result = {
          ...sim,
          executionEnvironment: sim.executionEnvironment || 'BROWSER JS SIMULATION ENGINE',
        };
        break;
      }
      case 'inspect_execution_job': {
        const jobId = String(req.input.jobId ?? '');
        if (!req.jobManager) {
          throw new ValidationError('Execution job manager not attached to Tool Gateway.');
        }
        const bundle = await req.jobManager.getJobResult(
          jobId,
          req.requester!.id,
          req.requester!.role
        );
        result = {
          jobId: bundle.job.jobId,
          state: bundle.job.state,
          errorCategory: bundle.job.errorCategory,
          errorSummary: bundle.job.errorSummary,
          executionMetrics: bundle.job.executionMetrics,
          stdout: bundle.result?.stdout?.slice(0, 1200) ?? '',
          stderr: bundle.result?.stderr?.slice(0, 1200) ?? '',
        };
        break;
      }
      case 'get_dataset_metadata': {
        const versionId = String(req.input.datasetVersionId ?? '');
        const version = await getDatasetVersionById(req.requester ?? undefined, versionId);
        result = { version };
        break;
      }
      case 'get_model_metadata': {
        const modelId = String(req.input.modelId ?? '');
        if (!modelId) {
          throw new ValidationError('modelId is required.');
        }
        const model = await getModelById(req.requester!, modelId);
        result = { model };
        break;
      }
      case 'get_assessment_summary': {
        const items = await listAssessments(req.requester!, 20);
        result = {
          totalAssessments: items.length,
          passedCount: items.filter((a) => a.passed).length,
          recentAssessments: items.slice(0, 10),
        };
        break;
      }
      case 'get_learner_competencies': {
        const competencies = await getLearnerCompetencies(req.requester!);
        result = { competencies };
        break;
      }
      case 'create_research_hypothesis': {
        const projectId = String(req.input.researchProjectId ?? '');
        const statement = String(req.input.statement ?? '');
        const experimentDesign = String(req.input.experimentDesign ?? '');
        if (!projectId || !statement || !experimentDesign) {
          throw new ValidationError('researchProjectId, statement, and experimentDesign are required.');
        }
        const hyp = await addHypothesisToProject(req.requester!, projectId, {
          statement,
          experimentDesign,
          verdict: 'OPEN',
        });
        result = { hypothesis: hyp };
        break;
      }
      case 'record_notebook_entry': {
        const notebookId = String(req.input.notebookId ?? '');
        const title = String(req.input.title ?? '');
        const entryType = String(req.input.entryType ?? 'OBSERVATION') as Parameters<
          typeof addNotebookEntry
        >[2]['entryType'];
        const content = (req.input.content as Record<string, unknown>) ?? {};
        const entry = await addNotebookEntry(req.requester!, notebookId, {
          entryType,
          title,
          content,
        });
        result = { entry };
        break;
      }
    }

    const latencyMs = Date.now() - started;
    const summaryKeys = Object.keys(result).slice(0, 6);
    await persistToolCallRecord({
      toolCallId,
      userId: req.requester?.id ?? null,
      conversationId: req.conversationId,
      messageId: req.messageId,
      toolName: req.toolName,
      toolCategory: def.category,
      operationType: def.operationType,
      authorized: true,
      inputJson: req.input,
      outputSummaryJson: { keys: summaryKeys },
      latencyMs,
      status: 'SUCCESS',
      correlationId: req.correlationId,
    });

    return {
      audit: {
        toolCallId,
        toolName: req.toolName,
        toolCategory: def.category,
        operationType: def.operationType,
        authorized: true,
        status: 'SUCCESS',
        latencyMs,
        summary: { keys: summaryKeys },
      },
      result,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isForbidden = err instanceof ForbiddenError;
    await persistToolCallRecord({
      toolCallId,
      userId: req.requester?.id ?? null,
      conversationId: req.conversationId,
      messageId: req.messageId,
      toolName: req.toolName,
      toolCategory: def.category,
      operationType: def.operationType,
      authorized: !isForbidden,
      inputJson: req.input,
      outputSummaryJson: { error: err instanceof Error ? err.message.slice(0, 200) : 'Tool failed' },
      latencyMs,
      status: isForbidden ? 'DENIED' : 'FAILED',
      correlationId: req.correlationId,
    });
    throw err;
  }
}

export function listSupportedToolsMetadata() {
  return Object.entries(TOOL_REGISTRY).map(([name, meta]) => ({
    toolName: name,
    category: meta.category,
    operationType: meta.operationType,
    requiresAuth: meta.requiresAuth,
  }));
}

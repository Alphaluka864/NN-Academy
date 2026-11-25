import { UserRecord } from '../../db/users.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import { generateGroundedTutorTurn } from '../assistant/service.ts';
import { AssistantMode, ExplanationDepth } from '../assistant/types.ts';

export * from '../assistant/types.ts';
export * from '../assistant/knowledgeBase.ts';
export * from '../assistant/contextEngine.ts';
export * from '../assistant/taskRouter.ts';
export * from '../assistant/toolGateway.ts';
export * from '../assistant/modelProvider.ts';
export * from '../assistant/evaluator.ts';
export * from '../assistant/service.ts';

export interface AssistantRequestInput {
  question: string;
  mode?: string;
  explanationDepth?: ExplanationDepth;
  levelTitle?: string;
  lessonId?: string;
  lessonTitle?: string;
  selectedComponent?: string;
  executionJobId?: string;
  experimentId?: string;
  researchProjectId?: string;
  simulationSnapshot?: Record<string, unknown> | null;
  history?: Array<{ role?: string; text?: string }>;
  requester?: UserRecord | null;
  jobManager?: ExecutionJobManager;
  correlationId?: string;
  abortSignal?: AbortSignal;
}

function mapLegacyMode(mode?: string): AssistantMode {
  if (mode === 'guided_experiment' || mode === 'guided') return 'guided_experiment';
  if (mode === 'engineering' || mode === 'debug') return 'engineering';
  if (mode === 'research') return 'research';
  return 'learning';
}

export async function generateContextualTutorReply(input: AssistantRequestInput): Promise<{
  answer: string;
  taskType: string;
  sourceReferences: unknown[];
  uncertaintySummary: unknown;
  warnings: string[];
}> {
  const mappedMode = mapLegacyMode(input.mode);
  const depth: ExplanationDepth = input.explanationDepth ?? 'intermediate';
  const normalizedHistory = Array.isArray(input.history)
    ? input.history.slice(-6).map((item) => ({
        role: (item.role === 'model' || item.role === 'assistant' ? 'model' : 'user') as
          | 'user'
          | 'model',
        text: String(item.text ?? '').slice(0, 2000),
      }))
    : [];

  const turn = await generateGroundedTutorTurn({
    requester: input.requester ?? null,
    conversationId: null,
    message: input.question,
    mode: mappedMode,
    explanationDepth: depth,
    context: {
      lessonId: input.lessonId ?? null,
      selectedComponent: input.selectedComponent ?? null,
      executionJobId: input.executionJobId ?? null,
      experimentId: input.experimentId ?? null,
      researchProjectId: input.researchProjectId ?? null,
      simulationSnapshot: input.simulationSnapshot ?? null,
    },
    history: normalizedHistory,
    jobManager: input.jobManager,
    correlationId: input.correlationId,
    abortSignal: input.abortSignal,
  });

  return {
    answer: turn.answer,
    taskType: turn.taskType,
    sourceReferences: turn.sources,
    uncertaintySummary: turn.uncertaintySummary,
    warnings: turn.warnings,
  };
}

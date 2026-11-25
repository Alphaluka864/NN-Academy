export type AssistantMode = 'learning' | 'guided_experiment' | 'engineering' | 'research';

export type ExplanationDepth = 'beginner' | 'intermediate' | 'advanced' | 'research';

export type AssistantTaskCategory =
  | 'concept_explanation'
  | 'mathematical_reasoning'
  | 'code_explanation'
  | 'code_debugging'
  | 'architecture_design'
  | 'experiment_guidance'
  | 'result_interpretation'
  | 'assessment'
  | 'research_support'
  | 'learning_recommendation';

export type UncertaintyTag = 'verified' | 'observed' | 'inferred' | 'hypothesis' | 'unknown';

export interface KnowledgeSourceReference {
  documentId: string;
  slug: string;
  title: string;
  sourceType: 'curriculum_lesson' | 'glossary' | 'architecture_doc' | 'code_example' | 'research_ref';
  version: number;
  verificationStatus: 'VERIFIED' | 'REVIEW' | 'EXTERNAL';
  chunkIndex: number;
  heading: string;
  excerpt: string;
  relevanceScore: number;
}

export interface ContextRequestInput {
  courseId?: string | null;
  lessonId?: string | null;
  labId?: string | null;
  experimentId?: string | null;
  executionJobId?: string | null;
  researchProjectId?: string | null;
  datasetVersionId?: string | null;
  selectedComponent?: string | null;
  codeSnippet?: string | null;
  simulationSnapshot?: Record<string, unknown> | null;
}

export interface AssembledContextPackage {
  requestId: string;
  taskType: AssistantTaskCategory;
  mode: AssistantMode;
  explanationDepth: ExplanationDepth;
  learningContext: {
    courseId: string;
    courseTitle: string;
    levelNumber?: number;
    levelTitle?: string;
    lessonId?: string;
    lessonTitle?: string;
    objectives?: string[];
    equation?: string;
    labId?: string;
  };
  learnerContext: {
    authenticated: boolean;
    userId: number | null;
    demonstratedCompetencies: Array<{
      conceptSlug: string;
      competencyLevel: string;
      evidenceCount: number;
    }>;
    recentAssessmentCount: number;
    activeRecommendationsCount: number;
  };
  laboratoryContext: {
    labId?: string;
    selectedComponent?: string;
    simulationSnapshot?: Record<string, unknown> | null;
  };
  engineeringContext: {
    experimentId?: string;
    experimentTitle?: string;
    executionJobId?: string;
    jobState?: string;
    datasetId?: string;
    datasetVersionId?: string;
    stdoutExcerpt?: string;
    stderrExcerpt?: string;
    errorCategory?: string | null;
    errorSummary?: string | null;
    executionMetrics?: Record<string, unknown> | null;
    codeSnippetExcerpt?: string;
  };
  researchContext: {
    researchProjectId?: string;
    title?: string;
    researchQuestion?: string;
    hypothesesCount?: number;
    hypothesesSummaries?: string[];
  };
  evidenceCompleteness: {
    hasLessonContext: boolean;
    hasCompetencyHistory: boolean;
    hasSimulationSnapshot: boolean;
    hasExecutionLogs: boolean;
    hasResearchContext: boolean;
    missingEvidence: string[];
  };
}

export interface UncertaintySummary {
  verifiedFacts: string[];
  observedEvidence: string[];
  inferredReasoning: string[];
  hypotheses: string[];
  unknowns: string[];
}

export interface ExecutedToolSummary {
  toolCallId: string;
  toolName: string;
  toolCategory: string;
  operationType: 'READ' | 'WRITE';
  authorized: boolean;
  status: 'SUCCESS' | 'DENIED' | 'FAILED';
  latencyMs: number;
  summary: Record<string, unknown>;
}

export interface AssistantConversationDto {
  id: string;
  userId: number;
  mode: AssistantMode;
  explanationDepth: ExplanationDepth;
  courseId: string | null;
  lessonId: string | null;
  researchProjectId: string | null;
  title: string;
  contextSummary: Record<string, unknown>;
  retentionStatus: string;
  lastActivityAt: string;
  createdAt: string;
}

export interface AssistantMessageDto {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  taskType: AssistantTaskCategory | null;
  uncertaintySummary: UncertaintySummary;
  sourceReferences: KnowledgeSourceReference[];
  toolCallIds: string[];
  contextSnapshot: Record<string, unknown>;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED';
  createdAt: string;
}

export interface AssistantTaskDto {
  id: string;
  userId: number;
  conversationId: string | null;
  taskType: string;
  mode: AssistantMode;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  inputPayload: Record<string, unknown>;
  outputPayload: Record<string, unknown>;
  errorSummary: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface ProgressiveHintResult {
  level: 1 | 2 | 3 | 4 | 5;
  stageLabel: string;
  hintText: string;
  lessonId: string | null;
  labId: string | null;
  evidenceCategory: UncertaintyTag;
}

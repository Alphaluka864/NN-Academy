import { apiRequest, AuthFetchFn } from './client';

export type TutorOperatingMode = 'learning' | 'guided_experiment' | 'engineering' | 'research';
export type TutorExplanationDepth = 'beginner' | 'intermediate' | 'advanced' | 'research';

export interface TutorSourceRef {
  documentId: string;
  slug: string;
  title: string;
  sourceType: string;
  version: number;
  verificationStatus: 'VERIFIED' | 'REVIEW' | 'EXTERNAL';
  chunkIndex: number;
  heading: string;
  excerpt: string;
  relevanceScore: number;
}

export interface TutorUncertaintySummary {
  verifiedFacts: string[];
  observedEvidence: string[];
  inferredReasoning: string[];
  hypotheses: string[];
  unknowns: string[];
}

export interface TutorMessageRecord {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  taskType: string | null;
  uncertaintySummary: TutorUncertaintySummary;
  sourceReferences: TutorSourceRef[];
  status: string;
  createdAt: string;
}

export interface TutorConversationRecord {
  id: string;
  mode: TutorOperatingMode;
  explanationDepth: TutorExplanationDepth;
  lessonId: string | null;
  title: string;
  lastActivityAt: string;
}

export interface AdaptiveRecommendationItem {
  id: string;
  recommendationType: string;
  targetType: string;
  targetId: string;
  explanation: string;
  priority: number;
  status: string;
}

export async function createTutorConversation(
  authFetch: AuthFetchFn,
  input: {
    mode: TutorOperatingMode;
    explanationDepth: TutorExplanationDepth;
    lessonId?: string | null;
    title?: string;
  }
) {
  const res = await apiRequest<{ conversation: TutorConversationRecord }>(
    authFetch,
    '/api/v1/assistant/conversations',
    { method: 'POST', json: input }
  );
  return res.data.conversation;
}

export async function listTutorConversations(authFetch: AuthFetchFn) {
  const res = await apiRequest<{ conversations: TutorConversationRecord[] }>(
    authFetch,
    '/api/v1/assistant/conversations?limit=10'
  );
  return res.data.conversations;
}

export async function loadTutorConversationMessages(
  authFetch: AuthFetchFn,
  conversationId: string
) {
  const res = await apiRequest<{
    conversation: TutorConversationRecord;
    messages: TutorMessageRecord[];
  }>(authFetch, `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}`);
  return res.data;
}

export async function fetchTutorUsage(authFetch: AuthFetchFn) {
  const res = await apiRequest<{
    callsLast24h: number;
    totalCharsLast24h: number;
    maxCallsPer24h: number;
    remainingCalls: number;
  }>(authFetch, '/api/v1/assistant/usage');
  return res.data;
}

export async function sendTutorConversationMessage(
  authFetch: AuthFetchFn,
  conversationId: string,
  payload: {
    message: string;
    mode: TutorOperatingMode;
    explanationDepth: TutorExplanationDepth;
    context?: {
      lessonId?: string | null;
      labId?: string | null;
      selectedComponent?: string | null;
      executionJobId?: string | null;
      simulationSnapshot?: Record<string, unknown> | null;
    };
  }
) {
  const res = await apiRequest<{
    conversation: TutorConversationRecord;
    userMessage: TutorMessageRecord;
    assistantMessage: TutorMessageRecord;
    warnings: string[];
  }>(authFetch, `/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    json: payload,
  });
  return res.data;
}

export async function fetchTutorRecommendations(authFetch: AuthFetchFn) {
  const res = await apiRequest<{
    learnerSummary: {
      masteredLessonCount: number;
      competencyCount: number;
      gapsDetected: number;
    };
    recommendations: AdaptiveRecommendationItem[];
  }>(authFetch, '/api/v1/assistant/recommendations');
  return res.data;
}

export async function submitTutorStructuredTask(
  authFetch: AuthFetchFn,
  payload: {
    taskType:
      | 'progressive_hint'
      | 'problem_decomposition'
      | 'retrieval_check'
      | 'math_verify';
    mode: TutorOperatingMode;
    conversationId?: string | null;
    inputPayload: Record<string, unknown>;
    context?: Record<string, unknown>;
  }
) {
  const res = await apiRequest<{
    task: {
      id: string;
      taskType: string;
      status: string;
      outputPayload: Record<string, unknown>;
    };
  }>(authFetch, '/api/v1/assistant/tasks', { method: 'POST', json: payload });
  return res.data.task;
}

export async function searchAcademyKnowledge(authFetch: AuthFetchFn, query: string, lessonId?: string | null) {
  const qs = new URLSearchParams({ q: query });
  if (lessonId) qs.set('lessonId', lessonId);
  const res = await apiRequest<{ query: string; references: TutorSourceRef[] }>(
    authFetch,
    `/api/v1/assistant/knowledge/search?${qs.toString()}`
  );
  return res.data.references;
}

export async function sendTutorFeedback(
  authFetch: AuthFetchFn,
  payload: {
    conversationId?: string | null;
    messageId?: string | null;
    rating: 'HELPFUL' | 'UNHELPFUL' | 'INCORRECT';
    category?: string;
    comment?: string;
  }
) {
  const res = await apiRequest<{ feedback: Record<string, unknown> }>(
    authFetch,
    '/api/v1/assistant/feedback',
    { method: 'POST', json: payload }
  );
  return res.data.feedback;
}

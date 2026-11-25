import { AcademyProgressState } from '../types/academy';

export type AuthFetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface ApiEnvelopeMeta {
  request_id?: string | null;
  pagination?: {
    limit: number;
    next_cursor: string | null;
    has_more: boolean;
    total?: number;
  };
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: ApiEnvelopeMeta;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string | null;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown,
    requestId?: string | null
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function createIdempotencyKey(prefix = 'nna'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function apiRequest<T>(
  fetcher: AuthFetchFn,
  path: string,
  init?: RequestInit & { json?: unknown; idempotencyKey?: string; ifMatch?: string | number }
): Promise<ApiEnvelope<T>> {
  const headers = new Headers(init?.headers ?? {});
  if (init?.json !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (init?.idempotencyKey) {
    headers.set('Idempotency-Key', init.idempotencyKey);
  }
  if (init?.ifMatch !== undefined) {
    headers.set('If-Match', `"${String(init.ifMatch).replace(/^"+|"+$/g, '')}"`);
  }

  const resp = await fetcher(path, {
    ...init,
    headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });

  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!resp.ok) {
    const metaObj = parsed.meta as { request_id?: string | null } | undefined;
    throw new ApiClientError(
      resp.status,
      typeof parsed.code === 'string' ? parsed.code : 'API_ERROR',
      typeof parsed.error === 'string' ? parsed.error : `Request failed with status ${resp.status}`,
      parsed.details,
      metaObj?.request_id ?? (typeof parsed.correlationId === 'string' ? parsed.correlationId : null)
    );
  }

  if ('data' in parsed) {
    return parsed as unknown as ApiEnvelope<T>;
  }
  return { data: parsed as unknown as T };
}

export interface CloudExperimentRecord {
  id: string;
  labId: string;
  title: string;
  objective: string;
  hypothesis: string;
  executionType: string;
  datasetId: string;
  datasetVersion: string;
  codeSnapshot: string;
  seed: number;
  runtimeEnvironment: string;
  results: Record<string, unknown> | null;
  status: string;
  version?: number;
  createdAt: string;
}

export async function fetchCloudProgress(authFetch: AuthFetchFn): Promise<AcademyProgressState | null> {
  const resp = await authFetch('/api/v1/progress');
  if (!resp.ok) return null;
  const json = (await resp.json()) as {
    progress?: {
      lessons?: AcademyProgressState['lessons'];
      completedChallenges?: string[];
      researchReportsCount?: number;
      researchDossier?: AcademyProgressState['researchDossier'];
    };
  };
  if (!json.progress) return null;
  return {
    lessons: json.progress.lessons ?? {},
    completedChallenges: json.progress.completedChallenges ?? [],
    researchReportsCount: json.progress.researchReportsCount ?? 0,
    researchDossier: json.progress.researchDossier ?? [],
  };
}

export async function pushCloudProgress(
  authFetch: AuthFetchFn,
  progress: AcademyProgressState
): Promise<boolean> {
  const resp = await authFetch('/api/v1/progress', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lessons: progress.lessons,
      completedChallenges: progress.completedChallenges,
      researchReportsCount: progress.researchReportsCount,
      researchDossier: progress.researchDossier ?? [],
      labProgression: {},
      labNotebooks: {},
    }),
  });
  return resp.ok;
}

export async function saveCloudExperiment(
  authFetch: AuthFetchFn,
  payload: {
    labId: string;
    title: string;
    objective: string;
    hypothesis: string;
    datasetId: string;
    datasetVersion: string;
    codeSnapshot: string;
    seed: number;
    runtimeEnvironment: string;
    results: Record<string, unknown>;
    status: 'DRAFT' | 'COMPLETED' | 'FAILED';
  }
): Promise<CloudExperimentRecord | null> {
  const resp = await authFetch('/api/v1/experiments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      executionType: 'python_execution',
    }),
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as { experiment?: CloudExperimentRecord };
  return json.experiment ?? null;
}

export async function listCloudExperiments(
  authFetch: AuthFetchFn,
  labId?: string
): Promise<CloudExperimentRecord[]> {
  const qs = labId ? `?labId=${encodeURIComponent(labId)}` : '';
  const resp = await authFetch(`/api/v1/experiments${qs}`);
  if (!resp.ok) return [];
  const json = (await resp.json()) as { items?: CloudExperimentRecord[] };
  return json.items ?? [];
}

export async function downloadAuthorizedArtifact(
  authFetch: AuthFetchFn,
  artifactId: string,
  fallbackFilename: string
): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const resp = await authFetch(`/api/v1/artifacts/${encodeURIComponent(artifactId)}/download`);
  if (!resp.ok) return false;
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

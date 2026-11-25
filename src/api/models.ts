import { AuthFetchFn, apiRequest } from './client';

export async function getModelDetail(authFetch: AuthFetchFn, modelId: string) {
  const res = await apiRequest<{ model: Record<string, unknown> }>(
    authFetch,
    `/api/v1/models/${encodeURIComponent(modelId)}`
  );
  return res.data.model;
}

export async function getModelVersionDetail(authFetch: AuthFetchFn, versionId: string) {
  const res = await apiRequest<{ version: Record<string, unknown> }>(
    authFetch,
    `/api/v1/model-versions/${encodeURIComponent(versionId)}`
  );
  return res.data.version;
}

export async function createModelVersionEvaluation(
  authFetch: AuthFetchFn,
  versionId: string,
  payload: {
    datasetVersionId: string;
    evaluationMetrics: Record<string, unknown>;
    evaluationConfig?: Record<string, unknown>;
    executionJobId?: string | null;
  }
) {
  const res = await apiRequest<{ evaluation: Record<string, unknown> }>(
    authFetch,
    `/api/v1/model-versions/${encodeURIComponent(versionId)}/evaluations`,
    { method: 'POST', json: payload }
  );
  return res.data.evaluation;
}

import { AuthFetchFn, apiRequest } from './client';

export async function getResearchProjectDetail(authFetch: AuthFetchFn, projectId: string) {
  const res = await apiRequest<{ project: Record<string, unknown> }>(
    authFetch,
    `/api/v1/research/projects/${encodeURIComponent(projectId)}`
  );
  return res.data.project;
}

export async function updateResearchProjectDetail(
  authFetch: AuthFetchFn,
  projectId: string,
  patch: { title?: string; researchQuestion?: string; baselineSummary?: string; status?: string }
) {
  const res = await apiRequest<{ project: Record<string, unknown> }>(
    authFetch,
    `/api/v1/research/projects/${encodeURIComponent(projectId)}`,
    { method: 'PATCH', json: patch }
  );
  return res.data.project;
}

export async function listProjectQuestions(authFetch: AuthFetchFn, projectId: string) {
  const res = await apiRequest<Array<Record<string, unknown>>>(
    authFetch,
    `/api/v1/research/projects/${encodeURIComponent(projectId)}/questions`
  );
  return res.data;
}

export async function listProjectExperiments(authFetch: AuthFetchFn, projectId: string) {
  const res = await apiRequest<Array<Record<string, unknown>>>(
    authFetch,
    `/api/v1/research/projects/${encodeURIComponent(projectId)}/experiments`
  );
  return res.data;
}

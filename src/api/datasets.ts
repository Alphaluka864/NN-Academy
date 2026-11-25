import { AuthFetchFn, apiRequest } from './client';

export async function getDatasetDetail(datasetId: string, fetcher: AuthFetchFn = fetch) {
  const res = await apiRequest<{ dataset: Record<string, unknown> }>(
    fetcher,
    `/api/v1/datasets/${encodeURIComponent(datasetId)}`
  );
  return res.data.dataset;
}

export async function validateDatasetVersion(authFetch: AuthFetchFn, versionId: string) {
  const res = await apiRequest<Record<string, unknown>>(
    authFetch,
    `/api/v1/dataset-versions/${encodeURIComponent(versionId)}/validate`,
    { method: 'POST' }
  );
  return res.data;
}

export async function getDatasetVersionStats(versionId: string, fetcher: AuthFetchFn = fetch) {
  const res = await apiRequest<Record<string, unknown>>(
    fetcher,
    `/api/v1/dataset-versions/${encodeURIComponent(versionId)}/statistics`
  );
  return res.data;
}

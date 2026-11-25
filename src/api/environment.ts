import { ApiClientError, AuthFetchFn, apiRequest } from './client';
import {
  Document19RunbookOverview,
  EnvironmentPreflightReport,
  LiveEnvironmentStatusReport,
} from '../types/academy';

export async function fetchEnvironmentRunbook(
  fetcher: AuthFetchFn
): Promise<Document19RunbookOverview> {
  const res = await apiRequest<{ runbook: Document19RunbookOverview }>(
    fetcher,
    '/api/v1/environment/runbook'
  );
  return res.data.runbook;
}

export async function fetchLiveEnvironmentStatus(
  fetcher: AuthFetchFn
): Promise<LiveEnvironmentStatusReport> {
  const res = await apiRequest<{ status: LiveEnvironmentStatusReport }>(
    fetcher,
    '/api/v1/environment/status'
  );
  return res.data.status;
}

export async function triggerEnvironmentPreflightVerification(
  fetcher: AuthFetchFn
): Promise<EnvironmentPreflightReport> {
  const res = await apiRequest<{ preflight: EnvironmentPreflightReport }>(
    fetcher,
    '/api/v1/environment/verify',
    { method: 'POST' }
  );
  return res.data.preflight;
}

export function isEnvironmentForbiddenError(err: unknown): boolean {
  return err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403);
}

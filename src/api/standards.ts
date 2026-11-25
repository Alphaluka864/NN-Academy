import { ApiClientError, AuthFetchFn, apiRequest } from './client';
import {
  Document18StandardsOverview,
  RepositoryStandardsAuditReport,
} from '../types/academy';

export async function fetchStandardsOverview(
  fetcher: AuthFetchFn
): Promise<Document18StandardsOverview> {
  const res = await apiRequest<{ overview: Document18StandardsOverview }>(
    fetcher,
    '/api/v1/standards/overview'
  );
  return res.data.overview;
}

export async function runRepositoryStandardsAudit(
  fetcher: AuthFetchFn
): Promise<RepositoryStandardsAuditReport> {
  const res = await apiRequest<{ report: RepositoryStandardsAuditReport }>(
    fetcher,
    '/api/v1/standards/audit',
    { method: 'POST' }
  );
  return res.data.report;
}

export function isStandardsForbiddenError(err: unknown): boolean {
  return err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403);
}

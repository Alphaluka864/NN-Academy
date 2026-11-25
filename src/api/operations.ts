import { ApiClientError, AuthFetchFn, apiRequest } from './client';
import {
  DeploymentArchitectureOverview,
  LiveOperationsTelemetrySnapshot,
  OperationsSmokeCheckReport,
} from '../types/academy';

export async function fetchOperationsArchitecture(
  fetcher: AuthFetchFn
): Promise<DeploymentArchitectureOverview> {
  const res = await apiRequest<{ architecture: DeploymentArchitectureOverview }>(
    fetcher,
    '/api/v1/operations/architecture'
  );
  return res.data.architecture;
}

export async function fetchOperationsTelemetry(
  fetcher: AuthFetchFn
): Promise<LiveOperationsTelemetrySnapshot> {
  const res = await apiRequest<{ telemetry: LiveOperationsTelemetrySnapshot }>(
    fetcher,
    '/api/v1/operations/telemetry'
  );
  return res.data.telemetry;
}

export async function runOperationsSmokeCheck(
  fetcher: AuthFetchFn
): Promise<OperationsSmokeCheckReport> {
  const res = await apiRequest<{ smokeReport: OperationsSmokeCheckReport }>(
    fetcher,
    '/api/v1/operations/smoke-check',
    { method: 'POST' }
  );
  return res.data.smokeReport;
}

export function isOperationsForbiddenError(err: unknown): boolean {
  return err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403);
}

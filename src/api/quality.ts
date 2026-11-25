import { ApiClientError, AuthFetchFn, apiRequest } from './client';
import { QualityStrategyOverview, ReleaseReadinessReport } from '../types/academy';

export interface AuditedQualityVerificationResult {
  readiness: ReleaseReadinessReport;
  aiRetrievalBenchmark: {
    k: number;
    caseCount: number;
    precisionAtK: number;
    recallAtK: number;
    mrr: number;
    sourceCoverage: number;
  };
  verifiedBy: {
    userId: number;
    role: string;
  };
}

export async function fetchQualityStrategy(fetcher: AuthFetchFn): Promise<QualityStrategyOverview> {
  const res = await apiRequest<{ strategy: QualityStrategyOverview }>(
    fetcher,
    '/api/v1/quality/strategy'
  );
  return res.data.strategy;
}

export async function fetchReleaseReadiness(fetcher: AuthFetchFn): Promise<ReleaseReadinessReport> {
  const res = await apiRequest<{ readiness: ReleaseReadinessReport }>(
    fetcher,
    '/api/v1/quality/readiness'
  );
  return res.data.readiness;
}

export async function runQualityVerificationGate(
  fetcher: AuthFetchFn
): Promise<AuditedQualityVerificationResult> {
  const res = await apiRequest<AuditedQualityVerificationResult>(fetcher, '/api/v1/quality/verify', {
    method: 'POST',
  });
  return res.data;
}

export function isQualityForbiddenError(err: unknown): boolean {
  return err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403);
}

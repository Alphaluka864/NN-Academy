import { ApiClientError, AuthFetchFn, apiRequest } from './client';
import {
  CoreMvpLoopVerificationReport,
  DeliveryPlanOverview,
  LiveDeliveryReadinessReport,
} from '../types/academy';

export async function fetchDeliveryPlan(fetcher: AuthFetchFn): Promise<DeliveryPlanOverview> {
  const res = await apiRequest<{ plan: DeliveryPlanOverview }>(fetcher, '/api/v1/delivery/plan');
  return res.data.plan;
}

export async function fetchDeliveryReadiness(
  fetcher: AuthFetchFn
): Promise<LiveDeliveryReadinessReport> {
  const res = await apiRequest<{ readiness: LiveDeliveryReadinessReport }>(
    fetcher,
    '/api/v1/delivery/readiness'
  );
  return res.data.readiness;
}

export async function triggerCoreMvpLoopVerification(
  fetcher: AuthFetchFn
): Promise<CoreMvpLoopVerificationReport> {
  const res = await apiRequest<{ loopReport: CoreMvpLoopVerificationReport }>(
    fetcher,
    '/api/v1/delivery/verify-loop',
    { method: 'POST' }
  );
  return res.data.loopReport;
}

export function isDeliveryForbiddenError(err: unknown): boolean {
  return err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403);
}

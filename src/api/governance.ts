import { ApiClientError, AuthFetchFn, apiRequest } from './client';
import {
  Document20GovernanceOverview,
  FeatureProposalEvaluationInput,
  FeatureProposalEvaluationReport,
  LiveProductGovernanceReport,
  ReleaseApprovalVerificationReport,
  ReleaseChannelName,
} from '../types/academy';

export async function fetchGovernanceOverview(
  fetcher: AuthFetchFn
): Promise<Document20GovernanceOverview> {
  const res = await apiRequest<{ overview: Document20GovernanceOverview }>(
    fetcher,
    '/api/v1/governance/overview'
  );
  return res.data.overview;
}

export async function fetchLiveProductGovernance(
  fetcher: AuthFetchFn
): Promise<LiveProductGovernanceReport> {
  const res = await apiRequest<{ status: LiveProductGovernanceReport }>(
    fetcher,
    '/api/v1/governance/status'
  );
  return res.data.status;
}

export async function evaluateFeatureProposalViaApi(
  fetcher: AuthFetchFn,
  input: FeatureProposalEvaluationInput
): Promise<FeatureProposalEvaluationReport> {
  const res = await apiRequest<{ evaluation: FeatureProposalEvaluationReport }>(
    fetcher,
    '/api/v1/governance/evaluate-feature',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  return res.data.evaluation;
}

export async function verifyReleaseAcceptanceGates(
  fetcher: AuthFetchFn,
  targetChannel?: ReleaseChannelName
): Promise<ReleaseApprovalVerificationReport> {
  const res = await apiRequest<{ verification: ReleaseApprovalVerificationReport }>(
    fetcher,
    '/api/v1/governance/release-verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(targetChannel ? { targetChannel } : {}),
    }
  );
  return res.data.verification;
}

export function isGovernanceForbiddenError(err: unknown): boolean {
  return err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403);
}

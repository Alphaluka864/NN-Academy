import { AuthFetchFn, CloudExperimentRecord, apiRequest } from './client';
import {
  ExperimentComparisonReport,
  ExperimentConfigurationInput,
  ExperimentMetricRecord,
  ExperimentRunStatus,
  ExperimentRunType,
  MetricSplit,
  ReproducibilityAssessmentReport,
  ReproducibilityLevelNumber,
  ReproducibilityManifestDocument,
} from '../types/academy';

export interface ExperimentRunRecord {
  id: string;
  experimentId: string;
  userId: number;
  configurationId: string;
  executionJobId: string | null;
  datasetVersionId: string | null;
  modelVersionId: string | null;
  reproducedFromRunId: string | null;
  retryOfRunId: string | null;
  baselineRunId: string | null;
  runNumber: number;
  runType: ExperimentRunType;
  retryReason: string | null;
  status: ExperimentRunStatus;
  isBaseline: boolean;
  isPartial: boolean;
  hasNonFiniteMetrics: boolean;
  datasetId: string;
  datasetVersionLabel: string;
  executionEnvironmentLabel: string;
  environmentManifest: Record<string, unknown>;
  randomSeeds: Record<string, unknown>;
  finalMetrics: Record<string, number | string | null>;
  errorCategory: string | null;
  errorSummary: string | null;
  failureTraceback: string | null;
  durationMs: number | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
}

export interface ExperimentRunDetailRecord {
  run: ExperimentRunRecord;
  configuration: {
    id: string;
    experimentId: string;
    schemaVersion: string;
    rawConfig: Record<string, unknown>;
    resolvedConfig: Record<string, Record<string, unknown>>;
    defaultsApplied: string[];
    validationIssues: Array<{ severity: 'ERROR' | 'WARNING'; code: string; message: string }>;
    leakageWarnings: Array<{ code: string; severity: 'WARNING' | 'CRITICAL'; message: string }>;
    configHash: string;
    frozenAt: string;
  };
  metrics: ExperimentMetricRecord[];
  artifacts: Array<{
    id: string;
    runId: string;
    artifactId: string;
    artifactType: string;
    filename: string;
    mimeType: string;
    storageRef: string;
    sizeBytes: number;
    checksumSha256: string;
    accessPolicy: 'PRIVATE' | 'PROJECT' | 'PUBLIC';
    retentionPolicy: string;
    isPartial: boolean;
    integrityStatus: 'UNVERIFIED' | 'VERIFIED' | 'CORRUPTED';
    verifiedAt: string | null;
    createdAt: string;
  }>;
  latestManifest: {
    id: string;
    runId: string;
    revisionNumber: number;
    manifestSchemaVersion: string;
    correctionReason: string | null;
    manifestSha256: string;
    manifestArtifactId: string | null;
    manifest: ReproducibilityManifestDocument;
    createdAt: string;
  } | null;
  manifestRevisions: Array<{
    id: string;
    runId: string;
    revisionNumber: number;
    manifestSchemaVersion: string;
    correctionReason: string | null;
    manifestSha256: string;
    manifestArtifactId: string | null;
    manifest: ReproducibilityManifestDocument;
    createdAt: string;
  }>;
  reproducibilityAssessment: ReproducibilityAssessmentReport | null;
  tags: string[];
  lineage: {
    reproducedFromRunId: string | null;
    retryOfRunId: string | null;
    baselineRunId: string | null;
    childReproductionIds: string[];
    childRetryIds: string[];
  };
}

export interface TrackedExperimentSummary {
  id: string;
  userId: number;
  labId: string;
  researchProjectId: string | null;
  title: string;
  objective: string;
  hypothesis: string;
  executionType: string;
  datasetId: string;
  datasetVersion: string;
  seed: number;
  runtimeEnvironment: string;
  status: string;
  version: number;
  createdAt: string;
  completedAt: string | null;
  runCount: number;
  latestRunId: string | null;
  latestRunStatus: ExperimentRunStatus | null;
  latestReproducibilityLevel: ReproducibilityLevelNumber | null;
  bestMetric: { metricName: string; numericValue: number; split: string } | null;
  latestMetric: { metricName: string; rawValueText: string; isFinite: boolean; split: string } | null;
  hasBaselineRun: boolean;
  tags: string[];
}

export async function patchExperiment(
  authFetch: AuthFetchFn,
  experimentId: string,
  patch: {
    title?: string;
    objective?: string;
    hypothesis?: string;
    modelConfig?: Record<string, unknown>;
    hyperparameters?: Record<string, unknown>;
    results?: Record<string, unknown>;
    status?: 'DRAFT' | 'COMPLETED' | 'FAILED';
  },
  expectedVersion?: number
) {
  const res = await apiRequest<{ experiment: CloudExperimentRecord }>(
    authFetch,
    `/api/v1/experiments/${encodeURIComponent(experimentId)}`,
    {
      method: 'PATCH',
      json: patch,
      ...(expectedVersion !== undefined ? { ifMatch: expectedVersion } : {}),
    }
  );
  return res.data.experiment;
}

export async function duplicateCloudExperiment(authFetch: AuthFetchFn, experimentId: string) {
  const res = await apiRequest<{ experiment: CloudExperimentRecord }>(
    authFetch,
    `/api/v1/experiments/${encodeURIComponent(experimentId)}/duplicate`,
    { method: 'POST' }
  );
  return res.data.experiment;
}

export async function listTrackedExperiments(
  authFetch: AuthFetchFn,
  filters?: {
    labId?: string;
    status?: string;
    tag?: string;
    datasetId?: string;
    projectId?: string;
    q?: string;
    isBaseline?: boolean;
    limit?: number;
  }
) {
  const params = new URLSearchParams({ tracked: 'true' });
  if (filters?.labId) params.set('labId', filters.labId);
  if (filters?.status) params.set('status', filters.status);
  if (filters?.tag) params.set('tag', filters.tag);
  if (filters?.datasetId) params.set('datasetId', filters.datasetId);
  if (filters?.projectId) params.set('projectId', filters.projectId);
  if (filters?.q) params.set('q', filters.q);
  if (filters?.isBaseline) params.set('isBaseline', 'true');
  if (filters?.limit) params.set('limit', String(filters.limit));

  const res = await apiRequest<{ items: TrackedExperimentSummary[]; limit: number; offset: number }>(
    authFetch,
    `/api/v1/experiments?${params.toString()}`
  );
  return res.data.items;
}

export async function listExperimentTags(authFetch: AuthFetchFn) {
  const res = await apiRequest<{ tags: string[] }>(authFetch, '/api/v1/experiments/tags');
  return res.data.tags;
}

export async function setExperimentTagsApi(
  authFetch: AuthFetchFn,
  experimentId: string,
  tags: string[],
  runId?: string | null
) {
  const res = await apiRequest<{ experimentId: string; runId: string | null; tags: string[] }>(
    authFetch,
    `/api/v1/experiments/${encodeURIComponent(experimentId)}/tags`,
    { method: 'POST', json: { tags, runId: runId ?? null } }
  );
  return res.data;
}

export async function createExperimentRunApi(
  authFetch: AuthFetchFn,
  experimentId: string,
  input: {
    configuration?: ExperimentConfigurationInput;
    runType?: ExperimentRunType;
    status?: ExperimentRunStatus;
    isBaseline?: boolean;
    isPartial?: boolean;
    executionJobId?: string | null;
    datasetVersionId?: string | null;
    modelVersionId?: string | null;
    executionEnvironmentLabel?: string;
    environmentManifest?: Record<string, unknown>;
    randomSeeds?: Record<string, unknown>;
    finalMetrics?: Record<string, number | string | null>;
    errorCategory?: string | null;
    errorSummary?: string | null;
    durationMs?: number | null;
  }
) {
  const res = await apiRequest<ExperimentRunDetailRecord>(
    authFetch,
    `/api/v1/experiments/${encodeURIComponent(experimentId)}/runs`,
    { method: 'POST', json: input }
  );
  return res.data;
}

export async function listExperimentRunsApi(authFetch: AuthFetchFn, experimentId: string) {
  const res = await apiRequest<{ runs: ExperimentRunRecord[] }>(
    authFetch,
    `/api/v1/experiments/${encodeURIComponent(experimentId)}/runs`
  );
  return res.data.runs;
}

export async function getRunDetailApi(authFetch: AuthFetchFn, runId: string) {
  const res = await apiRequest<ExperimentRunDetailRecord>(
    authFetch,
    `/api/v1/runs/${encodeURIComponent(runId)}`
  );
  return res.data;
}

export async function cancelRunApi(
  authFetch: AuthFetchFn,
  runId: string,
  options?: { preservePartial?: boolean; reason?: string }
) {
  const res = await apiRequest<ExperimentRunDetailRecord>(
    authFetch,
    `/api/v1/runs/${encodeURIComponent(runId)}/cancel`,
    { method: 'POST', json: options ?? {} }
  );
  return res.data;
}

export async function retryRunApi(
  authFetch: AuthFetchFn,
  runId: string,
  input?: {
    retryReason?: string;
    configurationOverrides?: ExperimentConfigurationInput;
    status?: ExperimentRunStatus;
  }
) {
  const res = await apiRequest<ExperimentRunDetailRecord>(
    authFetch,
    `/api/v1/runs/${encodeURIComponent(runId)}/retry`,
    { method: 'POST', json: input ?? {} }
  );
  return res.data;
}

export async function recordRunMetricsApi(
  authFetch: AuthFetchFn,
  runId: string,
  events: Array<{
    idempotencyKey?: string;
    metricName: string;
    metricDefinition?: string;
    split?: MetricSplit;
    step: number;
    epoch?: number | null;
    value: unknown;
  }>
) {
  const res = await apiRequest<{
    runId: string;
    acceptedCount: number;
    deduplicatedCount: number;
    rejectedCount: number;
    hasNonFiniteMetrics: boolean;
    warnings: string[];
    recordedMetrics: ExperimentMetricRecord[];
  }>(authFetch, `/api/v1/runs/${encodeURIComponent(runId)}/metrics`, {
    method: 'POST',
    json: { events },
  });
  return res.data;
}

export async function verifyArtifactIntegrityApi(authFetch: AuthFetchFn, artifactId: string) {
  const res = await apiRequest<{
    artifactId: string;
    valid: boolean;
    integrityStatus: 'VERIFIED' | 'CORRUPTED';
    expectedSha256: string;
    actualSha256: string | null;
    affectedRunIds: string[];
    verifiedAt: string;
    reason: string | null;
  }>(authFetch, `/api/v1/artifacts/${encodeURIComponent(artifactId)}/verify`, { method: 'POST' });
  return res.data;
}

export async function createExperimentComparisonApi(
  authFetch: AuthFetchFn,
  input: { name: string; runIds: string[]; baselineRunId?: string | null }
) {
  const res = await apiRequest<{ comparison: ExperimentComparisonReport & { id: string } }>(
    authFetch,
    '/api/v1/experiment-comparisons',
    { method: 'POST', json: input }
  );
  return res.data.comparison;
}

export async function createReproductionAttemptApi(
  authFetch: AuthFetchFn,
  runId: string,
  input?: {
    reproducedMetrics?: Record<string, number | null>;
    atol?: number;
    rtol?: number;
    deterministicModeEnabled?: boolean;
  }
) {
  const res = await apiRequest<{
    sourceRunId: string;
    attemptRun: ExperimentRunDetailRecord;
    toleranceReport: {
      withinNumericalTolerance: boolean;
      exactMatch: boolean;
      maxAbsDiff: number | null;
      metricDeltas: Array<{
        metricName: string;
        original: number | null;
        reproduced: number | null;
        absDiff: number | null;
        withinTolerance: boolean;
      }>;
    };
    environmentDifferences: string[];
    updatedSourceAssessment: ReproducibilityAssessmentReport;
  }>(authFetch, `/api/v1/runs/${encodeURIComponent(runId)}/reproduction-attempts`, {
    method: 'POST',
    json: input ?? {},
  });
  return res.data;
}

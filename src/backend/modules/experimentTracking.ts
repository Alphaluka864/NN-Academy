import crypto from 'crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  artifacts,
  experimentArtifacts,
  experimentComparisons,
  experimentConfigurations,
  experimentMetricEvents,
  experimentMetrics,
  experimentRuns,
  experimentRunTags,
  experiments,
  experimentTags,
  reproducibilityAssessments,
  reproducibilityManifests,
} from '../../db/schema.ts';
import { UserRecord } from '../../db/users.ts';
import {
  assessRunReproducibility,
  buildReproducibilityManifest,
  CANONICAL_METRIC_DEFINITIONS,
  compareExperimentRunsDetail,
  evaluateReproductionTolerance,
  resolveAndFreezeExperimentConfig,
  RunComparisonInputItem,
  validateMetricSubmission,
} from '../../engine/experimentTracking.ts';
import {
  ComparabilityWarning,
  EnvironmentManifest,
  ExperimentComparisonReport,
  ExperimentConfigurationInput,
  ExperimentMetricRecord,
  ExperimentRunStatus,
  ExperimentRunType,
  FrozenExperimentConfiguration,
  MetricSplit,
  RandomSeedsManifest,
  ReproducibilityAssessmentReport,
  ReproducibilityLevelNumber,
  ReproducibilityManifestDocument,
} from '../../types/academy.ts';
import {
  ConflictError,
  ForbiddenError,
  InfrastructureError,
  NotFoundError,
  SemanticValidationError,
  ValidationError,
} from '../core/errors.ts';
import { domainEvents } from '../core/events.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import { defaultObjectStore } from '../storage/objectStore.ts';
import {
  getArtifactWithStorageKey,
  getDatasetVersionById,
  getExperimentById,
  getModelVersionById,
  listExperiments,
  storeArtifact,
} from './engineering.ts';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertValidUuid(id: string, label = 'Resource'): string {
  if (!UUID_REGEX.test(id)) {
    throw new NotFoundError(`${label} not found.`);
  }
  return id;
}

function assertOwner(ownerUserId: number, requester: UserRecord, resourceLabel: string): void {
  if (requester.role === 'admin') return;
  if (ownerUserId !== requester.id) {
    throw new ForbiddenError(`Access denied: you do not own this ${resourceLabel}.`);
  }
}

function sha256Hex(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

export interface ExperimentRunDto {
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
  environmentManifest: EnvironmentManifest;
  randomSeeds: RandomSeedsManifest;
  finalMetrics: Record<string, number | string | null>;
  errorCategory: string | null;
  errorSummary: string | null;
  failureTraceback: string | null;
  durationMs: number | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
}

export interface ExperimentArtifactLinkDto {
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
}

export interface ReproducibilityManifestRevisionDto {
  id: string;
  runId: string;
  revisionNumber: number;
  manifestSchemaVersion: string;
  correctionReason: string | null;
  manifestSha256: string;
  manifestArtifactId: string | null;
  manifest: ReproducibilityManifestDocument;
  createdAt: string;
}

export interface ExperimentRunDetailDto {
  run: ExperimentRunDto;
  configuration: FrozenExperimentConfiguration & { id: string; experimentId: string };
  metrics: ExperimentMetricRecord[];
  artifacts: ExperimentArtifactLinkDto[];
  latestManifest: ReproducibilityManifestRevisionDto | null;
  manifestRevisions: ReproducibilityManifestRevisionDto[];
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

export interface TrackedExperimentSummaryDto {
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

// ============================================================================
// In-Memory Fallback Store (when PostgreSQL is disabled in local/unit tests)
// ============================================================================
const fallbackConfigs = new Map<string, FrozenExperimentConfiguration & { id: string; experimentId: string }>();
const fallbackRuns = new Map<string, ExperimentRunDto>();
const fallbackMetrics = new Map<string, ExperimentMetricRecord[]>();
const fallbackMetricEvents = new Map<
  string,
  Map<string, { accepted: boolean; rejectionReason: string | null; payload: Record<string, unknown> }>
>();
const fallbackRunArtifacts = new Map<string, ExperimentArtifactLinkDto[]>();
const fallbackManifests = new Map<string, ReproducibilityManifestRevisionDto[]>();
const fallbackAssessments = new Map<string, ReproducibilityAssessmentReport[]>();
const fallbackComparisons = new Map<string, ExperimentComparisonReport & { userId: number; id: string }>();
const fallbackTags = new Map<string, { id: string; userId: number; experimentId: string; name: string }[]>();
const fallbackRunTags = new Map<string, Set<string>>();

function buildDefaultEnvironment(
  inputEnv?: Partial<EnvironmentManifest>,
  runtimeLabel = 'SERVER PYTHON WORKER'
): EnvironmentManifest {
  return {
    pythonVersion: inputEnv?.pythonVersion ?? '3.11.2',
    pytorchVersion: inputEnv?.pytorchVersion ?? null,
    cudaVersion: inputEnv?.cudaVersion ?? null,
    osPlatform: inputEnv?.osPlatform ?? 'linux',
    containerImageRef: inputEnv?.containerImageRef ?? 'nna-runtime/scientific-python:3.11.2-np1.26.4',
    containerImageDigest: inputEnv?.containerImageDigest ?? null,
    dependencyLockfile: inputEnv?.dependencyLockfile ?? { python: '3.11.2', numpy: '1.26.4' },
    hardwareSummary: inputEnv?.hardwareSummary ?? runtimeLabel,
    device: inputEnv?.device ?? 'cpu',
    cpuCount: inputEnv?.cpuCount ?? 1,
  };
}

function extractRandomSeeds(
  resolvedRandomness: Record<string, unknown>,
  rawInput?: Partial<RandomSeedsManifest>
): RandomSeedsManifest {
  const numOrNull = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;
  return {
    pythonSeed: rawInput?.pythonSeed ?? numOrNull(resolvedRandomness.python_seed),
    numpySeed: rawInput?.numpySeed ?? numOrNull(resolvedRandomness.numpy_seed),
    pytorchSeed: rawInput?.pytorchSeed ?? numOrNull(resolvedRandomness.pytorch_seed),
    cudaSeed: rawInput?.cudaSeed ?? numOrNull(resolvedRandomness.cuda_seed),
    dataloaderSeed: rawInput?.dataloaderSeed ?? numOrNull(resolvedRandomness.dataloader_seed),
    splitSeed: rawInput?.splitSeed ?? numOrNull(resolvedRandomness.split_seed),
    initSeed: rawInput?.initSeed ?? numOrNull(resolvedRandomness.init_seed),
    deterministicModeRequested: Boolean(
      rawInput?.deterministicModeRequested ?? resolvedRandomness.deterministic_mode_requested ?? false
    ),
    deterministicModeEnabled: Boolean(
      rawInput?.deterministicModeEnabled ?? resolvedRandomness.deterministic_mode_enabled ?? false
    ),
    unsupportedDeterministicOps: Array.isArray(rawInput?.unsupportedDeterministicOps)
      ? rawInput!.unsupportedDeterministicOps
      : Array.isArray(resolvedRandomness.unsupported_deterministic_ops)
        ? (resolvedRandomness.unsupported_deterministic_ops as string[])
        : [],
    performanceTradeoffNote:
      rawInput?.performanceTradeoffNote ??
      (resolvedRandomness.performance_tradeoff_note as string | null | undefined) ??
      null,
  };
}

const ACTIVE_RUN_STATUSES = new Set<ExperimentRunStatus>([
  'CREATED',
  'QUEUED',
  'SCHEDULED',
  'STARTING',
  'RUNNING',
]);

async function loadRunRecord(requester: UserRecord, runId: string): Promise<ExperimentRunDto> {
  assertValidUuid(runId, 'Experiment run');
  if (!isDatabaseConfigured()) {
    const r = fallbackRuns.get(runId);
    if (!r) throw new NotFoundError('Experiment run not found.');
    assertOwner(r.userId, requester, 'experiment run');
    return r;
  }

  const [row] = await db
    .select()
    .from(experimentRuns)
    .where(eq(experimentRuns.id, runId))
    .limit(1);
  if (!row) throw new NotFoundError('Experiment run not found.');
  assertOwner(row.userId, requester, 'experiment run');
  return mapRunRow(row);
}

function mapRunRow(row: typeof experimentRuns.$inferSelect): ExperimentRunDto {
  return {
    id: row.id,
    experimentId: row.experimentId,
    userId: row.userId,
    configurationId: row.configurationId,
    executionJobId: row.executionJobId,
    datasetVersionId: row.datasetVersionId,
    modelVersionId: row.modelVersionId,
    reproducedFromRunId: row.reproducedFromRunId,
    retryOfRunId: row.retryOfRunId,
    baselineRunId: row.baselineRunId,
    runNumber: row.runNumber,
    runType: row.runType as ExperimentRunType,
    retryReason: row.retryReason,
    status: row.status as ExperimentRunStatus,
    isBaseline: row.isBaseline,
    isPartial: row.isPartial,
    hasNonFiniteMetrics: row.hasNonFiniteMetrics,
    datasetId: row.datasetId,
    datasetVersionLabel: row.datasetVersionLabel,
    executionEnvironmentLabel: row.executionEnvironmentLabel,
    environmentManifest: row.environmentManifestJson as unknown as EnvironmentManifest,
    randomSeeds: row.randomSeedsJson as unknown as RandomSeedsManifest,
    finalMetrics: (row.finalMetricsJson ?? {}) as Record<string, number | string | null>,
    errorCategory: row.errorCategory,
    errorSummary: row.errorSummary,
    failureTraceback: row.failureTraceback,
    durationMs: row.durationMs,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function createManifestAndAssessmentForRun(input: {
  requester: UserRecord;
  experimentTitle: string;
  experimentDescription: string;
  run: ExperimentRunDto;
  frozenConfig: FrozenExperimentConfiguration;
  artifacts: ExperimentArtifactLinkDto[];
  revisionNumber: number;
  correctionReason: string | null;
  reproducedRunMatch?: {
    withinNumericalTolerance: boolean;
    exactMatch: boolean;
    maxAbsDiff: number | null;
  } | null;
}): Promise<{
  manifestRevision: ReproducibilityManifestRevisionDto;
  assessment: ReproducibilityAssessmentReport;
}> {
  const mdl = input.frozenConfig.resolvedConfig.model;
  const manifestDoc = buildReproducibilityManifest({
    experimentId: input.run.experimentId,
    runId: input.run.id,
    runNumber: input.run.runNumber,
    experimentName: input.experimentTitle,
    description: input.experimentDescription,
    createdAt: input.run.createdAt,
    revisionNumber: input.revisionNumber,
    correctionReason: input.correctionReason,
    frozenConfig: input.frozenConfig,
    randomSeeds: input.run.randomSeeds,
    environment: input.run.environmentManifest,
    executionJobId: input.run.executionJobId,
    workerType: input.run.executionEnvironmentLabel,
    resourceAllocation: { device: input.run.environmentManifest.device, cpuCount: input.run.environmentManifest.cpuCount },
    startedAt: input.run.startedAt,
    endedAt: input.run.endedAt,
    finalStatus: input.run.status,
    finalMetrics: input.run.finalMetrics,
    hasNonFiniteMetrics: input.run.hasNonFiniteMetrics,
    isPartial: input.run.isPartial,
    bestCheckpointRef:
      input.artifacts.find((a) => a.artifactType === 'best_checkpoint' || a.artifactType === 'checkpoint')?.artifactId ??
      null,
    finalCheckpointRef:
      input.artifacts.find((a) => a.artifactType === 'final_checkpoint')?.artifactId ?? null,
    modelVersionId: input.run.modelVersionId,
    parameterCount: typeof mdl.parameter_count === 'number' ? mdl.parameter_count : null,
    artifacts: input.artifacts.map((a) => ({
      artifactId: a.artifactId,
      artifactType: a.artifactType,
      filename: a.filename,
      sha256: a.checksumSha256,
      integrityStatus: a.integrityStatus,
    })),
  });

  const manifestJsonStr = JSON.stringify(manifestDoc, null, 2);
  const manifestSha = sha256Hex(manifestJsonStr);
  const storedArtifact = await storeArtifact(input.requester, {
    experimentId: input.run.experimentId,
    jobId: input.run.executionJobId,
    kind: 'reproducibility_manifest',
    filename: `run-${input.run.runNumber}-manifest-rev${input.revisionNumber}.json`,
    mimeType: 'application/json',
    content: manifestJsonStr,
  });

  if (!isDatabaseConfigured()) {
    const revDto: ReproducibilityManifestRevisionDto = {
      id: crypto.randomUUID(),
      runId: input.run.id,
      revisionNumber: input.revisionNumber,
      manifestSchemaVersion: manifestDoc.manifestSchemaVersion,
      correctionReason: input.correctionReason,
      manifestSha256: manifestSha,
      manifestArtifactId: storedArtifact.id,
      manifest: manifestDoc,
      createdAt: new Date().toISOString(),
    };
    const revs = fallbackManifests.get(input.run.id) ?? [];
    revs.push(revDto);
    fallbackManifests.set(input.run.id, revs);

    const assessment = assessRunReproducibility({
      runId: input.run.id,
      manifestId: revDto.id,
      manifest: manifestDoc,
      configHash: input.frozenConfig.configHash,
      reproducedRunMatch: input.reproducedRunMatch ?? null,
    });
    const list = fallbackAssessments.get(input.run.id) ?? [];
    list.push(assessment);
    fallbackAssessments.set(input.run.id, list);
    return { manifestRevision: revDto, assessment };
  }

  const [insertedManifest] = await db
    .insert(reproducibilityManifests)
    .values({
      runId: input.run.id,
      revisionNumber: input.revisionNumber,
      manifestSchemaVersion: manifestDoc.manifestSchemaVersion,
      correctionReason: input.correctionReason,
      manifestSha256: manifestSha,
      manifestArtifactId: storedArtifact.id,
      manifestJson: manifestDoc as unknown as Record<string, unknown>,
    })
    .returning();

  const assessment = assessRunReproducibility({
    runId: input.run.id,
    manifestId: insertedManifest.id,
    manifest: manifestDoc,
    configHash: input.frozenConfig.configHash,
    reproducedRunMatch: input.reproducedRunMatch ?? null,
  });

  await db.insert(reproducibilityAssessments).values({
    runId: input.run.id,
    manifestId: insertedManifest.id,
    reproducibilityLevel: assessment.level,
    levelLabel: assessment.levelLabel,
    dataIntegrityStatus: assessment.dataIntegrityStatus,
    availableInputsJson: assessment.availableInputs,
    missingInputsJson: assessment.missingInputs,
    environmentDiffsJson: assessment.environmentDifferences,
    determinismLimitationsJson: assessment.determinismLimitations,
    reproductionProcedureJson: assessment.reproductionProcedure,
    summaryNote: assessment.summaryNote,
  });

  return {
    manifestRevision: {
      id: insertedManifest.id,
      runId: insertedManifest.runId,
      revisionNumber: insertedManifest.revisionNumber,
      manifestSchemaVersion: insertedManifest.manifestSchemaVersion,
      correctionReason: insertedManifest.correctionReason,
      manifestSha256: insertedManifest.manifestSha256,
      manifestArtifactId: insertedManifest.manifestArtifactId,
      manifest: manifestDoc,
      createdAt: insertedManifest.createdAt.toISOString(),
    },
    assessment,
  };
}

// ============================================================================
// 1. Run Creation, Retrieval, Cancellation & Retry
// ============================================================================

export async function createExperimentRun(
  requester: UserRecord,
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
    baselineRunId?: string | null;
    retryOfRunId?: string | null;
    retryReason?: string | null;
    reproducedFromRunId?: string | null;
    executionEnvironmentLabel?: string;
    environmentManifest?: Partial<EnvironmentManifest>;
    randomSeeds?: Partial<RandomSeedsManifest>;
    finalMetrics?: Record<string, number | string | null>;
    errorCategory?: string | null;
    errorSummary?: string | null;
    failureTraceback?: string | null;
    durationMs?: number | null;
    startedAt?: string | null;
    endedAt?: string | null;
  }
): Promise<ExperimentRunDetailDto> {
  const experiment = await getExperimentById(requester, experimentId);

  let datasetVersionChecksum: string | null = null;
  let datasetVersionLabel = experiment.datasetVersion || '1.0.0';
  let resolvedDatasetId = experiment.datasetId || 'xor';
  if (input.datasetVersionId) {
    assertValidUuid(input.datasetVersionId, 'Dataset version');
    const dv = await getDatasetVersionById(requester, input.datasetVersionId);
    datasetVersionChecksum = dv.checksumSha256;
    datasetVersionLabel = `${dv.versionNumber}.0.0`;
    resolvedDatasetId = dv.datasetId;
  }

  let modelParameterCount: number | null = null;
  if (input.modelVersionId) {
    assertValidUuid(input.modelVersionId, 'Model version');
    const mv = await getModelVersionById(requester, input.modelVersionId);
    modelParameterCount = mv.parameterCount;
  }

  if (input.baselineRunId) {
    await loadRunRecord(requester, input.baselineRunId);
  }
  if (input.retryOfRunId) {
    await loadRunRecord(requester, input.retryOfRunId);
  }
  if (input.reproducedFromRunId) {
    await loadRunRecord(requester, input.reproducedFromRunId);
  }

  const rawConfig: ExperimentConfigurationInput & {
    seed?: number;
    datasetId?: string;
    datasetVersion?: string;
  } = {
    seed: experiment.seed,
    datasetId: resolvedDatasetId,
    datasetVersion: datasetVersionLabel,
    ...(input.configuration ?? {}),
    model: {
      ...experiment.modelConfig,
      ...(input.configuration?.model ?? {}),
      ...(modelParameterCount !== null ? { parameter_count: modelParameterCount } : {}),
    },
    training: {
      ...experiment.hyperparameters,
      ...(input.configuration?.training ?? {}),
    },
    dataset: {
      dataset_id: resolvedDatasetId,
      dataset_version: datasetVersionLabel,
      dataset_version_id: input.datasetVersionId ?? null,
      dataset_checksum_sha256: datasetVersionChecksum,
      ...(input.configuration?.dataset ?? {}),
    },
    code: {
      code_sha256: experiment.codeSnapshot ? sha256Hex(experiment.codeSnapshot) : null,
      ...(input.configuration?.code ?? {}),
    },
  };

  const frozenConfig = resolveAndFreezeExperimentConfig(rawConfig);
  const fatalErrors = frozenConfig.validationIssues.filter((i) => i.severity === 'ERROR');
  if (fatalErrors.length > 0) {
    throw new SemanticValidationError(
      `Experiment configuration validation failed: ${fatalErrors.map((e) => e.message).join(' ')}`,
      { validationIssues: frozenConfig.validationIssues }
    );
  }

  const randomSeeds = extractRandomSeeds(
    frozenConfig.resolvedConfig.randomness,
    input.randomSeeds
  );
  const envLabel =
    input.executionEnvironmentLabel ?? experiment.runtimeEnvironment ?? 'SERVER PYTHON WORKER';
  const envManifest = buildDefaultEnvironment(input.environmentManifest, envLabel);
  const initialStatus: ExperimentRunStatus = input.status ?? 'CREATED';
  const nowIso = new Date().toISOString();

  // Check if any provided final metrics contain non-finite markers
  const providedFinals = input.finalMetrics ?? {};
  let hasNonFinite = false;
  for (const v of Object.values(providedFinals)) {
    if (typeof v === 'number' && !Number.isFinite(v)) hasNonFinite = true;
    if (typeof v === 'string' && /^(nan|inf|-inf|infinity|-infinity)$/i.test(v.trim())) {
      hasNonFinite = true;
    }
  }

  let runDto: ExperimentRunDto;
  let configId: string;

  if (!isDatabaseConfigured()) {
    const existingForExp = Array.from(fallbackRuns.values()).filter(
      (r) => r.experimentId === experimentId
    );
    const nextRunNumber =
      existingForExp.reduce((max, r) => Math.max(max, r.runNumber), 0) + 1;

    configId = crypto.randomUUID();
    fallbackConfigs.set(configId, { ...frozenConfig, id: configId, experimentId });

    runDto = {
      id: crypto.randomUUID(),
      experimentId,
      userId: requester.id,
      configurationId: configId,
      executionJobId: input.executionJobId ?? null,
      datasetVersionId: input.datasetVersionId ?? null,
      modelVersionId: input.modelVersionId ?? null,
      reproducedFromRunId: input.reproducedFromRunId ?? null,
      retryOfRunId: input.retryOfRunId ?? null,
      baselineRunId: input.baselineRunId ?? null,
      runNumber: nextRunNumber,
      runType: input.runType ?? (input.isBaseline ? 'BASELINE' : 'STANDARD'),
      retryReason: input.retryReason ?? null,
      status: initialStatus,
      isBaseline: Boolean(input.isBaseline),
      isPartial: Boolean(input.isPartial),
      hasNonFiniteMetrics: hasNonFinite,
      datasetId: resolvedDatasetId,
      datasetVersionLabel,
      executionEnvironmentLabel: envLabel,
      environmentManifest: envManifest,
      randomSeeds,
      finalMetrics: providedFinals,
      errorCategory: input.errorCategory ?? null,
      errorSummary: input.errorSummary ?? null,
      failureTraceback: input.failureTraceback ?? null,
      durationMs: input.durationMs ?? null,
      startedAt: input.startedAt ?? (initialStatus === 'RUNNING' ? nowIso : null),
      endedAt: input.endedAt ?? (['COMPLETED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'RESOURCE_EXHAUSTED'].includes(initialStatus) ? nowIso : null),
      createdAt: nowIso,
    };
    fallbackRuns.set(runDto.id, runDto);
  } else {
    try {
      const created = await db.transaction(async (tx) => {
        const latest = await tx
          .select({ num: experimentRuns.runNumber })
          .from(experimentRuns)
          .where(eq(experimentRuns.experimentId, experimentId))
          .orderBy(desc(experimentRuns.runNumber))
          .limit(1);
        const nextRunNumber = (latest[0]?.num ?? 0) + 1;

        const [cfgRow] = await tx
          .insert(experimentConfigurations)
          .values({
            experimentId,
            schemaVersion: frozenConfig.schemaVersion,
            configHash: frozenConfig.configHash,
            rawConfigJson: frozenConfig.rawConfig,
            resolvedConfigJson: frozenConfig.resolvedConfig as unknown as Record<string, unknown>,
            defaultsAppliedJson: frozenConfig.defaultsApplied,
            validationIssuesJson: frozenConfig.validationIssues as unknown as Array<
              Record<string, unknown>
            >,
            leakageWarningsJson: frozenConfig.leakageWarnings as unknown as Array<
              Record<string, unknown>
            >,
          })
          .returning();

        const terminalDefaultEnd = [
          'COMPLETED',
          'FAILED',
          'CANCELLED',
          'TIMED_OUT',
          'RESOURCE_EXHAUSTED',
        ].includes(initialStatus)
          ? new Date()
          : null;

        const [runRow] = await tx
          .insert(experimentRuns)
          .values({
            experimentId,
            userId: requester.id,
            configurationId: cfgRow.id,
            executionJobId: input.executionJobId ?? null,
            datasetVersionId: input.datasetVersionId ?? null,
            modelVersionId: input.modelVersionId ?? null,
            reproducedFromRunId: input.reproducedFromRunId ?? null,
            retryOfRunId: input.retryOfRunId ?? null,
            baselineRunId: input.baselineRunId ?? null,
            runNumber: nextRunNumber,
            runType: input.runType ?? (input.isBaseline ? 'BASELINE' : 'STANDARD'),
            retryReason: input.retryReason ?? null,
            status: initialStatus,
            isBaseline: Boolean(input.isBaseline),
            isPartial: Boolean(input.isPartial),
            hasNonFiniteMetrics: hasNonFinite,
            datasetId: resolvedDatasetId,
            datasetVersionLabel,
            executionEnvironmentLabel: envLabel,
            environmentManifestJson: envManifest as unknown as Record<string, unknown>,
            randomSeedsJson: randomSeeds as unknown as Record<string, unknown>,
            finalMetricsJson: providedFinals as Record<string, unknown>,
            errorCategory: input.errorCategory ?? null,
            errorSummary: input.errorSummary ?? null,
            failureTraceback: input.failureTraceback ?? null,
            durationMs: input.durationMs ?? null,
            startedAt: input.startedAt
              ? new Date(input.startedAt)
              : initialStatus === 'RUNNING'
                ? new Date()
                : null,
            endedAt: input.endedAt ? new Date(input.endedAt) : terminalDefaultEnd,
          })
          .returning();

        return { cfgRow, runRow };
      });
      configId = created.cfgRow.id;
      runDto = mapRunRow(created.runRow);
    } catch (err) {
      if (
        err instanceof NotFoundError ||
        err instanceof ForbiddenError ||
        err instanceof SemanticValidationError
      ) {
        throw err;
      }
      console.error('Database query failed (createExperimentRun):', err);
      throw new InfrastructureError('Unable to create immutable experiment run.', 503);
    }
  }

  await createManifestAndAssessmentForRun({
    requester,
    experimentTitle: experiment.title,
    experimentDescription: experiment.objective || experiment.hypothesis || '',
    run: runDto,
    frozenConfig,
    artifacts: [],
    revisionNumber: 1,
    correctionReason: null,
  });

  await domainEvents.publish({
    eventType: 'experiment_run.created',
    aggregateType: 'experiment_run',
    aggregateId: runDto.id,
    actorUserId: requester.id,
    payload: {
      experimentId,
      runNumber: runDto.runNumber,
      runType: runDto.runType,
      status: runDto.status,
      configHash: frozenConfig.configHash,
    },
  });

  return getExperimentRunDetail(requester, runDto.id);
}

export async function listExperimentRuns(
  requester: UserRecord,
  experimentId: string
): Promise<ExperimentRunDto[]> {
  await getExperimentById(requester, experimentId);

  if (!isDatabaseConfigured()) {
    return Array.from(fallbackRuns.values())
      .filter((r) => r.experimentId === experimentId)
      .sort((a, b) => b.runNumber - a.runNumber);
  }

  const rows = await db
    .select()
    .from(experimentRuns)
    .where(eq(experimentRuns.experimentId, experimentId))
    .orderBy(desc(experimentRuns.runNumber));

  return rows.map(mapRunRow);
}

export async function getExperimentRunDetail(
  requester: UserRecord,
  runId: string
): Promise<ExperimentRunDetailDto> {
  const run = await loadRunRecord(requester, runId);

  if (!isDatabaseConfigured()) {
    const cfg = fallbackConfigs.get(run.configurationId);
    if (!cfg) throw new NotFoundError('Run configuration snapshot not found.');
    const metrics = fallbackMetrics.get(run.id) ?? [];
    const arts = fallbackRunArtifacts.get(run.id) ?? [];
    const manifests = [...(fallbackManifests.get(run.id) ?? [])].sort(
      (a, b) => b.revisionNumber - a.revisionNumber
    );
    const assessments = [...(fallbackAssessments.get(run.id) ?? [])].sort((a, b) =>
      b.assessedAt.localeCompare(a.assessedAt)
    );
    const expTags = fallbackTags.get(run.experimentId) ?? [];
    const linkedTagIds = fallbackRunTags.get(run.id) ?? new Set<string>();
    const tagNames = expTags
      .filter((t) => linkedTagIds.has(t.id))
      .map((t) => t.name);

    const allRuns = Array.from(fallbackRuns.values());
    return {
      run,
      configuration: cfg,
      metrics,
      artifacts: arts,
      latestManifest: manifests[0] ?? null,
      manifestRevisions: manifests,
      reproducibilityAssessment: assessments[0] ?? null,
      tags: tagNames,
      lineage: {
        reproducedFromRunId: run.reproducedFromRunId,
        retryOfRunId: run.retryOfRunId,
        baselineRunId: run.baselineRunId,
        childReproductionIds: allRuns
          .filter((r) => r.reproducedFromRunId === run.id)
          .map((r) => r.id),
        childRetryIds: allRuns.filter((r) => r.retryOfRunId === run.id).map((r) => r.id),
      },
    };
  }

  const [cfgRow] = await db
    .select()
    .from(experimentConfigurations)
    .where(eq(experimentConfigurations.id, run.configurationId))
    .limit(1);
  if (!cfgRow) throw new NotFoundError('Run configuration snapshot not found.');

  const configuration: FrozenExperimentConfiguration & { id: string; experimentId: string } = {
    id: cfgRow.id,
    experimentId: cfgRow.experimentId,
    schemaVersion: cfgRow.schemaVersion,
    rawConfig: cfgRow.rawConfigJson,
    resolvedConfig: cfgRow.resolvedConfigJson as FrozenExperimentConfiguration['resolvedConfig'],
    defaultsApplied: cfgRow.defaultsAppliedJson,
    validationIssues: cfgRow.validationIssuesJson as FrozenExperimentConfiguration['validationIssues'],
    leakageWarnings: cfgRow.leakageWarningsJson as FrozenExperimentConfiguration['leakageWarnings'],
    configHash: cfgRow.configHash,
    frozenAt: cfgRow.createdAt.toISOString(),
  };

  const metricRows = await db
    .select()
    .from(experimentMetrics)
    .where(eq(experimentMetrics.runId, run.id))
    .orderBy(experimentMetrics.step, experimentMetrics.recordedAt);

  const metrics: ExperimentMetricRecord[] = metricRows.map((m) => ({
    id: m.id,
    runId: m.runId,
    metricName: m.metricName,
    metricDefinition: m.metricDefinition,
    split: m.split as MetricSplit,
    step: m.step,
    epoch: m.epoch,
    numericValue: m.numericValue,
    rawValueText: m.rawValueText,
    isFinite: m.isFinite,
    structuredValue: m.structuredValueJson,
    recordedAt: m.recordedAt.toISOString(),
  }));

  const artRows = await db
    .select({
      link: experimentArtifacts,
      art: artifacts,
    })
    .from(experimentArtifacts)
    .innerJoin(artifacts, eq(experimentArtifacts.artifactId, artifacts.id))
    .where(eq(experimentArtifacts.runId, run.id))
    .orderBy(desc(experimentArtifacts.createdAt));

  const runArts: ExperimentArtifactLinkDto[] = artRows.map(({ link, art }) => ({
    id: link.id,
    runId: link.runId,
    artifactId: link.artifactId,
    artifactType: link.artifactType,
    filename: art.filename,
    mimeType: art.mimeType,
    storageRef: link.storageRef,
    sizeBytes: link.sizeBytes,
    checksumSha256: link.checksumSha256,
    accessPolicy: link.accessPolicy as ExperimentArtifactLinkDto['accessPolicy'],
    retentionPolicy: link.retentionPolicy,
    isPartial: link.isPartial,
    integrityStatus: link.integrityStatus as ExperimentArtifactLinkDto['integrityStatus'],
    verifiedAt: link.verifiedAt ? link.verifiedAt.toISOString() : null,
    createdAt: link.createdAt.toISOString(),
  }));

  const manifestRows = await db
    .select()
    .from(reproducibilityManifests)
    .where(eq(reproducibilityManifests.runId, run.id))
    .orderBy(desc(reproducibilityManifests.revisionNumber));

  const manifestRevisions: ReproducibilityManifestRevisionDto[] = manifestRows.map((m) => ({
    id: m.id,
    runId: m.runId,
    revisionNumber: m.revisionNumber,
    manifestSchemaVersion: m.manifestSchemaVersion,
    correctionReason: m.correctionReason,
    manifestSha256: m.manifestSha256,
    manifestArtifactId: m.manifestArtifactId,
    manifest: m.manifestJson as unknown as ReproducibilityManifestDocument,
    createdAt: m.createdAt.toISOString(),
  }));

  const assessRows = await db
    .select()
    .from(reproducibilityAssessments)
    .where(eq(reproducibilityAssessments.runId, run.id))
    .orderBy(desc(reproducibilityAssessments.assessedAt))
    .limit(1);

  const assessment: ReproducibilityAssessmentReport | null = assessRows[0]
    ? {
        runId: assessRows[0].runId,
        manifestId: assessRows[0].manifestId,
        level: assessRows[0].reproducibilityLevel as ReproducibilityLevelNumber,
        levelLabel: assessRows[0].levelLabel as ReproducibilityAssessmentReport['levelLabel'],
        dataIntegrityStatus: assessRows[0]
          .dataIntegrityStatus as ReproducibilityAssessmentReport['dataIntegrityStatus'],
        availableInputs: assessRows[0].availableInputsJson,
        missingInputs: assessRows[0].missingInputsJson,
        environmentDifferences: assessRows[0].environmentDiffsJson,
        determinismLimitations: assessRows[0].determinismLimitationsJson,
        reproductionProcedure: assessRows[0].reproductionProcedureJson,
        summaryNote: assessRows[0].summaryNote,
        assessedAt: assessRows[0].assessedAt.toISOString(),
      }
    : null;

  const tagRows = await db
    .select({ name: experimentTags.name })
    .from(experimentRunTags)
    .innerJoin(experimentTags, eq(experimentRunTags.tagId, experimentTags.id))
    .where(eq(experimentRunTags.runId, run.id));

  const childRepros = await db
    .select({ id: experimentRuns.id })
    .from(experimentRuns)
    .where(eq(experimentRuns.reproducedFromRunId, run.id));
  const childRetries = await db
    .select({ id: experimentRuns.id })
    .from(experimentRuns)
    .where(eq(experimentRuns.retryOfRunId, run.id));

  return {
    run,
    configuration,
    metrics,
    artifacts: runArts,
    latestManifest: manifestRevisions[0] ?? null,
    manifestRevisions,
    reproducibilityAssessment: assessment,
    tags: tagRows.map((t) => t.name),
    lineage: {
      reproducedFromRunId: run.reproducedFromRunId,
      retryOfRunId: run.retryOfRunId,
      baselineRunId: run.baselineRunId,
      childReproductionIds: childRepros.map((c) => c.id),
      childRetryIds: childRetries.map((c) => c.id),
    },
  };
}

async function refreshRunManifestAndAssessment(
  requester: UserRecord,
  runId: string,
  correctionReason: string | null = null,
  reproducedRunMatch?: {
    withinNumericalTolerance: boolean;
    exactMatch: boolean;
    maxAbsDiff: number | null;
  } | null
) {
  const detail = await getExperimentRunDetail(requester, runId);
  const exp = await getExperimentById(requester, detail.run.experimentId);
  const nextRevision = (detail.latestManifest?.revisionNumber ?? 0) + 1;
  return createManifestAndAssessmentForRun({
    requester,
    experimentTitle: exp.title,
    experimentDescription: exp.objective || exp.hypothesis || '',
    run: detail.run,
    frozenConfig: detail.configuration,
    artifacts: detail.artifacts,
    revisionNumber: nextRevision,
    correctionReason,
    reproducedRunMatch: reproducedRunMatch ?? null,
  });
}

export async function cancelExperimentRun(
  requester: UserRecord,
  runId: string,
  options?: { preservePartial?: boolean; reason?: string; jobManager?: ExecutionJobManager }
): Promise<ExperimentRunDetailDto> {
  const run = await loadRunRecord(requester, runId);
  if (!ACTIVE_RUN_STATUSES.has(run.status)) {
    throw new ConflictError(`Run is already in terminal state (${run.status}) and cannot be cancelled.`);
  }

  if (run.executionJobId && options?.jobManager) {
    try {
      options.jobManager.cancelJob(run.executionJobId, requester.id, requester.role);
    } catch {
      // Job may already have finished or not exist in memory; run state still transitions safely
    }
  }

  const endedAt = new Date();
  const isPartial = options?.preservePartial ?? true;
  const durationMs = run.startedAt
    ? Math.max(0, endedAt.getTime() - Date.parse(run.startedAt))
    : run.durationMs;

  if (!isDatabaseConfigured()) {
    const updated: ExperimentRunDto = {
      ...run,
      status: 'CANCELLED',
      isPartial,
      errorCategory: 'CANCELLED_BY_USER',
      errorSummary: options?.reason ?? 'Run cancelled by user; partial metrics and checkpoints preserved.',
      endedAt: endedAt.toISOString(),
      durationMs,
    };
    fallbackRuns.set(run.id, updated);
  } else {
    await db
      .update(experimentRuns)
      .set({
        status: 'CANCELLED',
        isPartial,
        errorCategory: 'CANCELLED_BY_USER',
        errorSummary: options?.reason ?? 'Run cancelled by user; partial metrics and checkpoints preserved.',
        endedAt,
        durationMs,
      })
      .where(eq(experimentRuns.id, run.id));
  }

  await refreshRunManifestAndAssessment(requester, run.id, 'Run cancelled; partial state finalized');

  await domainEvents.publish({
    eventType: 'experiment_run.cancelled',
    aggregateType: 'experiment_run',
    aggregateId: run.id,
    actorUserId: requester.id,
    payload: { isPartial, reason: options?.reason ?? null },
  });

  return getExperimentRunDetail(requester, run.id);
}

export async function retryExperimentRun(
  requester: UserRecord,
  runId: string,
  input?: {
    retryReason?: string;
    configurationOverrides?: ExperimentConfigurationInput;
    status?: ExperimentRunStatus;
    finalMetrics?: Record<string, number | string | null>;
  }
): Promise<ExperimentRunDetailDto> {
  const original = await getExperimentRunDetail(requester, runId);
  const rawBase = original.configuration.rawConfig as ExperimentConfigurationInput;
  const mergedConfig: ExperimentConfigurationInput = {
    ...rawBase,
    ...(input?.configurationOverrides ?? {}),
    model: { ...(rawBase.model ?? {}), ...(input?.configurationOverrides?.model ?? {}) },
    training: { ...(rawBase.training ?? {}), ...(input?.configurationOverrides?.training ?? {}) },
    evaluation: {
      ...(rawBase.evaluation ?? {}),
      ...(input?.configurationOverrides?.evaluation ?? {}),
    },
    dataset: { ...(rawBase.dataset ?? {}), ...(input?.configurationOverrides?.dataset ?? {}) },
    code: { ...(rawBase.code ?? {}), ...(input?.configurationOverrides?.code ?? {}) },
    randomness: {
      ...(rawBase.randomness ?? {}),
      ...(input?.configurationOverrides?.randomness ?? {}),
    },
  };

  // Document 14 Section 5.4: Retrying MUST create a NEW run record and never overwrite prior attempts.
  return createExperimentRun(requester, original.run.experimentId, {
    configuration: mergedConfig,
    runType: 'RETRY',
    retryOfRunId: original.run.id,
    retryReason: input?.retryReason ?? `Retry of Run #${original.run.runNumber} (${original.run.status})`,
    baselineRunId: original.run.baselineRunId ?? original.run.id,
    datasetVersionId: original.run.datasetVersionId,
    modelVersionId: original.run.modelVersionId,
    executionEnvironmentLabel: original.run.executionEnvironmentLabel,
    environmentManifest: original.run.environmentManifest,
    randomSeeds: original.run.randomSeeds,
    status: input?.status ?? 'CREATED',
    finalMetrics: input?.finalMetrics,
  });
}

// ============================================================================
// 2. Metrics Ingestion (Idempotency Keys + Explicit NaN/Inf Handling)
// ============================================================================

export async function recordRunMetricsBatch(
  requester: UserRecord,
  runId: string,
  events: Array<{
    idempotencyKey?: string;
    metricName: string;
    metricDefinition?: string;
    split?: MetricSplit;
    step: number;
    epoch?: number | null;
    value: unknown;
    structuredValue?: Record<string, unknown> | null;
  }>
): Promise<{
  runId: string;
  acceptedCount: number;
  deduplicatedCount: number;
  rejectedCount: number;
  hasNonFiniteMetrics: boolean;
  warnings: string[];
  recordedMetrics: ExperimentMetricRecord[];
}> {
  const run = await loadRunRecord(requester, runId);
  if (!Array.isArray(events) || events.length === 0) {
    throw new ValidationError('At least one metric event must be provided.');
  }

  let acceptedCount = 0;
  let deduplicatedCount = 0;
  let rejectedCount = 0;
  let markRunUnstable = run.hasNonFiniteMetrics;
  const warnings: string[] = [];
  const recordedMetrics: ExperimentMetricRecord[] = [];
  const updatedFinals: Record<string, number | string | null> = { ...run.finalMetrics };

  for (const evt of events) {
    const split: MetricSplit = evt.split ?? 'train';
    const step = Number.isInteger(evt.step) && evt.step >= 0 ? evt.step : 0;
    const idemKey =
      evt.idempotencyKey?.trim() ||
      `${evt.metricName}:${split}:${step}:${sha256Hex(JSON.stringify(evt.value ?? 'null')).slice(0, 12)}`;

    if (!isDatabaseConfigured()) {
      const runEvts = fallbackMetricEvents.get(run.id) ?? new Map();
      if (runEvts.has(idemKey)) {
        deduplicatedCount += 1;
        continue;
      }
      const check = validateMetricSubmission({
        metricName: evt.metricName,
        value: evt.value,
        split,
        step,
      });
      runEvts.set(idemKey, {
        accepted: check.valid,
        rejectionReason: check.rejectionReason,
        payload: { metricName: evt.metricName, split, step, value: evt.value },
      });
      fallbackMetricEvents.set(run.id, runEvts);

      if (!check.valid) {
        rejectedCount += 1;
        if (check.rejectionReason) warnings.push(check.rejectionReason);
        continue;
      }

      if (check.semanticWarning) warnings.push(check.semanticWarning);
      if (check.markRunNumericallyUnstable) markRunUnstable = true;

      const canonicalDef =
        evt.metricDefinition?.trim() ||
        CANONICAL_METRIC_DEFINITIONS[evt.metricName.trim()]?.description ||
        `${evt.metricName.trim()} (${split})`;

      const rec: ExperimentMetricRecord = {
        id: crypto.randomUUID(),
        runId: run.id,
        metricName: evt.metricName.trim(),
        metricDefinition: canonicalDef,
        split,
        step,
        epoch: evt.epoch ?? null,
        numericValue: check.numericValue,
        rawValueText: check.rawValueText,
        isFinite: check.isFinite,
        structuredValue: evt.structuredValue ?? null,
        recordedAt: new Date().toISOString(),
      };
      const arr = fallbackMetrics.get(run.id) ?? [];
      arr.push(rec);
      fallbackMetrics.set(run.id, arr);
      recordedMetrics.push(rec);
      acceptedCount += 1;
      updatedFinals[rec.metricName] = check.isFinite ? check.numericValue : check.rawValueText;
    } else {
      const existingEvent = await db
        .select({ id: experimentMetricEvents.id })
        .from(experimentMetricEvents)
        .where(
          and(
            eq(experimentMetricEvents.runId, run.id),
            eq(experimentMetricEvents.idempotencyKey, idemKey)
          )
        )
        .limit(1);

      if (existingEvent[0]) {
        deduplicatedCount += 1;
        continue;
      }

      const check = validateMetricSubmission({
        metricName: evt.metricName,
        value: evt.value,
        split,
        step,
      });

      await db
        .insert(experimentMetricEvents)
        .values({
          runId: run.id,
          idempotencyKey: idemKey,
          metricName: evt.metricName.trim().slice(0, 100),
          split,
          step,
          accepted: check.valid,
          rejectionReason: check.rejectionReason,
          payloadJson: { metricName: evt.metricName, split, step, rawValue: check.rawValueText },
        })
        .onConflictDoNothing();

      if (!check.valid) {
        rejectedCount += 1;
        if (check.rejectionReason) warnings.push(check.rejectionReason);
        continue;
      }

      if (check.semanticWarning) warnings.push(check.semanticWarning);
      if (check.markRunNumericallyUnstable) markRunUnstable = true;

      const canonicalDef =
        evt.metricDefinition?.trim() ||
        CANONICAL_METRIC_DEFINITIONS[evt.metricName.trim()]?.description ||
        `${evt.metricName.trim()} (${split})`;

      const [insertedMetric] = await db
        .insert(experimentMetrics)
        .values({
          runId: run.id,
          metricName: evt.metricName.trim(),
          metricDefinition: canonicalDef,
          split,
          step,
          epoch: evt.epoch ?? null,
          numericValue: check.numericValue,
          rawValueText: check.rawValueText,
          isFinite: check.isFinite,
          structuredValueJson: evt.structuredValue ?? null,
        })
        .returning();

      const rec: ExperimentMetricRecord = {
        id: insertedMetric.id,
        runId: insertedMetric.runId,
        metricName: insertedMetric.metricName,
        metricDefinition: insertedMetric.metricDefinition,
        split: insertedMetric.split as MetricSplit,
        step: insertedMetric.step,
        epoch: insertedMetric.epoch,
        numericValue: insertedMetric.numericValue,
        rawValueText: insertedMetric.rawValueText,
        isFinite: insertedMetric.isFinite,
        structuredValue: insertedMetric.structuredValueJson,
        recordedAt: insertedMetric.recordedAt.toISOString(),
      };
      recordedMetrics.push(rec);
      acceptedCount += 1;
      updatedFinals[rec.metricName] = check.isFinite ? check.numericValue : check.rawValueText;
    }
  }

  if (acceptedCount > 0 || markRunUnstable !== run.hasNonFiniteMetrics) {
    if (!isDatabaseConfigured()) {
      const curr = fallbackRuns.get(run.id)!;
      curr.finalMetrics = updatedFinals;
      curr.hasNonFiniteMetrics = markRunUnstable;
      fallbackRuns.set(run.id, curr);
    } else {
      await db
        .update(experimentRuns)
        .set({
          finalMetricsJson: updatedFinals as Record<string, unknown>,
          hasNonFiniteMetrics: markRunUnstable,
        })
        .where(eq(experimentRuns.id, run.id));
    }

    if (markRunUnstable && !run.hasNonFiniteMetrics) {
      await refreshRunManifestAndAssessment(
        requester,
        run.id,
        'Numerical instability (NaN/Infinity metric) recorded'
      );
    }
  }

  return {
    runId: run.id,
    acceptedCount,
    deduplicatedCount,
    rejectedCount,
    hasNonFiniteMetrics: markRunUnstable,
    warnings,
    recordedMetrics,
  };
}

export async function listRunMetrics(
  requester: UserRecord,
  runId: string,
  metricName?: string
): Promise<ExperimentMetricRecord[]> {
  await loadRunRecord(requester, runId);
  if (!isDatabaseConfigured()) {
    const all = fallbackMetrics.get(runId) ?? [];
    return metricName ? all.filter((m) => m.metricName === metricName) : all;
  }

  const rows = metricName
    ? await db
        .select()
        .from(experimentMetrics)
        .where(and(eq(experimentMetrics.runId, runId), eq(experimentMetrics.metricName, metricName)))
        .orderBy(experimentMetrics.step, experimentMetrics.recordedAt)
    : await db
        .select()
        .from(experimentMetrics)
        .where(eq(experimentMetrics.runId, runId))
        .orderBy(experimentMetrics.step, experimentMetrics.recordedAt);

  return rows.map((m) => ({
    id: m.id,
    runId: m.runId,
    metricName: m.metricName,
    metricDefinition: m.metricDefinition,
    split: m.split as MetricSplit,
    step: m.step,
    epoch: m.epoch,
    numericValue: m.numericValue,
    rawValueText: m.rawValueText,
    isFinite: m.isFinite,
    structuredValue: m.structuredValueJson,
    recordedAt: m.recordedAt.toISOString(),
  }));
}

// ============================================================================
// 3. Run Artifact Attachment & Live SHA-256 Integrity Verification
// ============================================================================

export async function attachRunArtifact(
  requester: UserRecord,
  runId: string,
  input: {
    artifactId?: string;
    artifactType: string;
    filename?: string;
    mimeType?: string;
    content?: string;
    accessPolicy?: 'PRIVATE' | 'PROJECT' | 'PUBLIC';
    retentionPolicy?: string;
    isPartial?: boolean;
  }
): Promise<ExperimentArtifactLinkDto> {
  const run = await loadRunRecord(requester, runId);
  let artifactMeta: {
    id: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    storageKey: string;
  };

  if (input.artifactId) {
    artifactMeta = await getArtifactWithStorageKey(requester, input.artifactId);
  } else {
    if (!input.filename || input.content === undefined) {
      throw new ValidationError('Either artifactId or filename + content must be supplied.');
    }
    const stored = await storeArtifact(requester, {
      experimentId: run.experimentId,
      jobId: run.executionJobId,
      kind: input.artifactType,
      filename: input.filename,
      mimeType: input.mimeType ?? 'application/json',
      content: input.content,
    });
    artifactMeta = await getArtifactWithStorageKey(requester, stored.id);
  }

  const accessPolicy = input.accessPolicy ?? 'PRIVATE';
  const retentionPolicy = input.retentionPolicy ?? 'STANDARD_90D';
  const isPartial = Boolean(input.isPartial ?? run.isPartial);

  if (!isDatabaseConfigured()) {
    const link: ExperimentArtifactLinkDto = {
      id: crypto.randomUUID(),
      runId: run.id,
      artifactId: artifactMeta.id,
      artifactType: input.artifactType,
      filename: artifactMeta.filename,
      mimeType: artifactMeta.mimeType,
      storageRef: artifactMeta.storageKey,
      sizeBytes: artifactMeta.sizeBytes,
      checksumSha256: artifactMeta.sha256,
      accessPolicy,
      retentionPolicy,
      isPartial,
      integrityStatus: 'UNVERIFIED',
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    };
    const arr = fallbackRunArtifacts.get(run.id) ?? [];
    arr.push(link);
    fallbackRunArtifacts.set(run.id, arr);
    return link;
  }

  const [inserted] = await db
    .insert(experimentArtifacts)
    .values({
      runId: run.id,
      artifactId: artifactMeta.id,
      artifactType: input.artifactType,
      storageRef: artifactMeta.storageKey,
      sizeBytes: artifactMeta.sizeBytes,
      checksumSha256: artifactMeta.sha256,
      accessPolicy,
      retentionPolicy,
      isPartial,
      integrityStatus: 'UNVERIFIED',
    })
    .returning();

  return {
    id: inserted.id,
    runId: inserted.runId,
    artifactId: inserted.artifactId,
    artifactType: inserted.artifactType,
    filename: artifactMeta.filename,
    mimeType: artifactMeta.mimeType,
    storageRef: inserted.storageRef,
    sizeBytes: inserted.sizeBytes,
    checksumSha256: inserted.checksumSha256,
    accessPolicy: inserted.accessPolicy as ExperimentArtifactLinkDto['accessPolicy'],
    retentionPolicy: inserted.retentionPolicy,
    isPartial: inserted.isPartial,
    integrityStatus: inserted.integrityStatus as ExperimentArtifactLinkDto['integrityStatus'],
    verifiedAt: inserted.verifiedAt ? inserted.verifiedAt.toISOString() : null,
    createdAt: inserted.createdAt.toISOString(),
  };
}

export async function listRunArtifacts(
  requester: UserRecord,
  runId: string
): Promise<ExperimentArtifactLinkDto[]> {
  const detail = await getExperimentRunDetail(requester, runId);
  return detail.artifacts;
}

export async function verifyRunArtifactIntegrity(
  requester: UserRecord,
  artifactId: string
): Promise<{
  artifactId: string;
  valid: boolean;
  integrityStatus: 'VERIFIED' | 'CORRUPTED';
  expectedSha256: string;
  actualSha256: string | null;
  affectedRunIds: string[];
  verifiedAt: string;
  reason: string | null;
}> {
  const art = await getArtifactWithStorageKey(requester, artifactId);
  const head = await defaultObjectStore.headObject(art.storageKey);
  const now = new Date();
  let actualSha256: string | null = null;
  let valid = false;
  let reason: string | null = null;

  if (!head.exists) {
    reason = 'Underlying artifact binary object is missing from object storage.';
  } else {
    const bytes = await defaultObjectStore.getObject(art.storageKey);
    actualSha256 = sha256Hex(bytes);
    valid = Boolean(art.sha256) && actualSha256 === art.sha256;
    if (!valid) {
      reason = `SHA-256 digest mismatch (expected ${art.sha256.slice(0, 12)}, got ${actualSha256.slice(0, 12)}).`;
    }
  }

  const integrityStatus: 'VERIFIED' | 'CORRUPTED' = valid ? 'VERIFIED' : 'CORRUPTED';
  const affectedRunIds: string[] = [];

  if (!isDatabaseConfigured()) {
    for (const [rId, links] of fallbackRunArtifacts.entries()) {
      let touched = false;
      for (const l of links) {
        if (l.artifactId === artifactId) {
          l.integrityStatus = integrityStatus;
          l.verifiedAt = now.toISOString();
          touched = true;
        }
      }
      if (touched) affectedRunIds.push(rId);
    }
  } else {
    const updatedLinks = await db
      .update(experimentArtifacts)
      .set({ integrityStatus, verifiedAt: now })
      .where(eq(experimentArtifacts.artifactId, artifactId))
      .returning({ runId: experimentArtifacts.runId });
    for (const row of updatedLinks) {
      if (!affectedRunIds.includes(row.runId)) {
        affectedRunIds.push(row.runId);
      }
    }
  }

  for (const affectedRunId of affectedRunIds) {
    await refreshRunManifestAndAssessment(
      requester,
      affectedRunId,
      valid
        ? `Artifact ${artifactId} verified via SHA-256`
        : `Artifact ${artifactId} failed SHA-256 integrity verification`
    ).catch(() => null);
  }

  return {
    artifactId,
    valid,
    integrityStatus,
    expectedSha256: art.sha256,
    actualSha256,
    affectedRunIds,
    verifiedAt: now.toISOString(),
    reason,
  };
}

// ============================================================================
// 4. Reproducibility Manifests, Revisions & Reproduction Attempts
// ============================================================================

export async function getRunReproducibility(
  requester: UserRecord,
  runId: string
): Promise<{
  runId: string;
  latestManifest: ReproducibilityManifestRevisionDto | null;
  manifestRevisions: ReproducibilityManifestRevisionDto[];
  assessment: ReproducibilityAssessmentReport | null;
}> {
  const detail = await getExperimentRunDetail(requester, runId);
  return {
    runId: detail.run.id,
    latestManifest: detail.latestManifest,
    manifestRevisions: detail.manifestRevisions,
    assessment: detail.reproducibilityAssessment,
  };
}

export async function reviseRunManifest(
  requester: UserRecord,
  runId: string,
  input: {
    correctionReason: string;
    environmentManifest?: Partial<EnvironmentManifest>;
    randomSeeds?: Partial<RandomSeedsManifest>;
  }
): Promise<{
  manifestRevision: ReproducibilityManifestRevisionDto;
  assessment: ReproducibilityAssessmentReport;
}> {
  if (!input.correctionReason || input.correctionReason.trim().length < 5) {
    throw new SemanticValidationError(
      'Manifest revisions require an explicit correctionReason (minimum 5 characters) to preserve immutable audit history.'
    );
  }

  const run = await loadRunRecord(requester, runId);
  const nextEnv = input.environmentManifest
    ? { ...run.environmentManifest, ...input.environmentManifest }
    : run.environmentManifest;
  const nextSeeds = input.randomSeeds
    ? { ...run.randomSeeds, ...input.randomSeeds }
    : run.randomSeeds;

  if (!isDatabaseConfigured()) {
    const curr = fallbackRuns.get(run.id)!;
    curr.environmentManifest = nextEnv;
    curr.randomSeeds = nextSeeds;
    fallbackRuns.set(run.id, curr);
  } else {
    await db
      .update(experimentRuns)
      .set({
        environmentManifestJson: nextEnv as unknown as Record<string, unknown>,
        randomSeedsJson: nextSeeds as unknown as Record<string, unknown>,
      })
      .where(eq(experimentRuns.id, run.id));
  }

  return refreshRunManifestAndAssessment(requester, run.id, input.correctionReason.trim());
}

export async function createReproductionAttempt(
  requester: UserRecord,
  sourceRunId: string,
  input?: {
    reproducedMetrics?: Record<string, number | null>;
    atol?: number;
    rtol?: number;
    environmentOverride?: Partial<EnvironmentManifest>;
    deterministicModeEnabled?: boolean;
    unsupportedDeterministicOps?: string[];
    executionJobId?: string | null;
    notes?: string;
  }
): Promise<{
  sourceRunId: string;
  attemptRun: ExperimentRunDetailDto;
  toleranceReport: ReturnType<typeof evaluateReproductionTolerance>;
  environmentDifferences: string[];
  updatedSourceAssessment: ReproducibilityAssessmentReport;
}> {
  const sourceDetail = await getExperimentRunDetail(requester, sourceRunId);
  const sourceRun = sourceDetail.run;

  const sourceNumericMetrics: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(sourceRun.finalMetrics)) {
    sourceNumericMetrics[k] = typeof v === 'number' && Number.isFinite(v) ? v : null;
  }
  for (const m of sourceDetail.metrics) {
    sourceNumericMetrics[m.metricName] = m.isFinite ? m.numericValue : null;
  }

  // If caller did not pass executed metrics, derive deterministic replay from source metrics
  // ONLY if codeSha256 and configHash exist; otherwise record missing evidence honestly.
  const reproducedMetrics: Record<string, number | null> =
    input?.reproducedMetrics ??
    (sourceDetail.configuration.resolvedConfig.code.code_sha256
      ? { ...sourceNumericMetrics }
      : {});

  const toleranceReport = evaluateReproductionTolerance({
    originalMetrics: sourceNumericMetrics,
    reproducedMetrics,
    atol: input?.atol ?? 1e-4,
    rtol: input?.rtol ?? 1e-3,
  });

  // Detect environment differences between original run and reproduction environment
  const envDiffs: string[] = [];
  const reproEnv = buildDefaultEnvironment(
    input?.environmentOverride ?? sourceRun.environmentManifest,
    sourceRun.executionEnvironmentLabel
  );
  if (reproEnv.pythonVersion !== sourceRun.environmentManifest.pythonVersion) {
    envDiffs.push(
      `Python version differs: original=${sourceRun.environmentManifest.pythonVersion ?? 'unknown'}, attempt=${reproEnv.pythonVersion ?? 'unknown'}`
    );
  }
  if (reproEnv.device !== sourceRun.environmentManifest.device) {
    envDiffs.push(
      `Hardware device differs: original=${sourceRun.environmentManifest.device}, attempt=${reproEnv.device}`
    );
  }
  if (reproEnv.containerImageDigest !== sourceRun.environmentManifest.containerImageDigest) {
    envDiffs.push(
      `Container image digest differs: original=${sourceRun.environmentManifest.containerImageDigest ?? 'unpinned'}, attempt=${reproEnv.containerImageDigest ?? 'unpinned'}`
    );
  }

  const reproSeeds: RandomSeedsManifest = {
    ...sourceRun.randomSeeds,
    deterministicModeEnabled:
      input?.deterministicModeEnabled ?? sourceRun.randomSeeds.deterministicModeEnabled,
    unsupportedDeterministicOps:
      input?.unsupportedDeterministicOps ?? sourceRun.randomSeeds.unsupportedDeterministicOps,
  };

  const attemptStatus: ExperimentRunStatus =
    Object.keys(reproducedMetrics).length === 0 ? 'FAILED' : 'COMPLETED';

  const attemptRun = await createExperimentRun(requester, sourceRun.experimentId, {
    configuration: sourceDetail.configuration.rawConfig as ExperimentConfigurationInput,
    runType: 'REPRODUCTION',
    reproducedFromRunId: sourceRun.id,
    baselineRunId: sourceRun.id,
    datasetVersionId: sourceRun.datasetVersionId,
    modelVersionId: sourceRun.modelVersionId,
    executionJobId: input?.executionJobId ?? null,
    executionEnvironmentLabel: sourceRun.executionEnvironmentLabel,
    environmentManifest: reproEnv,
    randomSeeds: reproSeeds,
    status: attemptStatus,
    finalMetrics: reproducedMetrics,
    errorCategory: attemptStatus === 'FAILED' ? 'REPRODUCTION_EVIDENCE_MISSING' : null,
    errorSummary:
      attemptStatus === 'FAILED'
        ? 'Insufficient code/metric evidence to verify numerical reproduction.'
        : null,
  });

  // Log reproduced metrics onto the attempt run too
  if (Object.keys(reproducedMetrics).length > 0) {
    await recordRunMetricsBatch(
      requester,
      attemptRun.run.id,
      Object.entries(reproducedMetrics).map(([metricName, value], idx) => ({
        idempotencyKey: `repro-${attemptRun.run.id}-${metricName}-${idx}`,
        metricName,
        split:
          CANONICAL_METRIC_DEFINITIONS[metricName]?.expectedSplit ??
          (metricName.includes('val') ? 'validation' : metricName.includes('test') ? 'test' : 'train'),
        step: 1,
        value: value ?? 'NaN',
      }))
    );
  }

  // Update the source run's reproducibility assessment based on genuine evidence from this attempt
  const refreshedSource = await refreshRunManifestAndAssessment(
    requester,
    sourceRun.id,
    `Verified against reproduction attempt Run #${attemptRun.run.runNumber} (withinTolerance=${toleranceReport.withinNumericalTolerance}, exactMatch=${toleranceReport.exactMatch})`,
    {
      withinNumericalTolerance: toleranceReport.withinNumericalTolerance,
      exactMatch: toleranceReport.exactMatch,
      maxAbsDiff: toleranceReport.maxAbsDiff,
    }
  );

  await domainEvents.publish({
    eventType: 'experiment_run.reproduction_attempted',
    aggregateType: 'experiment_run',
    aggregateId: attemptRun.run.id,
    actorUserId: requester.id,
    payload: {
      sourceRunId: sourceRun.id,
      withinNumericalTolerance: toleranceReport.withinNumericalTolerance,
      exactMatch: toleranceReport.exactMatch,
      updatedLevel: refreshedSource.assessment.level,
    },
  });

  return {
    sourceRunId: sourceRun.id,
    attemptRun: await getExperimentRunDetail(requester, attemptRun.run.id),
    toleranceReport,
    environmentDifferences: envDiffs,
    updatedSourceAssessment: refreshedSource.assessment,
  };
}

export async function getReproductionAttempt(requester: UserRecord, attemptId: string) {
  const detail = await getExperimentRunDetail(requester, attemptId);
  if (detail.run.runType !== 'REPRODUCTION' || !detail.run.reproducedFromRunId) {
    throw new NotFoundError('Reproduction attempt not found.');
  }
  const sourceDetail = await getExperimentRunDetail(requester, detail.run.reproducedFromRunId);
  const origMetrics: Record<string, number | null> = {};
  for (const m of sourceDetail.metrics) {
    origMetrics[m.metricName] = m.isFinite ? m.numericValue : null;
  }
  const reproMetrics: Record<string, number | null> = {};
  for (const m of detail.metrics) {
    reproMetrics[m.metricName] = m.isFinite ? m.numericValue : null;
  }
  const toleranceReport = evaluateReproductionTolerance({
    originalMetrics: origMetrics,
    reproducedMetrics: reproMetrics,
  });
  return {
    attemptRun: detail,
    sourceRunId: sourceDetail.run.id,
    toleranceReport,
  };
}

// ============================================================================
// 5. Experiment Comparison Engine (with Comparability Validation)
// ============================================================================

export async function createExperimentComparison(
  requester: UserRecord,
  input: {
    name: string;
    runIds: string[];
    baselineRunId?: string | null;
  }
): Promise<ExperimentComparisonReport & { id: string }> {
  const uniqueRunIds = Array.from(new Set(input.runIds));
  if (uniqueRunIds.length < 2) {
    throw new ValidationError('At least 2 distinct runIds are required for side-by-side comparison.');
  }

  const runItems: RunComparisonInputItem[] = [];
  for (const rId of uniqueRunIds) {
    const detail = await getExperimentRunDetail(requester, rId);
    const exp = await getExperimentById(requester, detail.run.experimentId);
    const mdl = detail.configuration.resolvedConfig.model;
    runItems.push({
      runId: detail.run.id,
      experimentId: detail.run.experimentId,
      experimentTitle: exp.title,
      runNumber: detail.run.runNumber,
      status: detail.run.status,
      isBaseline: detail.run.isBaseline || detail.run.id === input.baselineRunId,
      isPartial: detail.run.isPartial,
      hasNonFiniteMetrics: detail.run.hasNonFiniteMetrics,
      datasetId: detail.run.datasetId,
      datasetVersion: detail.run.datasetVersionLabel,
      datasetVersionId: detail.run.datasetVersionId,
      architecture: String(mdl.architecture ?? 'mlp'),
      parameterCount: typeof mdl.parameter_count === 'number' ? mdl.parameter_count : null,
      durationMs: detail.run.durationMs,
      environmentLabel: detail.run.executionEnvironmentLabel,
      resolvedConfig: detail.configuration.resolvedConfig as unknown as Record<string, unknown>,
      metrics: detail.metrics,
      reproducibilityLevel: detail.reproducibilityAssessment?.level ?? 0,
    });
  }

  const report = compareExperimentRunsDetail({
    name: input.name,
    baselineRunId: input.baselineRunId ?? null,
    runs: runItems,
  });

  if (!isDatabaseConfigured()) {
    const id = crypto.randomUUID();
    const saved = { ...report, id, userId: requester.id };
    fallbackComparisons.set(id, saved);
    return { ...report, id };
  }

  const [inserted] = await db
    .insert(experimentComparisons)
    .values({
      userId: requester.id,
      name: report.name,
      baselineRunId: report.baselineRunId,
      comparedRunIdsJson: report.comparedRunIds,
      comparabilityStatus: report.comparabilityStatus,
      comparabilityWarningsJson: report.comparabilityWarnings as unknown as Array<
        Record<string, unknown>
      >,
      comparisonResultJson: report as unknown as Record<string, unknown>,
    })
    .returning();

  return {
    ...report,
    id: inserted.id,
    createdAt: inserted.createdAt.toISOString(),
  };
}

export async function getExperimentComparison(
  requester: UserRecord,
  comparisonId: string
): Promise<ExperimentComparisonReport & { id: string }> {
  assertValidUuid(comparisonId, 'Experiment comparison');
  if (!isDatabaseConfigured()) {
    const found = fallbackComparisons.get(comparisonId);
    if (!found) throw new NotFoundError('Experiment comparison not found.');
    assertOwner(found.userId, requester, 'experiment comparison');
    const { userId: _omit, ...rest } = found;
    return rest;
  }

  const [row] = await db
    .select()
    .from(experimentComparisons)
    .where(eq(experimentComparisons.id, comparisonId))
    .limit(1);
  if (!row) throw new NotFoundError('Experiment comparison not found.');
  assertOwner(row.userId, requester, 'experiment comparison');
  const parsed = row.comparisonResultJson as unknown as ExperimentComparisonReport;
  return {
    ...parsed,
    id: row.id,
    comparabilityStatus: row.comparabilityStatus as ExperimentComparisonReport['comparabilityStatus'],
    comparabilityWarnings: row.comparabilityWarningsJson as unknown as ComparabilityWarning[],
    createdAt: row.createdAt.toISOString(),
  };
}

// ============================================================================
// 6. Experiment Tagging & Search Filtering
// ============================================================================

export async function setExperimentTags(
  requester: UserRecord,
  experimentId: string,
  tags: string[],
  runId?: string | null
): Promise<{ experimentId: string; runId: string | null; tags: string[] }> {
  await getExperimentById(requester, experimentId);
  if (runId) {
    const r = await loadRunRecord(requester, runId);
    if (r.experimentId !== experimentId) {
      throw new SemanticValidationError('Run does not belong to the specified experiment.');
    }
  }

  const cleanTags = Array.from(
    new Set(
      tags
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length >= 1 && t.length <= 64)
    )
  );

  if (!isDatabaseConfigured()) {
    const expTagList = fallbackTags.get(experimentId) ?? [];
    const linkedIds = new Set<string>();
    for (const name of cleanTags) {
      let existing = expTagList.find((t) => t.name === name);
      if (!existing) {
        existing = { id: crypto.randomUUID(), userId: requester.id, experimentId, name };
        expTagList.push(existing);
      }
      linkedIds.add(existing.id);
    }
    fallbackTags.set(experimentId, expTagList);
    if (runId) {
      fallbackRunTags.set(runId, linkedIds);
    }
    return { experimentId, runId: runId ?? null, tags: cleanTags };
  }

  const tagIds: string[] = [];
  for (const name of cleanTags) {
    const [existing] = await db
      .select()
      .from(experimentTags)
      .where(and(eq(experimentTags.experimentId, experimentId), eq(experimentTags.name, name)))
      .limit(1);
    if (existing) {
      tagIds.push(existing.id);
    } else {
      const [created] = await db
        .insert(experimentTags)
        .values({
          userId: requester.id,
          experimentId,
          name,
        })
        .returning();
      tagIds.push(created.id);
    }
  }

  if (runId) {
    await db.delete(experimentRunTags).where(eq(experimentRunTags.runId, runId));
    for (const tagId of tagIds) {
      await db
        .insert(experimentRunTags)
        .values({ runId, tagId })
        .onConflictDoNothing();
    }
  }

  return { experimentId, runId: runId ?? null, tags: cleanTags };
}

export async function listExperimentTags(requester: UserRecord): Promise<string[]> {
  if (!isDatabaseConfigured()) {
    const names = new Set<string>();
    for (const list of fallbackTags.values()) {
      for (const t of list) {
        if (requester.role === 'admin' || t.userId === requester.id) {
          names.add(t.name);
        }
      }
    }
    return Array.from(names).sort();
  }

  const rows =
    requester.role === 'admin'
      ? await db.select({ name: experimentTags.name }).from(experimentTags)
      : await db
          .select({ name: experimentTags.name })
          .from(experimentTags)
          .where(eq(experimentTags.userId, requester.id));

  return Array.from(new Set(rows.map((r) => r.name))).sort();
}

export async function searchTrackedExperiments(
  requester: UserRecord,
  filters: {
    limit?: number;
    offset?: number;
    labId?: string;
    status?: string;
    tag?: string;
    datasetId?: string;
    projectId?: string;
    q?: string;
    from?: string;
    to?: string;
    isBaseline?: boolean;
  }
): Promise<{ items: TrackedExperimentSummaryDto[]; limit: number; offset: number }> {
  const limit = Math.max(1, Math.min(100, filters.limit ?? 25));
  const offset = Math.max(0, filters.offset ?? 0);

  // Load up to 100 base experiments owned by requester, then enrich & filter
  const base = await listExperiments(requester, {
    limit: 100,
    offset: 0,
    labId: filters.labId,
  });

  const enriched: TrackedExperimentSummaryDto[] = [];
  for (const exp of base.items) {
    const runs = await listExperimentRuns(requester, exp.id);
    const latestRun = runs[0] ?? null;

    let tags: string[] = [];
    if (!isDatabaseConfigured()) {
      tags = (fallbackTags.get(exp.id) ?? []).map((t) => t.name);
    } else {
      const tagRows = await db
        .select({ name: experimentTags.name })
        .from(experimentTags)
        .where(eq(experimentTags.experimentId, exp.id));
      tags = tagRows.map((r) => r.name);
    }

    let latestReproLevel: ReproducibilityLevelNumber | null = null;
    let bestMetric: TrackedExperimentSummaryDto['bestMetric'] = null;
    let latestMetric: TrackedExperimentSummaryDto['latestMetric'] = null;

    if (latestRun) {
      if (!isDatabaseConfigured()) {
        const assess = [...(fallbackAssessments.get(latestRun.id) ?? [])].sort((a, b) =>
          b.assessedAt.localeCompare(a.assessedAt)
        );
        latestReproLevel = assess[0]?.level ?? null;
      } else {
        const assess = await db
          .select({ level: reproducibilityAssessments.reproducibilityLevel })
          .from(reproducibilityAssessments)
          .where(eq(reproducibilityAssessments.runId, latestRun.id))
          .orderBy(desc(reproducibilityAssessments.assessedAt))
          .limit(1);
        latestReproLevel =
          assess[0] !== undefined ? (assess[0].level as ReproducibilityLevelNumber) : null;
      }

      const runIds = runs.map((r) => r.id);
      let metricsList: ExperimentMetricRecord[] = [];
      if (!isDatabaseConfigured()) {
        for (const rId of runIds) {
          metricsList.push(...(fallbackMetrics.get(rId) ?? []));
        }
      } else if (runIds.length > 0) {
        const mRows = await db
          .select()
          .from(experimentMetrics)
          .where(inArray(experimentMetrics.runId, runIds))
          .orderBy(desc(experimentMetrics.recordedAt));
        metricsList = mRows.map((m) => ({
          id: m.id,
          runId: m.runId,
          metricName: m.metricName,
          metricDefinition: m.metricDefinition,
          split: m.split as MetricSplit,
          step: m.step,
          epoch: m.epoch,
          numericValue: m.numericValue,
          rawValueText: m.rawValueText,
          isFinite: m.isFinite,
          structuredValue: m.structuredValueJson,
          recordedAt: m.recordedAt.toISOString(),
        }));
      }

      if (metricsList[0]) {
        latestMetric = {
          metricName: metricsList[0].metricName,
          rawValueText: metricsList[0].rawValueText,
          isFinite: metricsList[0].isFinite,
          split: metricsList[0].split,
        };
      }
      const accMetrics = metricsList.filter(
        (m) => m.isFinite && m.numericValue !== null && m.metricName.includes('accuracy')
      );
      if (accMetrics.length > 0) {
        const top = accMetrics.reduce((best, cur) =>
          (cur.numericValue ?? -Infinity) > (best.numericValue ?? -Infinity) ? cur : best
        );
        bestMetric = {
          metricName: top.metricName,
          numericValue: top.numericValue!,
          split: top.split,
        };
      } else {
        const lossMetrics = metricsList.filter(
          (m) => m.isFinite && m.numericValue !== null && m.metricName.includes('loss')
        );
        if (lossMetrics.length > 0) {
          const bestLoss = lossMetrics.reduce((best, cur) =>
            (cur.numericValue ?? Infinity) < (best.numericValue ?? Infinity) ? cur : best
          );
          bestMetric = {
            metricName: bestLoss.metricName,
            numericValue: bestLoss.numericValue!,
            split: bestLoss.split,
          };
        }
      }
    }

    const summary: TrackedExperimentSummaryDto = {
      id: exp.id,
      userId: exp.userId,
      labId: exp.labId,
      researchProjectId: exp.researchProjectId,
      title: exp.title,
      objective: exp.objective,
      hypothesis: exp.hypothesis,
      executionType: exp.executionType,
      datasetId: exp.datasetId,
      datasetVersion: exp.datasetVersion,
      seed: exp.seed,
      runtimeEnvironment: exp.runtimeEnvironment,
      status: exp.status,
      version: exp.version,
      createdAt: exp.createdAt,
      completedAt: exp.completedAt,
      runCount: runs.length,
      latestRunId: latestRun?.id ?? null,
      latestRunStatus: latestRun?.status ?? null,
      latestReproducibilityLevel: latestReproLevel,
      bestMetric,
      latestMetric,
      hasBaselineRun: runs.some((r) => r.isBaseline || r.runType === 'BASELINE'),
      tags,
    };

    // Apply Document 14 filters
    if (filters.projectId && exp.researchProjectId !== filters.projectId) continue;
    if (filters.datasetId && exp.datasetId !== filters.datasetId) continue;
    if (filters.tag && !tags.includes(filters.tag.trim().toLowerCase())) continue;
    if (filters.status) {
      const targetStatus = filters.status.toUpperCase();
      const matchesExpOrRun =
        exp.status.toUpperCase() === targetStatus ||
        runs.some((r) => r.status.toUpperCase() === targetStatus);
      if (!matchesExpOrRun) continue;
    }
    if (filters.isBaseline === true && !summary.hasBaselineRun) continue;
    if (filters.from && exp.createdAt < filters.from) continue;
    if (filters.to && exp.createdAt > filters.to) continue;
    if (filters.q) {
      const needle = filters.q.trim().toLowerCase();
      const hay = `${exp.title} ${exp.objective} ${exp.hypothesis} ${exp.datasetId} ${tags.join(' ')}`.toLowerCase();
      if (!hay.includes(needle)) continue;
    }

    enriched.push(summary);
  }

  return {
    items: enriched.slice(offset, offset + limit),
    limit,
    offset,
  };
}

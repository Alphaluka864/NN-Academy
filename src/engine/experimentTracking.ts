import {
  ComparabilityWarning,
  EnvironmentManifest,
  ExperimentComparisonReport,
  ExperimentConfigurationInput,
  ExperimentMetricRecord,
  ExperimentRunStatus,
  FrozenExperimentConfiguration,
  MetricSplit,
  RandomSeedsManifest,
  ReproducibilityAssessmentReport,
  ReproducibilityLevelLabel,
  ReproducibilityLevelNumber,
  ReproducibilityManifestDocument,
} from '../types/academy';

export const REPRODUCIBILITY_LEVEL_LABELS: Record<
  ReproducibilityLevelNumber,
  ReproducibilityLevelLabel
> = {
  0: 'Level 0: Traceable',
  1: 'Level 1: Configuration Reconstructable',
  2: 'Level 2: Operationally Reproducible',
  3: 'Level 3: Numerically Reproducible',
  4: 'Level 4: Deterministically Reproducible',
};

export const CANONICAL_METRIC_DEFINITIONS: Record<
  string,
  { expectedSplit: MetricSplit; description: string }
> = {
  train_loss: {
    expectedSplit: 'train',
    description: 'Mean objective loss computed on training mini-batches.',
  },
  validation_loss: {
    expectedSplit: 'validation',
    description: 'Mean objective loss computed on held-out validation split.',
  },
  val_loss: {
    expectedSplit: 'validation',
    description: 'Mean objective loss computed on held-out validation split.',
  },
  test_loss: {
    expectedSplit: 'test',
    description: 'Mean objective loss computed on final held-out test split.',
  },
  train_accuracy: {
    expectedSplit: 'train',
    description: 'Classification accuracy computed on training split.',
  },
  validation_accuracy: {
    expectedSplit: 'validation',
    description: 'Classification accuracy computed on validation split.',
  },
  val_accuracy: {
    expectedSplit: 'validation',
    description: 'Classification accuracy computed on validation split.',
  },
  test_accuracy: {
    expectedSplit: 'test',
    description: 'Classification accuracy computed on final test split.',
  },
  precision: {
    expectedSplit: 'validation',
    description: 'Positive predictive value TP / (TP + FP).',
  },
  recall: {
    expectedSplit: 'validation',
    description: 'True positive rate TP / (TP + FN).',
  },
  f1: {
    expectedSplit: 'validation',
    description: 'Harmonic mean of precision and recall.',
  },
};

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/**
 * Pure deterministic 64-bit-expanded hex digest (usable in both browser and Node workers
 * without external crypto dependency; backend artifact verification uses Node crypto SHA-256).
 */
export function computeDeterministicHashHex(input: unknown): string {
  const serialized = typeof input === 'string' ? input : stableStringify(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  let h3 = 0x811c9dc5 ^ 0x85ebca6b;
  let h4 = 0x811c9dc5 ^ 0xc2b2ae35;
  for (let i = 0; i < serialized.length; i++) {
    const c = serialized.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31 + i), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ ((c << 3) ^ i), 0x27d4eb2f) >>> 0;
  }
  return [h1, h2, h3, h4].map((n) => n.toString(16).padStart(8, '0')).join('');
}

export function resolveAndFreezeExperimentConfig(
  rawInput: ExperimentConfigurationInput & { seed?: number; datasetId?: string; datasetVersion?: string }
): FrozenExperimentConfiguration {
  const defaultsApplied: string[] = [];
  const validationIssues: Array<{ severity: 'ERROR' | 'WARNING'; code: string; message: string }> = [];
  const leakageWarnings: Array<{ code: string; severity: 'WARNING' | 'CRITICAL'; message: string }> =
    [];

  const rawModel = (rawInput.model ?? {}) as Record<string, unknown>;
  const rawTraining = (rawInput.training ?? {}) as Record<string, unknown>;
  const rawEval = (rawInput.evaluation ?? {}) as Record<string, unknown>;
  const rawDataset = (rawInput.dataset ?? {}) as Record<string, unknown>;
  const rawCode = (rawInput.code ?? {}) as Record<string, unknown>;
  const rawRandomness = (rawInput.randomness ?? {}) as Record<string, unknown>;

  const pick = <T>(
    source: Record<string, unknown>,
    key: string,
    fallback: T,
    fullKey: string
  ): T => {
    if (source[key] !== undefined && source[key] !== null) {
      return source[key] as T;
    }
    defaultsApplied.push(`${fullKey}=${JSON.stringify(fallback)}`);
    return fallback;
  };

  const defaultSeed = typeof rawInput.seed === 'number' ? rawInput.seed : 42;

  const resolvedModel: Record<string, unknown> = {
    ...rawModel,
    architecture: pick(rawModel, 'architecture', 'mlp', 'model.architecture'),
    activation: pick(rawModel, 'activation', 'relu', 'model.activation'),
    initialization: pick(rawModel, 'initialization', 'xavier', 'model.initialization'),
  };

  const learningRate = pick(rawTraining, 'learning_rate', 0.001, 'training.learning_rate');
  const batchSize = pick(rawTraining, 'batch_size', 32, 'training.batch_size');
  const epochs = pick(rawTraining, 'epochs', 50, 'training.epochs');
  const resolvedTraining: Record<string, unknown> = {
    ...rawTraining,
    optimizer: pick(rawTraining, 'optimizer', 'adam', 'training.optimizer'),
    learning_rate: learningRate,
    batch_size: batchSize,
    epochs,
    loss_function: pick(rawTraining, 'loss_function', 'cross_entropy', 'training.loss_function'),
    regularization: pick(rawTraining, 'regularization', { l2: 0 }, 'training.regularization'),
    scheduler: pick(rawTraining, 'scheduler', null, 'training.scheduler'),
    gradient_clipping: pick(rawTraining, 'gradient_clipping', null, 'training.gradient_clipping'),
    mixed_precision: pick(rawTraining, 'mixed_precision', false, 'training.mixed_precision'),
  };

  const resolvedEvaluation: Record<string, unknown> = {
    ...rawEval,
    metrics: pick(rawEval, 'metrics', ['validation_loss', 'validation_accuracy'], 'evaluation.metrics'),
    metric_definitions: pick(
      rawEval,
      'metric_definitions',
      {
        train_loss: CANONICAL_METRIC_DEFINITIONS.train_loss.description,
        validation_loss: CANONICAL_METRIC_DEFINITIONS.validation_loss.description,
        validation_accuracy: CANONICAL_METRIC_DEFINITIONS.validation_accuracy.description,
      },
      'evaluation.metric_definitions'
    ),
    split_method: pick(rawEval, 'split_method', 'stratified', 'evaluation.split_method'),
    split_proportions: pick(rawEval, 'split_proportions', [0.7, 0.15, 0.15], 'evaluation.split_proportions'),
    split_seed: pick(rawEval, 'split_seed', defaultSeed, 'evaluation.split_seed'),
    stratified: pick(rawEval, 'stratified', true, 'evaluation.stratified'),
    preprocessing_fitted_on: pick(
      rawEval,
      'preprocessing_fitted_on',
      'train_only',
      'evaluation.preprocessing_fitted_on'
    ),
  };

  const resolvedDataset: Record<string, unknown> = {
    ...rawDataset,
    dataset_id:
      (rawDataset.dataset_id as string | undefined) ?? rawInput.datasetId ?? 'xor',
    dataset_version:
      (rawDataset.dataset_version as string | undefined) ?? rawInput.datasetVersion ?? '1.0.0',
    dataset_version_id: rawDataset.dataset_version_id ?? null,
    dataset_checksum_sha256: rawDataset.dataset_checksum_sha256 ?? null,
    preprocessing: pick(rawDataset, 'preprocessing', { normalized: false }, 'dataset.preprocessing'),
  };

  const resolvedCode: Record<string, unknown> = {
    ...rawCode,
    entrypoint: pick(rawCode, 'entrypoint', 'workspace.py', 'code.entrypoint'),
    code_version: pick(rawCode, 'code_version', 'workspace-snapshot', 'code.code_version'),
  };

  const resolvedRandomness: Record<string, unknown> = {
    ...rawRandomness,
    python_seed: pick(rawRandomness, 'python_seed', defaultSeed, 'randomness.python_seed'),
    numpy_seed: pick(rawRandomness, 'numpy_seed', defaultSeed, 'randomness.numpy_seed'),
    pytorch_seed: pick(rawRandomness, 'pytorch_seed', defaultSeed, 'randomness.pytorch_seed'),
    cuda_seed: pick(rawRandomness, 'cuda_seed', null, 'randomness.cuda_seed'),
    dataloader_seed: pick(rawRandomness, 'dataloader_seed', defaultSeed, 'randomness.dataloader_seed'),
    split_seed: resolvedEvaluation.split_seed,
    init_seed: pick(rawRandomness, 'init_seed', defaultSeed, 'randomness.init_seed'),
    deterministic_mode_requested: pick(
      rawRandomness,
      'deterministic_mode_requested',
      false,
      'randomness.deterministic_mode_requested'
    ),
  };

  // Validate numeric hyperparameters
  if (typeof learningRate !== 'number' || !Number.isFinite(learningRate) || learningRate <= 0) {
    validationIssues.push({
      severity: 'ERROR',
      code: 'INVALID_LEARNING_RATE',
      message: 'training.learning_rate must be a finite positive number.',
    });
  } else if (learningRate > 1.0) {
    validationIssues.push({
      severity: 'WARNING',
      code: 'HIGH_LEARNING_RATE_RISK',
      message: `training.learning_rate=${learningRate} is very high and may cause divergence or NaN loss.`,
    });
  }

  if (typeof batchSize !== 'number' || !Number.isInteger(batchSize) || batchSize < 1) {
    validationIssues.push({
      severity: 'ERROR',
      code: 'INVALID_BATCH_SIZE',
      message: 'training.batch_size must be a positive integer >= 1.',
    });
  }

  if (typeof epochs !== 'number' || !Number.isInteger(epochs) || epochs < 1) {
    validationIssues.push({
      severity: 'ERROR',
      code: 'INVALID_EPOCHS',
      message: 'training.epochs must be a positive integer >= 1.',
    });
  }

  // Document 14 Section 6.5 Data Leakage Risks
  if (resolvedEvaluation.preprocessing_fitted_on === 'full_dataset') {
    leakageWarnings.push({
      code: 'PREPROCESSING_FULL_DATASET_LEAKAGE',
      severity: 'CRITICAL',
      message:
        'Preprocessing (scaling/normalization/imputation) was marked as fitted on the full dataset before splitting. Fit transformers strictly on the training split.',
    });
  }
  if (resolvedEvaluation.has_overlapping_split_ids === true) {
    leakageWarnings.push({
      code: 'OVERLAPPING_SPLIT_SAMPLES',
      severity: 'CRITICAL',
      message:
        'Duplicate or overlapping sample identifiers detected across train/validation/test splits.',
    });
  }
  if (resolvedEvaluation.split_method === 'random' && resolvedEvaluation.temporal_column) {
    leakageWarnings.push({
      code: 'TEMPORAL_SPLIT_LEAKAGE',
      severity: 'WARNING',
      message: `Temporal column '${String(resolvedEvaluation.temporal_column)}' present with random splitting; future samples may leak into training.`,
    });
  }
  if (resolvedEvaluation.stratified === false) {
    leakageWarnings.push({
      code: 'UNSTRATIFIED_SPLIT',
      severity: 'WARNING',
      message: 'Stratification disabled; minority class balance may vary across splits.',
    });
  }

  const resolvedConfig = {
    model: resolvedModel,
    training: resolvedTraining,
    evaluation: resolvedEvaluation,
    dataset: resolvedDataset,
    code: resolvedCode,
    randomness: resolvedRandomness,
  };

  return {
    schemaVersion: '1.4.0',
    rawConfig: rawInput as Record<string, unknown>,
    resolvedConfig,
    defaultsApplied,
    validationIssues,
    leakageWarnings,
    configHash: computeDeterministicHashHex(resolvedConfig),
    frozenAt: new Date().toISOString(),
  };
}

export interface MetricValidationResult {
  valid: boolean;
  isFinite: boolean;
  numericValue: number | null;
  rawValueText: string;
  semanticWarning: string | null;
  rejectionReason: string | null;
  markRunNumericallyUnstable: boolean;
}

export function validateMetricSubmission(input: {
  metricName: string;
  value: unknown;
  split?: MetricSplit;
  step?: number;
}): MetricValidationResult {
  const name = input.metricName.trim();
  if (!name || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(name)) {
    return {
      valid: false,
      isFinite: false,
      numericValue: null,
      rawValueText: String(input.value ?? ''),
      semanticWarning: null,
      rejectionReason: 'Metric name must be 1–100 alphanumeric/underscore/dot characters.',
      markRunNumericallyUnstable: false,
    };
  }

  let semanticWarning: string | null = null;
  const canonical = CANONICAL_METRIC_DEFINITIONS[name];
  if (canonical && input.split && canonical.expectedSplit !== input.split) {
    semanticWarning = `Metric '${name}' semantically belongs to split '${canonical.expectedSplit}' but was logged under '${input.split}'.`;
  }

  // Handle explicit string NaN / Infinity from JSON payloads
  if (typeof input.value === 'string') {
    const trimmed = input.value.trim();
    if (/^(nan|inf|-inf|\+inf|infinity|-infinity|\+infinity)$/i.test(trimmed)) {
      return {
        valid: true,
        isFinite: false,
        numericValue: null,
        rawValueText: trimmed,
        semanticWarning,
        rejectionReason: null,
        markRunNumericallyUnstable: true,
      };
    }
    const parsedNum = Number(trimmed);
    if (!Number.isNaN(parsedNum) && trimmed !== '') {
      if (!Number.isFinite(parsedNum)) {
        return {
          valid: true,
          isFinite: false,
          numericValue: null,
          rawValueText: trimmed,
          semanticWarning,
          rejectionReason: null,
          markRunNumericallyUnstable: true,
        };
      }
      return {
        valid: true,
        isFinite: true,
        numericValue: parsedNum,
        rawValueText: String(parsedNum),
        semanticWarning,
        rejectionReason: null,
        markRunNumericallyUnstable: false,
      };
    }
    return {
      valid: false,
      isFinite: false,
      numericValue: null,
      rawValueText: trimmed,
      semanticWarning,
      rejectionReason: `Invalid non-numeric metric string '${trimmed}'.`,
      markRunNumericallyUnstable: false,
    };
  }

  if (typeof input.value !== 'number') {
    return {
      valid: false,
      isFinite: false,
      numericValue: null,
      rawValueText: String(input.value),
      semanticWarning,
      rejectionReason: 'Metric scalar value must be a number or explicit NaN/Infinity literal.',
      markRunNumericallyUnstable: false,
    };
  }

  if (Number.isNaN(input.value) || !Number.isFinite(input.value)) {
    return {
      valid: true,
      isFinite: false,
      numericValue: null,
      rawValueText: Number.isNaN(input.value) ? 'NaN' : input.value > 0 ? 'Infinity' : '-Infinity',
      semanticWarning,
      rejectionReason: null,
      markRunNumericallyUnstable: true,
    };
  }

  return {
    valid: true,
    isFinite: true,
    numericValue: input.value,
    rawValueText: String(input.value),
    semanticWarning,
    rejectionReason: null,
    markRunNumericallyUnstable: false,
  };
}

export function buildReproducibilityManifest(input: {
  experimentId: string;
  runId: string;
  runNumber: number;
  experimentName: string;
  description: string;
  createdAt: string;
  revisionNumber?: number;
  correctionReason?: string | null;
  frozenConfig: FrozenExperimentConfiguration;
  randomSeeds: RandomSeedsManifest;
  environment: EnvironmentManifest;
  executionJobId: string | null;
  workerType: string;
  resourceAllocation: Record<string, unknown>;
  startedAt: string | null;
  endedAt: string | null;
  finalStatus: ExperimentRunStatus;
  finalMetrics: Record<string, number | string | null>;
  hasNonFiniteMetrics: boolean;
  isPartial: boolean;
  bestCheckpointRef?: string | null;
  finalCheckpointRef?: string | null;
  modelVersionId?: string | null;
  parameterCount?: number | null;
  artifacts: Array<{
    artifactId: string;
    artifactType: string;
    filename: string;
    sha256: string;
    integrityStatus: string;
  }>;
}): ReproducibilityManifestDocument {
  const { resolvedConfig } = input.frozenConfig;
  const ds = resolvedConfig.dataset;
  const tr = resolvedConfig.training;
  const mdl = resolvedConfig.model;
  const code = resolvedConfig.code;
  const ev = resolvedConfig.evaluation;

  return {
    manifestSchemaVersion: '1.4.0',
    revisionNumber: input.revisionNumber ?? 1,
    correctionReason: input.correctionReason ?? null,
    generatedAt: new Date().toISOString(),
    experimentIdentity: {
      experimentId: input.experimentId,
      runId: input.runId,
      runNumber: input.runNumber,
      experimentName: input.experimentName,
      description: input.description,
      createdAt: input.createdAt,
    },
    codeIdentity: {
      sourceRepository: (code.source_repository as string | null) ?? null,
      commitHash: (code.commit_hash as string | null) ?? null,
      codeVersion: (code.code_version as string | null) ?? null,
      entrypoint: (code.entrypoint as string | null) ?? 'workspace.py',
      codeSha256: (code.code_sha256 as string | null) ?? null,
    },
    dataIdentity: {
      datasetId: String(ds.dataset_id ?? 'xor'),
      datasetVersion: String(ds.dataset_version ?? '1.0.0'),
      datasetVersionId: (ds.dataset_version_id as string | null) ?? null,
      datasetChecksumSha256: (ds.dataset_checksum_sha256 as string | null) ?? null,
      splitManifest: {
        splitMethod: ev.split_method ?? 'stratified',
        splitProportions: ev.split_proportions ?? [0.7, 0.15, 0.15],
        splitSeed: ev.split_seed ?? input.randomSeeds.splitSeed ?? null,
        stratified: Boolean(ev.stratified ?? true),
      },
      preprocessingConfig: (ds.preprocessing as Record<string, unknown>) ?? {},
    },
    modelIdentity: {
      architecture: String(mdl.architecture ?? 'mlp'),
      modelConfig: mdl,
      initializationMethod: String(mdl.initialization ?? 'xavier'),
      parameterCount:
        input.parameterCount ??
        (typeof mdl.parameter_count === 'number' ? mdl.parameter_count : null),
      modelVersionId: input.modelVersionId ?? null,
    },
    trainingConfiguration: {
      optimizer: String(tr.optimizer ?? 'adam'),
      learningRate: typeof tr.learning_rate === 'number' ? tr.learning_rate : null,
      batchSize: typeof tr.batch_size === 'number' ? tr.batch_size : null,
      epochs: typeof tr.epochs === 'number' ? tr.epochs : null,
      lossFunction: String(tr.loss_function ?? 'cross_entropy'),
      regularization: (tr.regularization as Record<string, unknown>) ?? {},
      scheduler: (tr.scheduler as string | null) ?? null,
      gradientClipping: typeof tr.gradient_clipping === 'number' ? tr.gradient_clipping : null,
      mixedPrecision: Boolean(tr.mixed_precision ?? false),
    },
    randomness: input.randomSeeds,
    environment: input.environment,
    execution: {
      executionJobId: input.executionJobId,
      workerType: input.workerType,
      device: input.environment.device,
      resourceAllocation: input.resourceAllocation,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      finalStatus: input.finalStatus,
    },
    results: {
      finalMetrics: input.finalMetrics,
      hasNonFiniteMetrics: input.hasNonFiniteMetrics,
      isPartial: input.isPartial,
      bestCheckpointRef: input.bestCheckpointRef ?? null,
      finalCheckpointRef: input.finalCheckpointRef ?? null,
      evaluationConfig: ev,
      artifactRefs: input.artifacts,
    },
  };
}

export function assessRunReproducibility(input: {
  runId: string;
  manifestId?: string | null;
  manifest: ReproducibilityManifestDocument;
  configHash: string;
  reproducedRunMatch?: {
    withinNumericalTolerance: boolean;
    exactMatch: boolean;
    maxAbsDiff: number | null;
  } | null;
}): ReproducibilityAssessmentReport {
  const m = input.manifest;
  const availableInputs: string[] = [];
  const missingInputs: string[] = [];
  const environmentDifferences: string[] = [];
  const determinismLimitations: string[] = [];

  // Check evidence availability
  if (input.configHash) {
    availableInputs.push(`Frozen configuration snapshot (${input.configHash.slice(0, 12)})`);
  } else {
    missingInputs.push('Frozen configuration snapshot hash');
  }

  if (m.codeIdentity.codeSha256) {
    availableInputs.push(`Code archive SHA-256 (${m.codeIdentity.codeSha256.slice(0, 12)})`);
  } else {
    missingInputs.push('Immutable source code SHA-256 checksum');
  }

  if (m.dataIdentity.datasetChecksumSha256) {
    availableInputs.push(
      `Dataset ${m.dataIdentity.datasetId}@${m.dataIdentity.datasetVersion} SHA-256 (${m.dataIdentity.datasetChecksumSha256.slice(0, 12)})`
    );
  } else if (m.dataIdentity.datasetId) {
    availableInputs.push(
      `Built-in dataset descriptor (${m.dataIdentity.datasetId}@${m.dataIdentity.datasetVersion})`
    );
    missingInputs.push('Pinned dataset version content SHA-256 checksum');
  } else {
    missingInputs.push('Dataset identifier and version');
  }

  if (m.environment.pythonVersion && Object.keys(m.environment.dependencyLockfile).length > 0) {
    availableInputs.push(
      `Pinned runtime dependencies (Python ${m.environment.pythonVersion})`
    );
  } else {
    missingInputs.push('Locked Python & library dependency manifest');
  }

  if (m.environment.containerImageDigest) {
    availableInputs.push(`Runtime image digest (${m.environment.containerImageDigest.slice(0, 18)})`);
  } else {
    missingInputs.push('Immutable container image digest');
  }

  const anySeedRecorded =
    m.randomness.pythonSeed !== null ||
    m.randomness.numpySeed !== null ||
    m.randomness.pytorchSeed !== null ||
    m.randomness.initSeed !== null;

  if (anySeedRecorded) {
    availableInputs.push(
      `Random seeds recorded (py=${m.randomness.pythonSeed ?? '-'}, np=${m.randomness.numpySeed ?? '-'}, torch=${m.randomness.pytorchSeed ?? '-'})`
    );
  } else {
    missingInputs.push('Random seed configuration');
  }

  // Corrupted or incomplete artifacts?
  const hasCorruptedArtifact = m.results.artifactRefs.some(
    (a) => a.integrityStatus === 'CORRUPTED'
  );
  const hasVerifiedArtifact = m.results.artifactRefs.some(
    (a) => a.integrityStatus === 'VERIFIED'
  );
  const dataIntegrityStatus: 'VERIFIED' | 'UNVERIFIED' | 'COMPROMISED' = hasCorruptedArtifact
    ? 'COMPROMISED'
    : m.dataIdentity.datasetChecksumSha256 || hasVerifiedArtifact
      ? 'VERIFIED'
      : 'UNVERIFIED';

  if (hasCorruptedArtifact) {
    missingInputs.push('Unverified/corrupted artifact checksum failed validation');
  }

  // Section 12.2 & 12.3 Explicit Determinism Limitations (Never naively claim seed == deterministic!)
  determinismLimitations.push(
    'A recorded random seed alone does not guarantee bitwise-identical outputs across different CPUs, GPU architectures, or library versions.'
  );
  if (!m.randomness.deterministicModeRequested) {
    determinismLimitations.push(
      'Deterministic execution mode was NOT requested; parallel reduction kernels and allocator ordering may vary.'
    );
  } else if (!m.randomness.deterministicModeEnabled) {
    determinismLimitations.push(
      'Deterministic execution mode was requested but could not be verified as fully enabled on the target runtime.'
    );
  }
  if (m.randomness.unsupportedDeterministicOps.length > 0) {
    determinismLimitations.push(
      `Unsupported deterministic operations reported: ${m.randomness.unsupportedDeterministicOps.join(', ')}.`
    );
  }
  if (m.environment.device.toLowerCase().includes('cuda') || m.environment.cudaVersion) {
    determinismLimitations.push(
      'CUDA atomic reduction order and cuDNN kernel autotuning can introduce non-determinism across GPU runs.'
    );
  }
  if (m.results.hasNonFiniteMetrics) {
    determinismLimitations.push(
      'Run experienced non-finite (NaN/Infinity) metrics; numerical instability compromises reproducible convergence.'
    );
  }

  // Evaluate Reproducibility Level (0..4) from strict evidence
  let level: ReproducibilityLevelNumber = 0;
  const hasConfig = Boolean(input.configHash && m.modelIdentity.architecture);
  const hasOperationalInputs =
    hasConfig &&
    Boolean(m.codeIdentity.codeSha256) &&
    Boolean(m.environment.pythonVersion) &&
    !hasCorruptedArtifact &&
    m.execution.finalStatus === 'COMPLETED' &&
    !m.results.hasNonFiniteMetrics;

  if (hasConfig) {
    level = 1;
  }
  if (hasOperationalInputs) {
    level = 2;
  }
  if (
    hasOperationalInputs &&
    anySeedRecorded &&
    input.reproducedRunMatch?.withinNumericalTolerance
  ) {
    level = 3;
  }
  if (
    level === 3 &&
    m.randomness.deterministicModeRequested &&
    m.randomness.deterministicModeEnabled &&
    m.randomness.unsupportedDeterministicOps.length === 0 &&
    Boolean(m.environment.containerImageDigest) &&
    Boolean(m.dataIdentity.datasetChecksumSha256) &&
    input.reproducedRunMatch?.exactMatch
  ) {
    level = 4;
  }

  const reproductionProcedure = [
    `1. Restore frozen configuration snapshot (${input.configHash.slice(0, 12)}) and verify hyperparameters.`,
    m.dataIdentity.datasetVersionId
      ? `2. Mount immutable dataset version ${m.dataIdentity.datasetVersionId} and verify SHA-256 checksum.`
      : `2. Load dataset '${m.dataIdentity.datasetId}' (${m.dataIdentity.datasetVersion}) with split seed ${String(m.dataIdentity.splitManifest.splitSeed ?? 'default')}.`,
    `3. Provision runtime ${m.environment.containerImageRef ?? m.execution.workerType} (Python ${m.environment.pythonVersion ?? 'unknown'}).`,
    `4. Seed RNGs (python=${m.randomness.pythonSeed ?? 'unset'}, numpy=${m.randomness.numpySeed ?? 'unset'}, torch=${m.randomness.pytorchSeed ?? 'unset'}) and execute '${m.codeIdentity.entrypoint ?? 'workspace.py'}'.`,
    '5. Launch as a separate reproduction run and compare metrics within defined numerical tolerance.',
  ];

  const summaryNote =
    level === 4
      ? 'Verified exact deterministic reproduction under locked runtime digest, deterministic flags, and verified dataset checksum.'
      : level === 3
        ? 'Independent reproduction attempt matched within defined numerical tolerances; hardware/kernel determinism constraints remain.'
        : level === 2
          ? 'All code, configuration, and runtime dependencies are preserved to rerun the experiment. Run a reproduction attempt to verify numerical equivalence.'
          : level === 1
            ? 'Configuration and architecture are reconstructable, but missing verified code/data/container digests prevent guaranteed operational replay.'
            : 'Traceable attempt record only; key artifacts or successful completion evidence are incomplete.';

  return {
    runId: input.runId,
    manifestId: input.manifestId ?? null,
    level,
    levelLabel: REPRODUCIBILITY_LEVEL_LABELS[level],
    dataIntegrityStatus,
    availableInputs,
    missingInputs,
    environmentDifferences,
    determinismLimitations,
    reproductionProcedure,
    summaryNote,
    assessedAt: new Date().toISOString(),
  };
}

export interface RunComparisonInputItem {
  runId: string;
  experimentId: string;
  experimentTitle: string;
  runNumber: number;
  status: ExperimentRunStatus;
  isBaseline: boolean;
  isPartial: boolean;
  hasNonFiniteMetrics: boolean;
  datasetId: string;
  datasetVersion: string;
  datasetVersionId: string | null;
  architecture: string;
  parameterCount: number | null;
  durationMs: number | null;
  environmentLabel: string;
  resolvedConfig: Record<string, unknown>;
  metrics: ExperimentMetricRecord[];
  reproducibilityLevel: ReproducibilityLevelNumber;
}

function flattenConfigPaths(
  obj: unknown,
  prefix = '',
  out: Record<string, unknown> = {}
): Record<string, unknown> {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) out[prefix] = obj;
    return out;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      flattenConfigPaths(v, next, out);
    } else {
      out[next] = v;
    }
  }
  return out;
}

export function compareExperimentRunsDetail(input: {
  name: string;
  baselineRunId?: string | null;
  runs: RunComparisonInputItem[];
}): ExperimentComparisonReport {
  const warnings: ComparabilityWarning[] = [];
  const runIds = input.runs.map((r) => r.runId);
  const baselineId =
    input.baselineRunId ?? input.runs.find((r) => r.isBaseline)?.runId ?? input.runs[0]?.runId ?? null;

  // 1. Comparability validation (Document 14 Section 13.3)
  const datasetSet = new Set(input.runs.map((r) => r.datasetId));
  if (datasetSet.size > 1) {
    warnings.push({
      code: 'DIFFERENT_DATASET',
      severity: 'CRITICAL',
      message: `Runs trained on different datasets (${Array.from(datasetSet).join(' vs ')}). Metric comparison is invalid across distinct datasets.`,
      affectedRunIds: runIds,
    });
  }

  const dsVersionSet = new Set(
    input.runs.map((r) => `${r.datasetId}@${r.datasetVersion}:${r.datasetVersionId ?? 'none'}`)
  );
  if (datasetSet.size === 1 && dsVersionSet.size > 1) {
    warnings.push({
      code: 'DIFFERENT_DATASET_VERSION',
      severity: 'WARNING',
      message: 'Runs used different dataset versions or snapshots; shifts may reflect data changes rather than model improvements.',
      affectedRunIds: runIds,
    });
  }

  const preprocessingSignatures = new Set(
    input.runs.map((r) =>
      stableStringify(
        ((r.resolvedConfig.dataset as Record<string, unknown> | undefined)?.preprocessing) ?? {}
      )
    )
  );
  if (preprocessingSignatures.size > 1) {
    warnings.push({
      code: 'DIFFERENT_PREPROCESSING',
      severity: 'WARNING',
      message: 'Preprocessing pipelines differ between compared runs.',
      affectedRunIds: runIds,
    });
  }

  const splitSignatures = new Set(
    input.runs.map((r) => {
      const ev = (r.resolvedConfig.evaluation as Record<string, unknown> | undefined) ?? {};
      return stableStringify({
        split_method: ev.split_method,
        split_proportions: ev.split_proportions,
        split_seed: ev.split_seed,
      });
    })
  );
  if (splitSignatures.size > 1) {
    warnings.push({
      code: 'DIFFERENT_SPLIT',
      severity: 'CRITICAL',
      message: 'Evaluation splits or split seeds differ between runs; validation metrics are not measured on identical held-out samples.',
      affectedRunIds: runIds,
    });
  }

  const partialRuns = input.runs.filter((r) => r.isPartial || r.status !== 'COMPLETED');
  if (partialRuns.length > 0) {
    warnings.push({
      code: 'PARTIAL_OR_FAILED_RUN',
      severity: 'WARNING',
      message: `Contains non-completed or partial runs (${partialRuns.map((r) => `Run #${r.runNumber}:${r.status}`).join(', ')}).`,
      affectedRunIds: partialRuns.map((r) => r.runId),
    });
  }

  const unstableRuns = input.runs.filter((r) => r.hasNonFiniteMetrics);
  if (unstableRuns.length > 0) {
    warnings.push({
      code: 'NON_FINITE_METRICS',
      severity: 'CRITICAL',
      message: 'One or more compared runs recorded non-finite (NaN/Infinity) metrics.',
      affectedRunIds: unstableRuns.map((r) => r.runId),
    });
  }

  // 2. Metric semantic consistency check
  const metricGroups = new Map<
    string,
    {
      metricName: string;
      split: string;
      definitions: Set<string>;
      latestByRun: Map<string, ExperimentMetricRecord>;
    }
  >();
  for (const r of input.runs) {
    for (const m of r.metrics) {
      const key = `${m.metricName}::${m.split}`;
      if (!metricGroups.has(key)) {
        metricGroups.set(key, {
          metricName: m.metricName,
          split: m.split,
          definitions: new Set<string>(),
          latestByRun: new Map(),
        });
      }
      const grp = metricGroups.get(key)!;
      grp.definitions.add(m.metricDefinition);
      const prev = grp.latestByRun.get(r.runId);
      if (!prev || m.step >= prev.step) {
        grp.latestByRun.set(r.runId, m);
      }
    }
  }

  for (const grp of metricGroups.values()) {
    if (grp.definitions.size > 1) {
      warnings.push({
        code: 'DIFFERENT_METRIC_DEFINITION',
        severity: 'CRITICAL',
        message: `Metric '${grp.metricName}' (${grp.split}) has inconsistent semantic definitions across runs.`,
        affectedRunIds: runIds,
      });
    }
  }

  // 3. Config diffing
  const flattenedByRun = new Map<string, Record<string, unknown>>();
  const allPaths = new Set<string>();
  for (const r of input.runs) {
    const flat = flattenConfigPaths(r.resolvedConfig);
    flattenedByRun.set(r.runId, flat);
    Object.keys(flat).forEach((k) => allPaths.add(k));
  }
  const configDiffs: ExperimentComparisonReport['configDiffs'] = [];
  for (const p of Array.from(allPaths).sort()) {
    const vals = input.runs.map((r) => stableStringify(flattenedByRun.get(r.runId)?.[p] ?? null));
    if (new Set(vals).size > 1) {
      const valuesByRun: Record<string, unknown> = {};
      for (const r of input.runs) {
        valuesByRun[r.runId] = flattenedByRun.get(r.runId)?.[p] ?? null;
      }
      configDiffs.push({ path: p, valuesByRun });
    }
  }

  // 4. Metric deltas vs baseline
  const metricComparisons: ExperimentComparisonReport['metricComparisons'] = [];
  for (const grp of metricGroups.values()) {
    const baselineVal = baselineId ? grp.latestByRun.get(baselineId)?.numericValue ?? null : null;
    const valuesByRun: Record<
      string,
      { value: number | null; rawValueText: string; isFinite: boolean; deltaFromBaseline: number | null }
    > = {};
    for (const r of input.runs) {
      const rec = grp.latestByRun.get(r.runId);
      if (!rec) continue;
      const deltaFromBaseline =
        rec.isFinite &&
        rec.numericValue !== null &&
        baselineVal !== null &&
        Number.isFinite(baselineVal)
          ? Number((rec.numericValue - baselineVal).toFixed(6))
          : null;
      valuesByRun[r.runId] = {
        value: rec.numericValue,
        rawValueText: rec.rawValueText,
        isFinite: rec.isFinite,
        deltaFromBaseline,
      };
    }
    metricComparisons.push({
      metricName: grp.metricName,
      split: grp.split,
      definition: Array.from(grp.definitions)[0] ?? '',
      valuesByRun,
    });
  }

  const hasCritical = warnings.some((w) => w.severity === 'CRITICAL');
  const comparabilityStatus = hasCritical
    ? 'INCOMPARABLE'
    : warnings.length > 0
      ? 'CAUTION'
      : 'COMPARABLE';

  return {
    name: input.name,
    baselineRunId: baselineId,
    comparedRunIds: runIds,
    comparabilityStatus,
    comparabilityWarnings: warnings,
    configDiffs,
    metricComparisons,
    runSummaries: input.runs.map((r) => ({
      runId: r.runId,
      experimentId: r.experimentId,
      experimentTitle: r.experimentTitle,
      runNumber: r.runNumber,
      status: r.status,
      isBaseline: r.runId === baselineId || r.isBaseline,
      datasetId: r.datasetId,
      datasetVersion: r.datasetVersion,
      architecture: r.architecture,
      parameterCount: r.parameterCount,
      durationMs: r.durationMs,
      reproducibilityLevel: r.reproducibilityLevel,
      reproducibilityLabel: REPRODUCIBILITY_LEVEL_LABELS[r.reproducibilityLevel],
    })),
    createdAt: new Date().toISOString(),
  };
}

export function evaluateReproductionTolerance(input: {
  originalMetrics: Record<string, number | null>;
  reproducedMetrics: Record<string, number | null>;
  atol?: number;
  rtol?: number;
}): {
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
} {
  const atol = input.atol ?? 1e-4;
  const rtol = input.rtol ?? 1e-3;
  const keys = Array.from(
    new Set([...Object.keys(input.originalMetrics), ...Object.keys(input.reproducedMetrics)])
  ).sort();

  const metricDeltas: Array<{
    metricName: string;
    original: number | null;
    reproduced: number | null;
    absDiff: number | null;
    withinTolerance: boolean;
  }> = [];

  let maxAbsDiff: number | null = null;
  let allWithin = keys.length > 0;
  let allExact = keys.length > 0;

  for (const k of keys) {
    const o = input.originalMetrics[k] ?? null;
    const r = input.reproducedMetrics[k] ?? null;
    if (o === null || r === null || !Number.isFinite(o) || !Number.isFinite(r)) {
      allWithin = false;
      allExact = false;
      metricDeltas.push({
        metricName: k,
        original: o,
        reproduced: r,
        absDiff: null,
        withinTolerance: false,
      });
      continue;
    }
    const diff = Math.abs(r - o);
    const tol = atol + rtol * Math.abs(o);
    const ok = diff <= tol;
    if (!ok) allWithin = false;
    if (diff !== 0) allExact = false;
    if (maxAbsDiff === null || diff > maxAbsDiff) {
      maxAbsDiff = diff;
    }
    metricDeltas.push({
      metricName: k,
      original: o,
      reproduced: r,
      absDiff: diff,
      withinTolerance: ok,
    });
  }

  return {
    withinNumericalTolerance: allWithin,
    exactMatch: allExact,
    maxAbsDiff,
    metricDeltas,
  };
}

export type ActivationType =
  | 'linear'
  | 'step'
  | 'sigmoid'
  | 'tanh'
  | 'relu'
  | 'leaky_relu'
  | 'elu'
  | 'gelu'
  | 'silu';

export type LossType = 'mse' | 'mae' | 'bce' | 'huber';

export type OptimizerType = 'sgd' | 'momentum' | 'nesterov' | 'adagrad' | 'rmsprop' | 'adam' | 'adamw';

export type LabId =
  | 'ecosystem'
  | 'math-lab'
  | 'neuron'
  | 'network-builder'
  | 'activations'
  | 'forward-prop'
  | 'loss-lab'
  | 'backprop'
  | 'optimizers'
  | 'training-failure'
  | 'simulation-engine'
  | 'cnn-lab'
  | 'rnn-lab'
  | 'lstm-lab'
  | 'transformer-lab'
  | 'python-lab'
  | 'systems-mlops'
  | 'hardware-lab'
  | 'debugger-arch-lab'
  | 'advanced-arch-lab'
  | 'interpretability-lab'
  | 'data-engineering-lab'
  | 'research-lab';

export type NavSection = 'overview' | 'curriculum' | 'laboratories' | 'workspace' | 'challenges' | 'progress';

export interface MathSymbol {
  symbol: string;
  name: string;
  meaning: string;
  shapeOrUnit?: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface PracticalValidation {
  id: string;
  title: string;
  instruction: string;
  targetDescription: string;
  labId: LabId;
  checkType:
    | 'neuron-and-gate'
    | 'neuron-threshold'
    | 'mlp-xor-solve'
    | 'mlp-spiral-loss'
    | 'backprop-step-reduce'
    | 'optimizer-converge'
    | 'cnn-edge-detect'
    | 'attention-causal-mask'
    | 'systems-latency-budget'
    | 'exploration-complete';
}

export interface LessonData {
  id: string;
  levelNumber: number;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  realWorldProblem: string;
  backgroundContext: string;
  fundamentalConcept: string;
  whyItExists: string;
  internalMechanism: string;
  equation: string;
  symbols: MathSymbol[];
  workedExample: {
    title: string;
    inputs: string;
    steps: string[];
    output: string;
    interpretation: string;
  };
  labId: LabId;
  labPrompt: string;
  pythonScratchCode: string;
  pythonFrameworkCode: string;
  frameworkComparisonNote: string;
  engineeringApplication: string;
  commonMistakes: string[];
  failureAnalysis: {
    mode: string;
    cause: string;
    symptom: string;
    remedy: string;
  }[];
  practicalExercise: PracticalValidation;
  quiz: QuizQuestion[];
  engineeringChallengeSummary: string;
  summaryPoints: string[];
}

export interface CurriculumLevel {
  levelNumber: number;
  id: string;
  title: string;
  objective: string;
  prerequisites: number[];
  topics: string[];
  primaryLabId: LabId;
  lessons: LessonData[];
}

export interface LessonProgress {
  viewed: boolean;
  completed?: boolean;
  quickCheckPassed?: boolean;
  practicalPassed: boolean;
  quizScore: number | null; // percentage 0..100
  mastered: boolean;
}

export interface ResearchDossierEntry {
  id: string;
  title: string;
  mode: 'ablation' | 'architecture-comparison' | 'lesson-investigation';
  lessonId?: string;
  hypothesis: string;
  experimentDesign: string;
  measuredSummary: string;
  verdict: 'SUPPORTED' | 'INCONCLUSIVE' | 'REFUTED' | 'CONFOUNDED' | 'VERIFIED';
  conclusionText: string;
  defenseScore: number;
  createdAt: string;
}

export interface AcademyProgressState {
  lessons: Record<string, LessonProgress>;
  completedChallenges: string[];
  researchReportsCount: number;
  researchDossier?: ResearchDossierEntry[];
}

export interface ArchitectureLayerSummary {
  id: string;
  label: string;
  inFeatures: number;
  outFeatures: number;
  activation: ActivationType;
  residual?: boolean;
  dropoutRate?: number;
  connections?: number;
}

export interface SimulationSnapshot {
  labId: LabId;
  title: string;
  selectedComponent: string;
  summaryMetrics: Record<string, string | number>;
  notes?: string;
  architectureLayers?: ArchitectureLayerSummary[];
  architectureTopology?: string;
  architectureConnections?: number;
}

export type LabLearningMode = 'learn' | 'guided' | 'engineering' | 'research';

export type DifficultyLevelNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type LabPanelId = 'learning' | 'experiment' | 'execution' | 'inspection' | 'notebook';

export type ErrorCategory =
  | 'Conceptual Error'
  | 'Invalid Configuration'
  | 'Syntax Error'
  | 'Runtime Error'
  | 'Shape Mismatch'
  | 'Numerical Instability'
  | 'Resource Limitation'
  | 'Sandbox Security Restriction'
  | 'Infrastructure Failure';

export interface GlossaryTermEntry {
  id: string;
  term: string;
  symbol?: string;
  beginnerExplanation: string;
  whyItMatters?: string;
  howItOperates?: string;
  analogy: string;
  mathNotation: string;
  visualExample: string;
  technicalDefinition: string;
  prerequisiteConcepts?: string[];
  relatedConcepts?: string[];
  relatedLabs: LabId[];
}

export interface LabOrientationSpec {
  problemInvestigated: string;
  whatYouBuild: string;
  visibleComponents: string[];
  whatCanBeChanged: string[];
  whatHappensOnChange: string;
  howToReset: string;
  whatToDiscover: string;
  whereExplanationsAppear?: string;
  howExecutionWorks?: string;
  howInspectionWorks?: string;
  howHintsWork?: string;
  howToSaveProgress?: string;
}

export interface ProgressiveHintsSpec {
  hint1Concept: string;
  hint2NextStep?: string;
  hint2ReasoningStep: string;
  hint3GuidedReasoning?: string;
  hint3WorkedExample: string;
  hint4WorkedExample?: string;
  solutionExplanation: string;
}

export interface EquationSymbolSpec {
  symbol: string;
  name: string;
  role: string;
  operation?: string;
}

export interface GuidedExperimentParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface GuidedExperimentQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  optionFeedback: string[];
  scientificNote: string;
}

export interface GuidedExperimentSpec {
  id: string;
  title: string;
  objective: string;
  contextProblem?: string;
  mechanismSteps?: string[];
  taskInstruction: string;
  predictionPrompt?: string;
  predictionUnit?: string;
  formulaLatex: string;
  equationSymbols?: EquationSymbolSpec[];
  equationAssumptions?: string;
  equationInterpretation?: string;
  executionEnvironmentLabel?: string;
  params: GuidedExperimentParam[];
  question: GuidedExperimentQuestion;
  hints: ProgressiveHintsSpec;
  targetDescription: string;
}

export interface PracticalChallengeSpec {
  id: string;
  title: string;
  objective: string;
  requirements: string[];
  starterNumpyCode: string;
  starterPytorchCode: string;
  buggyDebugCode: string;
  bugDescription: string;
  hints: ProgressiveHintsSpec;
  estimatedRuntimeMs: number;
}

export interface LabExperimentRun {
  runId: string;
  timestamp: string;
  executionEnvironment: 'BROWSER JS SIMULATION' | 'SERVER PYTHON WORKER';
  seed?: number;
  datasetId?: string;
  configurationSummary: string;
  prediction?: string;
  actualResult: string;
  metrics: Record<string, string | number>;
  codeSnapshot?: string;
  status: 'PASSED' | 'FAILED' | 'RECORDED';
  errorCategory?: ErrorCategory;
  errorSummary?: string;
}

export interface LabNotebookEntry {
  labId: LabId;
  objective: string;
  context?: string;
  initialConfig: string;
  implementation?: string;
  prediction?: string;
  hypothesis: string;
  parametersChanged: string[];
  observations: string;
  numericalResults: string;
  errorsEncountered: string;
  diagnosis?: string;
  correctionsAttempted: string;
  conclusions: string;
  limitations?: string;
  runs?: LabExperimentRun[];
  updatedAt: string;
}

export interface LabAssistanceStats {
  hintsUsed: number;
  maxHintLevel: number;
  attempts: number;
  independentSuccesses: number;
  assistedSuccesses: number;
}

export interface LabDifficultyEvidence {
  foundation: boolean; // 1. Explain
  exploration: boolean; // 2. Observe
  application: boolean; // 3. Apply
  implementation: boolean; // 4. Build
  debugging: boolean; // 5. Diagnose
  optimization: boolean; // 6. Optimize
  research: boolean; // 7. Discover
  assistance?: LabAssistanceStats;
}

export type LabProgressionMap = Partial<Record<LabId, LabDifficultyEvidence>>;

// Document 13: Curriculum Specification & Lesson Authoring Standard Types
export type CompetencyDomainId =
  | 'mathematical'
  | 'computational'
  | 'neural_network'
  | 'engineering'
  | 'research'
  | 'systems';

export type ObjectiveCategory =
  | 'conceptual'
  | 'mathematical'
  | 'computational'
  | 'engineering'
  | 'diagnostic'
  | 'optimization'
  | 'research';

export type PrerequisiteRelationType =
  | 'required'
  | 'recommended'
  | 'supporting'
  | 'cross_domain';

export type RubricLevel =
  | 'Level 1: Emerging'
  | 'Level 2: Developing'
  | 'Level 3: Competent'
  | 'Level 4: Advanced';

export interface MeasurableObjective {
  id: string;
  category: ObjectiveCategory;
  action: string;
  evidenceTarget: string;
  competencyDomain: CompetencyDomainId;
}

export interface LessonAuthoringMetadata {
  lessonId: string;
  courseId: string;
  moduleId: string;
  version: string;
  author: string;
  reviewStatus: 'VERIFIED' | 'DRAFT' | 'NEEDS_REVIEW';
  reviewedAt: string;
  difficultyTier: 'Beginner' | 'Foundational' | 'Intermediate' | 'Advanced' | 'Research';
  conceptRefs: string[];
  requiredPrerequisites: string[];
  recommendedPrerequisites: string[];
  supportingConcepts: string[];
  crossDomainDependencies: string[];
  competencyTargets: CompetencyDomainId[];
  learningObjectives: MeasurableObjective[];
  reflectionPrompts: string[];
}

export interface LessonReflectionEntry {
  lessonId: string;
  understandingShift: string;
  keyAssumptions: string;
  failureObserved: string;
  supportingEvidence: string;
  remainingUncertainty: string;
  updatedAt: string;
}

export type CapstoneProjectCategory =
  | 'Beginner Implementation'
  | 'Intermediate Model Development'
  | 'Advanced Engineering'
  | 'Research Capstone';

export interface CapstoneProjectSpec {
  id: string;
  category: CapstoneProjectCategory;
  title: string;
  problemContext: string;
  stakeholders: string;
  requirements: string[];
  constraints: string[];
  dataset: string;
  baseline: string;
  modelStrategy: string;
  evaluationPlan: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  competencyDomains: CompetencyDomainId[];
  recommendedLab: LabId;
}

export interface CompetencyCoverageRow {
  domainId: CompetencyDomainId;
  domainTitle: string;
  description: string;
  concepts: string[];
  lessonIds: string[];
  labIds: LabId[];
  challengeIds: string[];
  projectIds: string[];
  assessmentCount: number;
  rubricLevel: RubricLevel;
  rubricNumeric: 1 | 2 | 3 | 4;
  evidenceSummary: string;
  masteryBlockedReason?: string;
}

export interface CurriculumValidationIssue {
  severity: 'ERROR' | 'WARNING';
  code:
    | 'CIRCULAR_PREREQUISITE'
    | 'MISSING_CONCEPT'
    | 'UNREFERENCED_CONCEPT'
    | 'MISSING_PREREQUISITE_METADATA'
    | 'MISSING_OBJECTIVES'
    | 'VAGUE_OBJECTIVE'
    | 'MISSING_SYMBOLS'
    | 'MISSING_FAILURE_ANALYSIS'
    | 'ASSESSMENT_WITHOUT_OBJECTIVE'
    | 'COMPETENCY_WITHOUT_EVIDENCE';
  targetId: string;
  message: string;
}

export interface CurriculumValidationReport {
  valid: boolean;
  checkedAt: string;
  totalLevels: number;
  totalLessons: number;
  totalObjectives: number;
  measurableObjectivesPct: number;
  failureAnalysisCoveragePct: number;
  circularPrerequisiteCount: number;
  issues: CurriculumValidationIssue[];
}

// ============================================================================
// Document 14: Experiment Tracking & Reproducibility Architecture Types
// ============================================================================

export type ExperimentRunStatus =
  | 'CREATED'
  | 'QUEUED'
  | 'SCHEDULED'
  | 'STARTING'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'TIMED_OUT'
  | 'RESOURCE_EXHAUSTED';

export type ExperimentRunType = 'STANDARD' | 'RETRY' | 'REPRODUCTION' | 'BASELINE';

export type MetricSplit = 'train' | 'validation' | 'test' | 'eval';

export type ReproducibilityLevelNumber = 0 | 1 | 2 | 3 | 4;

export type ReproducibilityLevelLabel =
  | 'Level 0: Traceable'
  | 'Level 1: Configuration Reconstructable'
  | 'Level 2: Operationally Reproducible'
  | 'Level 3: Numerically Reproducible'
  | 'Level 4: Deterministically Reproducible';

export interface ExperimentConfigurationInput {
  model?: {
    architecture?: string;
    input_features?: number;
    hidden_layers?: number[];
    output_features?: number;
    activation?: string;
    initialization?: string;
    parameter_count?: number;
    [key: string]: unknown;
  };
  training?: {
    optimizer?: string;
    learning_rate?: number;
    batch_size?: number;
    epochs?: number;
    loss_function?: string;
    regularization?: Record<string, unknown>;
    scheduler?: string | null;
    gradient_clipping?: number | null;
    mixed_precision?: boolean;
    [key: string]: unknown;
  };
  evaluation?: {
    metrics?: string[];
    metric_definitions?: Record<string, string>;
    split_method?: string;
    split_proportions?: [number, number, number];
    split_seed?: number;
    stratified?: boolean;
    preprocessing_fitted_on?: 'train_only' | 'full_dataset' | 'unknown';
    temporal_column?: string | null;
    has_overlapping_split_ids?: boolean;
    [key: string]: unknown;
  };
  dataset?: {
    dataset_id?: string;
    dataset_version?: string;
    dataset_version_id?: string | null;
    dataset_checksum_sha256?: string | null;
    preprocessing?: Record<string, unknown>;
    [key: string]: unknown;
  };
  code?: {
    source_repository?: string;
    commit_hash?: string | null;
    code_version?: string;
    entrypoint?: string;
    code_sha256?: string | null;
    [key: string]: unknown;
  };
  randomness?: {
    python_seed?: number | null;
    numpy_seed?: number | null;
    pytorch_seed?: number | null;
    cuda_seed?: number | null;
    dataloader_seed?: number | null;
    split_seed?: number | null;
    init_seed?: number | null;
    deterministic_mode_requested?: boolean;
    deterministic_mode_enabled?: boolean;
    unsupported_deterministic_ops?: string[];
    performance_tradeoff_note?: string | null;
  };
  [key: string]: unknown;
}

export interface FrozenExperimentConfiguration {
  schemaVersion: string;
  rawConfig: Record<string, unknown>;
  resolvedConfig: {
    model: Record<string, unknown>;
    training: Record<string, unknown>;
    evaluation: Record<string, unknown>;
    dataset: Record<string, unknown>;
    code: Record<string, unknown>;
    randomness: Record<string, unknown>;
  };
  defaultsApplied: string[];
  validationIssues: Array<{ severity: 'ERROR' | 'WARNING'; code: string; message: string }>;
  leakageWarnings: Array<{ code: string; severity: 'WARNING' | 'CRITICAL'; message: string }>;
  configHash: string;
  frozenAt: string;
}

export interface RandomSeedsManifest {
  pythonSeed: number | null;
  numpySeed: number | null;
  pytorchSeed: number | null;
  cudaSeed: number | null;
  dataloaderSeed: number | null;
  splitSeed: number | null;
  initSeed: number | null;
  deterministicModeRequested: boolean;
  deterministicModeEnabled: boolean;
  unsupportedDeterministicOps: string[];
  performanceTradeoffNote: string | null;
}

export interface EnvironmentManifest {
  pythonVersion: string | null;
  pytorchVersion: string | null;
  cudaVersion: string | null;
  osPlatform: string | null;
  containerImageRef: string | null;
  containerImageDigest: string | null;
  dependencyLockfile: Record<string, string>;
  hardwareSummary: string | null;
  device: string;
  cpuCount: number | null;
}

export interface ReproducibilityManifestDocument {
  manifestSchemaVersion: string;
  revisionNumber: number;
  correctionReason: string | null;
  generatedAt: string;
  experimentIdentity: {
    experimentId: string;
    runId: string;
    runNumber: number;
    experimentName: string;
    description: string;
    createdAt: string;
  };
  codeIdentity: {
    sourceRepository: string | null;
    commitHash: string | null;
    codeVersion: string | null;
    entrypoint: string | null;
    codeSha256: string | null;
  };
  dataIdentity: {
    datasetId: string;
    datasetVersion: string;
    datasetVersionId: string | null;
    datasetChecksumSha256: string | null;
    splitManifest: Record<string, unknown>;
    preprocessingConfig: Record<string, unknown>;
  };
  modelIdentity: {
    architecture: string;
    modelConfig: Record<string, unknown>;
    initializationMethod: string;
    parameterCount: number | null;
    modelVersionId: string | null;
  };
  trainingConfiguration: {
    optimizer: string;
    learningRate: number | null;
    batchSize: number | null;
    epochs: number | null;
    lossFunction: string;
    regularization: Record<string, unknown>;
    scheduler: string | null;
    gradientClipping: number | null;
    mixedPrecision: boolean;
  };
  randomness: RandomSeedsManifest;
  environment: EnvironmentManifest;
  execution: {
    executionJobId: string | null;
    workerType: string;
    device: string;
    resourceAllocation: Record<string, unknown>;
    startedAt: string | null;
    endedAt: string | null;
    finalStatus: ExperimentRunStatus;
  };
  results: {
    finalMetrics: Record<string, number | string | null>;
    hasNonFiniteMetrics: boolean;
    isPartial: boolean;
    bestCheckpointRef: string | null;
    finalCheckpointRef: string | null;
    evaluationConfig: Record<string, unknown>;
    artifactRefs: Array<{
      artifactId: string;
      artifactType: string;
      filename: string;
      sha256: string;
      integrityStatus: string;
    }>;
  };
}

export interface ReproducibilityAssessmentReport {
  runId: string;
  manifestId: string | null;
  level: ReproducibilityLevelNumber;
  levelLabel: ReproducibilityLevelLabel;
  dataIntegrityStatus: 'VERIFIED' | 'UNVERIFIED' | 'COMPROMISED';
  availableInputs: string[];
  missingInputs: string[];
  environmentDifferences: string[];
  determinismLimitations: string[];
  reproductionProcedure: string[];
  summaryNote: string;
  assessedAt: string;
}

export interface ExperimentMetricRecord {
  id: string;
  runId: string;
  metricName: string;
  metricDefinition: string;
  split: MetricSplit;
  step: number;
  epoch: number | null;
  numericValue: number | null;
  rawValueText: string;
  isFinite: boolean;
  structuredValue?: Record<string, unknown> | null;
  recordedAt: string;
}

export interface ComparabilityWarning {
  code:
    | 'DIFFERENT_DATASET'
    | 'DIFFERENT_DATASET_VERSION'
    | 'DIFFERENT_PREPROCESSING'
    | 'DIFFERENT_SPLIT'
    | 'DIFFERENT_METRIC_DEFINITION'
    | 'PARTIAL_OR_FAILED_RUN'
    | 'NON_FINITE_METRICS'
    | 'ENVIRONMENT_MISMATCH';
  severity: 'WARNING' | 'CRITICAL';
  message: string;
  affectedRunIds: string[];
}

export interface ExperimentComparisonReport {
  id?: string;
  name: string;
  baselineRunId: string | null;
  comparedRunIds: string[];
  comparabilityStatus: 'COMPARABLE' | 'CAUTION' | 'INCOMPARABLE';
  comparabilityWarnings: ComparabilityWarning[];
  configDiffs: Array<{
    path: string;
    valuesByRun: Record<string, unknown>;
  }>;
  metricComparisons: Array<{
    metricName: string;
    split: string;
    definition: string;
    valuesByRun: Record<
      string,
      {
        value: number | null;
        rawValueText: string;
        isFinite: boolean;
        deltaFromBaseline: number | null;
      }
    >;
  }>;
  runSummaries: Array<{
    runId: string;
    experimentId: string;
    experimentTitle: string;
    runNumber: number;
    status: ExperimentRunStatus;
    isBaseline: boolean;
    datasetId: string;
    datasetVersion: string;
    architecture: string;
    parameterCount: number | null;
    durationMs: number | null;
    reproducibilityLevel: ReproducibilityLevelNumber;
    reproducibilityLabel: ReproducibilityLevelLabel;
  }>;
  createdAt: string;
}

// ============================================================================
// Document 15: Testing & Quality Assurance Strategy Types
// ============================================================================

export type RiskTestingPriority = 'Critical' | 'High' | 'Medium' | 'Low to Medium';

export type QualityTestCategory =
  | 'Unit'
  | 'Component'
  | 'Integration'
  | 'Contract'
  | 'End-to-End'
  | 'Mathematical Reference'
  | 'Property-Based'
  | 'Security'
  | 'Performance'
  | 'Resilience'
  | 'Accessibility'
  | 'Visual Regression'
  | 'Reproducibility';

export type DefectSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type DefectPriority = 'P0 Immediate' | 'P1 Release Blocker' | 'P2 Next Sprint' | 'P3 Backlog';

export type ReadinessPillarId =
  | 'functional'
  | 'mathematical'
  | 'security'
  | 'reliability'
  | 'learning'
  | 'research';

export interface QualityRiskMatrixEntry {
  component: string;
  failureConsequence: string;
  testingPriority: RiskTestingPriority;
  ownerRole: string;
  primaryCategories: QualityTestCategory[];
}

export interface QualityTraceabilityRow {
  requirementId: string;
  sourceDoc: string;
  component: string;
  riskPriority: RiskTestingPriority;
  expectedBehavior: string;
  violatingFailure: string;
  revealingEvidence: string;
  verificationSuites: string[];
  knownLimitations: string;
}

export interface StructuredTestRecord {
  testId: string;
  requirement: string;
  component: string;
  risk: RiskTestingPriority;
  preconditions: string;
  testData: string;
  steps: string[];
  expectedResult: string;
  observedResult: string;
  passed: boolean;
  evidence: string;
  environment: string;
  notes?: string;
  mathSpec?: {
    referenceCalculation: string;
    numericalTolerance: string;
    inputTensorShapes: string;
    expectedTensorShapes: string;
    dataType: string;
  };
  securitySpec?: {
    threat: string;
    securityBoundary: string;
    attackerCapability: string;
    expectedControl: string;
    observedBehavior: string;
    residualRisk: string;
  };
}

export interface MathVerificationCheckResult {
  checkId: string;
  title: string;
  referenceMethod: string;
  referenceCalculation: string;
  inputShape: string;
  expectedShape: string;
  dataType: string;
  numericalTolerance: number;
  maxObservedDiff: number;
  passed: boolean;
  summary: string;
}

export interface ReleaseReadinessCheckItem {
  id: string;
  label: string;
  passed: boolean;
  evidence: string;
  severityOnFail: DefectSeverity;
}

export interface ReleaseReadinessPillarReport {
  pillar: ReadinessPillarId;
  title: string;
  status: 'READY' | 'CONDITIONAL' | 'BLOCKED';
  checks: ReleaseReadinessCheckItem[];
}

export interface ReleaseReadinessReport {
  evaluatedAt: string;
  overallStatus: 'READY' | 'CONDITIONAL' | 'BLOCKED';
  environment: string;
  mathVerification: MathVerificationCheckResult[];
  pillars: ReleaseReadinessPillarReport[];
  unresolvedCriticalCount: number;
  summaryNote: string;
}

export interface ResidualRiskRecord {
  id: string;
  domain: string;
  severity: DefectSeverity;
  owner: string;
  description: string;
  mitigation: string;
  plannedMaturityPhase: string;
}

export interface RollbackTriggerAndStep {
  id: string;
  trigger: string;
  severity: DefectSeverity;
  applicationAction: string;
  databaseHandling: string;
  inFlightJobHandling: string;
  userNotification: string;
}

export interface QualityStrategyOverview {
  riskMatrix: QualityRiskMatrixEntry[];
  traceabilityMatrix: QualityTraceabilityRow[];
  residualRisks: ResidualRiskRecord[];
  rollbackPlan: RollbackTriggerAndStep[];
  aiEvaluationCriteria: Array<{
    metric: string;
    purpose: string;
    verificationMethod: string;
  }>;
  ciGates: {
    pullRequest: string[];
    mainBranch: string[];
    nightlyDeep: string[];
  };
  defectTaxonomy: Array<{
    severity: DefectSeverity;
    definition: string;
    defaultPriority: DefectPriority;
  }>;
  governanceOwners: Array<{
    role: string;
    responsibilities: string[];
  }>;
}

// ============================================================================
// DOCUMENT 16: DEPLOYMENT, DEVOPS, MONITORING & RELIABILITY TYPES
// ============================================================================

export type DeploymentEnvironmentName = 'development' | 'testing' | 'staging' | 'production';
export type OperationalHealthStatus = 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY';
export type OperationalAlertSeverity = 'CRITICAL' | 'WARNING';

export interface EnvironmentConfigCheckItem {
  key: string;
  requiredInProduction: boolean;
  configured: boolean;
  safePreview: string;
  issue: string | null;
}

export interface RuntimeEnvironmentValidationReport {
  environment: DeploymentEnvironmentName;
  valid: boolean;
  checks: EnvironmentConfigCheckItem[];
  missingCritical: string[];
  warnings: string[];
  validatedAt: string;
}

export interface ServiceDependencyHealthItem {
  id: 'postgresql' | 'object_storage' | 'execution_worker' | 'ai_provider' | 'queue_redis';
  name: string;
  critical: boolean;
  status: OperationalHealthStatus;
  latencyMs: number | null;
  detail: string;
}

export interface OperationalAlertRule {
  id: string;
  severity: OperationalAlertSeverity;
  component: string;
  condition: string;
  thresholdSummary: string;
  runbookPath: string;
  suggestedInvestigation: string;
}

export interface ActiveOperationalAlert {
  ruleId: string;
  severity: OperationalAlertSeverity;
  component: string;
  metricValue: string;
  triggeredAt: string;
  diagnosticEndpoint: string;
  runbookPath: string;
  suggestedInvestigation: string;
}

export interface ServiceLevelObjectiveMetric {
  id: string;
  name: string;
  targetPct: number;
  currentPct: number;
  errorBudgetRemainingPct: number;
  status: OperationalHealthStatus;
  definition: string;
}

export interface ResourceCostAccountingSnapshot {
  activeWorkers: number;
  maxConcurrentWorkers: number;
  queueDepth: number;
  totalJobsSubmitted: number;
  totalJobsCompleted: number;
  totalJobsFailed: number;
  totalJobsTimedOut: number;
  costDrivers: Array<{
    category: string;
    unit: string;
    currentUsage: string;
    quotaControl: string;
  }>;
}

export interface OperationalRunbookSummary {
  id: string;
  title: string;
  path: string;
  trigger: string;
  stepsSummary: string[];
}

export interface DeploymentArchitectureOverview {
  environments: Array<{
    name: DeploymentEnvironmentName;
    purpose: string;
    databaseMode: string;
    workerIsolation: string;
    secretSource: string;
  }>;
  scalingStages: Array<{
    stage: string;
    topology: string;
    triggerToAdvance: string;
  }>;
  recoveryObjectives: {
    rpoTarget: string;
    rtoTarget: string;
    backupScope: string[];
    restorationChecklist: string[];
  };
  alertRules: OperationalAlertRule[];
  runbooks: OperationalRunbookSummary[];
  reliabilityLimitations: string[];
}

export interface LiveOperationsTelemetrySnapshot {
  evaluatedAt: string;
  uptimeSeconds: number;
  livenessStatus: 'ALIVE';
  readinessStatus: 'READY' | 'DEGRADED_OPTIONAL' | 'NOT_READY';
  environmentReport: RuntimeEnvironmentValidationReport;
  dependencies: ServiceDependencyHealthItem[];
  slos: ServiceLevelObjectiveMetric[];
  latencyPercentilesMs: {
    p50: number;
    p95: number;
    p99: number;
  };
  activeAlerts: ActiveOperationalAlert[];
  resourceAccounting: ResourceCostAccountingSnapshot;
  recentStructuredLogsCount: number;
}

export interface SmokeVerificationStep {
  id: string;
  label: string;
  passed: boolean;
  durationMs: number;
  evidence: string;
}

export interface OperationsSmokeCheckReport {
  executedAt: string;
  overallPassed: boolean;
  totalDurationMs: number;
  steps: SmokeVerificationStep[];
  executedBy: {
    userId: number;
    role: string;
  };
}

// ============================================================================
// DOCUMENT 17: IMPLEMENTATION BACKLOG, MVP SCOPE & SPRINT EXECUTION TYPES
// ============================================================================

export type BacklogPriority = 'P0' | 'P1' | 'P2' | 'P3';
export type WorkstreamId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type MilestoneId =
  | 'M0'
  | 'M1'
  | 'M2'
  | 'M3'
  | 'M4'
  | 'M5'
  | 'M6'
  | 'M7'
  | 'M8'
  | 'M9'
  | 'M10';
export type MilestoneStatus = 'VERIFIED' | 'CONDITIONAL' | 'PENDING';

export interface CoreEngineeringLoopStep {
  stepNumber: number;
  label: string;
  description: string;
  academySurface: string;
  verifyingModule: string;
}

export interface MvpScopeItem {
  id: string;
  capability: string;
  priority: BacklogPriority;
  workstream: WorkstreamId;
  milestoneId: MilestoneId;
  implementedEndpointOrModule: string;
}

export interface MvpNonGoalItem {
  id: string;
  capability: string;
  deferredStage: string;
  rationale: string;
}

export interface DeliveryWorkstream {
  id: WorkstreamId;
  name: string;
  responsibilities: string[];
  primaryModules: string[];
}

export interface DeliveryMilestoneDefinition {
  id: MilestoneId;
  outcome: string;
  dependsOn: MilestoneId[];
  targetSprints: number[];
}

export interface DeliveryMilestoneEvaluation {
  id: MilestoneId;
  outcome: string;
  dependsOn: MilestoneId[];
  status: MilestoneStatus;
  evidenceSummary: string;
  limitationsOrBlockers: string | null;
}

export interface DeliveryBacklogItem {
  backlogId: string;
  title: string;
  priority: BacklogPriority;
  workstream: WorkstreamId;
  sprintNumber: number;
  milestoneId: MilestoneId;
  relatedDocument: string;
  problem: string;
  expectedOutcome: string;
  dependencies: string[];
  implementationNotes: string;
  acceptanceCriteria: string[];
  testingRequirements: string;
  securityConsiderations: string;
  estimatedEffort: string;
  status: 'VERIFIED' | 'CONDITIONAL' | 'PLANNED_POST_MVP';
  owner: string;
}

export interface SprintPlanSummary {
  sprintNumber: number;
  title: string;
  priority: BacklogPriority;
  milestoneId: MilestoneId;
  objective: string;
  deliverables: string[];
  acceptanceCriteria: string;
}

export interface DeliveryRiskEntry {
  id: string;
  risk: string;
  impact: string;
  mitigation: string;
}

export interface DefinitionOfDoneCriterion {
  step: number;
  criterion: string;
  verificationMechanism: string;
}

export interface DeliveryPlanOverview {
  coreEngineeringLoop: CoreEngineeringLoopStep[];
  workstreams: DeliveryWorkstream[];
  milestones: DeliveryMilestoneDefinition[];
  dependencyDagValid: boolean;
  dependencyDagCycles: string[];
  sprints: SprintPlanSummary[];
  backlogItems: DeliveryBacklogItem[];
  mvpScope: MvpScopeItem[];
  mvpNonGoals: MvpNonGoalItem[];
  definitionOfReady: string[];
  definitionOfDone: DefinitionOfDoneCriterion[];
  verticalSliceExample: string[];
  sharedContracts: string[];
  riskRegister: DeliveryRiskEntry[];
  metricsFramework: Array<{
    category: 'Delivery' | 'Quality' | 'Product' | 'Reliability';
    trackedIndicators: string[];
    antiVanityRule: string;
  }>;
  postMvpRoadmap: Array<{
    stage: string;
    title: string;
    items: string[];
  }>;
}

export interface LiveDeliveryReadinessReport {
  evaluatedAt: string;
  mvpMilestonesVerifiedCount: number;
  totalMilestonesCount: number;
  overallStatus: 'MVP_VERIFIED' | 'STAGING_READY_WITH_LIMITS' | 'INCOMPLETE';
  dependencyDagValid: boolean;
  milestones: DeliveryMilestoneEvaluation[];
  evidenceMetrics: {
    curriculumLessonsCount: number;
    curriculumCyclesCount: number;
    mathChecksPassed: number;
    mathChecksTotal: number;
    databaseConnected: boolean;
    objectStorageWritable: boolean;
    pythonWorkerAvailable: boolean;
    dockerAvailable: boolean;
    environmentValid: boolean;
    environmentName: string;
    totalHttpRequestsObserved: number;
    totalJobsCompleted: number;
  };
}

export interface CoreMvpLoopVerificationStep {
  id: string;
  stepLabel: string;
  passed: boolean;
  durationMs: number;
  evidence: string;
}

export interface CoreMvpLoopVerificationReport {
  executedAt: string;
  overallPassed: boolean;
  totalDurationMs: number;
  steps: CoreMvpLoopVerificationStep[];
  verifiedBy: {
    userId: number;
    role: string;
  };
}

// ============================================================================
// DOCUMENT 18: REPOSITORY STRUCTURE, CODING STANDARDS & WORKFLOW TYPES
// ============================================================================

export type RepositoryLayerId =
  | 'frontend'
  | 'api_client'
  | 'simulation_engine'
  | 'backend_api'
  | 'backend_modules'
  | 'execution_worker'
  | 'database'
  | 'object_storage'
  | 'infrastructure'
  | 'tests'
  | 'docs';

export interface RepositoryDirectoryRule {
  directory: string;
  layer: RepositoryLayerId;
  responsibility: string;
  allowedDependencies: string[];
  prohibitedDependencies: string[];
  targetMonorepoMapping: string;
}

export interface ArchitecturalBoundaryRule {
  id: string;
  sourceLayer: RepositoryLayerId;
  forbiddenTarget: string;
  rationale: string;
  enforcementMechanism: string;
}

export interface CodingNamingConvention {
  item: string;
  convention: string;
  example: string;
}

export interface GitWorkflowStandard {
  branchTypes: Array<{
    pattern: string;
    purpose: string;
  }>;
  commitFormat: string;
  commitExamples: string[];
  pullRequestChecklist: string[];
}

export interface AiAgentGovernanceRule {
  requiredBeforeChange: string[];
  requiredAfterChange: string[];
  prohibitedBehaviors: string[];
  taskBoundaryRequirements: string[];
}

export interface Document18DodCriterion {
  step: number;
  criterion: string;
  verificationEvidence: string;
}

export interface DevelopmentPhaseSpec {
  phase: number;
  title: string;
  deliverables: string[];
  academyImplementationStatus: 'IMPLEMENTED' | 'PARTIAL_PROGRESSIVE';
}

export interface InitialRepoAcceptanceCriterion {
  id: string;
  criterion: string;
  verificationMechanism: string;
}

export interface EngineeringPrincipleItem {
  number: number;
  principle: string;
  explanation: string;
}

export interface Document18StandardsOverview {
  version: string;
  architectureDecision: string;
  directoryOwnership: RepositoryDirectoryRule[];
  boundaryRules: ArchitecturalBoundaryRule[];
  namingConventions: CodingNamingConvention[];
  qualityTooling: {
    typescriptAndFrontend: string[];
    pythonWorkerAndFutureApi: string[];
    readabilityPrefer: string[];
    readabilityAvoid: string[];
  };
  gitWorkflow: GitWorkflowStandard;
  aiAgentGovernance: AiAgentGovernanceRule;
  definitionOfDone14: Document18DodCriterion[];
  developmentPhases: DevelopmentPhaseSpec[];
  initialAcceptanceCriteria: InitialRepoAcceptanceCriterion[];
  finalPrinciples: EngineeringPrincipleItem[];
}

export interface BoundaryAuditFinding {
  ruleId: string;
  severity: 'CRITICAL' | 'WARNING';
  filePath: string;
  lineNumber: number;
  message: string;
  snippet: string;
}

export interface RepositoryWorkflowCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface RepositoryStandardsAuditReport {
  auditedAt: string;
  overallPassed: boolean;
  filesScannedCount: number;
  criticalViolationCount: number;
  warningCount: number;
  findings: BoundaryAuditFinding[];
  workflowChecks: RepositoryWorkflowCheck[];
  layerSummary: Array<{
    layer: RepositoryLayerId;
    directory: string;
    filesScanned: number;
    criticalViolations: number;
    warnings: number;
  }>;
  auditedBy: {
    userId: number;
    role: string;
  };
}

// ============================================================================
// DOCUMENT 19: DEVELOPMENT ENVIRONMENT, LOCAL INFRASTRUCTURE & RUNBOOK TYPES
// ============================================================================

export type EnvironmentMilestoneId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type EnvironmentMilestoneStatus = 'VERIFIED' | 'CONDITIONAL' | 'BLOCKED';

export interface DevMachineRequirementSpec {
  resource: string;
  recommended: string;
  minimumNote: string;
}

export interface DevServiceResponsibilitySpec {
  service: string;
  responsibility: string;
  implementedComponent: string;
}

export interface TroubleshootingRunbookEntry {
  id: string;
  title: string;
  symptoms: string[];
  diagnosticCommands: string[];
  verificationChecklist: string[];
  resolutionNote: string;
}

export interface FirstSessionTaskSpec {
  taskNumber: number;
  title: string;
  academyMapping: string;
  completedInRepo: boolean;
}

export interface EnvironmentMilestoneCheckItem {
  label: string;
  passed: boolean;
  detail: string;
}

export interface EnvironmentMilestoneEvaluation {
  id: EnvironmentMilestoneId;
  title: string;
  status: EnvironmentMilestoneStatus;
  checks: EnvironmentMilestoneCheckItem[];
  limitationNote: string | null;
}

export interface Document19RunbookOverview {
  version: string;
  machineRequirements: DevMachineRequirementSpec[];
  supportedToolsChecklist: string[];
  serviceResponsibilities: DevServiceResponsibilitySpec[];
  environmentConfigRules: string[];
  troubleshootingRunbook: TroubleshootingRunbookEntry[];
  stagingDeploymentPipeline: string[];
  productionReadinessChecklist: string[];
  securityMinimumControls: string[];
  firstSessionTasks: FirstSessionTaskSpec[];
  finalAcceptanceCriteria: string[];
}

export interface LiveHostToolVersion {
  tool: 'node' | 'npm' | 'python3' | 'git' | 'docker' | 'make';
  available: boolean;
  version: string | null;
}

export interface LiveEnvironmentStatusReport {
  evaluatedAt: string;
  overallStatus: 'READY' | 'READY_WITH_LIMITS' | 'INCOMPLETE';
  environmentName: string;
  hostTools: LiveHostToolVersion[];
  databaseProbe: {
    connected: boolean;
    databaseName: string | null;
    serverVersion: string | null;
    latencyMs: number | null;
  };
  redisConfig: {
    configured: boolean;
    usesTls: boolean;
    modeSummary: string;
  };
  objectStorageProbe: {
    writable: boolean;
    checksumVerified: boolean;
    cleanupVerified: boolean;
  };
  pythonWorkerProbe: {
    pythonAvailable: boolean;
    pythonVersion: string | null;
    numpyInstalled: boolean;
    torchInstalled: boolean;
    torchVersion: string | null;
    dockerAvailable: boolean;
    isolationDriver: string;
  };
  milestones: EnvironmentMilestoneEvaluation[];
}

export interface EnvironmentPreflightStep {
  id: string;
  label: string;
  passed: boolean;
  durationMs: number;
  evidence: string;
}

export interface EnvironmentPreflightReport {
  executedAt: string;
  overallPassed: boolean;
  totalDurationMs: number;
  steps: EnvironmentPreflightStep[];
  verifiedBy: {
    userId: number;
    role: string;
  };
}

// ============================================================================
// DOCUMENT 20: RELEASE MANAGEMENT, PRODUCT GOVERNANCE & EVOLUTION STRATEGY TYPES
// ============================================================================

export type ReleaseChannelName = 'Development' | 'Alpha' | 'Beta' | 'Stable';
export type ReleaseGateStatus = 'PASS' | 'CONDITIONAL' | 'FAIL';
export type GovernanceDecisionCategory =
  | 'Product'
  | 'Architecture'
  | 'Security'
  | 'Research'
  | 'Operations';
export type IncidentSeverityCode = 'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4';

export interface ProductGovernancePrincipleSpec {
  id: string;
  title: string;
  rule: string;
  enforcementInAcademy: string;
}

export interface DecisionCategorySpec {
  category: GovernanceDecisionCategory;
  examples: string;
  approvalRequirement: string;
}

export interface ReleaseChannelSpec {
  channel: ReleaseChannelName;
  purpose: string;
  stability: string;
  envMapping: string;
}

export interface ReleaseAcceptanceGateSpec {
  id: string;
  gate: string;
  requiredEvidence: string;
  waivableForCritical: boolean;
}

export interface IncidentSeveritySpec {
  severity: IncidentSeverityCode;
  description: string;
  responsePolicy: string;
}

export interface ArchitectureMaturityStageSpec {
  stage: number;
  name: string;
  goal: string;
  capabilities: string[];
  currentAcademyStatus: 'ACTIVE_MVP' | 'PARTIAL_NEXT' | 'FUTURE_STAGE';
}

export interface ArchitectureEvolutionTriggerSpec {
  id: string;
  proposedChange: string;
  evidenceRequired: string;
  currentTriggerMet: boolean;
  measuredObservation: string;
}

export interface CompatibilityGovernanceRule {
  area: 'API (/api/v1/)' | 'PostgreSQL Schema' | 'Model & Experiment Formats' | 'Curriculum History';
  ruleSummary: string;
  requiredArtifacts: string[];
}

export interface TechnicalDebtRegisterEntry {
  debtId: string;
  category:
    | 'Architectural'
    | 'Code'
    | 'Security'
    | 'Data'
    | 'Testing'
    | 'Operational'
    | 'Performance'
    | 'Documentation';
  description: string;
  affectedComponent: string;
  rootCause: string;
  impactScore: number; // 1-5
  likelihoodScore: number; // 1-5
  urgencyScore: number; // 1-5
  priorityScore: number; // Impact * Likelihood * Urgency (1-125)
  remediationProposal: string;
  estimatedEffort: string;
  owner: string;
  targetMilestone: string;
  status: 'OPEN' | 'MITIGATED_BY_GUARD' | 'TRACKED';
}

export interface ProductSuccessMetricGroup {
  category:
    | 'Learning Effectiveness'
    | 'Engineering Competence'
    | 'Platform Reliability'
    | 'Security Metrics'
    | 'Product Adoption';
  indicators: string[];
  antiVanityGuard: string;
}

export interface GovernanceReviewCadenceItem {
  review: string;
  frequency: string;
  purpose: string;
}

export interface GovernanceArtifactEntry {
  artifact: string;
  purpose: string;
  repoLocation: string;
}

export interface LongTermEvolutionPhaseSpec {
  phase: 'A' | 'B' | 'C' | 'D' | 'E';
  title: string;
  primaryObjective: string;
  deliverables: string[];
}

export interface Document20GovernanceOverview {
  version: string;
  currentSemver: string;
  principles: ProductGovernancePrincipleSpec[];
  decisionCategories: DecisionCategorySpec[];
  adrRequiredSections: string[];
  changeManagementChecklist: string[];
  releaseChannels: ReleaseChannelSpec[];
  releaseLifecycle12Steps: string[];
  releaseAcceptanceGates10: ReleaseAcceptanceGateSpec[];
  rollbackConsiderations: string[];
  incidentSeverities: IncidentSeveritySpec[];
  architectureMaturityStages: ArchitectureMaturityStageSpec[];
  architectureTriggers: ArchitectureEvolutionTriggerSpec[];
  compatibilityRules: CompatibilityGovernanceRule[];
  technicalDebtCategories: string[];
  technicalDebtRegister: TechnicalDebtRegisterEntry[];
  featureEvaluationQuestions9: string[];
  featureRejectionCriteria6: string[];
  productSuccessMetrics: ProductSuccessMetricGroup[];
  scientificIntegrityRules: string[];
  securityGovernancePrinciples: string[];
  openSourceContributionChecklist: string[];
  resourceQuotaControls: string[];
  reviewCadence: GovernanceReviewCadenceItem[];
  governanceArtifacts12: GovernanceArtifactEntry[];
  longTermEvolutionPhases: LongTermEvolutionPhaseSpec[];
  finalGovernanceRules12: string[];
  fiveConnectedOutcomes: string[];
  finalPrincipleStatement: string;
}

export interface ReleaseAcceptanceGateEvaluation {
  id: string;
  gate: string;
  status: ReleaseGateStatus;
  waivableForCritical: boolean;
  measuredEvidence: string;
  blockerReason: string | null;
}

export interface LiveProductGovernanceReport {
  evaluatedAt: string;
  currentSemver: string;
  environmentName: string;
  activeChannel: ReleaseChannelName;
  overallReleasePosture: 'RELEASE_READY' | 'CONDITIONAL_MVP' | 'BLOCKED';
  gatesPassedCount: number;
  gatesTotalCount: number;
  acceptanceGates: ReleaseAcceptanceGateEvaluation[];
  evolutionTriggers: ArchitectureEvolutionTriggerSpec[];
  measuredDbMetrics: {
    databaseConnected: boolean;
    schemaTablesCount: number;
    registeredUsersCount: number;
    lessonCompletionsCount: number;
    competencyAssessmentsCount: number;
    executionJobsCount: number;
    experimentRunsCount: number;
    auditEventsCount: number;
  };
  technicalDebtRegister: TechnicalDebtRegisterEntry[];
}

export interface FeatureProposalEvaluationInput {
  title: string;
  category: GovernanceDecisionCategory;
  priority: 'P0' | 'P1' | 'P2' | 'P3';
  hasObservableUserProblem: boolean;
  hasSupportingEvidence: boolean;
  duplicatesExistingCapability: boolean;
  complexityProportional: boolean;
  securityControllable: boolean;
  mathematicallyOrEmpiricallyVerifiable: boolean;
  supportsCoreLifecycle: boolean;
  rollbackPlanDefined: boolean;
  estimatedMaintenanceCost: 'low' | 'medium' | 'high';
}

export interface FeatureProposalEvaluationReport {
  title: string;
  category: GovernanceDecisionCategory;
  priority: 'P0' | 'P1' | 'P2' | 'P3';
  decision: 'APPROVED_FOR_BACKLOG' | 'REDESIGN_REQUIRED' | 'REJECTED';
  scoreOutOf9: number;
  triggeredRejectionReasons: string[];
  requiredReviews: string[];
  recommendation: string;
}

export interface ReleaseApprovalVerificationReport {
  verifiedAt: string;
  targetChannel: ReleaseChannelName;
  semverCandidate: string;
  approved: boolean;
  gatesPassedCount: number;
  gatesTotalCount: number;
  gates: ReleaseAcceptanceGateEvaluation[];
  blockingReasons: string[];
  verifiedBy: {
    userId: number;
    role: string;
  };
}



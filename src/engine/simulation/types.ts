export const SIMULATION_ENGINE_VERSION = '1.0.0';
export const SIMULATION_CONFIG_SCHEMA_VERSION = '1.0';
export const EXECUTION_TRACE_SCHEMA_VERSION = '1.0';

export type SimActivationType =
  | 'linear'
  | 'step'
  | 'sigmoid'
  | 'tanh'
  | 'relu'
  | 'leaky_relu'
  | 'elu'
  | 'softmax'
  | 'gelu'
  | 'silu';

export type SimLossType =
  | 'mse'
  | 'mae'
  | 'bce'
  | 'bce_logits'
  | 'categorical_cross_entropy'
  | 'softmax_cross_entropy'
  | 'huber';

export type SimOptimizerType =
  | 'gd'
  | 'sgd'
  | 'minibatch_sgd'
  | 'momentum'
  | 'rmsprop'
  | 'adam'
  | 'adamw';

export type InitializationMethod =
  | 'zeros'
  | 'constant'
  | 'random_uniform'
  | 'random_normal'
  | 'xavier'
  | 'he';

export type SimulationExecutionMode = 'guided' | 'inspection' | 'experiment';

export type SimulationComponentStatus =
  | 'not_executed'
  | 'ready'
  | 'running'
  | 'completed'
  | 'failed'
  | 'invalid_configuration';

export type SimulationErrorCode =
  | 'INVALID_NETWORK'
  | 'INVALID_TENSOR_SHAPE'
  | 'UNSUPPORTED_OPERATION'
  | 'INVALID_ACTIVATION'
  | 'NUMERICAL_ERROR'
  | 'INVALID_LOSS_INPUT'
  | 'GRADIENT_ERROR'
  | 'RESOURCE_LIMIT'
  | 'EXECUTION_CANCELLED';

export interface SimulationErrorDetails {
  operationId?: string;
  layerId?: string;
  expectedShape?: number[];
  actualShape?: number[];
  field?: string;
}

export class SimulationEngineError extends Error {
  public readonly code: SimulationErrorCode;
  public readonly operationId?: string;
  public readonly layerId?: string;
  public readonly details?: SimulationErrorDetails;

  constructor(
    code: SimulationErrorCode,
    message: string,
    details?: SimulationErrorDetails
  ) {
    super(message);
    this.name = 'SimulationEngineError';
    this.code = code;
    this.operationId = details?.operationId;
    this.layerId = details?.layerId;
    this.details = details;
  }
}

export interface SimulationResourceLimits {
  maxLayers: number;
  maxNeuronsPerLayer: number;
  maxTotalParameters: number;
  maxBatchSize: number;
  maxTraceOperations: number;
  maxEpochs: number;
}

export interface SimulationTensor {
  id: string;
  data: number[];
  shape: number[];
  dtype: 'float64';
  grad?: number[];
  opName?: string;
}

export interface TensorSnapshotRef {
  refId: string;
  label: string;
  shape: number[];
  dtype: 'float64';
  values: number[];
  min: number;
  max: number;
  mean: number;
}

export interface InitializationConfig {
  method: InitializationMethod;
  seed: number;
  constantValue?: number;
  uniformMin?: number;
  uniformMax?: number;
  normalStd?: number;
}

export interface NetworkLayerConfig {
  id: string;
  type: 'input' | 'hidden' | 'output';
  neurons: number;
  activation?: SimActivationType;
  leakyAlpha?: number;
}

export interface NetworkGraphConfig {
  networkId: string;
  schemaVersion: string;
  layers: NetworkLayerConfig[];
  initialization: InitializationConfig;
}

export interface NetworkTopologyValidation {
  valid: boolean;
  errors: Array<{ code: SimulationErrorCode; layerId?: string; message: string }>;
  totalParameters: number;
  totalEdges: number;
  layerCount: number;
}

export interface LayerParameterBlock {
  layerId: string;
  layerIndex: number;
  inNeurons: number;
  outNeurons: number;
  activation: SimActivationType;
  leakyAlpha: number;
  weights: number[][]; // [outNeurons, inNeurons]
  biases: number[]; // [outNeurons]
}

export interface ParameterManagerState {
  networkId: string;
  schemaVersion: string;
  parameterVersion: number;
  initialization: InitializationConfig;
  layers: LayerParameterBlock[];
}

export interface ParameterSummaryStats {
  totalParameters: number;
  totalWeights: number;
  totalBiases: number;
  minWeight: number;
  maxWeight: number;
  meanAbsWeight: number;
  l2Norm: number;
}

export type OperationTraceType =
  | 'weighted_sum'
  | 'matmul'
  | 'bias_add'
  | 'activation'
  | 'loss'
  | 'backward_loss'
  | 'backward_activation'
  | 'backward_linear'
  | 'optimizer_update';

export interface BaseOperationTrace {
  id: string;
  order: number;
  type: OperationTraceType;
  layerId: string;
  neuronIndex?: number;
  formula: string;
  inputRefs: string[];
  outputRef: string;
  inputShape: number[];
  outputShape: number[];
  durationMs: number;
  note: string;
}

export interface WeightedSumOpTrace extends BaseOperationTrace {
  type: 'weighted_sum';
  biasValue: number;
  products: number[];
  weightedSum: number;
}

export interface MatMulOpTrace extends BaseOperationTrace {
  type: 'matmul';
  weightShape: [number, number];
}

export interface BiasAddOpTrace extends BaseOperationTrace {
  type: 'bias_add';
}

export interface ActivationOpTrace extends BaseOperationTrace {
  type: 'activation';
  activation: SimActivationType;
  saturatedCount: number;
  deadReluCount: number;
}

export interface LossOpTrace extends BaseOperationTrace {
  type: 'loss';
  lossType: SimLossType;
  lossValue: number;
  inputKind: 'logits' | 'probabilities' | 'continuous';
}

export interface BackwardOpTrace extends BaseOperationTrace {
  type: 'backward_loss' | 'backward_activation' | 'backward_linear';
  maxAbsGrad: number;
  gradNorm: number;
}

export interface OptimizerUpdateOpTrace extends BaseOperationTrace {
  type: 'optimizer_update';
  optimizer: SimOptimizerType;
  learningRate: number;
  step: number;
  maxUpdateMagnitude: number;
}

export type OperationTrace =
  | WeightedSumOpTrace
  | MatMulOpTrace
  | BiasAddOpTrace
  | ActivationOpTrace
  | LossOpTrace
  | BackwardOpTrace
  | OptimizerUpdateOpTrace;

export interface ExecutionTrace {
  traceId: string;
  schemaVersion: string;
  engineVersion: string;
  simulationId: string;
  networkId: string;
  parameterVersion: number;
  status: SimulationComponentStatus;
  operations: OperationTrace[];
  snapshots: Record<string, TensorSnapshotRef>;
  totalDurationMs: number;
}

export interface LayerForwardRecord {
  layerId: string;
  layerIndex: number;
  activation: SimActivationType;
  inputShape: number[];
  weightShape: [number, number];
  outputShape: number[];
  inputA: number[][]; // [batch, in]
  preActivationZ: number[][]; // [batch, out]
  outputA: number[][]; // [batch, out]
  neuronWeightedSums?: Array<{
    neuronIndex: number;
    products: number[];
    bias: number;
    z: number;
    a: number;
  }>;
}

export interface SimulationConfig {
  network: NetworkGraphConfig;
  inputs: number[][]; // [batch, input_neurons] or wrapped from [input_neurons]
  executionMode: SimulationExecutionMode;
  randomSeed?: number;
  stepLimit?: {
    maxLayerIndex?: number;
    maxNeuronIndex?: number;
  };
}

export interface SimulationResult {
  simulationId: string;
  engineVersion: string;
  outputs: number[][];
  layerRecords: LayerForwardRecord[];
  trace: ExecutionTrace;
  status: 'completed' | 'failed';
  error?: {
    code: SimulationErrorCode;
    message: string;
    operationId?: string;
    layerId?: string;
  };
}

export interface LayerGradientRecord {
  layerId: string;
  layerIndex: number;
  dL_dA: number[][]; // [batch, out]
  dA_dZ: number[][]; // [batch, out]
  dL_dZ: number[][]; // [batch, out]
  dL_dW: number[][]; // [out, in]
  dL_db: number[]; // [out]
  weightGradNorm: number;
  biasGradNorm: number;
}

export interface ChainRuleTermBreakdown {
  layerId: string;
  outNeuron: number;
  inIndex: number;
  weightValue: number;
  inputActivation: number;
  dL_da: number;
  da_dz: number;
  dz_dw: number;
  analyticalGrad: number;
  equation: string;
}

export interface ComputationalGraphNode {
  id: string;
  label: string;
  kind: 'input' | 'parameter' | 'op' | 'activation' | 'loss' | 'gradient';
  layerId?: string;
  forwardPreview: number[];
  backwardPreview?: number[];
}

export interface ComputationalGraphEdge {
  from: string;
  to: string;
  direction: 'forward' | 'backward';
  label: string;
}

export interface BackwardPassResult {
  simulationId: string;
  lossType: SimLossType;
  lossValue: number;
  predictions: number[][];
  targets: number[][];
  totalGradNorm: number;
  layerGradients: LayerGradientRecord[];
  chainRuleTerms: ChainRuleTermBreakdown[];
  computationalGraph: {
    nodes: ComputationalGraphNode[];
    edges: ComputationalGraphEdge[];
  };
  trace: ExecutionTrace;
}

export interface GradientCheckItem {
  layerId: string;
  layerIndex: number;
  paramKind: 'weight' | 'bias';
  outNeuron: number;
  inIndex: number | null;
  analytical: number;
  numerical: number;
  absDiff: number;
  relDiff: number;
  passed: boolean;
  nearNonDifferentiablePoint: boolean;
}

export interface GradientCheckReport {
  epsilon: number;
  absTolerance: number;
  relTolerance: number;
  checkedParameters: number;
  skippedNondifferentiable: number;
  maxAbsDiff: number;
  maxRelDiff: number;
  passed: boolean;
  items: GradientCheckItem[];
}

export interface SimOptimizerState {
  optimizer: SimOptimizerType;
  step: number;
  learningRate: number;
  momentumBeta: number;
  rmspropAlpha: number;
  beta1: number;
  beta2: number;
  epsilon: number;
  weightDecay: number;
  mW: number[][][];
  vW: number[][][];
  mb: number[][];
  vb: number[][];
}

export interface OptimizerParameterSnapshot {
  layerId: string;
  weightShape: [number, number];
  beforeWeights: number[][];
  gradientsW: number[][];
  updateDeltaW: number[][];
  afterWeights: number[][];
  beforeBiases: number[];
  gradientsB: number[];
  updateDeltaB: number[];
  afterBiases: number[];
  maxUpdateMagnitude: number;
}

export interface OptimizerStepReport {
  optimizer: SimOptimizerType;
  step: number;
  learningRate: number;
  parameterSnapshots: OptimizerParameterSnapshot[];
  totalUpdateNorm: number;
  optimizerStateAfter: SimOptimizerState;
  updatedParams: ParameterManagerState;
}

export type SimDatasetId =
  | 'and'
  | 'or'
  | 'xor'
  | 'linear_regression'
  | 'binary_circle'
  | 'moons'
  | 'clusters';

export interface SimDatasetSample {
  id: number;
  inputs: number[];
  targets: number[];
  split: 'train' | 'val';
}

export interface SimDatasetBatch {
  batchIndex: number;
  inputs: number[][];
  targets: number[][];
}

export interface TrainingLoopConfig {
  datasetId: SimDatasetId;
  sampleCount: number;
  noise: number;
  seed: number;
  valSplitRatio: number;
  shuffle: boolean;
  epochs: number;
  batchSize: number;
  learningRate: number;
  optimizer: SimOptimizerType;
  lossType: SimLossType;
  weightDecay?: number;
  momentumBeta?: number;
}

export interface TrainingEpochMetrics {
  epoch: number;
  trainLoss: number;
  valLoss: number;
  trainAccuracy: number | null;
  valAccuracy: number | null;
  gradNorm: number;
  paramUpdateNorm: number;
  durationMs: number;
}

export interface TrainingRunResult {
  status: 'completed' | 'cancelled' | 'failed';
  config: TrainingLoopConfig;
  initialParams: ParameterManagerState;
  finalParams: ParameterManagerState;
  optimizerState: SimOptimizerState;
  epochHistory: TrainingEpochMetrics[];
  totalDurationMs: number;
  error?: { code: SimulationErrorCode; message: string };
}

export interface ExperimentSnapshotRecord {
  snapshotType: 'saved_configuration' | 'completed_simulation' | 'verified_result' | 'experimental_conclusion';
  simulationId: string;
  engineVersion: string;
  configSchemaVersion: string;
  traceSchemaVersion: string;
  createdAt: string;
  executionMode: SimulationExecutionMode;
  networkConfig: NetworkGraphConfig;
  parameters: ParameterManagerState;
  inputs: number[][];
  targets?: number[][];
  lossType?: SimLossType;
  optimizerConfig?: {
    optimizer: SimOptimizerType;
    learningRate: number;
    weightDecay?: number;
  };
  datasetRef?: {
    datasetId: SimDatasetId;
    sampleCount: number;
    noise: number;
    seed: number;
  };
  results?: {
    outputs: number[][];
    loss?: number;
    gradCheckPassed?: boolean;
    gradCheckMaxAbsDiff?: number;
  };
  traceRefId?: string;
  conclusionNotes?: string;
}

export interface VisualizationLayerNode {
  layerId: string;
  layerIndex: number;
  type: 'input' | 'hidden' | 'output';
  activation?: SimActivationType;
  neurons: Array<{
    neuronIndex: number;
    preActivationZ: number | null;
    activationA: number | null;
    bias: number | null;
    deltaGrad: number | null;
  }>;
}

export interface VisualizationEdge {
  id: string;
  fromLayerIndex: number;
  fromNeuronIndex: number;
  toLayerIndex: number;
  toNeuronIndex: number;
  weight: number;
  weightGrad: number | null;
}

export interface SimulationVisualizationModel {
  status: SimulationComponentStatus;
  layers: VisualizationLayerNode[];
  edges: VisualizationEdge[];
  lastError?: string;
}

export interface BrowserVsPythonComparisonReport {
  browserEnvironment: string;
  pythonEnvironment: string;
  tolerance: { atol: number; rtol: number };
  browserOutputs: number[][];
  pythonOutputs: number[][];
  maxAbsDiff: number;
  maxRelDiff: number;
  withinTolerance: boolean;
  precisionNotes: string[];
}

import {
  applyActivationBackwardVector,
  applyActivationVector,
} from './activations';
import { computeLossWithGradients } from './losses';
import {
  cloneParameterState,
  createSeededSimRng,
  validateNetworkGraph,
  validateParametersMatchGraph,
} from './network';
import {
  DEFAULT_SIMULATION_LIMITS,
  assertFiniteValues,
  createSnapshotRef,
  l2Norm,
} from './tensor';
import {
  BackwardPassResult,
  BrowserVsPythonComparisonReport,
  ChainRuleTermBreakdown,
  ComputationalGraphEdge,
  ComputationalGraphNode,
  EXECUTION_TRACE_SCHEMA_VERSION,
  ExecutionTrace,
  ExperimentSnapshotRecord,
  GradientCheckItem,
  GradientCheckReport,
  LayerForwardRecord,
  LayerGradientRecord,
  NetworkGraphConfig,
  OperationTrace,
  OptimizerParameterSnapshot,
  OptimizerStepReport,
  ParameterManagerState,
  SIMULATION_CONFIG_SCHEMA_VERSION,
  SIMULATION_ENGINE_VERSION,
  SimActivationType,
  SimDatasetBatch,
  SimDatasetId,
  SimDatasetSample,
  SimLossType,
  SimOptimizerState,
  SimOptimizerType,
  SimulationComponentStatus,
  SimulationEngineError,
  SimulationExecutionMode,
  SimulationResourceLimits,
  SimulationResult,
  SimulationVisualizationModel,
  TensorSnapshotRef,
  TrainingEpochMetrics,
  TrainingLoopConfig,
  TrainingRunResult,
} from './types';

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function checkCancelled(signal?: AbortSignal, opId?: string): void {
  if (signal?.aborted) {
    throw new SimulationEngineError(
      'EXECUTION_CANCELLED',
      'Simulation execution was cancelled by user or timeout signal.',
      { operationId: opId }
    );
  }
}

export function normalizeInputBatch(
  inputs: number[] | number[][],
  expectedInputNeurons: number,
  limits: SimulationResourceLimits = DEFAULT_SIMULATION_LIMITS
): number[][] {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      'Simulation inputs cannot be empty.',
      { expectedShape: [1, expectedInputNeurons], actualShape: [0] }
    );
  }
  const batch: number[][] = Array.isArray(inputs[0])
    ? (inputs as number[][])
    : [inputs as number[]];

  if (batch.length > limits.maxBatchSize) {
    throw new SimulationEngineError(
      'RESOURCE_LIMIT',
      `Batch size (${batch.length}) exceeds configured browser limit (${limits.maxBatchSize}).`
    );
  }

  for (let b = 0; b < batch.length; b++) {
    const row = batch[b];
    if (!Array.isArray(row) || row.length !== expectedInputNeurons) {
      throw new SimulationEngineError(
        'INVALID_TENSOR_SHAPE',
        `Input sample ${b} shape mismatch: expected [${expectedInputNeurons}], received [${Array.isArray(row) ? row.length : 0}].`,
        {
          expectedShape: [batch.length, expectedInputNeurons],
          actualShape: [batch.length, Array.isArray(row) ? row.length : 0],
          layerId: 'input',
        }
      );
    }
    assertFiniteValues(row, `inputs[${b}]`, 'input_validate', 'input');
  }

  return batch.map((r) => [...r]);
}

export function executeForwardPass(params: {
  simulationId?: string;
  config: NetworkGraphConfig;
  parameters: ParameterManagerState;
  inputs: number[] | number[][];
  executionMode?: SimulationExecutionMode;
  stepLimit?: { maxLayerIndex?: number; maxNeuronIndex?: number };
  limits?: SimulationResourceLimits;
  signal?: AbortSignal;
}): SimulationResult {
  const limits = params.limits ?? DEFAULT_SIMULATION_LIMITS;
  const simulationId =
    params.simulationId ?? `sim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const traceId = `trace-${simulationId}`;
  const t0 = nowMs();

  validateParametersMatchGraph(params.config, params.parameters, limits);
  const inputDim = params.config.layers[0].neurons;
  const batchInputs = normalizeInputBatch(params.inputs, inputDim, limits);
  const batchSize = batchInputs.length;

  const snapshots: Record<string, TensorSnapshotRef> = {};
  const operations: OperationTrace[] = [];
  let opOrder = 0;

  const pushOp = (op: OperationTrace) => {
    if (operations.length >= limits.maxTraceOperations) {
      throw new SimulationEngineError(
        'RESOURCE_LIMIT',
        `Execution trace exceeded ${limits.maxTraceOperations} operation limit.`
      );
    }
    operations.push(op);
  };

  const inputRefId = `snap_input`;
  snapshots[inputRefId] = createSnapshotRef(
    inputRefId,
    'Network Input X',
    batchInputs.flat(),
    [batchSize, inputDim]
  );

  let currentA = batchInputs;
  let currentRefId = inputRefId;
  const layerRecords: LayerForwardRecord[] = [];
  const maxLayerIdx =
    params.stepLimit?.maxLayerIndex !== undefined
      ? Math.min(params.parameters.layers.length - 1, params.stepLimit.maxLayerIndex)
      : params.parameters.layers.length - 1;

  for (let l = 0; l <= maxLayerIdx; l++) {
    checkCancelled(params.signal, `forward_layer_${l}`);
    const block = params.parameters.layers[l];
    const layerStart = nowMs();
    const isFinalLimitedLayer = l === maxLayerIdx && params.stepLimit?.maxNeuronIndex !== undefined;
    const activeNeuronLimit = isFinalLimitedLayer
      ? Math.max(0, Math.min(block.outNeurons - 1, params.stepLimit!.maxNeuronIndex!))
      : block.outNeurons - 1;

    const wRefId = `snap_W_${block.layerId}`;
    snapshots[wRefId] = createSnapshotRef(
      wRefId,
      `Weights W[${l + 1}]`,
      block.weights.flat(),
      [block.outNeurons, block.inNeurons]
    );

    const bRefId = `snap_b_${block.layerId}`;
    snapshots[bRefId] = createSnapshotRef(
      bRefId,
      `Biases b[${l + 1}]`,
      block.biases,
      [block.outNeurons]
    );

    const matmulOut: number[][] = [];
    const preActivationZ: number[][] = [];
    const outputA: number[][] = [];
    const neuronWeightedSums: LayerForwardRecord['neuronWeightedSums'] = [];

    for (let b = 0; b < batchSize; b++) {
      const aIn = currentA[b];
      const matRow = new Array<number>(block.outNeurons).fill(0);
      const zRow = new Array<number>(block.outNeurons).fill(0);
      for (let i = 0; i <= activeNeuronLimit; i++) {
        let dot = 0;
        const products: number[] = [];
        for (let j = 0; j < block.inNeurons; j++) {
          const prod = block.weights[i][j] * aIn[j];
          products.push(prod);
          dot += prod;
        }
        matRow[i] = dot;
        const zi = dot + block.biases[i];
        zRow[i] = zi;
        if (b === 0) {
          neuronWeightedSums.push({
            neuronIndex: i,
            products,
            bias: block.biases[i],
            z: zi,
            a: zi, // filled right after activation
          });
        }
      }
      matmulOut.push(matRow);
      preActivationZ.push(zRow);
    }

    let saturatedCount = 0;
    let deadReluCount = 0;
    for (let b = 0; b < batchSize; b++) {
      const { a, saturatedCount: sat, deadReluCount: dead } = applyActivationVector(
        preActivationZ[b],
        block.activation,
        block.leakyAlpha,
        block.layerId
      );
      saturatedCount += sat;
      deadReluCount += dead;
      if (isFinalLimitedLayer) {
        for (let i = activeNeuronLimit + 1; i < block.outNeurons; i++) {
          a[i] = 0;
        }
      }
      outputA.push(a);
      if (b === 0) {
        for (let i = 0; i <= activeNeuronLimit; i++) {
          neuronWeightedSums[i].a = a[i];
        }
      }
    }

    const matRefId = `snap_M_${block.layerId}`;
    snapshots[matRefId] = createSnapshotRef(
      matRefId,
      `MatMul W[${l + 1}]·a[${l}]`,
      matmulOut.flat(),
      [batchSize, block.outNeurons]
    );
    const zRefId = `snap_Z_${block.layerId}`;
    snapshots[zRefId] = createSnapshotRef(
      zRefId,
      `Pre-activation z[${l + 1}]`,
      preActivationZ.flat(),
      [batchSize, block.outNeurons]
    );
    const aRefId = `snap_A_${block.layerId}`;
    snapshots[aRefId] = createSnapshotRef(
      aRefId,
      `Activation a[${l + 1}]`,
      outputA.flat(),
      [batchSize, block.outNeurons]
    );

    const dur = Math.max(0.001, nowMs() - layerStart);

    // Record detailed single-neuron traces for batch sample 0 when in guided/inspection mode or small layers
    if (block.outNeurons <= 8) {
      for (let i = 0; i <= activeNeuronLimit; i++) {
        const nInfo = neuronWeightedSums[i];
        pushOp({
          id: `op_${opOrder}`,
          order: opOrder++,
          type: 'weighted_sum',
          layerId: block.layerId,
          neuronIndex: i,
          formula: `z[${l + 1},${i}] = Σ w·x + b = ${nInfo.z.toFixed(6)}`,
          inputRefs: [currentRefId, wRefId, bRefId],
          outputRef: zRefId,
          inputShape: [block.inNeurons],
          outputShape: [1],
          durationMs: dur / Math.max(1, block.outNeurons),
          note: `Neuron ${i} weighted sum with bias ${nInfo.bias.toFixed(4)}`,
          biasValue: nInfo.bias,
          products: nInfo.products,
          weightedSum: nInfo.z,
        });
      }
    }

    pushOp({
      id: `op_${opOrder}`,
      order: opOrder++,
      type: 'matmul',
      layerId: block.layerId,
      formula: `M[${l + 1}] = a[${l}] · W[${l + 1}]ᵀ`,
      inputRefs: [currentRefId, wRefId],
      outputRef: matRefId,
      inputShape: [batchSize, block.inNeurons],
      outputShape: [batchSize, block.outNeurons],
      weightShape: [block.outNeurons, block.inNeurons],
      durationMs: dur * 0.5,
      note: `Matrix projection [${batchSize},${block.inNeurons}] → [${batchSize},${block.outNeurons}]`,
    });

    pushOp({
      id: `op_${opOrder}`,
      order: opOrder++,
      type: 'bias_add',
      layerId: block.layerId,
      formula: `z[${l + 1}] = M[${l + 1}] + b[${l + 1}]`,
      inputRefs: [matRefId, bRefId],
      outputRef: zRefId,
      inputShape: [batchSize, block.outNeurons],
      outputShape: [batchSize, block.outNeurons],
      durationMs: dur * 0.2,
      note: `Broadcasts bias vector [${block.outNeurons}] across batch size ${batchSize}`,
    });

    pushOp({
      id: `op_${opOrder}`,
      order: opOrder++,
      type: 'activation',
      layerId: block.layerId,
      formula: `a[${l + 1}] = ${block.activation}(z[${l + 1}])`,
      inputRefs: [zRefId],
      outputRef: aRefId,
      inputShape: [batchSize, block.outNeurons],
      outputShape: [batchSize, block.outNeurons],
      activation: block.activation,
      saturatedCount,
      deadReluCount,
      durationMs: dur * 0.3,
      note: `Applies ${block.activation} nonlinearity`,
    });

    layerRecords.push({
      layerId: block.layerId,
      layerIndex: l,
      activation: block.activation,
      inputShape: [batchSize, block.inNeurons],
      weightShape: [block.outNeurons, block.inNeurons],
      outputShape: [batchSize, block.outNeurons],
      inputA: currentA,
      preActivationZ,
      outputA,
      neuronWeightedSums,
    });

    currentA = outputA;
    currentRefId = aRefId;
  }

  return {
    simulationId,
    engineVersion: SIMULATION_ENGINE_VERSION,
    outputs: currentA,
    layerRecords,
    trace: {
      traceId,
      schemaVersion: EXECUTION_TRACE_SCHEMA_VERSION,
      engineVersion: SIMULATION_ENGINE_VERSION,
      simulationId,
      networkId: params.config.networkId,
      parameterVersion: params.parameters.parameterVersion,
      status: 'completed',
      operations,
      snapshots,
      totalDurationMs: Math.max(0.001, nowMs() - t0),
    },
    status: 'completed',
  };
}

export function executeBackwardPass(params: {
  simulationId?: string;
  config: NetworkGraphConfig;
  parameters: ParameterManagerState;
  inputs: number[] | number[][];
  targets: number[] | number[][];
  lossType: SimLossType;
  strictProbabilities?: boolean;
  limits?: SimulationResourceLimits;
  signal?: AbortSignal;
}): BackwardPassResult {
  const limits = params.limits ?? DEFAULT_SIMULATION_LIMITS;
  const fwd = executeForwardPass({
    simulationId: params.simulationId,
    config: params.config,
    parameters: params.parameters,
    inputs: params.inputs,
    limits,
    signal: params.signal,
  });

  const batchSize = fwd.outputs.length;
  const outDim = fwd.outputs[0].length;
  const batchTargets: number[][] = Array.isArray(params.targets[0])
    ? (params.targets as number[][])
    : [params.targets as number[]];

  if (batchTargets.length !== batchSize) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Target batch size (${batchTargets.length}) does not match input batch size (${batchSize}).`,
      { expectedShape: [batchSize, outDim], actualShape: [batchTargets.length, outDim] }
    );
  }
  for (let b = 0; b < batchSize; b++) {
    if (!Array.isArray(batchTargets[b]) || batchTargets[b].length !== outDim) {
      throw new SimulationEngineError(
        'INVALID_TENSOR_SHAPE',
        `Target sample ${b} expected dimension ${outDim}, got ${batchTargets[b]?.length ?? 0}.`,
        { expectedShape: [outDim], actualShape: [batchTargets[b]?.length ?? 0] }
      );
    }
  }

  const lossEval = computeLossWithGradients(params.lossType, fwd.outputs, batchTargets, {
    strictProbabilities: params.strictProbabilities,
  });

  const trace = fwd.trace;
  let opOrder = trace.operations.length;
  const targetRefId = 'snap_targets';
  trace.snapshots[targetRefId] = createSnapshotRef(
    targetRefId,
    'Expected Targets Y',
    batchTargets.flat(),
    [batchSize, outDim]
  );
  const lossRefId = 'snap_loss';
  trace.snapshots[lossRefId] = createSnapshotRef(
    lossRefId,
    `Loss (${params.lossType})`,
    [lossEval.loss],
    [1]
  );

  const lastLayerSnapId = `snap_A_${params.parameters.layers[params.parameters.layers.length - 1].layerId}`;
  trace.operations.push({
    id: `op_${opOrder}`,
    order: opOrder++,
    type: 'loss',
    layerId: 'loss',
    formula: `${params.lossType.toUpperCase()}(ŷ, y) = ${lossEval.loss.toFixed(6)}`,
    inputRefs: [lastLayerSnapId, targetRefId],
    outputRef: lossRefId,
    inputShape: [batchSize, outDim],
    outputShape: [1],
    lossType: params.lossType,
    lossValue: lossEval.loss,
    inputKind: lossEval.inputKind,
    durationMs: 0.01,
    note: `Loss input kind: ${lossEval.inputKind}`,
  });

  const lossGradRefId = 'snap_dL_dYhat';
  trace.snapshots[lossGradRefId] = createSnapshotRef(
    lossGradRefId,
    'Gradient ∂L/∂ŷ',
    lossEval.gradients.flat(),
    [batchSize, outDim]
  );
  trace.operations.push({
    id: `op_${opOrder}`,
    order: opOrder++,
    type: 'backward_loss',
    layerId: 'loss',
    formula: '∂L/∂ŷ',
    inputRefs: [lossRefId],
    outputRef: lossGradRefId,
    inputShape: [1],
    outputShape: [batchSize, outDim],
    maxAbsGrad: Math.max(0, ...lossEval.gradients.flat().map((v) => Math.abs(v))),
    gradNorm: l2Norm(lossEval.gradients.flat()),
    durationMs: 0.01,
    note: 'Upstream error signal from objective loss',
  });

  const numLayers = params.parameters.layers.length;
  const layerGradients: LayerGradientRecord[] = new Array(numLayers);
  let current_dL_dA = lossEval.gradients;
  let totalNormSq = 0;

  for (let l = numLayers - 1; l >= 0; l--) {
    checkCancelled(params.signal, `backward_layer_${l}`);
    const block = params.parameters.layers[l];
    const fwdRec = fwd.layerRecords[l];

    const dA_dZ: number[][] = [];
    const dL_dZ: number[][] = [];

    for (let b = 0; b < batchSize; b++) {
      const backAct = applyActivationBackwardVector(
        fwdRec.preActivationZ[b],
        fwdRec.outputA[b],
        current_dL_dA[b],
        block.activation,
        block.leakyAlpha,
        block.layerId
      );
      dA_dZ.push(backAct.dA_dZ);
      dL_dZ.push(backAct.dL_dZ);
    }

    const dL_dW: number[][] = Array.from({ length: block.outNeurons }, () =>
      new Array<number>(block.inNeurons).fill(0)
    );
    const dL_db: number[] = new Array<number>(block.outNeurons).fill(0);

    for (let b = 0; b < batchSize; b++) {
      for (let i = 0; i < block.outNeurons; i++) {
        const dz = dL_dZ[b][i];
        dL_db[i] += dz;
        for (let j = 0; j < block.inNeurons; j++) {
          dL_dW[i][j] += dz * fwdRec.inputA[b][j];
        }
      }
    }

    let wSq = 0;
    let bSq = 0;
    for (let i = 0; i < block.outNeurons; i++) {
      bSq += dL_db[i] * dL_db[i];
      for (let j = 0; j < block.inNeurons; j++) {
        wSq += dL_dW[i][j] * dL_dW[i][j];
      }
    }
    totalNormSq += wSq + bSq;

    layerGradients[l] = {
      layerId: block.layerId,
      layerIndex: l,
      dL_dA: current_dL_dA,
      dA_dZ,
      dL_dZ,
      dL_dW,
      dL_db,
      weightGradNorm: Math.sqrt(wSq),
      biasGradNorm: Math.sqrt(bSq),
    };

    const dzRefId = `snap_dL_dZ_${block.layerId}`;
    trace.snapshots[dzRefId] = createSnapshotRef(
      dzRefId,
      `Layer delta δ[${l + 1}]`,
      dL_dZ.flat(),
      [batchSize, block.outNeurons]
    );
    const dwRefId = `snap_dL_dW_${block.layerId}`;
    trace.snapshots[dwRefId] = createSnapshotRef(
      dwRefId,
      `Weight gradient ∂L/∂W[${l + 1}]`,
      dL_dW.flat(),
      [block.outNeurons, block.inNeurons]
    );

    trace.operations.push({
      id: `op_${opOrder}`,
      order: opOrder++,
      type: 'backward_activation',
      layerId: block.layerId,
      formula: `δ[${l + 1}] = ∂L/∂a[${l + 1}] ⊙ ${block.activation}'(z[${l + 1}])`,
      inputRefs: [l === numLayers - 1 ? lossGradRefId : `snap_dL_dA_prev_${l + 1}`],
      outputRef: dzRefId,
      inputShape: [batchSize, block.outNeurons],
      outputShape: [batchSize, block.outNeurons],
      maxAbsGrad: Math.max(0, ...dL_dZ.flat().map((v) => Math.abs(v))),
      gradNorm: l2Norm(dL_dZ.flat()),
      durationMs: 0.01,
      note: 'Chain-rule backprop across nonlinearity',
    });

    trace.operations.push({
      id: `op_${opOrder}`,
      order: opOrder++,
      type: 'backward_linear',
      layerId: block.layerId,
      formula: `∂L/∂W[${l + 1}] = δ[${l + 1}]ᵀ · a[${l}]`,
      inputRefs: [dzRefId, `snap_A_${l === 0 ? 'input' : params.parameters.layers[l - 1].layerId}`],
      outputRef: dwRefId,
      inputShape: [batchSize, block.outNeurons],
      outputShape: [block.outNeurons, block.inNeurons],
      maxAbsGrad: Math.max(0, ...dL_dW.flat().map((v) => Math.abs(v))),
      gradNorm: Math.sqrt(wSq),
      durationMs: 0.01,
      note: 'Weight and bias gradient accumulation',
    });

    if (l > 0) {
      const next_dL_dA: number[][] = [];
      for (let b = 0; b < batchSize; b++) {
        const row = new Array<number>(block.inNeurons).fill(0);
        for (let j = 0; j < block.inNeurons; j++) {
          let sum = 0;
          for (let i = 0; i < block.outNeurons; i++) {
            sum += block.weights[i][j] * dL_dZ[b][i];
          }
          row[j] = sum;
        }
        next_dL_dA.push(row);
      }
      const prevRef = `snap_dL_dA_prev_${l}`;
      trace.snapshots[prevRef] = createSnapshotRef(
        prevRef,
        `Upstream gradient ∂L/∂a[${l}]`,
        next_dL_dA.flat(),
        [batchSize, block.inNeurons]
      );
      current_dL_dA = next_dL_dA;
    }
  }

  // Educational chain-rule breakdown (sample 0, capped cleanly)
  const chainRuleTerms: ChainRuleTermBreakdown[] = [];
  for (let l = 0; l < numLayers; l++) {
    const block = params.parameters.layers[l];
    const fwdRec = fwd.layerRecords[l];
    const gradRec = layerGradients[l];
    for (let i = 0; i < Math.min(4, block.outNeurons); i++) {
      for (let j = 0; j < Math.min(4, block.inNeurons); j++) {
        const dL_da = gradRec.dL_dA[0][i];
        const da_dz = gradRec.dA_dZ[0][i];
        const dz_dw = fwdRec.inputA[0][j];
        const analytic = gradRec.dL_dW[i][j];
        chainRuleTerms.push({
          layerId: block.layerId,
          outNeuron: i,
          inIndex: j,
          weightValue: block.weights[i][j],
          inputActivation: dz_dw,
          dL_da,
          da_dz,
          dz_dw,
          analyticalGrad: analytic,
          equation: `∂L/∂w[${i},${j}] = (${dL_da.toFixed(4)}) × (${da_dz.toFixed(4)}) × (${dz_dw.toFixed(4)}) = ${analytic.toFixed(6)}`,
        });
      }
    }
  }

  // Differentiable computational graph nodes & edges (Section 13.3)
  const nodes: ComputationalGraphNode[] = [
    {
      id: 'cg_input',
      label: 'Input x',
      kind: 'input',
      forwardPreview: fwd.layerRecords[0]?.inputA[0] ?? [],
    },
  ];
  const edges: ComputationalGraphEdge[] = [];
  let prevCgId = 'cg_input';

  for (let l = 0; l < numLayers; l++) {
    const block = params.parameters.layers[l];
    const fwdRec = fwd.layerRecords[l];
    const gradRec = layerGradients[l];
    const matId = `cg_mat_${block.layerId}`;
    const actId = `cg_act_${block.layerId}`;
    const paramId = `cg_param_${block.layerId}`;

    nodes.push({
      id: paramId,
      label: `Weights W${l + 1} & b${l + 1}`,
      kind: 'parameter',
      layerId: block.layerId,
      forwardPreview: block.weights.flat().slice(0, 4),
      backwardPreview: gradRec.dL_dW.flat().slice(0, 4),
    });
    nodes.push({
      id: matId,
      label: `Linear z${l + 1} = W·a + b`,
      kind: 'op',
      layerId: block.layerId,
      forwardPreview: fwdRec.preActivationZ[0],
      backwardPreview: gradRec.dL_dZ[0],
    });
    nodes.push({
      id: actId,
      label: `${block.activation}(z${l + 1})`,
      kind: 'activation',
      layerId: block.layerId,
      forwardPreview: fwdRec.outputA[0],
      backwardPreview: gradRec.dL_dA[0],
    });

    edges.push({ from: prevCgId, to: matId, direction: 'forward', label: 'a' });
    edges.push({ from: paramId, to: matId, direction: 'forward', label: 'W,b' });
    edges.push({ from: matId, to: actId, direction: 'forward', label: 'z' });
    edges.push({ from: actId, to: matId, direction: 'backward', label: 'da/dz' });
    edges.push({ from: matId, to: paramId, direction: 'backward', label: '∂L/∂W' });
    prevCgId = actId;
  }

  nodes.push({
    id: 'cg_loss',
    label: `Loss (${params.lossType.toUpperCase()})`,
    kind: 'loss',
    forwardPreview: [lossEval.loss],
    backwardPreview: lossEval.gradients[0],
  });
  edges.push({ from: prevCgId, to: 'cg_loss', direction: 'forward', label: 'ŷ' });
  edges.push({ from: 'cg_loss', to: prevCgId, direction: 'backward', label: '∂L/∂ŷ' });

  return {
    simulationId: fwd.simulationId,
    lossType: params.lossType,
    lossValue: lossEval.loss,
    predictions: fwd.outputs,
    targets: batchTargets,
    totalGradNorm: Math.sqrt(totalNormSq),
    layerGradients,
    chainRuleTerms,
    computationalGraph: { nodes, edges },
    trace,
  };
}

export function verifyGradientsFiniteDifference(params: {
  config: NetworkGraphConfig;
  parameters: ParameterManagerState;
  inputs: number[] | number[][];
  targets: number[] | number[][];
  lossType: SimLossType;
  epsilon?: number;
  absTolerance?: number;
  relTolerance?: number;
}): GradientCheckReport {
  const epsilon = params.epsilon ?? 1e-5;
  const absTolerance = params.absTolerance ?? 1e-4;
  const relTolerance = params.relTolerance ?? 1e-3;

  const backward = executeBackwardPass({
    config: params.config,
    parameters: params.parameters,
    inputs: params.inputs,
    targets: params.targets,
    lossType: params.lossType,
  });

  const batchInputs = normalizeInputBatch(params.inputs, params.config.layers[0].neurons);
  const batchTargets = Array.isArray(params.targets[0])
    ? (params.targets as number[][])
    : [params.targets as number[]];

  const evalLossWithParams = (candidate: ParameterManagerState): number => {
    const f = executeForwardPass({
      config: params.config,
      parameters: candidate,
      inputs: batchInputs,
    });
    return computeLossWithGradients(params.lossType, f.outputs, batchTargets).loss;
  };

  // Detect nondifferentiable kinks (e.g., ReLU/LeakyReLU/Step with z close to 0)
  const forwardRefs = executeForwardPass({
    config: params.config,
    parameters: params.parameters,
    inputs: batchInputs,
  });

  const items: GradientCheckItem[] = [];
  let maxAbsDiff = 0;
  let maxRelDiff = 0;
  let skippedNondifferentiable = 0;

  for (let l = 0; l < params.parameters.layers.length; l++) {
    const block = params.parameters.layers[l];
    const gradBlock = backward.layerGradients[l];
    const fwdRec = forwardRefs.layerRecords[l];

    const isLayerNearKink = (neuronIdx: number): boolean => {
      if (block.activation === 'step') return true;
      if (block.activation === 'relu' || block.activation === 'leaky_relu') {
        return fwdRec.preActivationZ.some((row) => Math.abs(row[neuronIdx]) < epsilon * 10);
      }
      return false;
    };

    for (let i = 0; i < block.outNeurons; i++) {
      const nearKink = isLayerNearKink(i);
      for (let j = 0; j < block.inNeurons; j++) {
        const analytical = gradBlock.dL_dW[i][j];
        const plus = cloneParameterState(params.parameters);
        plus.layers[l].weights[i][j] += epsilon;
        const minus = cloneParameterState(params.parameters);
        minus.layers[l].weights[i][j] -= epsilon;
        const numerical = (evalLossWithParams(plus) - evalLossWithParams(minus)) / (2 * epsilon);
        const absDiff = Math.abs(analytical - numerical);
        const denom = Math.max(1e-8, Math.abs(analytical) + Math.abs(numerical));
        const relDiff = absDiff / denom;
        const passed = nearKink ? true : absDiff <= absTolerance || relDiff <= relTolerance;
        if (nearKink) {
          skippedNondifferentiable += 1;
        } else {
          if (absDiff > maxAbsDiff) maxAbsDiff = absDiff;
          if (relDiff > maxRelDiff) maxRelDiff = relDiff;
        }
        items.push({
          layerId: block.layerId,
          layerIndex: l,
          paramKind: 'weight',
          outNeuron: i,
          inIndex: j,
          analytical,
          numerical,
          absDiff,
          relDiff,
          passed,
          nearNonDifferentiablePoint: nearKink,
        });
      }

      const analyticalB = gradBlock.dL_db[i];
      const plusB = cloneParameterState(params.parameters);
      plusB.layers[l].biases[i] += epsilon;
      const minusB = cloneParameterState(params.parameters);
      minusB.layers[l].biases[i] -= epsilon;
      const numericalB = (evalLossWithParams(plusB) - evalLossWithParams(minusB)) / (2 * epsilon);
      const absDiffB = Math.abs(analyticalB - numericalB);
      const relDiffB = absDiffB / Math.max(1e-8, Math.abs(analyticalB) + Math.abs(numericalB));
      const passedB = nearKink ? true : absDiffB <= absTolerance || relDiffB <= relTolerance;
      if (!nearKink) {
        if (absDiffB > maxAbsDiff) maxAbsDiff = absDiffB;
        if (relDiffB > maxRelDiff) maxRelDiff = relDiffB;
      }
      items.push({
        layerId: block.layerId,
        layerIndex: l,
        paramKind: 'bias',
        outNeuron: i,
        inIndex: null,
        analytical: analyticalB,
        numerical: numericalB,
        absDiff: absDiffB,
        relDiff: relDiffB,
        passed: passedB,
        nearNonDifferentiablePoint: nearKink,
      });
    }
  }

  return {
    epsilon,
    absTolerance,
    relTolerance,
    checkedParameters: items.length,
    skippedNondifferentiable,
    maxAbsDiff,
    maxRelDiff,
    passed: items.every((item) => item.passed),
    items,
  };
}

export function createSimOptimizerState(
  params: ParameterManagerState,
  options: {
    optimizer: SimOptimizerType;
    learningRate: number;
    momentumBeta?: number;
    rmspropAlpha?: number;
    weightDecay?: number;
  }
): SimOptimizerState {
  return {
    optimizer: options.optimizer,
    step: 0,
    learningRate: options.learningRate,
    momentumBeta: options.momentumBeta ?? 0.9,
    rmspropAlpha: options.rmspropAlpha ?? 0.9,
    beta1: 0.9,
    beta2: 0.999,
    epsilon: 1e-8,
    weightDecay: options.weightDecay ?? (options.optimizer === 'adamw' ? 0.01 : 0),
    mW: params.layers.map((l) => l.weights.map((r) => r.map(() => 0))),
    vW: params.layers.map((l) => l.weights.map((r) => r.map(() => 0))),
    mb: params.layers.map((l) => l.biases.map(() => 0)),
    vb: params.layers.map((l) => l.biases.map(() => 0)),
  };
}

export function stepSimOptimizer(params: {
  parameters: ParameterManagerState;
  layerGradients: LayerGradientRecord[];
  optimizerState: SimOptimizerState;
}): OptimizerStepReport {
  const nextParams = cloneParameterState(params.parameters);
  nextParams.parameterVersion += 1;

  const opt: SimOptimizerState = {
    ...params.optimizerState,
    step: params.optimizerState.step + 1,
    mW: params.optimizerState.mW.map((l) => l.map((r) => [...r])),
    vW: params.optimizerState.vW.map((l) => l.map((r) => [...r])),
    mb: params.optimizerState.mb.map((l) => [...l]),
    vb: params.optimizerState.vb.map((l) => [...l]),
  };

  const lr = opt.learningRate;
  const eps = opt.epsilon;
  const snapshots: OptimizerParameterSnapshot[] = [];
  let totalDeltaSq = 0;

  for (let l = 0; l < nextParams.layers.length; l++) {
    const block = nextParams.layers[l];
    const grad = params.layerGradients[l];
    const beforeWeights = block.weights.map((r) => [...r]);
    const beforeBiases = [...block.biases];
    const updateDeltaW: number[][] = [];
    const updateDeltaB: number[] = [];
    let maxUpdateMagnitude = 0;

    for (let i = 0; i < block.outNeurons; i++) {
      const rowDelta: number[] = [];
      for (let j = 0; j < block.inNeurons; j++) {
        const w = block.weights[i][j];
        let g = grad.dL_dW[i][j];
        if (opt.optimizer !== 'adamw' && opt.weightDecay > 0) {
          g += opt.weightDecay * w;
        }

        let delta = 0;
        if (opt.optimizer === 'gd' || opt.optimizer === 'sgd' || opt.optimizer === 'minibatch_sgd') {
          delta = -lr * g;
        } else if (opt.optimizer === 'momentum') {
          opt.vW[l][i][j] = opt.momentumBeta * opt.vW[l][i][j] + g;
          delta = -lr * opt.vW[l][i][j];
        } else if (opt.optimizer === 'rmsprop') {
          opt.vW[l][i][j] = opt.rmspropAlpha * opt.vW[l][i][j] + (1 - opt.rmspropAlpha) * g * g;
          delta = -(lr * g) / (Math.sqrt(opt.vW[l][i][j]) + eps);
        } else {
          // adam / adamw
          opt.mW[l][i][j] = opt.beta1 * opt.mW[l][i][j] + (1 - opt.beta1) * g;
          opt.vW[l][i][j] = opt.beta2 * opt.vW[l][i][j] + (1 - opt.beta2) * g * g;
          const mHat = opt.mW[l][i][j] / (1 - Math.pow(opt.beta1, opt.step));
          const vHat = opt.vW[l][i][j] / (1 - Math.pow(opt.beta2, opt.step));
          const decayDelta = opt.optimizer === 'adamw' ? -lr * opt.weightDecay * w : 0;
          delta = -(lr * mHat) / (Math.sqrt(vHat) + eps) + decayDelta;
        }

        assertFiniteValues([delta], `optimizer_delta_W[${l}][${i}][${j}]`, 'optimizer_update', block.layerId);
        block.weights[i][j] = w + delta;
        rowDelta.push(delta);
        totalDeltaSq += delta * delta;
        if (Math.abs(delta) > maxUpdateMagnitude) maxUpdateMagnitude = Math.abs(delta);
      }
      updateDeltaW.push(rowDelta);

      const bVal = block.biases[i];
      const gb = grad.dL_db[i];
      let deltaB = 0;
      if (opt.optimizer === 'gd' || opt.optimizer === 'sgd' || opt.optimizer === 'minibatch_sgd') {
        deltaB = -lr * gb;
      } else if (opt.optimizer === 'momentum') {
        opt.vb[l][i] = opt.momentumBeta * opt.vb[l][i] + gb;
        deltaB = -lr * opt.vb[l][i];
      } else if (opt.optimizer === 'rmsprop') {
        opt.vb[l][i] = opt.rmspropAlpha * opt.vb[l][i] + (1 - opt.rmspropAlpha) * gb * gb;
        deltaB = -(lr * gb) / (Math.sqrt(opt.vb[l][i]) + eps);
      } else {
        opt.mb[l][i] = opt.beta1 * opt.mb[l][i] + (1 - opt.beta1) * gb;
        opt.vb[l][i] = opt.beta2 * opt.vb[l][i] + (1 - opt.beta2) * gb * gb;
        const mHat = opt.mb[l][i] / (1 - Math.pow(opt.beta1, opt.step));
        const vHat = opt.vb[l][i] / (1 - Math.pow(opt.beta2, opt.step));
        deltaB = -(lr * mHat) / (Math.sqrt(vHat) + eps);
      }

      assertFiniteValues([deltaB], `optimizer_delta_b[${l}][${i}]`, 'optimizer_update', block.layerId);
      block.biases[i] = bVal + deltaB;
      updateDeltaB.push(deltaB);
      totalDeltaSq += deltaB * deltaB;
      if (Math.abs(deltaB) > maxUpdateMagnitude) maxUpdateMagnitude = Math.abs(deltaB);
    }

    snapshots.push({
      layerId: block.layerId,
      weightShape: [block.outNeurons, block.inNeurons],
      beforeWeights,
      gradientsW: grad.dL_dW.map((r) => [...r]),
      updateDeltaW,
      afterWeights: block.weights.map((r) => [...r]),
      beforeBiases,
      gradientsB: [...grad.dL_db],
      updateDeltaB,
      afterBiases: [...block.biases],
      maxUpdateMagnitude,
    });
  }

  return {
    optimizer: opt.optimizer,
    step: opt.step,
    learningRate: lr,
    parameterSnapshots: snapshots,
    totalUpdateNorm: Math.sqrt(totalDeltaSq),
    optimizerStateAfter: opt,
    updatedParams: nextParams,
  };
}

export function generateSimulationDataset(
  datasetId: SimDatasetId,
  sampleCount = 64,
  noise = 0.05,
  seed = 42,
  valSplitRatio = 0.25
): SimDatasetSample[] {
  const rng = createSeededSimRng(seed);
  const samples: SimDatasetSample[] = [];
  const gaussian = () => {
    const u1 = Math.max(1e-7, rng());
    const u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  if (datasetId === 'and' || datasetId === 'or' || datasetId === 'xor') {
    const truth: Array<[number, number, number]> =
      datasetId === 'and'
        ? [
            [0, 0, 0],
            [0, 1, 0],
            [1, 0, 0],
            [1, 1, 1],
          ]
        : datasetId === 'or'
          ? [
              [0, 0, 0],
              [0, 1, 1],
              [1, 0, 1],
              [1, 1, 1],
            ]
          : [
              [0, 0, 0],
              [0, 1, 1],
              [1, 0, 1],
              [1, 1, 0],
            ];
    for (let i = 0; i < sampleCount; i++) {
      const base = truth[i % 4];
      const jitterX1 = sampleCount <= 8 ? 0 : gaussian() * noise;
      const jitterX2 = sampleCount <= 8 ? 0 : gaussian() * noise;
      const split: 'train' | 'val' =
        sampleCount <= 8 ? 'train' : rng() < valSplitRatio ? 'val' : 'train';
      samples.push({
        id: i,
        inputs: [base[0] + jitterX1, base[1] + jitterX2],
        targets: [base[2]],
        split,
      });
    }
    return samples;
  }

  for (let i = 0; i < sampleCount; i++) {
    const split: 'train' | 'val' = i % Math.round(1 / Math.max(0.1, valSplitRatio)) === 0 ? 'val' : 'train';
    if (datasetId === 'linear_regression') {
      const x1 = rng() * 2 - 1;
      const x2 = rng() * 2 - 1;
      const y = 0.7 * x1 - 0.5 * x2 + 0.2 + gaussian() * noise;
      samples.push({ id: i, inputs: [x1, x2], targets: [y], split });
    } else if (datasetId === 'binary_circle') {
      const inner = i % 2 === 0;
      const r = inner ? rng() * 0.45 : 0.65 + rng() * 0.35;
      const theta = rng() * Math.PI * 2;
      samples.push({
        id: i,
        inputs: [r * Math.cos(theta) + gaussian() * noise, r * Math.sin(theta) + gaussian() * noise],
        targets: [inner ? 1 : 0],
        split,
      });
    } else if (datasetId === 'moons') {
      const upper = i % 2 === 0;
      const theta = rng() * Math.PI;
      const x1 = upper ? Math.cos(theta) * 0.7 - 0.2 : 0.4 - Math.cos(theta) * 0.7;
      const x2 = upper ? Math.sin(theta) * 0.7 - 0.1 : 0.25 - Math.sin(theta) * 0.7;
      samples.push({
        id: i,
        inputs: [x1 + gaussian() * noise, x2 + gaussian() * noise],
        targets: [upper ? 1 : 0],
        split,
      });
    } else {
      // clusters
      const c = i % 2;
      const cx = c === 0 ? -0.6 : 0.6;
      const cy = c === 0 ? -0.5 : 0.5;
      samples.push({
        id: i,
        inputs: [cx + gaussian() * (0.2 + noise), cy + gaussian() * (0.2 + noise)],
        targets: [c],
        split,
      });
    }
  }

  return samples;
}

export function batchSimulationDataset(
  samples: SimDatasetSample[],
  batchSize: number,
  shuffle: boolean,
  seed: number
): SimDatasetBatch[] {
  const copy = [...samples];
  if (shuffle) {
    const rng = createSeededSimRng(seed);
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
  }
  const safeBatch = Math.max(1, batchSize);
  const batches: SimDatasetBatch[] = [];
  for (let idx = 0; idx < copy.length; idx += safeBatch) {
    const slice = copy.slice(idx, idx + safeBatch);
    batches.push({
      batchIndex: batches.length,
      inputs: slice.map((s) => s.inputs),
      targets: slice.map((s) => s.targets),
    });
  }
  return batches;
}

export function runSimulationTraining(params: {
  networkConfig: NetworkGraphConfig;
  initialParameters: ParameterManagerState;
  trainingConfig: TrainingLoopConfig;
  limits?: SimulationResourceLimits;
  signal?: AbortSignal;
}): TrainingRunResult {
  const limits = params.limits ?? DEFAULT_SIMULATION_LIMITS;
  const cfg = params.trainingConfig;
  const tStart = nowMs();

  if (cfg.epochs < 1 || cfg.epochs > limits.maxEpochs) {
    throw new SimulationEngineError(
      'RESOURCE_LIMIT',
      `Epoch count (${cfg.epochs}) must be between 1 and ${limits.maxEpochs}.`
    );
  }

  const samples = generateSimulationDataset(
    cfg.datasetId,
    cfg.sampleCount,
    cfg.noise,
    cfg.seed,
    cfg.valSplitRatio
  );
  const trainSamples = samples.filter((s) => s.split === 'train');
  const valSamples = samples.filter((s) => s.split === 'val');
  const evalValSet = valSamples.length > 0 ? valSamples : trainSamples;

  let currentParams = cloneParameterState(params.initialParameters);
  let optState = createSimOptimizerState(currentParams, {
    optimizer: cfg.optimizer,
    learningRate: cfg.learningRate,
    momentumBeta: cfg.momentumBeta,
    weightDecay: cfg.weightDecay,
  });

  const isClassification = cfg.datasetId !== 'linear_regression';
  const epochHistory: TrainingEpochMetrics[] = [];

  try {
    for (let ep = 1; ep <= cfg.epochs; ep++) {
      checkCancelled(params.signal, `train_epoch_${ep}`);
      const epStart = nowMs();
      const effectiveBatchSize =
        cfg.optimizer === 'gd'
          ? trainSamples.length
          : cfg.optimizer === 'sgd'
            ? 1
            : cfg.batchSize;

      const batches = batchSimulationDataset(
        trainSamples,
        effectiveBatchSize,
        cfg.shuffle,
        cfg.seed + ep * 31
      );

      let lastGradNorm = 0;
      let updateNormSum = 0;

      for (const batch of batches) {
        checkCancelled(params.signal, `train_epoch_${ep}_batch_${batch.batchIndex}`);
        const bp = executeBackwardPass({
          config: params.networkConfig,
          parameters: currentParams,
          inputs: batch.inputs,
          targets: batch.targets,
          lossType: cfg.lossType,
          limits,
          signal: params.signal,
        });
        lastGradNorm = bp.totalGradNorm;
        const stepOut = stepSimOptimizer({
          parameters: currentParams,
          layerGradients: bp.layerGradients,
          optimizerState: optState,
        });
        currentParams = stepOut.updatedParams;
        optState = stepOut.optimizerStateAfter;
        updateNormSum += stepOut.totalUpdateNorm;
      }

      const evalSplit = (split: SimDatasetSample[]) => {
        const fwd = executeForwardPass({
          config: params.networkConfig,
          parameters: currentParams,
          inputs: split.map((s) => s.inputs),
          limits,
          signal: params.signal,
        });
        const lossRes = computeLossWithGradients(
          cfg.lossType,
          fwd.outputs,
          split.map((s) => s.targets)
        );
        let acc: number | null = null;
        if (isClassification) {
          let hits = 0;
          for (let i = 0; i < split.length; i++) {
            const pred = fwd.outputs[i][0] >= 0.5 ? 1 : 0;
            if (pred === split[i].targets[0]) hits += 1;
          }
          acc = hits / Math.max(1, split.length);
        }
        return { loss: lossRes.loss, acc };
      };

      const trEval = evalSplit(trainSamples);
      const vaEval = evalSplit(evalValSet);

      epochHistory.push({
        epoch: ep,
        trainLoss: trEval.loss,
        valLoss: vaEval.loss,
        trainAccuracy: trEval.acc,
        valAccuracy: vaEval.acc,
        gradNorm: lastGradNorm,
        paramUpdateNorm: updateNormSum,
        durationMs: Math.max(0.01, nowMs() - epStart),
      });
    }

    return {
      status: 'completed',
      config: cfg,
      initialParams: cloneParameterState(params.initialParameters),
      finalParams: currentParams,
      optimizerState: optState,
      epochHistory,
      totalDurationMs: Math.max(0.01, nowMs() - tStart),
    };
  } catch (err) {
    if (err instanceof SimulationEngineError && err.code === 'EXECUTION_CANCELLED') {
      return {
        status: 'cancelled',
        config: cfg,
        initialParams: cloneParameterState(params.initialParameters),
        finalParams: currentParams,
        optimizerState: optState,
        epochHistory,
        totalDurationMs: Math.max(0.01, nowMs() - tStart),
        error: { code: err.code, message: err.message },
      };
    }
    if (err instanceof SimulationEngineError) {
      return {
        status: 'failed',
        config: cfg,
        initialParams: cloneParameterState(params.initialParameters),
        finalParams: currentParams,
        optimizerState: optState,
        epochHistory,
        totalDurationMs: Math.max(0.01, nowMs() - tStart),
        error: { code: err.code, message: err.message },
      };
    }
    throw err;
  }
}

export function createExperimentSnapshot(params: {
  snapshotType: ExperimentSnapshotRecord['snapshotType'];
  simulationId: string;
  executionMode: SimulationExecutionMode;
  networkConfig: NetworkGraphConfig;
  parameters: ParameterManagerState;
  inputs: number[][];
  targets?: number[][];
  lossType?: SimLossType;
  optimizerConfig?: ExperimentSnapshotRecord['optimizerConfig'];
  datasetRef?: ExperimentSnapshotRecord['datasetRef'];
  results?: ExperimentSnapshotRecord['results'];
  traceRefId?: string;
  conclusionNotes?: string;
}): ExperimentSnapshotRecord {
  return {
    snapshotType: params.snapshotType,
    simulationId: params.simulationId,
    engineVersion: SIMULATION_ENGINE_VERSION,
    configSchemaVersion: SIMULATION_CONFIG_SCHEMA_VERSION,
    traceSchemaVersion: EXECUTION_TRACE_SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    executionMode: params.executionMode,
    networkConfig: params.networkConfig,
    parameters: cloneParameterState(params.parameters),
    inputs: params.inputs.map((r) => [...r]),
    targets: params.targets?.map((r) => [...r]),
    lossType: params.lossType,
    optimizerConfig: params.optimizerConfig,
    datasetRef: params.datasetRef,
    results: params.results,
    traceRefId: params.traceRefId,
    conclusionNotes: params.conclusionNotes,
  };
}

export function reproduceExperimentFromSnapshot(
  rawOrRecord: string | ExperimentSnapshotRecord
): {
  snapshot: ExperimentSnapshotRecord;
  reproducedForward: SimulationResult;
  exactOutputMatch: boolean;
  maxReproductionDiff: number;
} {
  let snapshot: ExperimentSnapshotRecord;
  if (typeof rawOrRecord === 'string') {
    if (rawOrRecord.length > 500_000) {
      throw new SimulationEngineError('RESOURCE_LIMIT', 'Snapshot payload exceeds 500 KB limit.');
    }
    try {
      snapshot = JSON.parse(rawOrRecord) as ExperimentSnapshotRecord;
    } catch {
      throw new SimulationEngineError('INVALID_NETWORK', 'Snapshot payload is not valid JSON.');
    }
  } else {
    snapshot = rawOrRecord;
  }

  validateParametersMatchGraph(snapshot.networkConfig, snapshot.parameters);
  const reproducedForward = executeForwardPass({
    config: snapshot.networkConfig,
    parameters: snapshot.parameters,
    inputs: snapshot.inputs,
    executionMode: snapshot.executionMode,
  });

  let maxDiff = 0;
  let exactMatch = true;
  if (snapshot.results?.outputs) {
    for (let b = 0; b < reproducedForward.outputs.length; b++) {
      for (let i = 0; i < reproducedForward.outputs[b].length; i++) {
        const expected = snapshot.results.outputs[b]?.[i] ?? 0;
        const diff = Math.abs(reproducedForward.outputs[b][i] - expected);
        if (diff > maxDiff) maxDiff = diff;
        if (diff > 1e-12) exactMatch = false;
      }
    }
  }

  return {
    snapshot,
    reproducedForward,
    exactOutputMatch: exactMatch,
    maxReproductionDiff: maxDiff,
  };
}

export function buildVisualizationModel(params: {
  config: NetworkGraphConfig;
  parameters: ParameterManagerState;
  status: SimulationComponentStatus;
  forwardResult?: SimulationResult | null;
  backwardResult?: BackwardPassResult | null;
  lastError?: string;
}): SimulationVisualizationModel {
  const topo = validateNetworkGraph(params.config);
  if (!topo.valid) {
    return {
      status: 'invalid_configuration',
      layers: [],
      edges: [],
      lastError: topo.errors[0]?.message ?? 'Invalid network configuration.',
    };
  }

  const layers: SimulationVisualizationModel['layers'] = [];
  const edges: SimulationVisualizationModel['edges'] = [];
  const inputSample = params.forwardResult?.layerRecords[0]?.inputA[0] ?? null;

  // Input layer
  const inputCfg = params.config.layers[0];
  layers.push({
    layerId: inputCfg.id,
    layerIndex: 0,
    type: 'input',
    neurons: Array.from({ length: inputCfg.neurons }, (_, idx) => ({
      neuronIndex: idx,
      preActivationZ: null,
      activationA: inputSample?.[idx] ?? null,
      bias: null,
      deltaGrad: null,
    })),
  });

  // Hidden & Output layers
  for (let b = 0; b < params.parameters.layers.length; b++) {
    const block = params.parameters.layers[b];
    const cfgLayer = params.config.layers[b + 1];
    const fwdRec = params.forwardResult?.layerRecords[b];
    const gradRec = params.backwardResult?.layerGradients[b];

    layers.push({
      layerId: block.layerId,
      layerIndex: b + 1,
      type: cfgLayer.type,
      activation: block.activation,
      neurons: Array.from({ length: block.outNeurons }, (_, i) => ({
        neuronIndex: i,
        preActivationZ: fwdRec?.preActivationZ[0]?.[i] ?? null,
        activationA: fwdRec?.outputA[0]?.[i] ?? null,
        bias: block.biases[i],
        deltaGrad: gradRec?.dL_dZ[0]?.[i] ?? null,
      })),
    });

    for (let i = 0; i < block.outNeurons; i++) {
      for (let j = 0; j < block.inNeurons; j++) {
        edges.push({
          id: `e_${b}_${j}_${i}`,
          fromLayerIndex: b,
          fromNeuronIndex: j,
          toLayerIndex: b + 1,
          toNeuronIndex: i,
          weight: block.weights[i][j],
          weightGrad: gradRec?.dL_dW[i]?.[j] ?? null,
        });
      }
    }
  }

  return {
    status: params.status,
    layers,
    edges,
    lastError: params.lastError,
  };
}

function mapTorchAct(act: SimActivationType): string {
  switch (act) {
    case 'relu':
      return 'nn.ReLU()';
    case 'leaky_relu':
      return 'nn.LeakyReLU(0.1)';
    case 'sigmoid':
      return 'nn.Sigmoid()';
    case 'tanh':
      return 'nn.Tanh()';
    case 'elu':
      return 'nn.ELU()';
    case 'gelu':
      return 'nn.GELU()';
    case 'silu':
      return 'nn.SiLU()';
    case 'softmax':
      return 'nn.Softmax(dim=-1)';
    default:
      return 'nn.Identity()';
  }
}

export function exportSimulationToPyTorch(params: {
  config: NetworkGraphConfig;
  parameters: ParameterManagerState;
  optimizer?: SimOptimizerType;
  learningRate?: number;
  lossType?: SimLossType;
}): string {
  const { parameters } = params;
  const optName = params.optimizer ?? 'adam';
  const lr = params.learningRate ?? 0.05;
  const initLines: string[] = [];
  const fwdLines: string[] = [];

  parameters.layers.forEach((b, idx) => {
    initLines.push(`        self.fc${idx + 1} = nn.Linear(${b.inNeurons}, ${b.outNeurons})`);
    initLines.push(`        self.act${idx + 1} = ${mapTorchAct(b.activation)}`);
    fwdLines.push(`        x = self.act${idx + 1}(self.fc${idx + 1}(x))`);
  });

  const weightLoadLines: string[] = [];
  parameters.layers.forEach((b, idx) => {
    weightLoadLines.push(
      `    model.fc${idx + 1}.weight.copy_(torch.tensor(${JSON.stringify(b.weights)}, dtype=torch.float32))`
    );
    weightLoadLines.push(
      `    model.fc${idx + 1}.bias.copy_(torch.tensor(${JSON.stringify(b.biases)}, dtype=torch.float32))`
    );
  });

  const optExpr =
    optName === 'adamw'
      ? `torch.optim.AdamW(model.parameters(), lr=${lr})`
      : optName === 'adam'
        ? `torch.optim.Adam(model.parameters(), lr=${lr})`
        : optName === 'rmsprop'
          ? `torch.optim.RMSprop(model.parameters(), lr=${lr})`
          : optName === 'momentum'
            ? `torch.optim.SGD(model.parameters(), lr=${lr}, momentum=0.9)`
            : `torch.optim.SGD(model.parameters(), lr=${lr})`;

  const lossExpr =
    params.lossType === 'bce'
      ? 'nn.BCELoss()'
      : params.lossType === 'bce_logits'
        ? 'nn.BCEWithLogitsLoss()'
        : params.lossType === 'softmax_cross_entropy' || params.lossType === 'categorical_cross_entropy'
          ? 'nn.CrossEntropyLoss()'
          : params.lossType === 'mae'
            ? 'nn.L1Loss()'
            : 'nn.MSELoss()';

  return [
    'import torch',
    'import torch.nn as nn',
    '',
    'class AcademySimulationNet(nn.Module):',
    '    def __init__(self):',
    '        super().__init__()',
    ...initLines,
    '',
    '    def forward(self, x: torch.Tensor) -> torch.Tensor:',
    ...fwdLines,
    '        return x',
    '',
    'model = AcademySimulationNet()',
    'with torch.no_grad():',
    ...weightLoadLines,
    '',
    `criterion = ${lossExpr}`,
    `optimizer = ${optExpr}`,
  ].join('\n');
}

export function compareOutputsWithinTolerance(params: {
  browserEnvironment?: string;
  pythonEnvironment: string;
  browserOutputs: number[][];
  pythonOutputs: number[][];
  atol?: number;
  rtol?: number;
}): BrowserVsPythonComparisonReport {
  const atol = params.atol ?? 1e-5;
  const rtol = params.rtol ?? 1e-4;
  let maxAbsDiff = 0;
  let maxRelDiff = 0;
  let withinTolerance = true;

  for (let b = 0; b < params.browserOutputs.length; b++) {
    for (let i = 0; i < params.browserOutputs[b].length; i++) {
      const a = params.browserOutputs[b][i];
      const p = params.pythonOutputs[b]?.[i] ?? 0;
      const absDiff = Math.abs(a - p);
      const relDiff = absDiff / Math.max(1e-12, Math.abs(p));
      if (absDiff > maxAbsDiff) maxAbsDiff = absDiff;
      if (relDiff > maxRelDiff) maxRelDiff = relDiff;
      if (absDiff > atol + rtol * Math.abs(p)) {
        withinTolerance = false;
      }
    }
  }

  return {
    browserEnvironment: params.browserEnvironment ?? 'BROWSER TYPE-SCRIPT SIMULATION (IEEE-754 FLOAT64)',
    pythonEnvironment: params.pythonEnvironment,
    tolerance: { atol, rtol },
    browserOutputs: params.browserOutputs,
    pythonOutputs: params.pythonOutputs,
    maxAbsDiff,
    maxRelDiff,
    withinTolerance,
    precisionNotes: [
      'Browser simulation uses IEEE 754 float64 arithmetic; PyTorch tensors typically default to float32.',
      'Weight layout follows [output_neurons, input_neurons], matching PyTorch nn.Linear.weight.',
      `Outputs are evaluated under mixed tolerance: |browser - python| <= atol (${atol}) + rtol (${rtol}) * |python|.`,
    ],
  };
}

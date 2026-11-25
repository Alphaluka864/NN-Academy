import { ACTIVATIONS } from './activations';
import { LOSSES } from './losses';
import {
  DatasetId,
  MLPLayer,
  OptimizerMemory,
  applyBatchTrainingStep,
  cloneMLP,
  countParameters,
  createOptimizerMemory,
  createSeededRng,
  evaluateDataset,
  generateDataset,
  numericalGradientCheck,
} from './mlp';
import { ActivationType, LossType } from '../types/academy';

export interface ArchitectureLayerSpec {
  id: string;
  type: 'linear';
  inFeatures: number;
  outFeatures: number;
  activation: ActivationType;
  dropoutRate?: number;
  residual?: boolean;
}

export interface ArchitectureValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  totalParams: number;
  totalMacs: number;
  layerShapes: string[];
  estimatedActivationBytesFp32: number;
}

export function validateArchitectureConfig(
  specs: ArchitectureLayerSpec[],
  inputDim: number,
  batchSize = 16
): ArchitectureValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const layerShapes: string[] = [`Input: [${batchSize}, ${inputDim}]`];

  if (specs.length === 0) {
    errors.push('Architecture must contain at least 1 layer.');
    return {
      valid: false,
      errors,
      warnings,
      totalParams: 0,
      totalMacs: 0,
      layerShapes,
      estimatedActivationBytesFp32: 0,
    };
  }

  let expectedIn = inputDim;
  let totalParams = 0;
  let totalMacs = 0;
  let actElements = batchSize * inputDim;

  specs.forEach((layer, idx) => {
    const label = `Layer ${idx + 1}`;
    if (!Number.isInteger(layer.inFeatures) || layer.inFeatures < 1) {
      errors.push(`${label}: inFeatures must be >= 1 (got ${layer.inFeatures}).`);
    }
    if (!Number.isInteger(layer.outFeatures) || layer.outFeatures < 1) {
      errors.push(`${label}: outFeatures must be >= 1 (got ${layer.outFeatures}).`);
    }
    if (layer.inFeatures !== expectedIn) {
      errors.push(
        `${label} shape mismatch: expects inFeatures=${expectedIn} to match previous layer outFeatures, got ${layer.inFeatures}.`
      );
    }
    if (layer.residual && layer.inFeatures !== layer.outFeatures) {
      errors.push(
        `${label} residual skip connection requires inFeatures (${layer.inFeatures}) == outFeatures (${layer.outFeatures}).`
      );
    }
    if ((layer.dropoutRate ?? 0) < 0 || (layer.dropoutRate ?? 0) >= 1) {
      errors.push(`${label}: dropoutRate must be in [0, 1).`);
    }

    if (idx < specs.length - 1 && layer.activation === 'linear') {
      warnings.push(
        `${label} uses linear activation—consecutive linear layers collapse mathematically into one matrix multiply.`
      );
    }

    const params = layer.inFeatures * layer.outFeatures + layer.outFeatures;
    totalParams += params;
    totalMacs += layer.inFeatures * layer.outFeatures;
    actElements += batchSize * layer.outFeatures * 2; // z and a tensors
    layerShapes.push(
      `L${idx + 1} (${layer.activation}${layer.residual ? '+res' : ''}): [${batchSize}, ${layer.inFeatures}] → [${batchSize}, ${layer.outFeatures}]`
    );
    expectedIn = layer.outFeatures;
  });

  if (specs[specs.length - 1].outFeatures !== 1) {
    warnings.push(
      `Output layer has ${specs[specs.length - 1].outFeatures} units; binary classification expects 1 output unit.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    totalParams,
    totalMacs,
    layerShapes,
    estimatedActivationBytesFp32: actElements * 4,
  };
}

function toTorchActivation(act: ActivationType): string {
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
    default:
      return 'nn.Identity()';
  }
}

export function exportArchitectureToPyTorch(
  specs: ArchitectureLayerSpec[],
  optimizer: 'sgd' | 'adam',
  learningRate: number
): string {
  const layerLines: string[] = [];
  const forwardLines: string[] = ['        h = x'];

  specs.forEach((l, idx) => {
    layerLines.push(`        self.fc${idx + 1} = nn.Linear(${l.inFeatures}, ${l.outFeatures})`);
    layerLines.push(`        self.act${idx + 1} = ${toTorchActivation(l.activation)}`);
    if ((l.dropoutRate ?? 0) > 0) {
      layerLines.push(`        self.drop${idx + 1} = nn.Dropout(p=${(l.dropoutRate ?? 0).toFixed(2)})`);
    }

    if (l.residual) {
      forwardLines.push(`        h_in_${idx + 1} = h`);
    }
    forwardLines.push(`        h = self.act${idx + 1}(self.fc${idx + 1}(h))`);
    if ((l.dropoutRate ?? 0) > 0) {
      forwardLines.push(`        h = self.drop${idx + 1}(h)`);
    }
    if (l.residual) {
      forwardLines.push(`        h = h + h_in_${idx + 1}  # Residual skip connection`);
    }
  });

  forwardLines.push('        return h');

  const optLine =
    optimizer === 'adam'
      ? `optimizer = torch.optim.Adam(model.parameters(), lr=${learningRate})`
      : `optimizer = torch.optim.SGD(model.parameters(), lr=${learningRate})`;

  return [
    'import torch',
    'import torch.nn as nn',
    '',
    'class CustomArchitectureNet(nn.Module):',
    '    def __init__(self):',
    '        super().__init__()',
    ...layerLines,
    '',
    '    def forward(self, x: torch.Tensor) -> torch.Tensor:',
    ...forwardLines,
    '',
    'model = CustomArchitectureNet()',
    'criterion = nn.BCELoss()',
    optLine,
  ].join('\n');
}

export type DebuggerOpType =
  | 'forward_matmul'
  | 'forward_bias_add'
  | 'forward_activation'
  | 'loss_compute'
  | 'backward_loss'
  | 'backward_activation'
  | 'backward_linear'
  | 'optimizer_update';

export interface ExecutionOpStep {
  opIndex: number;
  layerIndex: number; // -1 for loss
  opType: DebuggerOpType;
  label: string;
  formula: string;
  inputShape: string;
  outputShape: string;
  inputPreview: number[];
  weightPreview?: number[][];
  outputPreview: number[];
  gradPreview?: number[];
  paramDeltaPreview?: number[][];
  maxAbsValue: number;
  maxAbsGrad: number;
  memoryBytes: number;
  flags: ('nan-inf' | 'vanishing-grad' | 'exploding-grad' | 'saturated-activation')[];
  note: string;
}

export interface ExecutionBreakpointConfig {
  breakOnLayer: number | null; // null = any
  breakOnOpType: DebuggerOpType | 'all' | null;
  breakOnNanInf: boolean;
  breakOnVanishingGrad: boolean; // |grad| < 1e-4
  breakOnExplodingGrad: boolean; // |grad| > 10
}

export interface ExecutionTraceReport {
  steps: ExecutionOpStep[];
  loss: number;
  prediction: number;
  target: number;
  totalTraceMemoryBytes: number;
  gradCheckMaxError: number;
  gradCheckPassed: boolean;
  triggeredBreakpointIndex: number | null;
  triggeredBreakpointReason: string | null;
  updatedLayers: MLPLayer[];
}

export function buildExecutionTrace(params: {
  layers: MLPLayer[];
  input: number[];
  target: number;
  lossType: LossType;
  learningRate: number;
  optimizer: 'sgd' | 'adam';
  memory?: OptimizerMemory;
  breakpoints?: ExecutionBreakpointConfig;
}): ExecutionTraceReport {
  const { layers, input, target, lossType, learningRate, optimizer } = params;
  const workingLayers = cloneMLP(layers);
  const mem = params.memory
    ? {
        vW: params.memory.vW.map((l) => l.map((r) => [...r])),
        vb: params.memory.vb.map((l) => [...l]),
        mW: params.memory.mW.map((l) => l.map((r) => [...r])),
        mb: params.memory.mb.map((l) => [...l]),
        step: params.memory.step + 1,
      }
    : createOptimizerMemory(workingLayers);

  const steps: ExecutionOpStep[] = [];
  let opIndex = 0;

  // Forward trace
  const caches: { inputA: number[]; matmul: number[]; z: number[]; a: number[] }[] = [];
  let currentA = [...input];

  for (let l = 0; l < workingLayers.length; l++) {
    const layer = workingLayers[l];
    const act = ACTIVATIONS[layer.activation];
    const matmul: number[] = [];
    const z: number[] = [];
    const a: number[] = [];

    for (let i = 0; i < layer.outSize; i++) {
      let dot = 0;
      for (let j = 0; j < layer.inSize; j++) {
        dot += layer.weights[i][j] * currentA[j];
      }
      matmul.push(dot);
      const zi = dot + layer.biases[i];
      z.push(zi);
      a.push(act.fn(zi));
    }

    const maxMat = Math.max(0, ...matmul.map((v) => Math.abs(v)));
    steps.push({
      opIndex: opIndex++,
      layerIndex: l,
      opType: 'forward_matmul',
      label: `L${l + 1} Linear MatMul`,
      formula: `M[${l + 1}] = W[${l + 1}] · a[${l}]`,
      inputShape: `[1, ${layer.inSize}] × [${layer.inSize}, ${layer.outSize}]`,
      outputShape: `[1, ${layer.outSize}]`,
      inputPreview: [...currentA],
      weightPreview: layer.weights.map((r) => [...r]),
      outputPreview: [...matmul],
      maxAbsValue: maxMat,
      maxAbsGrad: 0,
      memoryBytes: (layer.inSize + layer.inSize * layer.outSize + layer.outSize) * 4,
      flags: matmul.some((v) => !Number.isFinite(v)) ? ['nan-inf'] : [],
      note: `Projects ${layer.inSize}D input into ${layer.outSize} pre-bias features.`,
    });

    const maxZ = Math.max(0, ...z.map((v) => Math.abs(v)));
    steps.push({
      opIndex: opIndex++,
      layerIndex: l,
      opType: 'forward_bias_add',
      label: `L${l + 1} Bias Add`,
      formula: `z[${l + 1}] = M[${l + 1}] + b[${l + 1}]`,
      inputShape: `[1, ${layer.outSize}]`,
      outputShape: `[1, ${layer.outSize}]`,
      inputPreview: [...matmul],
      outputPreview: [...z],
      maxAbsValue: maxZ,
      maxAbsGrad: 0,
      memoryBytes: layer.outSize * 3 * 4,
      flags: z.some((v) => !Number.isFinite(v)) ? ['nan-inf'] : [],
      note: `Shifts decision hyperplanes by bias vector b[${l + 1}].`,
    });

    const saturated =
      (layer.activation === 'sigmoid' || layer.activation === 'tanh') &&
      z.some((zi) => Math.abs(act.derivative(zi)) < 0.02);
    const maxA = Math.max(0, ...a.map((v) => Math.abs(v)));

    steps.push({
      opIndex: opIndex++,
      layerIndex: l,
      opType: 'forward_activation',
      label: `L${l + 1} ${act.name}`,
      formula: `a[${l + 1}] = ${layer.activation}(z[${l + 1}])`,
      inputShape: `[1, ${layer.outSize}]`,
      outputShape: `[1, ${layer.outSize}]`,
      inputPreview: [...z],
      outputPreview: [...a],
      maxAbsValue: maxA,
      maxAbsGrad: 0,
      memoryBytes: layer.outSize * 2 * 4,
      flags: [
        ...(a.some((v) => !Number.isFinite(v)) ? (['nan-inf'] as const) : []),
        ...(saturated ? (['saturated-activation'] as const) : []),
      ],
      note: saturated
        ? `Warning: derivative f'(z) < 0.02 detected—activation is operating in a flat saturation zone.`
        : `Applies non-linear activation ${act.name}.`,
    });

    caches.push({ inputA: [...currentA], matmul, z, a });
    currentA = a;
  }

  // Loss step
  const prediction = currentA[0] ?? 0;
  const lossSpec = LOSSES[lossType];
  const loss = lossSpec.compute(prediction, target);
  const dL_da_out = lossSpec.gradient(prediction, target);

  steps.push({
    opIndex: opIndex++,
    layerIndex: -1,
    opType: 'loss_compute',
    label: `Objective Loss (${lossType.toUpperCase()})`,
    formula: lossSpec.formula,
    inputShape: `[1, ${currentA.length}]`,
    outputShape: `scalar`,
    inputPreview: [...currentA],
    outputPreview: [loss],
    maxAbsValue: Math.abs(loss),
    maxAbsGrad: 0,
    memoryBytes: (currentA.length + 2) * 4,
    flags: !Number.isFinite(loss) ? ['nan-inf'] : [],
    note: `Compares prediction ŷ=${prediction.toFixed(4)} against target y=${target}.`,
  });

  steps.push({
    opIndex: opIndex++,
    layerIndex: -1,
    opType: 'backward_loss',
    label: `Loss Gradient ∂L/∂ŷ`,
    formula: lossSpec.derivativeFormula,
    inputShape: `scalar`,
    outputShape: `[1, 1]`,
    inputPreview: [loss],
    outputPreview: [dL_da_out],
    gradPreview: [dL_da_out],
    maxAbsValue: Math.abs(loss),
    maxAbsGrad: Math.abs(dL_da_out),
    memoryBytes: 12,
    flags: [
      ...(!Number.isFinite(dL_da_out) ? (['nan-inf'] as const) : []),
      ...(Math.abs(dL_da_out) > 10 ? (['exploding-grad'] as const) : []),
    ],
    note: `Initializes reverse-mode automatic differentiation error signal.`,
  });

  // Backward trace
  let dL_da = [dL_da_out];
  const layerGrads: { dL_dW: number[][]; dL_db: number[] }[] = new Array(workingLayers.length);

  for (let l = workingLayers.length - 1; l >= 0; l--) {
    const layer = workingLayers[l];
    const cache = caches[l];
    const act = ACTIVATIONS[layer.activation];

    const dL_dz: number[] = [];
    const dL_dW: number[][] = [];
    const dL_db: number[] = [];

    for (let i = 0; i < layer.outSize; i++) {
      const deriv = act.derivative(cache.z[i]);
      const dz = dL_da[i] * deriv;
      dL_dz.push(dz);
      dL_db.push(dz);
      const rowG: number[] = [];
      for (let j = 0; j < layer.inSize; j++) {
        rowG.push(dz * cache.inputA[j]);
      }
      dL_dW.push(rowG);
    }

    const maxDz = Math.max(0, ...dL_dz.map((v) => Math.abs(v)));
    const actFlags: ExecutionOpStep['flags'] = [];
    if (dL_dz.some((v) => !Number.isFinite(v))) actFlags.push('nan-inf');
    if (maxDz > 0 && maxDz < 1e-4) actFlags.push('vanishing-grad');
    if (maxDz > 10) actFlags.push('exploding-grad');

    steps.push({
      opIndex: opIndex++,
      layerIndex: l,
      opType: 'backward_activation',
      label: `L${l + 1} Backward ∂L/∂z`,
      formula: `δ[${l + 1}] = (∂L/∂a[${l + 1}]) ⊙ ${layer.activation}'(z[${l + 1}])`,
      inputShape: `[1, ${layer.outSize}]`,
      outputShape: `[1, ${layer.outSize}]`,
      inputPreview: [...dL_da],
      outputPreview: [...dL_dz],
      gradPreview: [...dL_dz],
      maxAbsValue: Math.max(0, ...cache.z.map((v) => Math.abs(v))),
      maxAbsGrad: maxDz,
      memoryBytes: layer.outSize * 3 * 4,
      flags: actFlags,
      note:
        actFlags.includes('vanishing-grad')
          ? `Vanishing gradient alert: max |δ[${l + 1}]| = ${maxDz.toExponential(2)} < 1e-4.`
          : actFlags.includes('exploding-grad')
            ? `Exploding gradient alert: max |δ[${l + 1}]| = ${maxDz.toFixed(2)} > 10.`
            : `Local activation Jacobian propagates upstream error to pre-activation z.`,
    });

    const flatWg = dL_dW.flat();
    const maxWg = Math.max(0, ...flatWg.map((v) => Math.abs(v)));
    const wFlags: ExecutionOpStep['flags'] = [];
    if (flatWg.some((v) => !Number.isFinite(v))) wFlags.push('nan-inf');
    if (maxWg > 0 && maxWg < 1e-4) wFlags.push('vanishing-grad');
    if (maxWg > 10) wFlags.push('exploding-grad');

    steps.push({
      opIndex: opIndex++,
      layerIndex: l,
      opType: 'backward_linear',
      label: `L${l + 1} Weight & Bias Gradients`,
      formula: `∂L/∂W[${l + 1}] = δ[${l + 1}] · a[${l}]ᵀ, ∂L/∂b = δ`,
      inputShape: `[1, ${layer.outSize}]`,
      outputShape: `[${layer.outSize}, ${layer.inSize}]`,
      inputPreview: [...dL_dz],
      weightPreview: dL_dW.map((r) => [...r]),
      outputPreview: flatWg.slice(0, 6),
      gradPreview: [...dL_db],
      maxAbsValue: Math.max(0, ...layer.weights.flat().map((v) => Math.abs(v))),
      maxAbsGrad: maxWg,
      memoryBytes: (layer.outSize * layer.inSize + layer.outSize * 2) * 4,
      flags: wFlags,
      note: `Accumulates parameter sensitivities for ${layer.outSize * layer.inSize} weights and ${layer.outSize} biases.`,
    });

    layerGrads[l] = { dL_dW, dL_db };

    if (l > 0) {
      const prevGrad = new Array(layer.inSize).fill(0);
      for (let j = 0; j < layer.inSize; j++) {
        let s = 0;
        for (let i = 0; i < layer.outSize; i++) {
          s += layer.weights[i][j] * dL_dz[i];
        }
        prevGrad[j] = s;
      }
      dL_da = prevGrad;
    }
  }

  // Optimizer parameter update steps (in layer order)
  for (let l = 0; l < workingLayers.length; l++) {
    const layer = workingLayers[l];
    const grads = layerGrads[l];
    const deltas: number[][] = [];

    for (let i = 0; i < layer.outSize; i++) {
      const rowDelta: number[] = [];
      for (let j = 0; j < layer.inSize; j++) {
        const g = grads.dL_dW[i][j];
        let stepVal = learningRate * g;
        if (optimizer === 'adam') {
          mem.mW[l][i][j] = 0.9 * mem.mW[l][i][j] + 0.1 * g;
          mem.vW[l][i][j] = 0.999 * mem.vW[l][i][j] + 0.001 * g * g;
          const mHat = mem.mW[l][i][j] / (1 - Math.pow(0.9, mem.step));
          const vHat = mem.vW[l][i][j] / (1 - Math.pow(0.999, mem.step));
          stepVal = (learningRate * mHat) / (Math.sqrt(vHat) + 1e-8);
        }
        rowDelta.push(-stepVal);
        layer.weights[i][j] -= stepVal;
      }
      deltas.push(rowDelta);

      const gb = grads.dL_db[i];
      let bStep = learningRate * gb;
      if (optimizer === 'adam') {
        mem.mb[l][i] = 0.9 * mem.mb[l][i] + 0.1 * gb;
        mem.vb[l][i] = 0.999 * mem.vb[l][i] + 0.001 * gb * gb;
        const mHat = mem.mb[l][i] / (1 - Math.pow(0.9, mem.step));
        const vHat = mem.vb[l][i] / (1 - Math.pow(0.999, mem.step));
        bStep = (learningRate * mHat) / (Math.sqrt(vHat) + 1e-8);
      }
      layer.biases[i] -= bStep;
    }

    const maxDelta = Math.max(0, ...deltas.flat().map((v) => Math.abs(v)));
    steps.push({
      opIndex: opIndex++,
      layerIndex: l,
      opType: 'optimizer_update',
      label: `L${l + 1} ${optimizer.toUpperCase()} Parameter Update`,
      formula: `W[${l + 1}] ← W[${l + 1}] + ΔW (${optimizer.toUpperCase()}, η=${learningRate})`,
      inputShape: `[${layer.outSize}, ${layer.inSize}]`,
      outputShape: `[${layer.outSize}, ${layer.inSize}]`,
      inputPreview: grads.dL_dW.flat().slice(0, 6),
      weightPreview: layer.weights.map((r) => [...r]),
      outputPreview: layer.weights.flat().slice(0, 6),
      paramDeltaPreview: deltas,
      maxAbsValue: Math.max(0, ...layer.weights.flat().map((v) => Math.abs(v))),
      maxAbsGrad: maxDelta,
      memoryBytes:
        (layer.outSize * layer.inSize + layer.outSize) * (optimizer === 'adam' ? 12 : 8),
      flags: layer.weights.flat().some((v) => !Number.isFinite(v)) ? ['nan-inf'] : [],
      note: `Max weight step |ΔW| = ${maxDelta.toExponential(2)}.`,
    });
  }

  // Numerical gradient check on first weight of layer 0 for verification
  const gradCheck = numericalGradientCheck(layers, input, target, lossType, 0, 0, 0, 1e-4);

  // Evaluate Breakpoints
  let triggeredBreakpointIndex: number | null = null;
  let triggeredBreakpointReason: string | null = null;
  const bp = params.breakpoints;
  if (bp) {
    for (const s of steps) {
      const layerMatches = bp.breakOnLayer === null || s.layerIndex === bp.breakOnLayer;
      const opMatches = bp.breakOnOpType === 'all' || s.opType === bp.breakOnOpType;
      if (bp.breakOnOpType !== null && layerMatches && opMatches) {
        triggeredBreakpointIndex = s.opIndex;
        triggeredBreakpointReason = `Matched op breakpoint: ${s.label}`;
        break;
      }
      if (bp.breakOnNanInf && s.flags.includes('nan-inf')) {
        triggeredBreakpointIndex = s.opIndex;
        triggeredBreakpointReason = `NaN/Inf numerical error detected at ${s.label}`;
        break;
      }
      if (bp.breakOnVanishingGrad && s.flags.includes('vanishing-grad')) {
        triggeredBreakpointIndex = s.opIndex;
        triggeredBreakpointReason = `Vanishing gradient (< 1e-4) detected at ${s.label}`;
        break;
      }
      if (bp.breakOnExplodingGrad && s.flags.includes('exploding-grad')) {
        triggeredBreakpointIndex = s.opIndex;
        triggeredBreakpointReason = `Exploding gradient (> 10) detected at ${s.label}`;
        break;
      }
    }
  }

  const totalTraceMemoryBytes = steps.reduce((acc, s) => acc + s.memoryBytes, 0);

  return {
    steps,
    loss,
    prediction,
    target,
    totalTraceMemoryBytes,
    gradCheckMaxError: gradCheck.absDiff,
    gradCheckPassed: gradCheck.absDiff < 1e-4,
    triggeredBreakpointIndex,
    triggeredBreakpointReason,
    updatedLayers: workingLayers,
  };
}

// Execute & Compare Custom Visual Architectures Directly
export interface ArchitectureRunSummary {
  label: string;
  topology: string;
  params: number;
  macs: number;
  activationMemoryKB: number;
  finalTrainAcc: number;
  finalValAcc: number;
  finalValLoss: number;
  curve: { epoch: number; valLoss: number; valAcc: number }[];
}

function buildCustomMlpFromSpecs(specs: ArchitectureLayerSpec[], seed: number): MLPLayer[] {
  const rng = createSeededRng(seed);
  return specs.map((spec) => {
    const scale =
      spec.activation === 'relu' || spec.activation === 'leaky_relu'
        ? Math.sqrt(2 / spec.inFeatures)
        : Math.sqrt(2 / (spec.inFeatures + spec.outFeatures));
    const weights: number[][] = [];
    const biases: number[] = [];
    for (let i = 0; i < spec.outFeatures; i++) {
      const row: number[] = [];
      for (let j = 0; j < spec.inFeatures; j++) {
        row.push((rng() * 2 - 1) * scale * 1.4);
      }
      weights.push(row);
      biases.push(0);
    }
    return {
      inSize: spec.inFeatures,
      outSize: spec.outFeatures,
      activation: spec.activation,
      weights,
      biases,
    };
  });
}

export function executeCustomArchitectureExperiment(params: {
  archA: ArchitectureLayerSpec[];
  archB?: ArchitectureLayerSpec[] | null;
  datasetId: DatasetId;
  epochs: number;
  optimizer: 'sgd' | 'adam';
  learningRate: number;
  seed: number;
}): {
  primary: ArchitectureRunSummary;
  comparison: ArchitectureRunSummary | null;
} {
  const dataset = generateDataset(params.datasetId, 88, 0.08, params.seed);
  const trainPts = dataset.filter((p) => p.split === 'train');

  const runSingle = (label: string, specs: ArchitectureLayerSpec[]): ArchitectureRunSummary => {
    const val = validateArchitectureConfig(specs, specs[0]?.inFeatures ?? 2, 16);
    const layers = buildCustomMlpFromSpecs(specs, params.seed);
    const mem = createOptimizerMemory(layers);
    const curve: { epoch: number; valLoss: number; valAcc: number }[] = [];
    for (let ep = 1; ep <= params.epochs; ep++) {
      applyBatchTrainingStep(layers, mem, trainPts, {
        learningRate: params.learningRate,
        lossType: 'bce',
        optimizer: params.optimizer,
        l2Decay: 0.002,
      });
      if (ep === 1 || ep % 5 === 0 || ep === params.epochs) {
        const ev = evaluateDataset(layers, dataset, 'bce');
        curve.push({ epoch: ep, valLoss: ev.valLoss, valAcc: ev.valAcc });
      }
    }
    const finalEv = evaluateDataset(layers, dataset, 'bce');
    const topology = `[${specs[0]?.inFeatures ?? 2}, ${specs.map((s) => s.outFeatures).join(', ')}]`;
    return {
      label,
      topology,
      params: countParameters(layers).total,
      macs: val.totalMacs,
      activationMemoryKB: val.estimatedActivationBytesFp32 / 1024,
      finalTrainAcc: finalEv.trainAcc,
      finalValAcc: finalEv.valAcc,
      finalValLoss: finalEv.valLoss,
      curve,
    };
  };

  const primary = runSingle('Candidate A (Current)', params.archA);
  const comparison = params.archB ? runSingle('Baseline B (Saved)', params.archB) : null;
  return { primary, comparison };
}

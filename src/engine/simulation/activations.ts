import { assertFiniteValues } from './tensor';
import { SimActivationType, SimulationEngineError } from './types';

export interface SimActivationSpec {
  id: SimActivationType;
  name: string;
  formula: string;
  derivativeFormula: string;
  learningObjective: string;
  fn: (z: number, alpha?: number) => number;
  derivative: (z: number, alpha?: number) => number;
}

const SQRT_2_OVER_PI = Math.sqrt(2 / Math.PI);
const GELU_COEFF = 0.044715;

function stableSigmoid(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-Math.min(45, z));
    return 1 / (1 + ez);
  }
  const ez = Math.exp(Math.max(-45, z));
  return ez / (1 + ez);
}

export const SIM_ACTIVATIONS: Record<SimActivationType, SimActivationSpec> = {
  linear: {
    id: 'linear',
    name: 'Linear',
    formula: 'f(z) = z',
    derivativeFormula: "f'(z) = 1",
    learningObjective: 'Linear transformations',
    fn: (z) => z,
    derivative: () => 1,
  },
  step: {
    id: 'step',
    name: 'Binary Step',
    formula: 'f(z) = 1 if z ≥ 0 else 0',
    derivativeFormula: "f'(z) = 0 (z ≠ 0)",
    learningObjective: 'Threshold classification',
    fn: (z) => (z >= 0 ? 1 : 0),
    derivative: () => 0,
  },
  sigmoid: {
    id: 'sigmoid',
    name: 'Sigmoid',
    formula: 'σ(z) = 1 / (1 + e⁻ᶻ)',
    derivativeFormula: "σ'(z) = σ(z)(1 - σ(z))",
    learningObjective: 'Probability-like outputs',
    fn: (z) => stableSigmoid(z),
    derivative: (z) => {
      const s = stableSigmoid(z);
      return s * (1 - s);
    },
  },
  tanh: {
    id: 'tanh',
    name: 'Tanh',
    formula: 'tanh(z)',
    derivativeFormula: "tanh'(z) = 1 - tanh²(z)",
    learningObjective: 'Centered nonlinear outputs',
    fn: (z) => Math.tanh(z),
    derivative: (z) => {
      const t = Math.tanh(z);
      return 1 - t * t;
    },
  },
  relu: {
    id: 'relu',
    name: 'ReLU',
    formula: 'max(0, z)',
    derivativeFormula: "f'(z) = 1 if z > 0 else 0",
    learningObjective: 'Sparse activation',
    fn: (z) => (z > 0 ? z : 0),
    derivative: (z) => (z > 0 ? 1 : 0),
  },
  leaky_relu: {
    id: 'leaky_relu',
    name: 'Leaky ReLU',
    formula: 'max(αz, z)',
    derivativeFormula: "f'(z) = 1 if z > 0 else α",
    learningObjective: 'Negative input behavior',
    fn: (z, alpha = 0.1) => (z > 0 ? z : alpha * z),
    derivative: (z, alpha = 0.1) => (z > 0 ? 1 : alpha),
  },
  elu: {
    id: 'elu',
    name: 'ELU',
    formula: 'z if z > 0 else α(eᶻ - 1)',
    derivativeFormula: "f'(z) = 1 if z > 0 else αeᶻ",
    learningObjective: 'Smooth negative saturation',
    fn: (z, alpha = 1.0) => (z > 0 ? z : alpha * (Math.exp(Math.max(-30, z)) - 1)),
    derivative: (z, alpha = 1.0) => (z > 0 ? 1 : alpha * Math.exp(Math.max(-30, z))),
  },
  softmax: {
    id: 'softmax',
    name: 'Softmax',
    formula: 'e^(zᵢ - max(z)) / Σⱼ e^(zⱼ - max(z))',
    derivativeFormula: 'Jᵢⱼ = pᵢ(δᵢⱼ - pⱼ)',
    learningObjective: 'Multiclass probability distributions',
    fn: (z) => z,
    derivative: () => 1,
  },
  gelu: {
    id: 'gelu',
    name: 'GELU',
    formula: '0.5z(1 + tanh(√(2/π)(z + 0.044715z³)))',
    derivativeFormula: "GELU'(z) = 0.5(1 + tanh(u)) + 0.5z·sech²(u)·du/dz",
    learningObjective: 'Transformer-related smooth gating',
    fn: (z) => {
      const inner = SQRT_2_OVER_PI * (z + GELU_COEFF * z * z * z);
      return 0.5 * z * (1 + Math.tanh(inner));
    },
    derivative: (z) => {
      const inner = SQRT_2_OVER_PI * (z + GELU_COEFF * z * z * z);
      const t = Math.tanh(inner);
      const sech2 = 1 - t * t;
      const duDz = SQRT_2_OVER_PI * (1 + 3 * GELU_COEFF * z * z);
      return 0.5 * (1 + t) + 0.5 * z * sech2 * duDz;
    },
  },
  silu: {
    id: 'silu',
    name: 'SiLU (Swish)',
    formula: 'z · σ(z)',
    derivativeFormula: "SiLU'(z) = σ(z) + z·σ(z)(1 - σ(z))",
    learningObjective: 'Modern smooth self-gated architectures',
    fn: (z) => z * stableSigmoid(z),
    derivative: (z) => {
      const s = stableSigmoid(z);
      return s + z * s * (1 - s);
    },
  },
};

export function assertValidActivation(
  activation: string,
  layerId?: string
): asserts activation is SimActivationType {
  if (!(activation in SIM_ACTIVATIONS)) {
    throw new SimulationEngineError(
      'INVALID_ACTIVATION',
      `Unsupported activation function '${activation}'.`,
      { layerId, field: 'activation' }
    );
  }
}

export function stableSoftmaxVector(logits: number[]): number[] {
  if (logits.length === 0) return [];
  assertFiniteValues(logits, 'softmax_logits', 'softmax');
  let maxLogit = logits[0];
  for (let i = 1; i < logits.length; i++) {
    if (logits[i] > maxLogit) maxLogit = logits[i];
  }
  const exps = logits.map((v) => Math.exp(v - maxLogit));
  const sum = exps.reduce((acc, v) => acc + v, 0);
  if (sum <= 0 || !Number.isFinite(sum)) {
    throw new SimulationEngineError(
      'NUMERICAL_ERROR',
      'Softmax denominator underflowed or became non-finite.',
      { operationId: 'softmax' }
    );
  }
  return exps.map((v) => v / sum);
}

export function softmaxBackwardVector(probs: number[], upstreamGrad: number[]): number[] {
  if (probs.length !== upstreamGrad.length) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Softmax backward shape mismatch: probs[${probs.length}] vs grad[${upstreamGrad.length}].`,
      { operationId: 'softmax_backward' }
    );
  }
  let dot = 0;
  for (let j = 0; j < probs.length; j++) {
    dot += probs[j] * upstreamGrad[j];
  }
  return probs.map((p, i) => p * (upstreamGrad[i] - dot));
}

export function applyActivationVector(
  z: number[],
  activation: SimActivationType,
  alpha?: number,
  layerId?: string
): { a: number[]; saturatedCount: number; deadReluCount: number } {
  assertValidActivation(activation, layerId);
  assertFiniteValues(z, `activation_input(${activation})`, 'activation', layerId);

  if (activation === 'softmax') {
    const a = stableSoftmaxVector(z);
    return { a, saturatedCount: 0, deadReluCount: 0 };
  }

  const spec = SIM_ACTIVATIONS[activation];
  const a: number[] = new Array(z.length);
  let saturatedCount = 0;
  let deadReluCount = 0;

  for (let i = 0; i < z.length; i++) {
    const val = spec.fn(z[i], alpha);
    a[i] = val;
    if (activation === 'sigmoid' || activation === 'tanh') {
      if (Math.abs(spec.derivative(z[i], alpha)) < 0.02) {
        saturatedCount += 1;
      }
    } else if (activation === 'relu' && z[i] <= 0) {
      deadReluCount += 1;
    }
  }

  assertFiniteValues(a, `activation_output(${activation})`, 'activation', layerId);
  return { a, saturatedCount, deadReluCount };
}

export function applyActivationBackwardVector(
  z: number[],
  a: number[],
  dL_dA: number[],
  activation: SimActivationType,
  alpha?: number,
  layerId?: string
): { dA_dZ: number[]; dL_dZ: number[] } {
  assertValidActivation(activation, layerId);
  if (z.length !== dL_dA.length) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Activation backward length mismatch: z[${z.length}] vs dL_dA[${dL_dA.length}].`,
      { layerId, operationId: 'backward_activation' }
    );
  }

  if (activation === 'softmax') {
    const dL_dZ = softmaxBackwardVector(a, dL_dA);
    const dA_dZ = a.map((p) => p * (1 - p));
    return { dA_dZ, dL_dZ };
  }

  const spec = SIM_ACTIVATIONS[activation];
  const dA_dZ = new Array<number>(z.length);
  const dL_dZ = new Array<number>(z.length);
  for (let i = 0; i < z.length; i++) {
    const deriv = spec.derivative(z[i], alpha);
    dA_dZ[i] = deriv;
    dL_dZ[i] = dL_dA[i] * deriv;
  }
  assertFiniteValues(dL_dZ, `activation_grad(${activation})`, 'backward_activation', layerId);
  return { dA_dZ, dL_dZ };
}

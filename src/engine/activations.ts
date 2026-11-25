import { ActivationType } from '../types/academy';

export interface ActivationSpec {
  id: ActivationType;
  name: string;
  formula: string;
  derivativeFormula: string;
  range: string;
  summary: string;
  failureRisk: string;
  fn: (z: number, alpha?: number) => number;
  derivative: (z: number, alpha?: number) => number;
}

const SQRT_2_OVER_PI = Math.sqrt(2 / Math.PI);

export const ACTIVATIONS: Record<ActivationType, ActivationSpec> = {
  linear: {
    id: 'linear',
    name: 'Linear (Identity)',
    formula: 'f(z) = z',
    derivativeFormula: "f'(z) = 1",
    range: '(-∞, +∞)',
    summary: 'Passes weighted sum unchanged. Stacking linear layers collapses into a single linear transformation.',
    failureRisk: 'Zero nonlinearity: cannot learn XOR or curved decision boundaries regardless of depth.',
    fn: (z) => z,
    derivative: () => 1,
  },
  step: {
    id: 'step',
    name: 'Binary Step',
    formula: 'f(z) = 1 if z ≥ 0 else 0',
    derivativeFormula: "f'(z) = 0 (z ≠ 0)",
    range: '{0, 1}',
    summary: 'Classic perceptron threshold gate emitting a hard binary decision.',
    failureRisk: 'Zero derivative everywhere except z = 0, making gradient-based backpropagation impossible.',
    fn: (z) => (z >= 0 ? 1 : 0),
    derivative: () => 0,
  },
  sigmoid: {
    id: 'sigmoid',
    name: 'Sigmoid (Logistic)',
    formula: 'σ(z) = 1 / (1 + e⁻ᶻ)',
    derivativeFormula: "σ'(z) = σ(z)(1 - σ(z))",
    range: '(0, 1)',
    summary: 'Squashes real numbers into probability-like values in (0, 1).',
    failureRisk: 'Max derivative is 0.25 at z = 0 and approaches 0 for |z| > 4, causing vanishing gradients in deep networks.',
    fn: (z) => {
      const clamped = Math.max(-40, Math.min(40, z));
      return 1 / (1 + Math.exp(-clamped));
    },
    derivative: (z) => {
      const clamped = Math.max(-40, Math.min(40, z));
      const s = 1 / (1 + Math.exp(-clamped));
      return s * (1 - s);
    },
  },
  tanh: {
    id: 'tanh',
    name: 'Hyperbolic Tangent (Tanh)',
    formula: 'tanh(z) = (eᶻ - e⁻ᶻ) / (eᶻ + e⁻ᶻ)',
    derivativeFormula: "tanh'(z) = 1 - tanh²(z)",
    range: '(-1, 1)',
    summary: 'Zero-centered sigmoid variant mapping inputs into (-1, 1), keeping hidden activations balanced around 0.',
    failureRisk: 'Still saturates for |z| > 3, causing vanishing gradients in deep un-normalized stacks.',
    fn: (z) => Math.tanh(z),
    derivative: (z) => {
      const t = Math.tanh(z);
      return 1 - t * t;
    },
  },
  relu: {
    id: 'relu',
    name: 'ReLU',
    formula: 'ReLU(z) = max(0, z)',
    derivativeFormula: "ReLU'(z) = 1 if z > 0 else 0",
    range: '[0, +∞)',
    summary: 'Piecewise linear rectifier with constant gradient 1 for positive activations, enabling deep training.',
    failureRisk: 'Dead ReLU problem: if weights push z < 0 for all inputs, gradient is permanently 0 and the neuron stops learning.',
    fn: (z) => (z > 0 ? z : 0),
    derivative: (z) => (z > 0 ? 1 : 0),
  },
  leaky_relu: {
    id: 'leaky_relu',
    name: 'Leaky ReLU',
    formula: 'f(z) = z if z > 0 else αz',
    derivativeFormula: "f'(z) = 1 if z > 0 else α",
    range: '(-∞, +∞)',
    summary: 'Preserves a small non-zero slope α (e.g., 0.1) for negative inputs so gradients continue flowing.',
    failureRisk: 'Sensitivity to α choice; slightly inconsistent behavior across negative regimes.',
    fn: (z, alpha = 0.1) => (z > 0 ? z : alpha * z),
    derivative: (z, alpha = 0.1) => (z > 0 ? 1 : alpha),
  },
  elu: {
    id: 'elu',
    name: 'ELU',
    formula: 'f(z) = z if z > 0 else α(eᶻ - 1)',
    derivativeFormula: "f'(z) = 1 if z > 0 else αeᶻ",
    range: '(-α, +∞)',
    summary: 'Smoothly transitions below zero toward -α, pushing mean activations closer to zero.',
    failureRisk: 'Exponential computation in negative branch is slower than ReLU on hardware.',
    fn: (z, alpha = 1.0) => (z > 0 ? z : alpha * (Math.exp(Math.max(-20, z)) - 1)),
    derivative: (z, alpha = 1.0) => (z > 0 ? 1 : alpha * Math.exp(Math.max(-20, z))),
  },
  gelu: {
    id: 'gelu',
    name: 'GELU',
    formula: 'GELU(z) ≈ 0.5z(1 + tanh(√(2/π)(z + 0.044715z³)))',
    derivativeFormula: "GELU'(z) = Φ(z) + z·φ(z)",
    range: '(-0.17, +∞)',
    summary: 'Smooth probabilistic gating used in Transformers (BERT, GPT) weighting inputs by Gaussian CDF.',
    failureRisk: 'Higher arithmetic cost than ReLU; requires careful approximation in quantized inference.',
    fn: (z) => {
      const inner = SQRT_2_OVER_PI * (z + 0.044715 * z * z * z);
      return 0.5 * z * (1 + Math.tanh(inner));
    },
    derivative: (z) => {
      const inner = SQRT_2_OVER_PI * (z + 0.044715 * z * z * z);
      const t = Math.tanh(inner);
      const sech2 = 1 - t * t;
      const duDz = SQRT_2_OVER_PI * (1 + 3 * 0.044715 * z * z);
      return 0.5 * (1 + t) + 0.5 * z * sech2 * duDz;
    },
  },
  silu: {
    id: 'silu',
    name: 'SiLU (Swish)',
    formula: 'SiLU(z) = z · σ(z)',
    derivativeFormula: "SiLU'(z) = σ(z) + z·σ(z)(1 - σ(z))",
    range: '(-0.28, +∞)',
    summary: 'Smooth self-gated activation used in modern CNNs (EfficientNet) and LLM feed-forward blocks.',
    failureRisk: 'Higher arithmetic cost than ReLU due to exponential sigmoid gate evaluation.',
    fn: (z) => {
      const clamped = Math.max(-40, Math.min(40, z));
      return z * (1 / (1 + Math.exp(-clamped)));
    },
    derivative: (z) => {
      const clamped = Math.max(-40, Math.min(40, z));
      const s = 1 / (1 + Math.exp(-clamped));
      return s + z * s * (1 - s);
    },
  },
};

export function softmax(logits: number[]): number[] {
  if (logits.length === 0) return [];
  const maxLogit = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxLogit));
  const sum = exps.reduce((acc, v) => acc + v, 0);
  return exps.map((v) => v / (sum || 1));
}

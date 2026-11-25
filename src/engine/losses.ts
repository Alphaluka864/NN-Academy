import { LossType } from '../types/academy';

export interface LossSpec {
  id: LossType;
  name: string;
  formula: string;
  derivativeFormula: string;
  bestFor: string;
  unsuitableFor: string;
  compute: (yHat: number, yTrue: number, delta?: number) => number;
  gradient: (yHat: number, yTrue: number, delta?: number) => number;
}

const EPS = 1e-7;

export const LOSSES: Record<LossType, LossSpec> = {
  mse: {
    id: 'mse',
    name: 'Mean Squared Error (MSE)',
    formula: 'L = (ŷ - y)²',
    derivativeFormula: '∂L/∂ŷ = 2(ŷ - y)',
    bestFor: 'Continuous regression with Gaussian noise and smooth quadratic gradients.',
    unsuitableFor: 'Classification with sigmoid outputs (causes flat saturation gradients) or heavy-outlier data.',
    compute: (yHat, yTrue) => {
      const diff = yHat - yTrue;
      return diff * diff;
    },
    gradient: (yHat, yTrue) => 2 * (yHat - yTrue),
  },
  mae: {
    id: 'mae',
    name: 'Mean Absolute Error (L1)',
    formula: 'L = |ŷ - y|',
    derivativeFormula: '∂L/∂ŷ = sign(ŷ - y)',
    bestFor: 'Regression datasets containing outliers where squared penalties would destabilize training.',
    unsuitableFor: 'Optimization near the minimum without decaying learning rate (constant gradient magnitude causes oscillation).',
    compute: (yHat, yTrue) => Math.abs(yHat - yTrue),
    gradient: (yHat, yTrue) => {
      if (Math.abs(yHat - yTrue) < 1e-9) return 0;
      return yHat > yTrue ? 1 : -1;
    },
  },
  bce: {
    id: 'bce',
    name: 'Binary Cross-Entropy (Log Loss)',
    formula: 'L = -[y·ln(ŷ) + (1 - y)·ln(1 - ŷ)]',
    derivativeFormula: '∂L/∂ŷ = (ŷ - y) / [ŷ(1 - ŷ)]',
    bestFor: 'Binary classification probabilities in (0, 1). Heavily penalizes confident wrong predictions.',
    unsuitableFor: 'Unbounded regression targets outside [0, 1].',
    compute: (yHat, yTrue) => {
      const p = Math.max(EPS, Math.min(1 - EPS, yHat));
      return -(yTrue * Math.log(p) + (1 - yTrue) * Math.log(1 - p));
    },
    gradient: (yHat, yTrue) => {
      const p = Math.max(EPS, Math.min(1 - EPS, yHat));
      return (p - yTrue) / (p * (1 - p));
    },
  },
  huber: {
    id: 'huber',
    name: 'Huber Loss (Smooth L1)',
    formula: 'L = ½(ŷ-y)² if |ŷ-y| ≤ δ else δ(|ŷ-y| - ½δ)',
    derivativeFormula: '∂L/∂ŷ = (ŷ-y) if |ŷ-y| ≤ δ else δ·sign(ŷ-y)',
    bestFor: 'Robust regression combining smooth MSE near zero with bounded linear gradients for outliers.',
    unsuitableFor: 'Probability calibration or discrete multi-class tasks.',
    compute: (yHat, yTrue, delta = 0.5) => {
      const err = Math.abs(yHat - yTrue);
      if (err <= delta) return 0.5 * err * err;
      return delta * (err - 0.5 * delta);
    },
    gradient: (yHat, yTrue, delta = 0.5) => {
      const diff = yHat - yTrue;
      if (Math.abs(diff) <= delta) return diff;
      return delta * (diff > 0 ? 1 : -1);
    },
  },
};

export function categoricalCrossEntropy(probs: number[], targetIndex: number): number {
  const p = Math.max(EPS, Math.min(1 - EPS, probs[targetIndex] ?? EPS));
  return -Math.log(p);
}

export function klDivergence(p: number[], q: number[]): number {
  let sum = 0;
  for (let i = 0; i < p.length; i++) {
    const pi = Math.max(EPS, p[i]);
    const qi = Math.max(EPS, q[i]);
    sum += pi * Math.log(pi / qi);
  }
  return sum;
}

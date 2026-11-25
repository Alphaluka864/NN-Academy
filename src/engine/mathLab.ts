import { OptimizerType } from '../types/academy';

export interface Vector2D {
  x: number;
  y: number;
}

export function dotProduct2D(a: Vector2D, b: Vector2D): number {
  return a.x * b.x + a.y * b.y;
}

export function vectorNorm2D(a: Vector2D): number {
  return Math.sqrt(a.x * a.x + a.y * a.y);
}

export function cosineSimilarity2D(a: Vector2D, b: Vector2D): number {
  const denom = vectorNorm2D(a) * vectorNorm2D(b);
  return denom < 1e-8 ? 0 : dotProduct2D(a, b) / denom;
}

export function transformPoint2x2(
  m: [[number, number], [number, number]],
  p: Vector2D
): Vector2D {
  return {
    x: m[0][0] * p.x + m[0][1] * p.y,
    y: m[1][0] * p.x + m[1][1] * p.y,
  };
}

export function matrixDeterminant2x2(m: [[number, number], [number, number]]): number {
  return m[0][0] * m[1][1] - m[0][1] * m[1][0];
}

export type LandscapeId = 'ravine' | 'saddle' | 'beale' | 'multi';

export interface LandscapeSpec {
  id: LandscapeId;
  name: string;
  formula: string;
  description: string;
  startPoint: [number, number];
  bounds: number; // [-bounds, bounds]
  evaluate: (x: number, y: number) => number;
  gradient: (x: number, y: number) => [number, number];
}

export const LANDSCAPES: Record<LandscapeId, LandscapeSpec> = {
  ravine: {
    id: 'ravine',
    name: 'Ill-Conditioned Ravine',
    formula: 'L(w₁, w₂) = 0.25w₁² + 4.5w₂²',
    description: 'Steep across w₂ and shallow along w₁. Causes vanilla SGD to oscillate while Momentum & Adam glide along the valley.',
    startPoint: [-1.8, 1.3],
    bounds: 2.2,
    evaluate: (x, y) => 0.25 * x * x + 4.5 * y * y,
    gradient: (x, y) => [0.5 * x, 9.0 * y],
  },
  saddle: {
    id: 'saddle',
    name: 'Hyperbolic Saddle Point',
    formula: 'L(w₁, w₂) = w₁² - w₂² + 0.15(w₁⁴ + w₂⁴)',
    description: 'Zero-gradient saddle near origin where momentum and adaptive curvature help escape flat plateaus.',
    startPoint: [-1.2, 0.15],
    bounds: 2.2,
    evaluate: (x, y) => x * x - y * y + 0.15 * (x ** 4 + y ** 4),
    gradient: (x, y) => [2 * x + 0.6 * x ** 3, -2 * y + 0.6 * y ** 3],
  },
  beale: {
    id: 'beale',
    name: 'Curved Rosenbrock Valley',
    formula: 'L(w₁, w₂) = 0.05(1 - w₁)² + 0.8(w₂ - w₁²)²',
    description: 'Narrow curved parabolic valley testing adaptive step scaling.',
    startPoint: [-1.4, 1.2],
    bounds: 2.2,
    evaluate: (x, y) => 0.05 * (1 - x) ** 2 + 0.8 * (y - x * x) ** 2,
    gradient: (x, y) => [
      -0.1 * (1 - x) - 3.2 * x * (y - x * x),
      1.6 * (y - x * x),
    ],
  },
  multi: {
    id: 'multi',
    name: 'Non-Convex Multi-Minima',
    formula: 'L(w₁, w₂) = 0.4(w₁² + w₂²) + 0.8·sin(2.5w₁)cos(2.5w₂)',
    description: 'Multiple local minima illustrating sensitivity to initial weights and momentum escape.',
    startPoint: [-1.5, -1.3],
    bounds: 2.2,
    evaluate: (x, y) => 0.4 * (x * x + y * y) + 0.8 * Math.sin(2.5 * x) * Math.cos(2.5 * y),
    gradient: (x, y) => [
      0.8 * x + 2.0 * Math.cos(2.5 * x) * Math.cos(2.5 * y),
      0.8 * y - 2.0 * Math.sin(2.5 * x) * Math.sin(2.5 * y),
    ],
  },
};

export interface OptimizerStep {
  x: number;
  y: number;
  loss: number;
  gradNorm: number;
}

export function simulateOptimizerTrajectory(
  landscapeId: LandscapeId,
  optimizer: OptimizerType,
  learningRate: number,
  momentumBeta: number,
  steps: number,
  start?: [number, number]
): OptimizerStep[] {
  const spec = LANDSCAPES[landscapeId];
  let x = start ? start[0] : spec.startPoint[0];
  let y = start ? start[1] : spec.startPoint[1];

  let vx = 0;
  let vy = 0;
  let mx = 0;
  let my = 0;
  let sx = 0;
  let sy = 0;

  const eps = 1e-8;
  const beta1 = 0.9;
  const beta2 = 0.999;

  const trajectory: OptimizerStep[] = [];
  const initGrad = spec.gradient(x, y);
  trajectory.push({
    x,
    y,
    loss: spec.evaluate(x, y),
    gradNorm: Math.hypot(initGrad[0], initGrad[1]),
  });

  for (let t = 1; t <= steps; t++) {
    let [gx, gy] = spec.gradient(x, y);

    if (optimizer === 'nesterov') {
      [gx, gy] = spec.gradient(x - learningRate * momentumBeta * vx, y - learningRate * momentumBeta * vy);
    }

    if (optimizer === 'sgd') {
      x -= learningRate * gx;
      y -= learningRate * gy;
    } else if (optimizer === 'momentum' || optimizer === 'nesterov') {
      vx = momentumBeta * vx + gx;
      vy = momentumBeta * vy + gy;
      x -= learningRate * vx;
      y -= learningRate * vy;
    } else if (optimizer === 'adagrad') {
      sx += gx * gx;
      sy += gy * gy;
      x -= (learningRate * gx) / (Math.sqrt(sx) + eps);
      y -= (learningRate * gy) / (Math.sqrt(sy) + eps);
    } else if (optimizer === 'rmsprop') {
      sx = 0.9 * sx + 0.1 * gx * gx;
      sy = 0.9 * sy + 0.1 * gy * gy;
      x -= (learningRate * gx) / (Math.sqrt(sx) + eps);
      y -= (learningRate * gy) / (Math.sqrt(sy) + eps);
    } else {
      // Adam / AdamW
      mx = beta1 * mx + (1 - beta1) * gx;
      my = beta1 * my + (1 - beta1) * gy;
      sx = beta2 * sx + (1 - beta2) * gx * gx;
      sy = beta2 * sy + (1 - beta2) * gy * gy;
      const mxHat = mx / (1 - Math.pow(beta1, t));
      const myHat = my / (1 - Math.pow(beta1, t));
      const sxHat = sx / (1 - Math.pow(beta2, t));
      const syHat = sy / (1 - Math.pow(beta2, t));

      const decay = optimizer === 'adamw' ? 0.05 * learningRate : 0;
      x = x * (1 - decay) - (learningRate * mxHat) / (Math.sqrt(sxHat) + eps);
      y = y * (1 - decay) - (learningRate * myHat) / (Math.sqrt(syHat) + eps);
    }

    // Clamp to display bounds to avoid NaN divergence visuals while signaling explosion
    x = Math.max(-spec.bounds * 1.4, Math.min(spec.bounds * 1.4, x));
    y = Math.max(-spec.bounds * 1.4, Math.min(spec.bounds * 1.4, y));

    const gNow = spec.gradient(x, y);
    trajectory.push({
      x,
      y,
      loss: spec.evaluate(x, y),
      gradNorm: Math.hypot(gNow[0], gNow[1]),
    });
  }

  return trajectory;
}

export interface TrajectorySummary {
  initialLoss: number;
  finalLoss: number;
  minLoss: number;
  lossReductionPct: number;
  pathLength: number;
  directDistance: number;
  efficiencyRatio: number;
  oscillations: number;
}

export function summarizeTrajectory(trajectory: OptimizerStep[]): TrajectorySummary {
  if (trajectory.length === 0) {
    return {
      initialLoss: 0,
      finalLoss: 0,
      minLoss: 0,
      lossReductionPct: 0,
      pathLength: 0,
      directDistance: 0,
      efficiencyRatio: 1,
      oscillations: 0,
    };
  }

  const first = trajectory[0];
  const last = trajectory[trajectory.length - 1];
  let minLoss = first.loss;
  let pathLength = 0;
  let oscillations = 0;

  let prevDx = 0;
  let prevDy = 0;

  for (let i = 1; i < trajectory.length; i++) {
    const prev = trajectory[i - 1];
    const curr = trajectory[i];
    if (curr.loss < minLoss) minLoss = curr.loss;
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    pathLength += Math.hypot(dx, dy);

    const reversedDirection = i > 1 && dx * prevDx + dy * prevDy < -1e-4;
    if (reversedDirection || curr.loss > prev.loss + 1e-3) {
      oscillations += 1;
    }
    prevDx = dx;
    prevDy = dy;
  }

  const directDistance = Math.hypot(last.x - first.x, last.y - first.y);
  const lossReductionPct =
    first.loss > 1e-9 ? ((first.loss - last.loss) / first.loss) * 100 : 0;
  const efficiencyRatio = pathLength > 1e-8 ? Math.min(1, directDistance / pathLength) : 1;

  return {
    initialLoss: first.loss,
    finalLoss: last.loss,
    minLoss,
    lossReductionPct,
    pathLength,
    directDistance,
    efficiencyRatio,
    oscillations,
  };
}


export function shannonEntropy(probs: number[]): number {
  return probs.reduce((acc, p) => {
    const safe = Math.max(1e-9, p);
    return acc - safe * Math.log2(safe);
  }, 0);
}

export function crossEntropyBits(pTrue: number[], qPred: number[]): number {
  return pTrue.reduce((acc, p, i) => {
    const safeP = Math.max(1e-9, p);
    const safeQ = Math.max(1e-9, qPred[i] ?? 1e-9);
    return acc - safeP * Math.log2(safeQ);
  }, 0);
}

export function klDivergenceBits(pTrue: number[], qPred: number[]): number {
  return Math.max(0, crossEntropyBits(pTrue, qPred) - shannonEntropy(pTrue));
}

export function vectorProjection2D(x: Vector2D, onto: Vector2D): Vector2D {
  const denom = onto.x * onto.x + onto.y * onto.y;
  if (denom < 1e-8) return { x: 0, y: 0 };
  const scale = dotProduct2D(x, onto) / denom;
  return { x: scale * onto.x, y: scale * onto.y };
}

export function vectorAngleDegrees2D(a: Vector2D, b: Vector2D): number {
  const cos = Math.max(-1, Math.min(1, cosineSimilarity2D(a, b)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export interface MatrixAnalysis2x2 {
  trace: number;
  det: number;
  discriminant: number;
  realEigenvalues: [number, number] | null;
  singular: boolean;
}

export function matrixEigenvalues2x2(
  m: [[number, number], [number, number]]
): MatrixAnalysis2x2 {
  const trace = m[0][0] + m[1][1];
  const det = matrixDeterminant2x2(m);
  const discriminant = trace * trace - 4 * det;
  let realEigenvalues: [number, number] | null = null;
  if (discriminant >= 0) {
    const root = Math.sqrt(discriminant);
    realEigenvalues = [(trace + root) / 2, (trace - root) / 2];
  }
  return {
    trace,
    det,
    discriminant,
    realEigenvalues,
    singular: Math.abs(det) < 0.05,
  };
}

export function finiteDifferenceDerivative(
  fn: (x: number) => number,
  x: number,
  eps = 1e-4
): number {
  return (fn(x + eps) - fn(x - eps)) / (2 * eps);
}

export interface HyperplaneLine2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function computeNeuronHyperplane(
  w1: number,
  w2: number,
  bias: number,
  bounds: [number, number] = [-0.5, 1.5]
): HyperplaneLine2D | null {
  const [minB, maxB] = bounds;
  if (Math.abs(w2) > 0.05) {
    return {
      x1: minB,
      y1: -(w1 * minB + bias) / w2,
      x2: maxB,
      y2: -(w1 * maxB + bias) / w2,
    };
  }
  if (Math.abs(w1) > 0.05) {
    const xConst = -bias / w1;
    return {
      x1: xConst,
      y1: minB,
      x2: xConst,
      y2: maxB,
    };
  }
  return null;
}

export interface NeuronTrainingSample {
  x1: number;
  x2: number;
  y: number;
}

export interface NeuronStepResult {
  loss: number;
  dw1: number;
  dw2: number;
  db: number;
  nextW1: number;
  nextW2: number;
  nextBias: number;
}

export function sigmoidNeuronBinaryCrossEntropy(
  w1: number,
  w2: number,
  bias: number,
  samples: NeuronTrainingSample[],
  learningRate = 0.8
): NeuronStepResult {
  const n = Math.max(1, samples.length);
  let totalLoss = 0;
  let dw1 = 0;
  let dw2 = 0;
  let db = 0;

  for (const s of samples) {
    const z = Math.max(-35, Math.min(35, w1 * s.x1 + w2 * s.x2 + bias));
    const yHat = 1 / (1 + Math.exp(-z));
    const eps = 1e-7;
    const p = Math.max(eps, Math.min(1 - eps, yHat));
    totalLoss += -(s.y * Math.log(p) + (1 - s.y) * Math.log(1 - p));
    const dz = yHat - s.y;
    dw1 += dz * s.x1;
    dw2 += dz * s.x2;
    db += dz;
  }

  dw1 /= n;
  dw2 /= n;
  db /= n;

  return {
    loss: totalLoss / n,
    dw1,
    dw2,
    db,
    nextW1: w1 - learningRate * dw1,
    nextW2: w2 - learningRate * dw2,
    nextBias: bias - learningRate * db,
  };
}


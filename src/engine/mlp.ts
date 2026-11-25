import { ACTIVATIONS } from './activations';
import { LOSSES } from './losses';
import { ActivationType, LossType } from '../types/academy';

export type DatasetId = 'xor' | 'circle' | 'moons' | 'spiral' | 'linear';
export type InitStrategy = 'xavier' | 'he' | 'zeros' | 'large';

export interface DataPoint {
  x: [number, number];
  y: number; // 0 or 1
  split: 'train' | 'val';
}

export interface MLPLayer {
  inSize: number;
  outSize: number;
  weights: number[][]; // [outSize][inSize]
  biases: number[]; // [outSize]
  activation: ActivationType;
}

export interface LayerForwardCache {
  layerIndex: number;
  inputA: number[];
  z: number[];
  a: number[];
  products: number[][]; // [out][in] = w_ij * x_j
}

export interface LayerGradientCache {
  layerIndex: number;
  dL_da: number[];
  da_dz: number[];
  dL_dz: number[];
  dL_dW: number[][];
  dL_db: number[];
}

export interface ForwardResult {
  caches: LayerForwardCache[];
  output: number[];
}

export interface BackpropResult {
  loss: number;
  prediction: number;
  target: number;
  forwardCaches: LayerForwardCache[];
  gradientCaches: LayerGradientCache[];
  gradNorm: number;
}

export interface OptimizerMemory {
  vW: number[][][];
  vb: number[][];
  mW: number[][][];
  mb: number[][];
  step: number;
}

// Deterministic LCG PRNG for reproducible experiments
export function createSeededRng(seed: number) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function gaussianRng(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function createMLP(
  layerSizes: number[],
  hiddenActivation: ActivationType = 'tanh',
  outputActivation: ActivationType = 'sigmoid',
  initStrategy: InitStrategy = 'xavier',
  seed = 42
): MLPLayer[] {
  const rng = createSeededRng(seed);
  const layers: MLPLayer[] = [];

  for (let l = 1; l < layerSizes.length; l++) {
    const inSize = layerSizes[l - 1];
    const outSize = layerSizes[l];
    const isOutput = l === layerSizes.length - 1;
    const activation = isOutput ? outputActivation : hiddenActivation;

    let scale = Math.sqrt(2 / (inSize + outSize)); // Xavier
    if (initStrategy === 'he') {
      scale = Math.sqrt(2 / inSize);
    } else if (initStrategy === 'zeros') {
      scale = 0;
    } else if (initStrategy === 'large') {
      scale = 3.5;
    }

    const weights: number[][] = [];
    const biases: number[] = [];
    for (let i = 0; i < outSize; i++) {
      const row: number[] = [];
      for (let j = 0; j < inSize; j++) {
        row.push(initStrategy === 'zeros' ? 0 : gaussianRng(rng) * scale);
      }
      weights.push(row);
      biases.push(initStrategy === 'large' ? (rng() - 0.5) * 2 : 0);
    }

    layers.push({ inSize, outSize, weights, biases, activation });
  }

  return layers;
}

export function cloneMLP(layers: MLPLayer[]): MLPLayer[] {
  return layers.map((layer) => ({
    ...layer,
    weights: layer.weights.map((row) => [...row]),
    biases: [...layer.biases],
  }));
}

export function createOptimizerMemory(layers: MLPLayer[]): OptimizerMemory {
  return {
    vW: layers.map((l) => l.weights.map((row) => row.map(() => 0))),
    vb: layers.map((l) => l.biases.map(() => 0)),
    mW: layers.map((l) => l.weights.map((row) => row.map(() => 0))),
    mb: layers.map((l) => l.biases.map(() => 0)),
    step: 0,
  };
}

export function countParameters(layers: MLPLayer[]) {
  let weights = 0;
  let biases = 0;
  let macs = 0;
  for (const layer of layers) {
    const wCount = layer.inSize * layer.outSize;
    weights += wCount;
    biases += layer.outSize;
    macs += wCount;
  }
  return {
    weights,
    biases,
    total: weights + biases,
    macs,
  };
}

export function forwardSample(layers: MLPLayer[], input: number[]): ForwardResult {
  const caches: LayerForwardCache[] = [];
  let currentA = [...input];

  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    const act = ACTIVATIONS[layer.activation];
    const z: number[] = [];
    const a: number[] = [];
    const products: number[][] = [];

    for (let i = 0; i < layer.outSize; i++) {
      let sum = layer.biases[i];
      const rowProducts: number[] = [];
      for (let j = 0; j < layer.inSize; j++) {
        const prod = layer.weights[i][j] * currentA[j];
        rowProducts.push(prod);
        sum += prod;
      }
      products.push(rowProducts);
      z.push(sum);
      a.push(act.fn(sum));
    }

    caches.push({
      layerIndex: l,
      inputA: currentA,
      z,
      a,
      products,
    });
    currentA = a;
  }

  return { caches, output: currentA };
}

export function backpropSample(
  layers: MLPLayer[],
  input: number[],
  target: number,
  lossType: LossType = 'mse'
): BackpropResult {
  const fwd = forwardSample(layers, input);
  const pred = fwd.output[0] ?? 0;
  const lossSpec = LOSSES[lossType];
  const loss = lossSpec.compute(pred, target);

  const gradCaches: LayerGradientCache[] = new Array(layers.length);
  let dL_da = [lossSpec.gradient(pred, target)];
  let gradNormSq = 0;

  for (let l = layers.length - 1; l >= 0; l--) {
    const layer = layers[l];
    const cache = fwd.caches[l];
    const act = ACTIVATIONS[layer.activation];

    const da_dz: number[] = [];
    const dL_dz: number[] = [];
    const dL_dW: number[][] = [];
    const dL_db: number[] = [];

    for (let i = 0; i < layer.outSize; i++) {
      const deriv = act.derivative(cache.z[i]);
      da_dz.push(deriv);
      const dz = dL_da[i] * deriv;
      dL_dz.push(dz);
      dL_db.push(dz);
      gradNormSq += dz * dz;

      const rowGrad: number[] = [];
      for (let j = 0; j < layer.inSize; j++) {
        const gw = dz * cache.inputA[j];
        rowGrad.push(gw);
        gradNormSq += gw * gw;
      }
      dL_dW.push(rowGrad);
    }

    gradCaches[l] = {
      layerIndex: l,
      dL_da: [...dL_da],
      da_dz,
      dL_dz,
      dL_dW,
      dL_db,
    };

    if (l > 0) {
      const prevGrad = new Array(layer.inSize).fill(0);
      for (let j = 0; j < layer.inSize; j++) {
        let sum = 0;
        for (let i = 0; i < layer.outSize; i++) {
          sum += layer.weights[i][j] * dL_dz[i];
        }
        prevGrad[j] = sum;
      }
      dL_da = prevGrad;
    }
  }

  return {
    loss,
    prediction: pred,
    target,
    forwardCaches: fwd.caches,
    gradientCaches: gradCaches,
    gradNorm: Math.sqrt(gradNormSq),
  };
}

export function numericalGradientCheck(
  layers: MLPLayer[],
  input: number[],
  target: number,
  lossType: LossType,
  layerIndex: number,
  outNeuron: number,
  inIndex: number,
  epsilon = 1e-4
): { analytical: number; numerical: number; absDiff: number } {
  const analyticRes = backpropSample(layers, input, target, lossType);
  const analytical =
    analyticRes.gradientCaches[layerIndex]?.dL_dW[outNeuron]?.[inIndex] ?? 0;

  const plusLayers = cloneMLP(layers);
  plusLayers[layerIndex].weights[outNeuron][inIndex] += epsilon;
  const predPlus = forwardSample(plusLayers, input).output[0] ?? 0;
  const lossPlus = LOSSES[lossType].compute(predPlus, target);

  const minusLayers = cloneMLP(layers);
  minusLayers[layerIndex].weights[outNeuron][inIndex] -= epsilon;
  const predMinus = forwardSample(minusLayers, input).output[0] ?? 0;
  const lossMinus = LOSSES[lossType].compute(predMinus, target);

  const numerical = (lossPlus - lossMinus) / (2 * epsilon);
  return {
    analytical,
    numerical,
    absDiff: Math.abs(analytical - numerical),
  };
}

export function applyBatchTrainingStep(
  layers: MLPLayer[],
  memory: OptimizerMemory,
  batch: DataPoint[],
  options: {
    learningRate: number;
    lossType: LossType;
    optimizer: 'sgd' | 'momentum' | 'adam';
    l2Decay?: number;
    gradClip?: number;
  }
): { batchLoss: number; gradNorm: number } {
  if (batch.length === 0) return { batchLoss: 0, gradNorm: 0 };
  const { learningRate, lossType, optimizer, l2Decay = 0, gradClip = 10 } = options;

  // Accumulate gradients across batch
  const accW = layers.map((l) => l.weights.map((row) => row.map(() => 0)));
  const accB = layers.map((l) => l.biases.map(() => 0));
  let totalLoss = 0;

  for (const pt of batch) {
    const bp = backpropSample(layers, pt.x, pt.y, lossType);
    totalLoss += bp.loss;
    for (let l = 0; l < layers.length; l++) {
      const gc = bp.gradientCaches[l];
      for (let i = 0; i < layers[l].outSize; i++) {
        accB[l][i] += gc.dL_db[i];
        for (let j = 0; j < layers[l].inSize; j++) {
          accW[l][i][j] += gc.dL_dW[i][j];
        }
      }
    }
  }

  const invN = 1 / batch.length;
  let normSq = 0;
  for (let l = 0; l < layers.length; l++) {
    for (let i = 0; i < layers[l].outSize; i++) {
      accB[l][i] *= invN;
      normSq += accB[l][i] * accB[l][i];
      for (let j = 0; j < layers[l].inSize; j++) {
        accW[l][i][j] = accW[l][i][j] * invN + l2Decay * layers[l].weights[i][j];
        normSq += accW[l][i][j] * accW[l][i][j];
      }
    }
  }

  const gradNorm = Math.sqrt(normSq);
  const clipScale = gradNorm > gradClip ? gradClip / gradNorm : 1;
  memory.step += 1;

  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;

  for (let l = 0; l < layers.length; l++) {
    for (let i = 0; i < layers[l].outSize; i++) {
      const gb = accB[l][i] * clipScale;
      if (optimizer === 'sgd') {
        layers[l].biases[i] -= learningRate * gb;
      } else if (optimizer === 'momentum') {
        memory.vb[l][i] = 0.9 * memory.vb[l][i] + gb;
        layers[l].biases[i] -= learningRate * memory.vb[l][i];
      } else {
        memory.mb[l][i] = beta1 * memory.mb[l][i] + (1 - beta1) * gb;
        memory.vb[l][i] = beta2 * memory.vb[l][i] + (1 - beta2) * gb * gb;
        const mHat = memory.mb[l][i] / (1 - Math.pow(beta1, memory.step));
        const vHat = memory.vb[l][i] / (1 - Math.pow(beta2, memory.step));
        layers[l].biases[i] -= (learningRate * mHat) / (Math.sqrt(vHat) + eps);
      }

      for (let j = 0; j < layers[l].inSize; j++) {
        const gw = accW[l][i][j] * clipScale;
        if (optimizer === 'sgd') {
          layers[l].weights[i][j] -= learningRate * gw;
        } else if (optimizer === 'momentum') {
          memory.vW[l][i][j] = 0.9 * memory.vW[l][i][j] + gw;
          layers[l].weights[i][j] -= learningRate * memory.vW[l][i][j];
        } else {
          memory.mW[l][i][j] = beta1 * memory.mW[l][i][j] + (1 - beta1) * gw;
          memory.vW[l][i][j] = beta2 * memory.vW[l][i][j] + (1 - beta2) * gw * gw;
          const mHat = memory.mW[l][i][j] / (1 - Math.pow(beta1, memory.step));
          const vHat = memory.vW[l][i][j] / (1 - Math.pow(beta2, memory.step));
          layers[l].weights[i][j] -= (learningRate * mHat) / (Math.sqrt(vHat) + eps);
        }
      }
    }
  }

  return {
    batchLoss: totalLoss * invN,
    gradNorm,
  };
}

export function evaluateDataset(
  layers: MLPLayer[],
  points: DataPoint[],
  lossType: LossType = 'mse'
): { trainLoss: number; valLoss: number; trainAcc: number; valAcc: number } {
  let trainLoss = 0;
  let valLoss = 0;
  let trainCorrect = 0;
  let valCorrect = 0;
  let trainCount = 0;
  let valCount = 0;

  for (const pt of points) {
    const pred = forwardSample(layers, pt.x).output[0] ?? 0;
    const loss = LOSSES[lossType].compute(pred, pt.y);
    const predLabel = pred >= 0.5 ? 1 : 0;
    if (pt.split === 'train') {
      trainLoss += loss;
      if (predLabel === pt.y) trainCorrect++;
      trainCount++;
    } else {
      valLoss += loss;
      if (predLabel === pt.y) valCorrect++;
      valCount++;
    }
  }

  return {
    trainLoss: trainCount ? trainLoss / trainCount : 0,
    valLoss: valCount ? valLoss / valCount : 0,
    trainAcc: trainCount ? trainCorrect / trainCount : 0,
    valAcc: valCount ? valCorrect / valCount : 0,
  };
}

export function generateDataset(
  id: DatasetId,
  count = 80,
  noise = 0.08,
  seed = 101
): DataPoint[] {
  const rng = createSeededRng(seed);
  const points: DataPoint[] = [];

  for (let i = 0; i < count; i++) {
    const split: 'train' | 'val' = i % 4 === 0 ? 'val' : 'train';
    let x1 = 0;
    let x2 = 0;
    let y = 0;

    if (id === 'linear') {
      x1 = rng() * 2 - 1;
      x2 = rng() * 2 - 1;
      const noisy = x1 + 0.8 * x2 + (rng() - 0.5) * noise * 3;
      y = noisy >= 0 ? 1 : 0;
    } else if (id === 'xor') {
      const qx = rng() > 0.5 ? 1 : -1;
      const qy = rng() > 0.5 ? 1 : -1;
      x1 = qx * (0.25 + rng() * 0.65) + gaussianRng(rng) * noise;
      x2 = qy * (0.25 + rng() * 0.65) + gaussianRng(rng) * noise;
      y = qx * qy > 0 ? 1 : 0;
    } else if (id === 'circle') {
      const isInner = i % 2 === 0;
      const r = isInner ? rng() * 0.48 : 0.62 + rng() * 0.35;
      const theta = rng() * Math.PI * 2;
      x1 = r * Math.cos(theta) + gaussianRng(rng) * noise;
      x2 = r * Math.sin(theta) + gaussianRng(rng) * noise;
      y = isInner ? 1 : 0;
    } else if (id === 'moons') {
      const isUpper = i % 2 === 0;
      const theta = rng() * Math.PI;
      if (isUpper) {
        x1 = Math.cos(theta) * 0.7 - 0.2 + gaussianRng(rng) * noise;
        x2 = Math.sin(theta) * 0.7 - 0.1 + gaussianRng(rng) * noise;
        y = 1;
      } else {
        x1 = 0.5 - Math.cos(theta) * 0.7 - 0.1 + gaussianRng(rng) * noise;
        x2 = 0.25 - Math.sin(theta) * 0.7 + gaussianRng(rng) * noise;
        y = 0;
      }
    } else {
      // Spiral
      const half = Math.floor(count / 2);
      const cls = i < half ? 0 : 1;
      const idx = i % half;
      const r = (idx / half) * 0.9;
      const t = (1.75 * idx) / half * 2 * Math.PI + (cls === 1 ? Math.PI : 0);
      x1 = r * Math.sin(t) + gaussianRng(rng) * noise * 0.5;
      x2 = r * Math.cos(t) + gaussianRng(rng) * noise * 0.5;
      y = cls;
    }

    points.push({
      x: [Math.max(-1.2, Math.min(1.2, x1)), Math.max(-1.2, Math.min(1.2, x2))],
      y,
      split,
    });
  }

  return points;
}

export interface LayerGradientFlowStat {
  layerIndex: number;
  weightGradNorm: number;
  biasGradNorm: number;
  meanLocalDeriv: number;
  maxAbsWeightGrad: number;
  status: 'healthy' | 'vanishing' | 'exploding';
}

export function computeGradientFlowStats(bp: BackpropResult): LayerGradientFlowStat[] {
  return bp.gradientCaches.map((gc) => {
    let wSq = 0;
    let maxAbsW = 0;
    for (const row of gc.dL_dW) {
      for (const v of row) {
        wSq += v * v;
        if (Math.abs(v) > maxAbsW) maxAbsW = Math.abs(v);
      }
    }
    let bSq = 0;
    for (const v of gc.dL_db) {
      bSq += v * v;
    }
    const weightGradNorm = Math.sqrt(wSq);
    const biasGradNorm = Math.sqrt(bSq);
    const meanLocalDeriv =
      gc.da_dz.length > 0
        ? gc.da_dz.reduce((acc, v) => acc + Math.abs(v), 0) / gc.da_dz.length
        : 0;

    let status: 'healthy' | 'vanishing' | 'exploding' = 'healthy';
    if (weightGradNorm < 1e-4 && biasGradNorm < 1e-4) {
      status = 'vanishing';
    } else if (weightGradNorm > 15 || maxAbsW > 10) {
      status = 'exploding';
    }

    return {
      layerIndex: gc.layerIndex,
      weightGradNorm,
      biasGradNorm,
      meanLocalDeriv,
      maxAbsWeightGrad: maxAbsW,
      status,
    };
  });
}

export interface FullNetworkGradCheckItem {
  layerIndex: number;
  outNeuron: number;
  inIndex: number;
  analytical: number;
  numerical: number;
  absDiff: number;
}

export function verifyAllLayerGradients(
  layers: MLPLayer[],
  input: number[],
  target: number,
  lossType: LossType,
  epsilon = 1e-4
): {
  maxAbsError: number;
  checkedWeights: number;
  passed: boolean;
  worstCheck: FullNetworkGradCheckItem | null;
} {
  let maxAbsError = 0;
  let checkedWeights = 0;
  let worstCheck: FullNetworkGradCheckItem | null = null;

  for (let l = 0; l < layers.length; l++) {
    for (let i = 0; i < layers[l].outSize; i++) {
      for (let j = 0; j < layers[l].inSize; j++) {
        const res = numericalGradientCheck(layers, input, target, lossType, l, i, j, epsilon);
        checkedWeights += 1;
        if (res.absDiff >= maxAbsError) {
          maxAbsError = res.absDiff;
          worstCheck = {
            layerIndex: l,
            outNeuron: i,
            inIndex: j,
            ...res,
          };
        }
      }
    }
  }

  return {
    maxAbsError,
    checkedWeights,
    passed: maxAbsError < 1e-4,
    worstCheck,
  };
}


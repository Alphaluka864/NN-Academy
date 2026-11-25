import { softmax } from './activations';

// 1. CNN Convolution Engine
export const CNN_KERNELS: Record<string, { name: string; kernel: number[][]; description: string }> = {
  sobel_x: {
    name: 'Vertical Edge (Sobel X)',
    kernel: [
      [-1, 0, 1],
      [-2, 0, 2],
      [-1, 0, 1],
    ],
    description: 'Responds strongly to vertical brightness transitions (left-to-right edges).',
  },
  sobel_y: {
    name: 'Horizontal Edge (Sobel Y)',
    kernel: [
      [-1, -2, -1],
      [0, 0, 0],
      [1, 2, 1],
    ],
    description: 'Responds strongly to horizontal edges (top-to-bottom intensity changes).',
  },
  laplacian: {
    name: 'Ridge / Corner Detector',
    kernel: [
      [0, -1, 0],
      [-1, 4, -1],
      [0, -1, 0],
    ],
    description: 'Highlights sharp points, corners, and high-frequency contours.',
  },
  box_blur: {
    name: 'Smoothing Blur (Average)',
    kernel: [
      [0.11, 0.11, 0.11],
      [0.11, 0.11, 0.11],
      [0.11, 0.11, 0.11],
    ],
    description: 'Low-pass filter suppressing pixel noise and smoothing local patches.',
  },
};

export const SAMPLE_IMAGE_GRIDS: Record<string, { name: string; grid: number[][] }> = {
  digit_7: {
    name: 'Digit 7 (8×8)',
    grid: [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0],
      [0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
  cross: {
    name: 'Geometric Plus (8×8)',
    grid: [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 1, 1, 0, 0, 0],
      [0, 0, 0, 1, 1, 0, 0, 0],
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 1, 1, 0, 0, 0],
      [0, 0, 0, 1, 1, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
  box: {
    name: 'Square Frame (8×8)',
    grid: [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 1, 0, 0, 0, 0, 1, 0],
      [0, 1, 0, 0, 0, 0, 1, 0],
      [0, 1, 0, 0, 0, 0, 1, 0],
      [0, 1, 0, 0, 0, 0, 1, 0],
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
};

export interface ConvResult {
  paddedGrid: number[][];
  featureMap: number[][];
  reluMap: number[][];
  pooledMap: number[][];
  outSize: number;
}

export function runConvolution2D(
  input: number[][],
  kernel: number[][],
  stride: number,
  padding: number
): ConvResult {
  const h = input.length;
  const w = input[0]?.length ?? 0;
  const kSize = kernel.length;

  const paddedH = h + 2 * padding;
  const paddedW = w + 2 * padding;
  const paddedGrid: number[][] = Array.from({ length: paddedH }, (_, r) =>
    Array.from({ length: paddedW }, (_, c) => {
      const srcR = r - padding;
      const srcC = c - padding;
      if (srcR >= 0 && srcR < h && srcC >= 0 && srcC < w) {
        return input[srcR][srcC];
      }
      return 0;
    })
  );

  const outH = Math.floor((paddedH - kSize) / stride) + 1;
  const outW = Math.floor((paddedW - kSize) / stride) + 1;
  const featureMap: number[][] = [];
  const reluMap: number[][] = [];

  for (let r = 0; r < outH; r++) {
    const fRow: number[] = [];
    const rRow: number[] = [];
    for (let c = 0; c < outW; c++) {
      let sum = 0;
      for (let kr = 0; kr < kSize; kr++) {
        for (let kc = 0; kc < kSize; kc++) {
          sum += paddedGrid[r * stride + kr][c * stride + kc] * kernel[kr][kc];
        }
      }
      fRow.push(sum);
      rRow.push(Math.max(0, sum));
    }
    featureMap.push(fRow);
    reluMap.push(rRow);
  }

  // 2x2 MaxPool stride 2
  const poolH = Math.max(1, Math.floor(outH / 2));
  const poolW = Math.max(1, Math.floor(outW / 2));
  const pooledMap: number[][] = [];
  for (let r = 0; r < poolH; r++) {
    const pRow: number[] = [];
    for (let c = 0; c < poolW; c++) {
      let maxVal = -Infinity;
      for (let dr = 0; dr < 2; dr++) {
        for (let dc = 0; dc < 2; dc++) {
          const rr = Math.min(outH - 1, r * 2 + dr);
          const cc = Math.min(outW - 1, c * 2 + dc);
          maxVal = Math.max(maxVal, reluMap[rr]?.[cc] ?? 0);
        }
      }
      pRow.push(maxVal === -Infinity ? 0 : maxVal);
    }
    pooledMap.push(pRow);
  }

  return { paddedGrid, featureMap, reluMap, pooledMap, outSize: outH };
}

export interface ReceptiveFieldCell {
  kr: number;
  kc: number;
  pixel: number;
  weight: number;
  product: number;
}

export function traceReceptiveField(
  paddedGrid: number[][],
  kernel: number[][],
  outRow: number,
  outCol: number,
  stride: number
): { cells: ReceptiveFieldCell[]; sum: number; relu: number } {
  const kSize = kernel.length;
  const cells: ReceptiveFieldCell[] = [];
  let sum = 0;

  for (let kr = 0; kr < kSize; kr++) {
    for (let kc = 0; kc < kSize; kc++) {
      const pixel = paddedGrid[outRow * stride + kr]?.[outCol * stride + kc] ?? 0;
      const weight = kernel[kr]?.[kc] ?? 0;
      const product = pixel * weight;
      sum += product;
      cells.push({ kr, kc, pixel, weight, product });
    }
  }

  return { cells, sum, relu: Math.max(0, sum) };
}

export function computeConv2DStats(conv: ConvResult, kSize = 3) {
  let minVal = Infinity;
  let maxVal = -Infinity;
  let positiveCount = 0;
  let totalCells = 0;

  for (const row of conv.featureMap) {
    for (const v of row) {
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
      if (v > 0) positiveCount += 1;
      totalCells += 1;
    }
  }

  return {
    featureMin: totalCells > 0 ? minVal : 0,
    featureMax: totalCells > 0 ? maxVal : 0,
    activeReLURatio: totalCells > 0 ? positiveCount / totalCells : 0,
    convMacs: totalCells * kSize * kSize,
  };
}

// 2. RNN Sequence Engine
export interface RnnStepState {
  t: number;
  token: string;
  x: number;
  prevH: number;
  preActivation: number;
  h: number;
  localDeriv: number; // 1 - tanh^2
  cumulativeGradFactor: number;
}

export function runRnnSequence(
  inputs: { token: string; value: number }[],
  wxh: number,
  whh: number,
  bias: number
): RnnStepState[] {
  let prevH = 0;
  const states: RnnStepState[] = [];

  for (let t = 0; t < inputs.length; t++) {
    const pre = wxh * inputs[t].value + whh * prevH + bias;
    const h = Math.tanh(pre);
    const localDeriv = 1 - h * h;
    states.push({
      t,
      token: inputs[t].token,
      x: inputs[t].value,
      prevH,
      preActivation: pre,
      h,
      localDeriv,
      cumulativeGradFactor: 1,
    });
    prevH = h;
  }

  // Compute backward gradient survival factor from final step back to step t
  let runningFactor = 1;
  for (let t = states.length - 1; t >= 0; t--) {
    states[t].cumulativeGradFactor = runningFactor;
    runningFactor = runningFactor * Math.abs(whh) * states[t].localDeriv;
  }

  return states;
}

export const RNN_SEQUENCE_PRESETS: Record<
  'signal_decay' | 'sentiment_flip' | 'long_horizon',
  { name: string; description: string; inputs: { token: string; value: number }[] }
> = {
  signal_decay: {
    name: 'Initial Signal Retention (5 steps)',
    description: 'Measures how strongly an early spike at t=0 survives to step t=4.',
    inputs: [
      { token: 't=0 (Signal)', value: 1.0 },
      { token: 't=1 (Noise)', value: 0.1 },
      { token: 't=2 (Noise)', value: -0.2 },
      { token: 't=3 (Noise)', value: 0.05 },
      { token: 't=4 (Query)', value: 0.3 },
    ],
  },
  sentiment_flip: {
    name: 'Context Negation ("not very good")',
    description: 'Early negation flips downstream positive sentiment tokens.',
    inputs: [
      { token: 'not (-1.0)', value: -1.0 },
      { token: 'very (+0.2)', value: 0.2 },
      { token: 'good (+0.9)', value: 0.9 },
      { token: 'at (0.0)', value: 0.0 },
      { token: 'all (+0.1)', value: 0.1 },
    ],
  },
  long_horizon: {
    name: '6-Step Memory Horizon',
    description: 'Longer unrolled chain illustrating exponential BPTT attenuation.',
    inputs: [
      { token: 't=0 (Cue)', value: 1.2 },
      { token: 't=1', value: 0.0 },
      { token: 't=2', value: 0.0 },
      { token: 't=3', value: 0.0 },
      { token: 't=4', value: 0.0 },
      { token: 't=5 (End)', value: 0.1 },
    ],
  },
};

export function computeRnnMemoryRetention(states: RnnStepState[], whh: number) {
  const first = states[0];
  const last = states[states.length - 1];
  const t0Sensitivity = first?.cumulativeGradFactor ?? 0;
  const finalHidden = last?.h ?? 0;
  const regime: 'vanishing' | 'balanced' | 'exploding' =
    t0Sensitivity < 0.08 || Math.abs(whh) < 0.65
      ? 'vanishing'
      : t0Sensitivity > 1.8 || Math.abs(whh) > 1.35
        ? 'exploding'
        : 'balanced';

  return {
    regime,
    t0Sensitivity,
    finalHidden,
    meanSaturation:
      states.length > 0
        ? states.reduce((acc, s) => acc + (1 - s.localDeriv), 0) / states.length
        : 0,
  };
}

// 3. Transformer Self-Attention Engine
export interface AttentionAnalysis {
  tokens: string[];
  embeddings: number[][]; // [T][4]
  Q: number[][];
  K: number[][];
  V: number[][];
  rawScores: number[][]; // QK^T / sqrt(d_k)
  attentionWeights: number[][]; // softmax rows
  outputs: number[][]; // attentionWeights * V
}

function hashTokenVector(token: string, index: number, headIndex: number): number[] {
  let hash = 2166136261;
  const normalized = token.toLowerCase();
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const base = [
    ((hash & 0xff) / 127.5 - 1) * 0.9,
    (((hash >> 8) & 0xff) / 127.5 - 1) * 0.9,
    (((hash >> 16) & 0xff) / 127.5 - 1) * 0.9,
    (((hash >> 24) & 0xff) / 127.5 - 1) * 0.9,
  ];
  // Add sinusoidal positional encoding + head perspective shift
  const posAngle = index / Math.pow(10, headIndex * 0.5 + 1);
  return [
    base[0] + Math.sin(posAngle) * 0.35,
    base[1] + Math.cos(posAngle) * 0.35,
    base[2] + (headIndex === 1 ? Math.sin(index * 0.9) * 0.45 : 0),
    base[3] + (headIndex === 2 ? (index % 2 === 0 ? 0.4 : -0.4) : 0),
  ];
}

export function runSelfAttention(
  sentence: string,
  causalMask: boolean,
  headIndex: number,
  temperature = 1.0,
  qWeightOverride?: number
): AttentionAnalysis {
  const rawTokens = sentence
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);
  const tokens = rawTokens.length > 0 ? rawTokens : ['Neural', 'networks', 'attend', 'context'];
  const dk = 4;
  const scale = Math.sqrt(dk) * Math.max(0.25, temperature);

  const embeddings = tokens.map((tok, idx) => hashTokenVector(tok, idx, headIndex));

  // Deterministic head projection matrices (or learner-adjusted W_Q scale)
  const defaultQScale = headIndex === 0 ? 1.2 : headIndex === 1 ? 0.9 : 1.4;
  const qScale =
    qWeightOverride !== undefined && Number.isFinite(qWeightOverride)
      ? qWeightOverride
      : defaultQScale;
  const kBias = headIndex === 1 ? 0.25 : 0;

  const Q = embeddings.map((e) => [e[0] * qScale, e[1] * qScale, e[2], e[3]]);
  const K = embeddings.map((e) => [e[0] + kBias, e[1] - kBias, e[2] * 1.1, e[3]]);
  const V = embeddings.map((e) => [e[0] * 0.8 + e[2] * 0.2, e[1], e[2], e[3] * 0.9]);

  const rawScores: number[][] = [];
  const attentionWeights: number[][] = [];

  for (let i = 0; i < tokens.length; i++) {
    const rowScores: number[] = [];
    const maskedLogits: number[] = [];
    for (let j = 0; j < tokens.length; j++) {
      let dot = 0;
      for (let d = 0; d < dk; d++) {
        dot += Q[i][d] * K[j][d];
      }
      const scaled = dot / scale;
      rowScores.push(scaled);
      if (causalMask && j > i) {
        maskedLogits.push(-1e9);
      } else {
        maskedLogits.push(scaled);
      }
    }
    rawScores.push(rowScores);
    attentionWeights.push(softmax(maskedLogits));
  }

  const outputs: number[][] = attentionWeights.map((weights) => {
    const out = [0, 0, 0, 0];
    for (let j = 0; j < tokens.length; j++) {
      for (let d = 0; d < dk; d++) {
        out[d] += weights[j] * V[j][d];
      }
    }
    return out;
  });

  return { tokens, embeddings, Q, K, V, rawScores, attentionWeights, outputs };
}

export interface QueryAttentionStat {
  queryIndex: number;
  queryToken: string;
  entropyBits: number;
  topKeyIndex: number;
  topKeyToken: string;
  topWeight: number;
}

export function computeAttentionHeadStats(attn: AttentionAnalysis): QueryAttentionStat[] {
  return attn.tokens.map((queryToken, i) => {
    const weights = attn.attentionWeights[i] ?? [];
    let entropyBits = 0;
    let topKeyIndex = 0;
    let topWeight = -1;

    weights.forEach((w, j) => {
      if (w > 1e-9) {
        entropyBits -= w * Math.log2(w);
      }
      if (w > topWeight) {
        topWeight = w;
        topKeyIndex = j;
      }
    });

    return {
      queryIndex: i,
      queryToken,
      entropyBits,
      topKeyIndex,
      topKeyToken: attn.tokens[topKeyIndex] ?? '',
      topWeight: Math.max(0, topWeight),
    };
  });
}

export function runMultiHeadAttention(
  sentence: string,
  causalMask: boolean,
  temperature = 1.0,
  numHeads = 3,
  qWeightOverride?: number
): AttentionAnalysis[] {
  return Array.from({ length: numHeads }, (_, h) =>
    runSelfAttention(sentence, causalMask, h, temperature, qWeightOverride)
  );
}

// 4. Systems & MLOps Engineering Calculator
export interface SystemsProfile {
  paramsMillions: number;
  flopsGiga: number;
  weightMemoryMB: number;
  activationMemoryMB: number;
  totalMemoryMB: number;
  estimatedLatencyMs: number;
  throughputSamplesPerSec: number;
  fitsBudget: boolean;
}

export function simulateSystemsProfile(config: {
  layers: number;
  hiddenWidth: number;
  seqLength: number;
  batchSize: number;
  precision: 'fp32' | 'fp16' | 'int8' | 'int4';
  pruningRatio: number; // 0..0.8
  loraRank: number; // 0 = full fine-tune, >0 = LoRA
  latencyBudgetMs: number;
}): SystemsProfile {
  const {
    layers,
    hiddenWidth,
    seqLength,
    batchSize,
    precision,
    pruningRatio,
    loraRank,
    latencyBudgetMs,
  } = config;

  const bytesPerParam =
    precision === 'fp32' ? 4 : precision === 'fp16' ? 2 : precision === 'int8' ? 1 : 0.5;
  const speedMultiplier =
    precision === 'fp32' ? 1 : precision === 'fp16' ? 2.1 : precision === 'int8' ? 3.4 : 4.6;

  // Approximate transformer/MLP parameter count: ~12 * L * d^2 for transformer block
  const rawParams = layers * (4 * hiddenWidth * hiddenWidth + 2 * hiddenWidth * (hiddenWidth * 2));
  const activeParams = rawParams * (1 - pruningRatio * 0.65);
  const paramsMillions = activeParams / 1e6;

  // MACs & FLOPs per batch
  const flopsGiga = (2 * activeParams * seqLength * batchSize) / 1e9;

  // Weight memory
  const weightMemoryMB = (activeParams * bytesPerParam) / (1024 * 1024);

  // Activation + optimizer state memory (LoRA dramatically reduces optimizer states)
  const gradMultiplier = loraRank > 0 ? 0.15 + (loraRank / hiddenWidth) * 0.5 : 2.0;
  const activationMemoryMB =
    ((batchSize * seqLength * hiddenWidth * layers * 4 * bytesPerParam) / (1024 * 1024)) +
    weightMemoryMB * gradMultiplier;

  const totalMemoryMB = weightMemoryMB + activationMemoryMB;

  // Realistic accelerator latency model (~950 GFLOP/s FP32 effective compute + 18 GB/s memory transfer)
  const computeMs = (flopsGiga / (950 * speedMultiplier)) * 1000;
  const memTransferMs = (weightMemoryMB / 18);
  const estimatedLatencyMs = computeMs + memTransferMs + 1.2;

  const throughputSamplesPerSec = (batchSize / estimatedLatencyMs) * 1000;

  return {
    paramsMillions,
    flopsGiga,
    weightMemoryMB,
    activationMemoryMB,
    totalMemoryMB,
    estimatedLatencyMs,
    throughputSamplesPerSec,
    fitsBudget: estimatedLatencyMs <= latencyBudgetMs,
  };
}

// 5. LSTM Cell Simulation Engine
export interface LstmStepState {
  step: number;
  inputToken: string;
  x: number;
  forgetGate: number; // f_t
  inputGate: number; // i_t
  candidateCell: number; // C~_t
  cellState: number; // C_t
  outputGate: number; // o_t
  hiddenState: number; // h_t
  memoryRetention: number; // % gradient flow preserved
}

export const LSTM_SEQUENCE_PRESETS: Record<string, { name: string; tokens: string[]; inputs: number[] }> = {
  sentence_1: {
    name: 'Long Dependency Sentence ("The cat ... sat")',
    tokens: ['The', 'stray', 'hungry', 'ginger', 'cat', 'finally', 'sat'],
    inputs: [0.2, 0.4, 0.7, 0.5, 0.9, 0.3, 0.8],
  },
  financial_stream: {
    name: 'Financial Price Stream (Volatile)',
    tokens: ['Open', 'Dip', 'Spike', 'Drop', 'Consol', 'Rally', 'Close'],
    inputs: [0.5, -0.8, 0.9, -0.6, 0.1, 0.7, 0.4],
  },
};

export function runLstmSequence(
  inputs: number[],
  inputTokens: string[],
  forgetBias = 1.0,
  inputWeight = 0.8,
  recurrentWeight = 0.7
): LstmStepState[] {
  let cPrev = 0;
  let hPrev = 0;
  const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
  const states: LstmStepState[] = [];

  for (let t = 0; t < inputs.length; t++) {
    const x = inputs[t];
    const token = inputTokens[t] || `t${t}`;
    
    const fZ = forgetBias + inputWeight * x + recurrentWeight * hPrev;
    const f = sigmoid(fZ);

    const iZ = -0.5 + inputWeight * x + recurrentWeight * hPrev;
    const i = sigmoid(iZ);

    const cCandZ = inputWeight * x + recurrentWeight * hPrev;
    const cCand = Math.tanh(cCandZ);

    const cellState = f * cPrev + i * cCand;

    const oZ = 0.2 + inputWeight * x + recurrentWeight * hPrev;
    const o = sigmoid(oZ);

    const hiddenState = o * Math.tanh(cellState);

    const retention = Math.min(100, Math.max(5, Math.round(f * 95)));

    states.push({
      step: t + 1,
      inputToken: token,
      x,
      forgetGate: f,
      inputGate: i,
      candidateCell: cCand,
      cellState,
      outputGate: o,
      hiddenState,
      memoryRetention: retention,
    });

    cPrev = cellState;
    hPrev = hiddenState;
  }

  return states;
}


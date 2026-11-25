import { ACTIVATIONS } from './activations';

// 1. GRU Sequence Cell Simulation
export interface GruStepOutput {
  t: number;
  x: number;
  prevH: number;
  zGate: number; // update gate
  rGate: number; // reset gate
  hCandidate: number;
  h: number;
}

export function runGruSequence(
  inputs: number[],
  wz = 0.8,
  wr = 0.7,
  wh = 0.9,
  biasZ = 0.2
): GruStepOutput[] {
  const sig = ACTIVATIONS.sigmoid.fn;
  let h = 0;
  const out: GruStepOutput[] = [];
  for (let t = 0; t < inputs.length; t++) {
    const x = inputs[t];
    const zGate = sig(wz * x + 0.6 * h + biasZ);
    const rGate = sig(wr * x + 0.5 * h);
    const hCandidate = Math.tanh(wh * x + 0.7 * (rGate * h));
    const nextH = (1 - zGate) * h + zGate * hCandidate;
    out.push({ t, x, prevH: h, zGate, rGate, hCandidate, h: nextH });
    h = nextH;
  }
  return out;
}

export function compareGruVsLstmParams(inputDim: number, hiddenDim: number): {
  gruParams: number;
  lstmParams: number;
  savingPct: number;
} {
  const gruParams = 3 * (hiddenDim * (inputDim + hiddenDim + 1));
  const lstmParams = 4 * (hiddenDim * (inputDim + hiddenDim + 1));
  const savingPct = ((lstmParams - gruParams) / lstmParams) * 100;
  return { gruParams, lstmParams, savingPct };
}

// 2. Graph Neural Network (GCN Normalized Message Passing)
export interface GnnResult {
  normAdj: number[][];
  hop1Features: number[][];
  hop2Features: number[][];
}

export function runGcnMessagePassing(
  adjacency: number[][],
  nodeFeatures: number[][],
  weightMatrix: number[][]
): GnnResult {
  const n = adjacency.length;
  const dIn = nodeFeatures[0]?.length ?? 1;
  const dOut = weightMatrix[0]?.length ?? 1;

  // A_hat = A + I
  const aHat: number[][] = adjacency.map((row, i) => row.map((v, j) => (i === j ? 1 : v > 0 ? 1 : 0)));
  const deg = aHat.map((row) => Math.max(1, row.reduce((a, b) => a + b, 0)));
  const invSqrtDeg = deg.map((d) => 1 / Math.sqrt(d));

  // D^-1/2 * A_hat * D^-1/2
  const normAdj = aHat.map((row, i) =>
    row.map((val, j) => val * invSqrtDeg[i] * invSqrtDeg[j])
  );

  const gcnLayer = (X: number[][], W: number[][]): number[][] => {
    // Propagate X_agg = normAdj * X
    const agg: number[][] = Array.from({ length: n }, () => Array(X[0].length).fill(0));
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < n; k++) {
        for (let f = 0; f < X[0].length; f++) {
          agg[i][f] += normAdj[i][k] * X[k][f];
        }
      }
    }
    // Linear transform + ReLU
    const out: number[][] = Array.from({ length: n }, () => Array(W[0].length).fill(0));
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < W[0].length; c++) {
        let sum = 0;
        for (let f = 0; f < X[0].length; f++) {
          sum += agg[i][f] * W[f][c];
        }
        out[i][c] = Math.max(0, sum);
      }
    }
    return out;
  };

  const hop1Features = gcnLayer(nodeFeatures, weightMatrix);
  // Second hop identity-width projection for multi-hop receptive field
  const w2: number[][] = Array.from({ length: dOut }, (_, r) =>
    Array.from({ length: dOut }, (__, c) => (r === c ? 0.9 : 0.15))
  );
  // Safeguard if weight matrix cols match dIn
  void dIn;
  const hop2Features = gcnLayer(hop1Features, w2);

  return { normAdj, hop1Features, hop2Features };
}

// 3. Autoencoder & Variational Autoencoder (VAE)
export interface VaeTraceResult {
  mu: number[];
  logVar: number[];
  sigma: number[];
  zLatent: number[];
  reconstructed: number[];
  reconMse: number;
  klDivergence: number;
  elboLoss: number;
}

export function runVaeForward(
  input: number[],
  klBeta: number,
  noiseEps: number[],
  compressionScale = 0.85
): VaeTraceResult {
  // Deterministic 4D -> 2D encoder
  const mu = [
    compressionScale * (0.65 * input[0] + 0.35 * input[1] - 0.1 * input[2]),
    compressionScale * (0.55 * input[2] + 0.45 * input[3] - 0.1 * input[0]),
  ];
  const logVar = [
    -0.5 + 0.3 * Math.tanh(input[0] - input[1]),
    -0.4 + 0.3 * Math.tanh(input[2] - input[3]),
  ];
  const sigma = logVar.map((lv) => Math.exp(0.5 * lv));
  const zLatent = mu.map((m, i) => m + sigma[i] * (noiseEps[i] ?? 0));

  // Decoder 2D -> 4D
  const reconstructed = [
    Math.tanh(1.1 * zLatent[0] + 0.2 * zLatent[1]),
    Math.tanh(0.8 * zLatent[0] - 0.15 * zLatent[1]),
    Math.tanh(0.2 * zLatent[0] + 1.1 * zLatent[1]),
    Math.tanh(-0.15 * zLatent[0] + 0.85 * zLatent[1]),
  ];

  const reconMse =
    reconstructed.reduce((acc, r, i) => acc + Math.pow(r - input[i], 2), 0) / input.length;

  // Exact closed-form KL: -0.5 * sum(1 + logVar - mu^2 - exp(logVar))
  const klDivergence =
    -0.5 *
    mu.reduce(
      (sum, m, i) => sum + (1 + logVar[i] - m * m - Math.exp(logVar[i])),
      0
    );

  const elboLoss = reconMse + klBeta * klDivergence;
  return { mu, logVar, sigma, zLatent, reconstructed, reconMse, klDivergence, elboLoss };
}

// 4. GAN Min-Max Game Dynamics
export interface GanStepPoint {
  step: number;
  genMean: number;
  genSpread: number;
  dRealScore: number;
  dFakeScore: number;
  dLoss: number;
  gLoss: number;
  modeCollapseRisk: boolean;
}

export function simulateGanTraining(
  targetMean: number,
  gLr: number,
  dLr: number,
  steps = 20
): GanStepPoint[] {
  let genMean = -1.2;
  let genSpread = 0.45;
  let dSlope = 0.8;
  const sig = ACTIVATIONS.sigmoid.fn;
  const trajectory: GanStepPoint[] = [];

  for (let s = 1; s <= steps; s++) {
    // Score real data near targetMean and fake data near genMean
    const dReal = sig(dSlope * (targetMean - 0.5 * (genMean + targetMean)) + 0.3);
    const dFake = sig(dSlope * (genMean - 0.5 * (genMean + targetMean)) - 0.3);

    const dLoss = -(Math.log(Math.max(1e-6, dReal)) + Math.log(Math.max(1e-6, 1 - dFake)));
    const gLoss = -Math.log(Math.max(1e-6, dFake));

    // Update D and G
    const dGrad = (targetMean - genMean) * 0.4;
    dSlope = Math.max(0.1, Math.min(3.2, dSlope + dLr * dGrad));

    const gGrad = targetMean - genMean;
    genMean = genMean + gLr * gGrad;
    genSpread = Math.max(0.08, genSpread + (gLr > dLr * 2.5 ? -0.025 : 0.015));

    const modeCollapseRisk = genSpread < 0.18 || dReal > 0.94;
    trajectory.push({
      step: s,
      genMean,
      genSpread,
      dRealScore: dReal,
      dFakeScore: dFake,
      dLoss,
      gLoss,
      modeCollapseRisk,
    });
  }
  return trajectory;
}

// 5. Diffusion Model (DDPM) Schedule & Denoising
export interface DiffusionStepState {
  t: number;
  betaT: number;
  alphaBarT: number;
  signalScale: number;
  noiseScale: number;
  snrDb: number;
  noisyX: number[];
}

export function simulateDiffusionSchedule(
  cleanSignal: number[],
  totalSteps: number,
  betaMax: number,
  schedule: 'linear' | 'cosine'
): DiffusionStepState[] {
  const fixedNoise = [0.62, -0.84, 0.41, -0.33];
  const betaMin = 0.0001;
  let alphaBar = 1.0;
  const states: DiffusionStepState[] = [];

  for (let t = 1; t <= totalSteps; t++) {
    const frac = t / totalSteps;
    let betaT: number;
    if (schedule === 'linear') {
      betaT = betaMin + frac * (betaMax - betaMin);
    } else {
      const f = Math.cos(((frac + 0.008) / 1.008) * (Math.PI / 2));
      const targetAlphaBar = Math.max(0.001, f * f);
      betaT = Math.min(0.99, Math.max(betaMin, 1 - targetAlphaBar / Math.max(0.001, alphaBar)));
    }
    alphaBar *= 1 - betaT;
    const signalScale = Math.sqrt(alphaBar);
    const noiseScale = Math.sqrt(Math.max(0, 1 - alphaBar));
    const snr = alphaBar / Math.max(1e-6, 1 - alphaBar);
    const snrDb = 10 * Math.log10(snr);
    const noisyX = cleanSignal.map(
      (v, idx) => signalScale * v + noiseScale * (fixedNoise[idx % fixedNoise.length] ?? 0.5)
    );
    states.push({ t, betaT, alphaBarT: alphaBar, signalScale, noiseScale, snrDb, noisyX });
  }
  return states;
}

// 6. Self-Supervised Contrastive Learning (InfoNCE / SimCLR)
export interface ContrastiveResult {
  posSimilarity: number;
  negSimilarities: number[];
  infoNceLoss: number;
  posProbability: number;
}

export function computeInfoNceLoss(
  positiveCosine: number,
  negativeCosines: number[],
  temperature: number
): ContrastiveResult {
  const safeTau = Math.max(0.05, temperature);
  const posLogit = positiveCosine / safeTau;
  const negLogits = negativeCosines.map((c) => c / safeTau);
  const maxLogit = Math.max(posLogit, ...negLogits);

  const expPos = Math.exp(posLogit - maxLogit);
  const expNegSum = negLogits.reduce((sum, l) => sum + Math.exp(l - maxLogit), 0);
  const denom = expPos + expNegSum;

  const posProbability = expPos / denom;
  const infoNceLoss = -Math.log(Math.max(1e-12, posProbability));

  return {
    posSimilarity: positiveCosine,
    negSimilarities: negativeCosines,
    infoNceLoss,
    posProbability,
  };
}

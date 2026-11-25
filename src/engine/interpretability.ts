import { ACTIVATIONS } from './activations';
import { LOSSES } from './losses';
import {
  MLPLayer,
  applyBatchTrainingStep,
  cloneMLP,
  createMLP,
  createOptimizerMemory,
  evaluateDataset,
  forwardSample,
  generateDataset,
} from './mlp';

// 1. Input-Gradient Saliency Attribution & Finite-Difference Verification
export interface InputAttributionReport {
  input: number[];
  prediction: number;
  analyticalGrad: number[];
  numericalGrad: number[];
  maxVerificationError: number;
  normalizedImportance: number[];
}

export function computeInputAttribution(
  layers: MLPLayer[],
  input: number[]
): InputAttributionReport {
  const fwd = forwardSample(layers, input);
  const prediction = fwd.output[0] ?? 0;

  // Backpropagate d(output)/d(input)
  let delta = [1.0];
  for (let l = layers.length - 1; l >= 0; l--) {
    const layer = layers[l];
    const cache = fwd.caches[l];
    const act = ACTIVATIONS[layer.activation];
    const dz = delta.map((d, i) => d * act.derivative(cache.z[i]));
    const prevDelta = new Array(layer.inSize).fill(0);
    for (let j = 0; j < layer.inSize; j++) {
      let sum = 0;
      for (let i = 0; i < layer.outSize; i++) {
        sum += layer.weights[i][j] * dz[i];
      }
      prevDelta[j] = sum;
    }
    delta = prevDelta;
  }

  const eps = 1e-4;
  const numericalGrad = input.map((_, idx) => {
    const plus = [...input];
    const minus = [...input];
    plus[idx] += eps;
    minus[idx] -= eps;
    const fPlus = forwardSample(layers, plus).output[0] ?? 0;
    const fMinus = forwardSample(layers, minus).output[0] ?? 0;
    return (fPlus - fMinus) / (2 * eps);
  });

  const maxVerificationError = Math.max(
    ...delta.map((g, idx) => Math.abs(g - numericalGrad[idx]))
  );
  const absSum = Math.max(1e-9, delta.reduce((s, v) => s + Math.abs(v), 0));
  const normalizedImportance = delta.map((v) => Math.abs(v) / absSum);

  return {
    input,
    prediction,
    analyticalGrad: delta,
    numericalGrad,
    maxVerificationError,
    normalizedImportance,
  };
}

// 2. FGSM Adversarial Perturbation & Defense Comparison
export interface AdversarialFgsmReport {
  cleanInput: number[];
  advInput: number[];
  cleanPred: number;
  advPred: number;
  target: number;
  gradLossWrtX: number[];
  perturbationDelta: number[];
  cleanFlip: boolean;
  defendedAdvPred: number;
  defendedFlip: boolean;
}

export function runFgsmAdversarialExperiment(
  epsilon: number,
  input: number[] = [0.65, -0.55],
  target = 1
): AdversarialFgsmReport {
  // Train a brittle ReLU model with low regularization vs robust L2-regularized smooth tanh model
  const data = generateDataset('moons', 84, 0.08, 42);
  const trainPts = data.filter((p) => p.split === 'train');

  const brittle = createMLP([2, 8, 8, 1], 'relu', 'sigmoid', 'he', 42);
  const bMem = createOptimizerMemory(brittle);
  for (let e = 0; e < 70; e++) {
    applyBatchTrainingStep(brittle, bMem, trainPts, {
      learningRate: 0.09,
      lossType: 'bce',
      optimizer: 'adam',
      l2Decay: 0,
    });
  }

  const robust = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 42);
  const rMem = createOptimizerMemory(robust);
  for (let e = 0; e < 70; e++) {
    applyBatchTrainingStep(robust, rMem, trainPts, {
      learningRate: 0.07,
      lossType: 'bce',
      optimizer: 'adam',
      l2Decay: 0.025,
    });
  }

  const cleanFwd = forwardSample(brittle, input);
  const cleanPred = cleanFwd.output[0] ?? 0;
  const dLoss_dy = LOSSES.bce.gradient(cleanPred, target);
  const attr = computeInputAttribution(brittle, input);
  const gradLossWrtX = attr.analyticalGrad.map((g) => dLoss_dy * g);

  const perturbationDelta = gradLossWrtX.map((g) => (g >= 0 ? epsilon : -epsilon));
  const advInput = input.map((v, i) => v + perturbationDelta[i]);

  const advPred = forwardSample(brittle, advInput).output[0] ?? 0;
  const cleanClass = cleanPred >= 0.5 ? 1 : 0;
  const advClass = advPred >= 0.5 ? 1 : 0;

  const defCleanPred = forwardSample(robust, input).output[0] ?? 0;
  const defendedAdvPred = forwardSample(robust, advInput).output[0] ?? 0;
  const defCleanClass = defCleanPred >= 0.5 ? 1 : 0;
  const defAdvClass = defendedAdvPred >= 0.5 ? 1 : 0;

  return {
    cleanInput: input,
    advInput,
    cleanPred,
    advPred,
    target,
    gradLossWrtX,
    perturbationDelta,
    cleanFlip: cleanClass !== advClass,
    defendedAdvPred,
    defendedFlip: defCleanClass !== defAdvClass,
  };
}

// 3. Hidden Neuron Representation & Dead / Saturated Diagnostics
export interface NeuronRepresentationHealth {
  layerIndex: number;
  neuronIndex: number;
  meanActivation: number;
  activeRatePct: number;
  status: 'healthy' | 'dead-relu' | 'saturated';
}

export function analyzeHiddenRepresentations(
  layers: MLPLayer[],
  dataset = generateDataset('moons', 60, 0.1, 42)
): NeuronRepresentationHealth[] {
  const report: NeuronRepresentationHealth[] = [];
  const sampleStats: Record<string, { sum: number; active: number; saturated: number }> = {};

  for (const pt of dataset) {
    const fwd = forwardSample(layers, pt.x);
    for (let l = 0; l < layers.length - 1; l++) {
      const actType = layers[l].activation;
      const acts = fwd.caches[l].a;
      const zs = fwd.caches[l].z;
      for (let n = 0; n < acts.length; n++) {
        const key = `${l}:${n}`;
        if (!sampleStats[key]) sampleStats[key] = { sum: 0, active: 0, saturated: 0 };
        sampleStats[key].sum += acts[n];
        if (Math.abs(acts[n]) > 1e-3) sampleStats[key].active += 1;
        if (Math.abs(ACTIVATIONS[actType].derivative(zs[n])) < 0.03) {
          sampleStats[key].saturated += 1;
        }
      }
    }
  }

  for (let l = 0; l < layers.length - 1; l++) {
    const actType = layers[l].activation;
    for (let n = 0; n < layers[l].outSize; n++) {
      const key = `${l}:${n}`;
      const st = sampleStats[key];
      const activeRatePct = (st.active / dataset.length) * 100;
      const satRate = st.saturated / dataset.length;
      const status: NeuronRepresentationHealth['status'] =
        actType === 'relu' && activeRatePct < 15
          ? 'dead-relu'
          : satRate > 0.75
            ? 'saturated'
            : 'healthy';
      report.push({
        layerIndex: l,
        neuronIndex: n,
        meanActivation: st.sum / dataset.length,
        activeRatePct,
        status,
      });
    }
  }
  return report;
}

// 4. Data Poisoning Attack & Trimmed-Loss Defense
export interface PoisoningDefenseReport {
  poisonFraction: number;
  cleanBaselineValAcc: number;
  poisonedValAcc: number;
  defendedValAcc: number;
  poisonedDropPct: number;
  recoveredGainPct: number;
}

export function runDataPoisoningExperiment(poisonFraction: number): PoisoningDefenseReport {
  const dataset = generateDataset('xor', 96, 0.08, 42);
  const trainPts = dataset.filter((p) => p.split === 'train');
  const valPts = dataset.filter((p) => p.split === 'val');

  // Clean baseline
  const cleanNet = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 42);
  const cMem = createOptimizerMemory(cleanNet);
  for (let e = 0; e < 70; e++) {
    applyBatchTrainingStep(cleanNet, cMem, trainPts, {
      learningRate: 0.08,
      lossType: 'bce',
      optimizer: 'adam',
      l2Decay: 0.004,
    });
  }
  const cleanBaselineValAcc = evaluateDataset(cleanNet, valPts, 'bce').valAcc;

  // Label-flip poisoning on fraction of training set
  const poisonCount = Math.floor(trainPts.length * poisonFraction);
  const poisonedTrain = trainPts.map((pt, idx) =>
    idx < poisonCount ? { ...pt, y: pt.y === 1 ? 0 : 1 } : pt
  );

  const poisonedNet = createMLP([2, 10, 10, 1], 'tanh', 'sigmoid', 'xavier', 42);
  const pMem = createOptimizerMemory(poisonedNet);
  for (let e = 0; e < 120; e++) {
    applyBatchTrainingStep(poisonedNet, pMem, poisonedTrain, {
      learningRate: 0.14,
      lossType: 'bce',
      optimizer: 'adam',
      l2Decay: 0,
    });
  }
  const poisonedValAcc = evaluateDataset(poisonedNet, valPts, 'bce').valAcc;

  // Defense: Robust warmup + class-stratified trimmed-loss outlier removal
  const defendedNet = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 42);
  const dMem = createOptimizerMemory(defendedNet);
  for (let e = 0; e < 35; e++) {
    applyBatchTrainingStep(defendedNet, dMem, poisonedTrain, {
      learningRate: 0.06,
      lossType: 'bce',
      optimizer: 'adam',
      l2Decay: 0.02,
    });
  }

  const trimFrac = Math.min(0.45, poisonFraction + 0.05);
  const keepPerClass = (label: number) => {
    const classScored = poisonedTrain
      .filter((pt) => pt.y === label)
      .map((pt) => {
        const pred = forwardSample(defendedNet, pt.x).output[0] ?? 0.5;
        return { pt, loss: LOSSES.bce.compute(pred, pt.y) };
      })
      .sort((a, b) => a.loss - b.loss);
    const keep = Math.max(6, Math.floor(classScored.length * (1 - trimFrac)));
    return classScored.slice(0, keep).map((s) => s.pt);
  };
  const trimmedTrain = [...keepPerClass(0), ...keepPerClass(1)];

  const finalDefended = cloneMLP(defendedNet);
  const fMem = createOptimizerMemory(finalDefended);
  for (let e = 0; e < 65; e++) {
    applyBatchTrainingStep(finalDefended, fMem, trimmedTrain, {
      learningRate: 0.08,
      lossType: 'bce',
      optimizer: 'adam',
      l2Decay: 0.004,
    });
  }
  const defendedValAcc = evaluateDataset(finalDefended, valPts, 'bce').valAcc;

  return {
    poisonFraction,
    cleanBaselineValAcc,
    poisonedValAcc,
    defendedValAcc,
    poisonedDropPct: (cleanBaselineValAcc - poisonedValAcc) * 100,
    recoveredGainPct: (defendedValAcc - poisonedValAcc) * 100,
  };
}

// 5. 2D Feature Representation & Decision Map Probe
export interface FeatureGridCell {
  x1: number;
  x2: number;
  outputProb: number;
  neuronAct: number;
}

export function computeHiddenFeatureGrid(
  layers: MLPLayer[],
  neuronIndex = 0
): FeatureGridCell[][] {
  const coords = [-1.05, -0.7, -0.35, 0.0, 0.35, 0.7, 1.05];
  return coords.map((x2) =>
    coords.map((x1) => {
      const fwd = forwardSample(layers, [x1, x2]);
      const hidden = fwd.caches[0]?.a ?? [];
      return {
        x1,
        x2,
        outputProb: fwd.output[0] ?? 0,
        neuronAct: hidden[neuronIndex % Math.max(1, hidden.length)] ?? 0,
      };
    })
  );
}

// 6. Black-Box Model Extraction Attack & Defense (Query Auditing / Perturbation Guard)
export type ExtractionDefenseMode = 'none' | 'label-only' | 'perturbation-guard';

export interface ModelExtractionReport {
  queryBudget: number;
  defenseMode: ExtractionDefenseMode;
  victimValAcc: number;
  surrogateValAcc: number;
  boundaryAgreementPct: number;
  extractionRisk: 'HIGH' | 'MODERATE' | 'CONTAINED';
}

export function runModelExtractionExperiment(
  queryBudget: number,
  defenseMode: ExtractionDefenseMode
): ModelExtractionReport {
  const dataset = generateDataset('xor', 96, 0.08, 42);
  const trainPts = dataset.filter((p) => p.split === 'train');
  const valPts = dataset.filter((p) => p.split === 'val');

  // Train private victim API model
  const victim = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 42);
  const vMem = createOptimizerMemory(victim);
  for (let e = 0; e < 75; e++) {
    applyBatchTrainingStep(victim, vMem, trainPts, {
      learningRate: 0.08,
      lossType: 'bce',
      optimizer: 'adam',
      l2Decay: 0.002,
    });
  }
  const victimValAcc = evaluateDataset(victim, valPts, 'bce').valAcc;

  // Attacker queries API with synthetic probes up to queryBudget
  const clampedQueries = Math.max(8, Math.min(72, Math.round(queryBudget)));
  const effectiveQueries =
    defenseMode === 'perturbation-guard'
      ? Math.max(4, Math.min(8, Math.floor(clampedQueries * 0.2))) // strict anomaly throttling
      : defenseMode === 'label-only'
        ? Math.max(6, Math.floor(clampedQueries * 0.75))
        : clampedQueries;

  const stolenPoints = trainPts.slice(0, effectiveQueries).map((pt, idx) => {
    const rawProb = forwardSample(victim, pt.x).output[0] ?? 0.5;
    let returnedTarget = rawProb;
    if (defenseMode === 'label-only') {
      returnedTarget = rawProb >= 0.5 ? 1.0 : 0.0;
    } else if (defenseMode === 'perturbation-guard') {
      // Honey-probe obfuscation + confidence flattening on flagged extraction sweep
      returnedTarget = idx % 2 === 0 ? 0.5 : 1.0 - (rawProb >= 0.5 ? 1.0 : 0.0);
    }
    return { x: pt.x, y: returnedTarget, split: 'train' as const };
  });

  // Train attacker surrogate on stolen query responses
  const surrogate = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 99);
  const sMem = createOptimizerMemory(surrogate);
  for (let e = 0; e < 65; e++) {
    applyBatchTrainingStep(surrogate, sMem, stolenPoints, {
      learningRate: 0.08,
      lossType: 'mse',
      optimizer: 'adam',
      l2Decay: 0.001,
    });
  }

  const surrogateValAcc = evaluateDataset(surrogate, valPts, 'bce').valAcc;
  let agreeHits = 0;
  for (const pt of valPts) {
    const vPred = (forwardSample(victim, pt.x).output[0] ?? 0) >= 0.5 ? 1 : 0;
    const sPred = (forwardSample(surrogate, pt.x).output[0] ?? 0) >= 0.5 ? 1 : 0;
    if (vPred === sPred) agreeHits++;
  }
  const boundaryAgreementPct = (agreeHits / Math.max(1, valPts.length)) * 100;
  const extractionRisk: ModelExtractionReport['extractionRisk'] =
    boundaryAgreementPct >= 82 ? 'HIGH' : boundaryAgreementPct >= 68 ? 'MODERATE' : 'CONTAINED';

  return {
    queryBudget: clampedQueries,
    defenseMode,
    victimValAcc,
    surrogateValAcc,
    boundaryAgreementPct,
    extractionRisk,
  };
}

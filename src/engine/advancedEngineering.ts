import {
  simulateSystemsProfile,
  SystemsProfile,
  runRnnSequence,
  runLstmSequence,
  runSelfAttention,
} from './architectures';
import {
  applyBatchTrainingStep,
  countParameters,
  createMLP,
  createOptimizerMemory,
  evaluateDataset,
  generateDataset,
  DatasetId,
} from './mlp';
import { ActivationType } from '../types/academy';

export type HardwareTargetId = 'edge-npu' | 't4-gpu' | 'a100-gpu';

export interface HardwareSpec {
  id: HardwareTargetId;
  name: string;
  peakTflopsFp16: number;
  bandwidthGBs: number;
  vramCapMB: number;
  baseOverheadMs: number;
}

export const HARDWARE_TARGETS: Record<HardwareTargetId, HardwareSpec> = {
  'edge-npu': {
    id: 'edge-npu',
    name: 'Edge NPU (INT4/INT8)',
    peakTflopsFp16: 18,
    bandwidthGBs: 24,
    vramCapMB: 512,
    baseOverheadMs: 1.2,
  },
  't4-gpu': {
    id: 't4-gpu',
    name: 'Cloud T4 GPU (16GB)',
    peakTflopsFp16: 65,
    bandwidthGBs: 300,
    vramCapMB: 16384,
    baseOverheadMs: 0.7,
  },
  'a100-gpu': {
    id: 'a100-gpu',
    name: 'A100 Tensor Core (40GB)',
    peakTflopsFp16: 312,
    bandwidthGBs: 1555,
    vramCapMB: 40960,
    baseOverheadMs: 0.4,
  },
};

export interface HardwareDeploymentReport {
  baseProfile: SystemsProfile;
  hardware: HardwareSpec;
  estimatedLatencyMs: number;
  throughputSamplesPerSec: number;
  fitsBudget: boolean;
  fitsVramCap: boolean;
  arithmeticIntensity: number; // FLOPs per byte moved
  ridgePoint: number; // hardware peak FLOPs / bandwidth
  bottleneck: 'memory-bound' | 'compute-bound';
  loraTrainablePct: number;
  fidelityRetentionPct: number;
  kvCacheMB: number;
  weightsMB: number;
  activationsAndOptMB: number;
}

export function analyzeHardwareDeployment(config: {
  hardwareId: HardwareTargetId;
  layers: number;
  hiddenWidth: number;
  seqLength: number;
  batchSize: number;
  precision: 'fp32' | 'fp16' | 'int8' | 'int4';
  pruningRatio: number;
  loraRank: number;
  latencyBudgetMs: number;
}): HardwareDeploymentReport {
  const hw = HARDWARE_TARGETS[config.hardwareId];
  const baseProfile = simulateSystemsProfile({
    layers: config.layers,
    hiddenWidth: config.hiddenWidth,
    seqLength: config.seqLength,
    batchSize: config.batchSize,
    precision: config.precision,
    pruningRatio: config.pruningRatio,
    loraRank: config.loraRank,
    latencyBudgetMs: config.latencyBudgetMs,
  });

  const precSpeedup =
    config.precision === 'fp32'
      ? 0.5
      : config.precision === 'fp16'
        ? 1.0
        : config.precision === 'int8'
          ? 1.85
          : 2.7;

  const effectiveTflops = hw.peakTflopsFp16 * precSpeedup;
  const computeMs =
    config.hardwareId === 'edge-npu'
      ? (baseProfile.flopsGiga / (950 * (config.precision === 'fp32' ? 1 : config.precision === 'fp16' ? 2.1 : config.precision === 'int8' ? 3.4 : 4.6))) * 1000
      : (baseProfile.flopsGiga / (effectiveTflops * 1000)) * 1000;

  // KV-cache for attention inference: 2 (K,V) * layers * batch * seq * d * bytesPerParam
  const bytesPerParam =
    config.precision === 'fp32' ? 4 : config.precision === 'fp16' ? 2 : config.precision === 'int8' ? 1 : 0.5;
  const kvCacheMB =
    (2 * config.layers * config.batchSize * config.seqLength * config.hiddenWidth * bytesPerParam) /
    (1024 * 1024);

  const memoryMovedMB = baseProfile.weightMemoryMB + kvCacheMB;
  const memTransferMs =
    config.hardwareId === 'edge-npu'
      ? baseProfile.weightMemoryMB / 18
      : memoryMovedMB / hw.bandwidthGBs;

  const estimatedLatencyMs = computeMs + memTransferMs + hw.baseOverheadMs;
  const throughputSamplesPerSec = (config.batchSize / Math.max(0.1, estimatedLatencyMs)) * 1000;

  // Roofline arithmetic intensity = FLOPs / Bytes transferred
  const totalBytesMoved = Math.max(1, memoryMovedMB * 1024 * 1024);
  const arithmeticIntensity = (baseProfile.flopsGiga * 1e9) / totalBytesMoved;
  const ridgePoint = (effectiveTflops * 1e12) / (hw.bandwidthGBs * 1e9);
  const bottleneck = arithmeticIntensity < ridgePoint ? 'memory-bound' : 'compute-bound';

  // LoRA trains 2 * r * d instead of d * d per adapted projection
  const loraTrainablePct =
    config.loraRank > 0
      ? Math.min(100, ((2 * config.loraRank) / Math.max(1, config.hiddenWidth)) * 100)
      : 100;

  // Quantization + pruning fidelity model
  const precDrop =
    config.precision === 'fp32'
      ? 0
      : config.precision === 'fp16'
        ? 0.08
        : config.precision === 'int8'
          ? 0.45
          : 1.35;
  const pruneDrop = Math.pow(config.pruningRatio, 1.8) * 6.5;
  const fidelityRetentionPct = Math.max(82, 100 - precDrop - pruneDrop);

  return {
    baseProfile,
    hardware: hw,
    estimatedLatencyMs,
    throughputSamplesPerSec,
    fitsBudget: estimatedLatencyMs <= config.latencyBudgetMs,
    fitsVramCap: baseProfile.totalMemoryMB + kvCacheMB <= hw.vramCapMB,
    arithmeticIntensity,
    ridgePoint,
    bottleneck,
    loraTrainablePct,
    fidelityRetentionPct,
    kvCacheMB,
    weightsMB: baseProfile.weightMemoryMB,
    activationsAndOptMB: baseProfile.activationMemoryMB,
  };
}

export interface CanarySimulationReport {
  bins: { label: string; trainPct: number; livePct: number }[];
  psi: number;
  klBits: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  baselineAccPct: number;
  canaryAccPct: number;
  accDropPct: number;
  routedCanaryPct: number;
  gateDecision: 'PROMOTE' | 'HOLD' | 'ROLLBACK';
  reasons: string[];
}

export function simulateProductionCanary(config: {
  driftSeverity: number; // 0..0.6
  conceptShift: number; // 0..0.4
  trafficRps: number; // 20..400
  batchWindowMs: number; // 1..15
  canarySharePct: number; // 5..50
  modelLatencyMs: number; // from hardware profiler
}): CanarySimulationReport {
  const baselineDist = [0.12, 0.28, 0.34, 0.18, 0.08];
  const labels = ['B1 (Low)', 'B2', 'B3 (Mid)', 'B4', 'B5 (Tail)'];

  const s = Math.max(0, Math.min(0.65, config.driftSeverity));
  const rawLive = [
    Math.max(0.02, baselineDist[0] - s * 0.14),
    Math.max(0.04, baselineDist[1] - s * 0.26),
    Math.max(0.08, baselineDist[2] - s * 0.12),
    Math.min(0.45, baselineDist[3] + s * 0.22),
    Math.min(0.6, baselineDist[4] + s * 0.3),
  ];
  const sumLive = rawLive.reduce((a, b) => a + b, 0);
  const liveDist = rawLive.map((v) => v / sumLive);

  let psi = 0;
  let klBits = 0;
  for (let i = 0; i < baselineDist.length; i++) {
    const e = Math.max(1e-6, baselineDist[i]);
    const a = Math.max(1e-6, liveDist[i]);
    psi += (a - e) * Math.log(a / e);
    klBits += a * Math.log2(a / e);
  }

  // Queueing & batching pressure model
  const capacityRps = Math.max(40, (1000 / Math.max(1, config.modelLatencyMs)) * 3.5);
  const utilization = Math.min(0.96, config.trafficRps / capacityRps);
  const queueDelayMs = (utilization / (1 - utilization)) * 2.4;
  const p50LatencyMs = config.modelLatencyMs + config.batchWindowMs * 0.4 + queueDelayMs * 0.5;
  const p95LatencyMs = p50LatencyMs * 1.28 + queueDelayMs * 0.9;
  const p99LatencyMs = p50LatencyMs * 1.48 + queueDelayMs * 1.6;

  // Covariate + Concept drift accuracy impact
  const baselineAccPct = 94.2;
  const accDropPct = Math.min(28, psi * 8.5 + config.conceptShift * 26);
  const canaryAccPct = Math.max(60, baselineAccPct - accDropPct);

  const reasons: string[] = [];
  if (psi > 0.25) reasons.push(`PSI ${psi.toFixed(3)} exceeds 0.250 critical threshold`);
  else if (psi > 0.15) reasons.push(`PSI ${psi.toFixed(3)} shows moderate input drift (> 0.150)`);

  if (p99LatencyMs > 20) reasons.push(`p99 latency ${p99LatencyMs.toFixed(1)}ms breaches 20.0ms SLA`);
  if (accDropPct > 4.0) reasons.push(`Canary accuracy dropped ${accDropPct.toFixed(1)}% vs baseline`);

  let gateDecision: 'PROMOTE' | 'HOLD' | 'ROLLBACK' = 'PROMOTE';
  if (psi > 0.25 || p99LatencyMs > 25 || accDropPct > 5.0) {
    gateDecision = 'ROLLBACK';
  } else if (psi > 0.15 || p99LatencyMs > 20 || accDropPct > 2.0) {
    gateDecision = 'HOLD';
  } else {
    reasons.push('PSI, p99 latency, and canary accuracy all within production guardrails');
  }

  return {
    bins: labels.map((label, i) => ({
      label,
      trainPct: baselineDist[i] * 100,
      livePct: liveDist[i] * 100,
    })),
    psi,
    klBits,
    p50LatencyMs,
    p95LatencyMs,
    p99LatencyMs,
    baselineAccPct,
    canaryAccPct,
    accDropPct,
    routedCanaryPct: gateDecision === 'ROLLBACK' ? 0 : config.canarySharePct,
    gateDecision,
    reasons,
  };
}

export function generateDeploymentArtifact(config: {
  hardwareId: HardwareTargetId;
  precision: 'fp32' | 'fp16' | 'int8' | 'int4';
  canarySharePct: number;
  p99LimitMs: number;
  psiLimit: number;
}): string {
  return `# deployment_manifest.yaml + FastAPI Canary Guard
service: neural-classifier-prod
artifact:
  format: onnx_quantized_${config.precision}
  target_hardware: ${config.hardwareId}
  schema_bundle: preprocess_scaler_v1.4.pkl
rollout:
  canary_traffic_pct: ${config.canarySharePct}
  auto_rollback_gates:
    p99_latency_ms_max: ${config.p99LimitMs.toFixed(1)}
    psi_drift_max: ${config.psiLimit.toFixed(2)}
    fallback_revision: stable-v1.4.0

# app/serve.py
@app.post("/v1/predict")
def predict(req: FeatureVector):
    assert len(req.features) == EXPECTED_DIM
    logits = ort_session.run(None, {"input": preprocess(req.features)})[0]
    telemetry.log_histogram(req.features)
    return {"prob": float(sigmoid(logits[0])), "precision": "${config.precision}"}

# Dockerfile (Isolated Non-Root Serving Container)
FROM python:3.11-slim
RUN useradd -m -u 10001 runner
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app/ ./app/
USER runner
EXPOSE 8080
CMD ["uvicorn", "app.serve:app", "--host", "0.0.0.0", "--port", "8080"]

# retraining_policy.yaml (Drift-Triggered Pipeline)
retraining_trigger:
  schedule_cron: "0 2 * * *"
  psi_breach_threshold: ${config.psiLimit.toFixed(2)}
  min_drift_window_minutes: 15
  action: "enqueue_retrain_job_and_stage_canary"`;
}

export interface MultiSeedGroupStats {
  name: string;
  params: number;
  meanValAcc: number;
  stdValAcc: number;
  meanValLoss: number;
  convergenceEpoch: number | null;
  meanCurve: number[];
  minCurve: number[];
  maxCurve: number[];
  seedAccs: number[];
}

export interface MultiSeedAblationReport {
  baseline: MultiSeedGroupStats;
  isolated: MultiSeedGroupStats | null;
  variant: MultiSeedGroupStats;
  pairedDeltaAccPct: number;
  cohensD: number;
  winsCount: number;
  totalSeeds: number;
  paramRatio: number;
  confoundedWarning: boolean;
  verdict: 'SUPPORTED' | 'INCONCLUSIVE' | 'REFUTED' | 'CONFOUNDED';
}

function runGroupAcrossSeeds(config: {
  name: string;
  datasetId: DatasetId;
  baseSeed: number;
  seedCount: number;
  epochs: number;
  act: ActivationType;
  opt: 'sgd' | 'adam';
  width: number;
  depth?: number;
  init?: 'xavier' | 'he';
}): MultiSeedGroupStats {
  const seedAccs: number[] = [];
  const seedLosses: number[] = [];
  const seedCurves: number[][] = [];
  const convEpochs: number[] = [];
  let params = 0;

  const hiddenDepth = Math.max(1, Math.min(4, config.depth ?? 2));
  const initMode = config.init ?? 'xavier';
  const layerSizes = [2, ...Array.from({ length: hiddenDepth }, () => config.width), 1];

  for (let s = 0; s < config.seedCount; s++) {
    const seed = config.baseSeed + s;
    const data = generateDataset(config.datasetId, 88, 0.08, seed);
    const trainPts = data.filter((p) => p.split === 'train');
    const net = createMLP(layerSizes, config.act, 'sigmoid', initMode, seed);
    params = countParameters(net).total;
    const mem = createOptimizerMemory(net);
    const curve: number[] = [];
    let firstConv: number | null = null;

    for (let ep = 0; ep < config.epochs; ep++) {
      applyBatchTrainingStep(net, mem, trainPts, {
        learningRate: config.opt === 'adam' ? 0.08 : 0.14,
        lossType: 'bce',
        optimizer: config.opt,
        l2Decay: 0.001,
      });
      const ev = evaluateDataset(net, data, 'bce');
      curve.push(ev.valLoss);
      if (firstConv === null && ev.valAcc >= 0.85) {
        firstConv = ep + 1;
      }
    }

    const finalEv = evaluateDataset(net, data, 'bce');
    seedAccs.push(finalEv.valAcc);
    seedLosses.push(finalEv.valLoss);
    seedCurves.push(curve);
    if (firstConv !== null) convEpochs.push(firstConv);
  }

  const meanValAcc = seedAccs.reduce((a, b) => a + b, 0) / seedAccs.length;
  const varianceAcc =
    seedAccs.reduce((acc, a) => acc + (a - meanValAcc) ** 2, 0) / Math.max(1, seedAccs.length);
  const stdValAcc = Math.sqrt(varianceAcc);
  const meanValLoss = seedLosses.reduce((a, b) => a + b, 0) / seedLosses.length;

  const meanCurve: number[] = [];
  const minCurve: number[] = [];
  const maxCurve: number[] = [];
  for (let ep = 0; ep < config.epochs; ep++) {
    const vals = seedCurves.map((c) => c[ep] ?? 0);
    meanCurve.push(vals.reduce((a, b) => a + b, 0) / vals.length);
    minCurve.push(Math.min(...vals));
    maxCurve.push(Math.max(...vals));
  }

  const convergenceEpoch =
    convEpochs.length > 0
      ? Math.round(convEpochs.reduce((a, b) => a + b, 0) / convEpochs.length)
      : null;

  return {
    name: config.name,
    params,
    meanValAcc,
    stdValAcc,
    meanValLoss,
    convergenceEpoch,
    meanCurve,
    minCurve,
    maxCurve,
    seedAccs,
  };
}

export function runMultiSeedAblation(config: {
  datasetId: DatasetId;
  baseSeed: number;
  seedCount: number;
  epochs: number;
  baseAct: ActivationType;
  baseOpt: 'sgd' | 'adam';
  baseWidth: number;
  baseDepth?: number;
  baseInit?: 'xavier' | 'he';
  varAct: ActivationType;
  varOpt: 'sgd' | 'adam';
  varWidth: number;
  varDepth?: number;
  varInit?: 'xavier' | 'he';
}): MultiSeedAblationReport {
  const clampedSeeds = Math.max(1, Math.min(5, config.seedCount));
  const clampedEpochs = Math.max(5, Math.min(100, config.epochs));
  const safeBaseWidth = Math.max(2, Math.min(14, config.baseWidth));
  const safeVarWidth = Math.max(2, Math.min(14, config.varWidth));
  const safeBaseDepth = Math.max(1, Math.min(4, config.baseDepth ?? 2));
  const safeVarDepth = Math.max(1, Math.min(4, config.varDepth ?? 2));
  const safeBaseInit = config.baseInit ?? 'xavier';
  const safeVarInit = config.varInit ?? 'xavier';

  const baseDesc = `${config.baseAct}, ${config.baseOpt.toUpperCase()}, d=${safeBaseDepth}×w=${safeBaseWidth}`;
  const varDesc = `${config.varAct}, ${config.varOpt.toUpperCase()}, d=${safeVarDepth}×w=${safeVarWidth}`;

  const baseline = runGroupAcrossSeeds({
    name: `Baseline (${baseDesc})`,
    datasetId: config.datasetId,
    baseSeed: config.baseSeed,
    seedCount: clampedSeeds,
    epochs: clampedEpochs,
    act: config.baseAct,
    opt: config.baseOpt,
    width: safeBaseWidth,
    depth: safeBaseDepth,
    init: safeBaseInit,
  });

  // If multiple factors changed (e.g. activation AND optimizer), isolate activation-only first
  const factorChanges =
    (config.baseAct !== config.varAct ? 1 : 0) +
    (config.baseOpt !== config.varOpt ? 1 : 0) +
    (safeBaseWidth !== safeVarWidth ? 1 : 0) +
    (safeBaseDepth !== safeVarDepth ? 1 : 0) +
    (safeBaseInit !== safeVarInit ? 1 : 0);

  const isolated =
    factorChanges >= 2 && config.baseAct !== config.varAct
      ? runGroupAcrossSeeds({
          name: `Isolated (${config.varAct} only, ${config.baseOpt.toUpperCase()}, d=${safeBaseDepth}×w=${safeBaseWidth})`,
          datasetId: config.datasetId,
          baseSeed: config.baseSeed,
          seedCount: clampedSeeds,
          epochs: clampedEpochs,
          act: config.varAct,
          opt: config.baseOpt,
          width: safeBaseWidth,
          depth: safeBaseDepth,
          init: safeBaseInit,
        })
      : null;

  const variant = runGroupAcrossSeeds({
    name: `Variant (${varDesc})`,
    datasetId: config.datasetId,
    baseSeed: config.baseSeed,
    seedCount: clampedSeeds,
    epochs: clampedEpochs,
    act: config.varAct,
    opt: config.varOpt,
    width: safeVarWidth,
    depth: safeVarDepth,
    init: safeVarInit,
  });

  const pairedDiffs = variant.seedAccs.map((v, i) => v - baseline.seedAccs[i]);
  const meanDiff = pairedDiffs.reduce((a, b) => a + b, 0) / pairedDiffs.length;
  const stdDiff = Math.sqrt(
    pairedDiffs.reduce((acc, d) => acc + (d - meanDiff) ** 2, 0) / Math.max(1, pairedDiffs.length)
  );

  const pairedDeltaAccPct = meanDiff * 100;
  const pooledStd = Math.sqrt((baseline.stdValAcc ** 2 + variant.stdValAcc ** 2) / 2);
  const cohensD =
    stdDiff > 1e-6
      ? meanDiff / stdDiff
      : pooledStd > 1e-6
        ? meanDiff / pooledStd
        : meanDiff > 0.02
          ? 2.0
          : 0;
  const winsCount = pairedDiffs.filter((d) => d > 0.01).length;

  const paramRatio = variant.params / Math.max(1, baseline.params);
  const confoundedWarning = paramRatio > 1.35 || paramRatio < 0.74;

  let verdict: MultiSeedAblationReport['verdict'] = 'INCONCLUSIVE';
  if (confoundedWarning) {
    verdict = 'CONFOUNDED';
  } else if (pairedDeltaAccPct >= 5 && winsCount >= Math.ceil(clampedSeeds * 0.6)) {
    verdict = 'SUPPORTED';
  } else if (pairedDeltaAccPct < -2) {
    verdict = 'REFUTED';
  }

  return {
    baseline,
    isolated,
    variant,
    pairedDeltaAccPct,
    cohensD,
    winsCount,
    totalSeeds: clampedSeeds,
    paramRatio,
    confoundedWarning,
    verdict,
  };
}

export interface ResearchPreset {
  id: string;
  label: string;
  datasetId: DatasetId;
  hypothesis: string;
  baseAct: ActivationType;
  baseOpt: 'sgd' | 'adam';
  baseWidth: number;
  baseDepth?: number;
  baseInit?: 'xavier' | 'he';
  varAct: ActivationType;
  varOpt: 'sgd' | 'adam';
  varWidth: number;
  varDepth?: number;
  varInit?: 'xavier' | 'he';
}

export const RESEARCH_PRESETS: ResearchPreset[] = [
  {
    id: 'vanishing-cure',
    label: 'Sigmoid vs Tanh + Adam',
    datasetId: 'circle',
    hypothesis:
      'Replacing Sigmoid with Tanh and switching from SGD to Adam across matched seeds eliminates gradient saturation and raises Circle validation accuracy by ≥ 15%.',
    baseAct: 'sigmoid',
    baseOpt: 'sgd',
    baseWidth: 5,
    baseDepth: 2,
    baseInit: 'xavier',
    varAct: 'tanh',
    varOpt: 'adam',
    varWidth: 5,
    varDepth: 2,
    varInit: 'xavier',
  },
  {
    id: 'shallow-vs-deep',
    label: 'Shallow Wide vs Deep Narrow',
    datasetId: 'spiral',
    hypothesis:
      'At roughly matched parameter parity (~50–65 params), a 3-layer narrow architecture [2,5,5,5,1] composes hierarchical spiral boundaries better than a single wide layer [2,12,1].',
    baseAct: 'tanh',
    baseOpt: 'adam',
    baseWidth: 12,
    baseDepth: 1,
    baseInit: 'xavier',
    varAct: 'tanh',
    varOpt: 'adam',
    varWidth: 5,
    varDepth: 3,
    varInit: 'xavier',
  },
  {
    id: 'relu-he-init',
    label: 'Xavier vs He (Deep ReLU)',
    datasetId: 'moons',
    hypothesis:
      'In a 4-layer ReLU network, He initialization preserves forward/backward activation variance better than Xavier, accelerating convergence and preventing dead neurons.',
    baseAct: 'relu',
    baseOpt: 'sgd',
    baseWidth: 5,
    baseDepth: 4,
    baseInit: 'xavier',
    varAct: 'relu',
    varOpt: 'sgd',
    varWidth: 5,
    varDepth: 4,
    varInit: 'he',
  },
  {
    id: 'optimizer-conditioning',
    label: 'Adam vs SGD (Matched Tanh)',
    datasetId: 'spiral',
    hypothesis:
      'Holding architecture fixed at [2, 6, 6, 1] Tanh, adaptive per-parameter scaling (Adam) accelerates Spiral boundary convergence over plain SGD.',
    baseAct: 'tanh',
    baseOpt: 'sgd',
    baseWidth: 6,
    baseDepth: 2,
    baseInit: 'xavier',
    varAct: 'tanh',
    varOpt: 'adam',
    varWidth: 6,
    varDepth: 2,
    varInit: 'xavier',
  },
  {
    id: 'confounded-width',
    label: 'Capacity Confound Trap',
    datasetId: 'xor',
    hypothesis:
      'Testing whether increasing hidden width from 2 to 8 units breaks parameter-parity controls and invalidates clean algorithmic attribution.',
    baseAct: 'tanh',
    baseOpt: 'adam',
    baseWidth: 2,
    baseDepth: 2,
    baseInit: 'xavier',
    varAct: 'tanh',
    varOpt: 'adam',
    varWidth: 8,
    varDepth: 2,
    varInit: 'xavier',
  },
];

// Sequence Architecture Comparison Benchmark (Vanilla RNN vs LSTM vs Self-Attention)
export interface SequenceHorizonPoint {
  horizon: number;
  rnnRetentionPct: number;
  lstmRetentionPct: number;
  attentionRetentionPct: number;
  rnnPathLength: number;
  lstmPathLength: number;
  attentionPathLength: number;
  attentionCrossEntropyBits: number;
}

export interface SequenceArchitectureComparisonReport {
  whh: number;
  forgetBias: number;
  temperature: number;
  points: SequenceHorizonPoint[];
  summaryWinner: 'RNN' | 'LSTM' | 'Transformer';
  rnnFinalRetentionPct: number;
  lstmFinalRetentionPct: number;
  attentionFinalRetentionPct: number;
}

export function runSequenceArchitectureComparison(config: {
  whh: number;
  forgetBias: number;
  temperature?: number;
  horizons?: number[];
}): SequenceArchitectureComparisonReport {
  const horizons = config.horizons ?? [4, 8, 12, 16, 20];
  const temperature = config.temperature ?? 1.0;

  const baseTokens = [
    'Cue', 'token', 'carries', 'early', 'signal', 'across', 'many', 'noisy',
    'steps', 'until', 'final', 'query', 'reads', 'long', 'context', 'history',
    'without', 'losing', 'meaning', 'end',
  ];

  const points: SequenceHorizonPoint[] = horizons.map((T) => {
    const seqInputs = Array.from({ length: T }, (_, i) => ({
      token: baseTokens[i % baseTokens.length],
      value: i === 0 ? 1.0 : i === T - 1 ? 0.5 : ((i % 3) - 1) * 0.15,
    }));

    const rnnStates = runRnnSequence(seqInputs, 0.9, config.whh, 0.0);
    const rawRnnGrad = rnnStates[0]?.cumulativeGradFactor ?? 0;
    // Retention is clipped to [0, 100]% unless exploding (>1.5 means unstable explosion, capped & flagged)
    const rnnRetentionPct = Math.min(100, Math.max(0, Math.round(Math.min(1.0, rawRnnGrad) * 100)));

    const lstmStates = runLstmSequence(
      seqInputs.map((s) => s.value),
      seqInputs.map((s) => s.token),
      config.forgetBias,
      0.8,
      0.7
    );
    // Cumulative multiplicative cell-highway survival across T-1 forget gates
    let cellSurvival = 1.0;
    for (let i = 1; i < lstmStates.length; i++) {
      cellSurvival *= lstmStates[i].forgetGate;
    }
    const lstmRetentionPct = Math.min(100, Math.max(1, Math.round(cellSurvival * 100)));

    // Transformer self-attention has O(1) direct pairwise path from final query to initial key
    const sentence = seqInputs.map((s) => s.token).join(' ');
    const attn = runSelfAttention(sentence, true, 0, temperature);
    const lastRow = attn.attentionWeights[attn.attentionWeights.length - 1] ?? [1];
    // Entropy measure & direct O(1) gradient path preservation (100% direct dot-product path)
    let entropy = 0;
    for (const p of lastRow) {
      if (p > 1e-9) entropy -= p * Math.log2(p);
    }
    const attentionRetentionPct = 100; // Direct O(1) gradient highway between any two tokens

    return {
      horizon: T,
      rnnRetentionPct,
      lstmRetentionPct,
      attentionRetentionPct,
      rnnPathLength: T,
      lstmPathLength: T,
      attentionPathLength: 1,
      attentionCrossEntropyBits: entropy,
    };
  });

  const lastPt = points[points.length - 1];
  const summaryWinner: 'RNN' | 'LSTM' | 'Transformer' =
    lastPt.attentionRetentionPct > lastPt.lstmRetentionPct + 5
      ? 'Transformer'
      : lastPt.lstmRetentionPct > lastPt.rnnRetentionPct + 5
        ? 'LSTM'
        : 'RNN';

  return {
    whh: config.whh,
    forgetBias: config.forgetBias,
    temperature,
    points,
    summaryWinner,
    rnnFinalRetentionPct: lastPt?.rnnRetentionPct ?? 0,
    lstmFinalRetentionPct: lastPt?.lstmRetentionPct ?? 0,
    attentionFinalRetentionPct: lastPt?.attentionRetentionPct ?? 100,
  };
}

export interface ConclusionDefenseEvaluation {
  score: number;
  passed: boolean;
  checklist: { criterion: string; met: boolean; detail: string }[];
}

export function evaluateConclusionDefense(params: {
  conclusionText: string;
  verdict: 'SUPPORTED' | 'INCONCLUSIVE' | 'REFUTED' | 'CONFOUNDED' | 'VERIFIED';
  confoundedWarning?: boolean;
  expectedMetricsTokens?: string[];
}): ConclusionDefenseEvaluation {
  const text = params.conclusionText.trim();
  const lower = text.toLowerCase();

  const hasSubstance = text.length >= 45;
  const citesNumbers = /\d+(\.\d+)?\s*(%|ms|mb|gflop|x|×|bits)?/i.test(text);
  const mentionsMechanism =
    /(gradient|saturation|variance|capacity|parameter|parity|forget|gate|attention|path|epoch|loss|overfit|converg|bandwidth|latency|entropy|seed|delta|cohen)/i.test(
      lower
    );

  let verdictAligned = true;
  let verdictDetail = `Accurately aligns conclusion with empirical verdict (${params.verdict}).`;

  if (params.verdict === 'CONFOUNDED' || params.confoundedWarning) {
    const acknowledgesConfound = /(confound|parity|parameter|capacity|unfair|budget|width)/i.test(lower);
    verdictAligned = acknowledgesConfound;
    verdictDetail = acknowledgesConfound
      ? 'Correctly identifies parameter-capacity confounding before attributing algorithmic superiority.'
      : 'Experiment is CONFOUNDED by unmatched parameter counts—explicitly address capacity/parameter parity in your defense.';
  } else if (params.verdict === 'REFUTED') {
    const acknowledgesRefutation = /(refut|worse|drop|degrad|fail|did not improve|negative|lower)/i.test(lower);
    verdictAligned = acknowledgesRefutation;
    verdictDetail = acknowledgesRefutation
      ? 'Honesty in science: correctly acknowledges that evidence refuted the hypothesis.'
      : 'Measured evidence refuted the hypothesis—explain why the variant underperformed rather than claiming improvement.';
  } else if (params.verdict === 'INCONCLUSIVE') {
    const acknowledgesInconclusive = /(inconclusive|marginal|variance|small|not significant|similar|no clear)/i.test(lower);
    verdictAligned = acknowledgesInconclusive;
    verdictDetail = acknowledgesInconclusive
      ? 'Correctly notes that the observed difference was inconclusive or within seed noise.'
      : 'Results were INCONCLUSIVE—avoid overclaiming causal superiority without clear cross-seed margin.';
  } else {
    const acknowledgesSupport = /(improv|gain|support|higher|better|retain|preserv|outperform|faster|reduc)/i.test(lower);
    verdictAligned = acknowledgesSupport;
    verdictDetail = acknowledgesSupport
      ? 'Correctly defends the supported result using measured outcome direction.'
      : 'State clearly whether the hypothesis was supported and connect it to the observed metric improvements.';
  }

  const checklist = [
    {
      criterion: 'Complete Analytical Statement',
      met: hasSubstance,
      detail: hasSubstance
        ? 'Provides a full engineering defense (>= 45 characters).'
        : 'Write at least 1–2 complete sentences defending your conclusion.',
    },
    {
      criterion: 'Cites Quantitative Measured Evidence',
      met: citesNumbers,
      detail: citesNumbers
        ? 'References numerical measurements (percentages, deltas, counts, or ratios).'
        : 'Cite at least one concrete measured number from your experiment (e.g., accuracy %, Δ, Cohen’s d, retention %, or param count).',
    },
    {
      criterion: 'Explains Underlying Mechanism',
      met: mentionsMechanism,
      detail: mentionsMechanism
        ? 'Connects measured numbers to underlying neural network mechanics.'
        : 'Explain WHY the result occurred mechanistically (e.g., gradient flow, saturation, parameter parity, path length, or forget gates).',
    },
    {
      criterion: 'Respects Empirical Verdict & Controls',
      met: verdictAligned,
      detail: verdictDetail,
    },
  ];

  const metCount = checklist.filter((c) => c.met).length;
  const score = Math.round((metCount / checklist.length) * 100);
  return {
    score,
    passed: score >= 75,
    checklist,
  };
}


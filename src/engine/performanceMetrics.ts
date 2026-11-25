import {
  ActivationType,
  ArchitectureLayerSummary,
  LabId,
  SimulationSnapshot,
} from '../types/academy';
import { MLPLayer } from './mlp';
import { ArchitectureLayerSpec } from './executionDebugger';

export type PrecisionFormat = 'fp32' | 'fp16' | 'int8';

export type PerformanceLayerInput = ArchitectureLayerSummary;

export interface ArchitectureConnectionEdge {
  fromLayer?: number;
  toLayer?: number;
  active?: boolean;
}

export interface ArchitectureGraphObjectInput {
  layers:
    | number[]
    | PerformanceLayerInput[]
    | Array<{
        id?: string;
        label?: string;
        inFeatures?: number;
        outFeatures?: number;
        neurons?: number;
        activation?: ActivationType;
        residual?: boolean;
        dropoutRate?: number;
        connections?: number;
      }>;
  connections?: number | ArchitectureConnectionEdge[];
  defaultActivation?: ActivationType;
  outputActivation?: ActivationType;
  label?: string;
}

export type ArchitectureInput =
  | PerformanceLayerInput[]
  | MLPLayer[]
  | ArchitectureLayerSpec[]
  | ArchitectureGraphObjectInput
  | string;

export interface ParsedArchitectureResult {
  layers: PerformanceLayerInput[];
  topologyLabel: string;
  inputNeurons: number;
  hiddenNeurons: number;
  outputNeurons: number;
  totalNeurons: number;
  totalConnections: number;
  layerCount: number;
}

export interface LayerPerformanceBreakdown {
  id: string;
  label: string;
  inFeatures: number;
  outFeatures: number;
  connections: number;
  activation: ActivationType;
  weightParams: number;
  biasParams: number;
  totalParams: number;
  paramSharePct: number;
  macsPerSample: number;
  linearFlopsPerSample: number;
  activationFlopsPerSample: number;
  totalFlopsPerSample: number;
  totalFlopsBatch: number;
  flopSharePct: number;
  activationElementsBatch: number;
  activationBytesBatch: number;
  activationSharePct: number;
}

export interface ArchitecturePerformanceSummary {
  estimationMethod: 'THEORETICAL ESTIMATE';
  topologyLabel: string;
  batchSize: number;
  precision: PrecisionFormat;
  bytesPerElement: number;
  inputFeatures: number;
  outputFeatures: number;
  layerCount: number;
  totalNeurons: number;
  totalConnections: number;
  totalWeights: number;
  totalBiases: number;
  totalParameters: number;
  parameterMemoryBytes: number;
  totalMacsPerSample: number;
  forwardFlopsPerSample: number;
  forwardFlopsBatch: number;
  trainingStepFlopsBatch: number;
  inputTensorBytesBatch: number;
  activationMemoryBytes: number;
  gradientMemoryBytes: number;
  adamStateMemoryBytes: number;
  totalTrainingMemoryBytes: number;
  arithmeticIntensityFlopsPerByte: number;
  layers: LayerPerformanceBreakdown[];
}

export function getBytesPerElement(precision: PrecisionFormat): number {
  if (precision === 'int8') return 1;
  if (precision === 'fp16') return 2;
  return 4;
}

/**
 * Approximate scalar elementary operations per activation output element.
 * ReLU/LeakyReLU/Step: comparison (1); Sigmoid: neg+exp+add+div (4);
 * Tanh: 5; ELU: 3; GELU: ~8 ops; Linear: 0.
 */
export function getActivationOpCost(activation: ActivationType): number {
  switch (activation) {
    case 'linear':
      return 0;
    case 'step':
    case 'relu':
    case 'leaky_relu':
      return 1;
    case 'elu':
      return 3;
    case 'sigmoid':
      return 4;
    case 'tanh':
      return 5;
    case 'gelu':
      return 8;
    case 'silu':
      return 5;
    default:
      return 1;
  }
}

export function mlpLayersToPerformanceSpec(layers: MLPLayer[]): PerformanceLayerInput[] {
  return layers.map((layer, idx) => ({
    id: `mlp-l${idx + 1}`,
    label: idx === layers.length - 1 ? `Output L${idx + 1}` : `Hidden L${idx + 1}`,
    inFeatures: layer.inSize,
    outFeatures: layer.outSize,
    activation: layer.activation,
    connections: layer.inSize * layer.outSize,
  }));
}

export function archSpecsToPerformanceSpec(
  specs: ArchitectureLayerSpec[]
): PerformanceLayerInput[] {
  return specs.map((spec, idx) => ({
    id: spec.id,
    label: idx === specs.length - 1 ? `Layer ${idx + 1} (Out)` : `Layer ${idx + 1}`,
    inFeatures: spec.inFeatures,
    outFeatures: spec.outFeatures,
    activation: spec.activation,
    residual: spec.residual,
    dropoutRate: spec.dropoutRate,
    connections: spec.inFeatures * spec.outFeatures,
  }));
}

function isMLPLayerArray(items: unknown[]): items is MLPLayer[] {
  return (
    items.length > 0 &&
    typeof items[0] === 'object' &&
    items[0] !== null &&
    'inSize' in items[0] &&
    'outSize' in items[0] &&
    'weights' in items[0]
  );
}

function isArchLayerSpecArray(items: unknown[]): items is ArchitectureLayerSpec[] {
  return (
    items.length > 0 &&
    typeof items[0] === 'object' &&
    items[0] !== null &&
    'inFeatures' in items[0] &&
    'outFeatures' in items[0] &&
    'type' in items[0] &&
    !('label' in items[0])
  );
}

function isPerfLayerArray(items: unknown[]): items is PerformanceLayerInput[] {
  return (
    items.length > 0 &&
    typeof items[0] === 'object' &&
    items[0] !== null &&
    'inFeatures' in items[0] &&
    'outFeatures' in items[0] &&
    'label' in items[0]
  );
}

function buildTopologyLabel(layers: PerformanceLayerInput[]): string {
  if (layers.length === 0) return '[0]';
  const dims = [layers[0].inFeatures, ...layers.map((l) => l.outFeatures)];
  return `[${dims.join(', ')}]`;
}

function widthsToPerformanceLayers(
  widths: number[],
  defaultActivation: ActivationType = 'tanh',
  outputActivation: ActivationType = 'sigmoid'
): PerformanceLayerInput[] {
  const clean = widths.map((n) => Math.max(1, Math.round(n))).filter((n) => Number.isFinite(n));
  if (clean.length === 0) return [];
  if (clean.length === 1) {
    return [
      {
        id: 'parsed-l1',
        label: 'Output L1',
        inFeatures: clean[0],
        outFeatures: clean[0],
        activation: outputActivation,
        connections: clean[0] * clean[0],
      },
    ];
  }
  const result: PerformanceLayerInput[] = [];
  for (let i = 0; i < clean.length - 1; i++) {
    const isLast = i === clean.length - 2;
    const inF = clean[i];
    const outF = clean[i + 1];
    result.push({
      id: `parsed-l${i + 1}`,
      label: isLast ? `Output L${i + 1}` : `Hidden L${i + 1}`,
      inFeatures: inF,
      outFeatures: outF,
      activation: isLast ? outputActivation : defaultActivation,
      connections: inF * outF,
    });
  }
  return result;
}

/**
 * Parses neural network architectures from multiple representations:
 * - Topology strings: "[2, 4, 3, 1]", "2 -> 6 -> 6 -> 1", "784-128-10"
 * - MLPLayer[] (from browser MLP simulator)
 * - ArchitectureLayerSpec[] (from visual architecture editor)
 * - PerformanceLayerInput[]
 * - ArchitectureGraphObjectInput ({ layers, connections })
 */
export function parseArchitectureSpec(
  input: ArchitectureInput,
  explicitTopologyLabel?: string
): ParsedArchitectureResult {
  let layers: PerformanceLayerInput[] = [];

  if (typeof input === 'string') {
    const matches = input.match(/\d+/g);
    const widths = matches ? matches.map((m) => parseInt(m, 10)).filter((n) => n > 0) : [];
    layers = widthsToPerformanceLayers(widths);
  } else if (Array.isArray(input)) {
    if (input.length === 0) {
      layers = [];
    } else if (isMLPLayerArray(input)) {
      layers = mlpLayersToPerformanceSpec(input);
    } else if (isArchLayerSpecArray(input)) {
      layers = archSpecsToPerformanceSpec(input);
    } else if (isPerfLayerArray(input)) {
      layers = input.map((l) => ({
        ...l,
        inFeatures: Math.max(1, Math.round(l.inFeatures)),
        outFeatures: Math.max(1, Math.round(l.outFeatures)),
        connections:
          l.connections !== undefined
            ? Math.max(0, Math.round(l.connections))
            : Math.max(1, Math.round(l.inFeatures)) * Math.max(1, Math.round(l.outFeatures)),
      }));
    }
  } else if (input && typeof input === 'object' && Array.isArray(input.layers)) {
    const defAct = input.defaultActivation ?? 'tanh';
    const outAct = input.outputActivation ?? 'sigmoid';

    if (input.layers.length > 0 && typeof input.layers[0] === 'number') {
      layers = widthsToPerformanceLayers(input.layers as number[], defAct, outAct);
    } else {
      const objLayers = input.layers as Array<{
        id?: string;
        label?: string;
        inFeatures?: number;
        outFeatures?: number;
        neurons?: number;
        activation?: ActivationType;
        residual?: boolean;
        dropoutRate?: number;
        connections?: number;
      }>;

      let prevOut = Math.max(1, Math.round(objLayers[0]?.inFeatures ?? objLayers[0]?.neurons ?? 2));
      layers = objLayers.map((raw, idx) => {
        const isLast = idx === objLayers.length - 1;
        const inF = Math.max(1, Math.round(raw.inFeatures ?? prevOut));
        const outF = Math.max(1, Math.round(raw.outFeatures ?? raw.neurons ?? 1));
        prevOut = outF;
        return {
          id: raw.id ?? `layer-${idx + 1}`,
          label: raw.label ?? (isLast ? `Output L${idx + 1}` : `Hidden L${idx + 1}`),
          inFeatures: inF,
          outFeatures: outF,
          activation: raw.activation ?? (isLast ? outAct : defAct),
          residual: raw.residual,
          dropoutRate: raw.dropoutRate,
          connections:
            raw.connections !== undefined ? Math.max(0, Math.round(raw.connections)) : inF * outF,
        };
      });
    }

    // Apply top-level sparse/edge connection specification if provided
    if (Array.isArray(input.connections) && layers.length > 0) {
      const activeEdges = input.connections.filter((e) => e.active !== false);
      const countsByTargetLayer = new Map<number, number>();
      let unmappedActive = 0;
      for (const edge of activeEdges) {
        if (typeof edge.toLayer === 'number' && edge.toLayer >= 0 && edge.toLayer < layers.length) {
          countsByTargetLayer.set(edge.toLayer, (countsByTargetLayer.get(edge.toLayer) ?? 0) + 1);
        } else {
          unmappedActive += 1;
        }
      }
      if (countsByTargetLayer.size > 0) {
        layers = layers.map((l, idx) => ({
          ...l,
          connections: countsByTargetLayer.get(idx) ?? l.connections,
        }));
      } else if (activeEdges.length > 0 && unmappedActive === activeEdges.length) {
        const denseTotal = layers.reduce((acc, l) => acc + l.inFeatures * l.outFeatures, 0);
        const ratio = denseTotal > 0 ? activeEdges.length / denseTotal : 1;
        layers = layers.map((l) => ({
          ...l,
          connections: Math.max(1, Math.round(l.inFeatures * l.outFeatures * ratio)),
        }));
      }
    } else if (typeof input.connections === 'number' && layers.length === 1) {
      layers[0] = {
        ...layers[0],
        connections: Math.max(0, Math.min(layers[0].inFeatures * layers[0].outFeatures, Math.round(input.connections))),
      };
    }
  }

  const inputNeurons = layers.length > 0 ? layers[0].inFeatures : 0;
  const outputNeurons = layers.length > 0 ? layers[layers.length - 1].outFeatures : 0;
  const hiddenNeurons =
    layers.length > 1
      ? layers.slice(0, -1).reduce((acc, l) => acc + l.outFeatures, 0)
      : 0;
  const totalNeurons = inputNeurons + hiddenNeurons + outputNeurons;
  const totalConnections = layers.reduce(
    (acc, l) => acc + (l.connections !== undefined ? l.connections : l.inFeatures * l.outFeatures),
    0
  );

  return {
    layers,
    topologyLabel: explicitTopologyLabel ?? buildTopologyLabel(layers),
    inputNeurons,
    hiddenNeurons,
    outputNeurons,
    totalNeurons,
    totalConnections,
    layerCount: layers.length,
  };
}

export function computeArchitecturePerformanceMetrics(
  architecture: ArchitectureInput,
  options: { batchSize?: number; precision?: PrecisionFormat; topologyLabel?: string } = {}
): ArchitecturePerformanceSummary {
  const parsed = parseArchitectureSpec(architecture, options.topologyLabel);
  const layers = parsed.layers;
  const batchSize = Math.max(1, Math.min(4096, Math.round(options.batchSize ?? 1)));
  const precision: PrecisionFormat = options.precision ?? 'fp32';
  const bytesPerElement = getBytesPerElement(precision);

  if (layers.length === 0) {
    return {
      estimationMethod: 'THEORETICAL ESTIMATE',
      topologyLabel: parsed.topologyLabel,
      batchSize,
      precision,
      bytesPerElement,
      inputFeatures: 0,
      outputFeatures: 0,
      layerCount: 0,
      totalNeurons: 0,
      totalConnections: 0,
      totalWeights: 0,
      totalBiases: 0,
      totalParameters: 0,
      parameterMemoryBytes: 0,
      totalMacsPerSample: 0,
      forwardFlopsPerSample: 0,
      forwardFlopsBatch: 0,
      trainingStepFlopsBatch: 0,
      inputTensorBytesBatch: 0,
      activationMemoryBytes: 0,
      gradientMemoryBytes: 0,
      adamStateMemoryBytes: 0,
      totalTrainingMemoryBytes: 0,
      arithmeticIntensityFlopsPerByte: 0,
      layers: [],
    };
  }

  const inputFeatures = Math.max(1, layers[0].inFeatures);
  const outputFeatures = Math.max(1, layers[layers.length - 1].outFeatures);
  const inputTensorBytesBatch = batchSize * inputFeatures * bytesPerElement;

  let totalWeights = 0;
  let totalBiases = 0;
  let totalMacsPerSample = 0;
  let forwardFlopsPerSample = 0;
  let layerActivationBytesSum = 0;

  const rawBreakdown = layers.map((layer) => {
    const inF = Math.max(1, layer.inFeatures);
    const outF = Math.max(1, layer.outFeatures);
    const denseEdges = inF * outF;
    const connections =
      layer.connections !== undefined
        ? Math.max(0, Math.min(denseEdges, Math.round(layer.connections)))
        : denseEdges;
    const weightParams = connections;
    const biasParams = outF;
    const totalParams = weightParams + biasParams;

    // 1 MAC = 2 FLOPs (multiply + accumulate), plus bias add per output neuron
    const macsPerSample = weightParams;
    const linearFlopsPerSample = 2 * weightParams + biasParams;
    const residualFlops = layer.residual ? outF : 0;
    const activationFlopsPerSample =
      outF * getActivationOpCost(layer.activation) + residualFlops;
    const totalLayerFlopsPerSample = linearFlopsPerSample + activationFlopsPerSample;

    // Forward pass stores pre-activation z and post-activation a per layer ([batchSize, outF] each)
    const activationElementsBatch = batchSize * outF * 2;
    const dropoutMaskBytes = (layer.dropoutRate ?? 0) > 0 ? batchSize * outF : 0;
    const activationBytesBatch = activationElementsBatch * bytesPerElement + dropoutMaskBytes;

    totalWeights += weightParams;
    totalBiases += biasParams;
    totalMacsPerSample += macsPerSample;
    forwardFlopsPerSample += totalLayerFlopsPerSample;
    layerActivationBytesSum += activationBytesBatch;

    return {
      id: layer.id,
      label: layer.label,
      inFeatures: inF,
      outFeatures: outF,
      connections,
      activation: layer.activation,
      weightParams,
      biasParams,
      totalParams,
      macsPerSample,
      linearFlopsPerSample,
      activationFlopsPerSample,
      totalFlopsPerSample: totalLayerFlopsPerSample,
      totalFlopsBatch: totalLayerFlopsPerSample * batchSize,
      activationElementsBatch,
      activationBytesBatch,
    };
  });

  const totalParameters = totalWeights + totalBiases;
  const parameterMemoryBytes = totalParameters * bytesPerElement;
  const forwardFlopsBatch = forwardFlopsPerSample * batchSize;
  // Backprop computes dL/da, dL/dW, and dL/dx (~2x forward compute); total step ~3x forward
  const trainingStepFlopsBatch = forwardFlopsBatch * 3;
  const activationMemoryBytes = inputTensorBytesBatch + layerActivationBytesSum;
  const gradientMemoryBytes = totalParameters * bytesPerElement;
  // Adam maintains FP32 m & v moment buffers (4B + 4B = 8B per parameter)
  const adamStateMemoryBytes = totalParameters * 8;
  const totalTrainingMemoryBytes =
    parameterMemoryBytes + activationMemoryBytes + gradientMemoryBytes + adamStateMemoryBytes;

  const totalTrafficBytes = Math.max(1, parameterMemoryBytes + activationMemoryBytes);
  const arithmeticIntensityFlopsPerByte = Number((forwardFlopsBatch / totalTrafficBytes).toFixed(3));

  const layersWithShares: LayerPerformanceBreakdown[] = rawBreakdown.map((item) => ({
    ...item,
    paramSharePct: totalParameters > 0 ? Number(((item.totalParams / totalParameters) * 100).toFixed(1)) : 0,
    flopSharePct:
      forwardFlopsPerSample > 0
        ? Number(((item.totalFlopsPerSample / forwardFlopsPerSample) * 100).toFixed(1))
        : 0,
    activationSharePct:
      layerActivationBytesSum > 0
        ? Number(((item.activationBytesBatch / layerActivationBytesSum) * 100).toFixed(1))
        : 0,
  }));

  return {
    estimationMethod: 'THEORETICAL ESTIMATE',
    topologyLabel: parsed.topologyLabel,
    batchSize,
    precision,
    bytesPerElement,
    inputFeatures,
    outputFeatures,
    layerCount: layers.length,
    totalNeurons: parsed.totalNeurons,
    totalConnections: parsed.totalConnections,
    totalWeights,
    totalBiases,
    totalParameters,
    parameterMemoryBytes,
    totalMacsPerSample,
    forwardFlopsPerSample,
    forwardFlopsBatch,
    trainingStepFlopsBatch,
    inputTensorBytesBatch,
    activationMemoryBytes,
    gradientMemoryBytes,
    adamStateMemoryBytes,
    totalTrainingMemoryBytes,
    arithmeticIntensityFlopsPerByte,
    layers: layersWithShares,
  };
}

export function getDefaultArchitectureForLab(labId: LabId): {
  layers: PerformanceLayerInput[];
  topologyLabel: string;
  defaultBatchSize: number;
} {
  switch (labId) {
    case 'ecosystem':
    case 'math-lab':
    case 'loss-lab':
    case 'optimizers':
      return {
        layers: [
          { id: 'base-l1', label: 'Linear Probe L1', inFeatures: 2, outFeatures: 4, activation: 'tanh' },
          { id: 'base-l2', label: 'Output L2', inFeatures: 4, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: '[2, 4, 1]',
        defaultBatchSize: 16,
      };
    case 'neuron':
    case 'backprop':
      return {
        layers: [
          { id: 'neuron-l1', label: 'Single Neuron', inFeatures: 2, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: '[2, 1]',
        defaultBatchSize: 1,
      };
    case 'activations':
      return {
        layers: Array.from({ length: 8 }, (_, idx) => ({
          id: `act-l${idx + 1}`,
          label: idx === 7 ? 'Output L8' : `Hidden L${idx + 1}`,
          inFeatures: idx === 0 ? 2 : 4,
          outFeatures: idx === 7 ? 1 : 4,
          activation: idx === 7 ? 'sigmoid' : 'sigmoid',
        })),
        topologyLabel: '[2, 4×7, 1]',
        defaultBatchSize: 16,
      };
    case 'network-builder':
      return {
        layers: [
          { id: 'mlp-l1', label: 'Hidden L1', inFeatures: 2, outFeatures: 4, activation: 'tanh' },
          { id: 'mlp-l2', label: 'Hidden L2', inFeatures: 4, outFeatures: 3, activation: 'tanh' },
          { id: 'mlp-l3', label: 'Output L3', inFeatures: 3, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: '[2, 4, 3, 1]',
        defaultBatchSize: 16,
      };
    case 'forward-prop':
    case 'debugger-arch-lab':
      return {
        layers: [
          { id: 'dbg-l1', label: 'Hidden L1', inFeatures: 2, outFeatures: 3, activation: 'tanh' },
          { id: 'dbg-l2', label: 'Hidden L2', inFeatures: 3, outFeatures: 2, activation: 'tanh' },
          { id: 'dbg-l3', label: 'Output L3', inFeatures: 2, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: '[2, 3, 2, 1]',
        defaultBatchSize: 1,
      };
    case 'training-failure':
      return {
        layers: [
          { id: 'trn-l1', label: 'Hidden L1', inFeatures: 2, outFeatures: 6, activation: 'tanh' },
          { id: 'trn-l2', label: 'Hidden L2', inFeatures: 6, outFeatures: 6, activation: 'tanh' },
          { id: 'trn-l3', label: 'Output L3', inFeatures: 6, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: '[2, 6, 6, 1]',
        defaultBatchSize: 20,
      };
    case 'cnn-lab':
      return {
        layers: [
          { id: 'cnn-conv', label: 'Conv2D (3×3 Patch → 64)', inFeatures: 9, outFeatures: 64, activation: 'relu' },
          { id: 'cnn-pool', label: 'Pool2D Projection', inFeatures: 64, outFeatures: 16, activation: 'relu' },
          { id: 'cnn-head', label: 'Classifier Head', inFeatures: 16, outFeatures: 10, activation: 'sigmoid' },
        ],
        topologyLabel: 'Conv 3×3 (9→64) → 16 → 10',
        defaultBatchSize: 1,
      };
    case 'rnn-lab':
      return {
        layers: [
          { id: 'rnn-rec', label: 'Recurrent Step [x_t, h_{t-1}]', inFeatures: 17, outFeatures: 16, activation: 'tanh' },
          { id: 'rnn-out', label: 'Sequence Readout', inFeatures: 16, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: 'RNN [1+16 → 16 → 1]',
        defaultBatchSize: 1,
      };
    case 'lstm-lab':
      return {
        layers: [
          { id: 'lstm-gates', label: '4 LSTM Gates (f, i, g, o)', inFeatures: 17, outFeatures: 64, activation: 'tanh' },
          { id: 'lstm-proj', label: 'Cell Highway Readout', inFeatures: 16, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: 'LSTM [h=16, 4-gate]',
        defaultBatchSize: 1,
      };
    case 'transformer-lab':
      return {
        layers: [
          { id: 'attn-qkv', label: 'Q/K/V Projections', inFeatures: 64, outFeatures: 192, activation: 'linear' },
          { id: 'attn-out', label: 'Attention Out Proj', inFeatures: 64, outFeatures: 64, activation: 'linear', residual: true },
          { id: 'attn-ffn1', label: 'FFN Up (GELU)', inFeatures: 64, outFeatures: 256, activation: 'gelu' },
          { id: 'attn-ffn2', label: 'FFN Down (Residual)', inFeatures: 256, outFeatures: 64, activation: 'linear', residual: true },
        ],
        topologyLabel: 'Transformer Block (d=64, 4×FFN)',
        defaultBatchSize: 1,
      };
    case 'advanced-arch-lab':
      return {
        layers: [
          { id: 'adv-enc', label: 'Encoder / Gating Layer', inFeatures: 16, outFeatures: 32, activation: 'relu' },
          { id: 'adv-lat', label: 'Latent / Message Bottleneck', inFeatures: 32, outFeatures: 8, activation: 'tanh' },
          { id: 'adv-dec', label: 'Decoder / Readout', inFeatures: 8, outFeatures: 16, activation: 'sigmoid' },
        ],
        topologyLabel: '[16, 32, 8, 16]',
        defaultBatchSize: 8,
      };
    case 'hardware-lab':
      return {
        layers: Array.from({ length: 4 }, (_, idx) => ({
          id: `hw-b${idx + 1}`,
          label: `Transformer Block ${idx + 1}..${idx * 3 + 3} (3L)`,
          inFeatures: 768,
          outFeatures: 768,
          activation: 'gelu' as ActivationType,
          residual: true,
        })),
        topologyLabel: '12L × d=768 (Representative)',
        defaultBatchSize: 8,
      };
    case 'systems-mlops':
      return {
        layers: Array.from({ length: 4 }, (_, idx) => ({
          id: `sys-b${idx + 1}`,
          label: `Serving Block ${idx + 1}`,
          inFeatures: 512,
          outFeatures: 512,
          activation: 'gelu' as ActivationType,
          residual: true,
        })),
        topologyLabel: '12L × d=512 (Edge Serving)',
        defaultBatchSize: 8,
      };
    case 'research-lab':
      return {
        layers: [
          { id: 'res-l1', label: 'Hidden L1', inFeatures: 2, outFeatures: 5, activation: 'tanh' },
          { id: 'res-l2', label: 'Hidden L2', inFeatures: 5, outFeatures: 5, activation: 'tanh' },
          { id: 'res-l3', label: 'Output L3', inFeatures: 5, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: '[2, 5, 5, 1]',
        defaultBatchSize: 16,
      };
    case 'python-lab':
    case 'data-engineering-lab':
    case 'interpretability-lab':
    default:
      return {
        layers: [
          { id: 'eng-l1', label: 'Hidden L1', inFeatures: 2, outFeatures: 6, activation: 'tanh' },
          { id: 'eng-l2', label: 'Hidden L2', inFeatures: 6, outFeatures: 6, activation: 'tanh' },
          { id: 'eng-l3', label: 'Output L3', inFeatures: 6, outFeatures: 1, activation: 'sigmoid' },
        ],
        topologyLabel: '[2, 6, 6, 1]',
        defaultBatchSize: 16,
      };
  }
}

export function resolveLabArchitecture(
  labId: LabId,
  snapshot?: SimulationSnapshot | null
): {
  layers: PerformanceLayerInput[];
  topologyLabel: string;
  defaultBatchSize: number;
  source: 'live-snapshot' | 'lab-baseline';
} {
  const baseline = getDefaultArchitectureForLab(labId);

  if (snapshot && snapshot.labId === labId) {
    if (snapshot.architectureLayers && snapshot.architectureLayers.length > 0) {
      const parsed = parseArchitectureSpec(
        snapshot.architectureLayers,
        snapshot.architectureTopology
      );
      return {
        layers: parsed.layers,
        topologyLabel: parsed.topologyLabel,
        defaultBatchSize: baseline.defaultBatchSize,
        source: 'live-snapshot',
      };
    }

    const archMetric = snapshot.summaryMetrics?.Architecture;
    if (typeof archMetric === 'string' && /\d+/.test(archMetric)) {
      const parsed = parseArchitectureSpec(archMetric, snapshot.architectureTopology ?? archMetric);
      if (parsed.layers.length > 0) {
        return {
          layers: parsed.layers,
          topologyLabel: parsed.topologyLabel,
          defaultBatchSize: baseline.defaultBatchSize,
          source: 'live-snapshot',
        };
      }
    }
  }

  return {
    layers: baseline.layers,
    topologyLabel: baseline.topologyLabel,
    defaultBatchSize: baseline.defaultBatchSize,
    source: 'lab-baseline',
  };
}

export function formatCountCompact(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} G`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)} K`;
  return String(Math.round(n));
}

export function formatBytesReadable(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${bytes} B`;
}

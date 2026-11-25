import { assertValidActivation } from './activations';
import { DEFAULT_SIMULATION_LIMITS, assertFiniteValues } from './tensor';
import {
  InitializationConfig,
  LayerParameterBlock,
  NetworkGraphConfig,
  NetworkTopologyValidation,
  ParameterManagerState,
  ParameterSummaryStats,
  SIMULATION_CONFIG_SCHEMA_VERSION,
  SimActivationType,
  SimulationEngineError,
  SimulationResourceLimits,
} from './types';

export function createSeededSimRng(seed: number): () => number {
  let state = (Math.floor(seed) >>> 0) || 1;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function validateNetworkGraph(
  config: NetworkGraphConfig,
  limits: SimulationResourceLimits = DEFAULT_SIMULATION_LIMITS
): NetworkTopologyValidation {
  const errors: NetworkTopologyValidation['errors'] = [];

  if (!config || typeof config !== 'object') {
    return {
      valid: false,
      errors: [{ code: 'INVALID_NETWORK', message: 'Network configuration must be an object.' }],
      totalParameters: 0,
      totalEdges: 0,
      layerCount: 0,
    };
  }

  if (!Array.isArray(config.layers) || config.layers.length < 2) {
    errors.push({
      code: 'INVALID_NETWORK',
      message: 'Network must contain at least an input layer and an output layer.',
    });
    return {
      valid: false,
      errors,
      totalParameters: 0,
      totalEdges: 0,
      layerCount: config.layers?.length ?? 0,
    };
  }

  if (config.layers.length > limits.maxLayers) {
    errors.push({
      code: 'RESOURCE_LIMIT',
      message: `Network layer count (${config.layers.length}) exceeds configured limit (${limits.maxLayers}).`,
    });
  }

  const inputLayers = config.layers.filter((l) => l.type === 'input');
  const outputLayers = config.layers.filter((l) => l.type === 'output');
  if (inputLayers.length !== 1 || config.layers[0].type !== 'input') {
    errors.push({
      code: 'INVALID_NETWORK',
      layerId: config.layers[0]?.id,
      message: 'Layer 0 must be the unique input layer.',
    });
  }
  if (
    outputLayers.length !== 1 ||
    config.layers[config.layers.length - 1].type !== 'output'
  ) {
    errors.push({
      code: 'INVALID_NETWORK',
      layerId: config.layers[config.layers.length - 1]?.id,
      message: 'The final layer must be the unique output layer.',
    });
  }

  const seenIds = new Set<string>();
  let totalParameters = 0;
  let totalEdges = 0;

  for (let i = 0; i < config.layers.length; i++) {
    const layer = config.layers[i];
    if (!layer.id || typeof layer.id !== 'string') {
      errors.push({
        code: 'INVALID_NETWORK',
        message: `Layer at index ${i} must have a non-empty string id.`,
      });
    } else if (seenIds.has(layer.id)) {
      errors.push({
        code: 'INVALID_NETWORK',
        layerId: layer.id,
        message: `Duplicate layer identifier '${layer.id}'.`,
      });
    } else {
      seenIds.add(layer.id);
    }

    if (i > 0 && i < config.layers.length - 1 && layer.type !== 'hidden') {
      errors.push({
        code: 'INVALID_NETWORK',
        layerId: layer.id,
        message: `Intermediate layer '${layer.id}' must have type 'hidden'.`,
      });
    }

    if (!Number.isInteger(layer.neurons) || layer.neurons < 1) {
      errors.push({
        code: 'INVALID_NETWORK',
        layerId: layer.id,
        message: `Layer '${layer.id}' neuron count must be a positive integer (got ${layer.neurons}).`,
      });
    } else if (layer.neurons > limits.maxNeuronsPerLayer) {
      errors.push({
        code: 'RESOURCE_LIMIT',
        layerId: layer.id,
        message: `Layer '${layer.id}' neurons (${layer.neurons}) exceeds limit (${limits.maxNeuronsPerLayer}).`,
      });
    }

    if (i > 0) {
      const act = layer.activation ?? 'linear';
      try {
        assertValidActivation(act, layer.id);
      } catch (err) {
        errors.push({
          code: 'INVALID_ACTIVATION',
          layerId: layer.id,
          message: err instanceof Error ? err.message : `Invalid activation '${act}'.`,
        });
      }
      const prevNeurons = config.layers[i - 1].neurons;
      if (Number.isInteger(prevNeurons) && Number.isInteger(layer.neurons)) {
        const edges = prevNeurons * layer.neurons;
        totalEdges += edges;
        totalParameters += edges + layer.neurons;
      }
    }
  }

  if (totalParameters > limits.maxTotalParameters) {
    errors.push({
      code: 'RESOURCE_LIMIT',
      message: `Total trainable parameters (${totalParameters}) exceeds configured limit (${limits.maxTotalParameters}).`,
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    totalParameters,
    totalEdges,
    layerCount: config.layers.length,
  };
}

export function initializeParameters(
  config: NetworkGraphConfig,
  limits: SimulationResourceLimits = DEFAULT_SIMULATION_LIMITS
): ParameterManagerState {
  const validation = validateNetworkGraph(config, limits);
  if (!validation.valid) {
    const first = validation.errors[0];
    throw new SimulationEngineError(first.code, first.message, { layerId: first.layerId });
  }

  const init = config.initialization ?? { method: 'xavier', seed: 42 };
  const rng = createSeededSimRng(init.seed ?? 42);
  const blocks: LayerParameterBlock[] = [];

  for (let idx = 1; idx < config.layers.length; idx++) {
    const inNeurons = config.layers[idx - 1].neurons;
    const targetLayer = config.layers[idx];
    const outNeurons = targetLayer.neurons;
    const activation: SimActivationType = targetLayer.activation ?? 'linear';
    const leakyAlpha = targetLayer.leakyAlpha ?? 0.1;

    // Document 08 Section 5.2 weight convention: [output_neurons, input_neurons]
    const weights: number[][] = [];
    const biases: number[] = [];

    for (let o = 0; o < outNeurons; o++) {
      const row: number[] = [];
      for (let i = 0; i < inNeurons; i++) {
        let val = 0;
        if (init.method === 'zeros') {
          val = 0;
        } else if (init.method === 'constant') {
          val = init.constantValue ?? 0.5;
        } else if (init.method === 'random_uniform') {
          const min = init.uniformMin ?? -0.5;
          const max = init.uniformMax ?? 0.5;
          val = min + rng() * (max - min);
        } else if (init.method === 'random_normal') {
          const std = init.normalStd ?? 0.2;
          val = sampleStandardNormal(rng) * std;
        } else if (init.method === 'he') {
          const std = Math.sqrt(2 / inNeurons);
          val = sampleStandardNormal(rng) * std;
        } else {
          // Xavier / Glorot normal
          const std = Math.sqrt(2 / (inNeurons + outNeurons));
          val = sampleStandardNormal(rng) * std;
        }
        row.push(val);
      }
      weights.push(row);
      biases.push(init.method === 'constant' ? (init.constantValue ?? 0) * 0.1 : 0);
    }

    blocks.push({
      layerId: targetLayer.id,
      layerIndex: idx,
      inNeurons,
      outNeurons,
      activation,
      leakyAlpha,
      weights,
      biases,
    });
  }

  return {
    networkId: config.networkId,
    schemaVersion: config.schemaVersion || SIMULATION_CONFIG_SCHEMA_VERSION,
    parameterVersion: 1,
    initialization: { ...init },
    layers: blocks,
  };
}

export function cloneParameterState(state: ParameterManagerState): ParameterManagerState {
  return {
    networkId: state.networkId,
    schemaVersion: state.schemaVersion,
    parameterVersion: state.parameterVersion,
    initialization: { ...state.initialization },
    layers: state.layers.map((l) => ({
      ...l,
      weights: l.weights.map((row) => [...row]),
      biases: [...l.biases],
    })),
  };
}

export function validateParametersMatchGraph(
  config: NetworkGraphConfig,
  params: ParameterManagerState,
  limits: SimulationResourceLimits = DEFAULT_SIMULATION_LIMITS
): void {
  const topo = validateNetworkGraph(config, limits);
  if (!topo.valid) {
    throw new SimulationEngineError(topo.errors[0].code, topo.errors[0].message, {
      layerId: topo.errors[0].layerId,
    });
  }
  const expectedLayerBlocks = config.layers.length - 1;
  if (!params || !Array.isArray(params.layers) || params.layers.length !== expectedLayerBlocks) {
    throw new SimulationEngineError(
      'INVALID_NETWORK',
      `Parameter block count (${params?.layers?.length ?? 0}) does not match trainable layer count (${expectedLayerBlocks}).`
    );
  }

  for (let b = 0; b < expectedLayerBlocks; b++) {
    const inSize = config.layers[b].neurons;
    const outLayer = config.layers[b + 1];
    const block = params.layers[b];
    if (block.inNeurons !== inSize || block.outNeurons !== outLayer.neurons) {
      throw new SimulationEngineError(
        'INVALID_TENSOR_SHAPE',
        `Parameter block '${block.layerId}' dimension mismatch: expected [${outLayer.neurons}, ${inSize}], got [${block.outNeurons}, ${block.inNeurons}].`,
        {
          layerId: block.layerId,
          expectedShape: [outLayer.neurons, inSize],
          actualShape: [block.outNeurons, block.inNeurons],
        }
      );
    }
    if (block.weights.length !== outLayer.neurons) {
      throw new SimulationEngineError(
        'INVALID_TENSOR_SHAPE',
        `Weight matrix row count at '${block.layerId}' expected ${outLayer.neurons}, got ${block.weights.length}.`,
        { layerId: block.layerId }
      );
    }
    for (let r = 0; r < block.weights.length; r++) {
      if (block.weights[r].length !== inSize) {
        throw new SimulationEngineError(
          'INVALID_TENSOR_SHAPE',
          `Weight row ${r} at '${block.layerId}' expected ${inSize} columns, got ${block.weights[r].length}.`,
          { layerId: block.layerId }
        );
      }
      assertFiniteValues(block.weights[r], `weights[${block.layerId}][${r}]`, 'param_check', block.layerId);
    }
    if (block.biases.length !== outLayer.neurons) {
      throw new SimulationEngineError(
        'INVALID_TENSOR_SHAPE',
        `Bias vector length at '${block.layerId}' expected ${outLayer.neurons}, got ${block.biases.length}.`,
        { layerId: block.layerId }
      );
    }
    assertFiniteValues(block.biases, `biases[${block.layerId}]`, 'param_check', block.layerId);
  }
}

export function setSingleWeight(
  params: ParameterManagerState,
  layerBlockIndex: number,
  outNeuron: number,
  inIndex: number,
  value: number
): ParameterManagerState {
  assertFiniteValues([value], 'set_weight', 'set_weight');
  const next = cloneParameterState(params);
  const block = next.layers[layerBlockIndex];
  if (!block || !block.weights[outNeuron] || inIndex < 0 || inIndex >= block.inNeurons) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Invalid weight coordinates (${layerBlockIndex}, ${outNeuron}, ${inIndex}).`
    );
  }
  block.weights[outNeuron][inIndex] = value;
  next.parameterVersion += 1;
  return next;
}

export function setSingleBias(
  params: ParameterManagerState,
  layerBlockIndex: number,
  outNeuron: number,
  value: number
): ParameterManagerState {
  assertFiniteValues([value], 'set_bias', 'set_bias');
  const next = cloneParameterState(params);
  const block = next.layers[layerBlockIndex];
  if (!block || outNeuron < 0 || outNeuron >= block.outNeurons) {
    throw new SimulationEngineError(
      'INVALID_TENSOR_SHAPE',
      `Invalid bias coordinates (${layerBlockIndex}, ${outNeuron}).`
    );
  }
  block.biases[outNeuron] = value;
  next.parameterVersion += 1;
  return next;
}

export function summarizeParameters(params: ParameterManagerState): ParameterSummaryStats {
  let totalWeights = 0;
  let totalBiases = 0;
  let minWeight = Infinity;
  let maxWeight = -Infinity;
  let sumAbs = 0;
  let sumSq = 0;

  for (const block of params.layers) {
    for (const row of block.weights) {
      for (const w of row) {
        totalWeights += 1;
        if (w < minWeight) minWeight = w;
        if (w > maxWeight) maxWeight = w;
        sumAbs += Math.abs(w);
        sumSq += w * w;
      }
    }
    for (const b of block.biases) {
      totalBiases += 1;
      sumSq += b * b;
    }
  }

  return {
    totalParameters: totalWeights + totalBiases,
    totalWeights,
    totalBiases,
    minWeight: totalWeights > 0 ? minWeight : 0,
    maxWeight: totalWeights > 0 ? maxWeight : 0,
    meanAbsWeight: totalWeights > 0 ? sumAbs / totalWeights : 0,
    l2Norm: Math.sqrt(sumSq),
  };
}

export function buildExplicitWeightsParams(
  config: NetworkGraphConfig,
  weightsByLayerId: Record<string, number[][]>,
  biasesByLayerId?: Record<string, number[]>
): ParameterManagerState {
  const base = initializeParameters({
    ...config,
    initialization: { method: 'zeros', seed: config.initialization?.seed ?? 42 },
  });
  for (const block of base.layers) {
    const customW = weightsByLayerId[block.layerId];
    if (customW) {
      block.weights = customW.map((row) => [...row]);
    }
    const customB = biasesByLayerId?.[block.layerId];
    if (customB) {
      block.biases = [...customB];
    }
  }
  validateParametersMatchGraph(config, base);
  return base;
}

export function serializeNetworkAndParams(
  config: NetworkGraphConfig,
  params: ParameterManagerState
): string {
  validateParametersMatchGraph(config, params);
  return JSON.stringify({ config, parameters: params }, null, 2);
}

export function deserializeNetworkAndParams(
  rawJson: string,
  limits: SimulationResourceLimits = DEFAULT_SIMULATION_LIMITS
): { config: NetworkGraphConfig; parameters: ParameterManagerState } {
  if (typeof rawJson !== 'string' || rawJson.length > 250_000) {
    throw new SimulationEngineError(
      'RESOURCE_LIMIT',
      'Serialized network payload exceeds 250 KB safety limit.'
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new SimulationEngineError('INVALID_NETWORK', 'Imported configuration is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || !('config' in parsed) || !('parameters' in parsed)) {
    throw new SimulationEngineError(
      'INVALID_NETWORK',
      'Serialized snapshot must contain config and parameters objects.'
    );
  }
  const obj = parsed as { config: NetworkGraphConfig; parameters: ParameterManagerState };
  validateParametersMatchGraph(obj.config, obj.parameters, limits);
  return {
    config: obj.config,
    parameters: cloneParameterState(obj.parameters),
  };
}

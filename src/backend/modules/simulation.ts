import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { spawn } from 'child_process';
import { ACTIVATIONS, softmax } from '../../engine/activations.ts';
import {
  evaluatePredictionBeforeExecution,
  runGuidedExperimentCalculation,
} from '../../engine/progressiveLab.ts';
import {
  compareOutputsWithinTolerance,
  executeForwardPass,
  normalizeInputBatch,
  validateNetworkGraph,
  validateParametersMatchGraph,
} from '../../engine/simulation/index.ts';
import {
  BrowserVsPythonComparisonReport,
  NetworkGraphConfig,
  ParameterManagerState,
  SimulationEngineError,
} from '../../engine/simulation/types.ts';
import { ActivationType, LabId } from '../../types/academy.ts';
import { SemanticValidationError } from '../core/errors.ts';

export function verifySimulationPrediction(params: {
  labId: LabId;
  values: Record<string, number>;
  predictedValue?: number;
}) {
  const calculation = runGuidedExperimentCalculation(params.labId, params.values);
  const predictionEvaluation =
    typeof params.predictedValue === 'number' && Number.isFinite(params.predictedValue)
      ? evaluatePredictionBeforeExecution(params.labId, params.values, params.predictedValue)
      : null;

  return {
    executionEnvironment: 'BROWSER JS SIMULATION (SERVER-VERIFIED REFERENCE)',
    labId: params.labId,
    calculation,
    predictionEvaluation,
  };
}

export interface ForwardPassInput {
  network: {
    layers: number[];
    activation: string;
    outputActivation?: string;
  };
  inputs: number[];
  weights: Record<string, number[][]>;
  biases?: Record<string, number[]>;
}

const SUPPORTED_SIM_ACTIVATIONS = new Set([
  'linear',
  'step',
  'sigmoid',
  'tanh',
  'relu',
  'leaky_relu',
  'elu',
  'gelu',
  'silu',
]);

export function computeAuthoritativeForwardPass(input: ForwardPassInput) {
  const { layers, activation, outputActivation } = input.network;
  const details: Array<{ field: string; issue: string }> = [];

  if (!Array.isArray(layers) || layers.length < 2 || layers.length > 6) {
    details.push({ field: 'network.layers', issue: 'Network must have between 2 and 6 layer sizes.' });
  } else {
    for (let i = 0; i < layers.length; i += 1) {
      if (!Number.isInteger(layers[i]) || layers[i] < 1 || layers[i] > 64) {
        details.push({
          field: `network.layers[${i}]`,
          issue: 'Each layer size must be an integer between 1 and 64.',
        });
      }
    }
  }

  if (!SUPPORTED_SIM_ACTIVATIONS.has(activation)) {
    details.push({
      field: 'network.activation',
      issue: `Unsupported activation '${activation}'. Supported: ${Array.from(SUPPORTED_SIM_ACTIVATIONS).join(', ')}.`,
    });
  }
  if (
    outputActivation &&
    outputActivation !== 'softmax' &&
    !SUPPORTED_SIM_ACTIVATIONS.has(outputActivation)
  ) {
    details.push({
      field: 'network.outputActivation',
      issue: `Unsupported outputActivation '${outputActivation}'.`,
    });
  }

  if (details.length > 0) {
    throw new SemanticValidationError('Invalid simulation network specification.', details);
  }

  if (!Array.isArray(input.inputs) || input.inputs.length !== layers[0]) {
    throw new SemanticValidationError('Input tensor shape mismatch.', [
      {
        field: 'inputs',
        issue: `Expected input vector of length ${layers[0]}, received ${Array.isArray(input.inputs) ? input.inputs.length : 0}.`,
      },
    ]);
  }
  if (!input.inputs.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new SemanticValidationError('Input vector contains non-finite numbers.', [
      { field: 'inputs', issue: 'All input entries must be finite numbers.' },
    ]);
  }

  const intermediateValues: Record<
    string,
    { shape: [number]; preActivationZ: number[]; activationA: number[]; activationFn: string }
  > = {};
  const calculationTrace: Array<{
    layer: string;
    operation: string;
    inputShape: [number];
    weightShape: [number, number];
    outputShape: [number];
    equation: string;
  }> = [];

  let currentA = [...input.inputs];

  for (let l = 1; l < layers.length; l += 1) {
    const layerKey = `layer_${l}`;
    const inSize = layers[l - 1];
    const outSize = layers[l];
    const wMatrix = input.weights?.[layerKey];

    if (!Array.isArray(wMatrix) || wMatrix.length !== outSize) {
      throw new SemanticValidationError(`Weight matrix shape mismatch at ${layerKey}.`, [
        {
          field: `weights.${layerKey}`,
          issue: `Expected [${outSize}][${inSize}] weight matrix, received ${Array.isArray(wMatrix) ? wMatrix.length : 0} rows.`,
        },
      ]);
    }

    const bVec = input.biases?.[layerKey] ?? new Array<number>(outSize).fill(0);
    if (!Array.isArray(bVec) || bVec.length !== outSize) {
      throw new SemanticValidationError(`Bias vector shape mismatch at ${layerKey}.`, [
        {
          field: `biases.${layerKey}`,
          issue: `Expected bias vector of length ${outSize}, received ${Array.isArray(bVec) ? bVec.length : 0}.`,
        },
      ]);
    }

    const zVec: number[] = [];
    for (let i = 0; i < outSize; i += 1) {
      const row = wMatrix[i];
      if (!Array.isArray(row) || row.length !== inSize) {
        throw new SemanticValidationError(`Weight row shape mismatch at ${layerKey}[${i}].`, [
          {
            field: `weights.${layerKey}[${i}]`,
            issue: `Expected row length ${inSize}, received ${Array.isArray(row) ? row.length : 0}.`,
          },
        ]);
      }
      let sum = bVec[i];
      if (!Number.isFinite(sum)) {
        throw new SemanticValidationError(`Non-finite bias at ${layerKey}[${i}].`, [
          { field: `biases.${layerKey}[${i}]`, issue: 'Bias must be a finite number.' },
        ]);
      }
      for (let j = 0; j < inSize; j += 1) {
        const w = row[j];
        if (typeof w !== 'number' || !Number.isFinite(w)) {
          throw new SemanticValidationError(`Non-finite weight at ${layerKey}[${i}][${j}].`, [
            { field: `weights.${layerKey}[${i}][${j}]`, issue: 'Weight must be a finite number.' },
          ]);
        }
        sum += w * currentA[j];
      }
      zVec.push(Number(sum.toFixed(8)));
    }

    const isLast = l === layers.length - 1;
    const actName = isLast && outputActivation ? outputActivation : activation;
    const aVec =
      actName === 'softmax'
        ? softmax(zVec).map((v) => Number(v.toFixed(8)))
        : zVec.map((z) => Number(ACTIVATIONS[actName as ActivationType].fn(z).toFixed(8)));

    intermediateValues[layerKey] = {
      shape: [outSize],
      preActivationZ: zVec,
      activationA: aVec,
      activationFn: actName,
    };

    calculationTrace.push({
      layer: layerKey,
      operation: `z_${l} = W_${l} * a_${l - 1} + b_${l}; a_${l} = ${actName}(z_${l})`,
      inputShape: [inSize],
      weightShape: [outSize, inSize],
      outputShape: [outSize],
      equation: `[${outSize}] = [${outSize}x${inSize}] @ [${inSize}] + [${outSize}]`,
    });

    currentA = aVec;
  }

  return {
    executionEnvironment: 'SERVER AUTHORITATIVE SIMULATION',
    output: currentA,
    intermediate_values: intermediateValues,
    calculation_trace: calculationTrace,
  };
}

export interface ComparePythonSimulationInput {
  config: NetworkGraphConfig;
  parameters: ParameterManagerState;
  inputs: number[] | number[][];
  atol?: number;
  rtol?: number;
}

const STATIC_PYTHON_COMPARE_RUNNER = `import json, math, platform, sys, importlib.util
try:
    import resource as _resource
    _resource.setrlimit(_resource.RLIMIT_CPU, (4, 4))
    _resource.setrlimit(_resource.RLIMIT_AS, (128 * 1024 * 1024, 128 * 1024 * 1024))
except Exception:
    pass

def apply_act_vec(vec, name):
    if name == 'linear':
        return [float(x) for x in vec]
    if name == 'step':
        return [1.0 if x >= 0.0 else 0.0 for x in vec]
    if name == 'sigmoid':
        return [1.0 / (1.0 + math.exp(-max(-60.0, min(60.0, x)))) for x in vec]
    if name == 'tanh':
        return [math.tanh(x) for x in vec]
    if name == 'relu':
        return [x if x > 0.0 else 0.0 for x in vec]
    if name == 'leaky_relu':
        return [x if x >= 0.0 else 0.1 * x for x in vec]
    if name == 'elu':
        return [x if x >= 0.0 else (math.exp(max(-60.0, x)) - 1.0) for x in vec]
    if name == 'gelu':
        c = math.sqrt(2.0 / math.pi)
        return [0.5 * x * (1.0 + math.tanh(c * (x + 0.044715 * x * x * x))) for x in vec]
    if name == 'silu':
        out = []
        for x in vec:
            s = 1.0 / (1.0 + math.exp(-max(-60.0, min(60.0, x))))
            out.append(x * s)
        return out
    if name == 'softmax':
        m = max(vec)
        exps = [math.exp(max(-60.0, min(60.0, x - m))) for x in vec]
        total = sum(exps) or 1e-12
        return [e / total for e in exps]
    raise ValueError(f"Unsupported activation: {name}")

with open(sys.argv[1], 'r', encoding='utf-8') as f:
    payload = json.load(f)

batch = payload['batch']
layers = payload['layers']
outputs = []
for sample in batch:
    curr = [float(v) for v in sample]
    for block in layers:
        weights = block['weights']
        biases = block['biases']
        act = block['activation']
        z = []
        for i in range(len(weights)):
            row = weights[i]
            s = float(biases[i])
            for j in range(len(row)):
                s += float(row[j]) * curr[j]
            z.append(s)
        curr = apply_act_vec(z, act)
    outputs.append(curr)

print(json.dumps({
    "pythonVersion": platform.python_version(),
    "torchInstalled": importlib.util.find_spec("torch") is not None,
    "numpyInstalled": importlib.util.find_spec("numpy") is not None,
    "outputs": outputs
}))
`;

export async function compareSimulationWithPythonWorker(
  input: ComparePythonSimulationInput
): Promise<
  BrowserVsPythonComparisonReport & {
    pythonVersion: string;
    torchInstalled: boolean;
    numpyInstalled: boolean;
    durationMs: number;
  }
> {
  try {
    validateNetworkGraph(input.config);
    validateParametersMatchGraph(input.config, input.parameters);
  } catch (err) {
    if (err instanceof SimulationEngineError) {
      throw new SemanticValidationError(err.message, [
        { field: err.code, issue: err.message },
      ]);
    }
    throw err;
  }

  let batch: number[][];
  try {
    batch = normalizeInputBatch(input.inputs, input.config.layers[0].neurons);
  } catch (err) {
    if (err instanceof SimulationEngineError) {
      throw new SemanticValidationError(err.message, [{ field: 'inputs', issue: err.message }]);
    }
    throw err;
  }

  const tsForward = executeForwardPass({
    config: input.config,
    parameters: input.parameters,
    inputs: batch,
    executionMode: 'inspection',
  });

  const startedAt = Date.now();
  let tmpDir = '';
  try {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nna-simcmp-'));
    const dataPath = path.join(tmpDir, 'payload.json');
    const runnerPath = path.join(tmpDir, 'runner.py');

    await fs.writeFile(
      dataPath,
      JSON.stringify({
        batch,
        layers: input.parameters.layers.map((l) => ({
          layerId: l.layerId,
          weights: l.weights,
          biases: l.biases,
          activation: l.activation,
        })),
      }),
      'utf-8'
    );
    await fs.writeFile(runnerPath, STATIC_PYTHON_COMPARE_RUNNER, 'utf-8');

    const rawOut = await new Promise<string>((resolve, reject) => {
      const child = spawn('/usr/bin/python3', ['-I', runnerPath, dataPath], {
        env: { PATH: '/usr/bin:/bin', PYTHONDONTWRITEBYTECODE: '1' },
      });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('Python comparison worker timed out after 4000ms.'));
      }, 4000);

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          reject(new Error(stderr.trim() || `Python comparison worker exited with code ${code}`));
        } else {
          resolve(stdout.trim());
        }
      });
    });

    const parsed = JSON.parse(rawOut) as {
      pythonVersion: string;
      torchInstalled: boolean;
      numpyInstalled: boolean;
      outputs: number[][];
    };

    const comparison = compareOutputsWithinTolerance({
      browserEnvironment: 'BROWSER TYPE-SCRIPT SIMULATION (IEEE-754 FLOAT64)',
      pythonEnvironment: `ISOLATED SERVER PYTHON ${parsed.pythonVersion} (IEEE-754 FLOAT64 / NUMERICAL REFERENCE)`,
      browserOutputs: tsForward.outputs,
      pythonOutputs: parsed.outputs,
      atol: input.atol ?? 1e-5,
      rtol: input.rtol ?? 1e-4,
    });

    return {
      ...comparison,
      pythonVersion: parsed.pythonVersion,
      torchInstalled: parsed.torchInstalled,
      numpyInstalled: parsed.numpyInstalled,
      durationMs: Math.max(1, Date.now() - startedAt),
    };
  } finally {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

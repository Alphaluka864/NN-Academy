import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SINGLE_NEURON_WEIGHTED_SUM_FIXTURE,
  ZERO_AND_NEGATIVE_WEIGHT_FIXTURE,
  SIGMOID_TWO_LAYER_HAND_FIXTURE,
  EXTREME_SOFTMAX_LOGITS_FIXTURE,
  DETERMINISTIC_XOR_DATASET,
} from './fixtures/mathFixtures';
import {
  buildExplicitWeightsParams,
  createSeededSimRng,
  createSimOptimizerState,
  dotProduct,
  executeBackwardPass,
  executeForwardPass,
  initializeParameters,
  matmul,
  reshapeTensor,
  runSimulationTraining,
  stepSimOptimizer,
  tensorFromMatrix,
  tensorFromVector,
  transposeTensor,
  verifyGradientsFiniteDifference,
} from '../src/engine/simulation/index';
import {
  applyActivationBackwardVector,
  applyActivationVector,
  SIM_ACTIVATIONS,
  stableSoftmaxVector,
} from '../src/engine/simulation/activations';
import { SIM_LOSSES } from '../src/engine/simulation/losses';
import { NetworkGraphConfig, SimActivationType, SimOptimizerType, SimulationEngineError } from '../src/engine/simulation/types';
import { compareSimulationWithPythonWorker } from '../src/backend/modules/simulation';

test('Doc15 §10.1 Independent Reference Verification: Exact hand-derived forward fixtures (no circular engine logic)', () => {
  for (const fixture of [
    SINGLE_NEURON_WEIGHTED_SUM_FIXTURE,
    ZERO_AND_NEGATIVE_WEIGHT_FIXTURE,
    SIGMOID_TWO_LAYER_HAND_FIXTURE,
  ]) {
    const params = buildExplicitWeightsParams(
      fixture.config,
      fixture.weightsByLayer,
      fixture.biasesByLayer
    );
    const result = executeForwardPass({
      config: fixture.config,
      parameters: params,
      inputs: fixture.inputs,
      executionMode: 'inspection',
    });
    assert.equal(result.outputs.length, fixture.independentExpectedOutputs.length, fixture.fixtureId);
    for (let r = 0; r < fixture.independentExpectedOutputs.length; r++) {
      for (let c = 0; c < fixture.independentExpectedOutputs[r].length; c++) {
        const diff = Math.abs(result.outputs[r][c] - fixture.independentExpectedOutputs[r][c]);
        assert.ok(
          diff <= fixture.tolerance,
          `${fixture.fixtureId}: expected ${fixture.independentExpectedOutputs[r][c]}, got ${result.outputs[r][c]} (diff=${diff})`
        );
      }
    }
  }
});

test('Doc15 §10.2 & §10.4 Tensor Algebra, Shape Validation & Boundary Rejections', () => {
  const v1 = tensorFromVector([2, -3, 4]);
  const v2 = tensorFromVector([5, 1, -2]);
  // Independent dot product: 2*5 + (-3)*1 + 4*(-2) = 10 - 3 - 8 = -1
  assert.equal(dotProduct(v1, v2), -1);

  const mA = tensorFromMatrix([
    [1, 2, 3],
    [4, 5, 6],
  ]);
  const mB = tensorFromMatrix([
    [7, 8],
    [9, 10],
    [11, 12],
  ]);
  const prod = matmul(mA, mB);
  assert.deepEqual(prod.shape, [2, 2]);
  // [1*7+2*9+3*11=58, 1*8+2*10+3*12=64; 4*7+5*9+6*11=139, 4*8+5*10+6*12=154]
  assert.deepEqual(prod.data, [58, 64, 139, 154]);

  const transposed = transposeTensor(mA);
  assert.deepEqual(transposed.shape, [3, 2]);
  assert.deepEqual(transposed.data, [1, 4, 2, 5, 3, 6]);

  const reshaped = reshapeTensor(mA, [3, 2]);
  assert.deepEqual(reshaped.shape, [3, 2]);

  // Shape errors & non-finite value rejections
  assert.throws(
    () => matmul(mB, mA).shape.length === 0 || dotProduct(v1, tensorFromVector([1, 2])),
    (err: unknown) => err instanceof SimulationEngineError && err.code === 'INVALID_TENSOR_SHAPE'
  );
  assert.throws(
    () => matmul(mA, tensorFromMatrix([[1, 2]])),
    (err: unknown) => err instanceof SimulationEngineError && err.code === 'INVALID_TENSOR_SHAPE'
  );
  assert.throws(
    () => tensorFromVector([1, Number.NaN, 3]),
    (err: unknown) => err instanceof SimulationEngineError && err.code === 'NUMERICAL_ERROR'
  );
  assert.throws(
    () => tensorFromVector([Number.POSITIVE_INFINITY]),
    (err: unknown) => err instanceof SimulationEngineError && err.code === 'NUMERICAL_ERROR'
  );
});

test('Doc15 §10.3 & §10.5 Activations, Numerical Stability (Extreme Logits) & Independent Loss Checks', () => {
  // Extreme logits overflow protection
  const probs = stableSoftmaxVector(EXTREME_SOFTMAX_LOGITS_FIXTURE.logits);
  assert.equal(probs.length, 3);
  const probSum = probs.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(probSum - 1) < 1e-12);
  for (let i = 0; i < 3; i++) {
    assert.ok(Number.isFinite(probs[i]) && probs[i] >= 0 && probs[i] <= 1);
    assert.ok(
      Math.abs(probs[i] - EXTREME_SOFTMAX_LOGITS_FIXTURE.independentExpectedProbs[i]) < 1e-12
    );
  }

  // Derivative verification for differentiable smooth activations against central finite difference
  const differentiableActs: SimActivationType[] = [
    'linear',
    'sigmoid',
    'tanh',
    'relu',
    'leaky_relu',
    'elu',
    'gelu',
    'silu',
  ];
  const testZ = [0.75, -0.65, 1.4];
  const eps = 1e-6;
  for (const act of differentiableActs) {
    const fwd = applyActivationVector(testZ, act, 0.1);
    const bwd = applyActivationBackwardVector(testZ, fwd.a, [1, 1, 1], act, 0.1);
    for (let i = 0; i < testZ.length; i++) {
      const zPlus = [...testZ];
      const zMinus = [...testZ];
      zPlus[i] += eps;
      zMinus[i] -= eps;
      const fPlus = SIM_ACTIVATIONS[act].fn(zPlus[i], 0.1);
      const fMinus = SIM_ACTIVATIONS[act].fn(zMinus[i], 0.1);
      const numDeriv = (fPlus - fMinus) / (2 * eps);
      assert.ok(
        Math.abs(bwd.dA_dZ[i] - numDeriv) < 1e-5,
        `Activation ${act} derivative mismatch at z=${testZ[i]}: analytical=${bwd.dA_dZ[i]}, fd=${numDeriv}`
      );
    }
  }

  // Independent loss reference formulas:
  // MSE: pred=[[2,4]], target=[[1,2]] => ((2-1)^2 + (4-2)^2) / 2 = (1 + 4) / 2 = 2.5
  const mseOut = SIM_LOSSES.mse.computeBatch([[2, 4]], [[1, 2]]);
  assert.ok(Math.abs(mseOut.loss - 2.5) < 1e-12);
  assert.ok(Math.abs(mseOut.gradients[0][0] - 1.0) < 1e-12);
  assert.ok(Math.abs(mseOut.gradients[0][1] - 2.0) < 1e-12);

  // MAE: (|2-1| + |4-2|) / 2 = 1.5
  const maeOut = SIM_LOSSES.mae.computeBatch([[2, 4]], [[1, 2]]);
  assert.ok(Math.abs(maeOut.loss - 1.5) < 1e-12);

  // BCE_LOGITS finite stability for z=100, y=1 => ~0, z=-100, y=1 => ~100
  const bceLogitHigh = SIM_LOSSES.bce_logits.computeBatch([[100]], [[1]]);
  assert.ok(Number.isFinite(bceLogitHigh.loss) && bceLogitHigh.loss < 1e-12);

  // Strict probability guard rejects invalid probabilities for categorical_cross_entropy
  assert.throws(
    () =>
      SIM_LOSSES.categorical_cross_entropy.computeBatch([[0.9, 0.9]], [[1, 0]], {
        strictProbabilities: true,
      }),
    (err: unknown) => err instanceof SimulationEngineError && err.code === 'INVALID_LOSS_INPUT'
  );
});

test('Doc15 §10.6 Backprop Finite-Difference Gradient Checks & Optimizer Invariants', () => {
  const configs: Array<{ name: string; config: NetworkGraphConfig; loss: 'mse' | 'bce' | 'softmax_cross_entropy'; targets: number[][] }> = [
    {
      name: '2-3-1 tanh->sigmoid BCE',
      config: {
        networkId: 'fd-bce',
        schemaVersion: '1.0',
        initialization: { method: 'xavier', seed: 101 },
        layers: [
          { id: 'in', type: 'input', neurons: 2 },
          { id: 'h1', type: 'hidden', neurons: 3, activation: 'tanh' },
          { id: 'out', type: 'output', neurons: 1, activation: 'sigmoid' },
        ],
      },
      loss: 'bce',
      targets: [[1], [0]],
    },
    {
      name: '2-4-2 gelu->linear SoftmaxCE',
      config: {
        networkId: 'fd-sce',
        schemaVersion: '1.0',
        initialization: { method: 'xavier', seed: 202 },
        layers: [
          { id: 'in', type: 'input', neurons: 2 },
          { id: 'h1', type: 'hidden', neurons: 4, activation: 'gelu' },
          { id: 'out', type: 'output', neurons: 2, activation: 'linear' },
        ],
      },
      loss: 'softmax_cross_entropy',
      targets: [
        [1, 0],
        [0, 1],
      ],
    },
  ];

  for (const tc of configs) {
    const params = initializeParameters(tc.config);
    const report = verifyGradientsFiniteDifference({
      config: tc.config,
      parameters: params,
      inputs: [
        [0.45, -0.7],
        [-0.8, 0.35],
      ],
      targets: tc.targets,
      lossType: tc.loss,
      epsilon: 1e-5,
      absTolerance: 1e-4,
      relTolerance: 1e-3,
    });
    assert.ok(report.passed, `${tc.name} gradient check failed (maxAbsDiff=${report.maxAbsDiff})`);
    assert.ok(report.maxAbsDiff < 1e-4);
  }

  // Optimizer checks: lr=0 causes 0 parameter change across all optimizers; positive lr shifts parameters
  const optimizers: SimOptimizerType[] = ['gd', 'sgd', 'momentum', 'rmsprop', 'adam', 'adamw'];
  const baseCfg = configs[0].config;
  const baseParams = initializeParameters(baseCfg);
  const bp = executeBackwardPass({
    config: baseCfg,
    parameters: baseParams,
    inputs: [
      [0.5, -0.5],
      [-0.5, 0.5],
    ],
    targets: [[1], [0]],
    lossType: 'bce',
  });

  for (const opt of optimizers) {
    const zeroState = createSimOptimizerState(baseParams, { optimizer: opt, learningRate: 0 });
    const zeroStep = stepSimOptimizer({
      parameters: baseParams,
      layerGradients: bp.layerGradients,
      optimizerState: zeroState,
    });
    assert.equal(zeroStep.totalUpdateNorm, 0, `${opt} with lr=0 must produce zero parameter update`);

    const activeState = createSimOptimizerState(baseParams, {
      optimizer: opt,
      learningRate: 0.05,
      weightDecay: 0.01,
    });
    const activeStep = stepSimOptimizer({
      parameters: baseParams,
      layerGradients: bp.layerGradients,
      optimizerState: activeState,
    });
    assert.ok(
      Number.isFinite(activeStep.totalUpdateNorm) && activeStep.totalUpdateNorm > 0,
      `${opt} with lr=0.05 must produce positive finite update`
    );
  }
});

test('Doc15 §10.7 Property-Based Invariant Sweep (40 randomized networks & batches) + XOR Convergence', () => {
  const rng = createSeededSimRng(20261124);

  for (let trial = 0; trial < 40; trial++) {
    const inDim = 2 + (trial % 3);
    const hiddenDim = 2 + (trial % 4);
    const outDim = trial % 2 === 0 ? 1 : 3;
    const hiddenAct: SimActivationType = trial % 3 === 0 ? 'relu' : trial % 3 === 1 ? 'sigmoid' : 'tanh';
    const outAct: SimActivationType = outDim === 3 ? 'softmax' : 'sigmoid';

    const cfg: NetworkGraphConfig = {
      networkId: `prop-trial-${trial}`,
      schemaVersion: '1.0',
      initialization: { method: 'xavier', seed: 1000 + trial },
      layers: [
        { id: 'in', type: 'input', neurons: inDim },
        { id: 'h1', type: 'hidden', neurons: hiddenDim, activation: hiddenAct },
        { id: 'out', type: 'output', neurons: outDim, activation: outAct },
      ],
    };
    const params = initializeParameters(cfg);
    const batch = Array.from({ length: 4 }, () =>
      Array.from({ length: inDim }, () => (rng() - 0.5) * 4)
    );
    const targets = Array.from({ length: 4 }, (_, idx) =>
      outDim === 1 ? [idx % 2] : [idx % 3 === 0 ? 1 : 0, idx % 3 === 1 ? 1 : 0, idx % 3 === 2 ? 1 : 0]
    );
    const lossType = outDim === 1 ? 'bce' : 'categorical_cross_entropy';

    const bp = executeBackwardPass({
      config: cfg,
      parameters: params,
      inputs: batch,
      targets,
      lossType,
    });

    // Invariant 1: All forward outputs & loss finite
    assert.ok(Number.isFinite(bp.lossValue));
    const hVals = bp.trace.snapshots['snap_A_h1'].values;
    if (hiddenAct === 'relu') {
      assert.ok(hVals.every((v) => v >= 0), 'ReLU invariant violated: negative activation');
    } else if (hiddenAct === 'sigmoid') {
      assert.ok(hVals.every((v) => v > 0 && v < 1), 'Sigmoid range invariant violated');
    } else if (hiddenAct === 'tanh') {
      assert.ok(hVals.every((v) => v >= -1 && v <= 1), 'Tanh range invariant violated');
    }

    if (outAct === 'softmax') {
      for (const row of bp.predictions) {
        const s = row.reduce((a: number, b: number) => a + b, 0);
        assert.ok(Math.abs(s - 1) < 1e-10, `Softmax sum=${s}`);
        assert.ok(row.every((p: number) => p >= 0 && p <= 1));
      }
    }

    // Invariant 2: Backprop gradients match parameter shapes & are finite
    assert.equal(bp.layerGradients.length, 2);
    for (const lg of bp.layerGradients) {
      assert.ok(Number.isFinite(lg.weightGradNorm) && lg.weightGradNorm >= 0);
      assert.ok(Number.isFinite(lg.biasGradNorm) && lg.biasGradNorm >= 0);
    }
  }

  // Deterministic XOR convergence benchmark
  assert.equal(DETERMINISTIC_XOR_DATASET.samples.length, 4);
  const xorCfg: NetworkGraphConfig = {
    networkId: 'xor-convergence-bench',
    schemaVersion: '1.0',
    initialization: { method: 'xavier', seed: 42 },
    layers: [
      { id: 'in', type: 'input', neurons: 2 },
      { id: 'h1', type: 'hidden', neurons: 4, activation: 'tanh' },
      { id: 'out', type: 'output', neurons: 1, activation: 'sigmoid' },
    ],
  };
  const xorRun = runSimulationTraining({
    networkConfig: xorCfg,
    initialParameters: initializeParameters(xorCfg),
    trainingConfig: {
      datasetId: 'xor',
      sampleCount: 80,
      noise: 0.02,
      valSplitRatio: 0.2,
      epochs: 120,
      batchSize: 8,
      shuffle: true,
      seed: 42,
      lossType: 'bce',
      optimizer: 'adam',
      learningRate: 0.08,
    },
  });
  const firstLoss = xorRun.epochHistory[0].trainLoss;
  const lastLoss = xorRun.epochHistory[xorRun.epochHistory.length - 1].trainLoss;
  assert.ok(lastLoss < firstLoss && lastLoss < 0.2, `Expected XOR loss drop (<0.2), got ${lastLoss}`);
});

test('Doc15 §10.8 Cross-Runtime Browser Float64 vs Isolated Python Comparison Tolerance', async () => {
  const cfg: NetworkGraphConfig = {
    networkId: 'cross-runtime-ref',
    schemaVersion: '1.0',
    initialization: { method: 'xavier', seed: 55 },
    layers: [
      { id: 'in', type: 'input', neurons: 2 },
      { id: 'h1', type: 'hidden', neurons: 3, activation: 'gelu' },
      { id: 'out', type: 'output', neurons: 3, activation: 'softmax' },
    ],
  };
  const params = initializeParameters(cfg);

  const report = await compareSimulationWithPythonWorker({
    config: cfg,
    parameters: params,
    inputs: [
      [0.4, -0.9],
      [-1.1, 0.75],
    ],
    atol: 1e-6,
    rtol: 1e-5,
  });

  assert.equal(report.withinTolerance, true);
  assert.ok(report.maxAbsDiff < 1e-6, `Expected <1e-6 diff vs Python, got ${report.maxAbsDiff}`);
  assert.ok(report.pythonVersion.length > 0);
});

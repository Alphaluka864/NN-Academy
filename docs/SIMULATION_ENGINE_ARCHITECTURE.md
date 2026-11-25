# Document 08: Neural Network Simulation Engine Architecture
**Project:** Neural Network Engineering Academy  
**Engine Package:** `src/engine/simulation/` (`types.ts`, `tensor.ts`, `activations.ts`, `losses.ts`, `network.ts`, `engine.ts`, `index.ts`)  
**Engine Version:** `SIMULATION_ENGINE_VERSION = 1.0.0` · **Trace Schema:** `1.0` · **Config Schema:** `1.0`  
**UI Workbench:** `src/components/labs/SimulationEngineLab.tsx` (`LabId: 'simulation-engine'`)

---

## 1. Purpose and Responsibility Boundary

The Simulation Engine provides deterministic, inspectable, IEEE-754 double-precision (`Float64`) forward propagation, backpropagation, loss evaluation, finite-difference gradient verification, parameter initialization, optimization, and educational dataset training inside the browser—coupled cleanly with an isolated server-side Python numerical parity endpoint (`POST /api/v1/simulations/compare-python`).

Clear separation between execution environments is strictly maintained:
- **Browser TypeScript Simulation (`src/engine/simulation/`):** Immediate-feedback computation, step-by-step trace playback, interactive weight/bias manipulation, gradient inspection, and small dataset loops (capped by `SimulationResourceLimits`: max 12 layers, 64 neurons/layer, 4,096 parameters, batch size 256, 500 epochs).
- **Isolated Server Python Worker (`/usr/bin/python3 -I`):** Independent numerical cross-verification and larger script/training workloads executed in ephemeral temporary directories with stripped environment variables and timeout/memory limits.

---

## 2. Canonical Tensor & Weight Layout Conventions

1. **Batch-First Activation Tensors:** Inputs and activations have shape `[batchSize, featureDim]`. Single-sample vectors `[featureDim]` are normalized transparently to `[1, featureDim]`.
2. **PyTorch-Compatible Weight Matrices `[out_neurons, in_neurons]`:** Layer `l` stores `weights` as a 2D array of shape `[outNeurons, inNeurons]` and `biases` of shape `[outNeurons]`. For sample `a`:
   - `z_i = sum_j (W[i, j] * a_prev[j]) + b[i]`
   - Directly matches `torch.nn.Linear(inNeurons, outNeurons)` weights and enables zero-transpose export in `exportSimulationToPyTorch(...)`.

---

## 3. Core Subsystems

| Module | Responsibilities | Key Exports |
|---|---|---|
| `types.ts` | Contracts, typed error codes, trace/snapshot schemas | `SimulationEngineError`, `NetworkGraphConfig`, `ExecutionTrace`, `TensorSnapshotRef`, `ExperimentSnapshotRecord` |
| `tensor.ts` | Shape/bounds validation, Float64 storage, linear algebra, finite checks | `createTensor`, `matmul`, `matvec`, `transposeTensor`, `broadcastAddBias`, `createSnapshotRef`, `DEFAULT_SIMULATION_LIMITS` |
| `activations.ts` | Element-wise activations + analytical derivatives & stable Softmax Jacobian | `SIM_ACTIVATIONS` (`linear`, `step`, `sigmoid`, `tanh`, `relu`, `leaky_relu`, `elu`, `softmax`, `gelu`, `silu`) |
| `losses.ts` | Forward loss & `dL/dY` gradients with probability/logit safety | `SIM_LOSSES` (`mse`, `mae`, `bce`, `bce_logits`, `categorical_cross_entropy`, `softmax_cross_entropy`, `huber`) |
| `network.ts` | Graph topology validator, deterministic Mulberry32 PRNG, 6 initializers, param mutators | `validateNetworkGraph`, `initializeParameters` (`zeros`, `constant`, `random_uniform`, `random_normal`, `xavier`, `he`), `setSingleWeight`, `setSingleBias` |
| `engine.ts` | Forward/backward engines, finite-diff verifier, 7 optimizers, datasets, snapshots, PyTorch export, tolerance comparator | `executeForwardPass`, `executeBackwardPass`, `verifyGradientsFiniteDifference`, `stepSimOptimizer`, `runSimulationTraining`, `createExperimentSnapshot`, `reproduceExperimentFromSnapshot`, `buildVisualizationModel`, `exportSimulationToPyTorch`, `compareOutputsWithinTolerance` |

---

## 4. Typed Engine Error Codes

All invalid topologies, mismatched dimensions, non-finite numbers, resource limits, and cancellations raise `SimulationEngineError` with one of nine explicit codes:

- `INVALID_NETWORK`
- `INVALID_TENSOR_SHAPE`
- `UNSUPPORTED_OPERATION`
- `INVALID_ACTIVATION`
- `NUMERICAL_ERROR`
- `INVALID_LOSS_INPUT`
- `GRADIENT_ERROR`
- `RESOURCE_LIMIT`
- `EXECUTION_CANCELLED`

---

## 5. Cross-Runtime Precision & PyTorch Comparison

Browser simulations evaluate IEEE-754 `float64` operations, whereas PyTorch defaults to `float32`. `compareOutputsWithinTolerance` and `POST /api/v1/simulations/compare-python` validate cross-runtime equivalence using mixed absolute + relative tolerances:

```
|browser - python| <= atol (1e-5) + rtol (1e-4) * |python|
```

All outputs from `executeForwardPass` match isolated Python reference evaluation within floating-point precision (~`1e-15` in Float64).

---

## 6. Execution Trace & Reproducibility

Every forward/backward pass emits an immutable `ExecutionTrace` linking each `OperationTrace` (`input_load`, `matmul`, `bias_add`, `activation`, `loss`, `backward_layer`, `gradient_norm`) to cloned `TensorSnapshotRef` entries, ensuring UI stepping never aliases mutated arrays. Experiment configurations and parameters serialize via `createExperimentSnapshot` and replay bit-identically via `reproduceExperimentFromSnapshot`.

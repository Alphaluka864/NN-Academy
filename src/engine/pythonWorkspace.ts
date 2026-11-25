import {
  DatasetId,
  applyBatchTrainingStep,
  createMLP,
  createOptimizerMemory,
  evaluateDataset,
  generateDataset,
} from './mlp';

export interface PythonExecVariable {
  name: string;
  pyType: string;
  shape: string;
  sizeBytes: number;
  preview: string;
}

export interface PythonExecPlotPoint {
  epoch: number;
  trainLoss: number;
  valLoss: number | null;
  valAcc: number | null;
}

export interface PythonExecException {
  type: string;
  message: string;
  line: number | null;
  traceback: string;
  hint: string;
}

export interface PythonExportedModel {
  format: string;
  activation?: string;
  W1?: number[][];
  b1?: number[];
  W2?: number[][];
  b2?: number[];
  weights?: number[];
  bias?: number;
}

export type ExecutionJobState =
  | 'CREATED'
  | 'VALIDATED'
  | 'QUEUED'
  | 'SCHEDULED'
  | 'PREPARING'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCEL_REQUESTED'
  | 'CANCELLED'
  | 'TIMED_OUT'
  | 'RESOURCE_EXHAUSTED'
  | 'REJECTED';

export interface ExecutionLifecycleEntry {
  state: ExecutionJobState;
  timestamp: string;
}

export interface CollectedOutputArtifactMeta {
  id: string | null;
  filename: string;
  kind: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  contentBase64?: string;
}

export interface PythonExecResponse {
  jobId?: string;
  correlationId?: string;
  jobType?: string;
  runtimeProfileId?: string;
  runtimeImageDigest?: string | null;
  datasetVersionId?: string | null;
  isolationDriver?: 'process-sandbox' | 'docker-container';
  lifecycleState?: ExecutionJobState;
  stateHistory?: ExecutionLifecycleEntry[];
  checkpointArtifactId?: string | null;
  collectedArtifacts?: CollectedOutputArtifactMeta[];
  resourceLimits?: {
    cpuLimitSec: number;
    dataLimitMB: number;
    timeoutMs: number;
    maxOutputBytes: number;
  };
  reproducibility?: {
    codeSha256?: string;
    runtimeProfileId?: string;
    runtimeImageRef?: string;
    runtimeImageDigest?: string;
    isolationDriver?: string;
    pythonVersion?: string;
    randomSeed?: number;
    reproducibilityLevel?: string;
    reproducibilityNote?: string;
    datasetVersionId?: string | null;
    datasetChecksumSha256?: string | null;
    [key: string]: unknown;
  };
  executionMetrics?: {
    queueWaitMs: number | null;
    startupMs: number | null;
    executionMs: number | null;
    peakMemoryKb: number | null;
    outputBytes: number | null;
    artifactCount: number;
  };
  executionEnvironment: string;
  pythonVersion: string;
  numpyInstalled: boolean;
  torchInstalled: boolean;
  durationMs: number;
  startupMs?: number;
  executionMs?: number;
  peakMemoryKb?: number;
  outputBytes?: number;
  stdout: string;
  stderr: string;
  variables: PythonExecVariable[];
  plotHistory: PythonExecPlotPoint[];
  exportedModel: PythonExportedModel | null;
  profileSummary: Record<string, number | string> | null;
  exception: PythonExecException | null;
}

export interface SavedPythonExperiment {
  id: string;
  experimentStatus?: 'ORIGINAL' | 'REPEATED' | 'FAILED';
  title: string;
  stageNumber: number;
  datasetId: DatasetId;
  datasetVersion?: string;
  seed?: number;
  pythonVersion?: string;
  jobId?: string | null;
  correlationId?: string | null;
  hypothesis?: string;
  observations?: string;
  durationMs: number;
  valAcc: number | null;
  finalLoss: number | null;
  executionEnvironment: string;
  code: string;
  exportedModel: PythonExportedModel | null;
  createdAt: string;
}

export interface PythonStagePreset {
  stage: number;
  id: string;
  shortTitle: string;
  title: string;
  objective: string;
  datasetId: DatasetId;
  runtimeNote: string;
  pythonCode: string;
  referenceEquivalent?: string;
}

export const BUGGY_DEBUG_PRESET = `# Debugging Practice: Fix the Numerical Domain & Index Exceptions
train_data, val_data = load_dataset()
weights = [0.8, -0.5]
bias = 0.2

def bce_loss(p, y):
    # BUG 1: When p == 0.0 or p == 1.0, math.log(0) raises ValueError: math domain error!
    # Fix: clamp p = min(1.0 - 1e-7, max(1e-7, p))
    return -(y * math.log(p) + (1.0 - y) * math.log(1.0 - p))

sample_x, sample_y = train_data[0]
# Intentional extreme logit triggers p -> 1.0 rounding in float64
p_extreme = 1.0
loss_val = bce_loss(p_extreme, sample_y)
print(f"Loss = {loss_val:.4f}")
`;

export const PYTHON_PROGRESSION_STAGES: PythonStagePreset[] = [
  {
    stage: 1,
    id: 'stage-1-neuron',
    shortTitle: '1. Neuron (Python)',
    title: 'Stage 1 · Single Artificial Neuron in Python',
    objective:
      'Implement weighted sum z = w·x + b, sigmoid activation, binary cross-entropy, and one manual gradient step.',
    datasetId: 'linear',
    runtimeNote: 'Executes natively in isolated Python 3.11.2 server worker.',
    pythonCode: `# Stage 1: Single Artificial Neuron in Pure Python
weights = [0.65, -0.40]
bias = -0.15
x = [1.2, -0.8]
y_true = 1.0
lr = 0.25

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, z))))

z = weights[0] * x[0] + weights[1] * x[1] + bias
y_hat = sigmoid(z)
loss_before = -(y_true * math.log(y_hat + 1e-8) + (1.0 - y_true) * math.log(1.0 - y_hat + 1e-8))

# Analytical gradients for BCE + Sigmoid: dL/dz = (y_hat - y_true)
dz = y_hat - y_true
grad_w0 = dz * x[0]
grad_w1 = dz * x[1]
grad_b = dz

weights[0] -= lr * grad_w0
weights[1] -= lr * grad_w1
bias -= lr * grad_b

z_after = weights[0] * x[0] + weights[1] * x[1] + bias
y_after = sigmoid(z_after)
loss_after = -(y_true * math.log(y_after + 1e-8) + (1.0 - y_true) * math.log(1.0 - y_after + 1e-8))

history = [
    {"epoch": 1, "train_loss": loss_before},
    {"epoch": 2, "train_loss": loss_after},
]
print(f"z={z:.4f} -> y_hat={y_hat:.4f} | Loss: {loss_before:.4f} -> {loss_after:.4f}")
print(f"Updated weights={[round(w, 4) for w in weights]}, bias={bias:.4f}")
`,
  },
  {
    stage: 2,
    id: 'stage-2-matrix',
    shortTitle: '2. Matrix Ops',
    title: 'Stage 2 · Matrix Operations & Broadcasting (Python vs NumPy)',
    objective:
      'Build explicit 2D matrix multiplication X @ W + b and inspect tensor output shapes alongside the NumPy reference.',
    datasetId: 'xor',
    runtimeNote: 'Executes explicit matrix loops in Python 3.11.2; inspect NumPy syntax side-by-side.',
    pythonCode: `# Stage 2: Batched Linear Projection Z = X @ W + b
train_data, _ = load_dataset()
X = [pt[0] for pt in train_data[:6]]  # Shape: [6, 2]
W = [[0.8, -0.5, 0.3], [-0.4, 0.9, -0.7]]  # Shape: [2, 3]
b = [0.1, -0.2, 0.05]                      # Broadcast: [3]

def matmul(A, B):
    rows_a, cols_a = len(A), len(A[0])
    rows_b, cols_b = len(B), len(B[0])
    assert cols_a == rows_b, f"Shape mismatch: {cols_a} != {rows_b}"
    return [[sum(A[i][k] * B[k][j] for k in range(cols_a)) for j in range(cols_b)] for i in range(rows_a)]

t0 = time.perf_counter()
for _ in range(100):
    M = matmul(X, W)
    Z = [[M[i][j] + b[j] for j in range(len(b))] for i in range(len(M))]
elapsed_100x_ms = (time.perf_counter() - t0) * 1000.0

A_tanh = [[math.tanh(val) for val in row] for row in Z]
print(f"X={len(X)}x{len(X[0])} @ W={len(W)}x{len(W[0])} -> Z={len(Z)}x{len(Z[0])}")
print(f"100 batched matmuls took {elapsed_100x_ms:.3f} ms in pure Python")
print("First transformed row:", [round(v, 4) for v in A_tanh[0]])
`,
    referenceEquivalent: `import numpy as np

X = np.array(train_inputs)           # (N, 2)
W = np.random.randn(2, 3) * 0.5      # (2, 3)
b = np.array([0.1, -0.2, 0.05])      # (3,)
Z = X @ W + b                        # BLAS SGEMM + broadcasting
A = np.tanh(Z)`,
  },
  {
    stage: 3,
    id: 'stage-3-forward',
    shortTitle: '3. Forward Pass',
    title: 'Stage 3 · Multi-Layer Forward Propagation',
    objective:
      'Load a real train/val dataset and trace intermediate layer shapes Z1, A1, Z2, and predicted probabilities Y_hat.',
    datasetId: 'xor',
    runtimeNote: 'Executes in Python 3.11.2 on loaded dataset rows.',
    pythonCode: `# Stage 3: Multi-Layer Forward Propagation [2 -> 4 -> 1]
train_data, val_data = load_dataset()
rng = random.Random(42)
W1 = [[rng.uniform(-0.9, 0.9) for _ in range(2)] for _ in range(4)]
b1 = [0.0] * 4
W2 = [[rng.uniform(-0.9, 0.9) for _ in range(4)]]
b2 = [0.0]

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, z))))

Z1_batch, A1_batch, Y_hat = [], [], []
for x, y in val_data[:6]:
    z1 = [W1[i][0]*x[0] + W1[i][1]*x[1] + b1[i] for i in range(4)]
    a1 = [math.tanh(v) for v in z1]
    z2 = sum(W2[0][i] * a1[i] for i in range(4)) + b2[0]
    p = sigmoid(z2)
    Z1_batch.append(z1)
    A1_batch.append(a1)
    Y_hat.append(round(p, 4))

print(f"Loaded train={len(train_data)}, val={len(val_data)}")
print("Val predictions (first 6):", Y_hat)
print("Val true labels (first 6):", [y for _, y in val_data[:6]])
`,
  },
  {
    stage: 4,
    id: 'stage-4-backprop',
    shortTitle: '4. Manual Backprop',
    title: 'Stage 4 · Manual Backpropagation & Numerical Grad Check',
    objective:
      'Compute analytical parameter gradients via reverse-mode chain rule and prove correctness against finite differences.',
    datasetId: 'xor',
    runtimeNote: 'Executes analytical vs finite-difference verification in Python 3.11.2.',
    pythonCode: `# Stage 4: Manual Backprop + Finite-Difference Verification
rng = random.Random(42)
W1 = [[rng.uniform(-0.8, 0.8) for _ in range(2)] for _ in range(3)]
b1 = [0.0] * 3
W2 = [[rng.uniform(-0.8, 0.8) for _ in range(3)]]
b2 = [0.0]

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, z))))

def forward_loss(x, y):
    z1 = [W1[i][0]*x[0] + W1[i][1]*x[1] + b1[i] for i in range(3)]
    a1 = [math.tanh(v) for v in z1]
    z2 = sum(W2[0][i] * a1[i] for i in range(3)) + b2[0]
    p = min(1.0 - 1e-7, max(1e-7, sigmoid(z2)))
    loss = -(y * math.log(p) + (1.0 - y) * math.log(1.0 - p))
    return a1, p, loss

x_probe, y_probe = [0.85, -0.75], 1.0
a1, p, loss = forward_loss(x_probe, y_probe)

# Reverse-mode chain rule
dz2 = p - y_probe
dW2 = [[dz2 * a1[i] for i in range(3)]]
db2 = [dz2]
dW1 = []
db1 = []
for i in range(3):
    da1 = dz2 * W2[0][i]
    dz1 = da1 * (1.0 - a1[i] * a1[i])  # tanh'(z) = 1 - tanh^2(z)
    db1.append(dz1)
    dW1.append([dz1 * x_probe[0], dz1 * x_probe[1]])

# Numerical finite difference on W1[0][0]
eps = 1e-5
orig = W1[0][0]
W1[0][0] = orig + eps; _, _, lp = forward_loss(x_probe, y_probe)
W1[0][0] = orig - eps; _, _, lm = forward_loss(x_probe, y_probe)
W1[0][0] = orig
numerical_g = (lp - lm) / (2.0 * eps)
analytical_g = dW1[0][0]
grad_abs_diff = abs(analytical_g - numerical_g)

print(f"Analytical dL/dW1[0,0] = {analytical_g:.8f}")
print(f"Numerical  dL/dW1[0,0] = {numerical_g:.8f}")
print(f"Verification Error     = {grad_abs_diff:.2e} ({'PASS' if grad_abs_diff < 1e-6 else 'FAIL'})")
`,
  },
  {
    stage: 5,
    id: 'stage-5-training-loop',
    shortTitle: '5. Training Loop',
    title: 'Stage 5 · Full Neural Network Training Loop & Model Export',
    objective:
      'Train a [2, 6, 1] MLP with Adam on loaded train/val splits, plot loss & val accuracy, and export model_state.',
    datasetId: 'xor',
    runtimeNote: 'Trains end-to-end inside Python 3.11.2 and exposes live checkpoint for export & inference probing.',
    pythonCode: `# Stage 5: Complete [2, 6, 1] MLP Training Loop (Adam)
train_data, val_data = load_dataset()
hidden = 6
epochs = 50
lr = 0.08
activation_name = 'tanh'
rng = random.Random(42)

scale = math.sqrt(6.0 / (2 + hidden))
W1 = [[rng.uniform(-scale, scale) for _ in range(2)] for _ in range(hidden)]
b1 = [0.0] * hidden
W2 = [[rng.uniform(-scale, scale) for _ in range(hidden)]]
b2 = [0.0]

mW1, vW1 = [[0.0]*2 for _ in range(hidden)], [[0.0]*2 for _ in range(hidden)]
mb1, vb1 = [0.0]*hidden, [0.0]*hidden
mW2, vW2 = [[0.0]*hidden], [[0.0]*hidden]
mb2, vb2 = [0.0], [0.0]

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, z))))

def eval_split(split):
    loss_s, hits = 0.0, 0
    for x, y in split:
        h = [math.tanh(W1[i][0]*x[0] + W1[i][1]*x[1] + b1[i]) for i in range(hidden)]
        p = min(1.0 - 1e-7, max(1e-7, sigmoid(sum(W2[0][i]*h[i] for i in range(hidden)) + b2[0])))
        loss_s += -(y * math.log(p) + (1.0 - y) * math.log(1.0 - p))
        hits += 1 if (1.0 if p >= 0.5 else 0.0) == y else 0
    n = max(1, len(split))
    return loss_s / n, hits / n

history = []
for ep in range(1, epochs + 1):
    gW1 = [[0.0, 0.0] for _ in range(hidden)]
    gb1 = [0.0]*hidden
    gW2, gb2 = [[0.0]*hidden], [0.0]
    ntr = max(1, len(train_data))
    for x, y in train_data:
        h = [math.tanh(W1[i][0]*x[0] + W1[i][1]*x[1] + b1[i]) for i in range(hidden)]
        p = sigmoid(sum(W2[0][i]*h[i] for i in range(hidden)) + b2[0])
        dz2 = (p - y) / ntr
        gb2[0] += dz2
        for i in range(hidden):
            gW2[0][i] += dz2 * h[i]
            dz1 = (dz2 * W2[0][i]) * (1.0 - h[i]*h[i])
            gb1[i] += dz1
            gW1[i][0] += dz1 * x[0]
            gW1[i][1] += dz1 * x[1]

    b1c, b2c = 1.0 - (0.9 ** ep), 1.0 - (0.999 ** ep)
    for i in range(hidden):
        for j in range(2):
            mW1[i][j] = 0.9*mW1[i][j] + 0.1*gW1[i][j]
            vW1[i][j] = 0.999*vW1[i][j] + 0.001*(gW1[i][j]**2)
            W1[i][j] -= lr*(mW1[i][j]/b1c)/(math.sqrt(vW1[i][j]/b2c)+1e-8)
        mb1[i] = 0.9*mb1[i] + 0.1*gb1[i]
        vb1[i] = 0.999*vb1[i] + 0.001*(gb1[i]**2)
        b1[i] -= lr*(mb1[i]/b1c)/(math.sqrt(vb1[i]/b2c)+1e-8)
        mW2[0][i] = 0.9*mW2[0][i] + 0.1*gW2[0][i]
        vW2[0][i] = 0.999*vW2[0][i] + 0.001*(gW2[0][i]**2)
        W2[0][i] -= lr*(mW2[0][i]/b1c)/(math.sqrt(vW2[0][i]/b2c)+1e-8)
    mb2[0] = 0.9*mb2[0] + 0.1*gb2[0]
    vb2[0] = 0.999*vb2[0] + 0.001*(gb2[0]**2)
    b2[0] -= lr*(mb2[0]/b1c)/(math.sqrt(vb2[0]/b2c)+1e-8)

    tl, _ = eval_split(train_data)
    vl, va = eval_split(val_data)
    history.append({"epoch": ep, "train_loss": round(tl, 5), "val_loss": round(vl, 5), "val_acc": round(va, 4)})

final_val_loss, final_val_acc = eval_split(val_data)
model_state = {"format": "nna-python-mlp-v1", "activation": activation_name, "W1": W1, "b1": b1, "W2": W2, "b2": b2}
print(f"Trained {epochs} epochs | final_val_loss={final_val_loss:.4f} | final_val_acc={final_val_acc*100:.1f}%")
`,
  },
  {
    stage: 6,
    id: 'stage-6-pytorch',
    shortTitle: '6. PyTorch Rebuild',
    title: 'Stage 6 · Rebuild Architecture Using PyTorch nn.Module',
    objective:
      'Author an idiomatic PyTorch nn.Module + Adam training loop. Probes live container torch availability honestly—never fakes JS execution as PyTorch.',
    datasetId: 'xor',
    runtimeNote:
      'Executes real torch if installed on server; otherwise returns authentic ModuleNotFoundError & exports standalone .py.',
    pythonCode: `# Stage 6: PyTorch nn.Module Rebuild
import torch
import torch.nn as nn

torch.manual_seed(42)
train_data, val_data = load_dataset()

X_tr = torch.tensor([x for x, _ in train_data], dtype=torch.float32)
y_tr = torch.tensor([[y] for _, y in train_data], dtype=torch.float32)
X_va = torch.tensor([x for x, _ in val_data], dtype=torch.float32)
y_va = torch.tensor([[y] for _, y in val_data], dtype=torch.float32)

class MLPClassifier(nn.Module):
    def __init__(self, hidden=6):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(2, hidden),
            nn.Tanh(),
            nn.Linear(hidden, 1),
        )

    def forward(self, x):
        return self.net(x)

model = MLPClassifier(hidden=6)
criterion = nn.BCEWithLogitsLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.08)

history = []
for ep in range(1, 51):
    optimizer.zero_grad()
    logits = model(X_tr)
    loss = criterion(logits, y_tr)
    loss.backward()
    optimizer.step()
    with torch.no_grad():
        val_logits = model(X_va)
        val_loss = criterion(val_logits, y_va).item()
        val_acc = ((torch.sigmoid(val_logits) >= 0.5).float() == y_va).float().mean().item()
    history.append({"epoch": ep, "train_loss": loss.item(), "val_loss": val_loss, "val_acc": val_acc})

print(f"PyTorch Final Val Acc: {history[-1]['val_acc']*100:.1f}%")
`,
  },
  {
    stage: 7,
    id: 'stage-7-profile',
    shortTitle: '7. Profile Code',
    title: 'Stage 7 · Profile Python Implementation (Phase Timing & cProfile)',
    objective:
      'Instrument Forward, Backprop, Optimizer Step, and Validation phases using time.perf_counter() and cProfile.',
    datasetId: 'circle',
    runtimeNote: 'Measures real CPython 3.11.2 per-phase microsecond latencies on the server.',
    pythonCode: `# Stage 7: Phase-Level Performance Profiling in Python 3.11.2
import cProfile, pstats, io

train_data, val_data = load_dataset()
hidden = 8
epochs = 40
rng = random.Random(42)
W1 = [[rng.uniform(-0.8, 0.8) for _ in range(2)] for _ in range(hidden)]
b1 = [0.0] * hidden
W2 = [[rng.uniform(-0.8, 0.8) for _ in range(hidden)]]
b2 = [0.0]

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, z))))

prof = cProfile.Profile()
prof.enable()

fwd_ms = bwd_ms = step_ms = 0.0
history = []
for ep in range(1, epochs + 1):
    gW1 = [[0.0, 0.0] for _ in range(hidden)]
    gb1 = [0.0]*hidden
    gW2, gb2 = [[0.0]*hidden], [0.0]
    ntr = max(1, len(train_data))

    for x, y in train_data:
        t_f0 = time.perf_counter()
        h = [math.tanh(W1[i][0]*x[0] + W1[i][1]*x[1] + b1[i]) for i in range(hidden)]
        p = sigmoid(sum(W2[0][i]*h[i] for i in range(hidden)) + b2[0])
        fwd_ms += (time.perf_counter() - t_f0) * 1000.0

        t_b0 = time.perf_counter()
        dz2 = (p - y) / ntr
        gb2[0] += dz2
        for i in range(hidden):
            gW2[0][i] += dz2 * h[i]
            dz1 = (dz2 * W2[0][i]) * (1.0 - h[i]*h[i])
            gb1[i] += dz1
            gW1[i][0] += dz1 * x[0]
            gW1[i][1] += dz1 * x[1]
        bwd_ms += (time.perf_counter() - t_b0) * 1000.0

    t_s0 = time.perf_counter()
    for i in range(hidden):
        W1[i][0] -= 0.35 * gW1[i][0]
        W1[i][1] -= 0.35 * gW1[i][1]
        b1[i] -= 0.35 * gb1[i]
        W2[0][i] -= 0.35 * gW2[0][i]
    b2[0] -= 0.35 * gb2[0]
    step_ms += (time.perf_counter() - t_s0) * 1000.0
    history.append({"epoch": ep, "train_loss": round(abs(dz2) * ntr, 4)})

prof.disable()
total_ms = fwd_ms + bwd_ms + step_ms
samples_per_sec = (len(train_data) * epochs) / max(1e-6, total_ms / 1000.0)
profile_stats = {
    "forwardMs": round(fwd_ms, 2),
    "backwardMs": round(bwd_ms, 2),
    "updateMs": round(step_ms, 2),
    "totalComputeMs": round(total_ms, 2),
    "samplesPerSec": round(samples_per_sec, 1),
}

s_buf = io.StringIO()
pstats.Stats(prof, stream=s_buf).sort_stats('tottime').print_stats(6)
print(f"Forward={fwd_ms:.2f}ms | Backward={bwd_ms:.2f}ms | Step={step_ms:.2f}ms | Throughput={samples_per_sec:.0f} samples/s")
print(s_buf.getvalue())
`,
  },
  {
    stage: 8,
    id: 'stage-8-compare',
    shortTitle: '8. Compare Perf',
    title: 'Stage 8 · Cross-Runtime Computational Performance Comparison',
    objective:
      'Execute the server Python benchmark and compare measured latency/throughput against the separate Browser JS Simulation & native PyTorch BLAS specs.',
    datasetId: 'moons',
    runtimeNote:
      'Server Python execution runs on /usr/bin/python3; Browser JS comparison runs separately in V8.',
    pythonCode: `# Stage 8: Standardized Benchmark [2, 8, 1] x 50 Epochs
train_data, val_data = load_dataset()
hidden = 8
epochs = 50
lr = 0.08
rng = random.Random(42)

scale = math.sqrt(6.0 / (2 + hidden))
W1 = [[rng.uniform(-scale, scale) for _ in range(2)] for _ in range(hidden)]
b1 = [0.0] * hidden
W2 = [[rng.uniform(-scale, scale) for _ in range(hidden)]]
b2 = [0.0]
mW1, vW1 = [[0.0]*2 for _ in range(hidden)], [[0.0]*2 for _ in range(hidden)]
mb1, vb1 = [0.0]*hidden, [0.0]*hidden
mW2, vW2 = [[0.0]*hidden], [[0.0]*hidden]
mb2, vb2 = [0.0], [0.0]

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, z))))

t0 = time.perf_counter()
history = []
for ep in range(1, epochs + 1):
    gW1 = [[0.0, 0.0] for _ in range(hidden)]
    gb1 = [0.0]*hidden
    gW2, gb2 = [[0.0]*hidden], [0.0]
    ntr = max(1, len(train_data))
    for x, y in train_data:
        h = [math.tanh(W1[i][0]*x[0] + W1[i][1]*x[1] + b1[i]) for i in range(hidden)]
        p = sigmoid(sum(W2[0][i]*h[i] for i in range(hidden)) + b2[0])
        dz2 = (p - y) / ntr
        gb2[0] += dz2
        for i in range(hidden):
            gW2[0][i] += dz2 * h[i]
            dz1 = (dz2 * W2[0][i]) * (1.0 - h[i]*h[i])
            gb1[i] += dz1
            gW1[i][0] += dz1 * x[0]
            gW1[i][1] += dz1 * x[1]

    b1c, b2c = 1.0 - (0.9 ** ep), 1.0 - (0.999 ** ep)
    for i in range(hidden):
        for j in range(2):
            mW1[i][j] = 0.9*mW1[i][j] + 0.1*gW1[i][j]
            vW1[i][j] = 0.999*vW1[i][j] + 0.001*(gW1[i][j]**2)
            W1[i][j] -= lr*(mW1[i][j]/b1c)/(math.sqrt(vW1[i][j]/b2c)+1e-8)
        mb1[i] = 0.9*mb1[i] + 0.1*gb1[i]
        vb1[i] = 0.999*vb1[i] + 0.001*(gb1[i]**2)
        b1[i] -= lr*(mb1[i]/b1c)/(math.sqrt(vb1[i]/b2c)+1e-8)
        mW2[0][i] = 0.9*mW2[0][i] + 0.1*gW2[0][i]
        vW2[0][i] = 0.999*vW2[0][i] + 0.001*(gW2[0][i]**2)
        W2[0][i] -= lr*(mW2[0][i]/b1c)/(math.sqrt(vW2[0][i]/b2c)+1e-8)
    mb2[0] = 0.9*mb2[0] + 0.1*gb2[0]
    vb2[0] = 0.999*vb2[0] + 0.001*(gb2[0]**2)
    b2[0] -= lr*(mb2[0]/b1c)/(math.sqrt(vb2[0]/b2c)+1e-8)

    if ep % 5 == 0 or ep == 1:
        hits = 0
        vloss = 0.0
        for vx, vy in val_data:
            vh = [math.tanh(W1[i][0]*vx[0] + W1[i][1]*vx[1] + b1[i]) for i in range(hidden)]
            vp = min(1.0 - 1e-7, max(1e-7, sigmoid(sum(W2[0][i]*vh[i] for i in range(hidden)) + b2[0])))
            vloss += -(vy*math.log(vp) + (1.0-vy)*math.log(1.0-vp))
            hits += 1 if (1.0 if vp >= 0.5 else 0.0) == vy else 0
        history.append({"epoch": ep, "train_loss": round(vloss/max(1,len(val_data)), 5), "val_loss": round(vloss/max(1,len(val_data)), 5), "val_acc": round(hits/max(1,len(val_data)), 4)})

bench_ms = (time.perf_counter() - t0) * 1000.0
throughput = (len(train_data) * epochs) / max(1e-6, bench_ms / 1000.0)
profile_stats = {"benchMs": round(bench_ms, 2), "samplesPerSec": round(throughput, 1), "trainSamples": len(train_data)}
model_state = {"format": "nna-python-mlp-v1", "activation": "tanh", "W1": W1, "b1": b1, "W2": W2, "b2": b2}
print(f"Python Benchmark: {bench_ms:.2f} ms | {throughput:.0f} samples/s | Val Acc={history[-1]['val_acc']*100:.1f}%")
`,
  },
];

export function generatePyTorchExportFromModel(model: PythonExportedModel): string {
  if (model.W1 && model.b1 && model.W2 && model.b2) {
    const hidden = model.W1.length;
    const act = model.activation === 'relu' ? 'nn.ReLU()' : model.activation === 'sigmoid' ? 'nn.Sigmoid()' : 'nn.Tanh()';
    return [
      'import torch',
      'import torch.nn as nn',
      '',
      'class ExportedMLP(nn.Module):',
      '    def __init__(self):',
      '        super().__init__()',
      `        self.fc1 = nn.Linear(2, ${hidden})`,
      `        self.act1 = ${act}`,
      `        self.fc2 = nn.Linear(${hidden}, 1)`,
      '',
      '    def forward(self, x: torch.Tensor) -> torch.Tensor:',
      '        return torch.sigmoid(self.fc2(self.act1(self.fc1(x))))',
      '',
      'model = ExportedMLP()',
      'with torch.no_grad():',
      `    model.fc1.weight.copy_(torch.tensor(${JSON.stringify(model.W1)}, dtype=torch.float32))`,
      `    model.fc1.bias.copy_(torch.tensor(${JSON.stringify(model.b1)}, dtype=torch.float32))`,
      `    model.fc2.weight.copy_(torch.tensor(${JSON.stringify(model.W2)}, dtype=torch.float32))`,
      `    model.fc2.bias.copy_(torch.tensor(${JSON.stringify(model.b2)}, dtype=torch.float32))`,
      'model.eval()',
    ].join('\n');
  }
  return [
    'import torch',
    `# Exported weights (${model.format})`,
    `weights = torch.tensor(${JSON.stringify(model.weights ?? [])}, dtype=torch.float32)`,
    `bias = torch.tensor(${JSON.stringify(model.bias ?? 0)}, dtype=torch.float32)`,
  ].join('\n');
}

export function evaluateExportedPythonModel(
  model: PythonExportedModel,
  x1: number,
  x2: number
): number | null {
  const sig = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
  if (model.W1 && model.b1 && model.W2 && model.b2) {
    const act = model.activation ?? 'tanh';
    const h = model.W1.map((row, idx) => {
      const z = (row[0] ?? 0) * x1 + (row[1] ?? 0) * x2 + (model.b1?.[idx] ?? 0);
      if (act === 'relu') return Math.max(0, z);
      if (act === 'sigmoid') return sig(z);
      return Math.tanh(z);
    });
    const zOut = h.reduce((acc, hi, i) => acc + hi * (model.W2?.[0]?.[i] ?? 0), model.b2[0] ?? 0);
    return sig(zOut);
  }
  if (model.weights && typeof model.bias === 'number') {
    const z = (model.weights[0] ?? 0) * x1 + (model.weights[1] ?? 0) * x2 + model.bias;
    return sig(z);
  }
  return null;
}

export interface BrowserComparisonBenchmark {
  executionEnvironment: 'BROWSER JS SIMULATION';
  durationMs: number;
  samplesPerSec: number;
  finalValAcc: number;
  finalValLoss: number;
}

export function runBrowserComparisonBenchmark(
  datasetId: DatasetId,
  sampleCount = 80,
  noise = 0.08,
  hiddenUnits = 8,
  epochs = 50
): BrowserComparisonBenchmark {
  const t0 = performance.now();
  const data = generateDataset(datasetId, sampleCount, noise, 42).map((pt, i) => ({
    ...pt,
    split: (i % 5 === 0 ? 'val' : 'train') as 'train' | 'val',
  }));
  const trainPts = data.filter((p) => p.split === 'train');
  const net = createMLP([2, hiddenUnits, 1], 'tanh', 'sigmoid', 'xavier', 42);
  const mem = createOptimizerMemory(net);
  for (let ep = 0; ep < epochs; ep++) {
    applyBatchTrainingStep(net, mem, trainPts, {
      learningRate: 0.08,
      lossType: 'bce',
      optimizer: 'adam',
    });
  }
  const ev = evaluateDataset(net, data, 'bce');
  const durationMs = Math.max(0.05, performance.now() - t0);
  const samplesPerSec = (trainPts.length * epochs) / (durationMs / 1000);
  return {
    executionEnvironment: 'BROWSER JS SIMULATION',
    durationMs: Number(durationMs.toFixed(2)),
    samplesPerSec: Math.round(samplesPerSec),
    finalValAcc: ev.valAcc,
    finalValLoss: ev.valLoss,
  };
}

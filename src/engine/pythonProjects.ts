import {
  createMLP,
  createOptimizerMemory,
  applyBatchTrainingStep,
  evaluateDataset,
  generateDataset,
  countParameters,
  verifyAllLayerGradients,
  backpropSample,
} from './mlp';
import {
  CNN_KERNELS,
  SAMPLE_IMAGE_GRIDS,
  runConvolution2D,
  computeConv2DStats,
  runSelfAttention,
  computeAttentionHeadStats,
  simulateSystemsProfile,
} from './architectures';

export type ProjectId =
  | 'xor-mlp'
  | 'backprop-gradcheck'
  | 'cnn-edge-pipeline'
  | 'causal-attention'
  | 'quantized-serving';

export interface ProjectAssertionResult {
  name: string;
  expected: string;
  measured: string;
  passed: boolean;
}

export interface ProjectRunReport {
  projectId: ProjectId;
  passedAll: boolean;
  durationMs: number;
  assertions: ProjectAssertionResult[];
  summary: string;
}

export interface PythonEngineeringProject {
  id: ProjectId;
  levelTag: string;
  title: string;
  objective: string;
  engineeringTrap: string;
  numpyCode: string;
  pytorchCode: string;
  deliverableChecklist: string[];
}

export const PYTHON_ENGINEERING_PROJECTS: PythonEngineeringProject[] = [
  {
    id: 'xor-mlp',
    levelTag: 'Levels 3–5',
    title: 'Nonlinear XOR Classifier (Scratch NumPy vs PyTorch)',
    objective:
      'Build and train a minimal [2, 4, 1] Tanh + Sigmoid network to solve the non-linearly separable XOR dataset with ≤ 25 parameters.',
    engineeringTrap:
      'Using linear/no activation or zero weight initialization traps every hidden neuron into identical gradients (symmetry problem).',
    numpyCode: `import numpy as np

class NumpyXorMLP:
    def __init__(self, d_in=2, d_h=4, d_out=1, seed=42):
        rng = np.random.default_rng(seed)
        self.W1 = rng.normal(0, np.sqrt(2 / (d_in + d_h)), (d_h, d_in))
        self.b1 = np.zeros((1, d_h))
        self.W2 = rng.normal(0, np.sqrt(2 / (d_h + d_out)), (d_out, d_h))
        self.b2 = np.zeros((1, d_out))

    def forward(self, X):
        self.Z1 = X @ self.W1.T + self.b1
        self.A1 = np.tanh(self.Z1)
        self.Z2 = self.A1 @ self.W2.T + self.b2
        return 1.0 / (1.0 + np.exp(-self.Z2))`,
    pytorchCode: `import torch
import torch.nn as nn

class TorchXorMLP(nn.Module):
    def __init__(self, d_in=2, d_h=4, d_out=1):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(d_in, d_h),
            nn.Tanh(),
            nn.Linear(d_h, d_out),
            nn.Sigmoid(),
        )

    def forward(self, x):
        return self.net(x)`,
    deliverableChecklist: [
      'Parameter count strictly ≤ 25 (17 params for [2, 4, 1])',
      'Validation accuracy ≥ 92% within 120 Adam epochs',
      'Verified Xavier initialization breaks neuron symmetry',
    ],
  },
  {
    id: 'backprop-gradcheck',
    levelTag: 'Levels 6–7',
    title: 'Analytical Chain-Rule & Finite-Difference Verifier',
    objective:
      'Verify analytical reverse-mode gradients across every layer against central finite differences (L(w+ε)−L(w−ε))/2ε before running optimizer updates.',
    engineeringTrap:
      'Forgetting optimizer.zero_grad() in PyTorch accumulates gradients across steps (+=), while off-by-one activation derivatives silently corrupt deep layers.',
    numpyCode: `def backward_step(model, X, y, y_hat, lr=0.2):
    m = X.shape[0]
    dZ2 = (y_hat - y) / m
    dW2 = dZ2.T @ model.A1
    db2 = np.sum(dZ2, axis=0, keepdims=True)
    dA1 = dZ2 @ model.W2
    dZ1 = dA1 * (1.0 - model.A1 ** 2)  # dtanh/dz
    dW1 = dZ1.T @ X
    db1 = np.sum(dZ1, axis=0, keepdims=True)
    model.W2 -= lr * dW2; model.b2 -= lr * db2
    model.W1 -= lr * dW1; model.b1 -= lr * db1`,
    pytorchCode: `criterion = nn.BCELoss()
optimizer = torch.optim.SGD(model.parameters(), lr=0.2)

optimizer.zero_grad(set_to_none=True)
y_hat = model(X)
loss = criterion(y_hat, y)
loss.backward()   # Autograd computes exact dW1, dW2, db1, db2
optimizer.step()`,
    deliverableChecklist: [
      'Max |analytical − numerical| < 1e-4 across all network weights',
      'Exact BCE gradient match with chain-rule delta propagation',
      'Single SGD step strictly reduces batch loss',
    ],
  },
  {
    id: 'cnn-edge-pipeline',
    levelTag: 'Level 11A',
    title: '2D Spatial Convolution, ReLU & MaxPool Pipeline',
    objective:
      'Convolve an 8×8 binary shape tensor with a 3×3 Sobel-X edge detector using stride=1, padding=1, followed by ReLU and 2×2 MaxPooling.',
    engineeringTrap:
      'Omitting same-padding shrinks feature maps every layer (8→6→4→2) and drops border edge pixels prematurely.',
    numpyCode: `def conv2d_relu_pool(img, kernel, pad=1):
    padded = np.pad(img, pad, mode="constant")
    H, W = img.shape
    k = kernel.shape[0]
    out = np.zeros((H, W))
    for r in range(H):
        for c in range(W):
            out[r, c] = np.sum(padded[r:r+k, c:c+k] * kernel)
    relu = np.maximum(0.0, out)
    return relu.reshape(H//2, 2, W//2, 2).max(axis=(1, 3))`,
    pytorchCode: `import torch.nn as nn
import torch.nn.functional as F

conv = nn.Conv2d(1, 1, kernel_size=3, stride=1, padding=1, bias=False)
pool = nn.MaxPool2d(kernel_size=2, stride=2)
pooled = pool(F.relu(conv(img_tensor)))`,
    deliverableChecklist: [
      'Preserved spatial map shape (8×8) via padding=1, stride=1',
      'Positive left-edge response and negative right-edge response',
      '2×2 MaxPool downsamples (8×8) → (4×4) retaining peak edges',
    ],
  },
  {
    id: 'causal-attention',
    levelTag: 'Level 11C',
    title: 'Causal Scaled Dot-Product Self-Attention',
    objective:
      'Implement scaled dot-product attention with upper-triangular −∞ masking for autoregressive token prediction.',
    engineeringTrap:
      'Applying causal masking after softmax breaks row probability normalization (rows no longer sum to 1.0) and leaks future token mass.',
    numpyCode: `def causal_attention(Q, K, V):
    T, dk = Q.shape
    scores = (Q @ K.T) / np.sqrt(dk)
    mask = np.triu(np.ones((T, T), dtype=bool), k=1)
    scores = np.where(mask, -1e9, scores)
    exp_s = np.exp(scores - np.max(scores, axis=-1, keepdims=True))
    weights = exp_s / np.sum(exp_s, axis=-1, keepdims=True)
    return weights @ V, weights`,
    pytorchCode: `import torch.nn.functional as F

out = F.scaled_dot_product_attention(
    Q, K, V,
    attn_mask=None,
    is_causal=True,
)`,
    deliverableChecklist: [
      'Every attention row sums to 1.0 within 1e-6',
      'All future positions (j > i) receive < 1e-9 attention weight',
      'Lower temperature sharpens attention entropy (bits)',
    ],
  },
  {
    id: 'quantized-serving',
    levelTag: 'Levels 13–14',
    title: 'Edge Quantization SLA & MLOps Drift Gate',
    objective:
      'Compress a 12-layer transformer profile using INT4 quantization + 40% pruning + LoRA rank-16 to satisfy a ≤ 20ms latency SLA and PSI < 0.25 drift gate.',
    engineeringTrap:
      'Monitoring only HTTP 200 latency without input feature distribution PSI allows silent model degradation during real-world traffic shifts.',
    numpyCode: `def check_serving_sla_and_drift(expected_dist, live_dist, params_m, bytes_per_p=0.5):
    vram_mb = (params_m * 1e6 * bytes_per_p) / (1024 ** 2)
    e = np.clip(expected_dist, 1e-6, 1.0)
    a = np.clip(live_dist, 1e-6, 1.0)
    psi = float(np.sum((a - e) * np.log(a / e)))
    return {"vram_mb": vram_mb, "psi": psi, "rollback": psi > 0.25}`,
    pytorchCode: `import torch

# Post-training quantization + FastAPI canary guard
q_model = torch.quantization.quantize_dynamic(
    model.eval(), {torch.nn.Linear}, dtype=torch.qint8
)
# Serve canary only while p99 <= 20ms and PSI <= 0.25`,
    deliverableChecklist: [
      'INT4 + pruning keeps 12-layer latency strictly ≤ 20.0ms',
      'Weight memory reduced ≥ 6× compared to FP32 baseline',
      'Drift gate flags rollback when PSI > 0.25',
    ],
  },
];

export function runProjectSuite(
  projectId: ProjectId,
  options?: { hiddenUnits?: number; precision?: 'fp32' | 'fp16' | 'int8' | 'int4' }
): ProjectRunReport {
  const start = performance.now();
  const assertions: ProjectAssertionResult[] = [];
  let summary = '';

  if (projectId === 'xor-mlp') {
    const hiddenUnits = options?.hiddenUnits ?? 4;
    const layers = createMLP([2, hiddenUnits, 1], 'tanh', 'sigmoid', 'xavier', 42);
    const mem = createOptimizerMemory(layers);
    const points = generateDataset('xor', 88, 0.08, 101);
    const params = countParameters(layers).total;

    for (let ep = 0; ep < 120; ep++) {
      applyBatchTrainingStep(layers, mem, points, {
        learningRate: 0.08,
        lossType: 'bce',
        optimizer: 'adam',
      });
    }
    const ev = evaluateDataset(layers, points, 'bce');

    assertions.push({
      name: 'Parameter Budget Check',
      expected: '≤ 25 params',
      measured: `${params} params`,
      passed: params <= 25,
    });
    assertions.push({
      name: 'Trained XOR Validation Accuracy',
      expected: '≥ 92.0%',
      measured: `${(ev.valAcc * 100).toFixed(1)}%`,
      passed: ev.valAcc >= 0.92,
    });
    assertions.push({
      name: 'BCE Loss Convergence',
      expected: '< 0.250',
      measured: ev.valLoss.toFixed(4),
      passed: ev.valLoss < 0.25,
    });
    summary = `[2, ${hiddenUnits}, 1] trained 120 Adam epochs → ${(ev.valAcc * 100).toFixed(1)}% val accuracy (${params} params).`;
  } else if (projectId === 'backprop-gradcheck') {
    const net = createMLP([2, 3, 2, 1], 'tanh', 'sigmoid', 'xavier', 42);
    const fullCheck = verifyAllLayerGradients(net, [0.8, -0.45], 1.0, 'bce', 1e-4);
    const bpBefore = backpropSample(net, [0.8, -0.45], 1.0, 'bce');
    const mem = createOptimizerMemory(net);
    applyBatchTrainingStep(net, mem, [{ x: [0.8, -0.45], y: 1, split: 'train' }], {
      learningRate: 0.2,
      lossType: 'bce',
      optimizer: 'sgd',
    });
    const bpAfter = backpropSample(net, [0.8, -0.45], 1.0, 'bce');

    assertions.push({
      name: 'All-Layer Finite-Difference Check',
      expected: 'max |Δ| < 1e-4',
      measured: `${fullCheck.maxAbsError.toExponential(2)} (${fullCheck.checkedWeights}w)`,
      passed: fullCheck.passed,
    });
    assertions.push({
      name: 'Gradient Norm Sanity',
      expected: '> 0 (non-vanishing)',
      measured: `‖∇‖₂ = ${bpBefore.gradNorm.toFixed(4)}`,
      passed: bpBefore.gradNorm > 0.01,
    });
    assertions.push({
      name: 'Single SGD Step Loss Reduction',
      expected: 'Loss_after < Loss_before',
      measured: `${bpBefore.loss.toFixed(4)} → ${bpAfter.loss.toFixed(4)}`,
      passed: bpAfter.loss < bpBefore.loss,
    });
    summary = `Verified ${fullCheck.checkedWeights} weights via central differences; max error ${fullCheck.maxAbsError.toExponential(2)}.`;
  } else if (projectId === 'cnn-edge-pipeline') {
    const conv = runConvolution2D(SAMPLE_IMAGE_GRIDS.box.grid, CNN_KERNELS.sobel_x.kernel, 1, 1);
    const stats = computeConv2DStats(conv, 3);

    assertions.push({
      name: 'Same-Padding Output Dimensions',
      expected: '8×8 feature map',
      measured: `${conv.outSize}×${conv.outSize} (Pool ${conv.pooledMap.length}×${conv.pooledMap[0]?.length})`,
      passed: conv.outSize === 8 && conv.pooledMap.length === 4,
    });
    assertions.push({
      name: 'Left vs Right Edge Polarity',
      expected: 'left > 0, right < 0',
      measured: `+${conv.featureMap[3][0].toFixed(1)} / ${conv.featureMap[3][2].toFixed(1)}`,
      passed: conv.featureMap[3][0] > 0 && conv.featureMap[3][2] < 0,
    });
    assertions.push({
      name: 'ReLU Sparsity & MACs',
      expected: 'Active ratio ∈ (0, 1)',
      measured: `${(stats.activeReLURatio * 100).toFixed(0)}% (${stats.convMacs} MACs)`,
      passed: stats.activeReLURatio > 0 && stats.activeReLURatio < 1,
    });
    summary = `Sobel-X 3×3 filter produced ${conv.outSize}×${conv.outSize} edge map (${stats.convMacs} MACs) and 4×4 pooled tensor.`;
  } else if (projectId === 'causal-attention') {
    const attnNormal = runSelfAttention('Neural networks attend relevant context', true, 0, 1.0);
    const attnSharp = runSelfAttention('Neural networks attend relevant context', true, 0, 0.4);
    const row1Sum = attnNormal.attentionWeights[1].reduce((a, b) => a + b, 0);
    const futureMass = attnNormal.attentionWeights[0][1];
    const statsNorm = computeAttentionHeadStats(attnNormal);
    const statsSharp = computeAttentionHeadStats(attnSharp);

    assertions.push({
      name: 'Softmax Probability Conservation',
      expected: 'Σ w = 1.000000',
      measured: `Σ w = ${row1Sum.toFixed(6)}`,
      passed: Math.abs(row1Sum - 1) < 1e-5,
    });
    assertions.push({
      name: 'Strict Causal Upper-Triangle Mask',
      expected: 'w[0,1] < 1e-9',
      measured: futureMass.toExponential(1),
      passed: futureMass < 1e-9,
    });
    assertions.push({
      name: 'Temperature Sharpening (τ=1.0 → 0.4)',
      expected: 'Entropy decreases',
      measured: `${statsNorm[4].entropyBits.toFixed(2)}b → ${statsSharp[4].entropyBits.toFixed(2)}b`,
      passed: statsSharp[4].entropyBits < statsNorm[4].entropyBits,
    });
    summary = `Verified ${attnNormal.tokens.length}×${attnNormal.tokens.length} causal attention conservation and temperature entropy scaling.`;
  } else {
    const precision = options?.precision ?? 'int4';
    const fp32 = simulateSystemsProfile({
      layers: 12,
      hiddenWidth: 512,
      seqLength: 128,
      batchSize: 8,
      precision: 'fp32',
      pruningRatio: 0,
      loraRank: 0,
      latencyBudgetMs: 20,
    });
    const tuned = simulateSystemsProfile({
      layers: 12,
      hiddenWidth: 512,
      seqLength: 128,
      batchSize: 8,
      precision,
      pruningRatio: 0.4,
      loraRank: 16,
      latencyBudgetMs: 20,
    });
    const psi = [0.4, 0.4, 0.2].reduce((acc, e, i) => {
      const live = [0.15, 0.4, 0.45][i];
      return acc + (live - e) * Math.log(live / e);
    }, 0);

    assertions.push({
      name: '20ms Real-Time Latency SLA',
      expected: '≤ 20.0 ms',
      measured: `${tuned.estimatedLatencyMs.toFixed(1)} ms (${precision.toUpperCase()})`,
      passed: tuned.fitsBudget,
    });
    assertions.push({
      name: 'VRAM Compression vs FP32',
      expected: 'Memory < FP32 baseline',
      measured: `${fp32.totalMemoryMB.toFixed(0)}MB → ${tuned.totalMemoryMB.toFixed(0)}MB`,
      passed: tuned.totalMemoryMB < fp32.totalMemoryMB,
    });
    assertions.push({
      name: 'PSI Drift Rollback Gate',
      expected: 'PSI > 0.25 triggers rollback',
      measured: `PSI = ${psi.toFixed(3)}`,
      passed: psi > 0.25,
    });
    summary = `${precision.toUpperCase()} + 40% pruning + LoRA r=16 runs in ${tuned.estimatedLatencyMs.toFixed(1)}ms (${tuned.totalMemoryMB.toFixed(0)}MB VRAM).`;
  }

  return {
    projectId,
    passedAll: assertions.every((a) => a.passed),
    durationMs: Math.max(0.1, performance.now() - start),
    assertions,
    summary,
  };
}

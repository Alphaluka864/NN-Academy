import { CurriculumLevel } from '../types/academy';

export const ADVANCED_LEVELS: CurriculumLevel[] = [
  {
    levelNumber: 8,
    id: 'level-8',
    title: 'Level 8: Optimization Algorithms',
    objective: 'Navigate non-convex loss landscapes using SGD, Momentum, Nesterov, AdaGrad, RMSProp, Adam, and AdamW.',
    prerequisites: [7],
    topics: [
      'Gradient Descent & Mini-Batch Noise',
      'Momentum & Nesterov Lookahead',
      'Adaptive Per-Parameter Scaling (AdaGrad, RMSProp, Adam)',
      'Decoupled Weight Decay (AdamW), Warmup & Clipping',
    ],
    primaryLabId: 'optimizers',
    lessons: [
      {
        id: 'l8-optimizers',
        levelNumber: 8,
        title: '8.1 Navigating Loss Landscapes & Adaptive Optimizers',
        subtitle: 'Why vanilla SGD zigzags in narrow ravines and how Momentum + Adam stabilize convergence.',
        estimatedMinutes: 24,
        realWorldProblem: 'Real neural loss surfaces are not clean bowls—they contain narrow anisotropic valleys, flat plateaus, and saddle points where vanilla SGD either oscillates violently or crawls.',
        backgroundContext: 'Once backpropagation provides gradients g_t, the optimizer decides the actual parameter step Δθ_t using gradient history.',
        fundamentalConcept: 'Momentum accumulates an exponentially weighted moving average of past gradients (velocity) to damp oscillations and accelerate along consistent valleys. Adam combines first-moment momentum (m_t) with second-moment adaptive variance scaling (v_t).',
        whyItExists: 'Different parameters have vastly different gradient scales; per-parameter adaptive step sizes eliminate brittle manual learning rate tuning.',
        internalMechanism: 'Adam maintains m_t = β₁m_{t-1} + (1-β₁)g_t and v_t = β₂v_{t-1} + (1-β₂)g_t², applies bias correction, and steps by η·m̂_t / (√v̂_t + ε).',
        equation: 'm_t = β₁m_{t-1} + (1-β₁)g_t   |   v_t = β₂v_{t-1} + (1-β₂)g_t²   |   θ_{t+1} = θ_t - η · m̂_t / (√v̂_t + ε)',
        symbols: [
          { symbol: 'g_t', name: 'Current Gradient', meaning: 'Gradient vector ∂L/∂θ at step t.', shapeOrUnit: 'ℝᵖ' },
          { symbol: 'm_t', name: 'First Moment (Velocity)', meaning: 'Exponentially smoothed gradient direction.', shapeOrUnit: 'ℝᵖ' },
          { symbol: 'v_t', name: 'Second Moment (Variance)', meaning: 'Smoothed squared gradient magnitude for per-weight scaling.', shapeOrUnit: 'ℝᵖ≥0' },
        ],
        workedExample: {
          title: 'Ill-Conditioned Ravine Comparison',
          inputs: 'L(w₁, w₂) = 0.25w₁² + 4.5w₂² starting at (-1.8, 1.3), η = 0.18',
          steps: [
            'Gradient at start: g = [0.5(-1.8), 9.0(1.3)] = [-0.90, +11.70].',
            'Vanilla SGD steps w₂ by -0.18 × 11.70 = -2.106 → overshoots across valley to -0.806 and zigzags!',
            'Adam divides g₂ by √v₂, normalizing the steep w₂ step while boosting the shallow w₁ step smoothly toward (0, 0).',
          ],
          output: 'Adam reaches loss < 0.01 in ~25 steps; high-LR SGD oscillates.',
          interpretation: 'Second-moment normalization automatically tames steep directions and accelerates flat directions.',
        },
        labId: 'optimizers',
        labPrompt: 'Compare SGD, Momentum, Nesterov, AdaGrad, RMSProp, Adam, and AdamW side by side on the 2D Loss Landscape Playground.',
        pythonScratchCode: `import numpy as np

# Adam update step
theta = np.array([-1.8, 1.3])
m, v = np.zeros(2), np.zeros(2)
lr, b1, b2, eps = 0.15, 0.9, 0.999, 1e-8

for t in range(1, 31):
    g = np.array([0.5 * theta[0], 9.0 * theta[1]])
    m = b1 * m + (1 - b1) * g
    v = b2 * v + (1 - b2) * (g ** 2)
    m_hat = m / (1 - b1 ** t)
    v_hat = v / (1 - b2 ** t)
    theta -= lr * m_hat / (np.sqrt(v_hat) + eps)
print("Final theta:", np.round(theta, 4))`,
        pythonFrameworkCode: `import torch

theta = torch.tensor([-1.8, 1.3], requires_grad=True)
opt = torch.optim.AdamW([theta], lr=0.15, weight_decay=0.01)
for _ in range(30):
    opt.zero_grad()
    loss = 0.25 * theta[0]**2 + 4.5 * theta[1]**2
    loss.backward()
    opt.step()
print("PyTorch AdamW theta:", theta.detach().tolist())`,
        frameworkComparisonNote: 'AdamW decouples weight decay from the adaptive gradient denominator, improving generalization over standard L2 + Adam.',
        engineeringApplication: 'AdamW with cosine annealing and linear warmup is the standard optimizer recipe for Vision Transformers and LLMs.',
        commonMistakes: [
          'Using the same learning rate 0.1 designed for SGD when switching to Adam (which typically needs 1e-3 or 3e-4).',
          'Forgetting gradient clipping in RNNs or deep Transformers during early warmup.',
        ],
        failureAnalysis: [
          {
            mode: 'Learning Rate Divergence',
            cause: 'Step size η exceeds 2 / curvature_max along the steepest valley axis.',
            symptom: 'Loss jumps exponentially upward each iteration and overflows to NaN.',
            remedy: 'Reduce learning rate by 3–10× and add gradient norm clipping.',
          },
        ],
        practicalExercise: {
          id: 'ex-l8-opt',
          title: 'Converge in the Ravine Landscape',
          instruction: 'In the Optimizer Playground, select Adam or Momentum on the Ill-Conditioned Ravine and converge to final loss < 0.05.',
          targetDescription: 'Converge an optimizer trajectory to loss < 0.05.',
          labId: 'optimizers',
          checkType: 'optimizer-converge',
        },
        quiz: [
          {
            id: 'q8-1',
            prompt: 'Why does AdamW differ from Adam with L2 regularization?',
            options: [
              'AdamW removes momentum completely.',
              'AdamW applies weight decay directly to weights rather than scaling it by 1/√v_t.',
              'AdamW only works with batch size 1.',
              'AdamW computes second derivatives (Hessian).',
            ],
            correctIndex: 1,
            explanation: 'Decoupling weight decay prevents adaptive variance v_t from shrinking regularization on weights with large historical gradients.',
          },
        ],
        engineeringChallengeSummary: 'Benchmark SGD, Momentum, and Adam on identical seeds across 40 epochs and plot convergence speed.',
        summaryPoints: [
          'Momentum dampens oscillations in narrow valleys.',
          'Adam adapts step sizes per parameter using first and second gradient moments.',
        ],
      },
    ],
  },
  {
    levelNumber: 9,
    id: 'level-9',
    title: 'Level 9: Training Neural Networks',
    objective: 'Orchestrate the complete training lifecycle: data splits, normalization, mini-batches, epochs, validation loops, and reproducibility.',
    prerequisites: [8],
    topics: [
      'Train / Validation / Test Isolation',
      'Feature Standardization & Label Encoding',
      'Mini-Batches, Epochs & Iterations',
      'Checkpointing, Seeds & Experiment Tracking',
    ],
    primaryLabId: 'training-failure',
    lessons: [
      {
        id: 'l9-training',
        levelNumber: 9,
        title: '9.1 The Complete Training & Validation Loop',
        subtitle: 'Control batch size, learning rate, and seeds while tracking train vs validation curves live.',
        estimatedMinutes: 22,
        realWorldProblem: 'Training loss drops steadily toward zero—does that mean your model works in production? Without strict validation monitoring and data hygiene, silent bugs ruin generalization.',
        backgroundContext: 'Professional ML training separates parameter fitting (train split), hyperparameter tuning (validation split), and final unbiased benchmarking (held-out test split).',
        fundamentalConcept: 'An epoch is one full pass over N training samples. With batch size B, each epoch executes ⌈N/B⌉ gradient update iterations. Features must be standardized using ONLY training statistics (μ_train, σ_train) to prevent data leakage.',
        whyItExists: 'Mini-batching balances GPU vector throughput with stochastic gradient noise that helps escape sharp minima.',
        internalMechanism: 'Each iteration samples a mini-batch, runs forward pass, computes loss, calls backward(), clips gradients if needed, updates parameters, and logs validation metrics without updating weights.',
        equation: 'x_norm = (x - μ_train) / (σ_train + ε)   |   Iterations/Epoch = ⌈N_train / B⌉',
        symbols: [
          { symbol: 'μ_train, σ_train', name: 'Training Mean & Std', meaning: 'Statistics computed strictly from the training split.', shapeOrUnit: 'ℝᵈ' },
          { symbol: 'B', name: 'Mini-Batch Size', meaning: 'Number of examples averaged per gradient update.', shapeOrUnit: 'ℕ' },
        ],
        workedExample: {
          title: 'Epoch & Iteration Budget',
          inputs: 'N_train = 600 samples, Batch Size B = 20, Epochs = 25',
          steps: [
            'Iterations per epoch = 600 / 20 = 30 parameter updates per epoch.',
            'Total updates over 25 epochs = 25 × 30 = 750 optimizer steps.',
          ],
          output: '30 iterations/epoch · 750 total updates',
          interpretation: 'Halving batch size doubles parameter updates per epoch while increasing per-step gradient variance.',
        },
        labId: 'training-failure',
        labPrompt: 'Use the Training & Failure Laboratory to run live training loops, pause/resume epochs, vary batch sizes, and inspect train vs validation divergence.',
        pythonScratchCode: `import numpy as np

# Leak-free standardization
X_train = np.array([[10., 0.2], [20., 0.4], [30., 0.6]])
X_val   = np.array([[15., 0.3]])

mu = X_train.mean(axis=0)
sigma = X_train.std(axis=0) + 1e-8
X_train_std = (X_train - mu) / sigma
X_val_std   = (X_val - mu) / sigma  # Always use train mu/sigma!
print("Val standardized:", X_val_std)`,
        pythonFrameworkCode: `import torch
from torch.utils.data import TensorDataset, DataLoader

torch.manual_seed(42)
loader = DataLoader(TensorDataset(torch.randn(100, 2), torch.randint(0, 2, (100, 1)).float()), batch_size=16, shuffle=True)
print("Batches per epoch:", len(loader))`,
        frameworkComparisonNote: 'DataLoader automates shuffling, batch slicing, and multi-worker prefetching.',
        engineeringApplication: 'Reproducible random seeds, deterministic cuDNN flags, and best-validation checkpointing are mandatory in regulated healthcare and automotive ML.',
        commonMistakes: [
          'Normalizing the entire dataset before splitting into train/val/test (data leakage!).',
          'Forgetting model.eval() and torch.no_grad() during validation.',
        ],
        failureAnalysis: [
          {
            mode: 'Validation Leakage',
            cause: 'Computing feature mean/std across train + test combined.',
            symptom: 'Artificially inflated validation accuracy that collapses on real unseen users.',
            remedy: 'Fit scalers exclusively on training folds inside cross-validation pipelines.',
          },
        ],
        practicalExercise: {
          id: 'ex-l9-train',
          title: 'Run a Controlled Training Experiment',
          instruction: 'In the Training & Failure Lab, train a healthy configuration on the Circle or Moons dataset and observe train and validation loss descending together.',
          targetDescription: 'Train 30+ epochs and inspect train/val curves.',
          labId: 'training-failure',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q9-1',
            prompt: 'When standardizing features before training, which statistics must be used to normalize the validation set?',
            options: [
              'The validation set’s own mean and standard deviation',
              'The training set’s mean and standard deviation',
              'Always mean 0 and std 100',
              'The test set’s maximum value',
            ],
            correctIndex: 1,
            explanation: 'Using validation or test statistics leaks future distribution information into preprocessing.',
          },
        ],
        engineeringChallengeSummary: 'Build a deterministic training pipeline with seed locking, mini-batch shuffling, and best-val checkpoint saving.',
        summaryPoints: [
          'Strictly isolate train, validation, and test splits before preprocessing.',
          'Track both training and validation loss to catch memorization early.',
        ],
      },
    ],
  },
  {
    levelNumber: 10,
    id: 'level-10',
    title: 'Level 10: Generalization & Neural Failures',
    objective: 'Deliberately trigger, diagnose, and cure overfitting, underfitting, vanishing gradients, exploding gradients, and distribution shift.',
    prerequisites: [9],
    topics: [
      'Overfitting, Underfitting & Bias-Variance Trade-off',
      'Vanishing & Exploding Gradients',
      'L1/L2 Weight Decay, Dropout, Early Stopping',
      'BatchNorm, LayerNorm & Out-of-Distribution Robustness',
    ],
    primaryLabId: 'training-failure',
    lessons: [
      {
        id: 'l10-failures',
        levelNumber: 10,
        title: '10.1 Inversion Engineering: Breaking & Curing Models',
        subtitle: 'Inject high-LR explosions, sigmoid gradient collapse, and noisy overfitting—then apply principled remedies.',
        estimatedMinutes: 25,
        realWorldProblem: 'A model hits 99.4% accuracy on training data yet achieves only 61% in production. Meanwhile, another deeper model refuses to drop loss at all.',
        backgroundContext: 'Inversion thinking teaches engineers to recognize exact failure signatures: rising train+val loss = divergence; flat high loss = underfitting/vanishing; falling train + rising val loss = overfitting.',
        fundamentalConcept: 'Overfitting occurs when high model capacity memorizes training noise rather than true signal. Regularization (L2 weight decay, Dropout, Early Stopping) constrains effective capacity to improve generalization.',
        whyItExists: 'Real datasets are finite and noisy; without generalization safeguards, neural networks memorize idiosyncratic artifacts.',
        internalMechanism: 'L2 weight decay adds λΣw² to loss (gradient +2λw), shrinking extreme weights. Normalization layers stabilize activation mean/variance across depth.',
        equation: 'L_reg = L_data + (λ/2) Σ wᵢ²   |   w ← w(1 - ηλ) - η∇L_data',
        symbols: [
          { symbol: 'λ', name: 'Weight Decay Coefficient', meaning: 'Regularization strength penalizing large weights.', shapeOrUnit: 'ℝ≥0' },
          { symbol: 'L_data', name: 'Task Loss', meaning: 'Unregularized prediction error on the batch.', shapeOrUnit: 'ℝ≥0' },
        ],
        workedExample: {
          title: 'Diagnosing Overfitting Gap',
          inputs: 'Epoch 10: Train Loss = 0.14, Val Loss = 0.16. Epoch 80: Train Loss = 0.01, Val Loss = 0.48.',
          steps: [
            'Between epochs 10 and 80, train loss dropped by 0.13 while val loss tripled (+0.32).',
            'Weight norms grew from ||W|| = 3.2 to ||W|| = 19.4 to fit noisy boundary outliers.',
            'Remedy: Enable L2 decay (λ = 0.01) or Early Stopping around epoch 15.',
          ],
          output: 'Generalization Gap = Val Loss - Train Loss = 0.47 (Severe Overfitting)',
          interpretation: 'Stop training or increase regularization as soon as validation loss begins climbing.',
        },
        labId: 'training-failure',
        labPrompt: 'Use the Failure Injection presets inside the Training & Failure Lab to trigger Exploding LR, Vanishing Sigmoid, Dead ReLU, and Noisy Overfitting, then apply L2 Decay to cure them.',
        pythonScratchCode: `import numpy as np

# L2 Regularized Loss & Gradient
w = np.array([4.0, -3.5])
lam = 0.02
l2_penalty = 0.5 * lam * np.sum(w ** 2)
l2_grad = lam * w
print("L2 penalty:", l2_penalty, "Weight decay grad:", l2_grad)`,
        pythonFrameworkCode: `import torch.nn as nn

block = nn.Sequential(
    nn.Linear(64, 64),
    nn.LayerNorm(64),
    nn.GELU(),
    nn.Dropout(p=0.2)
)
print(block)`,
        frameworkComparisonNote: 'Modern architectures pair LayerNorm + Dropout + AdamW weight decay to suppress both gradient instability and memorization.',
        engineeringApplication: 'Diagnostic dashboards track gradient norms and train/val loss divergence continuously during multi-day GPU training runs.',
        commonMistakes: [
          'Adding Dropout on a model that is already underfitting.',
          'Confusing high training loss (optimization failure) with overfitting (generalization gap).',
        ],
        failureAnalysis: [
          {
            mode: 'Exploding Gradients',
            cause: 'Deep weight products > 1 or excessive learning rate.',
            symptom: 'Grad norm spikes > 100 and weights become NaN.',
            remedy: 'Apply gradient norm clipping and lower learning rate.',
          },
        ],
        practicalExercise: {
          id: 'ex-l10-failure',
          title: 'Inject & Diagnose a Model Failure',
          instruction: 'Trigger a Failure Injection mode in the Training & Failure Lab, observe the diagnostic alert and curve signature, then switch to Healthy + Regularization to recover.',
          targetDescription: 'Trigger a failure mode and verify recovery.',
          labId: 'training-failure',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q10-1',
            prompt: 'Training loss is 0.02 and validation loss is 0.54 after 100 epochs. What is the primary diagnosis?',
            options: ['Underfitting', 'Vanishing gradients', 'Overfitting', 'Zero initialization'],
            correctIndex: 2,
            explanation: 'Near-zero training loss paired with high/rising validation loss is the textbook signature of overfitting.',
          },
        ],
        engineeringChallengeSummary: 'Cure a deliberately overfit 4-layer network on noisy moon data using L2 weight decay and reduced width.',
        summaryPoints: [
          'Always separate optimization failures (high train loss) from generalization failures (high val-train gap).',
          'Inversion testing reveals how hyperparameters fail before deploying to production.',
        ],
      },
    ],
  },
  {
    levelNumber: 11,
    id: 'level-11',
    title: 'Level 11: Advanced Architectures (CNNs, RNNs & Transformers)',
    objective: 'Master spatial convolutions, recurrent temporal memory, and scaled dot-product self-attention.',
    prerequisites: [10],
    topics: [
      'CNNs: Kernels, Stride, Padding, Pooling & ResNets',
      'RNNs / LSTMs: Hidden States & BPTT Gradient Decay',
      'Transformers: Q/K/V, Scaled Dot-Product & Causal Masking',
      'Autoencoders, VAEs, GANs, GNNs & Diffusion Overview',
    ],
    primaryLabId: 'cnn-lab',
    lessons: [
      {
        id: 'l11-cnn',
        levelNumber: 11,
        title: '11.1 Convolutional Neural Networks (CNNs)',
        subtitle: 'Slide learnable spatial kernels over pixel grids to extract edges, textures, and hierarchical features.',
        estimatedMinutes: 25,
        realWorldProblem: 'Flattening a 224×224 RGB image into an MLP requires 150,528 inputs per neuron—hundreds of millions of parameters that ignore spatial locality and break if an object shifts 5 pixels right.',
        backgroundContext: 'CNNs exploit translation equivariance and weight sharing: the same 3×3 edge filter scans every location of the image.',
        fundamentalConcept: 'A 2D convolution slides a small K×K kernel across a padded input image with stride S, computing element-wise dot products at each patch to produce a feature map.',
        whyItExists: 'Weight sharing cuts parameters by 1000× while preserving 2D neighborhood geometry.',
        internalMechanism: 'Output spatial size equals ⌊(H + 2P - K) / S⌋ + 1. ReLU zeros negative responses; 2×2 MaxPool downsamples resolution while keeping dominant activations.',
        equation: 'O(r, c) = Σᵢ Σⱼ I(r·S + i, c·S + j) · K(i, j)   |   H_out = ⌊(H + 2P - K) / S⌋ + 1',
        symbols: [
          { symbol: 'K', name: 'Convolution Kernel', meaning: 'Small learnable filter matrix (e.g., 3×3) detecting local patterns.', shapeOrUnit: '(k × k)' },
          { symbol: 'S', name: 'Stride', meaning: 'Step size in pixels between adjacent kernel evaluations.', shapeOrUnit: 'ℕ≥1' },
          { symbol: 'P', name: 'Padding', meaning: 'Zero-border pixels added around input edges to preserve output dimensions.', shapeOrUnit: 'ℕ≥0' },
        ],
        workedExample: {
          title: 'Output Feature Map Dimension',
          inputs: '8×8 input grid, 3×3 kernel, Padding P = 1, Stride S = 1',
          steps: [
            'Padded dimensions = 8 + 2(1) = 10×10.',
            'H_out = ⌊(8 + 2(1) - 3) / 1⌋ + 1 = 7 + 1 = 8.',
            'Feature map preserves full 8×8 spatial resolution.',
          ],
          output: '8×8 feature map (with S=2 → 4×4)',
          interpretation: 'Padding P=1 with a 3×3 kernel and stride 1 ("same" padding) prevents edge shrinkage across deep CNN stacks.',
        },
        labId: 'cnn-lab',
        labPrompt: 'Paint pixels on the 8×8 grid or pick sample shapes, edit kernel weights (Sobel X/Y, Laplacian, Blur), change Stride/Padding, and click any feature-map cell to inspect its exact receptive-field arithmetic!',
        pythonScratchCode: `import numpy as np

img = np.eye(5)
kernel = np.array([[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]])
out = np.zeros((3, 3))
for r in range(3):
    for c in range(3):
        out[r, c] = np.sum(img[r:r+3, c:c+3] * kernel)
print("Feature map:\\n", out)`,
        pythonFrameworkCode: `import torch
import torch.nn as nn

conv = nn.Conv2d(in_channels=1, out_channels=1, kernel_size=3, stride=1, padding=1)
x = torch.randn(1, 1, 8, 8)
print("Output shape:", conv(x).shape)`,
        frameworkComparisonNote: 'nn.Conv2d operates natively on (Batch, Channels, Height, Width) 4D tensors using cuDNN Winograd/im2col kernels.',
        engineeringApplication: 'ResNet residual skip connections (y = F(x) + x) allow 50–152+ convolutional layers for medical imaging, OCR, and robotics.',
        commonMistakes: [
          'Forgetting padding when stacking many 3×3 convolutions, shrinking feature maps prematurely.',
          'Ignoring channel dimension multiplication in parameter counts.',
        ],
        failureAnalysis: [
          {
            mode: 'Spatial Collapse',
            cause: 'Applying Stride=2 or Unpadded Convolutions repeatedly.',
            symptom: 'Feature map dimension hits 0×0 and throws shape errors.',
            remedy: 'Add padding P=1 for 3×3 kernels or stop downsampling below 2×2.',
          },
        ],
        practicalExercise: {
          id: 'ex-l11-cnn',
          title: 'Trace a 3×3 Convolution Receptive Field',
          instruction: 'In the CNN Laboratory, select Vertical Edge (Sobel X), toggle Padding = 1, and click a cell in the Feature Map to inspect its 3×3 patch calculation.',
          targetDescription: 'Inspect convolution receptive field and padding.',
          labId: 'cnn-lab',
          checkType: 'cnn-edge-detect',
        },
        quiz: [
          {
            id: 'q11-1',
            prompt: 'For an 8×8 image, 3×3 kernel, padding P=0, stride S=1, what is the output feature map size?',
            options: ['8×8', '6×6', '5×5', '4×4'],
            correctIndex: 1,
            explanation: '⌊(8 + 0 - 3) / 1⌋ + 1 = 6×6.',
          },
        ],
        engineeringChallengeSummary: 'Design a custom 3×3 kernel that isolates diagonal edges on the 8×8 Digit 7 grid.',
        summaryPoints: [
          'CNNs share local kernel weights across space for parameter efficiency and translation equivariance.',
        ],
      },
      {
        id: 'l11-rnn-transformer',
        levelNumber: 11,
        title: '11.2 Sequences: RNNs, LSTMs & Transformers',
        subtitle: 'From sequential hidden-state recurrences to parallel Q/K/V self-attention.',
        estimatedMinutes: 28,
        realWorldProblem: 'Words in a sentence depend on context separated by dozens of tokens. Sequential RNNs process one token at a time and forget distant context; how do Transformers attend globally in parallel?',
        backgroundContext: 'RNNs pass a recurrent state h_t through time, causing gradients to multiply by W_hh repeatedly (vanishing/exploding). LSTMs add gated memory cells. Transformers replace recurrence entirely with direct pairwise Attention.',
        fundamentalConcept: 'Self-attention projects each token into Query (what am I looking for?), Key (what do I offer?), and Value (what content do I pass?). Attention weights softmax(QKᵀ / √d_k) route information directly between any two tokens in O(1) path length.',
        whyItExists: 'Scaling by √d_k prevents large dot products from pushing softmax into zero-gradient saturation; causal masking hides future tokens during autoregressive text generation.',
        internalMechanism: 'Every token i computes compatibility with every token j via Q_i·K_j / √d_k, applies causal mask if j > i, normalizes rows via Softmax, and outputs a weighted blend of V_j.',
        equation: 'Attention(Q, K, V) = softmax(QKᵀ / √d_k) V',
        symbols: [
          { symbol: 'Q, K, V', name: 'Query, Key, Value Matrices', meaning: 'Learned linear projections of token embeddings.', shapeOrUnit: '(T × d_k)' },
          { symbol: '√d_k', name: 'Dimension Scaling Factor', meaning: 'Normalizes dot-product variance as head dimension grows.', shapeOrUnit: 'Scalar' },
          { symbol: 'h_t', name: 'RNN Hidden State', meaning: 'Recurrent summary carried from step t-1 to step t.', shapeOrUnit: 'ℝᵈ' },
        ],
        workedExample: {
          title: 'Scaled Dot-Product Attention',
          inputs: 'd_k = 4, raw dot product Q_i · K_j = 3.2',
          steps: [
            'Scaling factor: √d_k = √4 = 2.0.',
            'Scaled score = 3.2 / 2.0 = 1.60.',
            'If causal masking is ON and j > i, score is replaced with -∞ so exp(-∞) = 0.000 probability.',
          ],
          output: 'Scaled score = 1.60; future tokens masked to 0.000 weight',
          interpretation: 'Causal masking guarantees token t cannot peek at token t+1 during next-token prediction.',
        },
        labId: 'transformer-lab',
        labPrompt: 'Enter a custom sentence in the Transformer Attention Lab, toggle Causal Masking, switch Attention Heads, and inspect Q/K/V vectors and exact softmax attention matrices.',
        pythonScratchCode: `import numpy as np

def attention(Q, K, V, causal=False):
    dk = Q.shape[-1]
    scores = (Q @ K.T) / np.sqrt(dk)
    if causal:
        mask = np.triu(np.ones_like(scores), k=1) * -1e9
        scores = scores + mask
    exp_s = np.exp(scores - np.max(scores, axis=-1, keepdims=True))
    weights = exp_s / np.sum(exp_s, axis=-1, keepdims=True)
    return weights, weights @ V`,
        pythonFrameworkCode: `import torch
import torch.nn.functional as F

Q = torch.randn(1, 4, 16)
K = torch.randn(1, 4, 16)
V = torch.randn(1, 4, 16)
out = F.scaled_dot_product_attention(Q, K, V, is_causal=True)
print("Attention output shape:", out.shape)`,
        frameworkComparisonNote: 'PyTorch scaled_dot_product_attention dispatches FlashAttention kernels automatically for O(N) memory efficiency.',
        engineeringApplication: 'Powers LLMs (GPT, Gemini), diffusion vision backbones (ViT/DiT), protein folding (AlphaFold), and speech models.',
        commonMistakes: [
          'Omitting causal masking in decoder-only language models, allowing trivial future-token cheating.',
          'Forgetting positional encodings, making attention completely permutation-invariant (bag-of-words).',
        ],
        failureAnalysis: [
          {
            mode: 'Attention Entropy Collapse (Missing √d_k)',
            cause: 'High d_k causes large dot-product variance before softmax.',
            symptom: 'Softmax outputs near one-hot [1, 0, 0] with vanishing gradients.',
            remedy: 'Always divide logits by √d_k.',
          },
        ],
        practicalExercise: {
          id: 'ex-l11-attn',
          title: 'Verify Causal Masking in Self-Attention',
          instruction: 'In the Transformer Attention Lab, enable Causal Masking and inspect row 0 & row 1 of the attention matrix to confirm future tokens receive 0.00 weight.',
          targetDescription: 'Inspect Q/K/V attention matrix with Causal Masking active.',
          labId: 'transformer-lab',
          checkType: 'attention-causal-mask',
        },
        quiz: [
          {
            id: 'q11-2',
            prompt: 'Why is QKᵀ divided by √d_k inside scaled dot-product attention?',
            options: [
              'To reduce the number of tokens in the sequence',
              'To keep dot-product variance near 1 so softmax does not saturate into tiny gradients',
              'To replace positional encoding',
              'To enforce causal masking',
            ],
            correctIndex: 1,
            explanation: 'If Q and K entries have unit variance, their dot product has variance d_k; dividing by √d_k restores unit variance.',
          },
        ],
        engineeringChallengeSummary: 'Compare gradient survival across 6 time steps in the RNN Lab (W_hh = 0.5 vs 1.2) vs direct Transformer attention.',
        summaryPoints: [
          'RNNs carry sequential state h_t; Transformers compute parallel pairwise attention.',
          'Causal masking prevents autoregressive decoders from peeking at future tokens.',
        ],
      },
    ],
  },
  {
    levelNumber: 12,
    id: 'level-12',
    title: 'Level 12: Deep Learning Engineering With Python',
    objective: 'Translate mathematical theory into clean NumPy from-scratch implementations and idiomatic PyTorch modules.',
    prerequisites: [11],
    topics: [
      'NumPy Broadcasting & Vectorization',
      'Scratch MLP vs PyTorch nn.Module',
      'Autograd, DataLoaders & Checkpointing',
      'Mixed Precision & Reproducibility',
    ],
    primaryLabId: 'python-lab',
    lessons: [
      {
        id: 'l12-python',
        levelNumber: 12,
        title: '12.1 From-Scratch NumPy vs Production PyTorch',
        subtitle: 'Line-by-line comparison revealing exactly what autograd and nn.Module automate.',
        estimatedMinutes: 24,
        realWorldProblem: 'Engineers who only call high-level framework APIs get stuck whenever shapes mismatch, custom losses fail, or gradients NaN out. Implementing from scratch first creates unshakeable debugging fluency.',
        backgroundContext: 'NumPy exposes every matrix operation and manual chain-rule gradient explicitly. PyTorch mirrors NumPy tensor syntax while adding GPU acceleration and automatic reverse-mode differentiation.',
        fundamentalConcept: 'Every PyTorch training step mirrors the exact same 4 phases you wrote manually: forward(), loss(), backward() (grad accumulation), and optimizer.step() + zero_grad().',
        whyItExists: 'Frameworks eliminate boilerplate derivative plumbing for complex graphs while preserving modular extensibility.',
        internalMechanism: 'Comparing scratch NumPy code side-by-side with PyTorch maps every mathematical tensor to its framework abstraction.',
        equation: 'PyTorch: loss.backward()  ≡  Manual: dL/dW[l] = (dL/dZ[l]) · A[l-1]ᵀ / B',
        symbols: [
          { symbol: 'nn.Module', name: 'PyTorch Layer Container', meaning: 'Tracks trainable parameters and defines forward() computation.', shapeOrUnit: 'Class' },
          { symbol: 'zero_grad()', name: 'Gradient Reset', meaning: 'Clears accumulated .grad buffers before each backward pass.', shapeOrUnit: 'Method' },
        ],
        workedExample: {
          title: 'Mapping Scratch Code to PyTorch',
          inputs: '2-layer MLP with ReLU and MSE loss',
          steps: [
            'Scratch forward: Z1 = X @ W1.T + b1; A1 = np.maximum(0, Z1).',
            'PyTorch forward: A1 = torch.relu(self.fc1(X)).',
            'Scratch update: W1 -= lr * dW1.',
            'PyTorch update: optimizer.step(); optimizer.zero_grad().',
          ],
          output: 'Identical mathematical trajectories up to floating-point precision',
          interpretation: 'PyTorch does not change the math—it automates graph construction and GPU kernel dispatch.',
        },
        labId: 'python-lab',
        labPrompt: 'Explore the Python Coding Laboratory: inspect side-by-side NumPy vs PyTorch implementations across 4 benchmark architectures and run live verification tests in-browser.',
        pythonScratchCode: `import numpy as np

class ScratchMLP:
    def __init__(self, d_in, d_h, d_out):
        self.W1 = np.random.randn(d_h, d_in) * np.sqrt(2/d_in)
        self.b1 = np.zeros((1, d_h))
        self.W2 = np.random.randn(d_out, d_h) * np.sqrt(2/d_h)
        self.b2 = np.zeros((1, d_out))

    def forward(self, X):
        self.X = X
        self.Z1 = X @ self.W1.T + self.b1
        self.A1 = np.maximum(0, self.Z1)
        return 1 / (1 + np.exp(-(self.A1 @ self.W2.T + self.b2)))`,
        pythonFrameworkCode: `import torch.nn as nn

class PyTorchMLP(nn.Module):
    def __init__(self, d_in, d_h, d_out):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(d_in, d_h),
            nn.ReLU(),
            nn.Linear(d_h, d_out),
            nn.Sigmoid()
        )
    def forward(self, x):
        return self.net(x)`,
        frameworkComparisonNote: 'Notice identical parameter counts and layer order between ScratchMLP and PyTorchMLP.',
        engineeringApplication: 'Used across MNIST, CIFAR, tabular classifiers, and custom research prototypes.',
        commonMistakes: [
          'Using in-place tensor operations (x += 1) on leaf variables needed for autograd.',
          'Moving model to CUDA while leaving input batches on CPU.',
        ],
        failureAnalysis: [
          {
            mode: 'Missing zero_grad() Accumulation Bug',
            cause: 'Calling loss.backward() repeatedly without resetting gradients.',
            symptom: 'Gradients grow linearly with batch count and destabilize updates.',
            remedy: 'Call optimizer.zero_grad(set_to_none=True) every iteration.',
          },
        ],
        practicalExercise: {
          id: 'ex-l12-python',
          title: 'Verify Scratch vs Framework Equivalence',
          instruction: 'Open the Python Coding Laboratory, compare the Scratch NumPy and PyTorch modules, and execute the live numerical verification suite.',
          targetDescription: 'Run live numerical tests in the Python Coding Lab.',
          labId: 'python-lab',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q12-1',
            prompt: 'Why does PyTorch require optimizer.zero_grad() before loss.backward() in standard training loops?',
            options: [
              'To delete the model weights',
              'Because PyTorch accumulates gradients (+=) into .grad by default',
              'To switch from GPU to CPU',
              'To freeze batch normalization',
            ],
            correctIndex: 1,
            explanation: 'Accumulation by default makes gradient accumulation across micro-batches easy, so standard steps must clear .grad explicitly.',
          },
        ],
        engineeringChallengeSummary: 'Translate a 2-layer NumPy classifier with Adam updates into an idiomatic PyTorch nn.Module training loop.',
        summaryPoints: [
          'NumPy exposes every matrix shape and manual derivative explicitly.',
          'PyTorch automates autograd and GPU dispatch over the identical math.',
        ],
      },
    ],
  },
  {
    levelNumber: 13,
    id: 'level-13',
    title: 'Level 13: Advanced Neural Network Engineering',
    objective: 'Optimize FLOPs, GPU memory, quantization, pruning, LoRA fine-tuning, and batch throughput under strict latency budgets.',
    prerequisites: [12],
    topics: [
      'FLOPs, MACs & Arithmetic Intensity',
      'Weight vs Activation Memory Profiling',
      'Quantization (FP32 → FP16 → INT8 → INT4)',
      'Pruning, Knowledge Distillation & LoRA PEFT',
    ],
    primaryLabId: 'systems-mlops',
    lessons: [
      {
        id: 'l13-systems',
        levelNumber: 13,
        title: '13.1 Compute, Memory, Quantization & LoRA',
        subtitle: 'Engineer neural models to hit strict millisecond latency and VRAM limits.',
        estimatedMinutes: 24,
        realWorldProblem: 'A 100M-parameter model achieves 94% accuracy offline but runs at 85ms latency on your edge GPU—breaking your 20ms real-time SLA and overflowing VRAM.',
        backgroundContext: 'Real deep learning engineering balances accuracy against FLOPs, memory bandwidth, VRAM footprint, and tail latency.',
        fundamentalConcept: 'Model size in bytes = Parameters × BytesPerParam (FP32=4B, FP16=2B, INT8=1B, INT4=0.5B). LoRA freezes base weights W and trains tiny low-rank adapters ΔW = BA (rank r << d), slashing optimizer VRAM by >80%.',
        whyItExists: 'Inference costs dominate AI budgets; quantization and parameter-efficient fine-tuning unlock deployment on consumer GPUs and edge accelerators.',
        internalMechanism: 'Lowering precision shrinks weight transfer time from HBM to compute cores; batching amortizes weight reads across multiple inputs.',
        equation: 'VRAM_weights = P · B_prec   |   W_adapted = W₀ + (α/r) · B · A',
        symbols: [
          { symbol: 'P', name: 'Active Parameter Count', meaning: 'Total non-pruned weights in the model.', shapeOrUnit: 'Params' },
          { symbol: 'B_prec', name: 'Bytes per Weight', meaning: '4 (FP32), 2 (FP16/BF16), 1 (INT8), 0.5 (INT4).', shapeOrUnit: 'Bytes' },
          { symbol: 'r', name: 'LoRA Adapter Rank', meaning: 'Bottleneck dimension of trainable low-rank matrices A and B.', shapeOrUnit: 'ℕ' },
        ],
        workedExample: {
          title: 'Memory Savings from INT8 Quantization + LoRA',
          inputs: '120M parameter model, FP32 full fine-tuning vs INT8 + LoRA (r=16)',
          steps: [
            'FP32 weights alone = 120M × 4 bytes = 457.8 MB; Adam states add ~915 MB.',
            'INT8 quantized weights = 120M × 1 byte = 114.4 MB (4× reduction!).',
            'LoRA freezes W₀ and optimizes < 2% parameters, cutting memory bandwidth & latency dramatically.',
          ],
          output: '4× weight footprint reduction + >3× inference speedup',
          interpretation: 'Quantization + low-rank adaptation turns infeasible workloads into real-time deployments.',
        },
        labId: 'systems-mlops',
        labPrompt: 'Configure layers, width, batch size, precision (FP32/FP16/INT8/INT4), pruning, and LoRA rank in the Systems & MLOps Lab to meet the < 20ms latency budget.',
        pythonScratchCode: `# LoRA parameter savings calculation
d, r = 4096, 16
full_params = d * d
lora_params = 2 * d * r
print(f"Full={full_params:,}, LoRA={lora_params:,} ({100*lora_params/full_params:.2f}%)")`,
        pythonFrameworkCode: `import torch

# Dynamic INT8 quantization in PyTorch
# quantized_model = torch.quantization.quantize_dynamic(model, {torch.nn.Linear}, dtype=torch.qint8)
print("FP16 bytes/param:", torch.tensor([], dtype=torch.float16).element_size())`,
        frameworkComparisonNote: 'PyTorch quantization and PEFT/LoRA libraries wrap low-precision kernels and adapter injection cleanly.',
        engineeringApplication: 'Deployed in edge robotics, mobile vision assistants, and high-throughput LLM serving clusters.',
        commonMistakes: [
          'Assuming smaller parameter count always means lower latency (memory-bound ops and small batches are limited by bandwidth, not FLOPs).',
        ],
        failureAnalysis: [
          {
            mode: 'OOM Crash from Activation Memory',
            cause: 'Increasing batch size and sequence length quadratically during training.',
            symptom: 'CUDA Out of Memory even when model weights fit easily in VRAM.',
            remedy: 'Use gradient accumulation or activation checkpointing.',
          },
        ],
        practicalExercise: {
          id: 'ex-l13-budget',
          title: 'Meet the 20ms Edge Inference Budget',
          instruction: 'In the Systems & MLOps Lab, optimize a deep architecture (via quantization, pruning, or width tuning) so estimated latency drops below 20ms.',
          targetDescription: 'Achieve latency ≤ 20ms in the Systems Profiler.',
          labId: 'systems-mlops',
          checkType: 'systems-latency-budget',
        },
        quiz: [
          {
            id: 'q13-1',
            prompt: 'Converting a 1-billion-parameter model from FP32 to INT4 reduces weight memory from ~4 GB to approximately:',
            options: ['2 GB', '1 GB', '500 MB', '100 MB'],
            correctIndex: 2,
            explanation: 'INT4 uses 0.5 bytes (4 bits) per parameter: 1e9 × 0.5 bytes ≈ 500 MB.',
          },
        ],
        engineeringChallengeSummary: 'Meet a strict 20ms latency and <512MB VRAM budget while preserving model depth.',
        summaryPoints: [
          'Quantization cuts memory bandwidth; LoRA slashes fine-tuning optimizer VRAM.',
        ],
      },
    ],
  },
  {
    levelNumber: 14,
    id: 'level-14',
    title: 'Level 14: MLOps & Production Deployment',
    objective: 'Serve serialized models reliably via REST APIs, monitor data/concept drift, and manage A/B rollouts and rollbacks.',
    prerequisites: [13],
    topics: [
      'Model Serialization, Versioning & Registries',
      'REST Inference APIs, Batching & Containerization',
      'Data Drift vs Concept Drift Monitoring',
      'A/B Testing, Canary Rollouts & Safe Rollback',
    ],
    primaryLabId: 'systems-mlops',
    lessons: [
      {
        id: 'l14-mlops',
        levelNumber: 14,
        title: '14.1 Serving, Drift Detection & Safe Rollouts',
        subtitle: 'Deploying models is day 1—keeping predictions calibrated under shifting real-world data is the real job.',
        estimatedMinutes: 20,
        realWorldProblem: 'Three months after deploying a high-accuracy pricing or diagnostics model, user demographics shift and accuracy silently degrades by 18% while HTTP 200 status codes still look healthy.',
        backgroundContext: 'Unlike traditional software, ML systems fail silently when the statistical distribution P(X) or conditional relationship P(Y|X) drifts away from training data.',
        fundamentalConcept: 'Data Drift measures shifts in input feature distributions P(X) (e.g., via Population Stability Index / KL divergence). Concept Drift occurs when the true target relationship P(Y|X) changes. Safe MLOps pairs canary A/B routing with automated rollback triggers.',
        whyItExists: 'Production reliability requires continuous observability over inputs, prediction confidence, latency p99, and automated retraining triggers.',
        internalMechanism: 'Production inference services log input feature histograms and compare them against the training baseline; crossing a drift threshold alerts engineers or triggers candidate model evaluation.',
        equation: 'PSI = Σ (P_live,i - P_train,i) · ln(P_live,i / P_train,i)',
        symbols: [
          { symbol: 'P_train, P_live', name: 'Baseline vs Live Distributions', meaning: 'Binned feature or prediction probabilities at training vs production.', shapeOrUnit: 'Dist' },
          { symbol: 'PSI', name: 'Population Stability Index', meaning: 'Symmetric drift metric (> 0.25 signals significant distribution shift).', shapeOrUnit: 'ℝ≥0' },
        ],
        workedExample: {
          title: 'Canary Rollback Decision',
          inputs: 'Model A (Baseline): p99 latency 14ms, error 1.8%. Model B (Canary 10%): p99 latency 29ms, PSI 0.31.',
          steps: [
            'PSI = 0.31 > 0.25 threshold indicates severe distribution shift.',
            'p99 latency 29ms breaches 20ms SLA.',
            'Automated gate shifts traffic 100% back to Model A and flags retraining.',
          ],
          output: 'Automatic Rollback to Model A',
          interpretation: 'Canary traffic caps blast radius while telemetry catches silent degradation.',
        },
        labId: 'systems-mlops',
        labPrompt: 'Use the MLOps Drift & Canary Simulator inside the Systems & MLOps Lab to inject input distribution drift and test automated rollback thresholds.',
        pythonScratchCode: `import numpy as np

def population_stability_index(expected, actual, eps=1e-6):
    e = np.clip(expected, eps, 1)
    a = np.clip(actual, eps, 1)
    return float(np.sum((a - e) * np.log(a / e)))

print("PSI:", round(population_stability_index([0.4, 0.4, 0.2], [0.15, 0.35, 0.50]), 4))`,
        pythonFrameworkCode: `# FastAPI inference skeleton
from fastapi import FastAPI
app = FastAPI()

@app.post("/predict")
def predict(features: list[float]):
    # Validate schema -> run serialized ONNX/TorchScript model -> log latency
    return {"prediction": 0.87, "model_version": "v1.4.2"}`,
        frameworkComparisonNote: 'Production inference wraps serialized models behind strict schema validation, health probes, and latency telemetry.',
        engineeringApplication: 'Standard practice across cloud ML platforms, credit scoring engines, and real-time recommendation systems.',
        commonMistakes: [
          'Monitoring only HTTP 500 errors and CPU usage while ignoring input feature drift.',
          'Serving unversioned pickle files without deterministic preprocessing artifacts.',
        ],
        failureAnalysis: [
          {
            mode: 'Training-Serving Skew',
            cause: 'Inference API normalizes inputs differently than the offline training notebook.',
            symptom: 'Model behaves erratically from day 1 in production despite high test accuracy.',
            remedy: 'Bundle preprocessing inside the serialized model artifact or shared pipeline package.',
          },
        ],
        practicalExercise: {
          id: 'ex-l14-mlops',
          title: 'Detect Production Drift & Trigger Canary Gate',
          instruction: 'Switch to the MLOps Drift tab in the Systems & MLOps Lab, inject input shift, and inspect the PSI drift alarm and rollback recommendation.',
          targetDescription: 'Inspect drift metrics and canary rollback logic.',
          labId: 'systems-mlops',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q14-1',
            prompt: 'What distinguishes Concept Drift from Data (Covariate) Drift?',
            options: [
              'Concept drift only affects GPU memory.',
              'In concept drift, P(Y|X) changes—the same inputs now map to different true outcomes.',
              'Data drift means the model weights got deleted.',
              'There is no difference.',
            ],
            correctIndex: 1,
            explanation: 'Data drift shifts input distribution P(X); concept drift changes the underlying input-to-label relationship P(Y|X).',
          },
        ],
        engineeringChallengeSummary: 'Design an end-to-end deployment checklist covering serialization, REST validation, PSI drift alerts, and rollback.',
        summaryPoints: [
          'MLOps guards against silent statistical failures like training-serving skew and drift.',
        ],
      },
    ],
  },
  {
    levelNumber: 15,
    id: 'level-15',
    title: 'Level 15: Research & Scientific Investigation',
    objective: 'Formulate falsifiable hypotheses, execute controlled ablation experiments, analyze scaling laws, and produce rigorous technical reports.',
    prerequisites: [14],
    topics: [
      'Hypothesis Formulation & Controlled Baselines',
      'Ablation Studies & Fair Experimental Design',
      'Scaling Laws, Interpretability & Error Analysis',
      'Reproducible Technical Reporting',
    ],
    primaryLabId: 'research-lab',
    lessons: [
      {
        id: 'l15-research',
        levelNumber: 15,
        title: '15.1 Controlled Ablations & Mechanistic Investigation',
        subtitle: 'Change ONE variable at a time, hold seeds constant, and validate hypotheses empirically.',
        estimatedMinutes: 25,
        realWorldProblem: 'Suppose you change activation, optimizer, width, and learning rate simultaneously and accuracy improves by 3%. Which change helped, which hurt, and was it just random seed luck?',
        backgroundContext: 'Scientific ML research relies on controlled baselines and single-variable ablation studies so causal effects can be isolated rigorously.',
        fundamentalConcept: 'An ablation study compares a Baseline configuration against targeted single-factor variants under identical dataset splits, parameter budgets, and random seeds.',
        whyItExists: 'Separates genuine architectural discoveries from confounded hyperparameter luck.',
        internalMechanism: 'Run identical multi-seed training trajectories across Baseline vs Variant A/B, compare final validation loss, accuracy, convergence epoch, and parameter count, then synthesize an evidence-backed report.',
        equation: 'Δ_ablation = Metric(Variant | seed_k) - Metric(Baseline | seed_k)',
        symbols: [
          { symbol: 'seed_k', name: 'Controlled Random Seed', meaning: 'Fixes weight initialization and batch order across compared runs.', shapeOrUnit: 'ℕ' },
          { symbol: 'Δ_ablation', name: 'Causal Effect Delta', meaning: 'Measured performance difference attributable to the isolated factor.', shapeOrUnit: 'ℝ' },
        ],
        workedExample: {
          title: 'Activation Ablation on Spiral Classification',
          inputs: 'Baseline: [2, 8, 8, 1] Sigmoid + SGD vs Variant: [2, 8, 8, 1] Tanh + Adam (identical seed=42)',
          steps: [
            'Run Baseline for 60 epochs: Val Loss = 0.241, Val Acc = 58%.',
            'Isolate Activation (Tanh) with SGD: Val Loss = 0.165, Val Acc = 76% (+18%).',
            'Combine Tanh + Adam: Val Loss = 0.042, Val Acc = 96%.',
          ],
          output: 'Controlled ablation attributes +18% to Tanh and +20% to Adam.',
          interpretation: 'Factorial ablation proves both activation and optimizer contribute independently.',
        },
        labId: 'research-lab',
        labPrompt: 'Open the Research Laboratory in Challenges & Research, write a hypothesis, configure Baseline vs Ablation variants on identical seeds, run the live neural training comparison, and generate an evidence report.',
        pythonScratchCode: `import numpy as np

# Paired comparison across 3 seeds
baseline = np.array([0.74, 0.76, 0.72])
variant  = np.array([0.92, 0.94, 0.91])
diff = variant - baseline
print(f"Mean gain: +{diff.mean()*100:.2f}% ± {diff.std()*100:.2f}%")`,
        pythonFrameworkCode: `import torch

for seed in [42, 43, 44]:
    torch.manual_seed(seed)
    # Run identical train_eval() across baseline & ablation config`,
        frameworkComparisonNote: 'Always average paired deltas across multiple seeds before claiming architectural superiority.',
        engineeringApplication: 'Core methodology behind peer-reviewed ML papers (NeurIPS/ICML) and production R&D model upgrades.',
        commonMistakes: [
          'Tuning learning rate heavily for your proposed model while leaving the baseline on a bad default.',
          'Changing multiple hyperparameters at once and attributing gains to the wrong component.',
        ],
        failureAnalysis: [
          {
            mode: 'Confounded Baseline Fallacy',
            cause: 'Comparing a 50k-parameter variant against a 5k-parameter baseline.',
            symptom: 'Mistaking raw parameter scaling for an algorithmic breakthrough.',
            remedy: 'Match parameter counts and compute budgets across compared configurations.',
          },
        ],
        practicalExercise: {
          id: 'ex-l15-research',
          title: 'Execute a Controlled Ablation Experiment',
          instruction: 'Run a live Baseline vs Ablation comparison in the Research Laboratory and export your findings.',
          targetDescription: 'Complete 1 controlled ablation study in the Research Lab.',
          labId: 'research-lab',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q15-1',
            prompt: 'What is the golden rule of a valid ablation study?',
            options: [
              'Change as many hyperparameters as possible at once',
              'Isolate one component change at a time while keeping data, seeds, and budget controlled',
              'Evaluate performance on the training split only',
              'Use a different dataset for each model variant',
            ],
            correctIndex: 1,
            explanation: 'Isolating one variable under identical experimental controls lets you attribute performance changes causally.',
          },
        ],
        engineeringChallengeSummary: 'Investigate why deep Sigmoid networks stall on Spiral data, propose an activation/optimizer hypothesis, and validate it empirically.',
        summaryPoints: [
          'Scientific ML requires controlled baselines, paired seeds, and single-variable ablations.',
        ],
      },
    ],
  },
];

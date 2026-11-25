import { LessonData, QuizQuestion } from '../types/academy';

export interface QuickCheckQuestion extends QuizQuestion {
  conceptTag: string;
}

export interface QuickCheckQuestionResult {
  questionId: string;
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface QuickCheckEvaluation {
  total: number;
  answeredCount: number;
  correctCount: number;
  allAnswered: boolean;
  passed: boolean;
  scorePct: number;
  results: QuickCheckQuestionResult[];
}

const QUICK_CHECKS_BY_LESSON: Record<string, QuickCheckQuestion[]> = {
  'l0-foundations': [
    {
      id: 'qc-l0-1',
      conceptTag: 'Paradigm Fit',
      prompt: 'What fundamentally distinguishes machine learning from classical rule-based software?',
      options: [
        'ML skips mathematical operations and runs purely on boolean heuristics.',
        'ML optimizes parameters θ from labeled or structured examples instead of hand-coding fixed if/else rules.',
        'ML guarantees 100% deterministic precision on symbolic accounting arithmetic.',
        'ML only functions when given fewer than 50 training rows.',
      ],
      correctIndex: 1,
      explanation:
        'Parameterized learning discovers θ* = argmin_θ (1/N) Σ L(f(xᵢ; θ), yᵢ) from data, avoiding brittle manual rules on perceptual inputs.',
    },
    {
      id: 'qc-l0-2',
      conceptTag: 'Failure Diagnostics',
      prompt: 'What is the primary risk of training a 100,000-parameter neural network on only 150 noisy tabular samples?',
      options: [
        'Under-parameterization causing zero training accuracy.',
        'Data-starved over-parameterization: near-100% training accuracy with poor generalization.',
        'Automatic conversion into a deterministic rule engine.',
        'Elimination of distribution shift at inference time.',
      ],
      correctIndex: 1,
      explanation:
        'Excess capacity relative to dataset size leads to memorizing noise; match model capacity to data scale or use simpler classical baselines.',
    },
  ],
  'l1-linalg-calc': [
    {
      id: 'qc-l1-1',
      conceptTag: 'Linear Alignment',
      prompt: 'In the linear score z = w · x, what does a positive dot product indicate geometrically?',
      options: [
        'Vectors w and x are strictly orthogonal (90° apart).',
        'Vector x points partially in the same direction as w (cos(θ) > 0).',
        'The weight matrix determinant must equal zero.',
        'Cross-entropy loss has reached infinity.',
      ],
      correctIndex: 1,
      explanation:
        'Because w · x = ||w|| ||x|| cos(θ), a positive dot product means the angle θ between w and x is acute (cos(θ) > 0).',
    },
    {
      id: 'qc-l1-2',
      conceptTag: 'Gradient Direction',
      prompt: 'If the partial derivative ∂L/∂w at the current parameter value is negative (-6.0), how should gradient descent update w?',
      options: [
        'Decrease w, because negative slope means moving left lowers loss.',
        'Increase w, because w_new = w - η(∂L/∂w) adds a positive step to go downhill.',
        'Freeze w at zero to prevent matrix collapse.',
        'Switch to element-wise Hadamard division.',
      ],
      correctIndex: 1,
      explanation:
        'A negative derivative means loss decreases as w increases; subtracting η · (-6.0) moves w upward toward the minimum.',
    },
  ],
  'l2-neuron': [
    {
      id: 'qc-l2-1',
      conceptTag: 'Neuron Computation',
      prompt: 'Given inputs x = [1, 2], weights w = [2, -1], and bias b = 1, what is the pre-activation z = w·x + b?',
      options: ['0', '1', '2', '4'],
      correctIndex: 1,
      explanation: 'z = (2 × 1) + (-1 × 2) + 1 = 2 - 2 + 1 = 1.',
    },
    {
      id: 'qc-l2-2',
      conceptTag: 'Linear Separability',
      prompt: 'Why can a single artificial neuron solve logical AND and OR, yet fail completely on XOR?',
      options: [
        'XOR requires negative biases, which neurons disallow.',
        'A single neuron defines one linear hyperplane, whereas XOR classes are not linearly separable.',
        'Sigmoid activations cannot output values above 0.5.',
        'Single neurons ignore bias terms during inference.',
      ],
      correctIndex: 1,
      explanation:
        'One neuron cuts input space with a single straight line (or hyperplane); XOR requires combining at least two boundaries via a hidden layer.',
    },
  ],
  'l3-mlp-arch': [
    {
      id: 'qc-l3-1',
      conceptTag: 'Tensor Shapes & Parameters',
      prompt: 'A dense layer maps 8 input features to 4 output neurons including biases. How many trainable parameters does it contain?',
      options: ['12', '32', '36', '40'],
      correctIndex: 2,
      explanation: 'Weights form an 8 × 4 = 32 matrix plus 4 bias values, totaling 32 + 4 = 36 trainable parameters.',
    },
    {
      id: 'qc-l3-2',
      conceptTag: 'Depth Without Nonlinearity',
      prompt: 'What happens to representational power if you stack 4 hidden layers using only linear activations (a = z)?',
      options: [
        'It gains exponential non-linear capacity.',
        'The composition of linear maps collapses algebraically into a single linear transform.',
        'It solves XOR with fewer epochs.',
        'It automatically prevents vanishing gradients.',
      ],
      correctIndex: 1,
      explanation:
        'W₄(W₃(W₂(W₁x))) = W_eq · x; without nonlinear activation functions between layers, depth adds zero extra expressivity.',
    },
  ],
  'l4-activations': [
    {
      id: 'qc-l4-1',
      conceptTag: 'Sigmoid Saturation',
      prompt: 'Why do deep networks with Sigmoid hidden activations suffer from vanishing gradients?',
      options: [
        'Sigmoid outputs negative infinity when z is positive.',
        'Its derivative σ′(z) ≤ 0.25 everywhere and approaches 0 in saturated tails, shrinking chained gradients.',
        'Sigmoid is non-differentiable at z = 0.',
        'Sigmoid multiplies tensor rank by 2 at each layer.',
      ],
      correctIndex: 1,
      explanation:
        'Multiplying many derivatives ≤ 0.25 across depth decays the gradient exponentially toward zero before reaching early layers.',
    },
    {
      id: 'qc-l4-2',
      conceptTag: 'Dead ReLU Cure',
      prompt: 'When a ReLU neuron receives negative pre-activations (z < 0) across all samples, why does it stop learning—and what fixes it?',
      options: [
        'Its gradient is 1.0 everywhere; Sigmoid fixes it.',
        'Its derivative is 0 for z < 0 so weight updates vanish; Leaky ReLU or GELU keeps a nonzero slope.',
        'Its bias grows unboundedly; raising learning rate fixes it.',
        'ReLU only fails when batch size exceeds 16.',
      ],
      correctIndex: 1,
      explanation:
        'Once a ReLU unit stays in z < 0, ∂a/∂z = 0 blocks gradient updates; Leaky ReLU (αz for z < 0) preserves gradient flow.',
    },
  ],
  'l5-forward': [
    {
      id: 'qc-l5-1',
      conceptTag: 'Matrix Dimensions',
      prompt: 'For a mini-batch X of shape (16, 12) passing through W of shape (12, 32) with bias b of shape (32,), what is the output shape of Z = XW + b?',
      options: ['(12, 32)', '(16, 32)', '(32, 16)', '(16, 12)'],
      correctIndex: 1,
      explanation:
        'Matrix multiplication (16, 12) @ (12, 32) contracts the shared dimension 12 and produces (16, 32), with bias b broadcast across the 16 batch rows.',
    },
    {
      id: 'qc-l5-2',
      conceptTag: 'Execution Order',
      prompt: 'In a standard neural layer forward pass, what is the exact sequence of operations?',
      options: [
        'Apply nonlinearity σ(X), then multiply by W, then add bias b.',
        'Compute affine transform Z = XW + b first, then apply element-wise activation A = σ(Z).',
        'Compute loss L first, then propagate activations backward.',
        'Transpose batch rows into features before bias addition.',
      ],
      correctIndex: 1,
      explanation:
        'Each layer computes the affine projection Z = XW + b and then applies the activation function A = σ(Z) to produce inputs for the next layer.',
    },
  ],
  'l6-losses': [
    {
      id: 'qc-l6-1',
      conceptTag: 'Regression Outliers',
      prompt: 'How does Mean Absolute Error (MAE) or Huber loss behave differently from MSE on large prediction outliers?',
      options: [
        'MSE grows linearly while MAE grows quadratically.',
        'MSE squares errors (e²), magnifying outlier gradients, whereas MAE/Huber grows linearly in the tail.',
        'MSE is only defined for binary classification.',
        'Huber loss removes all gradients near zero error.',
      ],
      correctIndex: 1,
      explanation:
        'Squared error produces gradients proportional to 2(ŷ - y), causing outliers to dominate updates; Huber caps large-error slope linearly.',
    },
    {
      id: 'qc-l6-2',
      conceptTag: 'Numerical Stability',
      prompt: 'Why should Binary Cross-Entropy (BCE) avoid taking log(p) directly without clamping or logits-based formulation?',
      options: [
        'Because log(p) returns integers instead of floats.',
        'When predicted probability p hits 0 or 1, log(0) evaluates to -∞ and produces NaN gradients.',
        'Because BCE ignores target label y.',
        'Clamping makes BCE equivalent to MSE.',
      ],
      correctIndex: 1,
      explanation:
        'Extreme predictions p → 0 or p → 1 cause log(0) overflow; BCEWithLogitsLoss or epsilon clamping keeps computation finite.',
    },
  ],
  'l7-backprop': [
    {
      id: 'qc-l7-1',
      conceptTag: 'Chain Rule',
      prompt: 'For a neuron z = w·x + b, a = σ(z), and loss L(a), which product yields ∂L/∂w?',
      options: [
        '(∂L/∂a) + (∂a/∂z) + (∂z/∂w)',
        '(∂L/∂a) · (∂a/∂z) · x',
        '(∂L/∂z) / (∂z/∂w)',
        'w · x · (∂L/∂a)',
      ],
      correctIndex: 1,
      explanation:
        'By the chain rule, ∂L/∂w = (∂L/∂a)(∂a/∂z)(∂z/∂w), and since z = wx + b, ∂z/∂w = x.',
    },
    {
      id: 'qc-l7-2',
      conceptTag: 'Autograd Pitfalls',
      prompt: 'What happens in PyTorch if you omit optimizer.zero_grad() before loss.backward() across training steps?',
      options: [
        'Gradients are discarded and weights never update.',
        'New gradients add onto previous step gradients (.grad += ...), corrupting parameter updates.',
        'All weights reset to 0.0 automatically.',
        'Forward propagation skips the bias vector.',
      ],
      correctIndex: 1,
      explanation:
        'PyTorch accumulates gradients into .grad buffers by default; clearing them each iteration prevents stale gradients from mixing across batches.',
    },
  ],
  'l8-optimizers': [
    {
      id: 'qc-l8-1',
      conceptTag: 'Momentum vs Vanilla SGD',
      prompt: 'Why does Momentum converge faster than vanilla SGD inside a narrow, ill-conditioned loss ravine?',
      options: [
        'It doubles the learning rate randomly on every step.',
        'It averages past gradients, canceling opposing cross-valley oscillations while reinforcing consistent along-valley progress.',
        'It replaces gradients with second-order matrix inverses.',
        'It disables weight updates along steep axes.',
      ],
      correctIndex: 1,
      explanation:
        'Exponentially weighted gradient velocity dampens high-frequency zigzag components and accumulates speed along steady descent directions.',
    },
    {
      id: 'qc-l8-2',
      conceptTag: 'Adaptive Moments',
      prompt: 'In Adam, what role does the second-moment estimate v_t (smoothed squared gradients) play?',
      options: [
        'It stores the validation accuracy history.',
        'It scales each parameter’s step inversely by √v̂_t so parameters with large gradients take controlled steps.',
        'It resets batch normalization statistics.',
        'It zeroes out negative gradients.',
      ],
      correctIndex: 1,
      explanation:
        'Dividing by √v̂_t + ε provides per-parameter adaptive step normalization across steep and flat loss coordinates.',
    },
  ],
  'l9-training': [
    {
      id: 'qc-l9-1',
      conceptTag: 'Data Leakage Prevention',
      prompt: 'Why must feature mean μ and standard deviation σ be computed strictly on the training split after splitting the dataset?',
      options: [
        'Because validation sets cannot be normalized numerically.',
        'Computing μ and σ across the full dataset leaks validation/test distribution statistics into training.',
        'Because PyTorch requires train and test means to differ.',
        'To reduce the number of iterations per epoch.',
      ],
      correctIndex: 1,
      explanation:
        'Fitting scalers before splitting leaks held-out distributional information and produces overly optimistic validation metrics.',
    },
    {
      id: 'qc-l9-2',
      conceptTag: 'Evaluation Mode',
      prompt: 'What is the purpose of calling model.eval() and torch.no_grad() during validation?',
      options: [
        'To double the learning rate during evaluation.',
        'To freeze Dropout/BatchNorm training behavior and skip building the autograd graph, saving memory.',
        'To shuffle validation samples into the training loader.',
        'To reinitialize model weights before computing loss.',
      ],
      correctIndex: 1,
      explanation:
        'model.eval() switches BatchNorm/Dropout to deterministic inference behavior, while torch.no_grad() avoids storing intermediate activations.',
    },
  ],
  'l10-failures': [
    {
      id: 'qc-l10-1',
      conceptTag: 'Failure Diagnosis',
      prompt: 'If training loss stays high (e.g., 1.85) and validation loss is also high (1.89) after 80 epochs, what is the primary issue?',
      options: [
        'Severe overfitting; immediately increase Dropout to 0.7.',
        'Underfitting or optimization failure; check learning rate, capacity, or gradient flow rather than adding regularization.',
        'Validation data leakage.',
        'Excessive training accuracy.',
      ],
      correctIndex: 1,
      explanation:
        'High training loss indicates the model is failing to fit even the training data (underfitting/optimization issue); adding Dropout worsens it.',
    },
    {
      id: 'qc-l10-2',
      conceptTag: 'Weight Decay',
      prompt: 'How does L2 regularization (weight decay λ) combat overfitting when validation loss diverges upward above training loss?',
      options: [
        'It increases batch size automatically on every epoch.',
        'It penalizes large weight magnitudes via (λ/2)Σwᵢ², discouraging memorization of training noise.',
        'It drops 50% of validation examples.',
        'It turns off nonlinear activations.',
      ],
      correctIndex: 1,
      explanation:
        'Weight decay pulls parameters toward zero unless strongly supported by data gradients, limiting variance and memorization.',
    },
  ],
  'l11-cnn': [
    {
      id: 'qc-l11-1',
      conceptTag: 'Spatial Output Geometry',
      prompt: 'Using H_out = ⌊(H + 2P - K) / S⌋ + 1, what is the output height for a 10×10 input, 3×3 kernel, padding P=1, stride S=1?',
      options: ['8', '9', '10', '12'],
      correctIndex: 2,
      explanation: '⌊(10 + 2(1) - 3) / 1⌋ + 1 = ⌊9 / 1⌋ + 1 = 10; P=1 preserves spatial size for a 3×3 kernel.',
    },
    {
      id: 'qc-l11-2',
      conceptTag: 'Inductive Bias',
      prompt: 'Why do convolutional layers require vastly fewer parameters than dense layers on high-resolution images?',
      options: [
        'Convolutions discard color channels before training.',
        'Small local kernels share the same weights across every spatial position.',
        'CNNs do not use bias parameters.',
        'Convolutions freeze weights after epoch 1.',
      ],
      correctIndex: 1,
      explanation:
        'Weight sharing reuses each K×K filter across the entire spatial grid, enforcing local connectivity and translation equivariance.',
    },
  ],
  'l11-rnn-transformer': [
    {
      id: 'qc-l11seq-1',
      conceptTag: 'Attention Scaling',
      prompt: 'In Attention(Q, K, V) = softmax(QKᵀ / √d_k) V, what happens if √d_k scaling is omitted when d_k is large?',
      options: [
        'Keys and Values become identical.',
        'Dot products grow large in variance, pushing softmax into near-one-hot saturation with tiny gradients.',
        'Causal masking stops blocking future tokens.',
        'Sequence length is halved automatically.',
      ],
      correctIndex: 1,
      explanation:
        'Dividing by √d_k keeps QKᵀ variance ~1 so softmax retains smooth probability mass and healthy gradient flow.',
    },
    {
      id: 'qc-l11seq-2',
      conceptTag: 'Order & Causality',
      prompt: 'Why do Transformer models require positional encodings in addition to self-attention?',
      options: [
        'To compress float32 weights to int4.',
        'Self-attention is permutation-equivariant across tokens and otherwise ignores word order.',
        'Positional encodings replace Value projections V.',
        'RNN hidden states require positional encodings to unroll.',
      ],
      correctIndex: 1,
      explanation:
        'Without positional encodings, permuting input tokens produces the exact same attention interactions (bag-of-words behavior).',
    },
  ],
  'l12-python': [
    {
      id: 'qc-l12-1',
      conceptTag: 'Autograd Integrity',
      prompt: 'Why can in-place operations (e.g., x += 1) on tensors needed for backward() raise runtime errors in PyTorch?',
      options: [
        'PyTorch does not support integer addition.',
        'In-place mutation overwrites saved intermediate values required by the chain rule during loss.backward().',
        'In-place operations move tensors from GPU to CPU.',
        'In-place addition disables optimizer.step().',
      ],
      correctIndex: 1,
      explanation:
        'Autograd caches forward tensors needed to evaluate local derivatives; mutating them in place invalidates the computation graph.',
    },
    {
      id: 'qc-l12-2',
      conceptTag: 'Framework Parity',
      prompt: 'When verifying a custom NumPy backward pass against PyTorch autograd, what constitutes mathematical parity?',
      options: [
        'Both run in the exact same wall-clock milliseconds.',
        'Parameter gradients match within tight numerical tolerance (e.g., < 1e-6) on identical inputs and weights.',
        'PyTorch uses fewer lines of code.',
        'Both produce identical random initializations without setting a seed.',
      ],
      correctIndex: 1,
      explanation:
        'Framework parity means manual chain-rule derivatives agree numerically with autograd gradients given identical inputs and parameters.',
    },
  ],
  'l13-systems': [
    {
      id: 'qc-l13-1',
      conceptTag: 'Quantization Memory',
      prompt: 'Approximately how much weight VRAM does a 4-billion-parameter model occupy in FP16 (2 bytes/param) vs INT4 (0.5 bytes/param)?',
      options: [
        '16 GB in FP16 vs 4 GB in INT4',
        '8 GB in FP16 vs 2 GB in INT4',
        '4 GB in FP16 vs 1 GB in INT4',
        '2 GB in FP16 vs 500 MB in INT4',
      ],
      correctIndex: 1,
      explanation: '4B × 2 bytes = 8 GB in FP16; 4B × 0.5 bytes = 2 GB in INT4 (a 4× memory reduction).',
    },
    {
      id: 'qc-l13-2',
      conceptTag: 'LoRA Efficiency',
      prompt: 'How does LoRA (W = W₀ + (α/r)BA) drastically cut fine-tuning memory compared to full fine-tuning?',
      options: [
        'It deletes half the transformer layers before training.',
        'It freezes W₀ and stores gradients/optimizer states only for the small low-rank matrices A and B.',
        'It removes the softmax output layer.',
        'It forces batch size to 1024.',
      ],
      correctIndex: 1,
      explanation:
        'Optimizer states (e.g., Adam m and v) dominate training VRAM; restricting trainable parameters to rank-r adapters A and B shrinks state memory orders of magnitude.',
    },
  ],
  'l14-mlops': [
    {
      id: 'qc-l14-1',
      conceptTag: 'Training-Serving Skew',
      prompt: 'What causes silent training-serving skew even when an API returns HTTP 200 with zero server exceptions?',
      options: [
        'Using GPU inference instead of CPU inference.',
        'Applying different feature preprocessing or normalization at serving time than was fitted during training.',
        'Logging request latency percentiles.',
        'Versioning model weights with SHA-256 checksums.',
      ],
      correctIndex: 1,
      explanation:
        'Mismatched tokenization, scaling, or missing-value imputation shifts model inputs without raising software errors.',
    },
    {
      id: 'qc-l14-2',
      conceptTag: 'Drift Monitoring',
      prompt: 'What does a rising Population Stability Index (PSI) on live inference features alert engineers to?',
      options: [
        'Server disk storage has exceeded 95% capacity.',
        'Live input feature distributions have shifted away from the training baseline (covariate drift).',
        'The optimizer learning rate has decayed to zero.',
        'Unit tests failed during CI.',
      ],
      correctIndex: 1,
      explanation:
        'PSI compares binned live feature distributions P_live against P_train; large values signal covariate drift requiring evaluation or retraining.',
    },
  ],
  'l15-research': [
    {
      id: 'qc-l15-1',
      conceptTag: 'Experimental Control',
      prompt: 'If you switch optimizer from SGD to AdamW AND double hidden width in the same run, why is any gain scientifically inconclusive?',
      options: [
        'AdamW cannot be used on wide networks.',
        'The variables are confounded—you cannot isolate which change caused the metric difference.',
        'Width changes invalidate random seeds.',
        'Paired baselines require at least 100 GPUs.',
      ],
      correctIndex: 1,
      explanation:
        'Valid ablation studies vary one independent variable at a time while holding data, seeds, and compute budget constant.',
    },
    {
      id: 'qc-l15-2',
      conceptTag: 'Reproducible Evidence',
      prompt: 'Why should an engineering conclusion report variance across multiple paired seeds rather than a single lucky run?',
      options: [
        'Single runs cannot compute validation loss.',
        'Stochastic initialization and batch order create run-to-run variance that can mask or mimic true architectural gains.',
        'Multiple seeds double model accuracy automatically.',
        'Seed pairing eliminates the need for a held-out test set.',
      ],
      correctIndex: 1,
      explanation:
        'Testing across matched random seeds separates genuine algorithmic improvements from random initialization noise.',
    },
  ],
};

export function getQuickKnowledgeCheckQuestions(lesson: LessonData): QuickCheckQuestion[] {
  const curated = QUICK_CHECKS_BY_LESSON[lesson.id];
  if (curated && curated.length > 0) {
    return curated;
  }
  return lesson.quiz.slice(0, 2).map((q, idx) => ({
    ...q,
    conceptTag: idx === 0 ? 'Core Concept' : 'Application',
  }));
}

export function evaluateQuickKnowledgeCheck(
  questions: QuickCheckQuestion[],
  selectedAnswers: Record<string, number>
): QuickCheckEvaluation {
  const results: QuickCheckQuestionResult[] = questions.map((q) => {
    const raw = selectedAnswers[q.id];
    const selectedIndex = typeof raw === 'number' && Number.isInteger(raw) ? raw : null;
    const isCorrect = selectedIndex !== null && selectedIndex === q.correctIndex;
    return {
      questionId: q.id,
      selectedIndex,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation,
    };
  });

  const total = questions.length;
  const answeredCount = results.filter((r) => r.selectedIndex !== null).length;
  const correctCount = results.filter((r) => r.isCorrect).length;
  const allAnswered = total > 0 && answeredCount === total;
  const passed = total > 0 && correctCount === total;
  const scorePct = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  return {
    total,
    answeredCount,
    correctCount,
    allAnswered,
    passed,
    scorePct,
    results,
  };
}

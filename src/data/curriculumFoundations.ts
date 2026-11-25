import { CurriculumLevel } from '../types/academy';

export const FOUNDATIONAL_LEVELS: CurriculumLevel[] = [
  {
    levelNumber: 0,
    id: 'level-0',
    title: 'Level 0: Understanding Artificial Intelligence',
    objective: 'Establish first-principles clarity on intelligence, machine learning, deep learning, and when neural networks are—and are not—the right engineering tool.',
    prerequisites: [],
    topics: [
      'AI vs ML vs Deep Learning vs Neural Networks',
      'Rule-Based Systems vs Learned Functions',
      'Biological vs Artificial Neurons',
      'Supervised, Unsupervised & Reinforcement Learning',
      'Unsuitable Problems & Failure Modes',
    ],
    primaryLabId: 'ecosystem',
    lessons: [
      {
        id: 'l0-foundations',
        levelNumber: 0,
        title: '0.1 From Hardcoded Rules to Learned Functions',
        subtitle: 'Why explicit programming breaks on perceptual data and how parameterized learning emerges.',
        estimatedMinutes: 18,
        realWorldProblem: 'Suppose you must write software that distinguishes handwritten digits (0–9) or diagnoses pneumonia from chest X-rays. Writing explicit if/else pixel rules fails immediately because lighting, stroke thickness, and anatomy vary infinitely.',
        backgroundContext: 'Classical software engineering maps inputs to outputs using human-authored logic. Machine learning flips this paradigm: we supply input-output examples and let an optimization algorithm discover the mapping function f(x; θ).',
        fundamentalConcept: 'AI is the broad discipline of building adaptive goal-directed systems. Machine Learning (ML) learns parameters θ from data. Neural Networks are compositional ML models built from layered weighted sums and nonlinearities. Deep Learning stacks many such layers to learn hierarchical representations automatically.',
        whyItExists: 'Human engineers cannot hand-craft decision rules in million-dimensional spaces (images, audio, text). Parameterized function approximators discover statistical structure directly from examples.',
        internalMechanism: 'Instead of fixed rules, a learning system initializes parameters θ, measures prediction error against ground truth, and iteratively adjusts θ to reduce future error.',
        equation: 'ŷ = f(x; θ)   where   θ* = argmin_θ  (1/N) Σ L(f(xᵢ; θ), yᵢ)',
        symbols: [
          { symbol: 'x', name: 'Input Feature Vector', meaning: 'Numerical representation of an observation (e.g., pixel intensities).', shapeOrUnit: 'ℝᵈ' },
          { symbol: 'θ', name: 'Model Parameters', meaning: 'Learnable numbers (weights & biases) adjusted during training.', shapeOrUnit: 'ℝᵖ' },
          { symbol: 'ŷ', name: 'Model Prediction', meaning: 'Estimated target value produced by the function f.', shapeOrUnit: 'ℝᵏ' },
          { symbol: 'L(ŷ, y)', name: 'Loss Function', meaning: 'Scalar penalty measuring discrepancy between prediction ŷ and true label y.', shapeOrUnit: 'ℝ≥0' },
        ],
        workedExample: {
          title: 'Threshold Decision vs Learned Parameter',
          inputs: 'Email spam score features: x₁ = suspicious links (3), x₂ = uppercase ratio (0.8)',
          steps: [
            'Handcrafted rule: if x₁ > 2 and x₂ > 0.5 -> Spam. Fails when legitimate newsletters contain 3 links.',
            'Learned scoring function: z = w₁x₁ + w₂x₂ + b with w₁ = 0.6, w₂ = 2.5, b = -3.0.',
            'Evaluate: z = (0.6 × 3) + (2.5 × 0.8) - 3.0 = 1.8 + 2.0 - 3.0 = 0.8 > 0 -> Spam.',
          ],
          output: 'z = 0.8 (Spam probability via sigmoid ≈ 69.0%)',
          interpretation: 'Unlike rigid Boolean rules, weighted continuous parameters allow nuanced trade-offs across multiple signals and automatic calibration from labeled data.',
        },
        labId: 'ecosystem',
        labPrompt: 'Inspect the AI/ML/DL ecosystem taxonomy and test problem suitability across tabular, perceptual, deterministic arithmetic, and sequential domains.',
        pythonScratchCode: `import numpy as np

# Traditional rule-based classifier vs parameterized linear model
def rule_based_predict(links: int, caps_ratio: float) -> int:
    return 1 if (links > 2 and caps_ratio > 0.5) else 0

def learned_linear_predict(x: np.ndarray, w: np.ndarray, b: float) -> float:
    z = float(np.dot(w, x) + b)
    return 1.0 / (1.0 + np.exp(-z))

x = np.array([3.0, 0.8])
w = np.array([0.6, 2.5])
print("Rule output:", rule_based_predict(3, 0.8))
print("Learned probability:", round(learned_linear_predict(x, w, -3.0), 4))`,
        pythonFrameworkCode: `import torch
import torch.nn as nn

# Minimal PyTorch equivalent of a single parameterized decision unit
model = nn.Sequential(
    nn.Linear(2, 1),
    nn.Sigmoid()
)
x = torch.tensor([[3.0, 0.8]])
with torch.no_grad():
    prob = model(x)
print("PyTorch output:", prob.item())`,
        frameworkComparisonNote: 'PyTorch wraps weight storage, matrix multiplication, and gradient tracking inside nn.Linear, whereas NumPy exposes the raw dot product.',
        engineeringApplication: 'Used in fraud detection, medical triage, speech recognition, and autonomous perception where explicit rule trees collapse under real-world edge cases.',
        commonMistakes: [
          'Deploying deep neural networks on tiny tabular datasets (e.g. 200 rows) where linear models or gradient-boosted trees outperform and generalize better.',
          'Assuming neural networks work on exact symbolic arithmetic or strict deterministic compliance rules without constraints.',
        ],
        failureAnalysis: [
          {
            mode: 'Data-Starved Over-Parameterization',
            cause: 'Using a deep network with 100,000 parameters on 150 noisy samples.',
            symptom: '100% training accuracy, near-random validation performance.',
            remedy: 'Match model capacity to dataset scale or collect more labeled data.',
          },
          {
            mode: 'Distribution Shift Fragility',
            cause: 'Deploying a model trained on clean studio images onto blurry night-camera feeds.',
            symptom: 'Confident wrong predictions on out-of-distribution inputs.',
            remedy: 'Monitor input drift and include representative domain augmentations.',
          },
        ],
        practicalExercise: {
          id: 'ex-l0-ecosystem',
          title: 'Diagnose Problem-to-Paradigm Fit',
          instruction: 'Open the AI Learning Ecosystem Lab below and test at least 3 problem scenarios to verify when neural networks are warranted versus rule engines or classical ML.',
          targetDescription: 'Evaluate 3 problem archetypes in the Ecosystem Lab.',
          labId: 'ecosystem',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q0-1',
            prompt: 'Why are hardcoded if/else rules unsuitable for raw image classification?',
            options: [
              'If/else statements cannot run on GPUs.',
              'Pixel combinations grow combinatorially under lighting, pose, and scale variations.',
              'Images do not contain numerical values.',
              'Rules always execute slower than deep transformers.',
            ],
            correctIndex: 1,
            explanation: 'Natural images vary across millions of pixel dimensions; hand-authoring invariant rules is intractable.',
          },
          {
            id: 'q0-2',
            prompt: 'Which problem is LEAST suitable for a pure neural network?',
            options: [
              'Transcribing noisy spoken audio.',
              'Computing exact double-entry banking ledger balances.',
              'Detecting pedestrians in LiDAR + camera streams.',
              'Translating technical manuals between languages.',
            ],
            correctIndex: 1,
            explanation: 'Deterministic accounting arithmetic requires exact symbolic computation, not statistical approximation.',
          },
        ],
        engineeringChallengeSummary: 'Design a rule-based credit approval system and document 3 edge cases where rigid thresholds fail compared to a learned boundary.',
        summaryPoints: [
          'Deep learning learns hierarchical features via parameterized compositions.',
          'Neural networks excel at unstructured perceptual data but are overkill or brittle for tiny tabular data or exact deterministic rules.',
        ],
      },
    ],
  },
  {
    levelNumber: 1,
    id: 'level-1',
    title: 'Level 1: Mathematical Foundations',
    objective: 'Master the linear algebra, differential calculus, and information theory that power every tensor transformation and gradient update.',
    prerequisites: [0],
    topics: [
      'Vectors, Dot Products & Cosine Alignment',
      'Matrices as Linear Geometric Transformations',
      'Derivatives, Partial Derivatives & Chain Rule',
      'Probability Distributions, Entropy & Cross-Entropy',
    ],
    primaryLabId: 'math-lab',
    lessons: [
      {
        id: 'l1-linalg-calc',
        levelNumber: 1,
        title: '1.1 Vectors, Matrices, Derivatives & Entropy',
        subtitle: 'Every neural layer is a matrix transform plus nonlinearity; every learning step is a derivative.',
        estimatedMinutes: 25,
        realWorldProblem: 'How does a neural network measure similarity between an input image and a learned template, rotate feature space into separable classes, and know which direction lowers error?',
        backgroundContext: 'Linear algebra expresses parallel computations over batches of numbers cleanly. Calculus quantifies how tiny parameter perturbations change loss. Information theory measures surprise between predicted and true probability distributions.',
        fundamentalConcept: 'A dot product w·x measures alignment between weight and input vectors. A matrix W transforms space by stretching, rotating, or shearing. A derivative ∂L/∂w gives the exact local slope telling gradient descent which way is downhill.',
        whyItExists: 'Without vectorization, training billions of parameters would be computationally infeasible. Without the chain rule, deep networks could not assign credit to early layers.',
        internalMechanism: 'Forward passes compose matrix multiplications Wx and nonlinear activations; backward passes multiply local Jacobians using the chain rule.',
        equation: 'w · x = Σ wᵢxᵢ = ||w|| ||x|| cos(θ)   |   H(p, q) = -Σ pᵢ log₂(qᵢ)',
        symbols: [
          { symbol: 'w, x', name: 'Weight & Input Vectors', meaning: 'Ordered arrays of real numbers representing learned direction and input coordinates.', shapeOrUnit: 'ℝⁿ' },
          { symbol: 'cos(θ)', name: 'Cosine Similarity', meaning: 'Normalized angular alignment in [-1, +1] independent of vector length.', shapeOrUnit: 'Scalar' },
          { symbol: '∂L/∂w', name: 'Partial Derivative', meaning: 'Rate of change of scalar loss L with respect to parameter w holding others fixed.', shapeOrUnit: 'ℝ' },
          { symbol: 'H(p, q)', name: 'Cross-Entropy', meaning: 'Average bits needed to encode events from true distribution p using predicted distribution q.', shapeOrUnit: 'Bits' },
        ],
        workedExample: {
          title: 'Dot Product & Derivative Step',
          inputs: 'w = [2, -1], x = [3, 4], quadratic loss L(w) = (w - 5)² at w = 2',
          steps: [
            'Dot product: w · x = (2 × 3) + (-1 × 4) = 6 - 4 = 2.',
            'Norms: ||w|| = √(4 + 1) = 2.236, ||x|| = √(9 + 16) = 5.0.',
            'Alignment: cos(θ) = 2 / (2.236 × 5.0) = 0.1789.',
            'Derivative of L(w) = (w - 5)² at w = 2: dL/dw = 2(2 - 5) = -6 (negative slope means increasing w decreases L).',
          ],
          output: 'w · x = 2.0, dL/dw = -6.0',
          interpretation: 'Positive dot product means x aligns somewhat with w; negative gradient -6 instructs the optimizer to move w upward (+6 × η) toward 5.',
        },
        labId: 'math-lab',
        labPrompt: 'Manipulate 2D vectors to observe live dot products, warp the 2D coordinate grid with a 2×2 matrix, slide along f(x) to inspect tangent derivatives, and compare Shannon entropy vs Cross-Entropy.',
        pythonScratchCode: `import numpy as np

w = np.array([2.0, -1.0])
x = np.array([3.0, 4.0])
dot = np.dot(w, x)
cos_sim = dot / (np.linalg.norm(w) * np.linalg.norm(x))

# Matrix transformation on 2D point
W = np.array([[1.2, -0.5], [0.4, 1.1]])
transformed = W @ x

# Cross-entropy in bits
p = np.array([0.8, 0.2])
q = np.array([0.6, 0.4])
cross_entropy = -np.sum(p * np.log2(q))
print(f"dot={dot}, cos={cos_sim:.3f}, Wx={transformed}, H(p,q)={cross_entropy:.3f} bits")`,
        pythonFrameworkCode: `import torch

w = torch.tensor([2.0, -1.0], requires_grad=True)
loss = (w[0] - 5.0) ** 2
loss.backward()
print("Autograd dL/dw0:", w.grad[0].item())`,
        frameworkComparisonNote: 'PyTorch tracks arithmetic operations on tensors with requires_grad=True and computes exact partial derivatives via .backward().',
        engineeringApplication: 'Cosine similarity powers semantic embedding search; matrix determinants reveal singular/collapsed layers; cross-entropy drives all LLM next-token training.',
        commonMistakes: [
          'Confusing element-wise Hadamard multiplication (A * B) with matrix multiplication (A @ B).',
          'Taking log(0) in cross-entropy without epsilon clamping, producing NaN.',
        ],
        failureAnalysis: [
          {
            mode: 'Singular Matrix Collapse (det(W) = 0)',
            cause: 'Columns of weight matrix W become linearly dependent.',
            symptom: 'Distinct 2D inputs collapse onto a 1D line, permanently losing information.',
            remedy: 'Use orthogonal or Xavier/He initialization and monitor singular values.',
          },
        ],
        practicalExercise: {
          id: 'ex-l1-math',
          title: 'Explore Vector, Matrix & Entropy Mechanics',
          instruction: 'Use the Mathematical Playground to inspect a dot product, a non-zero determinant matrix transform, and cross-entropy divergence.',
          targetDescription: 'Interact with the Mathematical Playground tabs.',
          labId: 'math-lab',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q1-1',
            prompt: 'If two unit vectors are orthogonal (90° apart), what is their dot product?',
            options: ['1.0', '-1.0', '0.0', '0.5'],
            correctIndex: 2,
            explanation: 'w · x = ||w|| ||x|| cos(90°) = 0. Orthogonal features are uncorrelated.',
          },
          {
            id: 'q1-2',
            prompt: 'When predicted distribution q equals true distribution p (q = p), cross-entropy H(p, q) equals:',
            options: ['0 bits always', 'Shannon Entropy H(p)', 'Infinity', '1.0 bit'],
            correctIndex: 1,
            explanation: 'H(p, q) = H(p) + KL(p || q). When q = p, KL divergence is 0 so H(p, q) = H(p).',
          },
        ],
        engineeringChallengeSummary: 'Implement matrix multiplication and finite-difference derivative checks from scratch and verify against NumPy.',
        summaryPoints: [
          'Dot products measure directional similarity; matrices transform vector spaces.',
          'Derivatives quantify local sensitivity and guide gradient descent.',
          'Cross-entropy measures prediction mismatch in bits or nats.',
        ],
      },
    ],
  },
  {
    levelNumber: 2,
    id: 'level-2',
    title: 'Level 2: Anatomy of an Artificial Neuron',
    objective: 'Dissect the atomic computational unit of deep learning: inputs, weights, bias, weighted sum, and nonlinear activation.',
    prerequisites: [1],
    topics: [
      'Biological vs Artificial Neuron Abstraction',
      'Inputs, Weights & Bias Roles',
      'Weighted Summation & Linear Hyperplanes',
      'Threshold Decisions & Single-Perceptron Limits (XOR)',
    ],
    primaryLabId: 'neuron',
    lessons: [
      {
        id: 'l2-neuron',
        levelNumber: 2,
        title: '2.1 Inputs, Weights, Bias & Activation',
        subtitle: 'Inspect the complete pipeline: Inputs → Weighted Sum → Bias → Activation → Output.',
        estimatedMinutes: 20,
        realWorldProblem: 'How does a single decision unit combine multiple noisy sensor readings (e.g., temperature and pressure) into a calibrated risk alert?',
        backgroundContext: 'Inspired loosely by McCulloch-Pitts (1943) and Rosenblatt’s Perceptron (1958), an artificial neuron computes a linear hyperplane separation followed by a squashing or rectifying activation.',
        fundamentalConcept: 'Weights wᵢ scale the importance and polarity (+ excitatory, - inhibitory) of each input xᵢ. Bias b shifts the activation threshold independently of inputs. Activation f(z) introduces nonlinearity.',
        whyItExists: 'Without weights, all features would count equally. Without bias, every decision boundary would be forced to pass through the origin (0, 0).',
        internalMechanism: 'Each input xᵢ multiplies its weight wᵢ; all products sum with bias b to yield pre-activation z; activation f transforms z into output a.',
        equation: 'z = w₁x₁ + w₂x₂ + ... + wₙxₙ + b   |   a = f(z)',
        symbols: [
          { symbol: 'xᵢ', name: 'Input Feature i', meaning: 'Scalar numerical input entering synapse i.', shapeOrUnit: 'ℝ' },
          { symbol: 'wᵢ', name: 'Synaptic Weight i', meaning: 'Learnable multiplier controlling influence of xᵢ.', shapeOrUnit: 'ℝ' },
          { symbol: 'b', name: 'Bias Term', meaning: 'Additive offset shifting the decision threshold.', shapeOrUnit: 'ℝ' },
          { symbol: 'z', name: 'Pre-Activation (Logit)', meaning: 'Result of affine transformation w·x + b.', shapeOrUnit: 'ℝ' },
          { symbol: 'a', name: 'Neuron Activation', meaning: 'Post-nonlinearity output emitted to downstream layers.', shapeOrUnit: 'ℝ' },
        ],
        workedExample: {
          title: 'Logical AND Gate with a Single Neuron',
          inputs: 'x₁ = 1.0, x₂ = 1.0, w₁ = 1.5, w₂ = 1.5, b = -2.2, Activation = Step',
          steps: [
            'Multiply inputs by weights: w₁x₁ = 1.5 × 1 = 1.5; w₂x₂ = 1.5 × 1 = 1.5.',
            'Weighted sum + bias: z = 1.5 + 1.5 - 2.2 = +0.8.',
            'Apply step activation: since z = +0.8 ≥ 0, output a = 1.',
            'Check (1, 0): z = 1.5 + 0 - 2.2 = -0.7 < 0 → a = 0.',
          ],
          output: 'a = 1 for (1,1); a = 0 for (0,0), (1,0), (0,1)',
          interpretation: 'A single hyperplane w₁x₁ + w₂x₂ + b = 0 separates (1,1) from the other three corners cleanly.',
        },
        labId: 'neuron',
        labPrompt: 'Adjust inputs x₁, x₂, weights w₁, w₂, bias b, and activation functions in real time. Watch the 2D linear boundary shift and complete the AND Gate calibration check.',
        pythonScratchCode: `import math

def single_neuron(x1: float, x2: float, w1: float, w2: float, b: float) -> tuple[float, float]:
    z = w1 * x1 + w2 * x2 + b
    a = 1.0 / (1.0 + math.exp(-z))  # Sigmoid
    return z, a

for x1, x2 in [(0,0), (0,1), (1,0), (1,1)]:
    z, a = single_neuron(x1, x2, 5.0, 5.0, -7.5)
    print(f"({x1},{x2}) -> z={z:+.2f}, a={a:.4f}")`,
        pythonFrameworkCode: `import torch
import torch.nn as nn

neuron = nn.Linear(2, 1)
with torch.no_grad():
    neuron.weight.copy_(torch.tensor([[5.0, 5.0]]))
    neuron.bias.copy_(torch.tensor([-7.5]))

inputs = torch.tensor([[0.,0.], [0.,1.], [1.,0.], [1.,1.]])
probs = torch.sigmoid(neuron(inputs))
print(probs.squeeze().tolist())`,
        frameworkComparisonNote: 'Notice that PyTorch stores weights as a [out_features, in_features] matrix even for a single 2→1 neuron.',
        engineeringApplication: 'Logistic regression units serve as binary classification heads (click-through prediction, spam filtering, anomaly alerts) at the final layer of large deep networks.',
        commonMistakes: [
          'Forgetting the bias term, forcing the hyperplane through (0,0) and failing on shifted data.',
          'Expecting a single neuron to solve XOR—which is mathematically impossible with one linear cut.',
        ],
        failureAnalysis: [
          {
            mode: 'Linear Inseparability (XOR Failure)',
            cause: 'Attempting to separate diagonally opposite classes {(0,0),(1,1)} vs {(0,1),(1,0)} with one straight line.',
            symptom: 'Accuracy plateaus at 50–75% forever regardless of training epochs.',
            remedy: 'Add a hidden layer with nonlinear activations (Level 3) to warp space.',
          },
        ],
        practicalExercise: {
          id: 'ex-l2-and-gate',
          title: 'Calibrate a Binary AND-Gate Neuron',
          instruction: 'In the Artificial Neuron Lab, configure w₁, w₂, and bias b (with Sigmoid or Step) so that input (1, 1) outputs > 0.8 while (1, 0), (0, 1), and (0, 0) all output < 0.2.',
          targetDescription: 'Verify AND gate truth table on the live neuron.',
          labId: 'neuron',
          checkType: 'neuron-and-gate',
        },
        quiz: [
          {
            id: 'q2-1',
            prompt: 'What geometric object does z = w₁x₁ + w₂x₂ + b = 0 represent in 2D input space?',
            options: ['A circle', 'A straight decision line', 'A parabolic curve', 'A single point'],
            correctIndex: 1,
            explanation: 'w₁x₁ + w₂x₂ + b = 0 is the standard equation of a straight line (hyperplane in higher dimensions).',
          },
          {
            id: 'q2-2',
            prompt: 'What happens if you increase bias b from -2 to +2 while keeping weights fixed?',
            options: [
              'The decision line rotates 90 degrees.',
              'The decision line shifts parallel to itself, making the neuron fire more easily.',
              'All weights become zero.',
              'The activation function changes from Sigmoid to ReLU.',
            ],
            correctIndex: 1,
            explanation: 'Bias translates the hyperplane without changing its normal vector (orientation).',
          },
        ],
        engineeringChallengeSummary: 'Design a single neuron that implements a 2-input OR gate and prove why XOR cannot be solved by any weight/bias combination.',
        summaryPoints: [
          'A neuron computes z = w·x + b followed by a = f(z).',
          'Weights orient the boundary; bias shifts the threshold.',
          'A single neuron is strictly limited to linearly separable problems.',
        ],
      },
    ],
  },
  {
    levelNumber: 3,
    id: 'level-3',
    title: 'Level 3: Neural Network Architecture',
    objective: 'Compose neurons into multi-layer networks, manage tensor shape compatibility, count trainable parameters, and solve nonlinear problems like XOR.',
    prerequisites: [2],
    topics: [
      'Input, Hidden & Output Layers',
      'Width vs Depth & Universal Approximation',
      'Parameter Counting & Matrix Shapes',
      'Constructive Computational Graphs',
    ],
    primaryLabId: 'network-builder',
    lessons: [
      {
        id: 'l3-mlp-arch',
        levelNumber: 3,
        title: '3.1 Multilayer Perceptrons & Depth vs Width',
        subtitle: 'Why hidden layers bend space so linear output heads can separate XOR and spirals.',
        estimatedMinutes: 24,
        realWorldProblem: 'Real-world data (XOR logic, concentric circles, intertwined spirals) cannot be separated by any single straight line. How do we combine simple linear cuts into curved boundaries?',
        backgroundContext: 'Marvin Minsky & Seymour Papert (1969) showed single perceptrons fail XOR. Multilayer Perceptrons (MLPs) solve this by feeding outputs of hidden neurons—each acting as a different linear feature detector—into subsequent layers.',
        fundamentalConcept: 'Each hidden layer transforms input coordinates into a new representation space. If layer 1 has n_in inputs and n_out neurons, its weight matrix W has shape (n_out, n_in) and bias b has shape (n_out), yielding n_out × (n_in + 1) trainable parameters.',
        whyItExists: 'Combining multiple oriented hyperplanes with nonlinear activations creates convex regions, curves, and arbitrary decision manifolds.',
        internalMechanism: 'Every neuron in layer l connects to every neuron in layer l-1. Selecting any neuron reveals its incoming weight vector, bias, pre-activation z, and activation a.',
        equation: 'Params(l) = (n_{l-1} × n_l) + n_l   |   h = f(W⁽¹⁾x + b⁽¹⁾),  ŷ = σ(W⁽²⁾h + b⁽²⁾)',
        symbols: [
          { symbol: 'n_{l-1}, n_l', name: 'Layer Widths', meaning: 'Number of neurons in previous layer and current layer.', shapeOrUnit: 'ℕ' },
          { symbol: 'W⁽¹⁾', name: 'Hidden Weight Matrix', meaning: 'Matrix connecting input features to hidden neurons.', shapeOrUnit: '(n₁ × n₀)' },
          { symbol: 'h', name: 'Hidden Representation', meaning: 'Warped intermediate feature vector produced by hidden layer.', shapeOrUnit: 'ℝⁿ¹' },
        ],
        workedExample: {
          title: 'Parameter Count for a 2 → 4 → 3 → 1 Network',
          inputs: 'Layer sizes: [2, 4, 3, 1]',
          steps: [
            'Layer 1 (2 → 4): 2 × 4 = 8 weights + 4 biases = 12 parameters.',
            'Layer 2 (4 → 3): 4 × 3 = 12 weights + 3 biases = 15 parameters.',
            'Output (3 → 1): 3 × 1 = 3 weights + 1 bias = 4 parameters.',
            'Total trainable parameters = 12 + 15 + 4 = 31 parameters.',
          ],
          output: '31 trainable parameters (23 weights, 8 biases)',
          interpretation: 'Notice how parameter count scales quadratically with hidden width—doubling layer widths quadruples dense layer parameters.',
        },
        labId: 'network-builder',
        labPrompt: 'Add/remove hidden layers and neurons in the Visual Neural Network Builder. Inspect individual neurons, watch parameter counts update, and train a network live on XOR.',
        pythonScratchCode: `import numpy as np

# Counting parameters and shapes for [2, 4, 1]
sizes = [2, 4, 1]
weights = [np.random.randn(out_d, in_d) * 0.5 for in_d, out_d in zip(sizes[:-1], sizes[1:])]
biases = [np.zeros((out_d, 1)) for out_d in sizes[1:]]

total_params = sum(w.size + b.size for w, b in zip(weights, biases))
print("Shapes:", [(w.shape, b.shape) for w, b in zip(weights, biases)])
print("Total trainable parameters:", total_params)`,
        pythonFrameworkCode: `import torch.nn as nn

model = nn.Sequential(
    nn.Linear(2, 4),
    nn.Tanh(),
    nn.Linear(4, 1),
    nn.Sigmoid()
)
total = sum(p.numel() for p in model.parameters() if p.requires_grad)
print("PyTorch trainable params:", total)`,
        frameworkComparisonNote: 'model.parameters() iterates over all registered weight and bias tensors automatically for parameter counting and optimizer binding.',
        engineeringApplication: 'MLP blocks form the feed-forward sub-layers inside every modern Transformer and tabular deep learning pipeline.',
        commonMistakes: [
          'Misaligning inner matrix dimensions (W₁ output width must equal W₂ input width).',
          'Adding unnecessary depth without normalization or residual connections.',
        ],
        failureAnalysis: [
          {
            mode: 'Shape Mismatch Runtime Crash',
            cause: 'Layer 1 outputs 6 features while Layer 2 expects 4 input dimensions.',
            symptom: 'Matrix multiplication fails immediately with dimension incompatibility.',
            remedy: 'Verify out_features[l-1] === in_features[l] across all adjacent layers.',
          },
        ],
        practicalExercise: {
          id: 'ex-l3-xor',
          title: 'Solve Nonlinear XOR in the Network Builder',
          instruction: 'Configure at least 1 hidden layer (e.g., 2 → 4 → 1 with Tanh) on the XOR dataset and train until validation accuracy reaches ≥ 90%.',
          targetDescription: 'Achieve ≥ 90% XOR accuracy with an MLP.',
          labId: 'network-builder',
          checkType: 'mlp-xor-solve',
        },
        quiz: [
          {
            id: 'q3-1',
            prompt: 'How many trainable parameters are in a fully connected layer mapping 10 inputs to 5 neurons (with biases)?',
            options: ['15', '50', '55', '60'],
            correctIndex: 2,
            explanation: 'Weights = 10 × 5 = 50, Biases = 5, Total = 55 parameters.',
          },
          {
            id: 'q3-2',
            prompt: 'If a 5-layer MLP uses ONLY Linear activations in every hidden layer, what function can it represent?',
            options: [
              'Any arbitrary smooth curve',
              'Only a single linear hyperplane',
              'Polynomials up to degree 5',
              'Piecewise step functions',
            ],
            correctIndex: 1,
            explanation: 'The product of linear matrices W₅W₄W₃W₂W₁x collapses algebraically into one equivalent linear matrix W_eq x.',
          },
        ],
        engineeringChallengeSummary: 'Design the smallest possible MLP (fewest parameters) that achieves > 95% accuracy on the Circle dataset.',
        summaryPoints: [
          'Hidden layers warp input features into linearly separable representations.',
          'Layer parameter count equals (in × out) + out.',
        ],
      },
    ],
  },
  {
    levelNumber: 4,
    id: 'level-4',
    title: 'Level 4: Activation Functions',
    objective: 'Understand why nonlinear transformations are essential and diagnose saturation, dead ReLU neurons, and vanishing gradients.',
    prerequisites: [3],
    topics: [
      'Linear, Step, Sigmoid, Tanh',
      'ReLU, Leaky ReLU, ELU, GELU & Softmax',
      'Derivatives & Saturation Regions',
      'Dead Neurons & Vanishing Gradient Attenuation',
    ],
    primaryLabId: 'activations',
    lessons: [
      {
        id: 'l4-activations',
        levelNumber: 4,
        title: '4.1 Nonlinearity, Derivatives & Saturation',
        subtitle: 'Compare activation curves alongside their exact derivatives and multi-layer gradient survival.',
        estimatedMinutes: 22,
        realWorldProblem: 'Early deep networks with 10+ Sigmoid layers failed to train—early layers learned almost nothing. Why did gradients vanish before reaching layer 1?',
        backgroundContext: 'Activation functions govern both forward representational expressivity and backward gradient flow. Every layer multiplies the backward gradient by f\'(z).',
        fundamentalConcept: 'Sigmoid has maximum derivative 0.25 (at z=0) and drops near 0 when |z|>4 (saturation). Multiplying 0.25 across 8 layers attenuates gradients by 0.25⁸ ≈ 0.000015! ReLU solves saturation for z>0 with derivative 1, though negative z causes zero gradient (dead neurons).',
        whyItExists: 'To let gradients survive deep backpropagation while preserving nonlinear representational power.',
        internalMechanism: 'During forward pass, f(z) shapes activation magnitude; during backward pass, f\'(z) acts as a local valve scaling incoming gradient ∂L/∂a.',
        equation: "σ'(z) = σ(z)(1 - σ(z)) ≤ 0.25   |   ReLU'(z) = 1 (z > 0), 0 (z ≤ 0)",
        symbols: [
          { symbol: "f'(z)", name: 'Activation Derivative', meaning: 'Slope of activation function at pre-activation z; scales backward gradient.', shapeOrUnit: 'ℝ' },
          { symbol: '∏ f\'(zₗ)', name: 'Depth Gradient Product', meaning: 'Cumulative attenuation factor across L layers during backprop.', shapeOrUnit: 'ℝ' },
        ],
        workedExample: {
          title: 'Gradient Attenuation Across 6 Layers',
          inputs: 'Input pre-activation z = 2.0 at each of 6 hidden layers',
          steps: [
            'Sigmoid at z=2.0: σ(2) = 0.8808, σ\'(2) = 0.8808 × (1 - 0.8808) = 0.1050.',
            'Across 6 Sigmoid layers: 0.1050⁶ = 1.34 × 10⁻⁶ (gradient practically vanishes!).',
            'ReLU at z=2.0: ReLU\'(2) = 1.0. Across 6 ReLU layers: 1.0⁶ = 1.0 (100% preserved).',
          ],
          output: 'Sigmoid survival: 0.00013% vs ReLU survival: 100%',
          interpretation: 'This 750,000× difference in gradient survival explains why ReLU and GELU unlocked deep neural architectures.',
        },
        labId: 'activations',
        labPrompt: 'Sweep z across [-6, +6] in the Activation Laboratory to inspect f(z), f\'(z), saturation zones, and 10-layer gradient survival.',
        pythonScratchCode: `import numpy as np

def gelu(z):
    return 0.5 * z * (1.0 + np.tanh(np.sqrt(2/np.pi) * (z + 0.044715 * z**3)))

def sigmoid_deriv(z):
    s = 1.0 / (1.0 + np.exp(-z))
    return s * (1.0 - s)

print("Sigmoid deriv at z=3 across 8 layers:", sigmoid_deriv(3.0) ** 8)
print("GELU(1.5):", round(float(gelu(1.5)), 4))`,
        pythonFrameworkCode: `import torch
import torch.nn.functional as F

z = torch.tensor([-3.0, 0.0, 2.0], requires_grad=True)
y = F.gelu(z).sum()
y.backward()
print("GELU gradients:", z.grad.tolist())`,
        frameworkComparisonNote: 'Modern Transformers favor F.gelu or SwiGLU for smooth curvature around zero without hard dead-zone cutoffs.',
        engineeringApplication: 'ReLU/LeakyReLU dominate vision CNNs; GELU dominates LLMs; Softmax converts final logits into calibrated class probabilities.',
        commonMistakes: [
          'Placing Softmax inside hidden layers instead of the output layer.',
          'Using Sigmoid in deep hidden stacks without residual connections or LayerNorm.',
        ],
        failureAnalysis: [
          {
            mode: 'Dead ReLU Collapse',
            cause: 'A large negative gradient update pushes bias b << 0 so z < 0 for every training example.',
            symptom: 'Neuron outputs 0 constantly and receives 0 gradient forever.',
            remedy: 'Lower learning rate, use He initialization, or switch to Leaky ReLU / GELU.',
          },
        ],
        practicalExercise: {
          id: 'ex-l4-act',
          title: 'Analyze Saturation & Dead Zones',
          instruction: 'Compare Sigmoid, ReLU, and GELU in the Activation Lab at z = -3.0 and z = +3.5 to observe derivative collapse vs survival.',
          targetDescription: 'Inspect 3 activation functions across negative & positive regimes.',
          labId: 'activations',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q4-1',
            prompt: 'What is the maximum possible derivative of the standard Sigmoid function σ(z)?',
            options: ['1.0', '0.5', '0.25', '0.1'],
            correctIndex: 2,
            explanation: 'At z = 0, σ(0) = 0.5, so σ\'(0) = 0.5 × (1 - 0.5) = 0.25.',
          },
          {
            id: 'q4-2',
            prompt: 'Which problem does Leaky ReLU directly address compared to standard ReLU?',
            options: [
              'Output values exceeding 1.0',
              'Dead neurons stuck with zero gradient when z < 0',
              'Matrix shape mismatches',
              'High softmax temperature',
            ],
            correctIndex: 1,
            explanation: 'Leaky ReLU maintains a small slope α (e.g. 0.01–0.1) for negative inputs so gradients remain non-zero.',
          },
        ],
        engineeringChallengeSummary: 'Train two identical 5-layer MLPs—one with Sigmoid and one with ReLU—and document gradient norms at Layer 1.',
        summaryPoints: [
          'Activation functions provide essential nonlinearity.',
          'Derivative magnitude controls gradient survival across depth.',
        ],
      },
    ],
  },
  {
    levelNumber: 5,
    id: 'level-5',
    title: 'Level 5: Forward Propagation',
    objective: 'Trace matrix multiplication, bias broadcasting, and tensor shapes step by step across every layer of a neural network.',
    prerequisites: [4],
    topics: [
      'Vectorized Layer Equations',
      'Weight Matrices & Bias Broadcasting',
      'Single-Layer vs Multi-Layer Execution',
      'Batch Processing & Tensor Shapes',
    ],
    primaryLabId: 'forward-prop',
    lessons: [
      {
        id: 'l5-forward',
        levelNumber: 5,
        title: '5.1 Layer-by-Layer Matrix Forward Pass',
        subtitle: 'Execute Z[l] = W[l]A[l-1] + b[l] and A[l] = f(Z[l]) one layer at a time.',
        estimatedMinutes: 20,
        realWorldProblem: 'When debugging a production model, you must know the exact tensor shape and intermediate numerical output at every single layer—never treat forward inference as a black box.',
        backgroundContext: 'Forward propagation computes predictions sequentially from input A[0]=X through hidden activations A[1..L-1] to output A[L], caching Z[l] and A[l] for backpropagation.',
        fundamentalConcept: 'Every dense layer performs two atomic steps: an affine matrix transform Z[l] = W[l]A[l-1] + b[l] and an element-wise nonlinearity A[l] = f(Z[l]).',
        whyItExists: 'Expressing neuron loops as matrix multiplications lets CPUs and GPUs compute thousands of neurons simultaneously in hardware BLAS kernels.',
        internalMechanism: 'For batch size B, input X has shape (B, d_in). Weight matrix W has shape (d_out, d_in). Bias b broadcasts across all B rows.',
        equation: 'Z⁽ˡ⁾ = W⁽ˡ⁾ A⁽ˡ⁻¹⁾ + b⁽ˡ⁾   |   A⁽ˡ⁾ = f⁽ˡ⁾(Z⁽ˡ⁾)',
        symbols: [
          { symbol: 'A⁽ˡ⁻¹⁾', name: 'Previous Layer Activation', meaning: 'Input tensor entering layer l (A⁽⁰⁾ = X).', shapeOrUnit: '(n_{l-1} × B)' },
          { symbol: 'W⁽ˡ⁾', name: 'Layer Weight Matrix', meaning: 'Learnable linear projection matrix for layer l.', shapeOrUnit: '(n_l × n_{l-1})' },
          { symbol: 'Z⁽ˡ⁾', name: 'Pre-Activation Tensor', meaning: 'Affine output cached for backward derivative f\'(Z⁽ˡ⁾).', shapeOrUnit: '(n_l × B)' },
        ],
        workedExample: {
          title: 'Two-Layer Forward Pass',
          inputs: 'A⁽⁰⁾ = [1.0, 0.5]ᵀ, W⁽¹⁾ = [[0.5, -0.4], [0.2, 0.8]], b⁽¹⁾ = [0.1, -0.2]ᵀ, ReLU',
          steps: [
            'z₁ = (0.5×1.0) + (-0.4×0.5) + 0.1 = 0.5 - 0.2 + 0.1 = 0.40.',
            'z₂ = (0.2×1.0) + (0.8×0.5) - 0.2 = 0.2 + 0.4 - 0.2 = 0.40.',
            'Apply ReLU: A⁽¹⁾ = [max(0, 0.40), max(0, 0.40)] = [0.40, 0.40].',
          ],
          output: 'Z⁽¹⁾ = [0.40, 0.40]ᵀ, A⁽¹⁾ = [0.40, 0.40]ᵀ',
          interpretation: 'Both pre-activations are positive, so ReLU passes [0.40, 0.40] forward to the output layer.',
        },
        labId: 'forward-prop',
        labPrompt: 'Step through Forward Propagation layer by layer, inspect the exact weight matrices, products, and activation tensors in Visual, Math, and Computational views.',
        pythonScratchCode: `import numpy as np

A0 = np.array([[1.0], [0.5]])
W1 = np.array([[0.5, -0.4], [0.2, 0.8]])
b1 = np.array([[0.1], [-0.2]])

Z1 = W1 @ A0 + b1
A1 = np.maximum(0, Z1)  # ReLU
print("Z1:\\n", Z1)
print("A1:\\n", A1)`,
        pythonFrameworkCode: `import torch
import torch.nn as nn

layer = nn.Linear(2, 2)
with torch.no_grad():
    layer.weight.copy_(torch.tensor([[0.5, -0.4], [0.2, 0.8]]))
    layer.bias.copy_(torch.tensor([0.1, -0.2]))
A1 = torch.relu(layer(torch.tensor([[1.0, 0.5]])))
print("PyTorch A1:", A1.tolist())`,
        frameworkComparisonNote: 'PyTorch batches along dimension 0 by convention: shape (Batch, Features), computing X @ W.T + b.',
        engineeringApplication: 'Inference engines (ONNX Runtime, TensorRT) fuse Z = W·A + b and f(Z) into single GPU kernels to minimize memory bandwidth.',
        commonMistakes: [
          'Forgetting to cache Z[l] during training forward passes (required later by backprop).',
          'Transposing W incorrectly when switching between column-vector math and row-batch code.',
        ],
        failureAnalysis: [
          {
            mode: 'NaN Activation Cascade',
            cause: 'Unscaled large weights cause exp(Z) overflow inside Sigmoid/Softmax.',
            symptom: 'Output turns into NaN starting at a single layer and corrupts all downstream layers.',
            remedy: 'Use log-sum-exp stabilization (subtract max logit before exp).',
          },
        ],
        practicalExercise: {
          id: 'ex-l5-fwd',
          title: 'Step Through Multi-Layer Forward Inference',
          instruction: 'Use the Step Forward button in the Forward Propagation Lab to advance through every layer and inspect the cached Z[l] and A[l] matrices.',
          targetDescription: 'Step through a complete multi-layer forward pass.',
          labId: 'forward-prop',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q5-1',
            prompt: 'If batch input X has shape (32, 16) and a dense layer has 16 inputs and 64 outputs, what is the shape of output A?',
            options: ['(16, 64)', '(32, 64)', '(64, 32)', '(32, 16)'],
            correctIndex: 1,
            explanation: 'Batch size (32) stays constant along dim 0; feature dimension transforms from 16 to 64.',
          },
        ],
        engineeringChallengeSummary: 'Implement a 3-layer batched forward pass in NumPy without loops over batch samples.',
        summaryPoints: [
          'Forward propagation alternates affine matrix transforms and nonlinear activations.',
          'Batch processing vectorizes inference across multiple samples simultaneously.',
        ],
      },
    ],
  },
  {
    levelNumber: 6,
    id: 'level-6',
    title: 'Level 6: Loss Functions & Learning Objectives',
    objective: 'Measure prediction error appropriately for regression, binary classification, multi-class logits, and distribution alignment.',
    prerequisites: [5],
    topics: [
      'MSE, MAE & Huber Loss for Regression',
      'Binary & Categorical Cross-Entropy',
      'KL Divergence & Maximum Likelihood',
      'Loss Surfaces & Saturation Effects',
    ],
    primaryLabId: 'loss-lab',
    lessons: [
      {
        id: 'l6-losses',
        levelNumber: 6,
        title: '6.1 Measuring Error & Choosing Loss Objectives',
        subtitle: 'Why pairing Sigmoid with MSE stalls learning while Cross-Entropy keeps gradients strong.',
        estimatedMinutes: 20,
        realWorldProblem: 'Suppose a binary classifier outputs ŷ = 0.01 when the true label is y = 1. Under MSE, the gradient shrinks toward zero even though the model is maximally wrong!',
        backgroundContext: 'A loss function translates engineering goals into a scalar landscape. Backpropagation starts at ∂L/∂ŷ—so the shape of the loss function dictates how aggressively errors are corrected.',
        fundamentalConcept: 'Regression tasks use MSE (quadratic penalty), MAE (outlier-robust L1), or Huber (hybrid). Classification tasks use Cross-Entropy, derived from Maximum Likelihood Estimation, whose derivative cancels sigmoid saturation.',
        whyItExists: 'Different tasks have different noise models and failure costs; using the wrong loss either explodes on outliers or stalls on confident errors.',
        internalMechanism: 'At prediction ŷ vs target y, the loss lab evaluates both scalar L(ŷ, y) and local derivative ∂L/∂ŷ.',
        equation: 'MSE = (ŷ - y)²   |   BCE = -[y ln(ŷ) + (1 - y) ln(1 - ŷ)]',
        symbols: [
          { symbol: 'ŷ', name: 'Predicted Value / Probability', meaning: 'Network output for the sample.', shapeOrUnit: 'ℝ or (0,1)' },
          { symbol: 'y', name: 'Ground Truth Label', meaning: 'Observed target value or class indicator.', shapeOrUnit: 'ℝ or {0,1}' },
          { symbol: 'δ', name: 'Huber Threshold', meaning: 'Cutoff switching Huber loss from quadratic to linear.', shapeOrUnit: 'ℝ>0' },
        ],
        workedExample: {
          title: 'Confident Wrong Prediction: y = 1, ŷ = 0.05',
          inputs: 'y = 1.0, ŷ = 0.05',
          steps: [
            'MSE = (0.05 - 1.0)² = 0.9025; gradient ∂MSE/∂ŷ = 2(0.05 - 1) = -1.90.',
            'When multiplied by sigmoid derivative σ\'(z) = 0.05×0.95 = 0.0475, dL/dz = -0.090 (tiny!).',
            'BCE = -ln(0.05) = 2.9957; combined BCE + Sigmoid gradient dL/dz = ŷ - y = -0.95 (10× stronger!).',
          ],
          output: 'BCE+Sigmoid dL/dz = -0.95 vs MSE+Sigmoid dL/dz = -0.09',
          interpretation: 'Cross-entropy cancels the σ(1-σ) saturation term, keeping learning rapid when the model is confidently wrong.',
        },
        labId: 'loss-lab',
        labPrompt: 'Slide prediction ŷ and target y in the Loss Laboratory to compare MSE, MAE, BCE, and Huber curves and their exact gradients.',
        pythonScratchCode: `import numpy as np

y_true, y_hat = 1.0, 0.05
mse = (y_hat - y_true) ** 2
bce = -(y_true * np.log(y_hat) + (1 - y_true) * np.log(1 - y_hat))
print(f"MSE={mse:.4f}, BCE={bce:.4f}")`,
        pythonFrameworkCode: `import torch
import torch.nn.functional as F

logits = torch.tensor([-2.9444], requires_grad=True)  # sigmoid ≈ 0.05
target = torch.tensor([1.0])
loss = F.binary_cross_entropy_with_logits(logits, target)
loss.backward()
print("BCEWithLogits loss:", round(loss.item(), 4), "grad:", round(logits.grad.item(), 4))`,
        frameworkComparisonNote: 'Always prefer BCEWithLogitsLoss over manual Sigmoid + BCELoss for numerical stability.',
        engineeringApplication: 'Huber loss stabilizes autonomous driving bounding-box regression and Deep Q-Networks; Cross-Entropy trains vision and language classifiers.',
        commonMistakes: [
          'Applying Cross-Entropy to raw unbounded logits without softmax/sigmoid.',
          'Using MSE when 5% of regression labels are extreme outliers, skewing the entire fit.',
        ],
        failureAnalysis: [
          {
            mode: 'Log(0) Gradient Explosion',
            cause: 'Predicted probability rounds to exact 0.0 or 1.0 inside manual log loss.',
            symptom: 'Loss returns Inf/NaN and weights corrupt in one step.',
            remedy: 'Use numerically stable WithLogits loss functions or clamp probabilities to [1e-7, 1-1e-7].',
          },
        ],
        practicalExercise: {
          id: 'ex-l6-loss',
          title: 'Compare Regression & Classification Losses',
          instruction: 'Compare MSE, BCE, and Huber in the Loss Laboratory across confident errors (ŷ=0.05, y=1) and extreme outliers (ŷ=2.5, y=0).',
          targetDescription: 'Inspect loss values and gradients across 3 loss functions.',
          labId: 'loss-lab',
          checkType: 'exploration-complete',
        },
        quiz: [
          {
            id: 'q6-1',
            prompt: 'Why is Huber loss often preferred over MSE in noisy regression?',
            options: [
              'It ignores small errors completely.',
              'Its linear tail prevents extreme outliers from producing huge squared gradients.',
              'It outputs probabilities between 0 and 1.',
              'It requires no target labels.',
            ],
            correctIndex: 1,
            explanation: 'For |ŷ - y| > δ, Huber grows linearly instead of quadratically, bounding outlier gradients to ±δ.',
          },
        ],
        engineeringChallengeSummary: 'Implement MSE, BCE, and Huber from scratch and verify gradients numerically.',
        summaryPoints: [
          'Loss functions define what error means and shape the backward gradient.',
          'Pair classification probabilities with Cross-Entropy; use Huber for outlier-prone regression.',
        ],
      },
    ],
  },
  {
    levelNumber: 7,
    id: 'level-7',
    title: 'Level 7: Backpropagation',
    objective: 'Trace the exact chain-rule backward pass, inspect every partial derivative, verify gradients numerically, and execute parameter updates.',
    prerequisites: [6],
    topics: [
      'Computational Graphs & Chain Rule',
      'Local vs Upstream Gradients',
      'Exact Weight & Bias Gradients',
      'Finite-Difference Numerical Gradient Checking',
    ],
    primaryLabId: 'backprop',
    lessons: [
      {
        id: 'l7-backprop',
        levelNumber: 7,
        title: '7.1 The Chain Rule & Visual Backpropagation',
        subtitle: 'Every weight gradient is the product of upstream error sensitivity, activation slope, and incoming input.',
        estimatedMinutes: 30,
        realWorldProblem: 'A network has millions of weights across dozens of layers. When the final output is wrong by 0.42, how do we know how much each individual weight inside Layer 1 contributed to that error?',
        backgroundContext: 'Backpropagation (Rumelhart, Hinton & Williams, 1986) applies reverse-mode automatic differentiation to compute every weight gradient in a single backward sweep—O(N) cost instead of O(N²) naive finite differences.',
        fundamentalConcept: 'Every node in a computational graph receives an upstream gradient ∂L/∂a from ahead, multiplies by its local derivative ∂a/∂z to get ∂L/∂z, and distributes gradient backward to its weights (∂L/∂w = ∂L/∂z · a_prev) and previous layer (∂L/∂a_prev = Wᵀ · ∂L/∂z).',
        whyItExists: 'Without reverse-mode differentiation, training modern networks with millions or billions of parameters would take centuries per step.',
        internalMechanism: 'Step 1: Forward pass caches every z and a. Step 2: Compute loss L. Step 3: Walk layers backward L → 1 computing dL/dz, dL/dW, dL/db. Step 4: Update w ← w - η · dL/dw.',
        equation: '∂L/∂w = (∂L/∂a)(∂a/∂z)(∂z/∂w)   |   w_new = w_old - η · (∂L/∂w)',
        symbols: [
          { symbol: '∂L/∂a', name: 'Upstream Activation Gradient', meaning: 'How much final loss changes per unit change in this neuron’s output.', shapeOrUnit: 'ℝ' },
          { symbol: '∂a/∂z', name: 'Local Activation Slope', meaning: 'Derivative f\'(z) evaluated at the cached forward pre-activation.', shapeOrUnit: 'ℝ' },
          { symbol: '∂L/∂w', name: 'Weight Gradient', meaning: 'Sensitivity of loss to this specific synaptic weight.', shapeOrUnit: 'ℝ' },
          { symbol: 'η', name: 'Learning Rate', meaning: 'Step-size multiplier governing how far parameters move opposite the gradient.', shapeOrUnit: 'ℝ>0' },
        ],
        workedExample: {
          title: 'Exact Single-Step Chain Rule Trace',
          inputs: 'Input x=1.0, Weight w=0.5, Bias b=0.0, Target y=1.0, Sigmoid + MSE, η=0.5',
          steps: [
            'Forward: z = 0.5(1.0) + 0 = 0.50 → a = σ(0.50) = 0.6225.',
            'Loss: L = (0.6225 - 1.0)² = 0.1425.',
            'Loss gradient: ∂L/∂a = 2(0.6225 - 1.0) = -0.7551.',
            'Activation slope: ∂a/∂z = 0.6225(1 - 0.6225) = 0.2350.',
            'Pre-activation grad: ∂L/∂z = -0.7551 × 0.2350 = -0.1774.',
            'Weight grad: ∂L/∂w = (-0.1774) × x(1.0) = -0.1774.',
            'Update: w_new = 0.50 - 0.5 × (-0.1774) = 0.5887 → new loss drops to 0.1277!',
          ],
          output: 'w: 0.5000 → 0.5887 | Loss: 0.1425 → 0.1277',
          interpretation: 'Because ∂L/∂w is negative, subtracting η·(∂L/∂w) increases w, raising prediction a closer to 1.0.',
        },
        labId: 'backprop',
        labPrompt: 'Execute Forward → Loss → Step-by-Step Backward → Parameter Update inside the Visual Backpropagation Engine. Click any weight or neuron to verify its exact chain-rule gradient against finite differences!',
        pythonScratchCode: `import numpy as np

def sigmoid(z): return 1.0 / (1.0 + np.exp(-z))

x, y, w, b, lr = 1.0, 1.0, 0.5, 0.0, 0.5
# Forward
z = w * x + b
a = sigmoid(z)
loss = (a - y) ** 2

# Backward (Chain rule)
dL_da = 2 * (a - y)
da_dz = a * (1 - a)
dL_dz = dL_da * da_dz
dL_dw = dL_dz * x

# Finite-difference check
eps = 1e-5
num_grad = ((sigmoid((w+eps)*x+b)-y)**2 - (sigmoid((w-eps)*x+b)-y)**2) / (2*eps)
print(f"Analytical={dL_dw:.6f}, Numerical={num_grad:.6f}")`,
        pythonFrameworkCode: `import torch

w = torch.tensor(0.5, requires_grad=True)
x, y = torch.tensor(1.0), torch.tensor(1.0)
a = torch.sigmoid(w * x)
loss = (a - y) ** 2
loss.backward()
print("PyTorch dL/dw:", round(w.grad.item(), 6))`,
        frameworkComparisonNote: 'PyTorch autograd builds this exact dynamic computational graph during forward execution and traverses it in reverse on .backward().',
        engineeringApplication: 'Reverse-mode AD is the core engine of PyTorch, JAX, and TensorFlow, enabling end-to-end training of multimodal foundation models.',
        commonMistakes: [
          'Forgetting to zero accumulated gradients (optimizer.zero_grad()) between training batches.',
          'Initializing all weights identically to 0.0, causing symmetric gradients where every hidden neuron learns the exact same thing.',
        ],
        failureAnalysis: [
          {
            mode: 'Symmetry Trap (Zero Initialization)',
            cause: 'All weights in a layer set to 0.0.',
            symptom: 'Every hidden neuron receives identical gradients and remains permanently redundant.',
            remedy: 'Break symmetry with randomized Xavier or He initialization.',
          },
        ],
        practicalExercise: {
          id: 'ex-l7-backprop',
          title: 'Execute & Verify a Backpropagation Update',
          instruction: 'In the Backpropagation Engine, run a Forward Pass, run Backward Pass, inspect a weight gradient, and execute a Parameter Update that strictly reduces loss.',
          targetDescription: 'Reduce loss after executing a chain-rule parameter update.',
          labId: 'backprop',
          checkType: 'backprop-step-reduce',
        },
        quiz: [
          {
            id: 'q7-1',
            prompt: 'In the chain rule ∂L/∂w = (∂L/∂z) · (∂z/∂w) for z = w·x + b, what does ∂z/∂w equal?',
            options: ['w', 'x', 'b', 'f\'(z)'],
            correctIndex: 1,
            explanation: 'Differentiating w·x + b with respect to w yields x. A weight with zero incoming activation (x = 0) receives zero gradient!',
          },
          {
            id: 'q7-2',
            prompt: 'Why do engineers run numerical gradient checking ((L(w+ε) - L(w-ε)) / 2ε) on custom layers?',
            options: [
              'To train models faster on GPUs',
              'To verify that analytical backpropagation formulas are bug-free',
              'To replace the learning rate',
              'To regularize overfitting',
            ],
            correctIndex: 1,
            explanation: 'Finite differences are slow for training but provide an independent ground-truth reference to catch analytical derivative bugs.',
          },
        ],
        engineeringChallengeSummary: 'Implement full 2-layer MLP backpropagation in NumPy and pass a finite-difference check with error < 1e-6.',
        summaryPoints: [
          'Backpropagation computes exact gradients in one reverse sweep via the chain rule.',
          'Each weight update moves opposite its gradient scaled by learning rate η.',
        ],
      },
    ],
  },
];

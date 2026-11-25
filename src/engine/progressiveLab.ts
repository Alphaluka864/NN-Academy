import { ACTIVATIONS } from './activations';
import { LOSSES } from './losses';
import { simulateOptimizerTrajectory } from './mathLab';
import { analyzeHardwareDeployment } from './advancedEngineering';
import { buildExplicitWeightsParams, executeForwardPass } from './simulation';
import { CURRICULUM_LEVELS } from '../data/curriculum';
import {
  AcademyProgressState,
  DifficultyLevelNumber,
  EquationSymbolSpec,
  ErrorCategory,
  LabAssistanceStats,
  LabDifficultyEvidence,
  LabExperimentRun,
  LabId,
  LabLearningMode,
  LabNotebookEntry,
  LabOrientationSpec,
  LabProgressionMap,
  PracticalChallengeSpec,
  ProgressiveHintsSpec,
  GuidedExperimentSpec,
  SimulationSnapshot,
} from '../types/academy';

export interface LearningModeMeta {
  id: LabLearningMode;
  stepNumber: number;
  label: string;
  audience: string;
  summary: string;
  defaultPanels: {
    learning: boolean;
    experiment: boolean;
    execution: boolean;
    inspection: boolean;
    notebook: boolean;
  };
}

export const LEARNING_MODES: LearningModeMeta[] = [
  {
    id: 'learn',
    stepNumber: 1,
    label: 'Mode 1 · Learn',
    audience: 'Beginner',
    summary: 'Understand the real problem, mechanism, contextual terminology, and symbol breakdowns.',
    defaultPanels: { learning: true, experiment: true, execution: false, inspection: false, notebook: false },
  },
  {
    id: 'guided',
    stepNumber: 2,
    label: 'Mode 2 · Guided Experiment',
    audience: 'Beginner → Intermediate',
    summary: 'Predict outcomes before executing, vary one parameter at a time, observe actual deltas, and use 5-level hints.',
    defaultPanels: { learning: true, experiment: true, execution: false, inspection: true, notebook: true },
  },
  {
    id: 'engineering',
    stepNumber: 3,
    label: 'Mode 3 · Engineering',
    audience: 'Intermediate → Advanced',
    summary: 'Inspect tensor/FLOP telemetry, write & debug real Python/PyTorch code, and pass automated assertions.',
    defaultPanels: { learning: false, experiment: true, execution: true, inspection: true, notebook: false },
  },
  {
    id: 'research',
    stepNumber: 4,
    label: 'Mode 4 · Research',
    audience: 'Advanced',
    summary: 'Form hypotheses, log immutable experiment runs, compare baselines vs variants side-by-side, and report limitations.',
    defaultPanels: { learning: false, experiment: true, execution: true, inspection: true, notebook: true },
  },
];

export interface DifficultyLevelMeta {
  level: DifficultyLevelNumber;
  key: keyof LabDifficultyEvidence;
  name: string;
  activity: string;
  expectedAbility: string;
  unlockRequirement: string;
}

export const DIFFICULTY_LEVELS: DifficultyLevelMeta[] = [
  {
    level: 1,
    key: 'foundation',
    name: 'Foundation',
    activity: 'Understand concepts',
    expectedAbility: 'Explain',
    unlockRequirement: 'Complete lab orientation & foundation concept check',
  },
  {
    level: 2,
    key: 'exploration',
    name: 'Exploration',
    activity: 'Change parameters',
    expectedAbility: 'Observe',
    unlockRequirement: 'Modify live simulation parameters & inspect computed output',
  },
  {
    level: 3,
    key: 'application',
    name: 'Application',
    activity: 'Solve guided tasks',
    expectedAbility: 'Apply',
    unlockRequirement: 'Pass the lab guided experiment reasoning check',
  },
  {
    level: 4,
    key: 'implementation',
    name: 'Implementation',
    activity: 'Write code',
    expectedAbility: 'Build',
    unlockRequirement: 'Execute & pass practical engineering code assertions',
  },
  {
    level: 5,
    key: 'debugging',
    keyName: 'debugging',
    name: 'Debugging',
    activity: 'Investigate failures',
    expectedAbility: 'Diagnose',
    unlockRequirement: 'Diagnose & repair the deliberate failure or buggy snippet',
  } as DifficultyLevelMeta & { keyName?: string },
  {
    level: 6,
    key: 'optimization',
    name: 'Optimization',
    activity: 'Improve performance',
    expectedAbility: 'Optimize',
    unlockRequirement: 'Satisfy parameter, gradient, or latency optimization target',
  },
  {
    level: 7,
    key: 'research',
    name: 'Research',
    activity: 'Investigate unknowns',
    expectedAbility: 'Discover',
    unlockRequirement: 'Record hypothesis, measured evidence & conclusion in Lab Notebook',
  },
];

export const DEFAULT_ASSISTANCE_STATS: LabAssistanceStats = {
  hintsUsed: 0,
  maxHintLevel: 0,
  attempts: 0,
  independentSuccesses: 0,
  assistedSuccesses: 0,
};

export const DEFAULT_EVIDENCE: LabDifficultyEvidence = {
  foundation: false,
  exploration: false,
  application: false,
  implementation: false,
  debugging: false,
  optimization: false,
  research: false,
  assistance: DEFAULT_ASSISTANCE_STATS,
};

export function getAssistanceStats(ev?: LabDifficultyEvidence): LabAssistanceStats {
  return ev?.assistance ?? DEFAULT_ASSISTANCE_STATS;
}

export function countVerifiedLevels(ev?: LabDifficultyEvidence): number {
  if (!ev) return 0;
  return DIFFICULTY_LEVELS.reduce((acc, d) => acc + (ev[d.key] ? 1 : 0), 0);
}

export function getHighestUnlockedDifficulty(ev?: LabDifficultyEvidence): DifficultyLevelMeta {
  if (!ev) return DIFFICULTY_LEVELS[0];
  let unlocked = DIFFICULTY_LEVELS[0];
  for (const lvl of DIFFICULTY_LEVELS) {
    if (ev[lvl.key]) {
      unlocked = lvl;
    }
  }
  return unlocked;
}

export interface ProgressiveLabProfile {
  labId: LabId;
  labName: string;
  coreGoal: string;
  whyItMatters: string;
  prerequisiteLessonIds: string[];
  orientation: LabOrientationSpec;
  guidedExperiment: GuidedExperimentSpec;
  practicalChallenge: PracticalChallengeSpec;
}

const LAB_PROFILES: Partial<Record<LabId, ProgressiveLabProfile>> = {
  neuron: {
    labId: 'neuron',
    labName: 'Artificial Neuron Laboratory',
    coreGoal: 'Understand how weighted inputs, bias, and an activation function combine to form a linear decision boundary.',
    whyItMatters: 'Every deep neural network layer is a parallel collection of artificial neurons transforming vector spaces.',
    prerequisiteLessonIds: ['l0-foundations', 'l1-linalg-calc'],
    orientation: {
      problemInvestigated: 'How a single computational unit converts numerical inputs into a classification confidence score and linear decision boundary.',
      whatYouBuild: 'A calibrated 2-input artificial neuron capable of separating logical AND inputs using weights w₁, w₂ and bias b.',
      visibleComponents: [
        'Input nodes x₁, x₂ and adjustable synaptic weights w₁, w₂',
        'Pre-activation summation node z = w₁x₁ + w₂x₂ + b',
        'Activation gate f(z) and live 2D hyperplane plot (w₁x₁ + w₂x₂ + b = 0)',
      ],
      whatCanBeChanged: ['Input values x₁, x₂', 'Weights w₁, w₂', 'Bias b', 'Activation function (Sigmoid, Tanh, ReLU, Step)'],
      whatHappensOnChange: 'Changing w₁ or w₂ tilts the boundary line and changes sensitivity to that feature; changing bias b shifts the boundary without rotating it.',
      howToReset: 'Click the Reset button inside the neuron control panel or reload the default Guided Experiment parameters.',
      whatToDiscover: 'Increasing weight w by +1 shifts the linear sum z by exactly the input value x, and a single linear hyperplane cannot solve XOR.',
    },
    guidedExperiment: {
      id: 'ge-neuron-weights',
      title: 'How do weights affect a neuron’s output?',
      objective: 'Understand how changing a weight influences the weighted sum z = xw + b before nonlinear activation.',
      taskInstruction: 'Adjust weight w while keeping input x = 2 and bias b = 1 constant. Observe how much the linear sum z changes each time w increases by 1.',
      formulaLatex: 'z = x · w + b',
      targetDescription: 'Predict exact linear sensitivity ∂z/∂w = x',
      params: [
        { key: 'x', label: 'Input x', min: -4, max: 4, step: 0.5, defaultValue: 2 },
        { key: 'w', label: 'Weight w', min: -4, max: 5, step: 0.5, defaultValue: 3 },
        { key: 'b', label: 'Bias b', min: -4, max: 4, step: 0.5, defaultValue: 1 },
      ],
      question: {
        prompt: 'What happens to the linear weighted sum z = xw + b when the weight w increases by +1 (keeping x and b constant)?',
        options: [
          'It increases by the input value x.',
          'It decreases by the input value x.',
          'It remains unchanged.',
        ],
        correctIndex: 0,
        optionFeedback: [
          'Correct! Since z(w + 1) = x(w + 1) + b = (xw + b) + x, increasing w by 1 shifts z by exactly +x (= ∂z/∂w · 1).',
          'Check the sign in z = xw + b: when w increases by +1, we add +x (so it only decreases if x itself is negative).',
          'Weight w multiplies input x directly, so changing w changes z unless x = 0.',
        ],
        scientificNote: 'This experiment isolates the linear pre-activation z = xw + b; full neurons subsequently pass z through a nonlinear activation σ(z).',
      },
      hints: {
        hint1Concept: 'Examine how multiplication links weight w and input x inside z = x · w + b.',
        hint2ReasoningStep: 'Compute z at w = 3 (2×3 + 1 = 7) and compare with z at w = 4 (2×4 + 1 = 9). What is 9 − 7?',
        hint3WorkedExample: 'Example: If x = 5, w = 2, b = −1, then z = 10 − 1 = 9. Raising w to 3 gives z = 15 − 1 = 14 (+5 = +x).',
        solutionExplanation: 'By algebra, Δz = x(w + 1) + b − (xw + b) = x. Therefore the rate of change ∂z/∂w is always the input x.',
      },
    },
    practicalChallenge: {
      id: 'pc-neuron-and',
      title: 'Implement & Verify a Single Neuron AND Gate in Python',
      objective: 'Write a clean single-neuron forward pass (weighted sum + sigmoid) that classifies all 4 AND-gate truth-table corners accurately.',
      requirements: [
        'Compute z = x1*w1 + x2*w2 + b and sigmoid(z) = 1 / (1 + exp(-z)).',
        'Choose weights and bias so (1,1) > 0.85 while (0,0), (0,1), (1,0) < 0.15.',
        'Return numerical accuracy = 1.00 across all 4 corners.',
      ],
      starterNumpyCode: `import math

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))

def neuron_forward(x1, x2, w1, w2, b):
    z = x1 * w1 + x2 * w2 + b
    return sigmoid(z)

# Tune w1, w2, b so AND gate achieves 100% accuracy
w1, w2, b = 5.0, 5.0, -7.5
and_cases = [(0, 0, 0), (0, 1, 0), (1, 0, 0), (1, 1, 1)]

correct = 0
for x1, x2, y in and_cases:
    prob = neuron_forward(x1, x2, w1, w2, b)
    pred = 1 if prob >= 0.5 else 0
    correct += int(pred == y)
    print(f"x=({x1},{x2}) -> prob={prob:.4f}, pred={pred}, target={y}")

acc = correct / len(and_cases)
print(f"AND_ACCURACY={acc:.2f}")
`,
      starterPytorchCode: `# Production PyTorch Reference (Exportable .py Template)
import torch
import torch.nn as nn

layer = nn.Linear(2, 1)
with torch.no_grad():
    layer.weight.copy_(torch.tensor([[5.0, 5.0]]))
    layer.bias.copy_(torch.tensor([-7.5]))

X = torch.tensor([[0.,0.], [0.,1.], [1.,0.], [1.,1.]])
probs = torch.sigmoid(layer(X))
print("Probabilities:", probs.squeeze().tolist())
`,
      buggyDebugCode: `import math

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))

# BUG: Missing bias shift & inverted sign on w2!
def neuron_forward(x1, x2, w1, w2, b):
    z = x1 * w1 - x2 * w2
    return sigmoid(z)

w1, w2, b = 5.0, 5.0, -7.5
and_cases = [(0, 0, 0), (0, 1, 0), (1, 0, 0), (1, 1, 1)]
correct = sum(int((neuron_forward(x1, x2, w1, w2, b) >= 0.5) == y) for x1, x2, y in and_cases)
print(f"AND_ACCURACY={correct/4:.2f}")
`,
      bugDescription: 'The buggy implementation subtracts x2*w2 instead of adding it and omits the bias term + b.',
      hints: {
        hint1Concept: 'An AND gate outputs 1 only when BOTH x₁ = 1 and x₂ = 1.',
        hint2ReasoningStep: 'We need w₁ + w₂ + b > 0 (for (1,1)), while w₁ + b < 0 and w₂ + b < 0 (for (1,0) and (0,1)).',
        hint3WorkedExample: 'With w₁ = 5, w₂ = 5, b = −7.5: z(1,1) = +2.5 (σ ≈ 0.924); z(1,0) = −2.5 (σ ≈ 0.076).',
        solutionExplanation: 'Restore `z = x1 * w1 + x2 * w2 + b` with positive weights (e.g. 5.0, 5.0) and negative threshold bias (e.g. -7.5).',
      },
      estimatedRuntimeMs: 45,
    },
  },
  backprop: {
    labId: 'backprop',
    labName: 'Backpropagation Engine Laboratory',
    coreGoal: 'Trace how loss sensitivity δ = (∂L/∂a)·f\'(z) flows backward through computational graphs and verify exact gradients.',
    whyItMatters: 'Backpropagation computes gradients for millions of weights in a single reverse pass; bugs in gradient formulas silently break training.',
    prerequisiteLessonIds: ['l6-losses', 'l7-backprop'],
    orientation: {
      problemInvestigated: 'How a scalar loss error at the output assigns exact mathematical blame ∂L/∂wᵢ to every upstream parameter.',
      whatYouBuild: 'A verified chain-rule computational graph comparing analytical backprop gradients against numerical finite differences.',
      visibleComponents: [
        'Directed computational graph nodes (x₁, w₁, p₁, z, a, Loss)',
        'Local derivatives ∂a/∂z and downstream error signal δ = ∂L/∂z',
        'Finite-difference gradient check error indicator |∇_analytical − ∇_numerical|',
      ],
      whatCanBeChanged: ['Weights w₁, w₂ and bias b', 'Input values x₁, x₂', 'Activation & loss function', 'Learning rate η'],
      whatHappensOnChange: 'Clicking a node reveals its chain-rule formula; dragging w₁ updates z, a, loss, and analytical gradient in sync.',
      howToReset: 'Click Reset Weights to restore w₁ = 0.5, w₂ = 1.2, b = −0.4.',
      whatToDiscover: 'If activation derivative f\'(z) approaches zero (saturation), ∂L/∂w₁ collapses regardless of how large the output error is.',
    },
    guidedExperiment: {
      id: 'ge-backprop-chain',
      title: 'How does activation slope govern gradient magnitude?',
      objective: 'Observe how ∂L/∂w₁ = (∂L/∂a)·σ\'(z)·x₁ depends on both the local derivative σ\'(z) and input x₁.',
      taskInstruction: 'Push z to extreme positive or negative values by increasing w₁ or b, then compare the sigmoid slope σ\'(z) and weight gradient ∂L/∂w₁.',
      formulaLatex: '∂L/∂w₁ = (∂L/∂a) · σ\'(z) · x₁',
      targetDescription: 'Verify chain-rule gradient against finite differences (< 1e-4)',
      params: [
        { key: 'x1', label: 'Input x₁', min: -2, max: 2, step: 0.2, defaultValue: 0.8 },
        { key: 'w1', label: 'Weight w₁', min: -4, max: 6, step: 0.5, defaultValue: 0.5 },
        { key: 'b', label: 'Bias b', min: -6, max: 6, step: 0.5, defaultValue: -0.4 },
      ],
      question: {
        prompt: 'When sigmoid pre-activation z grows very large (e.g. z = +6.0) while target y = 0, what happens to ∂L/∂w₁ under MSE loss?',
        options: [
          'The local derivative σ\'(z) ≈ 0.0025 shrinks the gradient toward zero (saturation).',
          'The gradient explodes toward infinity.',
          'The gradient stays equal to x₁ regardless of z.',
        ],
        correctIndex: 0,
        optionFeedback: [
          'Correct! Sigmoid flattens at both tails so σ\'(z) = σ(z)(1−σ(z)) → 0, choking off gradient flow through the chain rule.',
          'Sigmoid outputs are bounded in (0, 1) and its maximum slope is 0.25 at z = 0—it causes vanishing, not exploding gradients.',
          'Only linear activation has f\'(z) = 1 everywhere; sigmoid scales gradients by σ\'(z).',
        ],
        scientificNote: 'This explains why BCE loss (whose dL/da = (a−y)/(a(1−a)) cancels sigmoid\'s denominator) pairs much more cleanly with sigmoid outputs than MSE.',
      },
      hints: {
        hint1Concept: 'Look at the middle factor in the chain rule: ∂a/∂z = σ(z)(1 − σ(z)).',
        hint2ReasoningStep: 'Evaluate σ(6) ≈ 0.9975. Compute 0.9975 × (1 − 0.9975).',
        hint3WorkedExample: 'At z = 0, σ\'(0) = 0.25. At z = 6, σ\'(6) ≈ 0.00246 (100× smaller gradient!).',
        solutionExplanation: 'Because ∂L/∂w₁ multiplies by σ\'(z), saturating a sigmoid neuron makes σ\'(z) → 0 and stalls learning.',
      },
    },
    practicalChallenge: {
      id: 'pc-backprop-gradcheck',
      title: 'Manual Backpropagation + Numerical Gradient Verification',
      objective: 'Implement analytical backprop for a sigmoid neuron with BCE loss and verify against centered finite differences within 1e-5.',
      requirements: [
        'Compute analytical dL/dw1 = (dL/da) * (da/dz) * x1.',
        'Compute numerical (L(w1+eps) - L(w1-eps)) / (2*eps) with eps=1e-5.',
        'Fix any gradient bug so MAX_GRAD_ERROR < 1e-5.',
      ],
      starterNumpyCode: `import math

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))

def bce_loss(a, y):
    eps = 1e-12
    a = min(1.0 - eps, max(eps, a))
    return -(y * math.log(a) + (1.0 - y) * math.log(1.0 - a))

x1, x2, w1, w2, b, y = 0.8, -0.6, 0.5, 1.2, -0.4, 1.0

# Analytical Forward + Backward
z = w1 * x1 + w2 * x2 + b
a = sigmoid(z)
loss = bce_loss(a, y)

dL_da = (a - y) / (a * (1.0 - a))
da_dz = a * (1.0 - a)
dL_dw1 = dL_da * da_dz * x1

# Centered finite difference check
eps = 1e-5
L_plus = bce_loss(sigmoid((w1 + eps) * x1 + w2 * x2 + b), y)
L_minus = bce_loss(sigmoid((w1 - eps) * x1 + w2 * x2 + b), y)
num_dw1 = (L_plus - L_minus) / (2.0 * eps)

err = abs(dL_dw1 - num_dw1)
print(f"analytical={dL_dw1:.8f}, numerical={num_dw1:.8f}")
print(f"MAX_GRAD_ERROR={err:.2e}")
`,
      starterPytorchCode: `import torch

x = torch.tensor([0.8, -0.6])
w = torch.tensor([0.5, 1.2], requires_grad=True)
b = torch.tensor(-0.4, requires_grad=True)
y = torch.tensor(1.0)

a = torch.sigmoid(torch.dot(w, x) + b)
loss = torch.nn.functional.binary_cross_entropy(a, y)
loss.backward()
print("PyTorch autograd dL/dw:", w.grad.tolist())
`,
      buggyDebugCode: `import math

def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))

def bce_loss(a, y):
    return -(y * math.log(a) + (1.0 - y) * math.log(1.0 - a))

x1, x2, w1, w2, b, y = 0.8, -0.6, 0.5, 1.2, -0.4, 1.0
z = w1 * x1 + w2 * x2 + b
a = sigmoid(z)

# DELIBERATE BUG: Missing activation derivative da_dz!
dL_da = (a - y) / (a * (1.0 - a))
dL_dw1 = dL_da * x1

eps = 1e-5
num_dw1 = (bce_loss(sigmoid((w1+eps)*x1+w2*x2+b), y) - bce_loss(sigmoid((w1-eps)*x1+w2*x2+b), y)) / (2*eps)
print(f"analytical={dL_dw1:.8f}, numerical={num_dw1:.8f}")
print(f"MAX_GRAD_ERROR={abs(dL_dw1 - num_dw1):.2e}")
`,
      bugDescription: 'The buggy backward pass omits da/dz = a*(1-a), violating the chain rule ∂L/∂w₁ = (∂L/∂a)·(∂a/∂z)·x₁.',
      hints: {
        hint1Concept: 'Trace every node from loss L back to w₁: L → a → z → w₁.',
        hint2ReasoningStep: 'Between a and z sits σ(z). Multiply dL/da by σ\'(z) = a * (1 - a) before multiplying by x₁.',
        hint3WorkedExample: 'Notice (a − y)/(a(1 − a)) × a(1 − a) simplifies cleanly to (a − y), so dL/dw₁ = (a − y) · x₁.',
        solutionExplanation: 'Insert `da_dz = a * (1.0 - a)` and compute `dL_dw1 = dL_da * da_dz * x1`. The finite-difference error drops below 1e-10.',
      },
      estimatedRuntimeMs: 55,
    },
  },
  'network-builder': {
    labId: 'network-builder',
    labName: 'MLP Architecture Builder Laboratory',
    coreGoal: 'Construct multi-layer perceptrons capable of carving nonlinear decision boundaries like XOR and Spiral.',
    whyItMatters: 'Single linear neurons fail on non-separable patterns; hidden layers compose hyperplanes into curved representations.',
    prerequisiteLessonIds: ['l2-neuron', 'l3-architecture'],
    orientation: {
      problemInvestigated: 'Why stacking hidden layers with nonlinear activations enables solving non-linearly separable tasks like XOR.',
      whatYouBuild: 'A compact multi-layer network (e.g. [2, 4, 1]) trained live on XOR or Spiral datasets under a parameter budget.',
      visibleComponents: [
        'Interactive network topology canvas (click any neuron to inspect/edit weights)',
        'Live 2D decision-boundary heatmap overlaid on dataset samples',
        'Performance Metrics strip showing exact Params, FLOPs per pass, and Activation Memory',
      ],
      whatCanBeChanged: ['Add/remove hidden layers and neurons', 'Hidden activation (Tanh, ReLU, Sigmoid)', 'Dataset (XOR, Circle, Moons, Spiral)', 'Individual weights & biases'],
      whatHappensOnChange: 'Adding neurons increases capacity and FLOPs/parameter count; training warps the 2D decision field around class boundaries.',
      howToReset: 'Click Reset Network to reinitialize Xavier weights from seed 42.',
      whatToDiscover: 'A minimal [2, 4, 1] network (17 parameters) solves XOR cleanly when nonlinear hidden activations are present.',
    },
    guidedExperiment: {
      id: 'ge-mlp-capacity',
      title: 'How does hidden width affect parameter count & capacity?',
      objective: 'Calculate exact parameter growth (W + b) when scaling hidden layer width H in a [2, H, 1] network.',
      taskInstruction: 'Adjust hidden width H and input dimension D to inspect how total parameters (D×H + H + H×1 + 1) scale.',
      formulaLatex: 'Params([D, H, 1]) = (D·H + H) + (H·1 + 1)',
      targetDescription: 'Achieve XOR solution within ≤ 25 parameters',
      params: [
        { key: 'D', label: 'Input dim D', min: 2, max: 16, step: 1, defaultValue: 2 },
        { key: 'H', label: 'Hidden width H', min: 1, max: 16, step: 1, defaultValue: 4 },
        { key: 'L', label: 'Extra hidden layers', min: 0, max: 3, step: 1, defaultValue: 0 },
      ],
      question: {
        prompt: 'In a [2, 4, 1] MLP, how many total learnable parameters (weights + biases) exist?',
        options: ['17 parameters', '12 parameters', '8 parameters'],
        correctIndex: 0,
        optionFeedback: [
          'Correct! Layer 1 has (2×4 weights + 4 biases = 12) and Layer 2 has (4×1 weights + 1 bias = 5), totaling 17 parameters.',
          '12 is only Layer 1 (2×4 + 4); do not forget the output layer weights and bias.',
          '8 counts only Layer 1 weights (2×4), omitting biases and Layer 2.',
        ],
        scientificNote: 'Counting exact matrix dimensions (out × in + out) prevents surprise memory explosions when scaling architectures.',
      },
      hints: {
        hint1Concept: 'Each dense layer from in_features to out_features needs (in × out) weights plus (out) biases.',
        hint2ReasoningStep: 'Compute Layer 1: (2×4 + 4) and Layer 2: (4×1 + 1), then add them together.',
        hint3WorkedExample: 'For [2, 3, 1]: Layer 1 = 2×3 + 3 = 9; Layer 2 = 3×1 + 1 = 4; Total = 13.',
        solutionExplanation: 'Total = (2×4 + 4) + (4×1 + 1) = 12 + 5 = 17 parameters.',
      },
    },
    practicalChallenge: {
      id: 'pc-mlp-xor',
      title: 'Minimal Parameter XOR Solver (≤ 25 Params)',
      objective: 'Train a compact 2-layer tanh MLP in Python to solve XOR with >= 95% accuracy using <= 25 total parameters.',
      requirements: [
        'Keep hidden width H <= 5 so total params <= 25.',
        'Use nonlinear activation (tanh) on the hidden layer.',
        'Achieve XOR_ACC >= 1.00 and PARAM_COUNT <= 25.',
      ],
      starterNumpyCode: `import math, random
random.seed(42)

# Minimal [2, 4, 1] MLP (17 parameters)
X = [(0.0,0.0), (0.0,1.0), (1.0,0.0), (1.0,1.0)]
Y = [0.0, 1.0, 1.0, 0.0]

H = 4
W1 = [[random.uniform(-1, 1) for _ in range(2)] for _ in range(H)]
b1 = [0.0] * H
W2 = [random.uniform(-1, 1) for _ in range(H)]
b2 = 0.0
lr = 0.25

def sig(z): return 1.0 / (1.0 + math.exp(-max(-20, min(20, z))))

for epoch in range(600):
    for (x0, x1), y in zip(X, Y):
        h = [math.tanh(W1[i][0]*x0 + W1[i][1]*x1 + b1[i]) for i in range(H)]
        y_hat = sig(sum(W2[i]*h[i] for i in range(H)) + b2)
        dz2 = y_hat - y
        for i in range(H):
            dz1 = dz2 * W2[i] * (1.0 - h[i]**2)
            W2[i] -= lr * dz2 * h[i]
            W1[i][0] -= lr * dz1 * x0
            W1[i][1] -= lr * dz1 * x1
            b1[i] -= lr * dz1
        b2 -= lr * dz2

params = 2*H + H + H + 1
correct = sum(int((sig(sum(W2[i]*math.tanh(W1[i][0]*x0+W1[i][1]*x1+b1[i]) for i in range(H))+b2) >= 0.5) == int(y)) for (x0,x1),y in zip(X,Y))
print(f"PARAM_COUNT={params}")
print(f"XOR_ACC={correct/4:.2f}")
`,
      starterPytorchCode: `import torch, torch.nn as nn

model = nn.Sequential(nn.Linear(2, 4), nn.Tanh(), nn.Linear(4, 1), nn.Sigmoid())
print("Params:", sum(p.numel() for p in model.parameters()))
`,
      buggyDebugCode: `import math, random
random.seed(42)

X = [(0.0,0.0), (0.0,1.0), (1.0,0.0), (1.0,1.0)]
Y = [0.0, 1.0, 1.0, 0.0]
H = 4
W1 = [[random.uniform(-1, 1) for _ in range(2)] for _ in range(H)]
b1 = [0.0] * H
W2 = [random.uniform(-1, 1) for _ in range(H)]
b2 = 0.0
lr = 0.25

# DELIBERATE BUG: Linear hidden activation (no tanh) collapses XOR to a single line!
for epoch in range(600):
    for (x0, x1), y in zip(X, Y):
        h = [W1[i][0]*x0 + W1[i][1]*x1 + b1[i] for i in range(H)]
        y_hat = 1.0 / (1.0 + math.exp(-(sum(W2[i]*h[i] for i in range(H)) + b2)))
        dz2 = y_hat - y
        for i in range(H):
            dz1 = dz2 * W2[i]
            W2[i] -= lr * dz2 * h[i]
            W1[i][0] -= lr * dz1 * x0
            W1[i][1] -= lr * dz1 * x1
            b1[i] -= lr * dz1
        b2 -= lr * dz2

correct = sum(int(((1.0/(1.0+math.exp(-(sum(W2[i]*(W1[i][0]*x0+W1[i][1]*x1+b1[i]) for i in range(H))+b2))))>=0.5)==int(y)) for (x0,x1),y in zip(X,Y))
print(f"PARAM_COUNT={2*H+H+H+1}")
print(f"XOR_ACC={correct/4:.2f}")
`,
      bugDescription: 'Removing hidden nonlinearity (using identity instead of tanh) collapses stacked linear layers into a single linear boundary incapable of solving XOR.',
      hints: {
        hint1Concept: 'Linear layers stacked without an activation function reduce to a single matrix multiplication.',
        hint2ReasoningStep: 'Wrap the hidden pre-activation in `math.tanh(...)` and multiply `dz1` by `(1.0 - h[i]**2)`.',
        hint3WorkedExample: 'For tanh(z), local derivative is 1 − tanh²(z) = 1 − h².',
        solutionExplanation: 'Restore `math.tanh(...)` on `h` (both in training and evaluation) and include `(1.0 - h[i]**2)` in `dz1`.',
      },
      estimatedRuntimeMs: 85,
    },
  },
};

function buildGenericLabProfile(labId: LabId): ProgressiveLabProfile {
  const metaMap: Record<LabId, { name: string; goal: string; why: string; lessonIds: string[]; formula: string; topic: string }> = {
    ecosystem: {
      name: 'AI Ecosystem & Paradigm Fit Lab',
      goal: 'Determine when rule-based systems, classical ML, or deep neural networks are justified.',
      why: 'Choosing a neural network when a 5-line rule or linear model works wastes compute, data, and explainability.',
      lessonIds: ['l0-foundations'],
      formula: 'FitScore = f(DataScale, Modality, LatencyBudget, Interpretability)',
      topic: 'AI paradigm selection',
    },
    'math-lab': {
      name: 'Mathematical Foundations Playground',
      goal: 'Explore dot products, 2×2 matrix transforms, finite-difference derivatives, and KL divergence.',
      why: 'Every neural layer is linear algebra followed by calculus and information theory.',
      lessonIds: ['l1-linalg-calc'],
      formula: 'a · b = ||a|| ||b|| cos(θ) = a₁b₁ + a₂b₂',
      topic: 'Linear algebra & calculus',
    },
    neuron: {
      name: 'Artificial Neuron Laboratory',
      goal: 'Understand weighted sums, biases, and hyperplanes.',
      why: 'Foundational building block of neural layers.',
      lessonIds: ['l2-neuron'],
      formula: 'z = xw + b',
      topic: 'Artificial neuron',
    },
    'network-builder': {
      name: 'MLP Architecture Builder Laboratory',
      goal: 'Build multi-layer perceptrons.',
      why: 'Non-linear boundaries require hidden layers.',
      lessonIds: ['l3-architecture'],
      formula: 'h = σ(Wx + b)',
      topic: 'MLP architecture',
    },
    activations: {
      name: 'Activation Functions & Gradient Survival Lab',
      goal: 'Compare saturation and gradient survival across depth for Sigmoid, Tanh, ReLU, and GELU.',
      why: 'Choosing saturating activations without normalization kills early-layer gradients.',
      lessonIds: ['l4-activations'],
      formula: 'Survival(D) = |f\'(z)|^D',
      topic: 'Activation derivatives',
    },
    'forward-prop': {
      name: 'Forward Propagation Stepper Lab',
      goal: 'Trace matrix multiplications Z[l] = W[l]A[l-1] + b[l] and tensor shapes layer by layer.',
      why: 'Shape mismatches and NaN activations always originate during forward tensor transformations.',
      lessonIds: ['l5-forward-prop'],
      formula: 'A^{[l]} = f(W^{[l]} A^{[l-1]} + b^{[l]})',
      topic: 'Forward pass tensor shapes',
    },
    'loss-lab': {
      name: 'Loss Functions & Penalty Dynamics Lab',
      goal: 'Inspect how MSE, MAE, BCE, and Huber penalize confident wrong predictions.',
      why: 'The loss derivative ∂L/∂ŷ sets the initial force driving every gradient update.',
      lessonIds: ['l6-losses'],
      formula: 'BCE(ŷ, y) = −[y·ln(ŷ) + (1−y)·ln(1−ŷ)]',
      topic: 'Loss gradients',
    },
    backprop: {
      name: 'Backpropagation Engine Lab',
      goal: 'Inspect chain-rule backward pass.',
      why: 'Exact gradient propagation.',
      lessonIds: ['l7-backprop'],
      formula: '∂L/∂w = (∂L/∂a)(∂a/∂z)(∂z/∂w)',
      topic: 'Backpropagation',
    },
    optimizers: {
      name: '2D Optimizer Trajectory Playground',
      goal: 'Compare SGD, Momentum, RMSProp, Adam, and AdamW across anisotropic ravine landscapes.',
      why: 'Adaptive moment estimation navigates steep-narrow curvature where vanilla SGD oscillates.',
      lessonIds: ['l8-optimizers'],
      formula: 'θ_{t+1} = θ_t − η · m̂_t / (√v̂_t + ε)',
      topic: 'Optimization dynamics',
    },
    'training-failure': {
      name: 'Forensic Failure Investigation Lab',
      goal: 'Diagnose 12 reproducible training failures from raw loss curves, layer gradients, and data audits.',
      why: 'Engineers diagnose divergence, saturation, overfitting, and leakage from telemetry before touching hyperparameters.',
      lessonIds: ['l9-training', 'l10-generalization'],
      formula: 'GenGap = L_val − L_train; GradRatio = ||∇W₁|| / ||∇W_out||',
      topic: 'Failure forensics',
    },
    'debugger-arch-lab': {
      name: 'Execution Inspector, Debugger & Architecture Editor',
      goal: 'Step through individual ops, catch NaN/vanishing breakpoints, and validate custom residual shapes.',
      why: 'Tensor-level breakpoints catch numerical instability before wasting GPU hours.',
      lessonIds: ['l7-backprop', 'l12-engineering'],
      formula: 'GradError = |∇_analytical − ∇_finite_diff| < 1e-4',
      topic: 'Execution debugging',
    },
    'simulation-engine': {
      name: 'Neural Network Simulation Engine (Modular Workbench)',
      goal: 'Run deterministic step-by-step forward/backward propagation, gradient verification, optimizer updates, snapshot reproduction, and browser-vs-Python verification.',
      why: 'Understanding every tensor shape, activation derivative, Jacobian term, and parameter delta turns neural networks from black boxes into inspectable engineering systems.',
      lessonIds: ['l5-forward-prop', 'l6-losses', 'l7-backprop', 'l8-optimizers'],
      formula: 'A^{[l]} = f(W^{[l]} A^{[l-1]} + b^{[l]})',
      topic: 'End-to-end simulation engine',
    },
    'cnn-lab': {
      name: 'CNN 2D Convolution & Receptive Field Lab',
      goal: 'Compute sliding spatial dot products, output shapes, and receptive fields.',
      why: 'Weight-sharing kernels preserve spatial structure with orders-of-magnitude fewer parameters than dense layers.',
      lessonIds: ['l11-cnn'],
      formula: 'O = ⌊(H + 2P − K) / S⌋ + 1',
      topic: '2D convolution',
    },
    'rnn-lab': {
      name: 'RNN & BPTT Gradient Decay Lab',
      goal: 'Unroll recurrent hidden states and measure ||W_hh||^T gradient decay over sequence length.',
      why: 'Repeated matrix products along time either shrink gradients to zero or explode exponentially.',
      lessonIds: ['l11-rnn-attention'],
      formula: '∂h_T/∂h_t = ∏_{k=t+1}^T diag(1 − h_k²) W_hhᵀ',
      topic: 'Backpropagation through time',
    },
    'lstm-lab': {
      name: 'LSTM Cell Gating & Memory Highway Lab',
      goal: 'Control forget, input, and output gates to preserve long-range cell state gradients.',
      why: 'Additive cell-state highways bypass repeated tanh contractions across long sequences.',
      lessonIds: ['l11-rnn-attention'],
      formula: 'C_t = f_t ⊙ C_{t-1} + i_t ⊙ C̃_t',
      topic: 'LSTM gating',
    },
    'transformer-lab': {
      name: 'Transformer Self-Attention Lab',
      goal: 'Inspect Q/K/V projections, √d_k scaling, softmax entropy, and causal decoder masking.',
      why: 'Self-attention creates direct O(1)-path token routing without sequential recurrence bottlenecks.',
      lessonIds: ['l11-rnn-attention'],
      formula: 'Attn(Q,K,V) = softmax(QKᵀ / √d_k + M) V',
      topic: 'Scaled dot-product attention',
    },
    'advanced-arch-lab': {
      name: 'Specialized Architectures (GRU, GNN, VAE, GAN, Diffusion, SimCLR)',
      goal: 'Explore graph message passing, ELBO KL divergence, minimax GAN instability, cosine diffusion, and InfoNCE.',
      why: 'Modern AI relies on specialized inductive biases beyond vanilla feedforward layers.',
      lessonIds: ['l11-cnn', 'l11-rnn-attention'],
      formula: 'ELBO = −E[log p(x|z)] + KL(q(z|x) || p(z))',
      topic: 'Generative & graph architectures',
    },
    'python-lab': {
      name: 'Python NumPy vs PyTorch Engineering Lab',
      goal: 'Compare explicit NumPy implementations against PyTorch modules and execute isolated server scripts.',
      why: 'Writing forward/backward math from scratch guarantees deep intuition when frameworks fail.',
      lessonIds: ['l12-engineering'],
      formula: 'Z = X @ W.T + b',
      topic: 'NumPy & PyTorch equivalence',
    },
    'data-engineering-lab': {
      name: 'Data Engineering, Validation & Lineage Lab',
      goal: 'Enforce schema gates, train-only normalization to prevent leakage, and inspect feature engineering lift.',
      why: 'Silent data corruption and train/val leakage ruin model reliability far more often than optimizer choice.',
      lessonIds: ['l10-generalization', 'l14-mlops'],
      formula: 'x_norm = (x − μ_train) / σ_train',
      topic: 'Leakage-free pipelines',
    },
    'systems-mlops': {
      name: 'Systems Optimization & Production MLOps Lab',
      goal: 'Balance INT4/FP16 quantization, pruning, LoRA VRAM budgets, and PSI drift rollback gates.',
      why: 'Production models fail when p99 latency exceeds SLAs or input distributions drift silently.',
      lessonIds: ['l13-advanced-systems', 'l14-mlops'],
      formula: 'PSI = ∑ (P_prod − P_train) · ln(P_prod / P_train)',
      topic: 'Serving SLAs & drift monitoring',
    },
    'hardware-lab': {
      name: 'Hardware Roofline & Memory Bandwidth Lab',
      goal: 'Diagnose memory-bound vs compute-bound execution regimes, arithmetic intensity, and KV-cache VRAM.',
      why: 'Optimizing FLOPs on a memory-bound workload barely speeds up inference unless memory traffic drops.',
      lessonIds: ['l13-advanced-systems'],
      formula: 'AI = FLOPs / TotalMemoryBytes',
      topic: 'Roofline performance',
    },
    'interpretability-lab': {
      name: 'Interpretability, Adversarial Robustness & Defense Lab',
      goal: 'Compute input saliency, craft FGSM adversarial examples, prune dead units, and defend against extraction.',
      why: 'Deploying high-accuracy black boxes without robustness or attribution exposes critical safety failures.',
      lessonIds: ['l10-generalization', 'l15-research'],
      formula: 'x_adv = x + ε · sign(∇_x L(θ, x, y))',
      topic: 'Attribution & adversarial defense',
    },
    'research-lab': {
      name: 'Scientific Research & Controlled Ablation Lab',
      goal: 'Design multi-seed controlled ablations, detect confounded variables, and defend statistical conclusions.',
      why: 'Genuine ML research requires paired controls, effect sizes, and falsifiable hypotheses rather than lucky seeds.',
      lessonIds: ['l15-research'],
      formula: 'Cohen d = (μ_var − μ_base) / s_pooled',
      topic: 'Controlled ablations',
    },
  };

  const info = metaMap[labId];
  return {
    labId,
    labName: info.name,
    coreGoal: info.goal,
    whyItMatters: info.why,
    prerequisiteLessonIds: info.lessonIds,
    orientation: {
      problemInvestigated: info.goal,
      whatYouBuild: `An interactive, mathematically verified ${info.topic} experiment with live numerical telemetry.`,
      visibleComponents: [
        'Top Performance Metrics strip parsing layers, neurons, connections, FLOPs, and memory',
        'Visual / Mathematical / Computational synchronized view tabs inside the Experiment Panel',
        'Parameter sliders and reset controls on the right control deck',
      ],
      whatCanBeChanged: ['Model & simulation parameters on the control deck', 'View mode (Visual vs Mathematical vs Computational)', 'Batch size & precision (FP32/FP16/INT8)'],
      whatHappensOnChange: 'Every adjustment recomputes the pure TypeScript simulation state and updates complexity estimates instantaneously.',
      howToReset: 'Use the Reset button in the active simulation controls or Reset Starter in the Execution panel.',
      whatToDiscover: info.why,
    },
    guidedExperiment: buildLabSpecificGuidedExperiment(labId, info.name, info.formula, info.goal),
    practicalChallenge: buildLabSpecificChallenge(labId, info.name, info.goal),
  };
}

function buildLabSpecificGuidedExperiment(
  labId: LabId,
  labName: string,
  formula: string,
  goal: string
): GuidedExperimentSpec {
  if (labId === 'activations') {
    return {
      id: `ge-${labId}`,
      title: 'How quickly does Sigmoid vanish across depth compared to ReLU?',
      objective: 'Measure multi-layer gradient survival |f\'(z)|^D as layer depth D and pre-activation z change.',
      taskInstruction: 'Increase depth D from 2 to 8 and move z away from 0. Compare Sigmoid gradient survival against ReLU.',
      formulaLatex: 'Survival = |f\'(z)|^D',
      targetDescription: 'Demonstrate exponential decay in deep Sigmoid networks',
      params: [
        { key: 'z', label: 'Pre-activation z', min: -4, max: 4, step: 0.5, defaultValue: 1.5 },
        { key: 'depth', label: 'Network Depth D', min: 1, max: 12, step: 1, defaultValue: 8 },
      ],
      question: {
        prompt: 'Why does a 10-layer Sigmoid network stall early layers even when z = 0 (its steepest point)?',
        options: [
          'Because σ\'(0) = 0.25, so multiplying across 10 layers shrinks the gradient by 0.25¹⁰ ≈ 9.5×10⁻⁷.',
          'Because Sigmoid outputs negative values that cancel weights.',
          'Because Sigmoid has zero derivative at z = 0.',
        ],
        correctIndex: 0,
        optionFeedback: [
          'Correct! Even at maximum slope 0.25, repeated multiplication exponentially attenuates upstream gradients.',
          'Sigmoid outputs strictly in (0, 1); the vanishing factor comes from its derivative ≤ 0.25.',
          'Sigmoid’s peak derivative occurs at z = 0 (0.25), not zero.',
        ],
        scientificNote: 'ReLU maintains derivative = 1 for z > 0, eliminating exponential shrinkage across positive pathways.',
      },
      hints: {
        hint1Concept: 'Check the maximum slope of Sigmoid: σ(0)(1 − σ(0)) = 0.5 × 0.5 = 0.25.',
        hint2ReasoningStep: 'Raise 0.25 to the power of D = 10 layers.',
        hint3WorkedExample: 'At D = 4 and z = 0: 0.25⁴ = 0.0039 (only 0.39% survives).',
        solutionExplanation: 'Every layer multiplies by ≤ 0.25, yielding exponential decay (0.25)^D.',
      },
    };
  }

  if (labId === 'cnn-lab') {
    return {
      id: `ge-${labId}`,
      title: 'How do kernel size K, padding P, and stride S govern output spatial shape?',
      objective: 'Verify the 2D convolution output dimension formula O = ⌊(H + 2P − K) / S⌋ + 1.',
      taskInstruction: 'Adjust input size H, padding P, and stride S to preserve exact spatial resolution (O = H) for a 3×3 kernel.',
      formulaLatex: 'O = ⌊(H + 2P − K) / S⌋ + 1',
      targetDescription: 'Compute exact output feature map dimension & MACs',
      params: [
        { key: 'H', label: 'Input size H', min: 4, max: 32, step: 2, defaultValue: 8 },
        { key: 'K', label: 'Kernel K', min: 3, max: 7, step: 2, defaultValue: 3 },
        { key: 'P', label: 'Padding P', min: 0, max: 3, step: 1, defaultValue: 1 },
        { key: 'S', label: 'Stride S', min: 1, max: 3, step: 1, defaultValue: 1 },
      ],
      question: {
        prompt: 'For an 8×8 image and a 3×3 kernel with Stride S = 1, which Padding P keeps the output map 8×8?',
        options: ['Padding P = 1 ("same" padding)', 'Padding P = 0 ("valid" padding)', 'Padding P = 3'],
        correctIndex: 0,
        optionFeedback: [
          'Correct! ⌊(8 + 2(1) − 3) / 1⌋ + 1 = 7 + 1 = 8.',
          'With P = 0, a 3×3 kernel shrinks an 8×8 input to 6×6.',
          'With P = 3, output grows to 12×12.',
        ],
        scientificNote: 'In general, for odd kernel K and S = 1, P = (K − 1) / 2 preserves input spatial dimensions.',
      },
      hints: {
        hint1Concept: 'Substitute H = 8, K = 3, S = 1 into ⌊(H + 2P − K)/S⌋ + 1.',
        hint2ReasoningStep: 'We want 8 + 2P − 3 + 1 = 8, which simplifies to 2P − 2 = 0.',
        hint3WorkedExample: 'For K = 5, S = 1: P = (5 − 1)/2 = 2 keeps H unchanged.',
        solutionExplanation: 'P = 1 adds a 1-pixel border on all sides so a 3×3 kernel centers cleanly on every original pixel.',
      },
    };
  }

  if (labId === 'optimizers') {
    return {
      id: `ge-${labId}`,
      title: 'Why does Adam outperform high-LR SGD inside an anisotropic ravine?',
      objective: 'Compare trajectory oscillation and final loss between SGD and Adam on steep-vs-flat curvature.',
      taskInstruction: 'Increase learning rate η above 0.22 and compare SGD vs Adam final ravine loss after N steps.',
      formulaLatex: 'L(x, y) = 0.1x² + 4y²',
      targetDescription: 'Converge ravine loss < 0.05 without y-axis divergence',
      params: [
        { key: 'lr', label: 'Learning Rate η', min: 0.02, max: 0.3, step: 0.02, defaultValue: 0.2 },
        { key: 'steps', label: 'Steps N', min: 10, max: 50, step: 5, defaultValue: 35 },
      ],
      question: {
        prompt: 'Why does vanilla SGD diverge along the steep y-axis at η = 0.25 while progressing slowly along x?',
        options: [
          'One global η is > 2/λ_y (unstable in steep curvature) yet tiny compared to flat x-curvature.',
          'SGD ignores the y-gradient completely.',
          'Adam uses second-order exact Hessian inversion.',
        ],
        correctIndex: 0,
        optionFeedback: [
          'Correct! Steep eigenvalues (λ_y = 8) violate stability η < 2/8 = 0.25 while flat x (λ_x = 0.2) stalls. Adam normalizes per-coordinate step size by √v̂.',
          'SGD steps along the exact gradient, which is why the large y-derivative overshoots.',
          'Adam approximates diagonal scale via EMA of squared gradients (first-order adaptive, not full Hessian).',
        ],
        scientificNote: 'Per-parameter normalization in Adam/RMSProp equalizes step magnitude across poorly conditioned axes.',
      },
      hints: {
        hint1Concept: 'Compare curvature along x (0.1x²) vs curvature along y (4y²) in L(x,y).',
        hint2ReasoningStep: 'Stability on quadratic a·y² requires η < 1/a (so η < 0.125 for 4y², since d²L/dy² = 8 and 2/8 = 0.25).',
        hint3WorkedExample: 'At η = 0.25, SGD bounces y → −y forever while Adam damps y via v_y and advances x.',
        solutionExplanation: 'Anisotropic curvature breaks single-step-size SGD; adaptive moment scaling resolves the conditioning mismatch.',
      },
    };
  }

  return {
    id: `ge-${labId}`,
    title: `Interactive Investigation · ${labName}`,
    objective: goal,
    taskInstruction: 'Adjust the input scale, parameter magnitude, and offset below to inspect how the engine calculates outputs and sensitivities in real time.',
    formulaLatex: formula,
    targetDescription: 'Complete parameter observation & reasoning verification',
    params: [
      { key: 'scale', label: 'Signal Scale x', min: 0.2, max: 3.0, step: 0.2, defaultValue: 1.0 },
      { key: 'param', label: 'Control Parameter θ', min: -2.0, max: 4.0, step: 0.2, defaultValue: 1.6 },
      { key: 'offset', label: 'Baseline Offset b', min: -2.0, max: 2.0, step: 0.2, defaultValue: -0.4 },
    ],
    question: {
      prompt: 'When evaluating any modification in this laboratory, what makes a conclusion scientifically valid rather than guesswork?',
      options: [
        'Measuring how changing one controlled variable shifts actual calculated metrics while holding other factors constant.',
        'Picking whichever configuration looks visually smoother without checking quantitative metrics.',
        'Changing depth, optimizer, and dataset simultaneously in a single run.',
      ],
      correctIndex: 0,
      optionFeedback: [
        'Correct! Controlled single-factor manipulation paired with real numerical telemetry establishes causal evidence.',
        'Visual appeal without quantitative verification hides silent overfitting, divergence, or leakage.',
        'Changing multiple variables together creates confounds so you cannot tell what caused the effect.',
      ],
      scientificNote: 'Every lab pairs visual intuition with exact analytical equations and verifiable numerical readouts.',
    },
    hints: {
      hint1Concept: 'Focus on causal isolation: hold baseline factors fixed while perturbing one parameter.',
      hint2ReasoningStep: 'Compare computed output before and after a known parameter delta, then record the numerical difference.',
      hint3WorkedExample: 'If varying θ from 1.0 to 2.0 increases activation or reduces loss while seed & data remain fixed, the effect is attributable to θ.',
      solutionExplanation: 'Isolate one variable at a time, observe real calculated telemetry, and verify against the mathematical formulation.',
    },
  };
}

function buildLabSpecificChallenge(
  labId: LabId,
  labName: string,
  goal: string
): PracticalChallengeSpec {
  if (labId === 'activations') {
    return {
      id: `pc-${labId}`,
      title: 'Implement & Verify Activation Derivatives Against Finite Differences',
      objective: 'Verify analytical derivatives of Sigmoid, Tanh, and ReLU numerically within 1e-5.',
      requirements: [
        'Implement sigmoid(z), tanh(z), and exact analytical derivatives.',
        'Check central finite-difference error < 1e-5 at z = 0.75.',
        'Verify CHALLENGE_PASSED=True.',
      ],
      starterNumpyCode: `import math

def sigmoid(z): return 1.0 / (1.0 + math.exp(-z))
def sigmoid_deriv(z):
    s = sigmoid(z)
    return s * (1.0 - s)

def tanh_deriv(z):
    t = math.tanh(z)
    return 1.0 - t * t

z = 0.75
eps = 1e-5
num_sig = (sigmoid(z + eps) - sigmoid(z - eps)) / (2 * eps)
num_tanh = (math.tanh(z + eps) - math.tanh(z - eps)) / (2 * eps)

err = max(abs(sigmoid_deriv(z) - num_sig), abs(tanh_deriv(z) - num_tanh))
print(f"MAX_GRAD_ERROR={err:.2e}")
print(f"CHALLENGE_PASSED={err < 1e-5}")
`,
      starterPytorchCode: `import torch
z = torch.tensor(0.75, requires_grad=True)
y = torch.sigmoid(z)
y.backward()
print("PyTorch d(sigmoid)/dz:", z.grad.item())
`,
      buggyDebugCode: `import math
def sigmoid(z): return 1.0 / (1.0 + math.exp(-z))
# BUG: Confuses derivative with z*(1-z) instead of sigmoid(z)*(1-sigmoid(z))!
def sigmoid_deriv(z): return z * (1.0 - z)

z, eps = 0.75, 1e-5
num_sig = (sigmoid(z + eps) - sigmoid(z - eps)) / (2 * eps)
err = abs(sigmoid_deriv(z) - num_sig)
print(f"MAX_GRAD_ERROR={err:.2e}")
print(f"CHALLENGE_PASSED={err < 1e-5}")
`,
      bugDescription: 'sigmoid_deriv computes z*(1-z) instead of s*(1-s) where s = sigmoid(z).',
      hints: {
        hint1Concept: 'The derivative of σ(z) depends on the activation output s = σ(z), not raw z.',
        hint2ReasoningStep: 'Set `s = sigmoid(z)` and return `s * (1.0 - s)`.',
        hint3WorkedExample: 'At z = 0, s = 0.5 so s*(1-s) = 0.25, whereas z*(1-z) incorrectly returns 0.',
        solutionExplanation: 'Use `s = sigmoid(z); return s * (1.0 - s)` to match finite differences.',
      },
      estimatedRuntimeMs: 40,
    };
  }

  return {
    id: `pc-${labId}`,
    title: `Engineering Verification · ${labName}`,
    objective: `${goal} Implement the core computational kernel cleanly, pass numerical verification, and diagnose the injected bug.`,
    requirements: [
      'Execute clean Python logic producing finite, verified numerical assertions.',
      'Check finite-difference or matrix invariant tolerance < 1e-5.',
      'Print VERIFICATION_PASSED=True.',
    ],
    starterNumpyCode: `import math

# Starter Engineering Verification for ${labName}
def forward_step(x, w, b):
    return math.tanh(x * w + b)

x, w, b = 0.8, 1.5, -0.3
y = forward_step(x, w, b)
ana_dw = (1.0 - y * y) * x

eps = 1e-5
num_dw = (forward_step(x, w + eps, b) - forward_step(x, w - eps, b)) / (2.0 * eps)
err = abs(ana_dw - num_dw)

print(f"output={y:.6f}, analytical_dw={ana_dw:.6f}, numerical_dw={num_dw:.6f}")
print(f"MAX_GRAD_ERROR={err:.2e}")
print(f"VERIFICATION_PASSED={err < 1e-5}")
`,
    starterPytorchCode: `import torch

x = torch.tensor(0.8)
w = torch.tensor(1.5, requires_grad=True)
b = torch.tensor(-0.3)
y = torch.tanh(x * w + b)
y.backward()
print("PyTorch dy/dw:", w.grad.item())
`,
    buggyDebugCode: `import math

def forward_step(x, w, b):
    return math.tanh(x * w + b)

x, w, b = 0.8, 1.5, -0.3
y = forward_step(x, w, b)
# BUG: Omitted chain-rule factor x when computing dy/dw!
ana_dw = (1.0 - y * y)

eps = 1e-5
num_dw = (forward_step(x, w + eps, b) - forward_step(x, w - eps, b)) / (2.0 * eps)
err = abs(ana_dw - num_dw)
print(f"MAX_GRAD_ERROR={err:.2e}")
print(f"VERIFICATION_PASSED={err < 1e-5}")
`,
    bugDescription: 'The gradient calculation omits multiplying by the local input factor `* x` from ∂(x·w+b)/∂w.',
    hints: {
      hint1Concept: 'Apply the chain rule across tanh(u) where u = x·w + b.',
      hint2ReasoningStep: 'Since du/dw = x, multiply (1 - y²) by x.',
      hint3WorkedExample: 'When x = 0.8, omitting x makes the gradient 1.25× too large and fails finite-difference check.',
      solutionExplanation: 'Multiply `(1.0 - y * y) * x` so analytical and finite-difference gradients agree within 1e-10.',
    },
    estimatedRuntimeMs: 45,
  };
}

export interface NormalizedFiveHints {
  hint1Concept: string;
  hint2NextStep: string;
  hint3GuidedReasoning: string;
  hint4WorkedExample: string;
  hint5FullSolution: string;
}

export function normalizeFiveTierHints(hints: ProgressiveHintsSpec): NormalizedFiveHints {
  return {
    hint1Concept: hints.hint1Concept,
    hint2NextStep: hints.hint2NextStep ?? hints.hint2ReasoningStep,
    hint3GuidedReasoning:
      hints.hint3GuidedReasoning ??
      `Break the step down carefully: ${hints.hint2ReasoningStep}`,
    hint4WorkedExample: hints.hint4WorkedExample ?? hints.hint3WorkedExample,
    hint5FullSolution: hints.solutionExplanation,
  };
}

function getDefaultEquationMetadata(labId: LabId, profile: ProgressiveLabProfile): {
  contextProblem: string;
  mechanismSteps: string[];
  equationSymbols: EquationSymbolSpec[];
  equationAssumptions: string;
  equationInterpretation: string;
  predictionPrompt: string;
  predictionUnit: string;
} {
  if (labId === 'neuron') {
    return {
      contextProblem:
        'Before introducing linear algebra notation, consider a sensor fusion problem: how can a single decision unit weigh two evidence signals (x₁, x₂) and shift its firing threshold to separate AND inputs?',
      mechanismSteps: [
        'Inputs (x₁, x₂) enter the unit carrying measured evidence.',
        'Weights (w₁, w₂) scale each input’s influence (positive reinforces, negative inhibits).',
        'Bias b adds a constant baseline shift so the boundary need not pass through (0, 0).',
        'All weighted contributions are summed into pre-activation z = w·x + b.',
        'Activation f(z) transforms raw sum z into a bounded score or probability output.',
      ],
      equationSymbols: [
        { symbol: 'x', name: 'Input Feature', role: 'Observed scalar/vector evidence supplied to the neuron', operation: 'Multiplied by corresponding weight w' },
        { symbol: 'w', name: 'Synaptic Weight', role: 'Learnable multiplier controlling sensitivity and sign of input x', operation: 'Scales x linearly: Δz/Δw = x' },
        { symbol: 'b', name: 'Bias Offset', role: 'Additive constant shifting threshold without rotating boundary', operation: 'Added once after summation (+ b)' },
        { symbol: 'z', name: 'Pre-Activation', role: 'Raw signed distance from the decision boundary', operation: 'Result of weighted sum + bias' },
      ],
      equationAssumptions: 'Assumes inputs and weights are finite real numbers and a single affine hyperplane suffices for separation.',
      equationInterpretation: 'When x = 2, increasing w by +1 shifts z by exactly +2 regardless of bias b.',
      predictionPrompt: 'Predict the pre-activation weighted sum z = x·w + b for the current slider values before computing:',
      predictionUnit: 'scalar z',
    };
  }
  if (labId === 'backprop') {
    return {
      contextProblem:
        'A network made a prediction ŷ that differs from true label y. How do we compute the exact blame ∂L/∂w₁ for an early weight sitting behind nonlinear activation gates?',
      mechanismSteps: [
        'Compute forward pre-activation z and activation a = σ(z).',
        'Measure prediction error via loss slope dL/da = a − y.',
        'Evaluate local gate slope da/dz = σ′(z) = σ(z)(1 − σ(z)).',
        'Multiply downstream error by local slope and input: ∂L/∂w₁ = (dL/da)·(da/dz)·x₁.',
      ],
      equationSymbols: [
        { symbol: '∂L/∂a', name: 'Output Error Sensitivity', role: 'How rapidly loss L changes per unit change in activation a', operation: 'Computed first at the output loss node' },
        { symbol: 'σ′(z)', name: 'Activation Derivative', role: 'Local slope of sigmoid; max 0.25 at z=0, approaches 0 when |z| is large', operation: 'Multiplies upstream sensitivity (attenuates if saturated)' },
        { symbol: 'x₁', name: 'Local Input Activation', role: 'Strength of signal arriving along weight w₁', operation: 'Multiplies δ = (∂L/∂a)·σ′(z) to form weight gradient' },
      ],
      equationAssumptions: 'Graph operations are locally differentiable everywhere along the evaluated trajectory.',
      equationInterpretation: 'Even with high prediction error, large |z| drives σ′(z) → 0, starving w₁ of gradient signal.',
      predictionPrompt: 'Predict the chain-rule gradient magnitude ∂L/∂w₁ for the configured x₁, w₁, b:',
      predictionUnit: '∂L/∂w₁',
    };
  }
  if (labId === 'network-builder') {
    return {
      contextProblem:
        'A single linear unit cannot solve XOR because no straight line separates diagonal corners. Stacking hidden layers adds nonlinear folds, but excessive width wastes parameters and invites overfitting.',
      mechanismSteps: [
        'Layer 1 projects D inputs into H hidden neurons: D×H weights + H biases.',
        'Optional extra hidden layers add H×H weights + H biases per layer.',
        'Output layer combines H hidden features into 1 prediction: H×1 + 1 params.',
      ],
      equationSymbols: [
        { symbol: 'D', name: 'Input Dimension', role: 'Number of features per sample', operation: 'Determines rows/columns of first weight matrix' },
        { symbol: 'H', name: 'Hidden Width', role: 'Number of nonlinear feature detectors per hidden layer', operation: 'Controls capacity quadratically across adjacent hidden layers' },
        { symbol: 'L_extra', name: 'Extra Hidden Layers', role: 'Additional compositional depth beyond the first hidden layer', operation: 'Multiplies (H² + H) parameters per added layer' },
      ],
      equationAssumptions: 'Dense fully connected layers with learnable bias vectors enabled.',
      equationInterpretation: 'A [2, 4, 1] network has (2×4+4) + (4×1+1) = 17 parameters—compact enough to solve XOR cleanly.',
      predictionPrompt: 'Predict the total learnable parameter count for this configured MLP topology:',
      predictionUnit: 'params',
    };
  }
  if (labId === 'cnn-lab') {
    return {
      contextProblem:
        'Flattening an image destroys 2D spatial neighborhood structure and explodes weights. Convolutions reuse a small local kernel across every patch to extract features efficiently.',
      mechanismSteps: [
        'Place the K×K kernel over the top-left padded input region.',
        'Slide right/down by stride S steps until reaching border H + P.',
        'Compute spatial dimension ⌊(H + 2P − K)/S⌋ + 1.',
      ],
      equationSymbols: [
        { symbol: 'H', name: 'Input Spatial Size', role: 'Height/width of the square input feature map', operation: 'Forms numerator baseline' },
        { symbol: 'K', name: 'Kernel Width', role: 'Local receptive field filter size (e.g., 3×3)', operation: 'Subtracted from padded extent (larger K shrinks output)' },
        { symbol: 'P', name: 'Zero Padding', role: 'Border pixels added to preserve spatial edges', operation: 'Added twice (+ 2P) along each axis' },
        { symbol: 'S', name: 'Stride', role: 'Pixel step size between adjacent filter centers', operation: 'Divides spatial extent cleanly when S=1' },
      ],
      equationAssumptions: 'Square input (H=W), square kernel (K), isotropic padding P, and stride S >= 1.',
      equationInterpretation: 'For odd K, padding P = (K − 1) / 2 with S = 1 keeps spatial height and width identical.',
      predictionPrompt: 'Predict the output spatial width/height O for this convolution configuration:',
      predictionUnit: 'px (O)',
    };
  }
  return {
    contextProblem:
      profile.guidedExperiment.contextProblem ??
      `${profile.coreGoal} Understand how each internal mechanism responds before reading final telemetry.`,
    mechanismSteps:
      profile.guidedExperiment.mechanismSteps ?? [
        'Inspect starting configuration and symbol roles below.',
        'Predict the quantitative effect of changing one parameter at a time.',
        'Execute the computation and compare predicted vs actual output.',
      ],
    equationSymbols:
      profile.guidedExperiment.equationSymbols ?? [
        { symbol: 'x', name: 'Input Signal', role: 'Baseline sample magnitude or scale factor', operation: 'Propagated forward through parameterized op' },
        { symbol: 'θ', name: 'Primary Parameter', role: 'Configurable weight, threshold, or hyperparameter', operation: 'Governs functional mapping f(x; θ)' },
        { symbol: 'b / offset', name: 'Offset / Regularizer', role: 'Additive shift or penalty scalar', operation: 'Adjusts baseline operating point' },
      ],
    equationAssumptions:
      profile.guidedExperiment.equationAssumptions ??
      'All calculations run deterministically in IEEE-754 floating-point precision inside the browser engine.',
    equationInterpretation:
      profile.guidedExperiment.equationInterpretation ??
      profile.whyItMatters,
    predictionPrompt:
      profile.guidedExperiment.predictionPrompt ??
      'Predict the resulting primary numerical output for these parameters before revealing the run:',
    predictionUnit: profile.guidedExperiment.predictionUnit ?? 'value',
  };
}

export function getProgressiveLabProfile(labId: LabId): ProgressiveLabProfile {
  const base = LAB_PROFILES[labId] ?? buildGenericLabProfile(labId);
  const eqMeta = getDefaultEquationMetadata(labId, base);
  return {
    ...base,
    orientation: {
      ...base.orientation,
      whereExplanationsAppear:
        base.orientation.whereExplanationsAppear ??
        'Panel 1 (Learning & Terminology) holds problem context, symbol breakdowns, and hover/click definitions.',
      howExecutionWorks:
        base.orientation.howExecutionWorks ??
        'Browser sliders update real TypeScript math instantaneously; Panel 3 executes scripts in isolated server Python 3.11 workers.',
      howInspectionWorks:
        base.orientation.howInspectionWorks ??
        'Panel 5 (Inspection) exposes live parameter telemetry, FLOPs/memory estimates, tensor shapes, and selected component values.',
      howHintsWork:
        base.orientation.howHintsWork ??
        'Five escalating tiers (1 Conceptual → 2 Next Step → 3 Guided Reasoning → 4 Worked Example → 5 Solution) assist without spoiling prematurely.',
      howToSaveProgress:
        base.orientation.howToSaveProgress ??
        'Competence milestones, parameter changes, and immutable run logs auto-save locally to your Scientific Notebook with Markdown/JSON export.',
    },
    guidedExperiment: {
      ...base.guidedExperiment,
      executionEnvironmentLabel: base.guidedExperiment.executionEnvironmentLabel ?? 'BROWSER JS SIMULATION',
      ...eqMeta,
    },
  };
}

export interface GuidedCalculationResult {
  summaryFormula: string;
  computedValues: { label: string; value: string }[];
  deltaNote: string;
  primaryNumber: number;
  primaryLabel: string;
  primaryUnit: string;
}

export function runGuidedExperimentCalculation(
  labId: LabId,
  params: Record<string, number>
): GuidedCalculationResult {
  if (labId === 'neuron') {
    const x = params.x ?? 2;
    const w = params.w ?? 3;
    const b = params.b ?? 1;
    const z = x * w + b;
    const zNext = x * (w + 1) + b;
    const sig = ACTIVATIONS.sigmoid.fn(z);
    return {
      summaryFormula: `${x} × ${w} + ${b} = ${z.toFixed(2)}`,
      computedValues: [
        { label: 'Weighted Sum z = xw + b', value: z.toFixed(3) },
        { label: 'If w → w + 1', value: `${zNext.toFixed(3)} (Δ = ${(zNext - z >= 0 ? '+' : '') + (zNext - z).toFixed(3)})` },
        { label: 'Sigmoid σ(z)', value: sig.toFixed(4) },
      ],
      deltaNote: `With input x = ${x} and bias b = ${b}, increasing w by +1 shifts z by exactly ${x >= 0 ? '+' : ''}${x.toFixed(2)}.`,
      primaryNumber: z,
      primaryLabel: 'Pre-activation z',
      primaryUnit: 'z',
    };
  }

  if (labId === 'backprop') {
    const x1 = params.x1 ?? 0.8;
    const w1 = params.w1 ?? 0.5;
    const b = params.b ?? -0.4;
    const z = w1 * x1 + 1.2 * -0.6 + b;
    const a = ACTIVATIONS.sigmoid.fn(z);
    const lossMse = LOSSES.mse.compute(a, 0);
    const dL_da = LOSSES.mse.gradient(a, 0);
    const da_dz = ACTIVATIONS.sigmoid.derivative(z);
    const dW1 = dL_da * da_dz * x1;
    return {
      summaryFormula: `z = ${z.toFixed(3)} → σ'(z) = ${da_dz.toFixed(5)} → ∂L/∂w₁ = ${dW1.toFixed(5)}`,
      computedValues: [
        { label: 'Activation a = σ(z)', value: a.toFixed(4) },
        { label: 'Local Slope σ\'(z)', value: da_dz.toFixed(5) },
        { label: 'MSE Loss (y=0)', value: lossMse.toFixed(4) },
        { label: 'Chain Gradient ∂L/∂w₁', value: dW1.toFixed(5) },
      ],
      deltaNote: da_dz < 0.02
        ? 'Saturation regime detected: σ\'(z) < 0.02 attenuates ∂L/∂w₁ despite non-zero error.'
        : 'Active slope region: σ\'(z) transmits gradient signal clearly.',
      primaryNumber: dW1,
      primaryLabel: 'Weight Gradient ∂L/∂w₁',
      primaryUnit: '∂L/∂w₁',
    };
  }

  if (labId === 'network-builder') {
    const D = Math.max(1, Math.round(params.D ?? 2));
    const H = Math.max(1, Math.round(params.H ?? 4));
    const extraL = Math.max(0, Math.round(params.L ?? 0));
    const l1 = D * H + H;
    const extra = extraL * (H * H + H);
    const out = H * 1 + 1;
    const total = l1 + extra + out;
    const hiddenDesc = Array(1 + extraL).fill(H).join(', ');
    return {
      summaryFormula: `Params([${D}, ${hiddenDesc}, 1]) = ${total}`,
      computedValues: [
        { label: 'Layer 1 (In → Hidden)', value: `${l1} params` },
        { label: `Extra Hidden (${extraL}×)`, value: `${extra} params` },
        { label: 'Output Layer (H → 1)', value: `${out} params` },
        { label: 'Total Learnable Params', value: `${total} params` },
      ],
      deltaNote: total <= 25
        ? `Compact footprint (${total} ≤ 25 params): satisfies minimal XOR parameter budget.`
        : `Over compact 25-param budget (${total} params). Reduce hidden width H or extra layers.`,
      primaryNumber: total,
      primaryLabel: 'Total Parameters',
      primaryUnit: 'params',
    };
  }

  if (labId === 'activations') {
    const z = params.z ?? 1.5;
    const depth = Math.max(1, Math.round(params.depth ?? 8));
    const sigD = ACTIVATIONS.sigmoid.derivative(z);
    const reluD = ACTIVATIONS.relu.derivative(z);
    const sigSurv = Math.pow(Math.abs(sigD), depth);
    const reluSurv = Math.pow(Math.abs(reluD), depth);
    return {
      summaryFormula: `|σ'(${z.toFixed(1)})|^${depth} = ${(sigSurv * 100).toFixed(4)}% vs ReLU ${(reluSurv * 100).toFixed(1)}%`,
      computedValues: [
        { label: 'Sigmoid Slope σ\'(z)', value: sigD.toFixed(4) },
        { label: `Sigmoid ${depth}L Survival`, value: `${(sigSurv * 100).toFixed(5)}%` },
        { label: 'ReLU Slope f\'(z)', value: reluD.toFixed(2) },
        { label: `ReLU ${depth}L Survival`, value: `${(reluSurv * 100).toFixed(1)}%` },
      ],
      deltaNote: sigSurv < 0.01
        ? `At depth ${depth}, Sigmoid loses >99% of upstream gradient magnitude.`
        : 'Increase depth or move z away from 0 to observe exponential Sigmoid decay.',
      primaryNumber: sigSurv * 100,
      primaryLabel: `Sigmoid ${depth}-Layer Gradient Survival (%)`,
      primaryUnit: '%',
    };
  }

  if (labId === 'cnn-lab') {
    const H = Math.round(params.H ?? 8);
    const K = Math.round(params.K ?? 3);
    const P = Math.round(params.P ?? 1);
    const S = Math.max(1, Math.round(params.S ?? 1));
    const out = Math.max(1, Math.floor((H + 2 * P - K) / S) + 1);
    const macs = out * out * K * K;
    return {
      summaryFormula: `⌊(${H} + 2×${P} − ${K}) / ${S}⌋ + 1 = ${out}×${out}`,
      computedValues: [
        { label: 'Output Spatial Size', value: `${out} × ${out}` },
        { label: 'Total Conv MACs', value: `${macs.toLocaleString()} MACs` },
        { label: 'Spatial Preservation', value: out === H ? 'SAME (O = H)' : `Scaled (${H} → ${out})` },
      ],
      deltaNote: out === H ? 'Exact spatial dimensions preserved.' : 'Adjust Padding P or Stride S to observe spatial resizing.',
      primaryNumber: out,
      primaryLabel: 'Output Spatial Width O',
      primaryUnit: 'px',
    };
  }

  if (labId === 'optimizers') {
    const lr = params.lr ?? 0.2;
    const steps = Math.max(5, Math.round(params.steps ?? 35));
    const sgd = simulateOptimizerTrajectory('ravine', 'sgd', lr, 0.9, steps);
    const adam = simulateOptimizerTrajectory('ravine', 'adam', lr, 0.9, steps);
    const sgdFinal = sgd[sgd.length - 1]?.loss ?? 0;
    const adamFinal = adam[adam.length - 1]?.loss ?? 0;
    return {
      summaryFormula: `Ravine (${steps} steps, η=${lr.toFixed(2)}): Adam=${adamFinal.toFixed(4)} vs SGD=${sgdFinal.toFixed(3)}`,
      computedValues: [
        { label: 'Adam Final Loss', value: adamFinal.toFixed(4) },
        { label: 'SGD Final Loss', value: Number.isFinite(sgdFinal) ? sgdFinal.toFixed(4) : 'Diverged' },
        { label: 'Adam Converged (<0.05)', value: adamFinal < 0.05 ? 'YES' : 'NO' },
      ],
      deltaNote: sgdFinal > 1.0 ? 'SGD oscillated steeply across the ravine walls while Adam converged smoothly.' : 'Both optimizers remain stable at this low learning rate.',
      primaryNumber: adamFinal,
      primaryLabel: 'Adam Final Loss',
      primaryUnit: 'loss',
    };
  }

  if (labId === 'hardware-lab' || labId === 'systems-mlops') {
    const scale = params.scale ?? 1.0;
    const batch = Math.max(1, Math.round(scale * 8));
    const rep = analyzeHardwareDeployment({
      hardwareId: 'edge-npu',
      layers: 12,
      hiddenWidth: 512,
      seqLength: 128,
      batchSize: batch,
      precision: (params.param ?? 1.6) > 1.5 ? 'fp32' : 'int4',
      pruningRatio: Math.max(0, Math.min(0.6, (params.offset ?? 0) * 0.25 + 0.2)),
      loraRank: 16,
      latencyBudgetMs: 20,
    });
    return {
      summaryFormula: `Batch=${batch} → Latency=${rep.estimatedLatencyMs.toFixed(1)}ms · AI=${rep.arithmeticIntensity.toFixed(1)} F/B`,
      computedValues: [
        { label: 'Estimated Latency', value: `${rep.estimatedLatencyMs.toFixed(1)} ms` },
        { label: 'Total VRAM', value: `${rep.baseProfile.totalMemoryMB.toFixed(1)} MB` },
        { label: 'Arithmetic Intensity', value: `${rep.arithmeticIntensity.toFixed(2)} FLOPs/B` },
        { label: 'Regime', value: rep.bottleneck.toUpperCase() },
      ],
      deltaNote: rep.fitsBudget ? 'Within 20ms latency budget.' : 'Exceeds 20ms latency budget; lower precision or increase pruning.',
      primaryNumber: rep.estimatedLatencyMs,
      primaryLabel: 'Estimated Latency (ms)',
      primaryUnit: 'ms',
    };
  }

  if (labId === 'simulation-engine') {
    const x1 = params.scale ?? 1.0;
    const w1 = params.param ?? 1.6;
    const b1 = params.offset ?? -0.4;
    const config = {
      networkId: 'guided-sim-engine',
      schemaVersion: '1.0',
      initialization: { method: 'zeros' as const, seed: 42 },
      layers: [
        { id: 'input', type: 'input' as const, neurons: 2 },
        { id: 'hidden_1', type: 'hidden' as const, neurons: 2, activation: 'tanh' as const },
        { id: 'output', type: 'output' as const, neurons: 1, activation: 'sigmoid' as const },
      ],
    };
    const simParams = buildExplicitWeightsParams(
      config,
      {
        hidden_1: [[w1, 0.5], [-0.4, 0.8]],
        output: [[1.1, -0.7]],
      },
      {
        hidden_1: [b1, 0.2],
        output: [0.1],
      }
    );
    const fwd = executeForwardPass({ config, parameters: simParams, inputs: [x1, 0.5] });
    const h0 = fwd.layerRecords[0]?.outputA[0]?.[0] ?? 0;
    const yHat = fwd.outputs[0]?.[0] ?? 0;
    return {
      summaryFormula: `σ(1.1·tanh(${x1.toFixed(1)}×${w1.toFixed(1)}+(${b1.toFixed(1)})+0.25) − 0.7·h₂ + 0.1) = ${yHat.toFixed(4)}`,
      computedValues: [
        { label: 'Hidden h₁ (tanh)', value: h0.toFixed(4) },
        { label: 'Output ŷ (sigmoid)', value: yHat.toFixed(4) },
        { label: 'Trace Operations', value: `${fwd.trace.operations.length} ops` },
      ],
      deltaNote: `Computed through real TypeScript Simulation Engine (${fwd.trace.totalDurationMs.toFixed(2)} ms, IEEE-754 float64).`,
      primaryNumber: yHat,
      primaryLabel: 'Output Prediction ŷ',
      primaryUnit: 'ŷ',
    };
  }

  const x = params.scale ?? 1.0;
  const w = params.param ?? 1.6;
  const b = params.offset ?? -0.4;
  const z = x * w + b;
  const a = ACTIVATIONS.tanh.fn(z);
  const deriv = ACTIVATIONS.tanh.derivative(z);
  return {
    summaryFormula: `tanh(${x.toFixed(1)} × ${w.toFixed(1)} + (${b.toFixed(1)})) = ${a.toFixed(4)}`,
    computedValues: [
      { label: 'Linear Pre-Value z', value: z.toFixed(4) },
      { label: 'Tanh Output f(z)', value: a.toFixed(4) },
      { label: 'Local Sensitivity f\'(z)', value: deriv.toFixed(4) },
    ],
    deltaNote: `Changing θ shifts z linearly by Δθ · x (${x.toFixed(2)}), while tanh sensitivity scales by ${deriv.toFixed(3)}.`,
    primaryNumber: a,
    primaryLabel: 'Tanh Output f(z)',
    primaryUnit: 'f(z)',
  };
}

export interface PredictionEvaluationResult {
  predicted: number;
  actual: number;
  signedDelta: number;
  absError: number;
  tolerance: number;
  matched: boolean;
  label: string;
  reasonExplanation: string;
}

export function evaluatePredictionBeforeExecution(
  labId: LabId,
  params: Record<string, number>,
  predictedValue: number
): PredictionEvaluationResult {
  const calc = runGuidedExperimentCalculation(labId, params);
  const actual = calc.primaryNumber;
  const signedDelta = predictedValue - actual;
  const absError = Math.abs(signedDelta);
  const tolerance = Math.max(0.05, Math.abs(actual) * 0.08);
  const matched = absError <= tolerance;

  const reasonExplanation = matched
    ? `Your prediction (${predictedValue.toFixed(3)}) agrees closely with the actual engine calculation (${actual.toFixed(3)}) because it aligns with ${calc.summaryFormula}.`
    : `Your prediction (${predictedValue.toFixed(3)}) differed by ${signedDelta >= 0 ? '+' : ''}${signedDelta.toFixed(3)} from actual (${actual.toFixed(3)}). Formula ${calc.summaryFormula}: ${calc.deltaNote}`;

  return {
    predicted: predictedValue,
    actual,
    signedDelta,
    absError,
    tolerance,
    matched,
    label: calc.primaryLabel,
    reasonExplanation,
  };
}

export function generateReassessmentInstance(
  labId: LabId,
  attemptIndex: number
): Record<string, number> {
  const profile = getProgressiveLabProfile(labId);
  const out: Record<string, number> = {};
  profile.guidedExperiment.params.forEach((p, idx) => {
    if (attemptIndex === 0) {
      out[p.key] = p.defaultValue;
      return;
    }
    const span = p.max - p.min;
    const totalSteps = Math.max(1, Math.round(span / p.step));
    // Deterministic pseudo-prime offset across [15%, 85%] of parameter range so instances differ meaningfully
    const hashStep = ((attemptIndex * 7 + idx * 5 + labId.length * 3) % Math.max(1, totalSteps - 1)) + 1;
    const raw = p.min + hashStep * p.step;
    const snapped = Math.min(p.max, Math.max(p.min, Math.round(raw / p.step) * p.step));
    out[p.key] = Number(snapped.toFixed(4));
  });
  return out;
}

export interface PracticalEvaluationReport {
  passedImplementation: boolean;
  passedDebugging: boolean;
  checks: { name: string; passed: boolean; detail: string }[];
  feedback: string;
}

/**
 * Evaluates actual correctness of Python execution outputs + code structure
 * (never just "did code execute without crashing").
 */
export function evaluatePracticalCodeSubmission(
  labId: LabId,
  code: string,
  stdout: string,
  stderr: string,
  activeCodeTab: 'numpy' | 'pytorch' | 'debug' | 'custom'
): PracticalEvaluationReport {
  const checks: { name: string; passed: boolean; detail: string }[] = [];

  if (stderr.trim()) {
    checks.push({
      name: 'Clean Execution Without Exceptions',
      passed: false,
      detail: translateExecutionError(stderr).headline,
    });
    return {
      passedImplementation: false,
      passedDebugging: false,
      checks,
      feedback: translateExecutionError(stderr).remedy,
    };
  }

  if (labId === 'neuron') {
    const accMatch = stdout.match(/AND_ACCURACY=([0-9.]+)/);
    const acc = accMatch ? parseFloat(accMatch[1]) : 0;
    const usesBias = /\+\s*b\b|\bb\s*\+/.test(code);
    const usesPositiveAdd = /x1\s*\*\s*w1\s*\+\s*x2\s*\*\s*w2|w1\s*\*\s*x1\s*\+\s*w2\s*\*\s*x2/.test(code);
    checks.push({
      name: 'AND-Gate Accuracy == 1.00',
      passed: acc >= 1.0,
      detail: accMatch ? `Measured AND_ACCURACY=${acc.toFixed(2)}` : 'Expected printed AND_ACCURACY=... output.',
    });
    checks.push({
      name: 'Affine Formula (x1*w1 + x2*w2 + b)',
      passed: usesBias && usesPositiveAdd,
      detail: usesBias && usesPositiveAdd ? 'Both weights and bias b are summed correctly.' : 'Ensure both positive inputs and bias + b appear in z.',
    });
    const ok = checks.every((c) => c.passed);
    return {
      passedImplementation: ok,
      passedDebugging: ok && activeCodeTab === 'debug',
      checks,
      feedback: ok
        ? 'Verified! Your single-neuron implementation computes the exact affine boundary and reaches 100% AND classification accuracy.'
        : 'Implementation needs correction: inspect the failed assertion above before advancing.',
    };
  }

  if (labId === 'backprop' || labId === 'activations') {
    const errMatch = stdout.match(/MAX_GRAD_ERROR=([0-9.eE+-]+)/);
    const errVal = errMatch ? parseFloat(errMatch[1]) : Number.POSITIVE_INFINITY;
    const passedMatch = /CHALLENGE_PASSED=True/.test(stdout) || errVal < 1e-5;
    checks.push({
      name: 'Finite-Difference Gradient Check (< 1e-5)',
      passed: Number.isFinite(errVal) && errVal < 1e-5,
      detail: Number.isFinite(errVal) ? `MAX_GRAD_ERROR=${errVal.toExponential(2)}` : 'Expected MAX_GRAD_ERROR=... metric.',
    });
    checks.push({
      name: 'Chain-Rule Local Derivative Applied',
      passed: passedMatch && !/Omitted chain-rule|# BUG/.test(code.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')),
      detail: errVal < 1e-5 ? 'Analytical gradient agrees with numerical central difference.' : 'Analytical gradient deviates from finite difference.',
    });
    const ok = checks.every((c) => c.passed);
    return {
      passedImplementation: ok,
      passedDebugging: ok && activeCodeTab === 'debug',
      checks,
      feedback: ok
        ? 'Gradient check passed (< 1e-5)! Chain-rule implementation verified numerically.'
        : 'Analytical derivative disagrees with numerical finite difference. Check missing activation derivative da/dz or input multiplier.',
    };
  }

  if (labId === 'network-builder') {
    const paramMatch = stdout.match(/PARAM_COUNT=(\d+)/);
    const accMatch = stdout.match(/XOR_ACC=([0-9.]+)/);
    const paramsCount = paramMatch ? parseInt(paramMatch[1], 10) : 999;
    const acc = accMatch ? parseFloat(accMatch[1]) : 0;
    checks.push({
      name: 'Parameter Budget (<= 25 params)',
      passed: paramsCount <= 25,
      detail: `PARAM_COUNT=${paramsCount}`,
    });
    checks.push({
      name: 'Nonlinear XOR Convergence (== 1.00)',
      passed: acc >= 1.0,
      detail: `XOR_ACC=${acc.toFixed(2)}`,
    });
    const ok = checks.every((c) => c.passed);
    return {
      passedImplementation: ok,
      passedDebugging: ok && activeCodeTab === 'debug',
      checks,
      feedback: ok
        ? 'Verified! Minimal nonlinear MLP solved XOR cleanly within the 25-parameter budget.'
        : 'XOR failed to converge or exceeded 25 parameters. Check hidden tanh activation and hidden width H <= 5.',
    };
  }

  const errMatch = stdout.match(/MAX_GRAD_ERROR=([0-9.eE+-]+)/);
  const errVal = errMatch ? parseFloat(errMatch[1]) : Number.POSITIVE_INFINITY;
  const passedFlag = /VERIFICATION_PASSED=True|CHALLENGE_PASSED=True/.test(stdout);
  checks.push({
    name: 'Numerical Verification Assertion (< 1e-5)',
    passed: Number.isFinite(errVal) && errVal < 1e-5 && passedFlag,
    detail: Number.isFinite(errVal) ? `MAX_GRAD_ERROR=${errVal.toExponential(2)}` : 'Run starter verification code to compute MAX_GRAD_ERROR.',
  });
  const ok = checks.every((c) => c.passed);
  return {
    passedImplementation: ok,
    passedDebugging: ok && activeCodeTab === 'debug',
    checks,
    feedback: ok
      ? 'Verification assertions passed! Analytical and numerical values agree.'
      : 'Assertion failed: inspect why the analytical calculation diverged from the numerical reference.',
  };
}

export interface TranslatedErrorInfo {
  category: ErrorCategory;
  isEnvironmentFailure: boolean;
  headline: string;
  explanation: string;
  remedy: string;
}

export function translateExecutionError(rawError: string): TranslatedErrorInfo {
  const msg = rawError.trim();
  if (/ZeroDivisionError|nan|inf|overflow/i.test(msg)) {
    return {
      category: 'Numerical Instability',
      isEnvironmentFailure: false,
      headline: 'Division by Zero / Numerical Instability',
      explanation: 'A denominator or log/exp expression evaluated to 0, NaN, or Inf inside your mathematical code.',
      remedy: 'Add numerical clamping or an epsilon guard (e.g., max(1e-12, denom) or clip probabilities to [1e-12, 1-1e-12]).',
    };
  }
  if (/ModuleNotFoundError.*torch|No module named 'torch'/i.test(msg)) {
    return {
      category: 'Infrastructure Failure',
      isEnvironmentFailure: true,
      headline: 'PyTorch Not Installed in Server Worker',
      explanation: 'The isolated server environment runs Python 3.11 without the PyTorch wheel (an environment capability difference, not a syntax mistake in your code).',
      remedy: 'Run the NumPy / pure-Python implementation here, or click "Download .py" to run PyTorch on GPU locally.',
    };
  }
  if (/SyntaxError|IndentationError/i.test(msg)) {
    return {
      category: 'Syntax Error',
      isEnvironmentFailure: false,
      headline: 'Python Syntax Error',
      explanation: 'The Python parser hit invalid syntax (often a missing colon, unmatched parenthesis, or bad indentation).',
      remedy: 'Check the highlighted line number in the traceback and confirm balanced parentheses and 4-space indentation.',
    };
  }
  if (/NameError|TypeError|AttributeError/i.test(msg)) {
    return {
      category: 'Runtime Error',
      isEnvironmentFailure: false,
      headline: 'Undefined Symbol or Type Mismatch (Runtime Error)',
      explanation: 'A variable was referenced before assignment or received an unexpected data type.',
      remedy: 'Define the variable above the failing line and check spelling/case sensitivity (w1 vs W1).',
    };
  }
  if (/IndexError|ValueError/i.test(msg)) {
    return {
      category: 'Shape Mismatch',
      isEnvironmentFailure: false,
      headline: 'Tensor Shape / Index Mismatch',
      explanation: 'A list/matrix dimension did not match the loop index or mathematical domain (e.g., math.log of <= 0).',
      remedy: 'Print list lengths (`len(...)`) before indexing and ensure values inside `math.log()` are strictly positive.',
    };
  }
  if (/Blocked|Security|PermissionError/i.test(msg)) {
    return {
      category: 'Sandbox Security Restriction',
      isEnvironmentFailure: true,
      headline: 'Sandbox Security Policy Block',
      explanation: 'The isolated worker AST gate blocked a restricted module or call (`os`, `subprocess`, `open`, `eval`) to protect host execution.',
      remedy: 'Use allowed computational modules (`math`, `random`, `statistics`, `json`, `nna_datasets`) rather than system calls.',
    };
  }
  if (/TIMED_OUT|timed out|MemoryError/i.test(msg)) {
    return {
      category: 'Resource Limitation',
      isEnvironmentFailure: true,
      headline: 'Execution Resource Limit Reached (6s CPU / 256MB RAM)',
      explanation: 'Your script exceeded the ephemeral worker CPU timeout or memory quota.',
      remedy: 'Reduce epoch/sample counts or verify loop termination conditions.',
    };
  }
  if (/AssertionError|CHALLENGE_PASSED=False|VERIFICATION_PASSED=False/i.test(msg)) {
    return {
      category: 'Conceptual Error',
      isEnvironmentFailure: false,
      headline: 'Mathematical Assertion Failed',
      explanation: 'Your code executed cleanly, but the computed output disagreed with the mathematical specification.',
      remedy: 'Inspect intermediate gradients/activations printed above and verify every chain-rule factor or bias term.',
    };
  }
  return {
    category: 'Runtime Error',
    isEnvironmentFailure: false,
    headline: 'Execution Diagnostic',
    explanation: msg.slice(0, 220),
    remedy: 'Inspect intermediate printed shapes/values and compare against the starter template.',
  };
}

export function generateLabPythonTemplate(labId: LabId, activeVariant: 'numpy' | 'pytorch' = 'numpy'): string {
  const profile = getProgressiveLabProfile(labId);
  const code = activeVariant === 'pytorch'
    ? profile.practicalChallenge.starterPytorchCode
    : profile.practicalChallenge.starterNumpyCode;
  return [
    `# Neural Network Engineering Academy — Project Template`,
    `# Laboratory: ${profile.labName} (${labId})`,
    `# Objective: ${profile.practicalChallenge.objective}`,
    `#`,
    `# Instructions:`,
    ...profile.practicalChallenge.requirements.map((r) => `# - ${r}`),
    ``,
    code,
  ].join('\n');
}

export interface AdaptiveRecommendation {
  kind: 'prerequisite-gap' | 'next-difficulty' | 'next-lab';
  title: string;
  reason: string;
  actionLabel: string;
  targetLessonId?: string;
  targetLabId?: LabId;
  targetMode?: LabLearningMode;
}

export function computeAdaptiveRecommendations(
  labId: LabId,
  progress: AcademyProgressState,
  labProgression: LabProgressionMap
): AdaptiveRecommendation[] {
  const recs: AdaptiveRecommendation[] = [];
  const profile = getProgressiveLabProfile(labId);
  const ev = labProgression[labId] ?? DEFAULT_EVIDENCE;

  // 1. Check prerequisite curriculum lesson gaps
  for (const lessonId of profile.prerequisiteLessonIds) {
    const lp = progress.lessons[lessonId];
    if (!lp?.mastered) {
      const lessonObj = CURRICULUM_LEVELS.flatMap((l) => l.lessons).find((l) => l.id === lessonId);
      if (lessonObj) {
        recs.push({
          kind: 'prerequisite-gap',
          title: `Prerequisite Gap: ${lessonObj.title}`,
          reason: `Mastery of ${lessonObj.title} builds essential foundations before advanced ${profile.labName} work.`,
          actionLabel: 'Review Prerequisite Lesson',
          targetLessonId: lessonId,
        });
      }
    }
  }

  // 2. Recommend next unverified difficulty milestone in this lab
  const nextDiff = DIFFICULTY_LEVELS.find((d) => !ev[d.key]);
  if (nextDiff) {
    const suggestedMode: LabLearningMode =
      nextDiff.level <= 1
        ? 'learn'
        : nextDiff.level <= 3
          ? 'guided'
          : nextDiff.level <= 6
            ? 'engineering'
            : 'research';
    recs.push({
      kind: 'next-difficulty',
      title: `Next Competence Target: Level ${nextDiff.level} · ${nextDiff.name} (${nextDiff.expectedAbility})`,
      reason: nextDiff.unlockRequirement,
      actionLabel: `Open ${suggestedMode.charAt(0).toUpperCase() + suggestedMode.slice(1)} Mode`,
      targetMode: suggestedMode,
    });
  } else {
    recs.push({
      kind: 'next-lab',
      title: 'All 7 Competence Levels Verified in This Laboratory',
      reason: 'Advance to the next engineering laboratory or launch a cross-architecture ablation study.',
      actionLabel: 'Explore Research Lab',
      targetLabId: labId === 'research-lab' ? 'debugger-arch-lab' : 'research-lab',
    });
  }

  return recs.slice(0, 3);
}

export interface RunComparisonDiff {
  field: string;
  runAValue: string;
  runBValue: string;
  delta: string;
  changed: boolean;
}

export function compareExperimentRuns(runA: LabExperimentRun, runB: LabExperimentRun): RunComparisonDiff[] {
  const diffs: RunComparisonDiff[] = [
    {
      field: 'Execution Environment',
      runAValue: runA.executionEnvironment,
      runBValue: runB.executionEnvironment,
      delta: runA.executionEnvironment === runB.executionEnvironment ? 'Matched' : 'Environment Changed',
      changed: runA.executionEnvironment !== runB.executionEnvironment,
    },
    {
      field: 'Status',
      runAValue: runA.status,
      runBValue: runB.status,
      delta: runA.status === runB.status ? 'Same' : `${runA.status} → ${runB.status}`,
      changed: runA.status !== runB.status,
    },
    {
      field: 'Configuration',
      runAValue: runA.configurationSummary,
      runBValue: runB.configurationSummary,
      delta: runA.configurationSummary === runB.configurationSummary ? 'Unchanged' : 'Modified',
      changed: runA.configurationSummary !== runB.configurationSummary,
    },
    {
      field: 'Primary Result',
      runAValue: runA.actualResult,
      runBValue: runB.actualResult,
      delta: runA.actualResult === runB.actualResult ? 'Identical' : 'Output Shifted',
      changed: runA.actualResult !== runB.actualResult,
    },
  ];

  const metricKeys = Array.from(new Set([...Object.keys(runA.metrics), ...Object.keys(runB.metrics)]));
  for (const key of metricKeys) {
    const valA = runA.metrics[key];
    const valB = runB.metrics[key];
    const strA = valA !== undefined ? String(valA) : '—';
    const strB = valB !== undefined ? String(valB) : '—';
    let delta = strA === strB ? 'No change' : 'Differs';
    if (typeof valA === 'number' && typeof valB === 'number') {
      const d = valB - valA;
      delta = `${d >= 0 ? '+' : ''}${d.toFixed(4)}`;
    }
    diffs.push({
      field: `Metric · ${key}`,
      runAValue: strA,
      runBValue: strB,
      delta,
      changed: strA !== strB,
    });
  }
  return diffs;
}

export function buildContextualAssistantReply(input: {
  labId: LabId;
  mode: LabLearningMode;
  difficultyLevel: DifficultyLevelNumber;
  snapshot: SimulationSnapshot | null;
  lastError: string | null;
  question: string;
}): string {
  const { labId, mode, difficultyLevel, snapshot, lastError, question } = input;
  const profile = getProgressiveLabProfile(labId);
  const q = question.toLowerCase();

  const snapshotLines = snapshot
    ? Object.entries(snapshot.summaryMetrics)
        .slice(0, 5)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(' · ')
    : 'No live simulator edits captured yet';

  if (lastError && (q.includes('error') || q.includes('bug') || q.includes('fail') || q.includes('why') || q.includes('fix'))) {
    const translated = translateExecutionError(lastError);
    return [
      `Active Context: ${profile.labName} · Mode=${mode} · Level ${difficultyLevel}/7`,
      `[VERIFIED ERROR DIAGNOSTIC] Category: ${translated.category} (${translated.isEnvironmentFailure ? 'Execution Environment Limit' : 'Implementation Issue'})`,
      `• What happened: ${translated.explanation}`,
      `• Guiding Next Step (without giving away final answer): ${translated.remedy}`,
      `• Live Snapshot: ${snapshotLines}`,
    ].join('\n');
  }

  if (q.includes('hint') || q.includes('stuck') || q.includes('what should')) {
    return [
      `[ESTABLISHED REASONING COACH] ${profile.labName} (Mode=${mode}, Level ${difficultyLevel}):`,
      `• Concept Cue: ${profile.guidedExperiment.hints.hint1Concept}`,
      `• Next Reasoning Step: ${profile.guidedExperiment.hints.hint2ReasoningStep}`,
      `• [VERIFIED COMPUTATION STATE]: ${snapshotLines}`,
      `[HYPOTHESIS PROMPT]: Predict how changing a single variable shifts the output before clicking Execute & Compare.`,
    ].join('\n');
  }

  const modeTone =
    mode === 'learn'
      ? '[ESTABLISHED MECHANISM] Start from first principles—follow how inputs transform step-by-step before memorizing symbols.'
      : mode === 'guided'
        ? '[PREDICT-THEN-VERIFY] Write down your numerical prediction first, then measure the signed error delta.'
        : mode === 'engineering'
          ? '[ENGINEERING AUDIT] Check tensor dimensions, boundary biases, and numerical stability assertions in Panel 3.'
          : '[RESEARCH CRITIQUE] Isolate one independent variable, keep seeds fixed, and note confounding factors or limitations.';

  return [
    `Contextual Coach — ${profile.labName} (Mode: ${mode.toUpperCase()}, Difficulty ${difficultyLevel}/7):`,
    modeTone,
    `• Problem Context: ${profile.coreGoal}`,
    `• [VERIFIED LIVE METRICS]: ${snapshotLines}`,
    `• Formula in Focus: ${profile.guidedExperiment.formulaLatex}`,
    `• Immediate Check: ${profile.guidedExperiment.taskInstruction}`,
  ].join('\n');
}

export function createDefaultNotebookEntry(labId: LabId, snapshot: SimulationSnapshot | null): LabNotebookEntry {
  const profile = getProgressiveLabProfile(labId);
  const configText = snapshot
    ? `${snapshot.selectedComponent} | ${Object.entries(snapshot.summaryMetrics).map(([k, v]) => `${k}=${String(v)}`).join(', ')}`
    : `${profile.labName} default parameters`;
  return {
    labId,
    objective: profile.guidedExperiment.objective,
    context: profile.guidedExperiment.contextProblem ?? profile.whyItMatters,
    initialConfig: configText,
    implementation: '',
    prediction: '',
    hypothesis: '',
    parametersChanged: [],
    observations: '',
    numericalResults: '',
    errorsEncountered: '',
    diagnosis: '',
    correctionsAttempted: '',
    conclusions: '',
    limitations: '',
    runs: [],
    updatedAt: new Date().toISOString(),
  };
}

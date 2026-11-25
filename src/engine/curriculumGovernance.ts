import { CURRICULUM_LEVELS, ALL_LESSONS } from '../data/curriculum';
import { ENGINEERING_CHALLENGES } from '../data/challenges';
import {
  AcademyProgressState,
  CapstoneProjectSpec,
  CompetencyCoverageRow,
  CompetencyDomainId,
  CurriculumLevel,
  CurriculumValidationIssue,
  CurriculumValidationReport,
  LabId,
  LessonAuthoringMetadata,
  LessonData,
  RubricLevel,
} from '../types/academy';

export interface CompetencyDomainSpec {
  id: CompetencyDomainId;
  title: string;
  description: string;
  capabilities: string[];
}

export const COMPETENCY_DOMAINS: CompetencyDomainSpec[] = [
  {
    id: 'mathematical',
    title: '1. Mathematical Competence',
    description:
      'Manipulate vectors and matrices, verify tensor dimensions, derive partial derivatives and chain-rule gradients, and reason about entropy and numerical stability.',
    capabilities: [
      'Dot products, norms, and matrix transformations',
      'Tensor shape alignment across layers and batches',
      'Chain-rule derivatives and finite-difference checking',
      'Cross-entropy, KL divergence, and log-sum-exp stability',
    ],
  },
  {
    id: 'computational',
    title: '2. Computational Competence',
    description:
      'Translate mathematical formulations into clean Python/NumPy vectorized code and idiomatic PyTorch nn.Module implementations with parity checks.',
    capabilities: [
      'Modular Python functions and tensor structures',
      'Vectorized NumPy forward/backward arithmetic',
      'PyTorch nn.Module, autograd, and DataLoader parity',
      'Exception debugging and shape mismatch diagnosis',
    ],
  },
  {
    id: 'neural_network',
    title: '3. Neural Network Competence',
    description:
      'Construct artificial neurons, multilayer architectures, activations, loss objectives, backpropagation graphs, and optimizers.',
    capabilities: [
      'Single-neuron hyperplanes and linear separability bounds',
      'Multi-layer depth/width design and parameter counting',
      'Activation derivatives and saturation mitigation',
      'Optimizer dynamics (SGD, Momentum, RMSProp, Adam, AdamW)',
    ],
  },
  {
    id: 'engineering',
    title: '4. Engineering Competence',
    description:
      'Enforce leak-free dataset splits, inject and cure training failures, version models/datasets, and monitor production drift.',
    capabilities: [
      'Leak-free train/validation/test standardization',
      'Inversion failure diagnosis (overfitting, exploding/vanishing gradients)',
      'Deterministic seed locking and checkpointing',
      'PSI covariate drift detection and canary rollback gates',
    ],
  },
  {
    id: 'research',
    title: '5. Research Competence',
    description:
      'Formulate falsifiable hypotheses, execute confound-free single-variable ablations across seeds, and publish evidence-defended reports.',
    capabilities: [
      'Falsifiable hypothesis and null baseline specification',
      'Parameter-matched single-factor ablation design',
      'Multi-seed statistical variance and effect-size analysis',
      'Confound identification and limitation reporting',
    ],
  },
  {
    id: 'systems',
    title: '6. Systems Competence',
    description:
      'Analyze FLOPs, MACs, weight/activation VRAM footprints, quantization, pruning, LoRA PEFT, and inference serving under millisecond SLAs.',
    capabilities: [
      'FLOPs, MACs, and arithmetic intensity estimation',
      'Weight vs activation VRAM budgeting across precisions',
      'Quantization (FP16/INT8/INT4), pruning, and LoRA adapters',
      'Latency-constrained inference architecture selection',
    ],
  },
];

export const COMPETENCE_RUBRIC_LEVELS: Array<{
  numeric: 1 | 2 | 3 | 4;
  label: RubricLevel;
  summary: string;
  evidenceRequirement: string;
}> = [
  {
    numeric: 1,
    label: 'Level 1: Emerging',
    summary: 'Recognizes concepts and completes guided operations with substantial scaffolding.',
    evidenceRequirement: 'Initial lesson inspection or guided simulation run.',
  },
  {
    numeric: 2,
    label: 'Level 2: Developing',
    summary: 'Applies concepts to familiar problems with limited assistance.',
    evidenceRequirement: 'Either practical simulation verification OR >= 80% assessment score.',
  },
  {
    numeric: 3,
    label: 'Level 3: Competent',
    summary: 'Independently implements, tests, and explains the concept in expected contexts.',
    evidenceRequirement:
      'Multi-evidence threshold: verified practical lab execution AND >= 80% assessment mastery.',
  },
  {
    numeric: 4,
    label: 'Level 4: Advanced',
    summary:
      'Handles unfamiliar contexts, diagnoses complex failures, evaluates trade-offs, and justifies decisions using quantitative evidence.',
    evidenceRequirement:
      'Mastered modules PLUS independent engineering challenge or defended research dossier.',
  },
];

export const CAPSTONE_PROJECTS: CapstoneProjectSpec[] = [
  {
    id: 'cap-beginner-neuron-gate',
    category: 'Beginner Implementation',
    title: 'Vectorized Perceptron & Multi-Gate Decision Boundary System',
    problemContext:
      'Autonomous sensor voting requires an interpretable threshold unit implemented both numerically from scratch and in PyTorch, proving where linear hyperplanes succeed (AND/OR) and mathematically why XOR requires hidden composition.',
    stakeholders: 'Foundational ML Learners & Embedded Sensor Designers',
    requirements: [
      'Implement z = w^T x + b and Sigmoid/Step activation in pure Python/NumPy without deep learning frameworks.',
      'Derive and plot the linear decision boundary w1*x1 + w2*x2 + b = 0 for AND, OR, and failure on XOR.',
      'Extend to a 2-layer 2->3->1 MLP in PyTorch that resolves XOR above 95% validation accuracy.',
    ],
    constraints: [
      'Total MLP parameter count must remain <= 20 trainable parameters.',
      'Numerical hand calculation for at least 2 input corners must match NumPy/PyTorch outputs within 1e-6.',
    ],
    dataset: '4-corner Boolean truth tables + noisy XOR quadrant samples (seed=42)',
    baseline: 'Single linear perceptron (capped at 75% XOR accuracy by linear inseparability)',
    modelStrategy: 'Manual weight calibration for linear gates; 1 hidden Tanh layer for XOR composition',
    evaluationPlan:
      'Verify truth-table probabilities, inspect hidden neuron coordinate warping, and check parameter parity.',
    deliverables: [
      'From-scratch NumPy neuron & MLP module',
      'PyTorch nn.Sequential parity script',
      'Written proof explaining why single-layer linear cuts fail XOR',
    ],
    acceptanceCriteria: [
      'AND/OR gates satisfy > 0.80 true / < 0.20 false margins.',
      '2-layer MLP achieves >= 95% XOR accuracy with <= 20 parameters.',
      'Manual worked example matches computational output.',
    ],
    competencyDomains: ['mathematical', 'computational', 'neural_network'],
    recommendedLab: 'network-builder',
  },
  {
    id: 'cap-intermediate-mlp-diagnostic',
    category: 'Intermediate Model Development',
    title: 'Gradient-Verified Classifier & Failure-Mode Postmortem',
    problemContext:
      'A non-linear classification pipeline is failing in production due to silent vanishing Sigmoid gradients, data standardization leakage, and high-variance memorization.',
    stakeholders: 'Applied ML Engineers & Model Reviewers',
    requirements: [
      'Implement manual backpropagation and pass finite-difference gradient checking (< 1e-4 relative error).',
      'Benchmark SGD, Momentum, and AdamW on an anisotropic loss landscape under identical seeds.',
      'Deliberately reproduce overfitting and vanishing gradients, log diagnostic metrics, and cure both.',
    ],
    constraints: [
      'Standardization statistics (mean, std) must be computed strictly on the training split.',
      'Cured model must maintain train-validation accuracy gap <= 6%.',
    ],
    dataset: 'Moons & Concentric Circles (80/20 stratified train/validation split)',
    baseline: 'Unregularized 6-layer Sigmoid MLP trained with SGD (vanishing L1 gradient norms)',
    modelStrategy: 'Tanh/LeakyReLU activations + Xavier/He initialization + AdamW decoupled weight decay',
    evaluationPlan:
      'Compare gradient norm survival across layers, finite-difference error, and generalization gap.',
    deliverables: [
      'Gradient-checked backward pass implementation',
      'Failure-injection & recovery diagnostic log',
      'Leak-free train/validation standardization verification',
    ],
    acceptanceCriteria: [
      'Finite-difference check passes with max error < 1e-4.',
      'Validation accuracy >= 90% with generalization gap <= 6%.',
      'Postmortem cites measured gradient norms and loss curves.',
    ],
    competencyDomains: ['neural_network', 'engineering', 'mathematical'],
    recommendedLab: 'training-failure',
  },
  {
    id: 'cap-advanced-edge-mlops',
    category: 'Advanced Engineering',
    title: 'Latency-Budgeted Quantized Serving & PSI Drift Gate',
    problemContext:
      'An edge computer-vision and sequence service violates its 20ms p99 inference SLA in FP32 and suffers silent accuracy decay when camera lighting drifts.',
    stakeholders: 'ML Systems Engineers & Production SRE Teams',
    requirements: [
      'Profile layer-by-layer FLOPs, parameter memory, and activation VRAM across FP32, FP16, INT8, and INT4.',
      'Reduce estimated latency below 20ms using quantization, structured pruning, or LoRA rank adaptation.',
      'Configure a 5-bin Population Stability Index (PSI) canary gate that halts rollout when PSI > 0.25.',
    ],
    constraints: [
      'Latency must stay <= 20.0 ms with at least 8 active layers preserved.',
      'Rollback decision must execute automatically without manual threshold overrides.',
    ],
    dataset: 'Edge telemetry & binned feature distributions (baseline vs drifted canary streams)',
    baseline: 'Uncompressed 12-layer FP32 serving pipeline (> 50ms latency, zero drift monitoring)',
    modelStrategy: 'INT8/INT4 weight quantization + structured pruning + automated PSI canary rollback',
    evaluationPlan:
      'Measure VRAM footprint reduction, estimated inference latency, and PSI alarm trigger fidelity.',
    deliverables: [
      'Precision & memory trade-off profile table',
      'Quantized/LoRA configuration hitting < 20ms SLA',
      'Automated PSI drift & canary rollback verification record',
    ],
    acceptanceCriteria: [
      'Estimated latency <= 20.0 ms while retaining >= 8 active layers.',
      'VRAM reduction >= 3x vs FP32 baseline.',
      'Canary traffic rolls back to 0% whenever PSI > 0.250.',
    ],
    competencyDomains: ['systems', 'engineering', 'computational'],
    recommendedLab: 'systems-mlops',
  },
  {
    id: 'cap-research-ablation',
    category: 'Research Capstone',
    title: 'Confound-Free Multi-Seed Architecture & Optimizer Ablation',
    problemContext:
      'Claiming a new architecture or optimizer outperforms a baseline is invalid if parameter counts, seeds, or learning rates are confounded. Conduct a reproducible investigation isolating causal factors.',
    stakeholders: 'AI Researchers & Technical Review Committees',
    requirements: [
      'Formulate a falsifiable hypothesis and null baseline before running experiments.',
      'Hold parameter count parity near 1.00x across baseline and single-factor variants.',
      'Execute across >= 3 fixed random seeds and evaluate mean delta, variance, and limitations.',
    ],
    constraints: [
      'Change strictly one experimental factor per ablation arm.',
      'Capstone is evaluated on methodology, confound control, and evidence defense—not raw accuracy alone.',
    ],
    dataset: 'Nonlinear Spiral & Sequence Benchmarks across paired random seeds [42, 43, 44]',
    baseline: 'Capacity-matched Sigmoid + SGD control architecture',
    modelStrategy: 'Single-factor isolation arms (Activation only, Optimizer only, Combined factorial)',
    evaluationPlan:
      'Compute paired multi-seed validation deltas, parameter parity ratio, and conclusion defense rigor score.',
    deliverables: [
      'Registered research hypothesis and experimental protocol',
      'Multi-seed paired comparison table',
      'Published Research Dossier entry with explicit limitations',
    ],
    acceptanceCriteria: [
      'Parameter parity ratio remains between 0.90x and 1.10x.',
      'At least 3 paired seeds evaluated with mean +/- std reported.',
      'Conclusion defense achieves >= 80% rigor score citing measured evidence.',
    ],
    competencyDomains: ['research', 'mathematical', 'neural_network'],
    recommendedLab: 'research-lab',
  },
];

const DEFAULT_REFLECTION_PROMPTS = [
  'What changed in your mental model of this mechanism after inspecting live calculations?',
  'Which simplifying assumptions (linearity, independence, fixed distribution, capacity) were critical?',
  'What specific failure mode did you observe or inject, and what internal signal revealed it?',
  'What quantitative evidence (gradient error, loss curve, latency, PSI) supports your conclusion?',
  'What edge case, scaling boundary, or hypothesis remains uncertain and warrants further testing?',
];

export const LESSON_AUTHORING_SPECS: Record<string, LessonAuthoringMetadata> = {
  'l0-foundations': {
    lessonId: 'l0-foundations',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-0',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Beginner',
    conceptRefs: ['ai-ml-dl-taxonomy', 'rule-based-vs-learned', 'loss-objective'],
    requiredPrerequisites: [],
    recommendedPrerequisites: [],
    supportingConcepts: ['Parameterized Functions', 'Supervised vs Unsupervised Learning'],
    crossDomainDependencies: ['software:deterministic_rules <-> ml:statistical_approximation'],
    competencyTargets: ['neural_network', 'engineering'],
    learningObjectives: [
      {
        id: 'obj-l0-1',
        category: 'conceptual',
        action:
          'Distinguish rule-based software, classical ML, and deep neural networks using explicit parameter count and input dimensionality criteria.',
        evidenceTarget: 'Section 3 Concept Explanation + Quiz q0-1',
        competencyDomain: 'neural_network',
      },
      {
        id: 'obj-l0-2',
        category: 'diagnostic',
        action:
          'Evaluate four real-world problem archetypes to determine when neural networks are appropriate versus brittle or wasteful.',
        evidenceTarget: 'Ecosystem Lab exercise ex-l0-ecosystem + Quiz q0-2',
        competencyDomain: 'engineering',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l1-linalg-calc': {
    lessonId: 'l1-linalg-calc',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-1',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Foundational',
    conceptRefs: ['dot-product', 'matrix-transform', 'partial-derivative', 'cross-entropy'],
    requiredPrerequisites: [],
    recommendedPrerequisites: ['l0-foundations'],
    supportingConcepts: ['Vector Norms', 'Cosine Similarity', 'Logarithms in Bits'],
    crossDomainDependencies: ['math:linear_algebra <-> nn:layer_projections', 'math:information_theory <-> ml:classification_loss'],
    competencyTargets: ['mathematical', 'computational'],
    learningObjectives: [
      {
        id: 'obj-l1-1',
        category: 'mathematical',
        action:
          'Compute vector dot products, cosine alignment, 2x2 matrix transforms, and Shannon/cross-entropy values by hand and verify in NumPy.',
        evidenceTarget: 'Math Lab ex-l1-math + Worked Example + Quiz q1-1, q1-2',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l1-2',
        category: 'computational',
        action:
          'Compare vectorized NumPy matrix operations against PyTorch autograd partial derivatives on identical numerical inputs.',
        evidenceTarget: 'Tab 03 NumPy vs PyTorch comparison + Math Lab',
        competencyDomain: 'computational',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l2-neuron': {
    lessonId: 'l2-neuron',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-2',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Foundational',
    conceptRefs: ['artificial-neuron', 'synaptic-weight', 'bias-term', 'linear-separability'],
    requiredPrerequisites: [],
    recommendedPrerequisites: ['l1-linalg-calc'],
    supportingConcepts: ['Dot Product Hyperplane', 'Threshold Shift'],
    crossDomainDependencies: ['math:hyperplane_geometry <-> nn:single_neuron_decision_boundary'],
    competencyTargets: ['neural_network', 'mathematical'],
    learningObjectives: [
      {
        id: 'obj-l2-1',
        category: 'mathematical',
        action:
          'Calculate pre-activation logit z = w·x + b and post-activation output a = f(z) for a 2-input artificial neuron.',
        evidenceTarget: 'Worked Example + Neuron Lab + Quiz q2-1, q2-2',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l2-2',
        category: 'engineering',
        action:
          'Calibrate weights and bias manually to implement a valid binary AND gate and prove why XOR cannot be solved by one hyperplane.',
        evidenceTarget: 'Practical Exercise ex-l2-and-gate (neuron-and-gate)',
        competencyDomain: 'neural_network',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l3-mlp-arch': {
    lessonId: 'l3-mlp-arch',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-3',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Foundational',
    conceptRefs: ['mlp-architecture', 'hidden-representation', 'parameter-count', 'shape-compatibility'],
    requiredPrerequisites: ['l2-neuron'],
    recommendedPrerequisites: ['l1-linalg-calc'],
    supportingConcepts: ['Matrix Dimensions (out x in)', 'Universal Approximation'],
    crossDomainDependencies: ['cs:directed_acyclic_graph <-> nn:layered_composition'],
    competencyTargets: ['neural_network', 'mathematical', 'computational'],
    learningObjectives: [
      {
        id: 'obj-l3-1',
        category: 'mathematical',
        action:
          'Calculate exact weight matrix shapes (n_l x n_{l-1}) and total trainable parameters across multi-layer dense architectures.',
        evidenceTarget: 'Worked Example [2,4,3,1] + Quiz q3-1',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l3-2',
        category: 'engineering',
        action:
          'Construct a hidden-layer MLP in the Network Builder that separates nonlinear XOR data above 90% validation accuracy.',
        evidenceTarget: 'Practical Exercise ex-l3-xor (mlp-xor-solve) + Quiz q3-2',
        competencyDomain: 'neural_network',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l4-activations': {
    lessonId: 'l4-activations',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-4',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Foundational',
    conceptRefs: ['nonlinear-activation', 'sigmoid-saturation', 'relu-dead-zone', 'gelu'],
    requiredPrerequisites: ['l3-mlp-arch'],
    recommendedPrerequisites: ['l1-linalg-calc'],
    supportingConcepts: ['Derivative Magnitude <= 0.25', 'Gradient Attenuation Product'],
    crossDomainDependencies: ['math:piecewise_differentiation <-> nn:deep_gradient_survival'],
    competencyTargets: ['neural_network', 'mathematical'],
    learningObjectives: [
      {
        id: 'obj-l4-1',
        category: 'mathematical',
        action:
          'Compute activation outputs and exact derivatives f\'(z) for Sigmoid, Tanh, ReLU, Leaky ReLU, and GELU across positive and saturated regimes.',
        evidenceTarget: 'Worked Example 6-Layer Survival + Quiz q4-1',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l4-2',
        category: 'diagnostic',
        action:
          'Diagnose Sigmoid saturation collapse and Dead ReLU units by inspecting gradient attenuation across multi-layer sweeps.',
        evidenceTarget: 'Activation Lab ex-l4-act + Quiz q4-2',
        competencyDomain: 'neural_network',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l5-forward': {
    lessonId: 'l5-forward',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-5',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Intermediate',
    conceptRefs: ['forward-propagation', 'pre-activation-cache', 'batch-broadcasting'],
    requiredPrerequisites: ['l3-mlp-arch', 'l4-activations'],
    recommendedPrerequisites: ['l1-linalg-calc'],
    supportingConcepts: ['Row-Major Batch Matrix Multiplication', 'Log-Sum-Exp Stability'],
    crossDomainDependencies: ['systems:blas_vectorization <-> nn:batched_forward_pass'],
    competencyTargets: ['neural_network', 'computational'],
    learningObjectives: [
      {
        id: 'obj-l5-1',
        category: 'mathematical',
        action:
          'Trace Z[l] = W[l]A[l-1] + b[l] and A[l] = f(Z[l]) step-by-step for multi-layer networks and predict output tensor shapes for batch size B.',
        evidenceTarget: 'Worked Example + Quiz q5-1',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l5-2',
        category: 'computational',
        action:
          'Inspect cached intermediate pre-activations Z[l] and activations A[l] in both the Forward Propagation Lab and vectorized NumPy code.',
        evidenceTarget: 'Practical Exercise ex-l5-fwd + Tab 03 NumPy implementation',
        competencyDomain: 'computational',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l6-losses': {
    lessonId: 'l6-losses',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-6',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Intermediate',
    conceptRefs: ['mse-loss', 'binary-cross-entropy', 'huber-loss', 'maximum-likelihood'],
    requiredPrerequisites: ['l5-forward'],
    recommendedPrerequisites: ['l1-linalg-calc'],
    supportingConcepts: ['Log(0) Epsilon Clamping', 'Outlier Gradient Bounding'],
    crossDomainDependencies: ['stats:maximum_likelihood <-> nn:cross_entropy_objective'],
    competencyTargets: ['mathematical', 'neural_network'],
    learningObjectives: [
      {
        id: 'obj-l6-1',
        category: 'mathematical',
        action:
          'Compute MSE, BCE, and Huber loss values and derivatives dL/dy_hat for confident errors and extreme outliers.',
        evidenceTarget: 'Worked Example + Loss Lab ex-l6-loss',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l6-2',
        category: 'engineering',
        action:
          'Select numerically stable WithLogits objectives and diagnose why MSE paired with Sigmoid stalls under confident misclassification.',
        evidenceTarget: 'Failure Analysis + Quiz q6-1',
        competencyDomain: 'neural_network',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l7-backprop': {
    lessonId: 'l7-backprop',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-7',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Intermediate',
    conceptRefs: ['backpropagation', 'chain-rule', 'finite-difference-check', 'symmetry-trap'],
    requiredPrerequisites: ['l5-forward', 'l6-losses'],
    recommendedPrerequisites: ['l1-linalg-calc'],
    supportingConcepts: ['Upstream vs Local Gradients', 'Reverse-Mode AD'],
    crossDomainDependencies: ['math:chain_rule <-> cs:reverse_mode_autodiff <-> nn:credit_assignment'],
    competencyTargets: ['mathematical', 'neural_network', 'computational'],
    learningObjectives: [
      {
        id: 'obj-l7-1',
        category: 'mathematical',
        action:
          'Derive and compute exact weight and bias gradients dL/dW and dL/db using reverse-mode chain rule multiplication across layers.',
        evidenceTarget: 'Worked Example Chain Rule Trace + Quiz q7-1',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l7-2',
        category: 'diagnostic',
        action:
          'Validate analytical backpropagation gradients against centered finite differences within < 1e-4 tolerance and execute a loss-reducing weight update.',
        evidenceTarget: 'Backprop Lab ex-l7-backprop (backprop-step-reduce) + Quiz q7-2',
        competencyDomain: 'neural_network',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l8-optimizers': {
    lessonId: 'l8-optimizers',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-8',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Intermediate',
    conceptRefs: ['sgd', 'momentum', 'adam', 'adamw-weight-decay'],
    requiredPrerequisites: ['l7-backprop'],
    recommendedPrerequisites: [],
    supportingConcepts: ['Anisotropic Curvature', 'Bias Correction'],
    crossDomainDependencies: ['math:nonconvex_optimization <-> nn:adaptive_moment_estimation'],
    competencyTargets: ['neural_network', 'mathematical'],
    learningObjectives: [
      {
        id: 'obj-l8-1',
        category: 'optimization',
        action:
          'Compare SGD, Momentum, RMSProp, Adam, and AdamW trajectories on an ill-conditioned ravine and converge below 0.05 loss without oscillation.',
        evidenceTarget: 'Optimizer Playground ex-l8-opt (optimizer-converge)',
        competencyDomain: 'neural_network',
      },
      {
        id: 'obj-l8-2',
        category: 'mathematical',
        action:
          'Explain why AdamW decouples weight decay from the adaptive second-moment denominator sqrt(v_t).',
        evidenceTarget: 'Equation Section + Quiz q8-1',
        competencyDomain: 'mathematical',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l9-training': {
    lessonId: 'l9-training',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-9',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Intermediate',
    conceptRefs: ['train-val-test-split', 'leak-free-standardization', 'mini-batch-epoch'],
    requiredPrerequisites: ['l8-optimizers'],
    recommendedPrerequisites: [],
    supportingConcepts: ['Deterministic Random Seeds', 'Best-Validation Checkpointing'],
    crossDomainDependencies: ['stats:out_of_sample_validation <-> engineering:reproducible_training_loops'],
    competencyTargets: ['engineering', 'computational'],
    learningObjectives: [
      {
        id: 'obj-l9-1',
        category: 'engineering',
        action:
          'Compute exact iterations per epoch for mini-batch size B and implement leak-free feature standardization using strictly training statistics.',
        evidenceTarget: 'Worked Example + Scratch Python + Quiz q9-1',
        competencyDomain: 'engineering',
      },
      {
        id: 'obj-l9-2',
        category: 'computational',
        action:
          'Execute a controlled multi-epoch training loop monitoring synchronized training and validation loss curves.',
        evidenceTarget: 'Training & Failure Lab ex-l9-train',
        competencyDomain: 'computational',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l10-failures': {
    lessonId: 'l10-failures',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-10',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Advanced',
    conceptRefs: ['overfitting-gap', 'vanishing-exploding-gradients', 'l2-regularization'],
    requiredPrerequisites: ['l9-training'],
    recommendedPrerequisites: ['l4-activations', 'l7-backprop'],
    supportingConcepts: ['Bias-Variance Trade-off', 'Gradient Norm Clipping'],
    crossDomainDependencies: ['stats:bias_variance <-> nn:capacity_regularization'],
    competencyTargets: ['engineering', 'neural_network'],
    learningObjectives: [
      {
        id: 'obj-l10-1',
        category: 'diagnostic',
        action:
          'Distinguish optimization failures (vanishing/exploding gradients) from generalization failures (train-val divergence) using internal gradient norms and loss curves.',
        evidenceTarget: 'Worked Example + Quiz q10-1',
        competencyDomain: 'engineering',
      },
      {
        id: 'obj-l10-2',
        category: 'optimization',
        action:
          'Inject deliberate training failures in the Failure Lab and apply L2 weight decay, activation fixes, and clipping to restore generalization.',
        evidenceTarget: 'Failure Lab ex-l10-failure + Failure Analysis section',
        competencyDomain: 'neural_network',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l11-cnn': {
    lessonId: 'l11-cnn',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-11',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Advanced',
    conceptRefs: ['convolution-2d', 'stride-padding', 'receptive-field', 'max-pooling'],
    requiredPrerequisites: ['l5-forward'],
    recommendedPrerequisites: ['l10-failures'],
    supportingConcepts: ['Translation Equivariance', 'Weight Sharing'],
    crossDomainDependencies: ['signal_processing:spatial_filtering <-> nn:convolutional_inductive_bias'],
    competencyTargets: ['neural_network', 'mathematical'],
    learningObjectives: [
      {
        id: 'obj-l11-1',
        category: 'mathematical',
        action:
          'Calculate output spatial dimensions floor((H + 2P - K)/S) + 1 and exact patch receptive-field dot products for 2D kernels.',
        evidenceTarget: 'Worked Example + CNN Lab ex-l11-cnn + Quiz q11-1',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l11-2',
        category: 'engineering',
        action:
          'Diagnose spatial resolution collapse and apply padding/stride configurations that preserve edge features across stacked convolutions.',
        evidenceTarget: 'CNN Lab interactive inspection + Failure Analysis',
        competencyDomain: 'neural_network',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l11-rnn-transformer': {
    lessonId: 'l11-rnn-transformer',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-11',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Advanced',
    conceptRefs: ['recurrent-hidden-state', 'scaled-dot-product-attention', 'causal-masking'],
    requiredPrerequisites: ['l5-forward'],
    recommendedPrerequisites: ['l10-failures'],
    supportingConcepts: ['Positional Encoding', 'FlashAttention Memory Scaling'],
    crossDomainDependencies: ['math:softmax_variance <-> systems:parallel_sequence_attention'],
    competencyTargets: ['neural_network', 'mathematical', 'systems'],
    learningObjectives: [
      {
        id: 'obj-l11-3',
        category: 'mathematical',
        action:
          'Compute scaled dot-product attention scores QK^T / sqrt(d_k) and verify why 1/sqrt(d_k) prevents softmax saturation.',
        evidenceTarget: 'Worked Example + Quiz q11-2',
        competencyDomain: 'mathematical',
      },
      {
        id: 'obj-l11-4',
        category: 'engineering',
        action:
          'Verify causal masking behavior across token rows in the Transformer Attention Lab so future tokens receive exact zero probability weight.',
        evidenceTarget: 'Transformer Lab ex-l11-attn (attention-causal-mask)',
        competencyDomain: 'neural_network',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l12-python': {
    lessonId: 'l12-python',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-12',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Advanced',
    conceptRefs: ['numpy-scratch-mlp', 'pytorch-nn-module', 'autograd-zero-grad'],
    requiredPrerequisites: ['l7-backprop', 'l9-training'],
    recommendedPrerequisites: ['l11-cnn', 'l11-rnn-transformer'],
    supportingConcepts: ['Isolated Worker Execution', 'Gradient Accumulation Bug'],
    crossDomainDependencies: ['software:modular_oop <-> ml:pytorch_autograd_parity'],
    competencyTargets: ['computational', 'engineering'],
    learningObjectives: [
      {
        id: 'obj-l12-1',
        category: 'computational',
        action:
          'Translate a vectorized NumPy neural network into an equivalent PyTorch nn.Module training loop and verify numerical parity.',
        evidenceTarget: 'Tab 03 Scratch vs PyTorch + Python Lab ex-l12-python',
        competencyDomain: 'computational',
      },
      {
        id: 'obj-l12-2',
        category: 'diagnostic',
        action:
          'Identify and fix gradient accumulation and device mismatch bugs caused by missing zero_grad() or in-place leaf operations.',
        evidenceTarget: 'Failure Analysis + Quiz q12-1',
        competencyDomain: 'engineering',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l13-systems': {
    lessonId: 'l13-systems',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-13',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Advanced',
    conceptRefs: ['flops-macs', 'vram-footprint', 'quantization-int8-int4', 'lora-peft'],
    requiredPrerequisites: ['l12-python'],
    recommendedPrerequisites: ['l3-mlp-arch'],
    supportingConcepts: ['Arithmetic Intensity', 'Activation Checkpointing'],
    crossDomainDependencies: ['hardware:memory_bandwidth <-> ml:precision_quantization'],
    competencyTargets: ['systems', 'engineering'],
    learningObjectives: [
      {
        id: 'obj-l13-1',
        category: 'mathematical',
        action:
          'Compute exact weight memory, optimizer VRAM, and LoRA adapter parameter savings across FP32, FP16, INT8, and INT4 precisions.',
        evidenceTarget: 'Worked Example + Quiz q13-1',
        competencyDomain: 'systems',
      },
      {
        id: 'obj-l13-2',
        category: 'optimization',
        action:
          'Optimize a multi-layer model in the Systems Lab using quantization, pruning, or LoRA rank reduction to meet a <= 20ms latency budget.',
        evidenceTarget: 'Systems Lab ex-l13-budget (systems-latency-budget)',
        competencyDomain: 'systems',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l14-mlops': {
    lessonId: 'l14-mlops',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-14',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Advanced',
    conceptRefs: ['model-serving-api', 'psi-data-drift', 'concept-drift', 'canary-rollback'],
    requiredPrerequisites: ['l13-systems'],
    recommendedPrerequisites: ['l9-training'],
    supportingConcepts: ['Training-Serving Skew', 'Artifact Versioning'],
    crossDomainDependencies: ['stats:distribution_shift <-> ops:automated_canary_rollback'],
    competencyTargets: ['engineering', 'systems'],
    learningObjectives: [
      {
        id: 'obj-l14-1',
        category: 'mathematical',
        action:
          'Compute Population Stability Index (PSI) between baseline and live feature histograms and distinguish covariate drift from concept drift.',
        evidenceTarget: 'Worked Example + Quiz q14-1',
        competencyDomain: 'engineering',
      },
      {
        id: 'obj-l14-2',
        category: 'engineering',
        action:
          'Simulate production distribution shift in the MLOps Drift Lab and validate automated canary rollback gating when PSI > 0.25.',
        evidenceTarget: 'Systems & MLOps Lab ex-l14-mlops',
        competencyDomain: 'systems',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
  'l15-research': {
    lessonId: 'l15-research',
    courseId: 'neural-network-engineering-academy',
    moduleId: 'level-15',
    version: '1.3.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'VERIFIED',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Research',
    conceptRefs: ['falsifiable-hypothesis', 'single-factor-ablation', 'parameter-parity', 'multi-seed-eval'],
    requiredPrerequisites: ['l10-failures', 'l12-python'],
    recommendedPrerequisites: ['l14-mlops'],
    supportingConcepts: ['Confound Isolation', 'Effect Size & Variance Reporting'],
    crossDomainDependencies: ['science:experimental_design <-> ml:reproducible_ablations'],
    competencyTargets: ['research', 'mathematical'],
    learningObjectives: [
      {
        id: 'obj-l15-1',
        category: 'research',
        action:
          'Formulate a falsifiable hypothesis and execute a parameter-matched, multi-seed single-factor ablation comparing baseline and variant runs.',
        evidenceTarget: 'Research Lab ex-l15-research + Quiz q15-1',
        competencyDomain: 'research',
      },
      {
        id: 'obj-l15-2',
        category: 'research',
        action:
          'Synthesize quantitative deltas, confound checks, and explicit experimental limitations into a defended Research Dossier report.',
        evidenceTarget: 'Tab 05 Conclusion Defense + Research Dossier',
        competencyDomain: 'research',
      },
    ],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  },
};

export function getLessonAuthoringMetadata(lessonId: string): LessonAuthoringMetadata {
  const found = LESSON_AUTHORING_SPECS[lessonId];
  if (found) return found;
  return {
    lessonId,
    courseId: 'neural-network-engineering-academy',
    moduleId: 'custom',
    version: '1.0.0',
    author: 'NNEA Curriculum Engineering Team',
    reviewStatus: 'DRAFT',
    reviewedAt: '2026-11-23',
    difficultyTier: 'Foundational',
    conceptRefs: [],
    requiredPrerequisites: [],
    recommendedPrerequisites: [],
    supportingConcepts: [],
    crossDomainDependencies: [],
    competencyTargets: ['neural_network'],
    learningObjectives: [],
    reflectionPrompts: DEFAULT_REFLECTION_PROMPTS,
  };
}

const VAGUE_OBJECTIVE_PREFIXES = ['understand ', 'learn ', 'know ', 'become familiar '];

/**
 * Automated Curriculum Dependency & Authoring Quality Validator (Document 13 §6.5 & §15.1).
 * Detects circular prerequisites, missing concepts/metadata, vague/missing objectives,
 * missing failure analyses, and competency domains lacking evidence paths.
 */
export function validateCurriculumGovernance(
  levels: CurriculumLevel[] = CURRICULUM_LEVELS,
  challenges = ENGINEERING_CHALLENGES,
  options?: {
    metadataMap?: Record<string, LessonAuthoringMetadata>;
    extraLevelEdges?: Array<{ levelNumber: number; prereqLevelNumber: number }>;
  }
): CurriculumValidationReport {
  const issues: CurriculumValidationIssue[] = [];
  const metaMap = options?.metadataMap ?? LESSON_AUTHORING_SPECS;

  const levelMap = new Map<number, CurriculumLevel>();
  const adjacency = new Map<number, number[]>();
  for (const lvl of levels) {
    levelMap.set(lvl.levelNumber, lvl);
    adjacency.set(lvl.levelNumber, [...lvl.prerequisites]);
  }
  if (options?.extraLevelEdges) {
    for (const edge of options.extraLevelEdges) {
      const existing = adjacency.get(edge.levelNumber) ?? [];
      existing.push(edge.prereqLevelNumber);
      adjacency.set(edge.levelNumber, existing);
    }
  }

  // 1. Detect missing referenced prerequisites
  for (const [lvlNum, prereqs] of adjacency.entries()) {
    for (const p of prereqs) {
      if (!levelMap.has(p)) {
        issues.push({
          severity: 'ERROR',
          code: 'MISSING_CONCEPT',
          targetId: `level-${lvlNum}`,
          message: `Level ${lvlNum} references non-existent prerequisite level ${p}.`,
        });
      }
    }
  }

  // 2. Detect circular prerequisites via 3-color DFS
  const color = new Map<number, 0 | 1 | 2>();
  const circularNodes = new Set<number>();
  const visit = (node: number) => {
    color.set(node, 1);
    for (const next of adjacency.get(node) ?? []) {
      const c = color.get(next) ?? 0;
      if (c === 1) {
        circularNodes.add(node);
        circularNodes.add(next);
        issues.push({
          severity: 'ERROR',
          code: 'CIRCULAR_PREREQUISITE',
          targetId: `level-${node}`,
          message: `Circular prerequisite detected involving Level ${node} -> Level ${next}.`,
        });
      } else if (c === 0 && levelMap.has(next)) {
        visit(next);
      }
    }
    color.set(node, 2);
  };
  for (const lvl of levels) {
    if ((color.get(lvl.levelNumber) ?? 0) === 0) {
      visit(lvl.levelNumber);
    }
  }

  // 3. Validate every lesson against §15.1 quality checklist & §7 measurable objectives
  const allLessons: LessonData[] = levels.flatMap((l) => l.lessons);
  let totalObjectives = 0;
  let lessonsWithMeasurableObjectives = 0;
  let lessonsWithFailureAnalysis = 0;
  const domainLessonMap = new Map<CompetencyDomainId, number>();

  for (const lesson of allLessons) {
    const meta = metaMap[lesson.id];
    if (!meta) {
      issues.push({
        severity: 'ERROR',
        code: 'MISSING_PREREQUISITE_METADATA',
        targetId: lesson.id,
        message: `Lesson ${lesson.id} is missing authoring metadata and prerequisite distinctions.`,
      });
      continue;
    }

    if (meta.learningObjectives.length === 0) {
      issues.push({
        severity: 'ERROR',
        code: 'MISSING_OBJECTIVES',
        targetId: lesson.id,
        message: `Lesson ${lesson.id} defines zero measurable learning objectives.`,
      });
    } else {
      let hasVague = false;
      for (const obj of meta.learningObjectives) {
        totalObjectives += 1;
        const lower = obj.action.trim().toLowerCase();
        if (VAGUE_OBJECTIVE_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
          hasVague = true;
          issues.push({
            severity: 'ERROR',
            code: 'VAGUE_OBJECTIVE',
            targetId: obj.id,
            message: `Objective ${obj.id} in ${lesson.id} uses unmeasurable wording: "${obj.action}".`,
          });
        }
        domainLessonMap.set(obj.competencyDomain, (domainLessonMap.get(obj.competencyDomain) ?? 0) + 1);
      }
      if (!hasVague) {
        lessonsWithMeasurableObjectives += 1;
      }
    }

    if (!lesson.symbols || lesson.symbols.length === 0) {
      issues.push({
        severity: 'WARNING',
        code: 'MISSING_SYMBOLS',
        targetId: lesson.id,
        message: `Lesson ${lesson.id} has no mathematical symbol definitions.`,
      });
    }

    if (!lesson.failureAnalysis || lesson.failureAnalysis.length === 0) {
      issues.push({
        severity: 'ERROR',
        code: 'MISSING_FAILURE_ANALYSIS',
        targetId: lesson.id,
        message: `Lesson ${lesson.id} omits inversion/failure analysis.`,
      });
    } else {
      lessonsWithFailureAnalysis += 1;
    }

    if (lesson.quiz.length > 0 && meta.learningObjectives.length === 0) {
      issues.push({
        severity: 'ERROR',
        code: 'ASSESSMENT_WITHOUT_OBJECTIVE',
        targetId: lesson.id,
        message: `Lesson ${lesson.id} contains quiz assessments without linked learning objectives.`,
      });
    }
  }

  // 4. Verify all 6 competency domains have lessons, challenges, and capstone evidence paths
  for (const domain of COMPETENCY_DOMAINS) {
    const objCount = domainLessonMap.get(domain.id) ?? 0;
    const hasCapstone = CAPSTONE_PROJECTS.some((cap) => cap.competencyDomains.includes(domain.id));
    if (objCount === 0 || !hasCapstone || challenges.length === 0) {
      issues.push({
        severity: 'ERROR',
        code: 'COMPETENCY_WITHOUT_EVIDENCE',
        targetId: domain.id,
        message: `Competency domain ${domain.id} lacks full lesson/assessment/capstone coverage.`,
      });
    }
  }

  const lessonCount = allLessons.length || 1;
  const errorCount = issues.filter((i) => i.severity === 'ERROR').length;

  return {
    valid: errorCount === 0,
    checkedAt: new Date().toISOString(),
    totalLevels: levels.length,
    totalLessons: allLessons.length,
    totalObjectives,
    measurableObjectivesPct: Math.round((lessonsWithMeasurableObjectives / lessonCount) * 100),
    failureAnalysisCoveragePct: Math.round((lessonsWithFailureAnalysis / lessonCount) * 100),
    circularPrerequisiteCount: circularNodes.size,
    issues,
  };
}

function mapChallengeToDomains(challengeId: string): CompetencyDomainId[] {
  if (challengeId.includes('neuron')) return ['mathematical', 'neural_network'];
  if (challengeId.includes('xor')) return ['neural_network', 'computational'];
  if (challengeId.includes('backprop')) return ['mathematical', 'neural_network', 'computational'];
  if (challengeId.includes('ravine')) return ['neural_network', 'mathematical'];
  if (challengeId.includes('cure-failure')) return ['engineering', 'neural_network'];
  if (challengeId.includes('systems-sla')) return ['systems', 'engineering'];
  if (challengeId.includes('mlops-drift')) return ['engineering', 'systems'];
  if (challengeId.includes('research')) return ['research', 'mathematical'];
  return ['engineering'];
}

export function buildCompetencyCoverageMatrix(
  progress: AcademyProgressState
): CompetencyCoverageRow[] {
  return COMPETENCY_DOMAINS.map((domain) => {
    const matchedLessons = ALL_LESSONS.filter((l) => {
      const meta = getLessonAuthoringMetadata(l.id);
      return (
        meta.competencyTargets.includes(domain.id) ||
        meta.learningObjectives.some((o) => o.competencyDomain === domain.id)
      );
    });
    const concepts = Array.from(
      new Set(
        matchedLessons.flatMap((l) => getLessonAuthoringMetadata(l.id).conceptRefs)
      )
    );
    const labIds = Array.from(new Set(matchedLessons.map((l) => l.labId))) as LabId[];
    const matchedChallenges = ENGINEERING_CHALLENGES.filter((c) =>
      mapChallengeToDomains(c.id).includes(domain.id)
    );
    const matchedProjects = CAPSTONE_PROJECTS.filter((p) =>
      p.competencyDomains.includes(domain.id)
    );

    const viewedCount = matchedLessons.filter((l) => progress.lessons[l.id]?.viewed).length;
    const practicalCount = matchedLessons.filter((l) => progress.lessons[l.id]?.practicalPassed).length;
    const masteredCount = matchedLessons.filter((l) => progress.lessons[l.id]?.mastered).length;
    const completedDomainChallenges = matchedChallenges.filter((c) =>
      progress.completedChallenges.includes(c.id)
    ).length;
    const hasResearchEvidence =
      domain.id === 'research' &&
      (progress.researchReportsCount > 0 || (progress.researchDossier?.length ?? 0) > 0);

    // Document 13 §11.3 & §11.5: Viewing alone stays Level 1 Emerging!
    // Level 3 Competent requires BOTH practical verification AND >= 80% assessment mastery.
    let rubricNumeric: 1 | 2 | 3 | 4 = 1;
    let rubricLevel: RubricLevel = 'Level 1: Emerging';
    let masteryBlockedReason: string | undefined;

    if (
      masteredCount >= Math.max(1, Math.ceil(matchedLessons.length * 0.5)) &&
      (completedDomainChallenges > 0 || hasResearchEvidence)
    ) {
      rubricNumeric = 4;
      rubricLevel = 'Level 4: Advanced';
    } else if (masteredCount >= 1 && practicalCount >= 1) {
      rubricNumeric = 3;
      rubricLevel = 'Level 3: Competent';
    } else if (
      practicalCount >= 1 ||
      matchedLessons.some((l) => (progress.lessons[l.id]?.quizScore ?? 0) >= 80) ||
      completedDomainChallenges > 0 ||
      hasResearchEvidence
    ) {
      rubricNumeric = 2;
      rubricLevel = 'Level 2: Developing';
      masteryBlockedReason =
        'Requires multi-evidence mastery (both practical lab verification and >= 80% assessment score).';
    } else if (viewedCount > 0) {
      masteryBlockedReason =
        'Lesson views alone remain Level 1 Emerging; verify practical labs and >= 80% assessments to advance.';
    }

    const evidenceSummary = `${masteredCount}/${matchedLessons.length} mastered · ${practicalCount} practical · ${completedDomainChallenges}/${matchedChallenges.length} challenges`;

    return {
      domainId: domain.id,
      domainTitle: domain.title,
      description: domain.description,
      concepts,
      lessonIds: matchedLessons.map((l) => l.id),
      labIds,
      challengeIds: matchedChallenges.map((c) => c.id),
      projectIds: matchedProjects.map((p) => p.id),
      assessmentCount: matchedLessons.reduce((acc, l) => acc + l.quiz.length + 1, 0),
      rubricLevel,
      rubricNumeric,
      evidenceSummary,
      masteryBlockedReason,
    };
  });
}

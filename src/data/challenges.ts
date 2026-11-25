import { LabId } from '../types/academy';

export interface EngineeringChallenge {
  id: string;
  levelNumber: number;
  title: string;
  difficulty: 'Foundation' | 'Intermediate' | 'Advanced' | 'Systems';
  problemStatement: string;
  acceptanceCriteria: string[];
  recommendedLab: LabId;
  hint: string;
}

export const ENGINEERING_CHALLENGES: EngineeringChallenge[] = [
  {
    id: 'ch-neuron-and',
    levelNumber: 2,
    title: 'Single-Neuron Logical AND Calibration',
    difficulty: 'Foundation',
    problemStatement:
      'Without using an automated optimizer, manually tune synaptic weights w₁, w₂ and bias b of a single Sigmoid neuron so it cleanly implements logical AND across all four binary corners.',
    acceptanceCriteria: [
      'Input (1, 1) produces output > 0.80',
      'Inputs (1, 0), (0, 1), and (0, 0) each produce output < 0.20',
    ],
    recommendedLab: 'neuron',
    hint: 'Set equal positive weights (e.g., w₁ = w₂ = 4.0) and shift bias negative enough that one active input stays below 0 (e.g., b = -6.0).',
  },
  {
    id: 'ch-xor-minimal',
    levelNumber: 3,
    title: 'Solve Nonlinear XOR With Minimal Parameters',
    difficulty: 'Intermediate',
    problemStatement:
      'Construct a Multi-Layer Perceptron in the Visual Network Builder that achieves ≥ 92% validation accuracy on the nonlinear XOR dataset using ≤ 25 total trainable parameters.',
    acceptanceCriteria: [
      'Dataset: XOR',
      'Validation accuracy ≥ 92%',
      'Total trainable parameters ≤ 25 (e.g., 2 → 3 → 1 or 2 → 4 → 1)',
    ],
    recommendedLab: 'network-builder',
    hint: 'A single hidden layer of 3 or 4 Tanh/ReLU neurons (13–17 parameters) provides enough linear cuts to carve out the diagonal quadrants.',
  },
  {
    id: 'ch-backprop-verify',
    levelNumber: 7,
    title: 'Analytical vs Numerical Gradient Verification',
    difficulty: 'Intermediate',
    problemStatement:
      'Execute a complete Forward → Loss → Backward pass in the Backpropagation Engine, verify that analytical dL/dW matches finite-difference numerical gradients within 1e-4, and reduce loss via parameter update.',
    acceptanceCriteria: [
      'Complete full backward chain-rule trace',
      'Numerical gradient check error < 0.0001',
      'Post-update loss strictly lower than pre-update loss',
    ],
    recommendedLab: 'backprop',
    hint: 'Use Step Backward to inspect each layer derivative, then click Execute Parameter Update with η ∈ [0.1, 0.5].',
  },
  {
    id: 'ch-ravine-opt',
    levelNumber: 8,
    title: 'Tame the Ill-Conditioned Ravine',
    difficulty: 'Intermediate',
    problemStatement:
      'In the Optimization Playground, configure an optimizer on the Ill-Conditioned Ravine landscape that reaches final loss < 0.05 within 35 steps without oscillating.',
    acceptanceCriteria: [
      'Landscape: Ill-Conditioned Ravine',
      'Final loss < 0.05 in ≤ 35 steps',
    ],
    recommendedLab: 'optimizers',
    hint: 'Vanilla SGD oscillates vertically when lr > 0.2; switch to Adam or Momentum (β = 0.9) and compare trajectories side by side.',
  },
  {
    id: 'ch-cure-failure',
    levelNumber: 10,
    title: 'Diagnose & Cure Overfitting + Vanishing Gradients',
    difficulty: 'Advanced',
    problemStatement:
      'Inject the Overfitting or Vanishing Sigmoid failure preset in the Training & Failure Lab, record the diagnostic symptom, then cure the model using activation selection and L2 weight decay.',
    acceptanceCriteria: [
      'Trigger failure preset and inspect gradient norm / generalization gap',
      'Apply cure to reach ≥ 88% validation accuracy on Moons or Circle',
    ],
    recommendedLab: 'training-failure',
    hint: 'Replace deep Sigmoid with Tanh or Leaky ReLU and set L2 weight decay to 0.005–0.01.',
  },
  {
    id: 'ch-systems-sla',
    levelNumber: 13,
    title: 'Optimize Model Under 20ms Latency Budget',
    difficulty: 'Systems',
    problemStatement:
      'Starting from an FP32 12-layer architecture exceeding 50ms latency, apply quantization, pruning, or LoRA rank optimization in the Systems Lab to fit strictly under a 20ms latency SLA.',
    acceptanceCriteria: [
      'Estimated inference latency ≤ 20.0 ms',
      'Keep ≥ 8 layers active',
    ],
    recommendedLab: 'systems-mlops',
    hint: 'Switch precision from FP32 to INT8 or INT4 and apply structured pruning (30–50%) to cut memory transfer bottlenecks.',
  },
  {
    id: 'ch-mlops-drift',
    levelNumber: 14,
    title: 'Canary Drift Detection & Automated Rollback Gate',
    difficulty: 'Systems',
    problemStatement:
      'In the MLOps Canary & Drift Gate tab, inject realistic covariate drift and verify that the 5-bin Population Stability Index (PSI > 0.25) automatically halts canary routing and rolls traffic back to stable baseline.',
    acceptanceCriteria: [
      'PSI exceeds 0.250 threshold across 5 feature bins',
      'Automated gate triggers ROLLBACK (0% canary traffic)',
    ],
    recommendedLab: 'systems-mlops',
    hint: 'Open tab 02 (Canary & Drift Gate) and raise Covariate Drift Shift above 0.30 to observe PSI crossing 0.250.',
  },
  {
    id: 'ch-research-ablation',
    levelNumber: 15,
    title: 'Multi-Seed Paired Ablation & Causal Attribution',
    difficulty: 'Advanced',
    problemStatement:
      'Formulate a falsifiable hypothesis in the Research Laboratory, run a 3-seed paired ablation with matched parameter counts (no capacity confound), and export an evidence-backed technical report.',
    acceptanceCriteria: [
      'Run ≥ 3 matched random seeds with Parameter Parity Ratio near 1.00×',
      'Generate Empirical Ablation Technical Report with verdict SUPPORTED',
    ],
    recommendedLab: 'research-lab',
    hint: 'Select the "Sigmoid vs Tanh + Adam" preset with N=3 seeds, inspect the Single-Factor Isolation curve, then generate the report.',
  },
];

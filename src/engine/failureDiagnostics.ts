import {
  applyBatchTrainingStep,
  backpropSample,
  computeGradientFlowStats,
  createMLP,
  createOptimizerMemory,
  DataPoint,
  evaluateDataset,
  forwardSample,
  generateDataset,
  InitStrategy,
  MLPLayer,
} from './mlp';
import { ActivationType } from '../types/academy';

export type FailureScenarioId =
  | 'lr-too-high'
  | 'lr-too-low'
  | 'vanishing-gradients'
  | 'exploding-gradients'
  | 'overfitting'
  | 'data-leakage'
  | 'class-imbalance'
  | 'poor-initialization'
  | 'distribution-shift'
  | 'underfitting'
  | 'unstable-optimization'
  | 'numerical-instability';

export type DataPipelineFix =
  | 'none'
  | 'remove-leakage'
  | 'balance-minority'
  | 'recenter-inputs';

export interface FailureEpochPoint {
  epoch: number;
  trainLoss: number;
  valLoss: number;
  trainAcc: number;
  valAcc: number;
  gradNorm: number;
  weightNorm: number;
  stepDeltaNorm: number;
}

export interface FailureLayerTelemetry {
  layerIndex: number;
  label: string;
  activation: ActivationType;
  inSize: number;
  outSize: number;
  weightGradNorm: number;
  biasGradNorm: number;
  meanLocalDeriv: number;
  weightStd: number;
  saturationPct: number;
  symmetryScorePct: number;
}

export interface FailureDataAudit {
  trainSamples: number;
  evalSamples: number;
  positiveRatePct: number;
  confusionMatrix: {
    tp: number;
    fp: number;
    tn: number;
    fn: number;
  };
  overallAcc: number;
  majorityRecall: number;
  minorityRecall: number;
  f1Score: number;
  devEvalAcc: number;
  cleanProdAcc: number;
  featureCorrelations: {
    feature: string;
    devCorrWithY: number;
    cleanCorrWithY: number;
  }[];
  trainMean: [number, number];
  evalMean: [number, number];
  meanShiftNorm: number;
}

export interface FailureScenarioMetadata {
  id: FailureScenarioId;
  shortLabel: string;
  title: string;
  investigateQuestion: string;
  category: 'Optimization' | 'Gradient Flow' | 'Capacity' | 'Data Pipeline' | 'Numerically Unstable';
  blindCaseLabel: string;
  incidentBrief: string;
  evidenceClues: string[];
  correctClueIndices: number[];
  underlyingCause: string;
  symptomSignature: string;
  hypothesisPrompt: string;
  hypothesisOptions: string[];
  correctHypothesisIndex: number;
  cureDescription: string;
  cureLimitations: string;
  defaultFixSuggestion: FailureInterventionConfig;
}

export interface FailureInvestigationMetrics {
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
  trainLoss: number;
  valLoss: number;
  trainAcc: number;
  valAcc: number;
  gradNorm: number;
  summary: string;
}

export interface FailureInvestigationReport {
  scenario: FailureScenarioMetadata;
  failure: FailureInvestigationMetrics;
  cured: FailureInvestigationMetrics;
  improvementSummary: string;
  failureEpochCurve: FailureEpochPoint[];
  curedEpochCurve: FailureEpochPoint[];
  failureLayerTelemetry: FailureLayerTelemetry[];
  curedLayerTelemetry: FailureLayerTelemetry[];
  failureDataAudit: FailureDataAudit;
  curedDataAudit: FailureDataAudit;
}

export interface FailureInterventionConfig {
  learningRate: number;
  optimizer: 'sgd' | 'momentum' | 'adam';
  activation: ActivationType;
  initStrategy: InitStrategy;
  l2Decay: number;
  gradClip: number;
  pipelineFix: DataPipelineFix;
  epochs?: number;
}

export interface FailureInterventionResult {
  passed: boolean;
  verdictLabel: string;
  feedback: string;
  metrics: FailureInvestigationMetrics;
  epochCurve: FailureEpochPoint[];
  layerTelemetry: FailureLayerTelemetry[];
  dataAudit: FailureDataAudit;
}

export const FAILURE_SCENARIOS: FailureScenarioMetadata[] = [
  {
    id: 'lr-too-high',
    shortLabel: 'Learning rate too high',
    title: '1. Learning Rate Too High (Divergence)',
    investigateQuestion: 'Why training diverges',
    category: 'Optimization',
    blindCaseLabel: 'Case A · Loss Spike & Oscillation',
    incidentBrief:
      'A 3-layer classifier trained with SGD started at Loss 0.69, then loss jumped past 1.5+ and validation accuracy swings unpredictably without settling.',
    evidenceClues: [
      'Step update norms and parameter L2 norms expand rapidly while Loss climbs above initialization',
      'Layer 1 weight gradient norm is 0.00001 across all epochs',
      'Training accuracy is 98% while validation accuracy falls to 62%',
      'Overall accuracy is 92% with 0% minority recall',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'When η exceeds 2 / λ_max(Hessian), gradient descent overshoots the valley minimum on every step, amplifying parameter norms and causing loss divergence.',
    symptomSignature: 'Loss increases or oscillates violently above starting loss; parameter norm grows rapidly.',
    hypothesisPrompt: 'Based on the loss trajectory and step magnitudes, why is training diverging?',
    hypothesisOptions: [
      'Step size η overshoots the curvature minimum, propelling weights onto higher-loss walls each step',
      'Early sigmoid layers multiply derivatives ≤ 0.25 to zero',
      'Validation split contains a proxy feature correlated with the target',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Lower learning rate to η = 0.08, switch to Adam, and apply gradient clipping (≤ 2.0).',
    cureLimitations:
      'Too-small η slows convergence; gradient clipping caps step norm but still requires calibrated η.',
    defaultFixSuggestion: {
      learningRate: 0.08,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.001,
      gradClip: 2.0,
      pipelineFix: 'none',
    },
  },
  {
    id: 'lr-too-low',
    shortLabel: 'Learning rate too low',
    title: '2. Learning Rate Too Low (Stalled Convergence)',
    investigateQuestion: 'Why convergence is slow',
    category: 'Optimization',
    blindCaseLabel: 'Case B · Flat Loss Plateau',
    incidentBrief:
      'After 45 training epochs, training and validation loss have barely moved from 0.693 to 0.688 and accuracy remains near 50%, even though gradients are non-zero.',
    evidenceClues: [
      'Gradients are healthy (‖∇W‖ > 0.02) and layers are not saturated, yet ‖ΔW‖ per epoch is < 0.0005',
      'Minority class recall is 0% despite 92% overall accuracy',
      'Feature x2 has r = 0.99 correlation in dev but 0.0 in production',
      'Weight norms exploded above 50.0 in epoch 3',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'An excessively tiny learning rate (η = 0.0008) scales healthy non-zero gradients into negligible parameter updates, requiring thousands of epochs to traverse the loss surface.',
    symptomSignature: 'Monotonically flat loss decay (~0.0001/epoch) despite healthy non-vanishing gradient norms.',
    hypothesisPrompt: 'Gradients are non-zero, so why is the network failing to make progress in 45 epochs?',
    hypothesisOptions: [
      'Step size η is orders of magnitude too small, making ΔW = -η∇W negligible each epoch',
      'All hidden weights were initialized identically to zero',
      'Test inputs shifted by +1.9 outside training support',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Increase learning rate to η = 0.08 with Adam adaptive moment scaling.',
    cureLimitations:
      'Raising η too aggressively can cause overshooting; use learning rate warmup or cosine decay on complex surfaces.',
    defaultFixSuggestion: {
      learningRate: 0.08,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.001,
      gradClip: 5.0,
      pipelineFix: 'none',
    },
  },
  {
    id: 'vanishing-gradients',
    shortLabel: 'Vanishing gradients',
    title: '3. Vanishing Gradients (Deep Sigmoid Chain)',
    investigateQuestion: 'Why early layers stop learning',
    category: 'Gradient Flow',
    blindCaseLabel: 'Case C · Early-Layer Freeze',
    incidentBrief:
      'A 5-layer neural network makes tiny updates in its output layer while early hidden layers remain virtually frozen, keeping accuracy stuck near chance.',
    evidenceClues: [
      'Layer 1 ‖∇W₁‖ is >10× smaller than Output Layer ‖∇W‖ and mean |f\'(z)| ≤ 0.25 per layer',
      'Training loss fell to 0.04 while validation loss rose to 0.82',
      'Dev accuracy is 99% while clean production accuracy is 52%',
      'Step size η = 2.4 caused loss to exceed 3.0',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'Deep stacks of sigmoid layers multiply local derivatives σ\'(z) ≤ 0.25 at each layer, attenuating backpropagated gradients exponentially toward zero in early layers.',
    symptomSignature: 'Early-layer gradient norms collapse (< 0.001) while output-layer gradients remain much larger.',
    hypothesisPrompt: 'Why do early layers stop updating while the output layer still shows measurable gradients?',
    hypothesisOptions: [
      'Repeated multiplication by σ\'(z) ≤ 0.25 across layers exponentially shrinks gradients backward',
      'High parameter count memorized label noise',
      'Positive class represents only 8% of training samples',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Switch hidden activations to Leaky ReLU / Tanh with He/Xavier init and Adam.',
    cureLimitations:
      'Standard ReLU can still suffer dead neurons if biased strongly negative; Leaky ReLU or residual connections preserve gradient flow.',
    defaultFixSuggestion: {
      learningRate: 0.07,
      optimizer: 'adam',
      activation: 'leaky_relu',
      initStrategy: 'he',
      l2Decay: 0.001,
      gradClip: 5.0,
      pipelineFix: 'none',
    },
  },
  {
    id: 'exploding-gradients',
    shortLabel: 'Exploding gradients',
    title: '4. Exploding Gradients & Weight Blow-Up',
    investigateQuestion: 'Why updates become unstable',
    category: 'Gradient Flow',
    blindCaseLabel: 'Case D · Jacobian Amplification',
    incidentBrief:
      'Training experiences abrupt numerical spikes where gradient norm exceeds 15+ and loss lurches wildly from step to step.',
    evidenceClues: [
      'Weight std σ(W) > 2.5 and peak ‖∇W‖ spikes sharply (> 10) causing erratic parameter jumps',
      'All hidden neurons in Layer 1 have 100% identical weight vectors',
      'Validation inputs have mean shifted by +1.9 compared to training',
      'Training and validation loss are both stuck smoothly at 0.692',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'Oversized initial weights (large variance) combined with aggressive SGD learning rate multiply Jacobian singular values > 1 across layers, amplifying gradients.',
    symptomSignature: 'Peak gradient norm spikes (> 10), large weight norms, and erratic loss oscillations.',
    hypothesisPrompt: 'What physical mechanism causes gradient norms to spike uncontrollably during backprop?',
    hypothesisOptions: [
      'Large weight Jacobian magnitudes > 1 amplify backpropagated δ across layers alongside high η',
      'Class 0 makes up 92% of the training dataset',
      'L2 weight decay λ = 0.01 is too large',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Apply He initialization, global gradient norm clipping (≤ 1.0), and Adam (η = 0.06).',
    cureLimitations:
      'Gradient clipping prevents catastrophic steps but does not fix poor weight initialization or excessive η by itself.',
    defaultFixSuggestion: {
      learningRate: 0.06,
      optimizer: 'adam',
      activation: 'relu',
      initStrategy: 'he',
      l2Decay: 0.001,
      gradClip: 1.0,
      pipelineFix: 'none',
    },
  },
  {
    id: 'overfitting',
    shortLabel: 'Overfitting',
    title: '5. Overfitting (Memorizing Sample Noise)',
    investigateQuestion: 'Why training performance differs from validation',
    category: 'Capacity',
    blindCaseLabel: 'Case E · Divergent Train vs Validation Curves',
    incidentBrief:
      'Training accuracy climbed past 94% and training loss kept falling, yet validation loss reversed direction and climbed steadily higher.',
    evidenceClues: [
      'Train Loss drops toward < 0.15 while Val Loss climbs higher (positive generalization gap > +0.20)',
      'Layer 1 gradient norm is 0.00001 across all epochs',
      'Clean production inputs have mean shifted by +2.3 relative to training',
      'Majority recall is 100% while minority recall is 0%',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'High model capacity ([2, 12, 12, 1]) trained on small noisy data without L2 weight decay memorizes idiosyncratic training noise instead of the smooth manifold.',
    symptomSignature: 'Train Loss drops and Train Acc > 90% while Val Loss diverges upward.',
    hypothesisPrompt: 'What explains why training loss keeps improving while validation loss worsens?',
    hypothesisOptions: [
      'Unregularized high capacity memorizes sample-specific noise rather than generalizing to unseen validation points',
      'Learning rate η = 0.0008 is too low for weights to move',
      'Zero initialization locked all hidden neurons to identical outputs',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Enable L2 weight decay (λ = 0.012), reduce excess LR/capacity, and regularize.',
    cureLimitations:
      'Excessive L2 regularization causes underfitting; combine weight decay with sufficient clean data coverage.',
    defaultFixSuggestion: {
      learningRate: 0.08,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.015,
      gradClip: 5.0,
      pipelineFix: 'none',
    },
  },
  {
    id: 'data-leakage',
    shortLabel: 'Data leakage',
    title: '6. Data Leakage (Target Proxy Contamination)',
    investigateQuestion: 'Why evaluation becomes misleading',
    category: 'Data Pipeline',
    blindCaseLabel: 'Case F · Dev vs Production Collapse',
    incidentBrief:
      'Offline validation achieved ~100% accuracy in under 40 epochs, yet when deployed on clean out-of-sample production records, accuracy collapsed.',
    evidenceClues: [
      'Feature x₂ shows near-perfect correlation (|r| > 0.90) with target y in dev split, dropping to ~0 in clean production',
      'Train Loss and Val Loss both stay above 0.69',
      'Layer weight std is 0.000 across all hidden units',
      'Positive samples represent only 8% of the dataset',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'A post-outcome target proxy leaked into feature x₂ in the training/dev pipeline. The network learned the trivial shortcut x₂ > 0 and ignored true geometry.',
    symptomSignature: 'Offline dev accuracy ≈ 100%, clean production accuracy ≈ 50%, extreme feature-target correlation anomaly.',
    hypothesisPrompt: 'Why did a 100% accurate validation model collapse on clean production inputs?',
    hypothesisOptions: [
      'Target leakage in feature x₂ gave the model a spurious shortcut present in dev splits but absent in real inference',
      'Adam optimizer failed to update biases',
      'Gradient clipping at 5.0 prevented convergence',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Audit preprocessing lineage, strip the leaked proxy feature, and retrain strictly on clean features.',
    cureLimitations:
      'Clean training may show lower offline accuracy than the leaky illusion, because it solves the real (harder) geometric task.',
    defaultFixSuggestion: {
      learningRate: 0.08,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.002,
      gradClip: 5.0,
      pipelineFix: 'remove-leakage',
    },
  },
  {
    id: 'class-imbalance',
    shortLabel: 'Class imbalance',
    title: '7. Class Imbalance (Accuracy Paradox)',
    investigateQuestion: 'Why accuracy can be deceptive',
    category: 'Data Pipeline',
    blindCaseLabel: 'Case G · High Accuracy, Zero Detection',
    incidentBrief:
      'Offline evaluation reports ~92% accuracy, yet stakeholders report the deployed detector fails to catch positive cases.',
    evidenceClues: [
      'Confusion matrix shows TP = 0 (Minority Recall = 0%, F1 = 0%) while Positive Rate is < 10% and Majority Recall = 100%',
      'Gradient norms exploded above 25.0 during training',
      'Validation inputs shifted by +1.9 along x₁',
      'Train accuracy is 99% while Val accuracy is 61%',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'When >90% of samples belong to Class 0, unweighted cross-entropy minimizes average loss by predicting Class 0 universally, achieving high overall accuracy with 0% recall on the rare class.',
    symptomSignature: 'Overall accuracy ≈ majority class proportion (~92%), yet Minority Recall and F1 are ~0%.',
    hypothesisPrompt: 'How can a classifier score ~92% accuracy while completely failing on positive events?',
    hypothesisOptions: [
      'Severe class skew makes constant majority-class prediction achieve 92% accuracy with 0% minority recall',
      'Sigmoid output saturates at 0.5 for all inputs',
      'Learning rate is too large and diverges',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Rebalance training batches (minority resampling / positive class weighting) and monitor Recall & F1.',
    cureLimitations:
      'Aggressive oversampling can overfit duplicated minority points and raise false positives; tune decision threshold for precision/recall SLA.',
    defaultFixSuggestion: {
      learningRate: 0.07,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.001,
      gradClip: 5.0,
      pipelineFix: 'balance-minority',
    },
  },
  {
    id: 'poor-initialization',
    shortLabel: 'Poor initialization',
    title: '8. Poor Initialization (Symmetry Lock & Variance Collapse)',
    investigateQuestion: 'Why training becomes unstable',
    category: 'Gradient Flow',
    blindCaseLabel: 'Case H · Identical Neuron Clones',
    incidentBrief:
      'Every hidden unit in the network tracks identical activations and weights across epochs, leaving the model unable to learn non-linear boundaries or break symmetry.',
    evidenceClues: [
      'Layer Weight Std σ(W) = 0.000 and Neuron Symmetry Score = 100% across hidden units',
      'Dev accuracy is 100% while clean production accuracy is 50%',
      'Positive class rate is 8% with 0% minority recall',
      'Step updates oscillate with ‖ΔW‖ > 5.0',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'Initializing hidden weights identically (W = 0) traps every neuron in a layer at identical pre-activations and identical backpropagated gradients, collapsing layer width to 1.',
    symptomSignature: '100% hidden neuron symmetry (σ(W) = 0), dead/zero hidden gradients, and stalled chance accuracy.',
    hypothesisPrompt: 'Why do all hidden neurons remain identical clones throughout training?',
    hypothesisOptions: [
      'Zero weight initialization guarantees identical forward activations and identical backward gradients for every neuron',
      'Validation set has too few samples',
      'Dataset has covariate shift of +1.9',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Break symmetry using variance-calibrated Xavier or He random initialization.',
    cureLimitations:
      'Random initialization with too-large variance (σ ≫ √(2/n_in)) causes activation saturation and exploding gradients instead.',
    defaultFixSuggestion: {
      learningRate: 0.08,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.001,
      gradClip: 5.0,
      pipelineFix: 'none',
    },
  },
  {
    id: 'distribution-shift',
    shortLabel: 'Distribution shift',
    title: '9. Distribution Shift (Covariate Drift)',
    investigateQuestion: 'Why production predictions deteriorate',
    category: 'Data Pipeline',
    blindCaseLabel: 'Case I · In-Domain Pass, Live Drift Fail',
    incidentBrief:
      'The frozen model maintains >90% accuracy on the original holdout validation split, yet live production predictions deteriorate sharply.',
    evidenceClues: [
      'In-domain Val Acc > 88% vs Live Eval Acc < 60% while input mean shifted significantly (‖Δμ‖ > 1.5)',
      'Layer 1 weights are initialized to zero',
      'Train loss fell to 0.02 while Val loss rose to 0.90',
      'Gradient norm spiked above 20.0',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'Covariate drift shifted live inputs (x + 1.9, y - 1.4) outside the [-1, 1] manifold where the frozen decision boundary was calibrated.',
    symptomSignature: 'In-domain validation stays > 88% while shifted evaluation collapses and input mean distance ‖Δμ‖ spikes.',
    hypothesisPrompt: 'Why did accuracy collapse in production even though model weights were never modified?',
    hypothesisOptions: [
      'Incoming input coordinates drifted outside the training support, pushing points onto the wrong side of extrapolated boundaries',
      'Backpropagation failed during inference',
      'Batch size was reduced during evaluation',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Monitor covariate shift (‖Δμ‖ / PSI) and apply feature re-centering / domain-aligned normalization.',
    cureLimitations:
      'Mean re-centering fixes covariate translation shift, but concept drift (changing P(Y|X)) requires retraining on fresh labeled data.',
    defaultFixSuggestion: {
      learningRate: 0.08,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.001,
      gradClip: 5.0,
      pipelineFix: 'recenter-inputs',
    },
  },
  {
    id: 'underfitting',
    shortLabel: 'Underfitting',
    title: '10. Underfitting (Linear Bottleneck)',
    investigateQuestion: 'Why both train and validation stall',
    category: 'Capacity',
    blindCaseLabel: 'Case J · Linear Hyperplane Ceiling',
    incidentBrief:
      'Both training accuracy and validation accuracy plateau near 50% on a non-linear XOR classification task with zero generalization gap.',
    evidenceClues: [
      'Both Train Acc and Val Acc stall near ~50% with linear hidden activation and no train/val gap',
      'Peak gradient norm exceeded 25.0',
      'Minority class is 8% of dataset',
      'Feature x₂ correlates 1.0 with label',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'Linear activations collapse stacked matrix multiplications into a single affine hyperplane unable to separate XOR quadrants.',
    symptomSignature: 'Both training and validation loss remain high; accuracy stalls near ~50%.',
    hypothesisPrompt: 'Why do both Train Acc and Val Acc stall around ~50% on XOR?',
    hypothesisOptions: [
      'A linear/undersized model lacks non-linear feature folding capacity',
      'Validation split contains secret test labels',
      'L2 weight decay is too small',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Replace linear hidden activation with non-linear Tanh/ReLU and train with Adam.',
    cureLimitations:
      'Adding excess non-linear capacity without regularization on tiny noisy datasets risks overfitting.',
    defaultFixSuggestion: {
      learningRate: 0.08,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.001,
      gradClip: 5.0,
      pipelineFix: 'none',
    },
  },
  {
    id: 'unstable-optimization',
    shortLabel: 'Unstable optimization',
    title: '11. Unstable Optimization (Pathological Ravine)',
    investigateQuestion: 'Why SGD bounces across steep walls',
    category: 'Optimization',
    blindCaseLabel: 'Case K · Anisotropic Ravine Bounce',
    incidentBrief:
      'Unscaled feature axes (16× scale mismatch) cause vanilla SGD to ricochet across steep loss walls with erratic validation accuracy.',
    evidenceClues: [
      'High condition skew across features causes SGD loss to oscillate while Adam stabilizes per-axis step sizes',
      'All weights are identically zero',
      'Positive class recall is 0%',
      'Clean production accuracy collapsed due to leaked feature',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'High-condition-number loss ravines make isotropic SGD with large step size bounce across steep axes while progressing slowly along shallow directions.',
    symptomSignature: 'Loss oscillates across epochs under SGD on unscaled anisotropic features.',
    hypothesisPrompt: 'Why does vanilla SGD bounce on steep valleys while Adam converges smoothly?',
    hypothesisOptions: [
      'Isotropic SGD uses one step size for steep and flat axes; Adam normalizes per-parameter curvature',
      'Adam discards the gradient direction entirely',
      'SGD ignores bias terms during backward passes',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Standardize input feature scales and switch to Adam adaptive optimization.',
    cureLimitations:
      'Adam requires extra FP32 moment state memory (8 bytes/parameter) compared to stateless SGD.',
    defaultFixSuggestion: {
      learningRate: 0.08,
      optimizer: 'adam',
      activation: 'tanh',
      initStrategy: 'xavier',
      l2Decay: 0.001,
      gradClip: 5.0,
      pipelineFix: 'recenter-inputs',
    },
  },
  {
    id: 'numerical-instability',
    shortLabel: 'Numerical instability',
    title: '12. Numerical Instability (Logit Saturation)',
    investigateQuestion: 'Why logits saturate and loss spikes',
    category: 'Numerically Unstable',
    blindCaseLabel: 'Case L · Extreme Logit Saturation',
    incidentBrief:
      'Unscaled 18× inputs and large initial weights drive pre-activations into extreme saturation, producing severe loss spikes and unclipped gradients.',
    evidenceClues: [
      'Extreme unscaled inputs + large init drive logit saturation (>85% saturated units) and violent loss spikes',
      'Learning rate is 0.0008 and loss moves 0.0001/epoch',
      'Train loss < 0.1 while Val loss > 0.7',
      'Minority class is 8% of data',
    ],
    correctClueIndices: [0],
    underlyingCause:
      'Unclipped raw logits under 18× input scale, oversized weights, and aggressive learning rates push activations to ±∞ and log(0) instability.',
    symptomSignature: 'High neuron saturation %, extreme gradient norms, and severe loss spikes.',
    hypothesisPrompt: 'What causes extreme loss blow-up when feeding large unscaled inputs into naive cross-entropy?',
    hypothesisOptions: [
      'Extreme logits saturate activations and push log(ŷ) toward numerical overflow/divergence',
      'Batch size is an even integer',
      'Biases are initialized to zero',
    ],
    correctHypothesisIndex: 0,
    cureDescription: 'Normalize input scale, use He/Xavier init, and apply gradient norm clipping (≤ 1.0).',
    cureLimitations:
      'Log-probability clamping prevents NaN crashes but masks poor upstream feature scaling if left unnormalized.',
    defaultFixSuggestion: {
      learningRate: 0.06,
      optimizer: 'adam',
      activation: 'relu',
      initStrategy: 'he',
      l2Decay: 0.001,
      gradClip: 1.0,
      pipelineFix: 'recenter-inputs',
    },
  },
];

function computeWeightNorm(layers: MLPLayer[]): number {
  let sumSq = 0;
  for (const layer of layers) {
    for (const row of layer.weights) {
      for (const w of row) sumSq += w * w;
    }
    for (const b of layer.biases) sumSq += b * b;
  }
  return Math.sqrt(sumSq);
}

function computeStepDeltaNorm(before: MLPLayer[], after: MLPLayer[]): number {
  let sumSq = 0;
  for (let l = 0; l < before.length; l++) {
    for (let i = 0; i < before[l].outSize; i++) {
      const db = after[l].biases[i] - before[l].biases[i];
      sumSq += db * db;
      for (let j = 0; j < before[l].inSize; j++) {
        const dw = after[l].weights[i][j] - before[l].weights[i][j];
        sumSq += dw * dw;
      }
    }
  }
  return Math.sqrt(sumSq);
}

function cloneWeightsSnapshot(layers: MLPLayer[]): MLPLayer[] {
  return layers.map((l) => ({
    ...l,
    weights: l.weights.map((r) => [...r]),
    biases: [...l.biases],
  }));
}

function computeLayerTelemetry(
  layers: MLPLayer[],
  samplePoints: DataPoint[]
): FailureLayerTelemetry[] {
  const sample = samplePoints[0] ?? { x: [0.6, -0.4] as [number, number], y: 1, split: 'train' as const };
  const bp = backpropSample(layers, sample.x, sample.y, 'bce');
  const flow = computeGradientFlowStats(bp);

  return layers.map((layer, idx) => {
    const stat = flow[idx];
    const flatW = layer.weights.flat();
    const meanW = flatW.length > 0 ? flatW.reduce((s, v) => s + v, 0) / flatW.length : 0;
    const varW =
      flatW.length > 0
        ? flatW.reduce((s, v) => s + (v - meanW) * (v - meanW), 0) / flatW.length
        : 0;
    const weightStd = Math.sqrt(varW);

    // Measure saturation across up to 24 samples
    const probePts = samplePoints.slice(0, 24);
    let totalUnitChecks = 0;
    let saturatedCount = 0;
    for (const pt of probePts) {
      const pBp = backpropSample(layers, pt.x, pt.y, 'bce');
      const derivs = pBp.gradientCaches[idx]?.da_dz ?? [];
      for (const d of derivs) {
        totalUnitChecks += 1;
        if (Math.abs(d) < 0.05) saturatedCount += 1;
      }
    }
    const saturationPct =
      totalUnitChecks > 0 ? Number(((saturatedCount / totalUnitChecks) * 100).toFixed(1)) : 0;

    // Measure neuron weight-row symmetry (how close rows are to row 0)
    let symmetryScorePct = 0;
    if (layer.outSize > 1) {
      const baseRow = layer.weights[0];
      let identicalRows = 0;
      for (let i = 1; i < layer.outSize; i++) {
        let diff = Math.abs(layer.biases[i] - layer.biases[0]);
        for (let j = 0; j < layer.inSize; j++) {
          diff += Math.abs(layer.weights[i][j] - baseRow[j]);
        }
        if (diff < 1e-5) identicalRows += 1;
      }
      symmetryScorePct = Number(((identicalRows / (layer.outSize - 1)) * 100).toFixed(1));
    }

    return {
      layerIndex: idx,
      label: idx === layers.length - 1 ? `Output L${idx + 1}` : `Hidden L${idx + 1}`,
      activation: layer.activation,
      inSize: layer.inSize,
      outSize: layer.outSize,
      weightGradNorm: Number((stat?.weightGradNorm ?? 0).toFixed(5)),
      biasGradNorm: Number((stat?.biasGradNorm ?? 0).toFixed(5)),
      meanLocalDeriv: Number((stat?.meanLocalDeriv ?? 0).toFixed(4)),
      weightStd: Number(weightStd.toFixed(4)),
      saturationPct,
      symmetryScorePct,
    };
  });
}

function pearsonCorr(xs: number[], ys: number[]): number {
  if (xs.length < 2) return 0;
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const den = Math.sqrt(dx2 * dy2);
  return den > 1e-9 ? Number((num / den).toFixed(3)) : 0;
}

function computeDataAudit(
  layers: MLPLayer[],
  trainDataset: DataPoint[],
  evalDataset: DataPoint[],
  cleanProdDataset?: DataPoint[]
): FailureDataAudit {
  const trainPts = trainDataset.filter((p) => p.split === 'train');
  const evalPts = evalDataset.filter((p) => p.split === 'val');
  const evalSet = evalPts.length > 0 ? evalPts : evalDataset;
  const cleanSet = cleanProdDataset
    ? cleanProdDataset.filter((p) => p.split === 'val')
    : evalSet;

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (const pt of evalSet) {
    const pred = (forwardSample(layers, pt.x).output[0] ?? 0) >= 0.5 ? 1 : 0;
    if (pt.y === 1 && pred === 1) tp += 1;
    else if (pt.y === 0 && pred === 1) fp += 1;
    else if (pt.y === 0 && pred === 0) tn += 1;
    else fn += 1;
  }

  let cleanHits = 0;
  for (const pt of cleanSet) {
    const pred = (forwardSample(layers, pt.x).output[0] ?? 0) >= 0.5 ? 1 : 0;
    if (pred === pt.y) cleanHits += 1;
  }

  const totalEval = Math.max(1, evalSet.length);
  const overallAcc = (tp + tn) / totalEval;
  const majorityRecall = tn + fp > 0 ? tn / (tn + fp) : 1;
  const minorityRecall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const f1Score =
    precision + minorityRecall > 0
      ? (2 * precision * minorityRecall) / (precision + minorityRecall)
      : 0;

  const trainPos = trainPts.filter((p) => p.y === 1).length;
  const positiveRatePct =
    trainPts.length > 0 ? Number(((trainPos / trainPts.length) * 100).toFixed(1)) : 50;

  const trainMeanX0 =
    trainPts.length > 0 ? trainPts.reduce((s, p) => s + p.x[0], 0) / trainPts.length : 0;
  const trainMeanX1 =
    trainPts.length > 0 ? trainPts.reduce((s, p) => s + p.x[1], 0) / trainPts.length : 0;
  const evalMeanX0 =
    evalSet.length > 0 ? evalSet.reduce((s, p) => s + p.x[0], 0) / evalSet.length : 0;
  const evalMeanX1 =
    evalSet.length > 0 ? evalSet.reduce((s, p) => s + p.x[1], 0) / evalSet.length : 0;
  const meanShiftNorm = Number(
    Math.hypot(evalMeanX0 - trainMeanX0, evalMeanX1 - trainMeanX1).toFixed(3)
  );

  const featureCorrelations = [
    {
      feature: 'x₁',
      devCorrWithY: pearsonCorr(
        evalSet.map((p) => p.x[0]),
        evalSet.map((p) => p.y)
      ),
      cleanCorrWithY: pearsonCorr(
        cleanSet.map((p) => p.x[0]),
        cleanSet.map((p) => p.y)
      ),
    },
    {
      feature: 'x₂',
      devCorrWithY: pearsonCorr(
        evalSet.map((p) => p.x[1]),
        evalSet.map((p) => p.y)
      ),
      cleanCorrWithY: pearsonCorr(
        cleanSet.map((p) => p.x[1]),
        cleanSet.map((p) => p.y)
      ),
    },
  ];

  return {
    trainSamples: trainPts.length,
    evalSamples: evalSet.length,
    positiveRatePct,
    confusionMatrix: { tp, fp, tn, fn },
    overallAcc: Number(overallAcc.toFixed(4)),
    majorityRecall: Number(majorityRecall.toFixed(4)),
    minorityRecall: Number(minorityRecall.toFixed(4)),
    f1Score: Number(f1Score.toFixed(4)),
    devEvalAcc: Number(overallAcc.toFixed(4)),
    cleanProdAcc: Number((cleanHits / Math.max(1, cleanSet.length)).toFixed(4)),
    featureCorrelations,
    trainMean: [Number(trainMeanX0.toFixed(3)), Number(trainMeanX1.toFixed(3))],
    evalMean: [Number(evalMeanX0.toFixed(3)), Number(evalMeanX1.toFixed(3))],
    meanShiftNorm,
  };
}

function runRecordedTraining(
  layers: MLPLayer[],
  dataset: DataPoint[],
  epochs: number,
  options: {
    learningRate: number;
    optimizer: 'sgd' | 'momentum' | 'adam';
    l2Decay?: number;
    gradClip?: number;
    trainSubset?: DataPoint[];
  }
): {
  curve: FailureEpochPoint[];
  finalEval: ReturnType<typeof evaluateDataset>;
  lastGrad: number;
  peakGrad: number;
} {
  const mem = createOptimizerMemory(layers);
  const trainPts = options.trainSubset ?? dataset.filter((p) => p.split === 'train');
  const curve: FailureEpochPoint[] = [];
  let lastGrad = 0;
  let peakGrad = 0;

  const initEv = evaluateDataset(layers, dataset, 'bce');
  curve.push({
    epoch: 0,
    trainLoss: initEv.trainLoss,
    valLoss: initEv.valLoss,
    trainAcc: initEv.trainAcc,
    valAcc: initEv.valAcc,
    gradNorm: 0,
    weightNorm: Number(computeWeightNorm(layers).toFixed(4)),
    stepDeltaNorm: 0,
  });

  for (let e = 1; e <= epochs; e++) {
    const before = cloneWeightsSnapshot(layers);
    const step = applyBatchTrainingStep(layers, mem, trainPts, {
      learningRate: options.learningRate,
      lossType: 'bce',
      optimizer: options.optimizer,
      l2Decay: options.l2Decay ?? 0,
      gradClip: options.gradClip ?? 10,
    });
    lastGrad = step.gradNorm;
    if (step.gradNorm > peakGrad) peakGrad = step.gradNorm;
    const ev = evaluateDataset(layers, dataset, 'bce');
    curve.push({
      epoch: e,
      trainLoss: Number(ev.trainLoss.toFixed(4)),
      valLoss: Number(ev.valLoss.toFixed(4)),
      trainAcc: Number(ev.trainAcc.toFixed(4)),
      valAcc: Number(ev.valAcc.toFixed(4)),
      gradNorm: Number(step.gradNorm.toFixed(5)),
      weightNorm: Number(computeWeightNorm(layers).toFixed(4)),
      stepDeltaNorm: Number(computeStepDeltaNorm(before, layers).toFixed(5)),
    });
  }

  const finalEval = evaluateDataset(layers, dataset, 'bce');
  return { curve, finalEval, lastGrad, peakGrad };
}

export function runFailureInvestigation(scenarioId: FailureScenarioId): FailureInvestigationReport {
  const scenario = FAILURE_SCENARIOS.find((s) => s.id === scenarioId) ?? FAILURE_SCENARIOS[0];

  if (scenarioId === 'lr-too-high') {
    const data = generateDataset('circle', 84, 0.08, 41);
    const bad = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 41);
    const badRun = runRecordedTraining(bad, data, 32, {
      learningRate: 2.6,
      optimizer: 'sgd',
      gradClip: 250,
    });

    const good = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 41);
    const goodRun = runRecordedTraining(good, data, 55, {
      learningRate: 0.08,
      optimizer: 'adam',
      gradClip: 2.0,
    });

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Final Val Loss',
        primaryMetricValue: badRun.finalEval.valLoss.toFixed(3),
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(badRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRun.finalEval.valAcc,
        gradNorm: badRun.peakGrad,
        summary: 'η = 2.6 overshot loss curvature valleys, inflating weight norms and diverging.',
      },
      cured: {
        primaryMetricLabel: 'Final Val Loss',
        primaryMetricValue: goodRun.finalEval.valLoss.toFixed(3),
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(goodRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRun.finalEval.valAcc,
        gradNorm: goodRun.lastGrad,
        summary: 'Calibrated η = 0.08 with Adam + norm clipping converged monotonically.',
      },
      improvementSummary: `Loss settled from ${badRun.finalEval.valLoss.toFixed(3)} to ${goodRun.finalEval.valLoss.toFixed(3)} (${(goodRun.finalEval.valAcc * 100).toFixed(1)}% Val Acc).`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(bad, data),
      curedLayerTelemetry: computeLayerTelemetry(good, data),
      failureDataAudit: computeDataAudit(bad, data, data),
      curedDataAudit: computeDataAudit(good, data, data),
    };
  }

  if (scenarioId === 'lr-too-low') {
    const data = generateDataset('moons', 84, 0.08, 29);
    const bad = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 29);
    const badRun = runRecordedTraining(bad, data, 45, {
      learningRate: 0.0008,
      optimizer: 'sgd',
    });

    const good = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 29);
    const goodRun = runRecordedTraining(good, data, 55, {
      learningRate: 0.08,
      optimizer: 'adam',
    });

    const badDelta = badRun.curve[badRun.curve.length - 1]?.stepDeltaNorm ?? 0;
    const goodDelta = goodRun.curve[Math.min(10, goodRun.curve.length - 1)]?.stepDeltaNorm ?? 0;

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Step Size ‖ΔW‖',
        primaryMetricValue: badDelta.toFixed(5),
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(badRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRun.finalEval.valAcc,
        gradNorm: badRun.lastGrad,
        summary: 'Gradients are healthy, but η = 0.0008 shrinks parameter steps below 0.0005/epoch.',
      },
      cured: {
        primaryMetricLabel: 'Early Step ‖ΔW‖',
        primaryMetricValue: goodDelta.toFixed(4),
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(goodRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRun.finalEval.valAcc,
        gradNorm: goodRun.lastGrad,
        summary: 'η = 0.08 + Adam drove meaningful parameter travel within 55 epochs.',
      },
      improvementSummary: `Val Acc advanced from ${(badRun.finalEval.valAcc * 100).toFixed(1)}% to ${(goodRun.finalEval.valAcc * 100).toFixed(1)}% in 55 epochs.`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(bad, data),
      curedLayerTelemetry: computeLayerTelemetry(good, data),
      failureDataAudit: computeDataAudit(bad, data, data),
      curedDataAudit: computeDataAudit(good, data, data),
    };
  }

  if (scenarioId === 'overfitting') {
    const data = generateDataset('moons', 34, 0.28, 77);
    const bad = createMLP([2, 12, 12, 1], 'tanh', 'sigmoid', 'xavier', 77);
    const badRun = runRecordedTraining(bad, data, 95, {
      learningRate: 0.14,
      optimizer: 'adam',
      l2Decay: 0,
    });

    const richData = generateDataset('moons', 96, 0.16, 77);
    const good = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 77);
    const goodRun = runRecordedTraining(good, richData, 70, {
      learningRate: 0.08,
      optimizer: 'adam',
      l2Decay: 0.012,
    });

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Val - Train Gap',
        primaryMetricValue: `+${(badRun.finalEval.valLoss - badRun.finalEval.trainLoss).toFixed(3)}`,
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(badRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRun.finalEval.valAcc,
        gradNorm: badRun.lastGrad,
        summary: 'Excess capacity memorized small noisy training set.',
      },
      cured: {
        primaryMetricLabel: 'Val - Train Gap',
        primaryMetricValue: `${(goodRun.finalEval.valLoss - goodRun.finalEval.trainLoss).toFixed(3)}`,
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(goodRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRun.finalEval.valAcc,
        gradNorm: goodRun.lastGrad,
        summary: 'L2 decay + balanced capacity eliminated generalization gap.',
      },
      improvementSummary: `Generalization gap reduced and Val Acc improved to ${(goodRun.finalEval.valAcc * 100).toFixed(1)}%.`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(bad, data),
      curedLayerTelemetry: computeLayerTelemetry(good, richData),
      failureDataAudit: computeDataAudit(bad, data, data),
      curedDataAudit: computeDataAudit(good, richData, richData),
    };
  }

  if (scenarioId === 'underfitting') {
    const data = generateDataset('xor', 84, 0.08, 21);
    const bad = createMLP([2, 2, 1], 'linear', 'sigmoid', 'xavier', 21);
    const badRun = runRecordedTraining(bad, data, 50, {
      learningRate: 0.06,
      optimizer: 'adam',
    });

    const good = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 21);
    const goodRun = runRecordedTraining(good, data, 80, {
      learningRate: 0.08,
      optimizer: 'adam',
    });

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Train Accuracy',
        primaryMetricValue: `${(badRun.finalEval.trainAcc * 100).toFixed(1)}%`,
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(badRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRun.finalEval.valAcc,
        gradNorm: badRun.lastGrad,
        summary: 'Linear hidden layer collapsed XOR to a single hyperplane.',
      },
      cured: {
        primaryMetricLabel: 'Train Accuracy',
        primaryMetricValue: `${(goodRun.finalEval.trainAcc * 100).toFixed(1)}%`,
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(goodRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRun.finalEval.valAcc,
        gradNorm: goodRun.lastGrad,
        summary: 'Non-linear tanh layers folded input space to separate XOR cleanly.',
      },
      improvementSummary: `Val Acc jumped from ${(badRun.finalEval.valAcc * 100).toFixed(1)}% to ${(goodRun.finalEval.valAcc * 100).toFixed(1)}%.`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(bad, data),
      curedLayerTelemetry: computeLayerTelemetry(good, data),
      failureDataAudit: computeDataAudit(bad, data, data),
      curedDataAudit: computeDataAudit(good, data, data),
    };
  }

  if (scenarioId === 'vanishing-gradients') {
    const data = generateDataset('circle', 84, 0.08, 77);
    const bad = createMLP([2, 6, 6, 6, 6, 1], 'sigmoid', 'sigmoid', 'xavier', 77);
    const badRun = runRecordedTraining(bad, data, 35, {
      learningRate: 0.03,
      optimizer: 'sgd',
    });

    const good = createMLP([2, 6, 6, 1], 'leaky_relu', 'sigmoid', 'he', 77);
    const goodRun = runRecordedTraining(good, data, 55, {
      learningRate: 0.07,
      optimizer: 'adam',
    });

    const badLayerTel = computeLayerTelemetry(bad, data);
    const l1Grad = badLayerTel[0]?.weightGradNorm ?? badRun.lastGrad;

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Layer 1 ‖∇W₁‖',
        primaryMetricValue: l1Grad.toFixed(6),
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(badRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRun.finalEval.valAcc,
        gradNorm: badRun.lastGrad,
        summary: '5-layer sigmoid chain attenuated early-layer gradients to near-zero.',
      },
      cured: {
        primaryMetricLabel: 'Grad Norm ‖∇‖',
        primaryMetricValue: goodRun.lastGrad.toFixed(4),
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(goodRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRun.finalEval.valAcc,
        gradNorm: goodRun.lastGrad,
        summary: 'Leaky ReLU + He initialization + Adam restored healthy gradient flow.',
      },
      improvementSummary: `Early-layer gradient signal restored; Val Acc rose to ${(goodRun.finalEval.valAcc * 100).toFixed(1)}%.`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: badLayerTel,
      curedLayerTelemetry: computeLayerTelemetry(good, data),
      failureDataAudit: computeDataAudit(bad, data, data),
      curedDataAudit: computeDataAudit(good, data, data),
    };
  }

  if (scenarioId === 'exploding-gradients') {
    const data = generateDataset('moons', 80, 0.08, 19);
    const bad = createMLP([2, 6, 6, 1], 'relu', 'sigmoid', 'large', 19);
    const badRun = runRecordedTraining(bad, data, 25, {
      learningRate: 1.6,
      optimizer: 'sgd',
      gradClip: 500,
    });

    const good = createMLP([2, 6, 6, 1], 'relu', 'sigmoid', 'he', 19);
    const goodRun = runRecordedTraining(good, data, 50, {
      learningRate: 0.06,
      optimizer: 'adam',
      gradClip: 1.0,
    });

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Peak Grad Norm',
        primaryMetricValue: badRun.peakGrad.toFixed(2),
        secondaryMetricLabel: 'Val Loss',
        secondaryMetricValue: badRun.finalEval.valLoss.toFixed(3),
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRun.finalEval.valAcc,
        gradNorm: badRun.peakGrad,
        summary: 'Large init + high LR caused violent gradient spikes.',
      },
      cured: {
        primaryMetricLabel: 'Final Grad Norm',
        primaryMetricValue: goodRun.lastGrad.toFixed(4),
        secondaryMetricLabel: 'Val Loss',
        secondaryMetricValue: goodRun.finalEval.valLoss.toFixed(3),
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRun.finalEval.valAcc,
        gradNorm: goodRun.lastGrad,
        summary: 'He init + norm clipping (1.0) stabilized trajectory.',
      },
      improvementSummary: `Peak grad tamed; Val Acc reached ${(goodRun.finalEval.valAcc * 100).toFixed(1)}%.`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(bad, data),
      curedLayerTelemetry: computeLayerTelemetry(good, data),
      failureDataAudit: computeDataAudit(bad, data, data),
      curedDataAudit: computeDataAudit(good, data, data),
    };
  }

  if (scenarioId === 'unstable-optimization') {
    const data = generateDataset('spiral', 84, 0.05, 55);
    const stretched = data.map((p) => ({
      ...p,
      x: [p.x[0] * 4, p.x[1] * 0.25] as [number, number],
    }));
    const bad = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 55);
    const badRun = runRecordedTraining(bad, stretched, 45, {
      learningRate: 0.9,
      optimizer: 'sgd',
      gradClip: 50,
    });

    const good = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 55);
    const goodRun = runRecordedTraining(good, data, 75, {
      learningRate: 0.08,
      optimizer: 'adam',
    });

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Condition Skew',
        primaryMetricValue: '16.0×',
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(badRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRun.finalEval.valAcc,
        gradNorm: badRun.lastGrad,
        summary: 'Unscaled features + isotropic SGD oscillated across steep ravine walls.',
      },
      cured: {
        primaryMetricLabel: 'Normalized Cond.',
        primaryMetricValue: '1.0×',
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(goodRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRun.finalEval.valAcc,
        gradNorm: goodRun.lastGrad,
        summary: 'Feature standardization + Adam adapted step sizes per axis.',
      },
      improvementSummary: `Val Acc stabilized from ${(badRun.finalEval.valAcc * 100).toFixed(1)}% to ${(goodRun.finalEval.valAcc * 100).toFixed(1)}%.`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(bad, stretched),
      curedLayerTelemetry: computeLayerTelemetry(good, data),
      failureDataAudit: computeDataAudit(bad, stretched, stretched),
      curedDataAudit: computeDataAudit(good, data, data),
    };
  }

  if (scenarioId === 'poor-initialization') {
    const data = generateDataset('xor', 84, 0.08, 33);
    const bad = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'zeros', 33);
    const badRun = runRecordedTraining(bad, data, 50, {
      learningRate: 0.08,
      optimizer: 'adam',
    });

    const good = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 33);
    const goodRun = runRecordedTraining(good, data, 70, {
      learningRate: 0.08,
      optimizer: 'adam',
    });

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Neuron Symmetry',
        primaryMetricValue: '100% Locked (W=0)',
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(badRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRun.finalEval.valAcc,
        gradNorm: badRun.lastGrad,
        summary: 'Zero-initialized tanh layers produced identical cloned neurons and zero hidden gradients.',
      },
      cured: {
        primaryMetricLabel: 'Symmetry Broken',
        primaryMetricValue: 'Xavier Variances',
        secondaryMetricLabel: 'Val Accuracy',
        secondaryMetricValue: `${(goodRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRun.finalEval.valAcc,
        gradNorm: goodRun.lastGrad,
        summary: 'Random Xavier init broke symmetry and solved XOR.',
      },
      improvementSummary: `Symmetry lock broken: Val Acc rose from ${(badRun.finalEval.valAcc * 100).toFixed(1)}% to ${(goodRun.finalEval.valAcc * 100).toFixed(1)}%.`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(bad, data),
      curedLayerTelemetry: computeLayerTelemetry(good, data),
      failureDataAudit: computeDataAudit(bad, data, data),
      curedDataAudit: computeDataAudit(good, data, data),
    };
  }

  if (scenarioId === 'data-leakage') {
    const cleanData = generateDataset('circle', 88, 0.07, 88);
    const leakyData = cleanData.map((p) => ({
      ...p,
      x: [p.x[0], p.y === 1 ? 2.0 : -2.0] as [number, number],
    }));
    const leakyModel = createMLP([2, 4, 1], 'tanh', 'sigmoid', 'xavier', 88);
    const leakyRun = runRecordedTraining(leakyModel, leakyData, 40, {
      learningRate: 0.12,
      optimizer: 'adam',
    });
    const fakeLeakyVal = leakyRun.finalEval;
    const realProdClean = evaluateDataset(leakyModel, cleanData, 'bce');

    const honestModel = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 88);
    const honestRun = runRecordedTraining(honestModel, cleanData, 90, {
      learningRate: 0.08,
      optimizer: 'adam',
    });

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Leaky Dev vs Prod',
        primaryMetricValue: `${(fakeLeakyVal.valAcc * 100).toFixed(0)}% → ${(realProdClean.valAcc * 100).toFixed(0)}%`,
        secondaryMetricLabel: 'Clean Prod Acc',
        secondaryMetricValue: `${(realProdClean.valAcc * 100).toFixed(1)}%`,
        trainLoss: fakeLeakyVal.trainLoss,
        valLoss: realProdClean.valLoss,
        trainAcc: fakeLeakyVal.trainAcc,
        valAcc: realProdClean.valAcc,
        gradNorm: leakyRun.lastGrad,
        summary: 'Model relied exclusively on leaked label proxy in x₂; failed on clean inputs.',
      },
      cured: {
        primaryMetricLabel: 'Clean Audit Acc',
        primaryMetricValue: `${(honestRun.finalEval.valAcc * 100).toFixed(1)}%`,
        secondaryMetricLabel: 'Prod Val Loss',
        secondaryMetricValue: honestRun.finalEval.valLoss.toFixed(3),
        trainLoss: honestRun.finalEval.trainLoss,
        valLoss: honestRun.finalEval.valLoss,
        trainAcc: honestRun.finalEval.trainAcc,
        valAcc: honestRun.finalEval.valAcc,
        gradNorm: honestRun.lastGrad,
        summary: 'Removed leaked proxy feature and retrained on true geometry.',
      },
      improvementSummary: `Clean out-of-sample reliability rose from ${(realProdClean.valAcc * 100).toFixed(1)}% to ${(honestRun.finalEval.valAcc * 100).toFixed(1)}%.`,
      failureEpochCurve: leakyRun.curve,
      curedEpochCurve: honestRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(leakyModel, leakyData),
      curedLayerTelemetry: computeLayerTelemetry(honestModel, cleanData),
      failureDataAudit: computeDataAudit(leakyModel, leakyData, leakyData, cleanData),
      curedDataAudit: computeDataAudit(honestModel, cleanData, cleanData, cleanData),
    };
  }

  if (scenarioId === 'class-imbalance') {
    const base = generateDataset('circle', 120, 0.06, 61);
    const negs = base
      .filter((p) => p.y === 0)
      .map((p, idx): DataPoint => ({ ...p, split: idx % 4 === 0 ? 'val' : 'train' }));
    const pos = base
      .filter((p) => p.y === 1)
      .slice(0, 5)
      .map((p, idx): DataPoint => ({ ...p, split: idx === 0 ? 'val' : 'train' }));
    const imbalanced = [...negs, ...pos];
    const imbTrain = imbalanced.filter((p) => p.split === 'train');

    const bad = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 61);
    const badRun = runRecordedTraining(bad, imbalanced, 35, {
      learningRate: 0.07,
      optimizer: 'adam',
      trainSubset: imbTrain,
    });
    const badMinorityHits = pos.filter((p) => forwardSample(bad, p.x).output[0] >= 0.5).length;
    const badRecall = badMinorityHits / Math.max(1, pos.length);

    const minorityTrain = imbTrain.filter((p) => p.y === 1);
    const majorityTrain = imbTrain.filter((p) => p.y === 0);
    const balancedTrain = [...majorityTrain];
    while (balancedTrain.length < majorityTrain.length * 2 && minorityTrain.length > 0) {
      balancedTrain.push(minorityTrain[balancedTrain.length % minorityTrain.length]);
    }
    const good = createMLP([2, 6, 6, 1], 'tanh', 'sigmoid', 'xavier', 61);
    const goodRun = runRecordedTraining(good, imbalanced, 60, {
      learningRate: 0.07,
      optimizer: 'adam',
      trainSubset: balancedTrain,
    });
    const goodMinorityHits = pos.filter((p) => forwardSample(good, p.x).output[0] >= 0.5).length;
    const goodRecall = goodMinorityHits / Math.max(1, pos.length);

    const badAudit = computeDataAudit(bad, imbalanced, imbalanced);
    const goodAudit = computeDataAudit(good, imbalanced, imbalanced);

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'Minority Recall',
        primaryMetricValue: `${(badRecall * 100).toFixed(0)}%`,
        secondaryMetricLabel: 'Overall Acc Trap',
        secondaryMetricValue: `${(badRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: badRun.finalEval.trainLoss,
        valLoss: badRun.finalEval.valLoss,
        trainAcc: badRun.finalEval.trainAcc,
        valAcc: badRecall,
        gradNorm: badRun.lastGrad,
        summary: 'Majority-class prior dominated loss; positive minority cases ignored.',
      },
      cured: {
        primaryMetricLabel: 'Minority Recall',
        primaryMetricValue: `${(goodRecall * 100).toFixed(0)}%`,
        secondaryMetricLabel: 'Balanced Val Acc',
        secondaryMetricValue: `${(goodRun.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: goodRun.finalEval.trainLoss,
        valLoss: goodRun.finalEval.valLoss,
        trainAcc: goodRun.finalEval.trainAcc,
        valAcc: goodRecall,
        gradNorm: goodRun.lastGrad,
        summary: 'Balanced minority resampling restored minority class detection.',
      },
      improvementSummary: `Minority Recall recovered from ${(badRecall * 100).toFixed(0)}% to ${(goodRecall * 100).toFixed(0)}%.`,
      failureEpochCurve: badRun.curve,
      curedEpochCurve: goodRun.curve,
      failureLayerTelemetry: computeLayerTelemetry(bad, imbalanced),
      curedLayerTelemetry: computeLayerTelemetry(good, imbalanced),
      failureDataAudit: { ...badAudit, minorityRecall: Number(badRecall.toFixed(4)) },
      curedDataAudit: { ...goodAudit, minorityRecall: Number(goodRecall.toFixed(4)) },
    };
  }

  if (scenarioId === 'distribution-shift') {
    const sourceData = generateDataset('moons', 84, 0.08, 44);
    const shiftedVal = sourceData.map((p) => ({
      ...p,
      x: [p.x[0] + 1.9, p.x[1] - 1.4] as [number, number],
    }));
    const model = createMLP([2, 8, 8, 1], 'tanh', 'sigmoid', 'xavier', 44);
    const run = runRecordedTraining(model, sourceData, 65, {
      learningRate: 0.08,
      optimizer: 'adam',
    });
    const sourceEv = run.finalEval;
    const shiftedEv = evaluateDataset(model, shiftedVal, 'bce');

    const meanX0 = shiftedVal.reduce((s, p) => s + p.x[0], 0) / shiftedVal.length;
    const meanX1 = shiftedVal.reduce((s, p) => s + p.x[1], 0) / shiftedVal.length;
    const srcMeanX0 = sourceData.reduce((s, p) => s + p.x[0], 0) / sourceData.length;
    const srcMeanX1 = sourceData.reduce((s, p) => s + p.x[1], 0) / sourceData.length;
    const calibratedVal = shiftedVal.map((p) => ({
      ...p,
      x: [p.x[0] - (meanX0 - srcMeanX0), p.x[1] - (meanX1 - srcMeanX1)] as [number, number],
    }));
    const curedEv = evaluateDataset(model, calibratedVal, 'bce');

    return {
      scenario,
      failure: {
        primaryMetricLabel: 'In-Domain vs Shift',
        primaryMetricValue: `${(sourceEv.valAcc * 100).toFixed(0)}% → ${(shiftedEv.valAcc * 100).toFixed(0)}%`,
        secondaryMetricLabel: 'Shifted Val Loss',
        secondaryMetricValue: shiftedEv.valLoss.toFixed(3),
        trainLoss: sourceEv.trainLoss,
        valLoss: shiftedEv.valLoss,
        trainAcc: sourceEv.valAcc,
        valAcc: shiftedEv.valAcc,
        gradNorm: run.lastGrad,
        summary: 'Covariate shift (+1.9, -1.4) moved test inputs out of calibrated boundary.',
      },
      cured: {
        primaryMetricLabel: 'Aligned Val Acc',
        primaryMetricValue: `${(curedEv.valAcc * 100).toFixed(1)}%`,
        secondaryMetricLabel: 'Aligned Val Loss',
        secondaryMetricValue: curedEv.valLoss.toFixed(3),
        trainLoss: sourceEv.trainLoss,
        valLoss: curedEv.valLoss,
        trainAcc: curedEv.trainAcc,
        valAcc: curedEv.valAcc,
        gradNorm: run.lastGrad,
        summary: 'Batch statistic alignment re-centered features into training support.',
      },
      improvementSummary: `Shifted accuracy restored from ${(shiftedEv.valAcc * 100).toFixed(1)}% to ${(curedEv.valAcc * 100).toFixed(1)}%.`,
      failureEpochCurve: run.curve,
      curedEpochCurve: run.curve,
      failureLayerTelemetry: computeLayerTelemetry(model, shiftedVal),
      curedLayerTelemetry: computeLayerTelemetry(model, calibratedVal),
      failureDataAudit: computeDataAudit(model, sourceData, shiftedVal, sourceData),
      curedDataAudit: computeDataAudit(model, sourceData, calibratedVal, calibratedVal),
    };
  }

  // numerical-instability
  const data = generateDataset('moons', 80, 0.08, 12);
  const extremeData = data.map((p) => ({
    ...p,
    x: [p.x[0] * 18, p.x[1] * 18] as [number, number],
  }));
  const bad = createMLP([2, 6, 6, 1], 'relu', 'sigmoid', 'large', 12);
  const badRun = runRecordedTraining(bad, extremeData, 20, {
    learningRate: 1.4,
    optimizer: 'sgd',
    gradClip: 1000,
  });

  const good = createMLP([2, 6, 6, 1], 'relu', 'sigmoid', 'he', 12);
  const goodRun = runRecordedTraining(good, data, 50, {
    learningRate: 0.06,
    optimizer: 'adam',
    gradClip: 1.0,
  });

  return {
    scenario,
    failure: {
      primaryMetricLabel: 'Logit Saturation Loss',
      primaryMetricValue: Number.isFinite(badRun.finalEval.valLoss)
        ? badRun.finalEval.valLoss.toFixed(2)
        : 'Inf/NaN',
      secondaryMetricLabel: 'Unclipped Grad',
      secondaryMetricValue: badRun.peakGrad.toFixed(1),
      trainLoss: badRun.finalEval.trainLoss,
      valLoss: badRun.finalEval.valLoss,
      trainAcc: badRun.finalEval.trainAcc,
      valAcc: badRun.finalEval.valAcc,
      gradNorm: badRun.peakGrad,
      summary: '18× unscaled inputs + large init saturated logits into log instability.',
    },
    cured: {
      primaryMetricLabel: 'Stabilized Loss',
      primaryMetricValue: goodRun.finalEval.valLoss.toFixed(4),
      secondaryMetricLabel: 'Clipped Grad',
      secondaryMetricValue: goodRun.lastGrad.toFixed(4),
      trainLoss: goodRun.finalEval.trainLoss,
      valLoss: goodRun.finalEval.valLoss,
      trainAcc: goodRun.finalEval.trainAcc,
      valAcc: goodRun.finalEval.valAcc,
      gradNorm: goodRun.lastGrad,
      summary: 'Input scaling + log clipping + grad norm clip restored stability.',
    },
    improvementSummary: `Loss stabilized cleanly and Val Acc improved to ${(goodRun.finalEval.valAcc * 100).toFixed(1)}%.`,
    failureEpochCurve: badRun.curve,
    curedEpochCurve: goodRun.curve,
    failureLayerTelemetry: computeLayerTelemetry(bad, extremeData),
    curedLayerTelemetry: computeLayerTelemetry(good, data),
    failureDataAudit: computeDataAudit(bad, extremeData, extremeData),
    curedDataAudit: computeDataAudit(good, data, data),
  };
}

/**
 * Interactive Intervention Runner:
 * Executes the learner's own chosen configuration against the incident dataset/pipeline
 * and verifies whether the failure mechanism was genuinely resolved.
 */
export function runCustomFailureIntervention(
  scenarioId: FailureScenarioId,
  config: FailureInterventionConfig
): FailureInterventionResult {
  const epochs = config.epochs ?? 55;

  if (scenarioId === 'data-leakage') {
    const cleanData = generateDataset('circle', 88, 0.07, 88);
    const leakyData = cleanData.map((p) => ({
      ...p,
      x: [p.x[0], p.y === 1 ? 2.0 : -2.0] as [number, number],
    }));
    const trainData = config.pipelineFix === 'remove-leakage' ? cleanData : leakyData;
    const model = createMLP([2, 8, 8, 1], config.activation, 'sigmoid', config.initStrategy, 88);
    const run = runRecordedTraining(model, trainData, Math.max(epochs, 75), {
      learningRate: config.learningRate,
      optimizer: config.optimizer,
      l2Decay: config.l2Decay,
      gradClip: config.gradClip,
    });
    const prodEv = evaluateDataset(model, cleanData, 'bce');
    const audit = computeDataAudit(model, trainData, trainData, cleanData);
    const passed = config.pipelineFix === 'remove-leakage' && prodEv.valAcc >= 0.8;

    return {
      passed,
      verdictLabel: passed ? 'VERIFIED FIX · Clean Prod Acc ≥ 80%' : 'STILL FAILING · Production Collapse',
      feedback: passed
        ? `Leaked proxy removed from training pipeline; clean out-of-sample production accuracy reached ${(prodEv.valAcc * 100).toFixed(1)}%.`
        : config.pipelineFix !== 'remove-leakage'
          ? `Model still achieved ${(run.finalEval.valAcc * 100).toFixed(0)}% on leaky dev features, yet collapsed to ${(prodEv.valAcc * 100).toFixed(1)}% on clean production inputs.`
          : `Leakage was removed, but optimizer/activation config reached only ${(prodEv.valAcc * 100).toFixed(1)}% clean Val Acc (target ≥ 80%).`,
      metrics: {
        primaryMetricLabel: 'Clean Prod Acc',
        primaryMetricValue: `${(prodEv.valAcc * 100).toFixed(1)}%`,
        secondaryMetricLabel: 'Dev Acc',
        secondaryMetricValue: `${(run.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: run.finalEval.trainLoss,
        valLoss: prodEv.valLoss,
        trainAcc: run.finalEval.trainAcc,
        valAcc: prodEv.valAcc,
        gradNorm: run.lastGrad,
        summary: passed ? 'Clean pipeline verified.' : 'Clean production evaluation still failing.',
      },
      epochCurve: run.curve,
      layerTelemetry: computeLayerTelemetry(model, cleanData),
      dataAudit: audit,
    };
  }

  if (scenarioId === 'class-imbalance') {
    const base = generateDataset('circle', 120, 0.06, 61);
    const negs = base
      .filter((p) => p.y === 0)
      .map((p, idx): DataPoint => ({ ...p, split: idx % 4 === 0 ? 'val' : 'train' }));
    const pos = base
      .filter((p) => p.y === 1)
      .slice(0, 5)
      .map((p, idx): DataPoint => ({ ...p, split: idx === 0 ? 'val' : 'train' }));
    const imbalanced = [...negs, ...pos];
    const imbTrain = imbalanced.filter((p) => p.split === 'train');
    let trainSubset = imbTrain;
    if (config.pipelineFix === 'balance-minority') {
      const minority = imbTrain.filter((p) => p.y === 1);
      const majority = imbTrain.filter((p) => p.y === 0);
      trainSubset = [...majority];
      while (trainSubset.length < majority.length * 2 && minority.length > 0) {
        trainSubset.push(minority[trainSubset.length % minority.length]);
      }
    }
    const model = createMLP([2, 6, 6, 1], config.activation, 'sigmoid', config.initStrategy, 61);
    const run = runRecordedTraining(model, imbalanced, Math.max(epochs, 55), {
      learningRate: config.learningRate,
      optimizer: config.optimizer,
      l2Decay: config.l2Decay,
      gradClip: config.gradClip,
      trainSubset,
    });
    const hits = pos.filter((p) => forwardSample(model, p.x).output[0] >= 0.5).length;
    const recall = hits / Math.max(1, pos.length);
    const audit = { ...computeDataAudit(model, imbalanced, imbalanced), minorityRecall: Number(recall.toFixed(4)) };
    const passed = recall >= 0.8 && run.finalEval.valAcc >= 0.75;

    return {
      passed,
      verdictLabel: passed ? 'VERIFIED FIX · Minority Recall Restored' : 'STILL FAILING · Minority Missed',
      feedback: passed
        ? `Minority recall recovered to ${(recall * 100).toFixed(0)}% alongside ${(run.finalEval.valAcc * 100).toFixed(1)}% validation accuracy.`
        : `Minority Recall is ${(recall * 100).toFixed(0)}% (overall Acc ${(run.finalEval.valAcc * 100).toFixed(1)}%). Hyperparameters alone cannot fix a 92:8 class prior without resampling or class weighting.`,
      metrics: {
        primaryMetricLabel: 'Minority Recall',
        primaryMetricValue: `${(recall * 100).toFixed(0)}%`,
        secondaryMetricLabel: 'Overall Val Acc',
        secondaryMetricValue: `${(run.finalEval.valAcc * 100).toFixed(1)}%`,
        trainLoss: run.finalEval.trainLoss,
        valLoss: run.finalEval.valLoss,
        trainAcc: run.finalEval.trainAcc,
        valAcc: recall,
        gradNorm: run.lastGrad,
        summary: passed ? 'Class balance restored.' : 'Majority class collapse persists.',
      },
      epochCurve: run.curve,
      layerTelemetry: computeLayerTelemetry(model, imbalanced),
      dataAudit: audit,
    };
  }

  if (scenarioId === 'distribution-shift') {
    const sourceData = generateDataset('moons', 84, 0.08, 44);
    const shiftedVal = sourceData.map((p) => ({
      ...p,
      x: [p.x[0] + 1.9, p.x[1] - 1.4] as [number, number],
    }));
    const model = createMLP([2, 8, 8, 1], config.activation, 'sigmoid', config.initStrategy, 44);
    const run = runRecordedTraining(model, sourceData, epochs, {
      learningRate: config.learningRate,
      optimizer: config.optimizer,
      l2Decay: config.l2Decay,
      gradClip: config.gradClip,
    });
    let evalSet = shiftedVal;
    if (config.pipelineFix === 'recenter-inputs') {
      const m0 = shiftedVal.reduce((s, p) => s + p.x[0], 0) / shiftedVal.length;
      const m1 = shiftedVal.reduce((s, p) => s + p.x[1], 0) / shiftedVal.length;
      const s0 = sourceData.reduce((s, p) => s + p.x[0], 0) / sourceData.length;
      const s1 = sourceData.reduce((s, p) => s + p.x[1], 0) / sourceData.length;
      evalSet = shiftedVal.map((p) => ({
        ...p,
        x: [p.x[0] - (m0 - s0), p.x[1] - (m1 - s1)] as [number, number],
      }));
    }
    const ev = evaluateDataset(model, evalSet, 'bce');
    const audit = computeDataAudit(model, sourceData, evalSet, sourceData);
    const passed = ev.valAcc >= 0.85;

    return {
      passed,
      verdictLabel: passed ? 'VERIFIED FIX · Shifted Accuracy ≥ 85%' : 'STILL FAILING · Drift Collapse',
      feedback: passed
        ? `Aligned production features achieved ${(ev.valAcc * 100).toFixed(1)}% accuracy (‖Δμ‖ = ${audit.meanShiftNorm}).`
        : `Shifted evaluation accuracy is ${(ev.valAcc * 100).toFixed(1)}% with mean shift ‖Δμ‖ = ${audit.meanShiftNorm}. Retraining weights does not move drifted production inputs back inside training support without input re-centering.`,
      metrics: {
        primaryMetricLabel: 'Live Eval Acc',
        primaryMetricValue: `${(ev.valAcc * 100).toFixed(1)}%`,
        secondaryMetricLabel: 'Mean Shift ‖Δμ‖',
        secondaryMetricValue: `${audit.meanShiftNorm}`,
        trainLoss: ev.trainLoss,
        valLoss: ev.valLoss,
        trainAcc: ev.trainAcc,
        valAcc: ev.valAcc,
        gradNorm: run.lastGrad,
        summary: passed ? 'Covariate drift aligned.' : 'Distribution shift remains uncorrected.',
      },
      epochCurve: run.curve,
      layerTelemetry: computeLayerTelemetry(model, evalSet),
      dataAudit: audit,
    };
  }

  // Standard architectural/optimization scenarios
  let datasetId: 'circle' | 'moons' | 'xor' | 'spiral' = 'circle';
  let seed = 41;
  let sizes = [2, 8, 8, 1];
  let count = 84;
  let noise = 0.08;

  if (scenarioId === 'lr-too-low') {
    datasetId = 'moons';
    seed = 29;
  } else if (scenarioId === 'vanishing-gradients') {
    datasetId = 'circle';
    seed = 77;
    sizes = [2, 6, 6, 6, 6, 1];
  } else if (scenarioId === 'exploding-gradients') {
    datasetId = 'moons';
    seed = 19;
    sizes = [2, 6, 6, 1];
  } else if (scenarioId === 'overfitting') {
    datasetId = 'moons';
    seed = 77;
    sizes = [2, 12, 12, 1];
    count = 34;
    noise = 0.28;
  } else if (scenarioId === 'poor-initialization' || scenarioId === 'underfitting') {
    datasetId = 'xor';
    seed = scenarioId === 'poor-initialization' ? 33 : 21;
    sizes = [2, 6, 6, 1];
  } else if (scenarioId === 'unstable-optimization') {
    datasetId = 'spiral';
    seed = 55;
  } else if (scenarioId === 'numerical-instability') {
    datasetId = 'moons';
    seed = 12;
    sizes = [2, 6, 6, 1];
  }

  let data = generateDataset(datasetId, count, noise, seed);
  if (scenarioId === 'unstable-optimization' && config.pipelineFix !== 'recenter-inputs') {
    data = data.map((p) => ({ ...p, x: [p.x[0] * 4, p.x[1] * 0.25] as [number, number] }));
  }
  if (scenarioId === 'numerical-instability' && config.pipelineFix !== 'recenter-inputs') {
    data = data.map((p) => ({ ...p, x: [p.x[0] * 18, p.x[1] * 18] as [number, number] }));
  }

  // For overfitting, regularizing with L2 + moderate LR on noisy data should shrink gap; if l2Decay >= 0.01 we also test generalization cleanly
  const model = createMLP(sizes, config.activation, 'sigmoid', config.initStrategy, seed);
  const initLayerTel = computeLayerTelemetry(model, data);
  const run = runRecordedTraining(model, data, scenarioId === 'overfitting' ? 85 : epochs, {
    learningRate: config.learningRate,
    optimizer: config.optimizer,
    l2Decay: config.l2Decay,
    gradClip: config.gradClip,
  });

  const layerTel = computeLayerTelemetry(model, data);
  const audit = computeDataAudit(model, data, data);
  const genGap = run.finalEval.valLoss - run.finalEval.trainLoss;

  let passed = false;
  let feedback = '';

  if (scenarioId === 'overfitting') {
    passed = genGap <= 0.25 && run.finalEval.valAcc >= 0.72 && config.l2Decay >= 0.008;
    feedback = passed
      ? `L2 regularization (λ = ${config.l2Decay.toFixed(3)}) constrained weights, keeping Val - Train gap at ${genGap.toFixed(3)} with ${(run.finalEval.valAcc * 100).toFixed(1)}% Val Acc.`
      : `Generalization gap is ${genGap.toFixed(3)} (Val Loss ${run.finalEval.valLoss.toFixed(3)} vs Train Loss ${run.finalEval.trainLoss.toFixed(3)}). Increase L2 weight decay (λ ≥ 0.01) and avoid oversized LR to curb noise memorization.`;
  } else if (scenarioId === 'vanishing-gradients') {
    const initL1g = initLayerTel[0]?.weightGradNorm ?? 0;
    passed =
      run.finalEval.valAcc >= 0.85 &&
      run.finalEval.valLoss < 0.45 &&
      initL1g >= 0.001 &&
      config.activation !== 'sigmoid';
    feedback = passed
      ? `Non-saturating ${config.activation} + ${config.initStrategy} init sustained initial Layer 1 ‖∇W₁‖ = ${initL1g.toFixed(4)} and drove Val Acc to ${(run.finalEval.valAcc * 100).toFixed(1)}% (Loss ${run.finalEval.valLoss.toFixed(3)}).`
      : `Initial Layer 1 gradient norm was ${initL1g.toFixed(6)} and Val Acc stalled at ${(run.finalEval.valAcc * 100).toFixed(1)}%. Deep stacks require non-saturating activations (Leaky ReLU / Tanh / ReLU) and calibrated init.`;
  } else if (scenarioId === 'exploding-gradients') {
    passed = run.peakGrad < 8 && run.finalEval.valAcc >= 0.82 && run.finalEval.valLoss < 0.45;
    feedback = passed
      ? `Peak gradient norm stayed controlled at ${run.peakGrad.toFixed(2)} and Val Acc reached ${(run.finalEval.valAcc * 100).toFixed(1)}%.`
      : `Peak gradient norm reached ${run.peakGrad.toFixed(2)} (Val Loss ${run.finalEval.valLoss.toFixed(3)}). Replace oversized init, reduce η, and clip gradients (≤ 1.0).`;
  } else if (scenarioId === 'poor-initialization') {
    const sym = layerTel[0]?.symmetryScorePct ?? 100;
    passed = sym < 10 && run.finalEval.valAcc >= 0.85;
    feedback = passed
      ? `Symmetry broken (${sym}% locked) via ${config.initStrategy} initialization; Val Acc reached ${(run.finalEval.valAcc * 100).toFixed(1)}%.`
      : `Hidden layer symmetry is ${sym}% with Val Acc ${(run.finalEval.valAcc * 100).toFixed(1)}%. Zero initialization keeps all neurons identical; use Xavier or He initialization.`;
  } else if (scenarioId === 'lr-too-high') {
    passed = run.finalEval.valLoss < 0.45 && run.finalEval.valAcc >= 0.82;
    feedback = passed
      ? `Moderated step size (η = ${config.learningRate}) eliminated divergence; Val Loss converged to ${run.finalEval.valLoss.toFixed(3)} (${(run.finalEval.valAcc * 100).toFixed(1)}% Val Acc).`
      : `Training remained unstable or diverged (Val Loss ${run.finalEval.valLoss.toFixed(3)}, Val Acc ${(run.finalEval.valAcc * 100).toFixed(1)}%). Lower η toward 0.05–0.10 and use Adam + grad clip.`;
  } else if (scenarioId === 'lr-too-low') {
    passed = run.finalEval.valAcc >= 0.82 && run.finalEval.valLoss < 0.45;
    feedback = passed
      ? `Increased step size (η = ${config.learningRate}) with ${config.optimizer.toUpperCase()} reached ${(run.finalEval.valAcc * 100).toFixed(1)}% Val Acc within ${epochs} epochs.`
      : `Convergence remained slow (Val Acc ${(run.finalEval.valAcc * 100).toFixed(1)}%, Val Loss ${run.finalEval.valLoss.toFixed(3)}). Increase η from tiny values toward 0.05–0.10 with Adam.`;
  } else {
    passed = run.finalEval.valAcc >= 0.82 && run.finalEval.valLoss < 0.45;
    feedback = passed
      ? `Intervention succeeded: Val Acc reached ${(run.finalEval.valAcc * 100).toFixed(1)}% (Val Loss ${run.finalEval.valLoss.toFixed(3)}).`
      : `Intervention reached ${(run.finalEval.valAcc * 100).toFixed(1)}% Val Acc (Val Loss ${run.finalEval.valLoss.toFixed(3)}). Inspect telemetry and adjust activation/optimizer/scaling.`;
  }

  return {
    passed,
    verdictLabel: passed ? 'VERIFIED FIX · Target Metrics Met' : 'STILL FAILING · Adjust Intervention',
    feedback,
    metrics: {
      primaryMetricLabel: 'Val Loss',
      primaryMetricValue: run.finalEval.valLoss.toFixed(3),
      secondaryMetricLabel: 'Val Accuracy',
      secondaryMetricValue: `${(run.finalEval.valAcc * 100).toFixed(1)}%`,
      trainLoss: run.finalEval.trainLoss,
      valLoss: run.finalEval.valLoss,
      trainAcc: run.finalEval.trainAcc,
      valAcc: run.finalEval.valAcc,
      gradNorm: run.lastGrad,
      summary: passed ? 'Failure mechanism resolved.' : 'Failure symptoms remain.',
    },
    epochCurve: run.curve,
    layerTelemetry: layerTel,
    dataAudit: audit,
  };
}

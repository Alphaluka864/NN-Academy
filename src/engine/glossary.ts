import { GlossaryTermEntry, LabId } from '../types/academy';

export const GLOSSARY_TERMS: GlossaryTermEntry[] = [
  {
    id: 'weight',
    term: 'Weight',
    symbol: 'w / W',
    beginnerExplanation: 'A numerical value controlling how strongly an input influences a neuron’s calculation.',
    analogy: 'Like a volume knob on a mixing console: turning it up amplifies that signal; turning it negative inverts its vote.',
    mathNotation: 'z = Σᵢ (wᵢ · xᵢ) + b',
    visualExample: 'If input x = 2 and weight w = 3, the weighted contribution is 2 × 3 = 6. Increasing w by 1 adds +2 (= x).',
    technicalDefinition: 'A learnable scalar or matrix entry scaling pre-synaptic activations via inner products Wx in affine transformations, updated during optimization via w ← w − η · ∂L/∂w.',
    relatedLabs: ['neuron', 'math-lab', 'network-builder', 'forward-prop', 'backprop'],
  },
  {
    id: 'bias',
    term: 'Bias',
    symbol: 'b',
    beginnerExplanation: 'An additional constant value added after multiplying inputs by weights, shifting the neuron’s threshold.',
    analogy: 'Like a spring preload on a scale: it shifts the zero point so the neuron activates earlier or requires stronger evidence.',
    mathNotation: 'z = wᵀx + b; boundary at wᵀx + b = 0',
    visualExample: 'With x = 2, w = 3, and b = 1: z = (2 × 3) + 1 = 7. With b = −7, the neuron sits exactly on the decision threshold z = 0.',
    technicalDefinition: 'An additive learnable offset vector translating the affine hyperplane away from the origin, preventing zero-input collapse.',
    relatedLabs: ['neuron', 'activations', 'network-builder', 'backprop'],
  },
  {
    id: 'activation',
    term: 'Activation Function',
    symbol: 'σ(z) / f(z)',
    beginnerExplanation: 'A mathematical rule applied to a neuron’s weighted sum to produce its output signal.',
    analogy: 'Like a dimmer switch or threshold gate that converts raw accumulated evidence into a shaped output signal.',
    mathNotation: 'a = f(z), e.g., ReLU(z) = max(0, z), σ(z) = 1 / (1 + e⁻ᶻ)',
    visualExample: 'For z = −2.0: Linear gives −2.0, ReLU outputs 0, Tanh outputs −0.964, Sigmoid outputs 0.119.',
    technicalDefinition: 'An element-wise nonlinear mapping applied to pre-activations z enabling universal function approximation beyond stacked linear maps.',
    relatedLabs: ['activations', 'neuron', 'network-builder', 'forward-prop', 'training-failure'],
  },
  {
    id: 'gradient',
    term: 'Gradient',
    symbol: '∇L / ∂L/∂θ',
    beginnerExplanation: 'A directional measurement showing how much the loss changes when a specific parameter increases slightly.',
    analogy: 'Like checking the steepness and uphill direction under your boots in fog so you know which way is downhill.',
    mathNotation: '∇_W L = [∂L/∂Wᵢⱼ] ∈ ℝ^{out × in}',
    visualExample: 'If ∂L/∂w₁ = −0.32, increasing w₁ slightly reduces loss L; gradient descent steps opposite the gradient: w₁ ← w₁ − η(−0.32).',
    technicalDefinition: 'The vector/tensor of partial derivatives of the scalar objective L with respect to each parameter, computed analytically via reverse-mode automatic differentiation.',
    relatedLabs: ['backprop', 'optimizers', 'loss-lab', 'debugger-arch-lab', 'training-failure'],
  },
  {
    id: 'epoch',
    term: 'Epoch',
    symbol: 'E',
    beginnerExplanation: 'One complete pass through every training example in the dataset.',
    analogy: 'Like reviewing an entire deck of flashcards from card 1 to the last card once.',
    mathNotation: '1 Epoch = ⌈N_train / B⌉ mini-batch optimizer steps',
    visualExample: 'With 80 training samples and batch size B = 16, 1 epoch executes 5 parameter-update iterations.',
    technicalDefinition: 'A single full traversal of the empirical training distribution partition; distinct from an iteration (one mini-batch gradient update).',
    relatedLabs: ['training-failure', 'optimizers', 'network-builder', 'research-lab'],
  },
  {
    id: 'tensor',
    term: 'Tensor',
    symbol: 'X ∈ ℝ^{B×D}',
    beginnerExplanation: 'A structured multi-dimensional container of numbers (scalars, vectors, matrices, or higher-dimensional arrays).',
    analogy: 'Like an organized spreadsheet (2D) or stack of spreadsheets (3D/4D) where every slot has a fixed coordinate and shape.',
    mathNotation: 'Rank-0 scalar, Rank-1 vector [D], Rank-2 matrix [B, D], Rank-4 image [B, C, H, W]',
    visualExample: 'A mini-batch of 16 samples with 4 hidden units is a [16, 4] tensor requiring 16 × 4 × 4 bytes = 256 B in FP32.',
    technicalDefinition: 'A typed multidimensional array with explicit shape, stride, dtype (FP32/FP16/INT8), and memory layout passed through computational graph operators.',
    relatedLabs: ['forward-prop', 'debugger-arch-lab', 'cnn-lab', 'hardware-lab', 'math-lab'],
  },
  {
    id: 'loss',
    term: 'Loss Function',
    symbol: 'L(ŷ, y)',
    beginnerExplanation: 'A numerical score measuring how wrong the network’s prediction is compared to the true target.',
    analogy: 'Like a scoring gauge on an archer’s target: 0 means dead center; larger numbers indicate greater error.',
    mathNotation: 'MSE = (ŷ − y)², BCE = −[y log(ŷ) + (1−y) log(1−ŷ)]',
    visualExample: 'When y = 1 and ŷ = 0.05 (confident mistake), MSE is 0.9025 while BCE surges to 2.996.',
    technicalDefinition: 'A differentiable scalar objective functional mapping predictions and ground-truth labels to a real cost whose expectation empirical risk minimization minimizes.',
    relatedLabs: ['loss-lab', 'backprop', 'optimizers', 'training-failure'],
  },
  {
    id: 'learning-rate',
    term: 'Learning Rate',
    symbol: 'η',
    beginnerExplanation: 'Controls how large a step the optimizer takes when updating weights using the gradient.',
    analogy: 'Like stride length when walking down a valley: too tiny takes forever; too huge overshoots to the opposite cliff.',
    mathNotation: 'θ_{t+1} = θ_t − η · ∇L(θ_t)',
    visualExample: 'If w = 0.5, ∂L/∂w = −0.4, and η = 0.1, the next weight is 0.5 − 0.1×(−0.4) = 0.54.',
    technicalDefinition: 'The scalar step-size hyperparameter scaling parameter updates along the descent direction; governs stability bounded by 2 / λ_max(Hessian).',
    relatedLabs: ['optimizers', 'training-failure', 'backprop', 'debugger-arch-lab'],
  },
  {
    id: 'backpropagation',
    term: 'Backpropagation',
    symbol: 'δ^{[l]}',
    beginnerExplanation: 'The procedure that sends error responsibility backward from the loss to every earlier weight.',
    analogy: 'Like tracing a late delivery back through shipping, sorting, and packing to see how much each stage contributed to the delay.',
    mathNotation: 'δ^{[l]} = ((W^{[l+1]})ᵀ δ^{[l+1]}) ⊙ f\'(z^{[l]})',
    visualExample: 'If dL/da = −1.25 and sigmoid slope da/dz = 0.21, then δ = −1.25 × 0.21 = −0.2625.',
    technicalDefinition: 'Reverse-mode automatic differentiation propagating scalar loss sensitivities through intermediate activation caches to yield exact parameter gradients in O(1) backward passes.',
    relatedLabs: ['backprop', 'debugger-arch-lab', 'network-builder', 'python-lab'],
  },
  {
    id: 'chain-rule',
    term: 'Chain Rule',
    symbol: '∂L/∂w',
    beginnerExplanation: 'The rule that multiplies step-by-step sensitivities together along a path of connected operations.',
    analogy: 'If turning gear A turns gear B twice as fast, and gear B turns gear C three times as fast, gear A turns C 2 × 3 = 6 times as fast.',
    mathNotation: '∂L/∂w = (∂L/∂a) · (∂a/∂z) · (∂z/∂w)',
    visualExample: 'With dL/da = −1.0, da/dz = 0.25, and dz/dw = x = 2.0, ∂L/∂w = (−1.0)(0.25)(2.0) = −0.50.',
    technicalDefinition: 'The multivariable Jacobian composition identity enabling exact differentiation of arbitrary directed acyclic computation graphs.',
    relatedLabs: ['backprop', 'math-lab', 'activations', 'rnn-lab'],
  },
  {
    id: 'vanishing-gradient',
    term: 'Vanishing Gradient',
    symbol: '‖∇W₁‖ → 0',
    beginnerExplanation: 'When gradients shrink toward zero as they travel backward through many layers or timesteps, freezing early weights.',
    analogy: 'Like whispering a message down a line of 10 people where each person speaks 25% quieter—by person 1, nothing is heard.',
    mathNotation: '∏_{l=1}^D |f\'(z^{[l]})| ≤ (0.25)^D for Sigmoid',
    visualExample: 'After 8 saturated sigmoid layers (max slope 0.25), 0.25⁸ = 0.000015 (0.0015% of the output signal survives).',
    technicalDefinition: 'Exponential attenuation of backpropagated Jacobians caused by repeated contraction factors < 1 (e.g., saturated sigmoid/tanh or recurrent spectral radius ρ(W_hh) < 1).',
    relatedLabs: ['activations', 'training-failure', 'debugger-arch-lab', 'rnn-lab', 'lstm-lab'],
  },
  {
    id: 'overfitting',
    term: 'Overfitting',
    symbol: 'L_val ≫ L_train',
    beginnerExplanation: 'When a model memorizes random noise in training examples instead of learning patterns that work on new data.',
    analogy: 'Like memorizing the exact wording of practice test answers without understanding how to solve new questions.',
    mathNotation: 'Generalization Gap = E_val[L] − E_train[L] > 0',
    visualExample: 'Training accuracy hits 99% (loss 0.04) while validation accuracy stagnates at 68% (loss 0.92).',
    technicalDefinition: 'Excessive hypothesis variance relative to sample size causing low empirical training risk alongside deteriorating out-of-sample generalization error.',
    relatedLabs: ['training-failure', 'data-engineering-lab', 'research-lab', 'network-builder'],
  },
  {
    id: 'convolution-kernel',
    term: 'Convolution Kernel',
    symbol: 'K ∈ ℝ^{k×k}',
    beginnerExplanation: 'A small grid of weights that slides across an image to detect local features like edges or corners.',
    analogy: 'Like sliding a stencil across a blueprint to highlight every vertical line regardless of where it sits.',
    mathNotation: 'O[r,c] = ∑_{u,v} I[r·s+u, c·s+v] · K[u,v]',
    visualExample: 'An 8×8 image with padding P=1, stride S=1, and a 3×3 Sobel kernel produces an ⌊(8+2−3)/1⌋+1 = 8×8 feature map.',
    technicalDefinition: 'A translation-equivariant local linear operator sharing spatial weights across receptive field patches.',
    relatedLabs: ['cnn-lab', 'forward-prop'],
  },
  {
    id: 'attention-weight',
    term: 'Self-Attention Weight',
    symbol: 'α_{ij}',
    beginnerExplanation: 'A normalized probability showing how much token i focuses on token j when building its contextual representation.',
    analogy: 'Like highlighting the specific earlier words in a paragraph that clarify what a pronoun refers to.',
    mathNotation: 'Attention(Q,K,V) = softmax(QKᵀ / √d_k) V',
    visualExample: 'In causal decoding, future keys (j > i) are masked to −∞ so softmax assigns α_{ij} = 0.',
    technicalDefinition: 'Content-addressed soft routing coefficients derived from scaled query-key inner products normalized via row-wise softmax.',
    relatedLabs: ['transformer-lab', 'advanced-arch-lab', 'research-lab'],
  },
  {
    id: 'arithmetic-intensity',
    term: 'Arithmetic Intensity',
    symbol: 'AI = FLOPs / Bytes',
    beginnerExplanation: 'Measures how much math work a chip performs for every byte of memory it has to move.',
    analogy: 'Like cooking steps per trip to the pantry: lots of chopping per trip is compute-bound; running back for one spice at a time is memory-bound.',
    mathNotation: 'AI = F_ops / (Bytes_weights + Bytes_activations)',
    visualExample: 'Increasing batch size N reuses loaded weights across N samples, raising arithmetic intensity and GPU utilization.',
    technicalDefinition: 'The ratio of floating-point operations to memory traffic bytes governing whether kernel throughput is capped by memory bandwidth or peak tensor compute on the roofline.',
    relatedLabs: ['hardware-lab', 'systems-mlops', 'debugger-arch-lab'],
  },
  {
    id: 'distribution-shift',
    term: 'Distribution Shift',
    symbol: 'P_prod(x) ≠ P_train(x)',
    beginnerExplanation: 'When real-world incoming data looks systematically different from the data the model was trained on.',
    analogy: 'Training a weather model solely on summer sunny days and deploying it in winter snowstorms.',
    mathNotation: 'PSI = ∑ (P_prod − P_train) · ln(P_prod / P_train)',
    visualExample: 'A Population Stability Index (PSI) > 0.25 signals severe covariate shift requiring canary rollback or retraining.',
    technicalDefinition: 'Non-stationarity between source training distribution and target deployment distribution (covariate shift, label shift, or concept drift).',
    relatedLabs: ['training-failure', 'systems-mlops', 'data-engineering-lab'],
  },
  {
    id: 'ablation-study',
    term: 'Controlled Ablation Study',
    symbol: 'Δ = μ_var − μ_base',
    beginnerExplanation: 'Testing one single change at a time while holding everything else constant so you know what actually caused the improvement.',
    analogy: 'Changing only the oven temperature—not also swapping the flour—when testing why a loaf rose higher.',
    mathNotation: 'Same dataset split, seed set S, and hyperparameters except factor f',
    visualExample: 'Switching only Activation (Sigmoid → Tanh) across 3 matched seeds isolates activation impact from width or optimizer confounds.',
    technicalDefinition: 'A controlled comparative experiment isolating a single independent variable under matched random seeds to test causal attribution with paired effect sizes.',
    relatedLabs: ['research-lab', 'training-failure', 'debugger-arch-lab'],
  },
  {
    id: 'data-leakage',
    term: 'Data Leakage',
    symbol: 'D_train ∩ D_eval ≠ ∅',
    beginnerExplanation: 'When information from the validation or test set accidentally sneaks into training or preprocessing, inflating scores.',
    analogy: 'Accidentally studying the exact final exam questions before taking the exam.',
    mathNotation: 'μ_fit, σ_fit must be computed strictly on D_train',
    visualExample: 'Normalizing across train+val leaks validation statistics; dev accuracy looks like 94% while clean production drops to 61%.',
    technicalDefinition: 'Contamination of training features, normalization statistics, or splits by target or evaluation-partition information.',
    relatedLabs: ['data-engineering-lab', 'training-failure'],
  },
];

function enrichGlossaryTerm(entry: GlossaryTermEntry): Required<GlossaryTermEntry> {
  return {
    ...entry,
    symbol: entry.symbol ?? '',
    whyItMatters:
      entry.whyItMatters ??
      `Understanding ${entry.term} connects mathematical equations directly to observed neural behavior in ${entry.relatedLabs.join(', ')}.`,
    howItOperates: entry.howItOperates ?? entry.visualExample,
    prerequisiteConcepts: entry.prerequisiteConcepts ?? ['Algebraic Variables', 'Functions'],
    relatedConcepts:
      entry.relatedConcepts ??
      GLOSSARY_TERMS.filter(
        (t) =>
          t.id !== entry.id && t.relatedLabs.some((lab) => entry.relatedLabs.includes(lab))
      )
        .slice(0, 4)
        .map((t) => t.term),
  };
}

export function getGlossaryTermsForLab(labId: LabId): Required<GlossaryTermEntry>[] {
  const matching = GLOSSARY_TERMS.filter((t) => t.relatedLabs.includes(labId));
  const list = matching.length > 0 ? matching : GLOSSARY_TERMS.slice(0, 6);
  return list.map(enrichGlossaryTerm);
}

export function searchGlossaryTerms(
  query: string,
  labFilter?: LabId
): Required<GlossaryTermEntry>[] {
  const q = query.trim().toLowerCase();
  return GLOSSARY_TERMS.filter((item) => {
    if (labFilter && !item.relatedLabs.includes(labFilter)) return false;
    if (!q) return true;
    return (
      item.term.toLowerCase().includes(q) ||
      (item.symbol ?? '').toLowerCase().includes(q) ||
      item.beginnerExplanation.toLowerCase().includes(q) ||
      item.technicalDefinition.toLowerCase().includes(q)
    );
  }).map(enrichGlossaryTerm);
}

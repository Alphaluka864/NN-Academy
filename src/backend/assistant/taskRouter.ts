import { CURRICULUM_LEVELS } from '../../data/curriculum.ts';
import { getProgressiveLabProfile } from '../../engine/progressiveLab.ts';
import { LabId } from '../../types/academy.ts';
import {
  AssembledContextPackage,
  AssistantMode,
  AssistantTaskCategory,
  ProgressiveHintResult,
} from './types.ts';

export interface TaskClassificationResult {
  taskType: AssistantTaskCategory;
  workflowDepth: 'single_pass' | 'evidence_grounded' | 'diagnostic_multistep';
  requiredContextCategories: Array<'learning' | 'learner' | 'laboratory' | 'engineering' | 'research'>;
  reasoningSummary: string;
}

export function classifyAssistantTask(params: {
  message: string;
  mode: AssistantMode;
  explicitTaskType?: AssistantTaskCategory;
  hasExecutionJob?: boolean;
  hasCodeSnippet?: boolean;
  hasSimulationSnapshot?: boolean;
}): TaskClassificationResult {
  if (params.explicitTaskType) {
    return buildPlanForTask(params.explicitTaskType, params);
  }

  const lower = params.message.toLowerCase();

  if (
    /recommend|what should i learn|next step|study plan|prerequisite|gap/.test(lower)
  ) {
    return buildPlanForTask('learning_recommendation', params);
  }
  if (
    params.mode === 'research' ||
    /hypothesis|ablation|research question|confound|methodology|literature|conclusion/.test(lower)
  ) {
    return buildPlanForTask('research_support', params);
  }
  if (
    /debug|bug|error|traceback|nan|inf|diverge|increasing|not learning|failing|crash|mismatch|shape/.test(lower) ||
    (params.mode === 'engineering' && (params.hasExecutionJob || params.hasCodeSnippet))
  ) {
    return buildPlanForTask('code_debugging', params);
  }
  if (
    /interpret|result|loss history|accuracy|stdout|log|observation|outcome/.test(lower) &&
    (params.hasExecutionJob || params.hasSimulationSnapshot)
  ) {
    return buildPlanForTask('result_interpretation', params);
  }
  if (
    /code|python|pytorch|numpy|implement|function|class|loop|autograd/.test(lower) ||
    params.hasCodeSnippet
  ) {
    return buildPlanForTask('code_explanation', params);
  }
  if (
    /equation|derive|derivative|partial|chain rule|matrix|dot product|jacobian|gradient formula|symbol/.test(lower)
  ) {
    return buildPlanForTask('mathematical_reasoning', params);
  }
  if (
    /architecture|topology|layer|hidden unit|cnn|rnn|lstm|transformer|attention|capacity/.test(lower)
  ) {
    return buildPlanForTask('architecture_design', params);
  }
  if (
    params.mode === 'guided_experiment' ||
    /experiment|predict|parameter|slider|sweep|learning rate|activation/.test(lower)
  ) {
    return buildPlanForTask('experiment_guidance', params);
  }
  if (/quiz|assess|check my understanding|test me|am i ready|mastery/.test(lower)) {
    return buildPlanForTask('assessment', params);
  }

  return buildPlanForTask('concept_explanation', params);
}

function buildPlanForTask(
  taskType: AssistantTaskCategory,
  params: {
    hasExecutionJob?: boolean;
    hasCodeSnippet?: boolean;
    hasSimulationSnapshot?: boolean;
  }
): TaskClassificationResult {
  switch (taskType) {
    case 'code_debugging':
    case 'result_interpretation':
      return {
        taskType,
        workflowDepth: 'diagnostic_multistep',
        requiredContextCategories: ['learning', 'learner', 'laboratory', 'engineering'],
        reasoningSummary:
          'Inspect authorized code/execution evidence, check evidence completeness, decompose failure modes, and verify numerical claims.',
      };
    case 'mathematical_reasoning':
      return {
        taskType,
        workflowDepth: 'evidence_grounded',
        requiredContextCategories: ['learning', 'learner', 'laboratory'],
        reasoningSummary:
          'Define symbols, derive step-by-step expressions, verify numerically where appropriate, and link to neural network computation.',
      };
    case 'research_support':
      return {
        taskType,
        workflowDepth: 'diagnostic_multistep',
        requiredContextCategories: ['learning', 'learner', 'engineering', 'research'],
        reasoningSummary:
          'Separate verified execution evidence from generated hypotheses, check variables/confounds, and maintain citation provenance.',
      };
    case 'learning_recommendation':
      return {
        taskType,
        workflowDepth: 'evidence_grounded',
        requiredContextCategories: ['learning', 'learner'],
        reasoningSummary:
          'Analyze demonstrated competencies and prerequisite dependencies to explain prioritized next activities.',
      };
    case 'experiment_guidance':
    case 'architecture_design':
    case 'code_explanation':
      return {
        taskType,
        workflowDepth:
          params.hasExecutionJob || params.hasSimulationSnapshot
            ? 'evidence_grounded'
            : 'single_pass',
        requiredContextCategories: ['learning', 'learner', 'laboratory', 'engineering'],
        reasoningSummary:
          'Ground technical guidance in active curriculum objectives and any attached authorized simulation or experiment state.',
      };
    case 'assessment':
      return {
        taskType,
        workflowDepth: 'evidence_grounded',
        requiredContextCategories: ['learning', 'learner'],
        reasoningSummary:
          'Probe practical application and avoid leaking direct quiz answers; reinforce conceptual understanding.',
      };
    case 'concept_explanation':
    default:
      return {
        taskType: 'concept_explanation',
        workflowDepth: 'single_pass',
        requiredContextCategories: ['learning', 'learner', 'laboratory'],
        reasoningSummary:
          'Retrieve verified curriculum definitions and relate them concisely to the active lesson or simulation.',
      };
  }
}

export interface ProblemDecompositionStep {
  subsystem: string;
  question: string;
  diagnosticCheck: string;
  statusFromEvidence: 'observed_ok' | 'suspect' | 'not_observed';
}

export interface ProblemDecompositionPlan {
  problemStatement: string;
  knownFacts: string[];
  missingInformation: string[];
  assumptionsToTest: string[];
  inversionQuestions: string[];
  subproblems: ProblemDecompositionStep[];
}

export function decomposeEngineeringProblem(params: {
  problemDescription: string;
  context?: AssembledContextPackage | null;
}): ProblemDecompositionPlan {
  const ctx = params.context;
  const knownFacts: string[] = [];
  const missingInformation: string[] = [];

  if (ctx?.learningContext.lessonTitle) {
    knownFacts.push(`Active lesson: ${ctx.learningContext.lessonTitle}`);
  }
  if (ctx?.engineeringContext.executionJobId) {
    knownFacts.push(
      `Execution job ${ctx.engineeringContext.executionJobId} state=${ctx.engineeringContext.jobState ?? 'UNKNOWN'}`
    );
    if (ctx.engineeringContext.errorCategory || ctx.engineeringContext.errorSummary) {
      knownFacts.push(
        `Observed execution error (${ctx.engineeringContext.errorCategory ?? 'Runtime'}): ${ctx.engineeringContext.errorSummary ?? ''}`
      );
    }
  } else {
    missingInformation.push('No authorized execution job logs or loss history attached.');
  }

  if (ctx?.laboratoryContext.simulationSnapshot) {
    knownFacts.push(
      `Live browser simulation snapshot attached for component '${ctx.laboratoryContext.selectedComponent ?? 'unspecified'}'.`
    );
  } else {
    missingInformation.push('No live simulation parameter/activation snapshot attached.');
  }

  if (!ctx?.engineeringContext.codeSnippetExcerpt) {
    missingInformation.push('No source code snippet inspected yet.');
  }

  const hasLogs = Boolean(ctx?.evidenceCompleteness.hasExecutionLogs);

  const subproblems: ProblemDecompositionStep[] = [
    {
      subsystem: 'Input Data & Normalization',
      question: 'Are input tensors finite, non-constant, and scaled to a numerically stable range?',
      diagnosticCheck: 'Print input min, max, mean, std, and check for NaN/Inf before forward pass.',
      statusFromEvidence: ctx?.engineeringContext.datasetId ? 'suspect' : 'not_observed',
    },
    {
      subsystem: 'Targets & Encoding',
      question: 'Do target shapes and label encodings match the output head and loss function?',
      diagnosticCheck: 'Assert target shape, dtype, and range (e.g., {0,1} for BCE vs integer class IDs for CrossEntropy).',
      statusFromEvidence: 'not_observed',
    },
    {
      subsystem: 'Architecture & Tensor Shapes',
      question: 'Are weight matrix dimensions aligned across adjacent layers without unintended broadcasting?',
      diagnosticCheck: 'Log tensor shapes after every linear/activation layer on a single batch.',
      statusFromEvidence: ctx?.engineeringContext.errorCategory === 'Shape Mismatch' ? 'suspect' : 'not_observed',
    },
    {
      subsystem: 'Forward Pass Numerical Health',
      question: 'Do pre-activations saturate (sigmoid/tanh) or collapse to zero (dead ReLU)?',
      diagnosticCheck: 'Inspect pre-activation z statistics and fraction of zero/saturated activations.',
      statusFromEvidence: ctx?.evidenceCompleteness.hasSimulationSnapshot ? 'suspect' : 'not_observed',
    },
    {
      subsystem: 'Loss Function Selection & Scale',
      question: 'Is the scalar loss finite, differentiable, and paired correctly with logits vs probabilities?',
      diagnosticCheck: 'Verify initial loss near theoretical random baseline (e.g. ln(K) for K-class CrossEntropy).',
      statusFromEvidence: hasLogs ? 'suspect' : 'not_observed',
    },
    {
      subsystem: 'Gradients & Backpropagation',
      question: 'Are parameter gradients non-zero, finite, and matching finite-difference checks?',
      diagnosticCheck: 'Compute L2 norm of gradients per layer and compare analytical vs central finite difference.',
      statusFromEvidence: 'not_observed',
    },
    {
      subsystem: 'Optimizer Step & Parameter Updates',
      question: 'Are weights actually changing after optimizer.step(), without zero_grad bugs or LR overshoot?',
      diagnosticCheck: 'Measure ||theta_{t+1} - theta_t||_2 / ||theta_t||_2 across 1 step.',
      statusFromEvidence: 'not_observed',
    },
    {
      subsystem: 'Training Loop & Evaluation Isolation',
      question: 'Is gradient clearing, train/val split, and evaluation metric calculation bug-free?',
      diagnosticCheck: 'Run an overfit-single-batch sanity test (loss should drop near 0 on 4–8 samples).',
      statusFromEvidence: 'not_observed',
    },
  ];

  return {
    problemStatement: params.problemDescription,
    knownFacts,
    missingInformation,
    assumptionsToTest: [
      'Assume training data and labels are correctly aligned until verified by printing paired samples.',
      'Assume gradients flow cleanly to early layers until layer-wise gradient norms are measured.',
      'Assume hyperparameters (learning rate, initialization) lie within stable curvature bounds.',
    ],
    inversionQuestions: [
      'What could make this training run fail silently even if no Python exception is raised?',
      'Which single assumption, if false, would keep the loss completely flat?',
      'What is the smallest 4-sample overfit experiment that could disprove our current hypothesis?',
    ],
    subproblems,
  };
}

const HINT_STAGE_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Level 1 · Relevant Concept',
  2: 'Level 2 · Likely Problem Area',
  3: 'Level 3 · Diagnostic Action',
  4: 'Level 4 · Reasoning Walkthrough',
  5: 'Level 5 · Worked Solution',
};

export function generateProgressiveHint(params: {
  hintLevel: number;
  lessonId?: string | null;
  labId?: string | null;
  topic?: string | null;
  errorSummary?: string | null;
}): ProgressiveHintResult {
  const clamped = Math.max(1, Math.min(5, Math.round(params.hintLevel))) as 1 | 2 | 3 | 4 | 5;
  const stageLabel = HINT_STAGE_LABELS[clamped];

  // Try matching exact lesson first
  if (params.lessonId) {
    for (const lvl of CURRICULUM_LEVELS) {
      const lesson = lvl.lessons.find((l) => l.id === params.lessonId);
      if (lesson) {
        const failure = lesson.failureAnalysis[0];
        const byLevel: Record<1 | 2 | 3 | 4 | 5, string> = {
          1: `Focus on the core concept of "${lesson.title}": ${lesson.fundamentalConcept}`,
          2: failure
            ? `Inspect for "${failure.mode}": ${failure.cause} Common symptom: ${failure.symptom}`
            : `Likely pitfall here: ${lesson.commonMistakes[0] ?? lesson.whyItExists}`,
          3: `Diagnostic step: Check intermediate values in "${lesson.equation}" (${lesson.symbols
            .slice(0, 3)
            .map((s) => `${s.symbol}=${s.name}`)
            .join(', ')}). ${lesson.practicalExercise.instruction}`,
          4: `Reasoning: ${lesson.internalMechanism} Worked steps preview: ${lesson.workedExample.steps.slice(0, 2).join(' -> ')}`,
          5: `Worked Solution (${lesson.workedExample.title}): Inputs ${lesson.workedExample.inputs} -> ${lesson.workedExample.steps.join(' -> ')} => Output: ${lesson.workedExample.output}. ${failure ? `Remedy: ${failure.remedy}` : ''}`,
        };
        return {
          level: clamped,
          stageLabel,
          hintText: byLevel[clamped],
          lessonId: lesson.id,
          labId: lesson.labId,
          evidenceCategory: 'verified',
        };
      }
    }
  }

  // Fallback to lab progressive profile if labId provided
  if (params.labId) {
    const profile = getProgressiveLabProfile(params.labId as LabId);
    const h = profile.guidedExperiment.hints;
    const byLevel: Record<1 | 2 | 3 | 4 | 5, string> = {
      1: h.hint1Concept,
      2: h.hint2NextStep ?? h.hint2ReasoningStep,
      3: h.hint3GuidedReasoning ?? h.hint2ReasoningStep,
      4: h.hint4WorkedExample ?? h.hint3WorkedExample,
      5: h.solutionExplanation,
    };
    return {
      level: clamped,
      stageLabel,
      hintText: byLevel[clamped],
      lessonId: null,
      labId: params.labId,
      evidenceCategory: 'verified',
    };
  }

  // Generic engineering progressive hint based on topic / error
  const focus = params.topic?.trim() || params.errorSummary?.trim() || 'neural network forward and backward computation';
  const generic: Record<1 | 2 | 3 | 4 | 5, string> = {
    1: `Identify the mathematical & systems contract governing ${focus}: trace input tensor shapes, parameter transformations, and objective differentiability.`,
    2: `Check the boundary where expected behavior diverges in ${focus}—most failures stem from unnormalized inputs, shape mismatches, saturated activations, or unstable step sizes.`,
    3: `Run a minimal 4-sample diagnostic test printing pre-activations z, activations a, scalar loss, and layer gradient norms before applying any hyperparameter change.`,
    4: `Apply the chain rule backward from scalar loss L: if dL/dz vanishes or explodes at layer l, check f'(z) slope and weight initialization variance scaling.`,
    5: `Full verification workflow: (1) Assert shapes at each layer, (2) verify forward output against finite inputs, (3) run central finite-difference gradient check (< 1e-4 relative error), and (4) train a tiny batch to near-zero loss before scaling up.`,
  };

  return {
    level: clamped,
    stageLabel,
    hintText: generic[clamped],
    lessonId: params.lessonId ?? null,
    labId: params.labId ?? null,
    evidenceCategory: 'inferred',
  };
}

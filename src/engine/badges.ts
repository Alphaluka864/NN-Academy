import { ALL_LESSONS } from '../data/curriculum';
import { AcademyProgressState, LessonProgress } from '../types/academy';

export type AchievementBadgeId =
  | 'neural-novice'
  | 'neuron-architect'
  | 'forward-pass-engineer'
  | 'backprop-master'
  | 'convergence-tactician'
  | 'sequence-vision-builder'
  | 'production-ai-systems'
  | 'neural-academy-fellow';

export type AchievementBadgeCategory =
  | 'Foundations'
  | 'Core Mechanics'
  | 'Optimization & Reliability'
  | 'Architectures & Systems'
  | 'Full Curriculum';

export type MilestoneRequirementMode = 'completed_or_mastered' | 'mastered';

export interface AchievementBadgeDefinition {
  id: AchievementBadgeId;
  title: string;
  category: AchievementBadgeCategory;
  description: string;
  criteriaLabel: string;
  requiredLessonIds: string[];
  requirementMode: MilestoneRequirementMode;
  emblem: 'novice' | 'neuron' | 'forward' | 'backprop' | 'optimizer' | 'sequence' | 'systems' | 'fellow';
}

export interface EvaluatedAchievementBadge extends AchievementBadgeDefinition {
  unlocked: boolean;
  satisfiedLessonIds: string[];
  remainingLessonIds: string[];
  progressCurrent: number;
  progressTarget: number;
  progressPct: number;
  nextLessonId: string;
  nextLessonTitle: string;
}

export interface BadgesSummaryReport {
  badges: EvaluatedAchievementBadge[];
  unlockedCount: number;
  totalCount: number;
  completionPct: number;
}

export const ACHIEVEMENT_BADGES: AchievementBadgeDefinition[] = [
  {
    id: 'neural-novice',
    title: 'Neural Novice',
    category: 'Foundations',
    description: 'Grasped why parameterized learning replaces brittle rules and mastered foundational vectors, derivatives, and entropy.',
    criteriaLabel: 'Complete Levels 0–1 (From Hardcoded Rules & Math Foundations)',
    requiredLessonIds: ['l0-foundations', 'l1-linalg-calc'],
    requirementMode: 'completed_or_mastered',
    emblem: 'novice',
  },
  {
    id: 'neuron-architect',
    title: 'Neuron Architect',
    category: 'Foundations',
    description: 'Constructed single-neuron hyperplanes, multi-layer topologies, and nonlinear activation mechanics.',
    criteriaLabel: 'Complete Levels 2–4 (Artificial Neurons, MLP Architecture & Activations)',
    requiredLessonIds: ['l2-neuron', 'l3-mlp-arch', 'l4-activations'],
    requirementMode: 'completed_or_mastered',
    emblem: 'neuron',
  },
  {
    id: 'forward-pass-engineer',
    title: 'Forward Pass Engineer',
    category: 'Core Mechanics',
    description: 'Verified matrix shape transformations across deep layers and selected mathematically sound loss objectives.',
    criteriaLabel: 'Complete Levels 5–6 (Forward Propagation & Loss Functions)',
    requiredLessonIds: ['l5-forward', 'l6-losses'],
    requirementMode: 'completed_or_mastered',
    emblem: 'forward',
  },
  {
    id: 'backprop-master',
    title: 'Backprop Master',
    category: 'Core Mechanics',
    description: 'Proved full competence in reverse-mode chain rule derivations, gradient checking, and autograd debugging.',
    criteriaLabel: 'Master Level 7 (Practical Lab Verified + ≥80% Assessment on Backpropagation)',
    requiredLessonIds: ['l7-backprop'],
    requirementMode: 'mastered',
    emblem: 'backprop',
  },
  {
    id: 'convergence-tactician',
    title: 'Convergence Tactician',
    category: 'Optimization & Reliability',
    description: 'Tamed ill-conditioned loss ravines, isolated train/validation splits cleanly, and cured engineered training failures.',
    criteriaLabel: 'Complete Levels 8–10 (Optimizers, Training Loops & Failure Inversion)',
    requiredLessonIds: ['l8-optimizers', 'l9-training', 'l10-failures'],
    requirementMode: 'completed_or_mastered',
    emblem: 'optimizer',
  },
  {
    id: 'sequence-vision-builder',
    title: 'Sequence & Vision Builder',
    category: 'Architectures & Systems',
    description: 'Mastered spatial weight sharing in CNNs alongside recurrent memory and scaled dot-product Transformer attention.',
    criteriaLabel: 'Complete Level 11 (CNNs & RNNs/LSTMs/Transformers)',
    requiredLessonIds: ['l11-cnn', 'l11-rnn-transformer'],
    requirementMode: 'completed_or_mastered',
    emblem: 'sequence',
  },
  {
    id: 'production-ai-systems',
    title: 'Production AI Systems',
    category: 'Architectures & Systems',
    description: 'Bridged NumPy math to PyTorch parity, quantization/LoRA VRAM budgets, and production drift monitoring.',
    criteriaLabel: 'Complete Levels 12–14 (PyTorch Engineering, Systems & MLOps)',
    requiredLessonIds: ['l12-python', 'l13-systems', 'l14-mlops'],
    requirementMode: 'completed_or_mastered',
    emblem: 'systems',
  },
  {
    id: 'neural-academy-fellow',
    title: 'Neural Academy Fellow',
    category: 'Full Curriculum',
    description: 'Achieved verified mastery across the entire 16-stage curriculum including controlled research ablation methodology.',
    criteriaLabel: 'Master all 17 curriculum lessons (Levels 0–15)',
    requiredLessonIds: ALL_LESSONS.map((l) => l.id),
    requirementMode: 'mastered',
    emblem: 'fellow',
  },
];

function isLessonMilestoneSatisfied(
  lp: LessonProgress | undefined,
  mode: MilestoneRequirementMode
): boolean {
  if (!lp) return false;
  if (mode === 'mastered') {
    return Boolean(lp.mastered);
  }
  return Boolean(lp.completed || lp.mastered);
}

export function evaluateAchievementBadges(progress: AcademyProgressState): BadgesSummaryReport {
  const lessonTitleMap = new Map(ALL_LESSONS.map((l) => [l.id, l.title]));

  const badges: EvaluatedAchievementBadge[] = ACHIEVEMENT_BADGES.map((def) => {
    const satisfiedLessonIds: string[] = [];
    const remainingLessonIds: string[] = [];

    for (const lessonId of def.requiredLessonIds) {
      const lp = progress.lessons[lessonId];
      if (isLessonMilestoneSatisfied(lp, def.requirementMode)) {
        satisfiedLessonIds.push(lessonId);
      } else {
        remainingLessonIds.push(lessonId);
      }
    }

    const progressCurrent = satisfiedLessonIds.length;
    const progressTarget = def.requiredLessonIds.length;
    const progressPct =
      progressTarget > 0 ? Math.round((progressCurrent / progressTarget) * 100) : 0;
    const unlocked = progressTarget > 0 && remainingLessonIds.length === 0;
    const nextLessonId = remainingLessonIds[0] ?? def.requiredLessonIds[0];
    const nextLessonTitle = lessonTitleMap.get(nextLessonId) ?? nextLessonId;

    return {
      ...def,
      unlocked,
      satisfiedLessonIds,
      remainingLessonIds,
      progressCurrent,
      progressTarget,
      progressPct,
      nextLessonId,
      nextLessonTitle,
    };
  });

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const totalCount = badges.length;
  const completionPct = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

  return {
    badges,
    unlockedCount,
    totalCount,
    completionPct,
  };
}

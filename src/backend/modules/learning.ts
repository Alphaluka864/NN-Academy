import { and, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  competencyEvidence,
  conceptPrerequisites,
  concepts,
  learnerCompetencies,
  learningProgress,
  learningRecommendations,
  lessonProgressRecords,
  lessons,
} from '../../db/schema.ts';
import { CURRICULUM_LEVELS } from '../../data/curriculum.ts';
import {
  CAPSTONE_PROJECTS,
  COMPETENCE_RUBRIC_LEVELS,
  COMPETENCY_DOMAINS,
  LESSON_AUTHORING_SPECS,
  buildCompetencyCoverageMatrix,
  getLessonAuthoringMetadata,
  validateCurriculumGovernance,
} from '../../engine/curriculumGovernance.ts';
import { UserRecord } from '../../db/users.ts';
import { InfrastructureError, NotFoundError, ValidationError } from '../core/errors.ts';
import { domainEvents } from '../core/events.ts';

export interface LearnerProgressPayload {
  lessons: Record<string, unknown>;
  completedChallenges: string[];
  researchReportsCount: number;
  researchDossier: unknown[];
  labProgression: Record<string, unknown>;
  labNotebooks: Record<string, unknown>;
  updatedAt?: string;
}

export type CompetencyLevel =
  | 'NOVICE'
  | 'DEVELOPING'
  | 'COMPETENT'
  | 'PROFICIENT'
  | 'MASTERED';

export interface LearnerCompetencyDto {
  conceptSlug: string;
  conceptName: string;
  competencyLevel: CompetencyLevel;
  evidenceCount: number;
  lastDemonstratedAt: string | null;
}

export interface LearningRecommendationDto {
  id: string;
  recommendationType: string;
  targetType: string;
  targetId: string;
  explanation: string;
  priority: number;
  status: string;
  createdAt: string;
}

const EMPTY_PROGRESS: LearnerProgressPayload = {
  lessons: {},
  completedChallenges: [],
  researchReportsCount: 0,
  researchDossier: [],
  labProgression: {},
  labNotebooks: {},
};

const fallbackProgressStore = new Map<number, LearnerProgressPayload>();
const fallbackPrerequisites: Array<{ conceptSlug: string; prerequisiteSlug: string }> = [];
const fallbackCompetencies = new Map<string, LearnerCompetencyDto>();
const fallbackEvidence: Array<{
  userId: number;
  conceptSlug: string;
  evidenceType: string;
  sourceId: string;
  independentPerformance: boolean;
  score: number;
  recordedAt: string;
}> = [];
const fallbackRecommendations = new Map<number, LearningRecommendationDto[]>();

export function getCurriculumCatalog() {
  return {
    totalLevels: CURRICULUM_LEVELS.length,
    levels: CURRICULUM_LEVELS.map((lvl) => ({
      levelNumber: lvl.levelNumber,
      id: lvl.id,
      title: lvl.title,
      objective: lvl.objective,
      prerequisites: lvl.prerequisites,
      topics: lvl.topics,
      primaryLabId: lvl.primaryLabId,
      lessonCount: lvl.lessons.length,
      lessons: lvl.lessons.map((lesson) => {
        const meta = getLessonAuthoringMetadata(lesson.id);
        return {
          id: lesson.id,
          levelNumber: lesson.levelNumber,
          title: lesson.title,
          subtitle: lesson.subtitle,
          estimatedMinutes: lesson.estimatedMinutes,
          labId: lesson.labId,
          version: meta.version,
          reviewStatus: meta.reviewStatus,
          difficultyTier: meta.difficultyTier,
          competencyTargets: meta.competencyTargets,
          learningObjectives: meta.learningObjectives,
          requiredPrerequisites: meta.requiredPrerequisites,
          recommendedPrerequisites: meta.recommendedPrerequisites,
        };
      }),
    })),
  };
}

export function getCurriculumGovernanceSummary() {
  return {
    competencyDomains: COMPETENCY_DOMAINS,
    rubricLevels: COMPETENCE_RUBRIC_LEVELS,
    capstones: CAPSTONE_PROJECTS,
    coverageMatrix: buildCompetencyCoverageMatrix({
      lessons: {},
      completedChallenges: [],
      researchReportsCount: 0,
      researchDossier: [],
    }),
    validationReport: validateCurriculumGovernance(),
    lessonMetadata: Object.values(LESSON_AUTHORING_SPECS),
  };
}

export function validateCurriculumIntegrity(
  extraLevelEdges?: Array<{ levelNumber: number; prereqLevelNumber: number }>
) {
  return validateCurriculumGovernance(CURRICULUM_LEVELS, undefined, {
    extraLevelEdges,
  });
}

/**
 * Pure DAG cycle detector for concept_prerequisites (Document 06 Section 6.6).
 * Adding edge (conceptId -> prerequisiteConceptId) creates a cycle iff
 * prerequisiteConceptId can already reach conceptId through existing edges.
 */
export function wouldCreatePrerequisiteCycle(
  existingEdges: Array<{ conceptId: string; prerequisiteConceptId: string }>,
  conceptId: string,
  prerequisiteConceptId: string
): boolean {
  if (conceptId === prerequisiteConceptId) return true;
  const adjacency = new Map<string, string[]>();
  for (const edge of existingEdges) {
    const list = adjacency.get(edge.conceptId) ?? [];
    list.push(edge.prerequisiteConceptId);
    adjacency.set(edge.conceptId, list);
  }
  const visited = new Set<string>();
  const queue = [prerequisiteConceptId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === conceptId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const next = adjacency.get(current) ?? [];
    for (const n of next) {
      if (!visited.has(n)) queue.push(n);
    }
  }
  return false;
}

export async function addConceptPrerequisite(
  conceptSlug: string,
  prerequisiteSlug: string
): Promise<{ conceptSlug: string; prerequisiteSlug: string }> {
  if (conceptSlug === prerequisiteSlug) {
    throw new ValidationError('A concept cannot depend on itself as a prerequisite.');
  }

  if (!isDatabaseConfigured()) {
    const edges = fallbackPrerequisites.map((e) => ({
      conceptId: e.conceptSlug,
      prerequisiteConceptId: e.prerequisiteSlug,
    }));
    if (wouldCreatePrerequisiteCycle(edges, conceptSlug, prerequisiteSlug)) {
      throw new ValidationError(
        `Prerequisite cycle detected: adding ${conceptSlug} -> ${prerequisiteSlug} creates a circular dependency.`
      );
    }
    if (
      !fallbackPrerequisites.some(
        (e) => e.conceptSlug === conceptSlug && e.prerequisiteSlug === prerequisiteSlug
      )
    ) {
      fallbackPrerequisites.push({ conceptSlug, prerequisiteSlug });
    }
    return { conceptSlug, prerequisiteSlug };
  }

  try {
    const [conceptRow] = await db
      .select()
      .from(concepts)
      .where(eq(concepts.slug, conceptSlug))
      .limit(1);
    const [prereqRow] = await db
      .select()
      .from(concepts)
      .where(eq(concepts.slug, prerequisiteSlug))
      .limit(1);

    if (!conceptRow || !prereqRow) {
      throw new NotFoundError('One or both concepts were not found in the concept catalog.');
    }

    const allEdges = await db.select().from(conceptPrerequisites);
    if (wouldCreatePrerequisiteCycle(allEdges, conceptRow.id, prereqRow.id)) {
      throw new ValidationError(
        `Prerequisite cycle detected: adding ${conceptSlug} -> ${prerequisiteSlug} creates a circular dependency.`
      );
    }

    await db
      .insert(conceptPrerequisites)
      .values({
        conceptId: conceptRow.id,
        prerequisiteConceptId: prereqRow.id,
      })
      .onConflictDoNothing();

    return { conceptSlug, prerequisiteSlug };
  } catch (error) {
    if (error instanceof ValidationError || error instanceof NotFoundError) throw error;
    console.error('Database query failed (addConceptPrerequisite):', error);
    throw new InfrastructureError('Unable to add concept prerequisite.', 503);
  }
}

export async function getLearnerProgress(userId: number): Promise<LearnerProgressPayload> {
  if (!isDatabaseConfigured()) {
    return fallbackProgressStore.get(userId) ?? { ...EMPTY_PROGRESS };
  }

  try {
    const rows = await db
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.userId, userId))
      .limit(1);

    if (!rows[0]) {
      return { ...EMPTY_PROGRESS };
    }
    const row = rows[0];
    return {
      lessons: row.lessonsJson ?? {},
      completedChallenges: row.completedChallengesJson ?? [],
      researchReportsCount: row.researchReportsCount,
      researchDossier: row.researchDossierJson ?? [],
      labProgression: row.labProgressionJson ?? {},
      labNotebooks: row.labNotebooksJson ?? {},
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (getLearnerProgress):', error);
    throw new InfrastructureError('Unable to retrieve learning progress.', 503);
  }
}

export async function saveLearnerProgress(
  userId: number,
  payload: LearnerProgressPayload
): Promise<LearnerProgressPayload> {
  const clean: LearnerProgressPayload = {
    lessons: payload.lessons ?? {},
    completedChallenges: Array.isArray(payload.completedChallenges)
      ? payload.completedChallenges
      : [],
    researchReportsCount: Math.max(0, Math.round(payload.researchReportsCount ?? 0)),
    researchDossier: Array.isArray(payload.researchDossier) ? payload.researchDossier : [],
    labProgression: payload.labProgression ?? {},
    labNotebooks: payload.labNotebooks ?? {},
    updatedAt: new Date().toISOString(),
  };

  if (!isDatabaseConfigured()) {
    fallbackProgressStore.set(userId, clean);
    return clean;
  }

  try {
    const now = new Date();
    const row = await db.transaction(async (tx) => {
      const result = await tx
        .insert(learningProgress)
        .values({
          userId,
          lessonsJson: clean.lessons,
          completedChallengesJson: clean.completedChallenges,
          researchReportsCount: clean.researchReportsCount,
          researchDossierJson: clean.researchDossier,
          labProgressionJson: clean.labProgression,
          labNotebooksJson: clean.labNotebooks,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: learningProgress.userId,
          set: {
            lessonsJson: clean.lessons,
            completedChallengesJson: clean.completedChallenges,
            researchReportsCount: clean.researchReportsCount,
            researchDossierJson: clean.researchDossier,
            labProgressionJson: clean.labProgression,
            labNotebooksJson: clean.labNotebooks,
            updatedAt: now,
          },
        })
        .returning();

      // Synchronize normalized lesson_progress_records (Document 06 Section 7.1)
      for (const [lessonSlug, stateVal] of Object.entries(clean.lessons)) {
        const st = (stateVal ?? {}) as {
          viewed?: boolean;
          practicalPassed?: boolean;
          mastered?: boolean;
        };
        const status = st.mastered
          ? 'COMPLETED'
          : st.viewed || st.practicalPassed
            ? 'IN_PROGRESS'
            : 'NOT_STARTED';
        const [catalogLesson] = await tx
          .select({ id: lessons.id })
          .from(lessons)
          .where(eq(lessons.slug, lessonSlug))
          .limit(1);

        await tx
          .insert(lessonProgressRecords)
          .values({
            userId,
            lessonSlug,
            lessonId: catalogLesson?.id ?? null,
            status,
            startedAt: st.viewed ? now : null,
            completedAt: status === 'COMPLETED' ? now : null,
            lastAccessedAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [lessonProgressRecords.userId, lessonProgressRecords.lessonSlug],
            set: {
              status,
              lastAccessedAt: now,
              updatedAt: now,
              ...(status === 'COMPLETED' ? { completedAt: now } : {}),
            },
          });
      }

      return result[0];
    });

    return {
      lessons: row.lessonsJson,
      completedChallenges: row.completedChallengesJson,
      researchReportsCount: row.researchReportsCount,
      researchDossier: row.researchDossierJson,
      labProgression: row.labProgressionJson,
      labNotebooks: row.labNotebooksJson,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (saveLearnerProgress):', error);
    throw new InfrastructureError('Unable to persist learning progress.', 503);
  }
}

export function computeCompetencyLevelFromEvidence(
  evidenceList: Array<{ score: number; independentPerformance: boolean }>
): CompetencyLevel {
  if (evidenceList.length === 0) return 'NOVICE';
  const independentPassing = evidenceList.filter(
    (e) => e.independentPerformance && e.score >= 80
  ).length;
  const maxScore = Math.max(...evidenceList.map((e) => e.score));
  if (independentPassing >= 2 && maxScore >= 90) return 'MASTERED';
  if (independentPassing >= 1 && maxScore >= 80) return 'PROFICIENT';
  if (evidenceList.some((e) => e.score >= 70)) return 'COMPETENT';
  return 'DEVELOPING';
}

export async function recordCompetencyEvidence(
  requester: UserRecord,
  input: {
    conceptSlug: string;
    evidenceType: string;
    sourceId: string;
    independentPerformance: boolean;
    score: number;
    metadata?: Record<string, unknown>;
  }
): Promise<{
  competency: LearnerCompetencyDto;
  recommendation: LearningRecommendationDto | null;
}> {
  const clampedScore = Math.max(0, Math.min(100, Number(input.score)));
  const nowIso = new Date().toISOString();

  if (!isDatabaseConfigured()) {
    fallbackEvidence.push({
      userId: requester.id,
      conceptSlug: input.conceptSlug,
      evidenceType: input.evidenceType,
      sourceId: input.sourceId,
      independentPerformance: input.independentPerformance,
      score: clampedScore,
      recordedAt: nowIso,
    });
    const relevant = fallbackEvidence.filter(
      (e) => e.userId === requester.id && e.conceptSlug === input.conceptSlug
    );
    const level = computeCompetencyLevelFromEvidence(relevant);
    const key = `${requester.id}:${input.conceptSlug}`;
    const dto: LearnerCompetencyDto = {
      conceptSlug: input.conceptSlug,
      conceptName: input.conceptSlug,
      competencyLevel: level,
      evidenceCount: relevant.length,
      lastDemonstratedAt: nowIso,
    };
    fallbackCompetencies.set(key, dto);

    let rec: LearningRecommendationDto | null = null;
    if (!input.independentPerformance || clampedScore < 75) {
      rec = {
        id: `rec_${Date.now()}`,
        recommendationType: 'REINFORCEMENT',
        targetType: 'concept',
        targetId: input.conceptSlug,
        explanation: !input.independentPerformance
          ? `Solved ${input.conceptSlug} using hints; attempt an unassisted reassessment to advance from ${level} toward PROFICIENT/MASTERED.`
          : `Score (${clampedScore}%) on ${input.conceptSlug} indicates gaps; review mechanism explanation before advancing.`,
        priority: 1,
        status: 'ACTIVE',
        createdAt: nowIso,
      };
      const existing = fallbackRecommendations.get(requester.id) ?? [];
      existing.unshift(rec);
      fallbackRecommendations.set(requester.id, existing);
    }
    return { competency: dto, recommendation: rec };
  }

  try {
    const [conceptRow] = await db
      .select()
      .from(concepts)
      .where(eq(concepts.slug, input.conceptSlug))
      .limit(1);
    if (!conceptRow) {
      throw new NotFoundError(`Concept '${input.conceptSlug}' not found.`);
    }

    return await db.transaction(async (tx) => {
      await tx.insert(competencyEvidence).values({
        userId: requester.id,
        conceptId: conceptRow.id,
        evidenceType: input.evidenceType,
        sourceId: input.sourceId,
        independentPerformance: input.independentPerformance,
        score: clampedScore.toFixed(3),
        evidenceMetadataJson: input.metadata ?? {},
      });

      const history = await tx
        .select()
        .from(competencyEvidence)
        .where(
          and(
            eq(competencyEvidence.userId, requester.id),
            eq(competencyEvidence.conceptId, conceptRow.id)
          )
        );

      const level = computeCompetencyLevelFromEvidence(
        history.map((h) => ({
          score: Number(h.score),
          independentPerformance: h.independentPerformance,
        }))
      );

      const now = new Date();
      const [compRow] = await tx
        .insert(learnerCompetencies)
        .values({
          userId: requester.id,
          conceptId: conceptRow.id,
          competencyLevel: level,
          evidenceCount: history.length,
          lastDemonstratedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [learnerCompetencies.userId, learnerCompetencies.conceptId],
          set: {
            competencyLevel: level,
            evidenceCount: history.length,
            lastDemonstratedAt: now,
            updatedAt: now,
          },
        })
        .returning();

      let recommendation: LearningRecommendationDto | null = null;
      if (!input.independentPerformance || clampedScore < 75) {
        const explanation = !input.independentPerformance
          ? `Completed '${conceptRow.name}' with assistance; complete an independent verification run to reach PROFICIENT/MASTERED.`
          : `Recent score (${clampedScore}%) on '${conceptRow.name}' is below 75%; inspect interactive mechanism and retry.`;
        const [recRow] = await tx
          .insert(learningRecommendations)
          .values({
            userId: requester.id,
            recommendationType: 'REINFORCEMENT',
            targetType: 'concept',
            targetId: conceptRow.slug,
            explanation,
            priority: 1,
            status: 'ACTIVE',
          })
          .returning();
        recommendation = {
          id: recRow.id,
          recommendationType: recRow.recommendationType,
          targetType: recRow.targetType,
          targetId: recRow.targetId,
          explanation: recRow.explanation,
          priority: recRow.priority,
          status: recRow.status,
          createdAt: recRow.createdAt.toISOString(),
        };
      }

      return {
        competency: {
          conceptSlug: conceptRow.slug,
          conceptName: conceptRow.name,
          competencyLevel: compRow.competencyLevel as CompetencyLevel,
          evidenceCount: compRow.evidenceCount,
          lastDemonstratedAt: compRow.lastDemonstratedAt?.toISOString() ?? null,
        },
        recommendation,
      };
    });
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Database query failed (recordCompetencyEvidence):', error);
    throw new InfrastructureError('Unable to record competency evidence.', 503);
  }
}

export async function getLearnerCompetencies(
  requester: UserRecord
): Promise<LearnerCompetencyDto[]> {
  if (!isDatabaseConfigured()) {
    return Array.from(fallbackCompetencies.entries())
      .filter(([key]) => key.startsWith(`${requester.id}:`))
      .map(([, val]) => val);
  }

  try {
    const rows = await db
      .select({
        conceptSlug: concepts.slug,
        conceptName: concepts.name,
        competencyLevel: learnerCompetencies.competencyLevel,
        evidenceCount: learnerCompetencies.evidenceCount,
        lastDemonstratedAt: learnerCompetencies.lastDemonstratedAt,
      })
      .from(learnerCompetencies)
      .innerJoin(concepts, eq(learnerCompetencies.conceptId, concepts.id))
      .where(eq(learnerCompetencies.userId, requester.id));

    return rows.map((r) => ({
      conceptSlug: r.conceptSlug,
      conceptName: r.conceptName,
      competencyLevel: r.competencyLevel as CompetencyLevel,
      evidenceCount: r.evidenceCount,
      lastDemonstratedAt: r.lastDemonstratedAt?.toISOString() ?? null,
    }));
  } catch (error) {
    console.error('Database query failed (getLearnerCompetencies):', error);
    throw new InfrastructureError('Unable to retrieve learner competencies.', 503);
  }
}

export async function getLearnerRecommendations(
  requester: UserRecord
): Promise<LearningRecommendationDto[]> {
  if (!isDatabaseConfigured()) {
    return fallbackRecommendations.get(requester.id) ?? [];
  }

  try {
    const rows = await db
      .select()
      .from(learningRecommendations)
      .where(eq(learningRecommendations.userId, requester.id))
      .orderBy(desc(learningRecommendations.createdAt))
      .limit(20);

    return rows.map((r) => ({
      id: r.id,
      recommendationType: r.recommendationType,
      targetType: r.targetType,
      targetId: r.targetId,
      explanation: r.explanation,
      priority: r.priority,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (getLearnerRecommendations):', error);
    throw new InfrastructureError('Unable to retrieve learning recommendations.', 503);
  }
}

export async function getConceptCompetencyEvidence(
  requester: UserRecord,
  conceptSlug: string
) {
  if (!isDatabaseConfigured()) {
    const ev = fallbackEvidence.filter(
      (e) => e.userId === requester.id && e.conceptSlug === conceptSlug
    );
    const comp = fallbackCompetencies.get(`${requester.id}:${conceptSlug}`) ?? null;
    return { competency: comp, evidence: ev };
  }

  try {
    const [conceptRow] = await db
      .select()
      .from(concepts)
      .where(eq(concepts.slug, conceptSlug))
      .limit(1);
    if (!conceptRow) throw new NotFoundError(`Concept '${conceptSlug}' not found.`);

    const [comp] = await db
      .select()
      .from(learnerCompetencies)
      .where(
        and(
          eq(learnerCompetencies.userId, requester.id),
          eq(learnerCompetencies.conceptId, conceptRow.id)
        )
      )
      .limit(1);

    const evRows = await db
      .select()
      .from(competencyEvidence)
      .where(
        and(
          eq(competencyEvidence.userId, requester.id),
          eq(competencyEvidence.conceptId, conceptRow.id)
        )
      )
      .orderBy(desc(competencyEvidence.recordedAt));

    return {
      competency: comp
        ? {
            conceptSlug: conceptRow.slug,
            conceptName: conceptRow.name,
            competencyLevel: comp.competencyLevel,
            evidenceCount: comp.evidenceCount,
            lastDemonstratedAt: comp.lastDemonstratedAt?.toISOString() ?? null,
          }
        : null,
      evidence: evRows.map((e) => ({
        id: e.id,
        evidenceType: e.evidenceType,
        sourceId: e.sourceId,
        independentPerformance: e.independentPerformance,
        score: Number(e.score),
        metadata: e.evidenceMetadataJson,
        recordedAt: e.recordedAt.toISOString(),
      })),
    };
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Database query failed (getConceptCompetencyEvidence):', error);
    throw new InfrastructureError('Unable to retrieve competency evidence.', 503);
  }
}

export function listCoursesCatalog() {
  return [
    {
      id: 'neural-network-engineering-academy',
      slug: 'neural-network-engineering-academy',
      title: 'Neural Network Engineering Mastery',
      description:
        'Progressive 16-stage curriculum spanning AI foundations, linear algebra & calculus, backpropagation, failure diagnostics, PyTorch engineering, MLOps, and reproducible research.',
      difficulty: 'PROGRESSIVE',
      moduleCount: CURRICULUM_LEVELS.length,
      lessonCount: CURRICULUM_LEVELS.reduce((acc, l) => acc + l.lessons.length, 0),
    },
  ];
}

export function getCourseDetail(courseId: string) {
  const course = listCoursesCatalog().find((c) => c.id === courseId || c.slug === courseId);
  if (!course) throw new NotFoundError(`Course '${courseId}' not found.`);
  return course;
}

export function listCourseModules(courseId: string) {
  getCourseDetail(courseId);
  return CURRICULUM_LEVELS.map((lvl) => ({
    id: lvl.id,
    courseId: 'neural-network-engineering-academy',
    sequenceNumber: lvl.levelNumber,
    title: lvl.title,
    objective: lvl.objective,
    prerequisites: lvl.prerequisites,
    primaryLabId: lvl.primaryLabId,
    lessonCount: lvl.lessons.length,
  }));
}

export function getModuleDetail(moduleId: string) {
  const found = CURRICULUM_LEVELS.find((lvl) => lvl.id === moduleId);
  if (!found) throw new NotFoundError(`Module '${moduleId}' not found.`);
  return {
    id: found.id,
    courseId: 'neural-network-engineering-academy',
    sequenceNumber: found.levelNumber,
    title: found.title,
    objective: found.objective,
    prerequisites: found.prerequisites,
    topics: found.topics,
    primaryLabId: found.primaryLabId,
    lessons: listModuleLessons(found.id),
  };
}

export function listModuleLessons(moduleId: string) {
  const found = CURRICULUM_LEVELS.find((lvl) => lvl.id === moduleId);
  if (!found) throw new NotFoundError(`Module '${moduleId}' not found.`);
  return found.lessons.map((lesson, idx) => ({
    id: lesson.id,
    moduleId: found.id,
    sequenceNumber: idx + 1,
    levelNumber: lesson.levelNumber,
    title: lesson.title,
    subtitle: lesson.subtitle,
    estimatedMinutes: lesson.estimatedMinutes,
    labId: lesson.labId,
  }));
}

export function getLessonDetail(lessonId: string) {
  for (const lvl of CURRICULUM_LEVELS) {
    const lesson = lvl.lessons.find((l) => l.id === lessonId);
    if (lesson) {
      const authoringMetadata = getLessonAuthoringMetadata(lesson.id);
      return {
        id: lesson.id,
        moduleId: lvl.id,
        levelNumber: lesson.levelNumber,
        title: lesson.title,
        subtitle: lesson.subtitle,
        estimatedMinutes: lesson.estimatedMinutes,
        labId: lesson.labId,
        authoringMetadata,
        sections: {
          objectives: lesson.summaryPoints,
          measurableObjectives: authoringMetadata.learningObjectives,
          problemContext: lesson.realWorldProblem,
          backgroundContext: lesson.backgroundContext,
          conceptExplanation: lesson.fundamentalConcept,
          whyItExists: lesson.whyItExists,
          internalMechanism: lesson.internalMechanism,
          mathematicalFoundations: {
            equation: lesson.equation,
            symbols: lesson.symbols,
          },
          workedExample: lesson.workedExample,
          practicalExercise: lesson.practicalExercise,
          engineeringConsiderations: {
            application: lesson.engineeringApplication,
            frameworkComparisonNote: lesson.frameworkComparisonNote,
            commonMistakes: lesson.commonMistakes,
          },
          failureAnalysis: lesson.failureAnalysis,
          assessmentCriteria: {
            quizQuestionCount: lesson.quiz.length,
            challengeSummary: lesson.engineeringChallengeSummary,
          },
          reflectionPrompts: authoringMetadata.reflectionPrompts,
        },
      };
    }
  }
  throw new NotFoundError(`Lesson '${lessonId}' not found.`);
}

export async function getLessonConcepts(lessonId: string) {
  const detail = getLessonDetail(lessonId);
  const { GLOSSARY_TERMS } = await import('../../engine/glossary.ts');
  const matching = GLOSSARY_TERMS.filter((t) => t.relatedLabs.includes(detail.labId));
  return matching.length > 0 ? matching : GLOSSARY_TERMS.slice(0, 4);
}

export async function getConceptDetail(conceptSlug: string) {
  const { GLOSSARY_TERMS } = await import('../../engine/glossary.ts');
  const term = GLOSSARY_TERMS.find((t) => t.id === conceptSlug);
  let prerequisites: string[] = [];

  if (isDatabaseConfigured()) {
    const [cRow] = await db.select().from(concepts).where(eq(concepts.slug, conceptSlug)).limit(1);
    if (cRow) {
      const edges = await db
        .select({ prereqSlug: concepts.slug })
        .from(conceptPrerequisites)
        .innerJoin(concepts, eq(conceptPrerequisites.prerequisiteConceptId, concepts.id))
        .where(eq(conceptPrerequisites.conceptId, cRow.id));
      prerequisites = edges.map((e) => e.prereqSlug);
      if (!term) {
        return {
          slug: cRow.slug,
          name: cRow.name,
          simpleDefinition: cRow.simpleDefinition,
          technicalDefinition: cRow.technicalDefinition,
          practicalExample: cRow.practicalExample,
          domain: cRow.domain,
          prerequisites,
        };
      }
    }
  }

  if (!term) throw new NotFoundError(`Concept '${conceptSlug}' not found.`);
  return {
    slug: term.id,
    name: term.term,
    symbol: term.symbol,
    mathNotation: term.mathNotation,
    simpleDefinition: term.beginnerExplanation,
    technicalDefinition: term.technicalDefinition,
    practicalExample: term.visualExample,
    analogy: term.analogy,
    relatedLabs: term.relatedLabs,
    prerequisites,
  };
}

export async function searchGlossaryTerms(query?: string) {
  const { GLOSSARY_TERMS } = await import('../../engine/glossary.ts');
  const q = (query ?? '').trim().toLowerCase();
  const filtered = q
    ? GLOSSARY_TERMS.filter(
        (t) =>
          t.term.toLowerCase().includes(q) ||
          t.beginnerExplanation.toLowerCase().includes(q) ||
          t.technicalDefinition.toLowerCase().includes(q)
      )
    : GLOSSARY_TERMS;
  return filtered;
}

export async function getGlossaryTermById(termId: string) {
  const { GLOSSARY_TERMS } = await import('../../engine/glossary.ts');
  const term = GLOSSARY_TERMS.find((t) => t.id === termId);
  if (!term) throw new NotFoundError(`Glossary term '${termId}' not found.`);
  return term;
}

export async function listLessonProgressRecords(userId: number) {
  if (!isDatabaseConfigured()) {
    const progress = await getLearnerProgress(userId);
    return Object.entries(progress.lessons ?? {}).map(([lessonSlug, stateVal]) => {
      const st = (stateVal ?? {}) as { viewed?: boolean; practicalPassed?: boolean; mastered?: boolean };
      return {
        lessonSlug,
        status: st.mastered ? 'COMPLETED' : st.viewed || st.practicalPassed ? 'IN_PROGRESS' : 'NOT_STARTED',
        updatedAt: progress.updatedAt ?? new Date().toISOString(),
      };
    });
  }

  const rows = await db
    .select()
    .from(lessonProgressRecords)
    .where(eq(lessonProgressRecords.userId, userId));

  return rows.map((r) => ({
    id: r.id,
    lessonSlug: r.lessonSlug,
    lessonId: r.lessonId,
    status: r.status,
    startedAt: r.startedAt?.toISOString() ?? null,
    completedAt: r.completedAt?.toISOString() ?? null,
    lastAccessedAt: r.lastAccessedAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function updateSingleLessonProgress(
  userId: number,
  lessonSlug: string,
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'NEEDS_REVIEW'
) {
  getLessonDetail(lessonSlug);
  const now = new Date();
  const progress = await getLearnerProgress(userId);
  const currentEntry = (progress.lessons[lessonSlug] ?? {}) as Record<string, unknown>;
  progress.lessons[lessonSlug] = {
    ...currentEntry,
    viewed: status !== 'NOT_STARTED',
    mastered: status === 'COMPLETED',
    practicalPassed: status === 'COMPLETED' ? true : Boolean(currentEntry.practicalPassed),
  };
  await saveLearnerProgress(userId, progress);

  if (isDatabaseConfigured()) {
    const [catalogLesson] = await db
      .select({ id: lessons.id })
      .from(lessons)
      .where(eq(lessons.slug, lessonSlug))
      .limit(1);
    await db
      .insert(lessonProgressRecords)
      .values({
        userId,
        lessonSlug,
        lessonId: catalogLesson?.id ?? null,
        status,
        startedAt: status !== 'NOT_STARTED' ? now : null,
        completedAt: status === 'COMPLETED' ? now : null,
        lastAccessedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [lessonProgressRecords.userId, lessonProgressRecords.lessonSlug],
        set: {
          status,
          lastAccessedAt: now,
          updatedAt: now,
          ...(status === 'COMPLETED' ? { completedAt: now } : {}),
        },
      });
  }

  if (status === 'COMPLETED') {
    await domainEvents.publish({
      eventType: 'lesson.completed',
      aggregateType: 'lesson',
      aggregateId: lessonSlug,
      actorUserId: userId,
      payload: { lessonSlug, status },
    });
  }

  return {
    lessonSlug,
    status,
    updatedAt: now.toISOString(),
  };
}

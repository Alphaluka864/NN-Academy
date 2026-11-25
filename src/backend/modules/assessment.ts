import crypto from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  assessments,
  challengeAttempts,
  challenges,
  hints,
  hintUsage,
} from '../../db/schema.ts';
import { UserRecord } from '../../db/users.ts';
import { InfrastructureError, NotFoundError } from '../core/errors.ts';

export interface AssessmentDto {
  id: string;
  userId: number;
  lessonOrLabId: string;
  kind: string;
  score: number;
  passed: boolean;
  evidence: Record<string, unknown>;
  submittedAt: string;
}

export interface ChallengeAttemptDto {
  id: string;
  challengeSlug: string;
  userId: number;
  submittedAnswer: Record<string, unknown>;
  score: number;
  passed: boolean;
  independentPerformance: boolean;
  hintsViewedCount: number;
  feedback: Record<string, unknown>;
  submittedAt: string;
}

const fallbackAssessments: AssessmentDto[] = [];
const fallbackChallengeAttempts: ChallengeAttemptDto[] = [];

export async function recordAssessment(
  requester: UserRecord,
  input: {
    lessonOrLabId: string;
    kind: 'quiz' | 'practical_code' | 'prediction' | 'lab_mastery';
    score: number;
    passed: boolean;
    evidence?: Record<string, unknown>;
  }
): Promise<AssessmentDto> {
  const id = `asm_${crypto.randomUUID().slice(0, 10)}`;
  const clampedScore = Math.max(0, Math.min(100, Math.round(input.score)));

  if (!isDatabaseConfigured()) {
    const rec: AssessmentDto = {
      id,
      userId: requester.id,
      lessonOrLabId: input.lessonOrLabId,
      kind: input.kind,
      score: clampedScore,
      passed: Boolean(input.passed),
      evidence: input.evidence ?? {},
      submittedAt: new Date().toISOString(),
    };
    fallbackAssessments.unshift(rec);
    return rec;
  }

  try {
    const inserted = await db
      .insert(assessments)
      .values({
        id,
        userId: requester.id,
        lessonOrLabId: input.lessonOrLabId,
        kind: input.kind,
        score: clampedScore,
        passed: Boolean(input.passed),
        evidenceJson: input.evidence ?? {},
      })
      .returning();

    const r = inserted[0];
    return {
      id: r.id,
      userId: r.userId,
      lessonOrLabId: r.lessonOrLabId,
      kind: r.kind,
      score: r.score,
      passed: r.passed,
      evidence: r.evidenceJson,
      submittedAt: r.submittedAt.toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (recordAssessment):', error);
    throw new InfrastructureError('Unable to record assessment submission.', 503);
  }
}

export async function listAssessments(requester: UserRecord, limit = 50): Promise<AssessmentDto[]> {
  const safeLimit = Math.max(1, Math.min(100, limit));
  if (!isDatabaseConfigured()) {
    return fallbackAssessments
      .filter((a) => requester.role === 'admin' || a.userId === requester.id)
      .slice(0, safeLimit);
  }

  try {
    const rows =
      requester.role === 'admin'
        ? await db.select().from(assessments).orderBy(desc(assessments.submittedAt)).limit(safeLimit)
        : await db
            .select()
            .from(assessments)
            .where(eq(assessments.userId, requester.id))
            .orderBy(desc(assessments.submittedAt))
            .limit(safeLimit);

    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      lessonOrLabId: r.lessonOrLabId,
      kind: r.kind,
      score: r.score,
      passed: r.passed,
      evidence: r.evidenceJson,
      submittedAt: r.submittedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listAssessments):', error);
    throw new InfrastructureError('Unable to retrieve assessment history.', 503);
  }
}

/**
 * Append-only challenge attempt + hint usage persistence (Document 06 Section 9).
 * Never overwrites prior attempts and explicitly tracks independent vs assisted performance.
 */
export async function submitChallengeAttempt(
  requester: UserRecord,
  challengeSlug: string,
  input: {
    submittedAnswer: Record<string, unknown>;
    score: number;
    passed: boolean;
    hintLevelsViewed?: number[];
    feedback?: Record<string, unknown>;
  }
): Promise<ChallengeAttemptDto> {
  const clampedScore = Math.max(0, Math.min(100, Number(input.score)));
  const hintLevels = Array.from(
    new Set((input.hintLevelsViewed ?? []).filter((n) => n >= 1 && n <= 5))
  );
  const independentPerformance = hintLevels.length === 0;

  if (!isDatabaseConfigured()) {
    const dto: ChallengeAttemptDto = {
      id: crypto.randomUUID(),
      challengeSlug,
      userId: requester.id,
      submittedAnswer: input.submittedAnswer,
      score: clampedScore,
      passed: Boolean(input.passed),
      independentPerformance,
      hintsViewedCount: hintLevels.length,
      feedback: input.feedback ?? {},
      submittedAt: new Date().toISOString(),
    };
    fallbackChallengeAttempts.unshift(dto);
    return dto;
  }

  try {
    const [challengeRow] = await db
      .select()
      .from(challenges)
      .where(eq(challenges.slug, challengeSlug))
      .limit(1);
    if (!challengeRow) {
      throw new NotFoundError(`Challenge '${challengeSlug}' not found.`);
    }

    return await db.transaction(async (tx) => {
      const [attempt] = await tx
        .insert(challengeAttempts)
        .values({
          challengeId: challengeRow.id,
          userId: requester.id,
          submittedAnswerJson: input.submittedAnswer,
          score: clampedScore.toFixed(3),
          passed: Boolean(input.passed),
          independentPerformance,
          feedbackJson: input.feedback ?? {},
        })
        .returning();

      let hintsRecorded = 0;
      for (const lvl of hintLevels) {
        let [hintRow] = await tx
          .select()
          .from(hints)
          .where(and(eq(hints.challengeId, challengeRow.id), eq(hints.hintLevel, lvl)))
          .limit(1);
        if (!hintRow) {
          const [createdHint] = await tx
            .insert(hints)
            .values({
              challengeId: challengeRow.id,
              hintLevel: lvl,
              content: `Tier ${lvl} progressive hint for ${challengeRow.title}`,
            })
            .returning();
          hintRow = createdHint;
        }
        await tx.insert(hintUsage).values({
          challengeAttemptId: attempt.id,
          hintId: hintRow.id,
        });
        hintsRecorded += 1;
      }

      return {
        id: attempt.id,
        challengeSlug,
        userId: attempt.userId,
        submittedAnswer: attempt.submittedAnswerJson,
        score: Number(attempt.score),
        passed: attempt.passed,
        independentPerformance: attempt.independentPerformance,
        hintsViewedCount: hintsRecorded,
        feedback: attempt.feedbackJson,
        submittedAt: attempt.submittedAt.toISOString(),
      };
    });
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Database query failed (submitChallengeAttempt):', error);
    throw new InfrastructureError('Unable to record challenge attempt.', 503);
  }
}

export async function listChallengeAttempts(
  requester: UserRecord,
  challengeSlug: string
): Promise<ChallengeAttemptDto[]> {
  if (!isDatabaseConfigured()) {
    return fallbackChallengeAttempts.filter(
      (a) =>
        a.challengeSlug === challengeSlug &&
        (requester.role === 'admin' || a.userId === requester.id)
    );
  }

  try {
    const [challengeRow] = await db
      .select()
      .from(challenges)
      .where(eq(challenges.slug, challengeSlug))
      .limit(1);
    if (!challengeRow) throw new NotFoundError(`Challenge '${challengeSlug}' not found.`);

    const rows =
      requester.role === 'admin'
        ? await db
            .select()
            .from(challengeAttempts)
            .where(eq(challengeAttempts.challengeId, challengeRow.id))
            .orderBy(desc(challengeAttempts.submittedAt))
        : await db
            .select()
            .from(challengeAttempts)
            .where(
              and(
                eq(challengeAttempts.challengeId, challengeRow.id),
                eq(challengeAttempts.userId, requester.id)
              )
            )
            .orderBy(desc(challengeAttempts.submittedAt));

    const results: ChallengeAttemptDto[] = [];
    for (const r of rows) {
      const usages = await db
        .select()
        .from(hintUsage)
        .where(eq(hintUsage.challengeAttemptId, r.id));
      results.push({
        id: r.id,
        challengeSlug,
        userId: r.userId,
        submittedAnswer: r.submittedAnswerJson,
        score: Number(r.score),
        passed: r.passed,
        independentPerformance: r.independentPerformance,
        hintsViewedCount: usages.length,
        feedback: r.feedbackJson,
        submittedAt: r.submittedAt.toISOString(),
      });
    }
    return results;
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Database query failed (listChallengeAttempts):', error);
    throw new InfrastructureError('Unable to retrieve challenge attempts.', 503);
  }
}

export async function listChallengesCatalog() {
  const { ENGINEERING_CHALLENGES } = await import('../../data/challenges.ts');
  return ENGINEERING_CHALLENGES.map((ch) => ({
    id: ch.id,
    title: ch.title,
    difficulty: ch.difficulty,
    recommendedLab: ch.recommendedLab,
    problemStatement: ch.problemStatement,
    acceptanceCriteria: ch.acceptanceCriteria,
  }));
}

export async function getChallengeDetail(challengeSlug: string) {
  const { ENGINEERING_CHALLENGES } = await import('../../data/challenges.ts');
  const ch = ENGINEERING_CHALLENGES.find((c) => c.id === challengeSlug);
  if (!ch) throw new NotFoundError(`Challenge '${challengeSlug}' not found.`);
  return {
    id: ch.id,
    title: ch.title,
    difficulty: ch.difficulty,
    recommendedLab: ch.recommendedLab,
    problemStatement: ch.problemStatement,
    acceptanceCriteria: ch.acceptanceCriteria,
    hintCount: 1,
  };
}

export async function listChallengeHints(challengeSlug: string) {
  const { ENGINEERING_CHALLENGES } = await import('../../data/challenges.ts');
  const ch = ENGINEERING_CHALLENGES.find((c) => c.id === challengeSlug);
  if (!ch) throw new NotFoundError(`Challenge '${challengeSlug}' not found.`);
  return [{ hintLevel: 1, content: ch.hint }];
}

export async function getChallengeAttemptById(
  requester: UserRecord,
  attemptId: string
): Promise<ChallengeAttemptDto> {
  if (!isDatabaseConfigured()) {
    const found = fallbackChallengeAttempts.find((a) => a.id === attemptId);
    if (!found) throw new NotFoundError('Challenge attempt not found.');
    if (requester.role !== 'admin' && found.userId !== requester.id) {
      throw new NotFoundError('Challenge attempt not found.');
    }
    return found;
  }

  const [attempt] = await db
    .select()
    .from(challengeAttempts)
    .where(eq(challengeAttempts.id, attemptId))
    .limit(1);
  if (!attempt || (requester.role !== 'admin' && attempt.userId !== requester.id)) {
    throw new NotFoundError('Challenge attempt not found.');
  }

  const [challengeRow] = await db
    .select({ slug: challenges.slug })
    .from(challenges)
    .where(eq(challenges.id, attempt.challengeId))
    .limit(1);
  const usages = await db
    .select()
    .from(hintUsage)
    .where(eq(hintUsage.challengeAttemptId, attempt.id));

  return {
    id: attempt.id,
    challengeSlug: challengeRow?.slug ?? 'unknown',
    userId: attempt.userId,
    submittedAnswer: attempt.submittedAnswerJson,
    score: Number(attempt.score),
    passed: attempt.passed,
    independentPerformance: attempt.independentPerformance,
    hintsViewedCount: usages.length,
    feedback: attempt.feedbackJson,
    submittedAt: attempt.submittedAt.toISOString(),
  };
}

export async function requestAttemptHint(
  requester: UserRecord,
  attemptId: string,
  hintLevel = 1
) {
  const clampedLevel = Math.max(1, Math.min(5, Math.round(hintLevel)));
  if (!isDatabaseConfigured()) {
    const found = fallbackChallengeAttempts.find((a) => a.id === attemptId);
    if (!found || (requester.role !== 'admin' && found.userId !== requester.id)) {
      throw new NotFoundError('Challenge attempt not found.');
    }
    found.independentPerformance = false;
    found.hintsViewedCount += 1;
    return {
      attemptId: found.id,
      hintLevel: clampedLevel,
      content: `Progressive hint level ${clampedLevel} for ${found.challengeSlug}`,
      independentPerformance: false,
    };
  }

  const [attempt] = await db
    .select()
    .from(challengeAttempts)
    .where(eq(challengeAttempts.id, attemptId))
    .limit(1);
  if (!attempt || (requester.role !== 'admin' && attempt.userId !== requester.id)) {
    throw new NotFoundError('Challenge attempt not found.');
  }

  let [hintRow] = await db
    .select()
    .from(hints)
    .where(and(eq(hints.challengeId, attempt.challengeId), eq(hints.hintLevel, clampedLevel)))
    .limit(1);

  if (!hintRow) {
    const [created] = await db
      .insert(hints)
      .values({
        challengeId: attempt.challengeId,
        hintLevel: clampedLevel,
        content: `Progressive hint tier ${clampedLevel}.`,
      })
      .returning();
    hintRow = created;
  }

  await db.insert(hintUsage).values({
    challengeAttemptId: attempt.id,
    hintId: hintRow.id,
  });
  await db
    .update(challengeAttempts)
    .set({ independentPerformance: false })
    .where(eq(challengeAttempts.id, attempt.id));

  return {
    attemptId: attempt.id,
    hintLevel: hintRow.hintLevel,
    content: hintRow.content,
    independentPerformance: false,
  };
}

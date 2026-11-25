import crypto from 'crypto';
import { desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  experiments,
  hypotheses,
  researchExperiments,
  researchProjects,
  researchQuestions,
} from '../../db/schema.ts';
import { UserRecord } from '../../db/users.ts';
import { ForbiddenError, InfrastructureError, NotFoundError } from '../core/errors.ts';

export interface ResearchProjectDto {
  id: string;
  userId: number;
  title: string;
  researchQuestion: string;
  baselineSummary: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  hypotheses?: HypothesisDto[];
}

export interface HypothesisDto {
  id: string;
  projectId: string;
  userId: number;
  statement: string;
  experimentDesign: string;
  verdict: string;
  evidenceSummary: string;
  createdAt: string;
}

export interface ResearchQuestionDto {
  id: string;
  researchProjectId: string;
  question: string;
  rationale: string;
  status: string;
  createdAt: string;
}

export interface ResearchExperimentLinkDto {
  id: string;
  researchProjectId: string;
  hypothesisId: string | null;
  learnerExperimentId: string;
  experimentRole: string;
  createdAt: string;
}

const fallbackProjects = new Map<string, ResearchProjectDto>();
const fallbackHypotheses = new Map<string, HypothesisDto>();
const fallbackQuestions = new Map<string, ResearchQuestionDto[]>();
const fallbackLinks = new Map<string, ResearchExperimentLinkDto[]>();

export async function createResearchProject(
  requester: UserRecord,
  input: {
    title: string;
    researchQuestion: string;
    baselineSummary?: string;
    researchArea?: string;
  }
): Promise<ResearchProjectDto> {
  const id = `rproj_${crypto.randomUUID().slice(0, 10)}`;
  const nowIso = new Date().toISOString();

  if (!isDatabaseConfigured()) {
    const rec: ResearchProjectDto = {
      id,
      userId: requester.id,
      title: input.title,
      researchQuestion: input.researchQuestion,
      baselineSummary: input.baselineSummary ?? '',
      status: 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso,
      hypotheses: [],
    };
    fallbackProjects.set(id, rec);
    return rec;
  }

  try {
    const inserted = await db
      .insert(researchProjects)
      .values({
        id,
        userId: requester.id,
        title: input.title,
        researchQuestion: input.researchQuestion,
        researchArea: input.researchArea ?? 'neural-networks',
        baselineSummary: input.baselineSummary ?? '',
        status: 'ACTIVE',
      })
      .returning();

    const r = inserted[0];
    return {
      id: r.id,
      userId: r.userId,
      title: r.title,
      researchQuestion: r.researchQuestion,
      baselineSummary: r.baselineSummary,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      hypotheses: [],
    };
  } catch (error) {
    console.error('Database query failed (createResearchProject):', error);
    throw new InfrastructureError('Unable to create research project.', 503);
  }
}

export async function listResearchProjects(requester: UserRecord): Promise<ResearchProjectDto[]> {
  if (!isDatabaseConfigured()) {
    const list = Array.from(fallbackProjects.values())
      .filter((p) => requester.role === 'admin' || p.userId === requester.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return list.map((p) => ({
      ...p,
      hypotheses: Array.from(fallbackHypotheses.values()).filter((h) => h.projectId === p.id),
    }));
  }

  try {
    const projRows =
      requester.role === 'admin'
        ? await db.select().from(researchProjects).orderBy(desc(researchProjects.createdAt))
        : await db
            .select()
            .from(researchProjects)
            .where(eq(researchProjects.userId, requester.id))
            .orderBy(desc(researchProjects.createdAt));

    const hypRows =
      requester.role === 'admin'
        ? await db.select().from(hypotheses).orderBy(desc(hypotheses.createdAt))
        : await db
            .select()
            .from(hypotheses)
            .where(eq(hypotheses.userId, requester.id))
            .orderBy(desc(hypotheses.createdAt));

    return projRows.map((p) => ({
      id: p.id,
      userId: p.userId,
      title: p.title,
      researchQuestion: p.researchQuestion,
      baselineSummary: p.baselineSummary,
      status: p.status,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      hypotheses: hypRows
        .filter((h) => h.projectId === p.id)
        .map((h) => ({
          id: h.id,
          projectId: h.projectId,
          userId: h.userId,
          statement: h.statement,
          experimentDesign: h.experimentDesign,
          verdict: h.verdict,
          evidenceSummary: h.evidenceSummary,
          createdAt: h.createdAt.toISOString(),
        })),
    }));
  } catch (error) {
    console.error('Database query failed (listResearchProjects):', error);
    throw new InfrastructureError('Unable to list research projects.', 503);
  }
}

export async function addHypothesisToProject(
  requester: UserRecord,
  projectId: string,
  input: {
    statement: string;
    experimentDesign: string;
    researchQuestionId?: string | null;
    independentVariables?: Record<string, unknown>;
    dependentVariables?: Record<string, unknown>;
    controls?: Record<string, unknown>;
    expectedOutcome?: string;
    verdict?: string;
    evidenceSummary?: string;
  }
): Promise<HypothesisDto> {
  if (!isDatabaseConfigured()) {
    const project = fallbackProjects.get(projectId);
    if (!project) throw new NotFoundError('Research project not found.');
    if (requester.role !== 'admin' && project.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this research project.');
    }
    const hyp: HypothesisDto = {
      id: `hyp_${crypto.randomUUID().slice(0, 10)}`,
      projectId,
      userId: requester.id,
      statement: input.statement,
      experimentDesign: input.experimentDesign,
      verdict: input.verdict ?? 'OPEN',
      evidenceSummary: input.evidenceSummary ?? '',
      createdAt: new Date().toISOString(),
    };
    fallbackHypotheses.set(hyp.id, hyp);
    return hyp;
  }

  try {
    const projRows = await db
      .select()
      .from(researchProjects)
      .where(eq(researchProjects.id, projectId))
      .limit(1);
    if (!projRows[0]) throw new NotFoundError('Research project not found.');
    if (requester.role !== 'admin' && projRows[0].userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this research project.');
    }

    const inserted = await db
      .insert(hypotheses)
      .values({
        id: `hyp_${crypto.randomUUID().slice(0, 10)}`,
        projectId,
        researchQuestionId: input.researchQuestionId ?? null,
        userId: requester.id,
        statement: input.statement,
        experimentDesign: input.experimentDesign,
        independentVariablesJson: input.independentVariables ?? {},
        dependentVariablesJson: input.dependentVariables ?? {},
        controlsJson: input.controls ?? {},
        expectedOutcome: input.expectedOutcome ?? '',
        verdict: input.verdict ?? 'OPEN',
        evidenceSummary: input.evidenceSummary ?? '',
      })
      .returning();

    const r = inserted[0];
    return {
      id: r.id,
      projectId: r.projectId,
      userId: r.userId,
      statement: r.statement,
      experimentDesign: r.experimentDesign,
      verdict: r.verdict,
      evidenceSummary: r.evidenceSummary,
      createdAt: r.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (addHypothesisToProject):', error);
    throw new InfrastructureError('Unable to add hypothesis to research project.', 503);
  }
}

export async function addResearchQuestion(
  requester: UserRecord,
  projectId: string,
  input: { question: string; rationale?: string }
): Promise<ResearchQuestionDto> {
  if (!isDatabaseConfigured()) {
    const project = fallbackProjects.get(projectId);
    if (!project) throw new NotFoundError('Research project not found.');
    if (requester.role !== 'admin' && project.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this research project.');
    }
    const dto: ResearchQuestionDto = {
      id: crypto.randomUUID(),
      researchProjectId: projectId,
      question: input.question,
      rationale: input.rationale ?? '',
      status: 'OPEN',
      createdAt: new Date().toISOString(),
    };
    const arr = fallbackQuestions.get(projectId) ?? [];
    arr.push(dto);
    fallbackQuestions.set(projectId, arr);
    return dto;
  }

  try {
    const [proj] = await db
      .select()
      .from(researchProjects)
      .where(eq(researchProjects.id, projectId))
      .limit(1);
    if (!proj) throw new NotFoundError('Research project not found.');
    if (requester.role !== 'admin' && proj.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this research project.');
    }

    const [inserted] = await db
      .insert(researchQuestions)
      .values({
        researchProjectId: projectId,
        question: input.question,
        rationale: input.rationale ?? '',
        status: 'OPEN',
      })
      .returning();

    return {
      id: inserted.id,
      researchProjectId: inserted.researchProjectId,
      question: inserted.question,
      rationale: inserted.rationale,
      status: inserted.status,
      createdAt: inserted.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (addResearchQuestion):', error);
    throw new InfrastructureError('Unable to record research question.', 503);
  }
}

export async function linkExperimentToResearchProject(
  requester: UserRecord,
  projectId: string,
  input: {
    learnerExperimentId: string;
    hypothesisId?: string | null;
    experimentRole?: string;
  }
): Promise<ResearchExperimentLinkDto> {
  if (!isDatabaseConfigured()) {
    const project = fallbackProjects.get(projectId);
    if (!project) throw new NotFoundError('Research project not found.');
    if (requester.role !== 'admin' && project.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this research project.');
    }
    const dto: ResearchExperimentLinkDto = {
      id: crypto.randomUUID(),
      researchProjectId: projectId,
      hypothesisId: input.hypothesisId ?? null,
      learnerExperimentId: input.learnerExperimentId,
      experimentRole: input.experimentRole ?? 'TREATMENT',
      createdAt: new Date().toISOString(),
    };
    const arr = fallbackLinks.get(projectId) ?? [];
    arr.push(dto);
    fallbackLinks.set(projectId, arr);
    return dto;
  }

  try {
    const [proj] = await db
      .select()
      .from(researchProjects)
      .where(eq(researchProjects.id, projectId))
      .limit(1);
    if (!proj) throw new NotFoundError('Research project not found.');
    if (requester.role !== 'admin' && proj.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this research project.');
    }

    const [exp] = await db
      .select()
      .from(experiments)
      .where(eq(experiments.id, input.learnerExperimentId))
      .limit(1);
    if (!exp) throw new NotFoundError('Experiment not found.');
    if (requester.role !== 'admin' && exp.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this experiment.');
    }

    const [inserted] = await db
      .insert(researchExperiments)
      .values({
        researchProjectId: projectId,
        hypothesisId: input.hypothesisId ?? null,
        learnerExperimentId: input.learnerExperimentId,
        experimentRole: input.experimentRole ?? 'TREATMENT',
      })
      .returning();

    return {
      id: inserted.id,
      researchProjectId: inserted.researchProjectId,
      hypothesisId: inserted.hypothesisId,
      learnerExperimentId: inserted.learnerExperimentId,
      experimentRole: inserted.experimentRole,
      createdAt: inserted.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (linkExperimentToResearchProject):', error);
    throw new InfrastructureError('Unable to link experiment to research project.', 503);
  }
}

export async function getResearchProjectById(
  requester: UserRecord,
  projectId: string
): Promise<ResearchProjectDto> {
  if (!isDatabaseConfigured()) {
    const project = fallbackProjects.get(projectId);
    if (!project) throw new NotFoundError('Research project not found.');
    if (requester.role !== 'admin' && project.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this research project.');
    }
    return {
      ...project,
      hypotheses: Array.from(fallbackHypotheses.values()).filter((h) => h.projectId === project.id),
    };
  }

  const [proj] = await db
    .select()
    .from(researchProjects)
    .where(eq(researchProjects.id, projectId))
    .limit(1);
  if (!proj) throw new NotFoundError('Research project not found.');
  if (requester.role !== 'admin' && proj.userId !== requester.id) {
    throw new ForbiddenError('Access denied: you do not own this research project.');
  }

  const hypRows = await db
    .select()
    .from(hypotheses)
    .where(eq(hypotheses.projectId, projectId))
    .orderBy(desc(hypotheses.createdAt));

  return {
    id: proj.id,
    userId: proj.userId,
    title: proj.title,
    researchQuestion: proj.researchQuestion,
    baselineSummary: proj.baselineSummary,
    status: proj.status,
    createdAt: proj.createdAt.toISOString(),
    updatedAt: proj.updatedAt.toISOString(),
    hypotheses: hypRows.map((h) => ({
      id: h.id,
      projectId: h.projectId,
      userId: h.userId,
      statement: h.statement,
      experimentDesign: h.experimentDesign,
      verdict: h.verdict,
      evidenceSummary: h.evidenceSummary,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

export async function updateResearchProject(
  requester: UserRecord,
  projectId: string,
  input: { title?: string; researchQuestion?: string; baselineSummary?: string; status?: string }
): Promise<ResearchProjectDto> {
  const existing = await getResearchProjectById(requester, projectId);
  if (!isDatabaseConfigured()) {
    if (input.title !== undefined) existing.title = input.title;
    if (input.researchQuestion !== undefined) existing.researchQuestion = input.researchQuestion;
    if (input.baselineSummary !== undefined) existing.baselineSummary = input.baselineSummary;
    if (input.status !== undefined) existing.status = input.status;
    existing.updatedAt = new Date().toISOString();
    fallbackProjects.set(projectId, existing);
    return existing;
  }

  const [updated] = await db
    .update(researchProjects)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.researchQuestion !== undefined ? { researchQuestion: input.researchQuestion } : {}),
      ...(input.baselineSummary !== undefined ? { baselineSummary: input.baselineSummary } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      updatedAt: new Date(),
    })
    .where(eq(researchProjects.id, projectId))
    .returning();

  return {
    ...existing,
    title: updated.title,
    researchQuestion: updated.researchQuestion,
    baselineSummary: updated.baselineSummary,
    status: updated.status,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function listResearchQuestions(
  requester: UserRecord,
  projectId: string
): Promise<ResearchQuestionDto[]> {
  await getResearchProjectById(requester, projectId);
  if (!isDatabaseConfigured()) {
    return fallbackQuestions.get(projectId) ?? [];
  }
  const rows = await db
    .select()
    .from(researchQuestions)
    .where(eq(researchQuestions.researchProjectId, projectId))
    .orderBy(desc(researchQuestions.createdAt));
  return rows.map((r) => ({
    id: r.id,
    researchProjectId: r.researchProjectId,
    question: r.question,
    rationale: r.rationale,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listResearchHypotheses(
  requester: UserRecord,
  projectId: string
): Promise<HypothesisDto[]> {
  const proj = await getResearchProjectById(requester, projectId);
  return proj.hypotheses ?? [];
}

export async function listResearchExperiments(
  requester: UserRecord,
  projectId: string
): Promise<ResearchExperimentLinkDto[]> {
  await getResearchProjectById(requester, projectId);
  if (!isDatabaseConfigured()) {
    return fallbackLinks.get(projectId) ?? [];
  }
  const rows = await db
    .select()
    .from(researchExperiments)
    .where(eq(researchExperiments.researchProjectId, projectId))
    .orderBy(desc(researchExperiments.createdAt));
  return rows.map((r) => ({
    id: r.id,
    researchProjectId: r.researchProjectId,
    hypothesisId: r.hypothesisId,
    learnerExperimentId: r.learnerExperimentId,
    experimentRole: r.experimentRole,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getResearchExperimentLinkById(
  requester: UserRecord,
  linkId: string
): Promise<ResearchExperimentLinkDto> {
  if (!isDatabaseConfigured()) {
    for (const list of fallbackLinks.values()) {
      const found = list.find((l) => l.id === linkId);
      if (found) {
        await getResearchProjectById(requester, found.researchProjectId);
        return found;
      }
    }
    throw new NotFoundError('Research experiment link not found.');
  }
  const [row] = await db
    .select()
    .from(researchExperiments)
    .where(eq(researchExperiments.id, linkId))
    .limit(1);
  if (!row) throw new NotFoundError('Research experiment link not found.');
  await getResearchProjectById(requester, row.researchProjectId);
  return {
    id: row.id,
    researchProjectId: row.researchProjectId,
    hypothesisId: row.hypothesisId,
    learnerExperimentId: row.learnerExperimentId,
    experimentRole: row.experimentRole,
    createdAt: row.createdAt.toISOString(),
  };
}

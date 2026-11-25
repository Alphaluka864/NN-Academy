import crypto from 'crypto';
import { asc, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  laboratories,
  laboratoryNotebooks,
  laboratorySessions,
  notebookEntries,
} from '../../db/schema.ts';
import { UserRecord } from '../../db/users.ts';
import { LabId } from '../../types/academy.ts';
import { LEARNING_MODES, getProgressiveLabProfile } from '../../engine/progressiveLab.ts';
import { ForbiddenError, InfrastructureError, NotFoundError } from '../core/errors.ts';

export type LaboratoryExecutionType =
  | 'browser_simulation'
  | 'python_execution'
  | 'pytorch_execution'
  | 'pre_recorded_demonstration';

export interface LaboratoryDescriptor {
  labId: LabId;
  title: string;
  executionTypes: LaboratoryExecutionType[];
  primaryExecutionType: LaboratoryExecutionType;
  modesSupported: string[];
  coreGoal: string;
}

export interface LaboratorySessionDto {
  id: string;
  labSlug: string;
  userId: number;
  learningMode: string;
  difficultyLevel: number;
  sessionState: Record<string, unknown>;
  status: string;
  startedAt: string;
  endedAt: string | null;
}

export type NotebookEntryType =
  | 'OBJECTIVE'
  | 'HYPOTHESIS'
  | 'CODE'
  | 'CONFIGURATION'
  | 'OBSERVATION'
  | 'RESULT'
  | 'ERROR'
  | 'DIAGNOSIS'
  | 'CONCLUSION'
  | 'ATTACHMENT';

export interface NotebookEntryDto {
  id: string;
  notebookId: string;
  entryType: NotebookEntryType;
  title: string;
  content: Record<string, unknown>;
  sequenceNumber: number;
  createdAt: string;
}

export interface LaboratoryNotebookDto {
  id: string;
  ownerId: number;
  title: string;
  description: string;
  notebookType: string;
  createdAt: string;
  updatedAt: string;
  entries?: NotebookEntryDto[];
}

const LAB_CATALOG: Array<{ labId: LabId; title: string; primaryExecutionType: LaboratoryExecutionType }> = [
  { labId: 'ecosystem', title: 'AI Ecosystem', primaryExecutionType: 'browser_simulation' },
  { labId: 'math-lab', title: 'Math Playground', primaryExecutionType: 'browser_simulation' },
  { labId: 'neuron', title: 'Artificial Neuron', primaryExecutionType: 'browser_simulation' },
  { labId: 'network-builder', title: 'MLP Builder', primaryExecutionType: 'browser_simulation' },
  { labId: 'activations', title: 'Activations', primaryExecutionType: 'browser_simulation' },
  { labId: 'forward-prop', title: 'Forward Pass', primaryExecutionType: 'browser_simulation' },
  { labId: 'loss-lab', title: 'Loss Functions', primaryExecutionType: 'browser_simulation' },
  { labId: 'backprop', title: 'Backprop Engine', primaryExecutionType: 'browser_simulation' },
  { labId: 'optimizers', title: 'Optimizers 2D', primaryExecutionType: 'browser_simulation' },
  { labId: 'training-failure', title: 'Training & Failures', primaryExecutionType: 'browser_simulation' },
  { labId: 'debugger-arch-lab', title: 'Debugger & Arch Editor', primaryExecutionType: 'browser_simulation' },
  { labId: 'cnn-lab', title: 'CNN Convolution', primaryExecutionType: 'browser_simulation' },
  { labId: 'rnn-lab', title: 'RNN & BPTT', primaryExecutionType: 'browser_simulation' },
  { labId: 'lstm-lab', title: 'LSTM Cell Gating', primaryExecutionType: 'browser_simulation' },
  { labId: 'transformer-lab', title: 'Transformer Attention', primaryExecutionType: 'browser_simulation' },
  { labId: 'advanced-arch-lab', title: 'Specialized Architectures', primaryExecutionType: 'browser_simulation' },
  { labId: 'python-lab', title: 'Python Scratch vs PyTorch', primaryExecutionType: 'python_execution' },
  { labId: 'data-engineering-lab', title: 'Data Engineering & Lineage', primaryExecutionType: 'python_execution' },
  { labId: 'systems-mlops', title: 'Systems & MLOps', primaryExecutionType: 'python_execution' },
  { labId: 'hardware-lab', title: 'Hardware & Performance', primaryExecutionType: 'browser_simulation' },
  { labId: 'interpretability-lab', title: 'Interpretability & Defense', primaryExecutionType: 'python_execution' },
  { labId: 'research-lab', title: 'Research & Ablations', primaryExecutionType: 'pytorch_execution' },
  { labId: 'simulation-engine', title: 'Simulation Engine Workbench', primaryExecutionType: 'browser_simulation' },
];

const fallbackSessions = new Map<string, LaboratorySessionDto>();
const fallbackNotebooks = new Map<string, LaboratoryNotebookDto>();
const fallbackNotebookEntries = new Map<string, NotebookEntryDto[]>();

export function listLaboratoryDescriptors(): LaboratoryDescriptor[] {
  return LAB_CATALOG.map((item) => {
    const profile = getProgressiveLabProfile(item.labId);
    return {
      labId: item.labId,
      title: item.title,
      primaryExecutionType: item.primaryExecutionType,
      executionTypes: ['browser_simulation', 'python_execution'],
      modesSupported: LEARNING_MODES.map((m) => m.id),
      coreGoal: profile.coreGoal,
    };
  });
}

export function getLaboratoryDescriptor(labId: LabId): LaboratoryDescriptor | null {
  const found = LAB_CATALOG.find((item) => item.labId === labId);
  if (!found) return null;
  const profile = getProgressiveLabProfile(found.labId);
  return {
    labId: found.labId,
    title: found.title,
    primaryExecutionType: found.primaryExecutionType,
    executionTypes: ['browser_simulation', 'python_execution'],
    modesSupported: LEARNING_MODES.map((m) => m.id),
    coreGoal: profile.coreGoal,
  };
}

export async function startLaboratorySession(
  requester: UserRecord,
  labSlug: string,
  input: {
    learningMode?: string;
    difficultyLevel?: number;
    sessionState?: Record<string, unknown>;
  }
): Promise<LaboratorySessionDto> {
  const descriptor = getLaboratoryDescriptor(labSlug as LabId);
  if (!descriptor) {
    throw new NotFoundError(`Laboratory '${labSlug}' not found.`);
  }

  const learningMode = input.learningMode ?? 'LEARN';
  const difficultyLevel = Math.max(1, Math.min(5, Math.round(input.difficultyLevel ?? 1)));
  const sessionState = input.sessionState ?? {};

  if (!isDatabaseConfigured()) {
    const rec: LaboratorySessionDto = {
      id: crypto.randomUUID(),
      labSlug,
      userId: requester.id,
      learningMode,
      difficultyLevel,
      sessionState,
      status: 'ACTIVE',
      startedAt: new Date().toISOString(),
      endedAt: null,
    };
    fallbackSessions.set(rec.id, rec);
    return rec;
  }

  try {
    const [labRow] = await db
      .select()
      .from(laboratories)
      .where(eq(laboratories.slug, labSlug))
      .limit(1);
    if (!labRow) {
      throw new NotFoundError(`Laboratory '${labSlug}' not found in catalog.`);
    }

    const [inserted] = await db
      .insert(laboratorySessions)
      .values({
        laboratoryId: labRow.id,
        userId: requester.id,
        learningMode,
        difficultyLevel,
        sessionStateJson: sessionState,
        status: 'ACTIVE',
      })
      .returning();

    return {
      id: inserted.id,
      labSlug,
      userId: inserted.userId,
      learningMode: inserted.learningMode,
      difficultyLevel: inserted.difficultyLevel,
      sessionState: inserted.sessionStateJson,
      status: inserted.status,
      startedAt: inserted.startedAt.toISOString(),
      endedAt: inserted.endedAt?.toISOString() ?? null,
    };
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Database query failed (startLaboratorySession):', error);
    throw new InfrastructureError('Unable to start laboratory session.', 503);
  }
}

export async function updateLaboratorySession(
  requester: UserRecord,
  sessionId: string,
  input: {
    learningMode?: string;
    difficultyLevel?: number;
    sessionState?: Record<string, unknown>;
    status?: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  }
): Promise<LaboratorySessionDto> {
  if (!isDatabaseConfigured()) {
    const existing = fallbackSessions.get(sessionId);
    if (!existing) throw new NotFoundError('Laboratory session not found.');
    if (requester.role !== 'admin' && existing.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this laboratory session.');
    }
    if (input.learningMode) existing.learningMode = input.learningMode;
    if (input.difficultyLevel !== undefined) existing.difficultyLevel = input.difficultyLevel;
    if (input.sessionState) existing.sessionState = input.sessionState;
    if (input.status) {
      existing.status = input.status;
      if (input.status === 'COMPLETED') existing.endedAt = new Date().toISOString();
    }
    return existing;
  }

  try {
    const [existing] = await db
      .select()
      .from(laboratorySessions)
      .where(eq(laboratorySessions.id, sessionId))
      .limit(1);
    if (!existing) throw new NotFoundError('Laboratory session not found.');
    if (requester.role !== 'admin' && existing.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this laboratory session.');
    }

    const [labRow] = await db
      .select({ slug: laboratories.slug })
      .from(laboratories)
      .where(eq(laboratories.id, existing.laboratoryId))
      .limit(1);

    const [updated] = await db
      .update(laboratorySessions)
      .set({
        ...(input.learningMode ? { learningMode: input.learningMode } : {}),
        ...(input.difficultyLevel !== undefined ? { difficultyLevel: input.difficultyLevel } : {}),
        ...(input.sessionState ? { sessionStateJson: input.sessionState } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.status === 'COMPLETED' ? { endedAt: new Date() } : {}),
      })
      .where(eq(laboratorySessions.id, sessionId))
      .returning();

    return {
      id: updated.id,
      labSlug: labRow?.slug ?? 'unknown',
      userId: updated.userId,
      learningMode: updated.learningMode,
      difficultyLevel: updated.difficultyLevel,
      sessionState: updated.sessionStateJson,
      status: updated.status,
      startedAt: updated.startedAt.toISOString(),
      endedAt: updated.endedAt?.toISOString() ?? null,
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (updateLaboratorySession):', error);
    throw new InfrastructureError('Unable to update laboratory session.', 503);
  }
}

export async function getLaboratorySession(
  requester: UserRecord,
  sessionId: string
): Promise<LaboratorySessionDto> {
  if (!isDatabaseConfigured()) {
    const existing = fallbackSessions.get(sessionId);
    if (!existing) throw new NotFoundError('Laboratory session not found.');
    if (requester.role !== 'admin' && existing.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this laboratory session.');
    }
    return existing;
  }

  try {
    const [existing] = await db
      .select()
      .from(laboratorySessions)
      .where(eq(laboratorySessions.id, sessionId))
      .limit(1);
    if (!existing) throw new NotFoundError('Laboratory session not found.');
    if (requester.role !== 'admin' && existing.userId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this laboratory session.');
    }
    const [labRow] = await db
      .select({ slug: laboratories.slug })
      .from(laboratories)
      .where(eq(laboratories.id, existing.laboratoryId))
      .limit(1);

    return {
      id: existing.id,
      labSlug: labRow?.slug ?? 'unknown',
      userId: existing.userId,
      learningMode: existing.learningMode,
      difficultyLevel: existing.difficultyLevel,
      sessionState: existing.sessionStateJson,
      status: existing.status,
      startedAt: existing.startedAt.toISOString(),
      endedAt: existing.endedAt?.toISOString() ?? null,
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (getLaboratorySession):', error);
    throw new InfrastructureError('Unable to retrieve laboratory session.', 503);
  }
}

export async function completeLaboratorySession(
  requester: UserRecord,
  sessionId: string
): Promise<LaboratorySessionDto> {
  return updateLaboratorySession(requester, sessionId, { status: 'COMPLETED' });
}

export async function createNotebook(
  requester: UserRecord,
  input: {
    title: string;
    description?: string;
    notebookType?: string;
  }
): Promise<LaboratoryNotebookDto> {
  if (!isDatabaseConfigured()) {
    const now = new Date().toISOString();
    const rec: LaboratoryNotebookDto = {
      id: crypto.randomUUID(),
      ownerId: requester.id,
      title: input.title,
      description: input.description ?? '',
      notebookType: input.notebookType ?? 'RESEARCH',
      createdAt: now,
      updatedAt: now,
      entries: [],
    };
    fallbackNotebooks.set(rec.id, rec);
    fallbackNotebookEntries.set(rec.id, []);
    return rec;
  }

  try {
    const [inserted] = await db
      .insert(laboratoryNotebooks)
      .values({
        ownerId: requester.id,
        title: input.title,
        description: input.description ?? '',
        notebookType: input.notebookType ?? 'RESEARCH',
      })
      .returning();

    return {
      id: inserted.id,
      ownerId: inserted.ownerId,
      title: inserted.title,
      description: inserted.description,
      notebookType: inserted.notebookType,
      createdAt: inserted.createdAt.toISOString(),
      updatedAt: inserted.updatedAt.toISOString(),
      entries: [],
    };
  } catch (error) {
    console.error('Database query failed (createNotebook):', error);
    throw new InfrastructureError('Unable to create laboratory notebook.', 503);
  }
}

export async function listNotebooks(requester: UserRecord): Promise<LaboratoryNotebookDto[]> {
  if (!isDatabaseConfigured()) {
    return Array.from(fallbackNotebooks.values())
      .filter((nb) => requester.role === 'admin' || nb.ownerId === requester.id)
      .map((nb) => ({
        ...nb,
        entries: fallbackNotebookEntries.get(nb.id) ?? [],
      }));
  }

  try {
    const rows =
      requester.role === 'admin'
        ? await db.select().from(laboratoryNotebooks).orderBy(desc(laboratoryNotebooks.updatedAt))
        : await db
            .select()
            .from(laboratoryNotebooks)
            .where(eq(laboratoryNotebooks.ownerId, requester.id))
            .orderBy(desc(laboratoryNotebooks.updatedAt));

    const results: LaboratoryNotebookDto[] = [];
    for (const nb of rows) {
      const entries = await db
        .select()
        .from(notebookEntries)
        .where(eq(notebookEntries.notebookId, nb.id))
        .orderBy(asc(notebookEntries.sequenceNumber));
      results.push({
        id: nb.id,
        ownerId: nb.ownerId,
        title: nb.title,
        description: nb.description,
        notebookType: nb.notebookType,
        createdAt: nb.createdAt.toISOString(),
        updatedAt: nb.updatedAt.toISOString(),
        entries: entries.map((e) => ({
          id: e.id,
          notebookId: e.notebookId,
          entryType: e.entryType as NotebookEntryType,
          title: e.title,
          content: e.contentJson,
          sequenceNumber: e.sequenceNumber,
          createdAt: e.createdAt.toISOString(),
        })),
      });
    }
    return results;
  } catch (error) {
    console.error('Database query failed (listNotebooks):', error);
    throw new InfrastructureError('Unable to list laboratory notebooks.', 503);
  }
}

export async function addNotebookEntry(
  requester: UserRecord,
  notebookId: string,
  input: {
    entryType: NotebookEntryType;
    title: string;
    content: Record<string, unknown>;
  }
): Promise<NotebookEntryDto> {
  if (!isDatabaseConfigured()) {
    const nb = fallbackNotebooks.get(notebookId);
    if (!nb) throw new NotFoundError('Laboratory notebook not found.');
    if (requester.role !== 'admin' && nb.ownerId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this laboratory notebook.');
    }
    const existing = fallbackNotebookEntries.get(notebookId) ?? [];
    const seq = existing.length + 1;
    const entry: NotebookEntryDto = {
      id: crypto.randomUUID(),
      notebookId,
      entryType: input.entryType,
      title: input.title,
      content: input.content,
      sequenceNumber: seq,
      createdAt: new Date().toISOString(),
    };
    existing.push(entry);
    fallbackNotebookEntries.set(notebookId, existing);
    nb.updatedAt = new Date().toISOString();
    return entry;
  }

  try {
    return await db.transaction(async (tx) => {
      const [nb] = await tx
        .select()
        .from(laboratoryNotebooks)
        .where(eq(laboratoryNotebooks.id, notebookId))
        .limit(1);
      if (!nb) throw new NotFoundError('Laboratory notebook not found.');
      if (requester.role !== 'admin' && nb.ownerId !== requester.id) {
        throw new ForbiddenError('Access denied: you do not own this laboratory notebook.');
      }

      const existing = await tx
        .select({ seq: notebookEntries.sequenceNumber })
        .from(notebookEntries)
        .where(eq(notebookEntries.notebookId, notebookId))
        .orderBy(desc(notebookEntries.sequenceNumber))
        .limit(1);
      const nextSeq = (existing[0]?.seq ?? 0) + 1;

      const [inserted] = await tx
        .insert(notebookEntries)
        .values({
          notebookId,
          entryType: input.entryType,
          title: input.title,
          contentJson: input.content,
          sequenceNumber: nextSeq,
        })
        .returning();

      await tx
        .update(laboratoryNotebooks)
        .set({ updatedAt: new Date() })
        .where(eq(laboratoryNotebooks.id, notebookId));

      return {
        id: inserted.id,
        notebookId: inserted.notebookId,
        entryType: inserted.entryType as NotebookEntryType,
        title: inserted.title,
        content: inserted.contentJson,
        sequenceNumber: inserted.sequenceNumber,
        createdAt: inserted.createdAt.toISOString(),
      };
    });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (addNotebookEntry):', error);
    throw new InfrastructureError('Unable to append notebook entry.', 503);
  }
}

export async function getNotebookById(
  requester: UserRecord,
  notebookId: string
): Promise<LaboratoryNotebookDto> {
  if (!isDatabaseConfigured()) {
    const nb = fallbackNotebooks.get(notebookId);
    if (!nb) throw new NotFoundError('Laboratory notebook not found.');
    if (requester.role !== 'admin' && nb.ownerId !== requester.id) {
      throw new ForbiddenError('Access denied: you do not own this laboratory notebook.');
    }
    return { ...nb, entries: fallbackNotebookEntries.get(nb.id) ?? [] };
  }

  const [nb] = await db
    .select()
    .from(laboratoryNotebooks)
    .where(eq(laboratoryNotebooks.id, notebookId))
    .limit(1);
  if (!nb) throw new NotFoundError('Laboratory notebook not found.');
  if (requester.role !== 'admin' && nb.ownerId !== requester.id) {
    throw new ForbiddenError('Access denied: you do not own this laboratory notebook.');
  }

  const entries = await db
    .select()
    .from(notebookEntries)
    .where(eq(notebookEntries.notebookId, nb.id))
    .orderBy(asc(notebookEntries.sequenceNumber));

  return {
    id: nb.id,
    ownerId: nb.ownerId,
    title: nb.title,
    description: nb.description,
    notebookType: nb.notebookType,
    createdAt: nb.createdAt.toISOString(),
    updatedAt: nb.updatedAt.toISOString(),
    entries: entries.map((e) => ({
      id: e.id,
      notebookId: e.notebookId,
      entryType: e.entryType as NotebookEntryType,
      title: e.title,
      content: e.contentJson,
      sequenceNumber: e.sequenceNumber,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export async function updateNotebook(
  requester: UserRecord,
  notebookId: string,
  input: { title?: string; description?: string }
): Promise<LaboratoryNotebookDto> {
  const existing = await getNotebookById(requester, notebookId);
  if (!isDatabaseConfigured()) {
    if (input.title !== undefined) existing.title = input.title;
    if (input.description !== undefined) existing.description = input.description;
    existing.updatedAt = new Date().toISOString();
    fallbackNotebooks.set(notebookId, existing);
    return existing;
  }

  const [updated] = await db
    .update(laboratoryNotebooks)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      updatedAt: new Date(),
    })
    .where(eq(laboratoryNotebooks.id, notebookId))
    .returning();

  return {
    ...existing,
    title: updated.title,
    description: updated.description,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function listNotebookEntries(
  requester: UserRecord,
  notebookId: string
): Promise<NotebookEntryDto[]> {
  const nb = await getNotebookById(requester, notebookId);
  return nb.entries ?? [];
}

export async function updateNotebookEntry(
  requester: UserRecord,
  entryId: string,
  input: { title?: string; content?: Record<string, unknown> }
): Promise<NotebookEntryDto> {
  if (!isDatabaseConfigured()) {
    for (const [nbId, entries] of fallbackNotebookEntries.entries()) {
      const idx = entries.findIndex((e) => e.id === entryId);
      if (idx !== -1) {
        const nb = fallbackNotebooks.get(nbId);
        if (nb && requester.role !== 'admin' && nb.ownerId !== requester.id) {
          throw new ForbiddenError('Access denied: you do not own this notebook entry.');
        }
        if (input.title !== undefined) entries[idx].title = input.title;
        if (input.content !== undefined) entries[idx].content = input.content;
        return entries[idx];
      }
    }
    throw new NotFoundError('Notebook entry not found.');
  }

  const [entry] = await db
    .select()
    .from(notebookEntries)
    .where(eq(notebookEntries.id, entryId))
    .limit(1);
  if (!entry) throw new NotFoundError('Notebook entry not found.');
  await getNotebookById(requester, entry.notebookId);

  const [updated] = await db
    .update(notebookEntries)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.content !== undefined ? { contentJson: input.content } : {}),
      updatedAt: new Date(),
    })
    .where(eq(notebookEntries.id, entryId))
    .returning();

  return {
    id: updated.id,
    notebookId: updated.notebookId,
    entryType: updated.entryType as NotebookEntryType,
    title: updated.title,
    content: updated.contentJson,
    sequenceNumber: updated.sequenceNumber,
    createdAt: updated.createdAt.toISOString(),
  };
}

export async function deleteNotebookEntry(
  requester: UserRecord,
  entryId: string
): Promise<void> {
  if (!isDatabaseConfigured()) {
    for (const [nbId, entries] of fallbackNotebookEntries.entries()) {
      const idx = entries.findIndex((e) => e.id === entryId);
      if (idx !== -1) {
        const nb = fallbackNotebooks.get(nbId);
        if (nb && requester.role !== 'admin' && nb.ownerId !== requester.id) {
          throw new ForbiddenError('Access denied: you do not own this notebook entry.');
        }
        entries.splice(idx, 1);
        return;
      }
    }
    throw new NotFoundError('Notebook entry not found.');
  }

  const [entry] = await db
    .select()
    .from(notebookEntries)
    .where(eq(notebookEntries.id, entryId))
    .limit(1);
  if (!entry) throw new NotFoundError('Notebook entry not found.');
  await getNotebookById(requester, entry.notebookId);
  await db.delete(notebookEntries).where(eq(notebookEntries.id, entryId));
}

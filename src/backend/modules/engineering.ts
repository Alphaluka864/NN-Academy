import crypto from 'crypto';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  artifactReferences,
  artifacts,
  datasetAccess,
  datasets,
  datasetVersions,
  experimentPredictions,
  experimentResults,
  experiments,
  modelEvaluations,
  models,
  modelVersions,
  storageObjects,
} from '../../db/schema.ts';
import { UserRecord } from '../../db/users.ts';
import { defaultObjectStore } from '../storage/objectStore.ts';
import {
  ConflictError,
  ForbiddenError,
  InfrastructureError,
  NotFoundError,
  PayloadTooLargeError,
  PreconditionFailedError,
  SemanticValidationError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../core/errors.ts';
import { domainEvents } from '../core/events.ts';

const MAX_ARTIFACT_UPLOAD_BYTES = 2 * 1024 * 1024;
const ALLOWED_ARTIFACT_MIME_TYPES = new Set([
  'application/json',
  'text/plain',
  'text/csv',
  'application/octet-stream',
]);
const UPLOAD_SIGNING_SECRET =
  process.env.ARTIFACT_UPLOAD_SECRET || crypto.randomBytes(32).toString('hex');

export interface ExperimentDto {
  id: string;
  userId: number;
  labId: string;
  researchProjectId: string | null;
  title: string;
  objective: string;
  hypothesis: string;
  executionType: string;
  datasetId: string;
  datasetVersion: string;
  modelConfig: Record<string, unknown>;
  hyperparameters: Record<string, unknown>;
  configurationSnapshot?: Record<string, unknown>;
  codeSnapshot: string;
  seed: number;
  runtimeEnvironment: string;
  results: Record<string, unknown> | null;
  status: string;
  version: number;
  createdAt: string;
  completedAt: string | null;
}

export interface ExperimentPredictionDto {
  id: string;
  experimentId: string;
  userId: number;
  prediction: Record<string, unknown>;
  explanation: string;
  submittedAt: string;
}

export interface ExperimentResultDto {
  id: string;
  experimentId: string;
  executionJobId: string | null;
  resultData: Record<string, unknown>;
  metrics: Record<string, unknown>;
  summary: string;
  createdAt: string;
}

export interface ArtifactDto {
  id: string;
  userId: number;
  storageObjectId?: string | null;
  experimentId: string | null;
  jobId: string | null;
  kind: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  status?: string;
  createdAt: string;
}

export interface ModelDto {
  id: string;
  userId: number;
  experimentId: string | null;
  name: string;
  architectureTopology: string;
  framework: string;
  parameterCount: number;
  checkpointArtifactId: string | null;
  metrics: Record<string, unknown>;
  createdAt: string;
}

export interface ModelVersionDto {
  id: string;
  modelId: string;
  versionNumber: number;
  architectureConfig: Record<string, unknown>;
  parameterCount: number;
  modelArtifactId: string | null;
  trainingExperimentId: string | null;
  createdAt: string;
}

export interface ModelEvaluationDto {
  id: string;
  modelVersionId: string;
  datasetVersionId: string;
  evaluationMetrics: Record<string, unknown>;
  evaluationConfig: Record<string, unknown>;
  executionJobId: string | null;
  createdAt: string;
}

export interface DatasetDto {
  id: string;
  name: string;
  description?: string;
  version: string;
  visibility?: string;
  isPublic: boolean;
  currentVersionId?: string | null;
  schema: Record<string, unknown>;
  sampleCount: number;
  metadata: Record<string, unknown>;
}

export interface DatasetVersionDto {
  id: string;
  datasetId: string;
  versionNumber: number;
  storageObjectId: string | null;
  fileFormat: string;
  sizeBytes: number;
  checksumSha256: string;
  rowCount: number;
  featureMetadata: Record<string, unknown>;
  preprocessingMetadata: Record<string, unknown>;
  isImmutable: boolean;
  createdAt: string;
}

const BUILTIN_DATASETS: DatasetDto[] = [
  {
    id: 'xor',
    name: 'XOR Parity Classification',
    version: '1.0.0',
    visibility: 'PUBLIC',
    isPublic: true,
    schema: { features: ['x1', 'x2'], target: 'y_binary' },
    sampleCount: 80,
    metadata: { linearlySeparable: false, defaultNoise: 0.08 },
  },
  {
    id: 'circle',
    name: 'Concentric Rings (Circle)',
    version: '1.0.0',
    visibility: 'PUBLIC',
    isPublic: true,
    schema: { features: ['x1', 'x2'], target: 'y_binary' },
    sampleCount: 88,
    metadata: { linearlySeparable: false, requiresRadialFeatureOrHiddenLayer: true },
  },
  {
    id: 'moons',
    name: 'Two Interleaving Moons',
    version: '1.0.0',
    visibility: 'PUBLIC',
    isPublic: true,
    schema: { features: ['x1', 'x2'], target: 'y_binary' },
    sampleCount: 88,
    metadata: { linearlySeparable: false, defaultNoise: 0.08 },
  },
  {
    id: 'spiral',
    name: 'Two-Arm Non-Convex Spiral',
    version: '1.0.0',
    visibility: 'PUBLIC',
    isPublic: true,
    schema: { features: ['x1', 'x2'], target: 'y_binary' },
    sampleCount: 120,
    metadata: { linearlySeparable: false, difficulty: 'hard' },
  },
  {
    id: 'linear',
    name: 'Linearly Separable Half-Plane',
    version: '1.0.0',
    visibility: 'PUBLIC',
    isPublic: true,
    schema: { features: ['x1', 'x2'], target: 'y_binary' },
    sampleCount: 80,
    metadata: { linearlySeparable: true },
  },
];

const fallbackExperiments = new Map<string, ExperimentDto>();
const fallbackPredictions = new Map<string, ExperimentPredictionDto[]>();
const fallbackResults = new Map<string, ExperimentResultDto[]>();
const fallbackArtifacts = new Map<string, ArtifactDto & { storageKey: string }>();
const fallbackModels = new Map<string, ModelDto>();
const fallbackModelVersions = new Map<string, ModelVersionDto[]>();
const fallbackModelEvaluations = new Map<string, ModelEvaluationDto[]>();
const fallbackCustomDatasets = new Map<string, DatasetDto & { ownerUserId: number }>();
const fallbackDatasetVersions = new Map<string, DatasetVersionDto[]>();
const fallbackDatasetPayloads = new Map<string, Buffer>();
const fallbackDatasetAccess = new Map<string, Map<number, string>>();

function assertOwner(ownerUserId: number, requester: UserRecord, resourceLabel: string) {
  if (requester.role !== 'admin' && ownerUserId !== requester.id) {
    throw new ForbiddenError(`Access denied: you do not own this ${resourceLabel}.`);
  }
}

export async function listDatasets(requester?: UserRecord): Promise<DatasetDto[]> {
  if (!isDatabaseConfigured()) {
    const custom = Array.from(fallbackCustomDatasets.values()).filter((d) => {
      if (d.isPublic || d.visibility === 'PUBLIC') return true;
      if (!requester) return false;
      if (requester.role === 'admin' || d.ownerUserId === requester.id) return true;
      return fallbackDatasetAccess.get(d.id)?.has(requester.id) ?? false;
    });
    const seen = new Set(custom.map((d) => d.id));
    return [...BUILTIN_DATASETS.filter((b) => !seen.has(b.id)), ...custom];
  }

  try {
    let sharedIds: string[] = [];
    if (requester) {
      const grants = await db
        .select({ datasetId: datasetAccess.datasetId })
        .from(datasetAccess)
        .where(eq(datasetAccess.userId, requester.id));
      sharedIds = grants.map((g) => g.datasetId);
    }

    const rows = requester
      ? sharedIds.length > 0
        ? await db
            .select()
            .from(datasets)
            .where(
              or(
                eq(datasets.isPublic, true),
                eq(datasets.ownerUserId, requester.id),
                inArray(datasets.id, sharedIds)
              )
            )
        : await db
            .select()
            .from(datasets)
            .where(or(eq(datasets.isPublic, true), eq(datasets.ownerUserId, requester.id)))
      : await db.select().from(datasets).where(eq(datasets.isPublic, true));

    const custom: DatasetDto[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      version: r.version,
      visibility: r.visibility,
      isPublic: r.isPublic,
      currentVersionId: r.currentVersionId,
      schema: r.schemaJson,
      sampleCount: r.sampleCount,
      metadata: r.metadataJson,
    }));
    const seen = new Set(custom.map((d) => d.id));
    return [...BUILTIN_DATASETS.filter((b) => !seen.has(b.id)), ...custom];
  } catch (error) {
    console.error('Database query failed (listDatasets):', error);
    throw new InfrastructureError('Unable to list datasets.', 503);
  }
}

export async function createDataset(
  requester: UserRecord,
  input: {
    name: string;
    description?: string;
    datasetType?: string;
    visibility?: 'PRIVATE' | 'SHARED' | 'PUBLIC';
    fileFormat?: string;
    rowCount: number;
    featureMetadata?: Record<string, unknown>;
    preprocessingMetadata?: Record<string, unknown>;
    content?: string;
  }
): Promise<{ dataset: DatasetDto; initialVersion: DatasetVersionDto }> {
  const datasetId = `ds_${crypto.randomUUID().slice(0, 10)}`;
  const visibility = input.visibility ?? 'PRIVATE';
  const isPublic = visibility === 'PUBLIC';
  const rawContent =
    input.content ??
    JSON.stringify({
      name: input.name,
      rowCount: input.rowCount,
      featureMetadata: input.featureMetadata ?? {},
      preprocessingMetadata: input.preprocessingMetadata ?? {},
    });
  const checksum = crypto.createHash('sha256').update(rawContent, 'utf8').digest('hex');

  if (!isDatabaseConfigured()) {
    const verId = crypto.randomUUID();
    const versionDto: DatasetVersionDto = {
      id: verId,
      datasetId,
      versionNumber: 1,
      storageObjectId: null,
      fileFormat: input.fileFormat ?? 'json',
      sizeBytes: Buffer.byteLength(rawContent, 'utf8'),
      checksumSha256: checksum,
      rowCount: input.rowCount,
      featureMetadata: input.featureMetadata ?? {},
      preprocessingMetadata: input.preprocessingMetadata ?? {},
      isImmutable: true,
      createdAt: new Date().toISOString(),
    };
    const dsDto: DatasetDto & { ownerUserId: number } = {
      id: datasetId,
      ownerUserId: requester.id,
      name: input.name,
      description: input.description ?? '',
      version: '1.0.0',
      visibility,
      isPublic,
      currentVersionId: verId,
      schema: input.featureMetadata ?? {},
      sampleCount: input.rowCount,
      metadata: input.preprocessingMetadata ?? {},
    };
    fallbackCustomDatasets.set(datasetId, dsDto);
    fallbackDatasetVersions.set(datasetId, [versionDto]);
    fallbackDatasetPayloads.set(verId, Buffer.from(rawContent, 'utf8'));
    return { dataset: dsDto, initialVersion: versionDto };
  }

  const safeFormat = (input.fileFormat ?? 'json').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'json';
  const storageKey = `users/${requester.uid}/datasets/${datasetId}/v1.${safeFormat}`;
  const stored = await defaultObjectStore.putObject(storageKey, rawContent);

  try {
    return await db.transaction(async (tx) => {
      const [storageObj] = await tx
        .insert(storageObjects)
        .values({
          ownerId: requester.id,
          objectKey: stored.storageKey,
          storageProvider: 'local-fs',
          contentType: 'application/json',
          sizeBytes: stored.sizeBytes,
          checksumSha256: stored.sha256,
          status: 'AVAILABLE',
        })
        .returning();

      await tx.insert(datasets).values({
        id: datasetId,
        ownerUserId: requester.id,
        name: input.name,
        description: input.description ?? '',
        datasetType: input.datasetType ?? 'tabular',
        version: '1.0.0',
        visibility,
        isPublic,
        schemaJson: input.featureMetadata ?? {},
        sampleCount: input.rowCount,
        metadataJson: input.preprocessingMetadata ?? {},
      });

      const [ver] = await tx
        .insert(datasetVersions)
        .values({
          datasetId,
          versionNumber: 1,
          storageObjectId: storageObj.id,
          fileFormat: input.fileFormat ?? 'json',
          sizeBytes: stored.sizeBytes,
          checksumSha256: stored.sha256,
          rowCount: input.rowCount,
          featureMetadataJson: input.featureMetadata ?? {},
          preprocessingMetadataJson: input.preprocessingMetadata ?? {},
          isImmutable: true,
        })
        .returning();

      const [updatedDs] = await tx
        .update(datasets)
        .set({ currentVersionId: ver.id })
        .where(eq(datasets.id, datasetId))
        .returning();

      return {
        dataset: {
          id: updatedDs.id,
          name: updatedDs.name,
          description: updatedDs.description,
          version: updatedDs.version,
          visibility: updatedDs.visibility,
          isPublic: updatedDs.isPublic,
          currentVersionId: updatedDs.currentVersionId,
          schema: updatedDs.schemaJson,
          sampleCount: updatedDs.sampleCount,
          metadata: updatedDs.metadataJson,
        },
        initialVersion: {
          id: ver.id,
          datasetId: ver.datasetId,
          versionNumber: ver.versionNumber,
          storageObjectId: ver.storageObjectId,
          fileFormat: ver.fileFormat,
          sizeBytes: ver.sizeBytes,
          checksumSha256: ver.checksumSha256,
          rowCount: ver.rowCount,
          featureMetadata: ver.featureMetadataJson,
          preprocessingMetadata: ver.preprocessingMetadataJson,
          isImmutable: ver.isImmutable,
          createdAt: ver.createdAt.toISOString(),
        },
      };
    });
  } catch (error) {
    await defaultObjectStore.deleteObject(stored.storageKey);
    console.error('Database query failed (createDataset):', error);
    throw new InfrastructureError('Unable to create versioned dataset.', 503);
  }
}

export async function createDatasetVersion(
  requester: UserRecord,
  datasetId: string,
  input: {
    fileFormat?: string;
    rowCount: number;
    featureMetadata?: Record<string, unknown>;
    preprocessingMetadata?: Record<string, unknown>;
    content?: string;
  }
): Promise<DatasetVersionDto> {
  const rawContent =
    input.content ??
    JSON.stringify({
      datasetId,
      rowCount: input.rowCount,
      featureMetadata: input.featureMetadata ?? {},
      preprocessingMetadata: input.preprocessingMetadata ?? {},
      ts: Date.now(),
    });
  const checksum = crypto.createHash('sha256').update(rawContent, 'utf8').digest('hex');

  if (!isDatabaseConfigured()) {
    const ds = fallbackCustomDatasets.get(datasetId);
    if (!ds) throw new NotFoundError('Dataset not found.');
    const perm = fallbackDatasetAccess.get(datasetId)?.get(requester.id);
    if (
      requester.role !== 'admin' &&
      ds.ownerUserId !== requester.id &&
      perm !== 'EDIT' &&
      perm !== 'MANAGE'
    ) {
      throw new ForbiddenError('Access denied: insufficient permissions to version this dataset.');
    }
    const existing = fallbackDatasetVersions.get(datasetId) ?? [];
    const nextNum = (existing.reduce((m, v) => Math.max(m, v.versionNumber), 0) || 0) + 1;
    const ver: DatasetVersionDto = {
      id: crypto.randomUUID(),
      datasetId,
      versionNumber: nextNum,
      storageObjectId: null,
      fileFormat: input.fileFormat ?? 'json',
      sizeBytes: Buffer.byteLength(rawContent, 'utf8'),
      checksumSha256: checksum,
      rowCount: input.rowCount,
      featureMetadata: input.featureMetadata ?? {},
      preprocessingMetadata: input.preprocessingMetadata ?? {},
      isImmutable: true,
      createdAt: new Date().toISOString(),
    };
    existing.push(ver);
    fallbackDatasetVersions.set(datasetId, existing);
    ds.currentVersionId = ver.id;
    ds.version = `${nextNum}.0.0`;
    ds.sampleCount = input.rowCount;
    return ver;
  }

  let storedKey: string | null = null;
  try {
    return await db.transaction(async (tx) => {
      const [ds] = await tx
        .select()
        .from(datasets)
        .where(eq(datasets.id, datasetId))
        .limit(1);
      if (!ds) throw new NotFoundError('Dataset not found.');

      const [grant] = await tx
        .select()
        .from(datasetAccess)
        .where(and(eq(datasetAccess.datasetId, datasetId), eq(datasetAccess.userId, requester.id)))
        .limit(1);

      const hasEditGrant = grant?.permission === 'EDIT' || grant?.permission === 'MANAGE';
      if (requester.role !== 'admin' && ds.ownerUserId !== requester.id && !hasEditGrant) {
        throw new ForbiddenError('Access denied: insufficient permissions to version this dataset.');
      }

      const latest = await tx
        .select({ num: datasetVersions.versionNumber })
        .from(datasetVersions)
        .where(eq(datasetVersions.datasetId, datasetId))
        .orderBy(desc(datasetVersions.versionNumber))
        .limit(1);
      const nextNum = (latest[0]?.num ?? 0) + 1;

      const safeFormat = (input.fileFormat ?? 'json').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'json';
      const storageKey = `users/${requester.uid}/datasets/${datasetId}/v${nextNum}.${safeFormat}`;
      const stored = await defaultObjectStore.putObject(storageKey, rawContent);
      storedKey = stored.storageKey;

      const [storageObj] = await tx
        .insert(storageObjects)
        .values({
          ownerId: requester.id,
          objectKey: stored.storageKey,
          storageProvider: 'local-fs',
          contentType: 'application/json',
          sizeBytes: stored.sizeBytes,
          checksumSha256: stored.sha256,
          status: 'AVAILABLE',
        })
        .returning();

      const [ver] = await tx
        .insert(datasetVersions)
        .values({
          datasetId,
          versionNumber: nextNum,
          storageObjectId: storageObj.id,
          fileFormat: input.fileFormat ?? 'json',
          sizeBytes: stored.sizeBytes,
          checksumSha256: stored.sha256,
          rowCount: input.rowCount,
          featureMetadataJson: input.featureMetadata ?? {},
          preprocessingMetadataJson: input.preprocessingMetadata ?? {},
          isImmutable: true,
        })
        .returning();

      await tx
        .update(datasets)
        .set({
          currentVersionId: ver.id,
          version: `${nextNum}.0.0`,
          sampleCount: input.rowCount,
          updatedAt: new Date(),
        })
        .where(eq(datasets.id, datasetId));

      return {
        id: ver.id,
        datasetId: ver.datasetId,
        versionNumber: ver.versionNumber,
        storageObjectId: ver.storageObjectId,
        fileFormat: ver.fileFormat,
        sizeBytes: ver.sizeBytes,
        checksumSha256: ver.checksumSha256,
        rowCount: ver.rowCount,
        featureMetadata: ver.featureMetadataJson,
        preprocessingMetadata: ver.preprocessingMetadataJson,
        isImmutable: ver.isImmutable,
        createdAt: ver.createdAt.toISOString(),
      };
    });
  } catch (error) {
    if (storedKey) await defaultObjectStore.deleteObject(storedKey);
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (createDatasetVersion):', error);
    throw new InfrastructureError('Unable to publish immutable dataset version.', 503);
  }
}

export async function listDatasetVersions(
  requester: UserRecord | undefined,
  datasetId: string
): Promise<DatasetVersionDto[]> {
  if (!isDatabaseConfigured()) {
    const ds = fallbackCustomDatasets.get(datasetId);
    if (!ds) {
      if (BUILTIN_DATASETS.some((b) => b.id === datasetId)) return [];
      throw new NotFoundError('Dataset not found.');
    }
    const isShared = requester && fallbackDatasetAccess.get(datasetId)?.has(requester.id);
    if (
      !ds.isPublic &&
      (!requester || (requester.role !== 'admin' && ds.ownerUserId !== requester.id && !isShared))
    ) {
      throw new ForbiddenError('Access denied: you do not have read access to this dataset.');
    }
    return fallbackDatasetVersions.get(datasetId) ?? [];
  }

  try {
    const [ds] = await db.select().from(datasets).where(eq(datasets.id, datasetId)).limit(1);
    if (!ds) throw new NotFoundError('Dataset not found.');

    if (!ds.isPublic) {
      if (!requester) {
        throw new ForbiddenError('Access denied: authentication required for private dataset.');
      }
      const [grant] = await db
        .select()
        .from(datasetAccess)
        .where(and(eq(datasetAccess.datasetId, datasetId), eq(datasetAccess.userId, requester.id)))
        .limit(1);
      if (requester.role !== 'admin' && ds.ownerUserId !== requester.id && !grant) {
        throw new ForbiddenError('Access denied: you do not have read access to this dataset.');
      }
    }

    const rows = await db
      .select()
      .from(datasetVersions)
      .where(eq(datasetVersions.datasetId, datasetId))
      .orderBy(desc(datasetVersions.versionNumber));

    return rows.map((ver) => ({
      id: ver.id,
      datasetId: ver.datasetId,
      versionNumber: ver.versionNumber,
      storageObjectId: ver.storageObjectId,
      fileFormat: ver.fileFormat,
      sizeBytes: ver.sizeBytes,
      checksumSha256: ver.checksumSha256,
      rowCount: ver.rowCount,
      featureMetadata: ver.featureMetadataJson,
      preprocessingMetadata: ver.preprocessingMetadataJson,
      isImmutable: ver.isImmutable,
      createdAt: ver.createdAt.toISOString(),
    }));
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (listDatasetVersions):', error);
    throw new InfrastructureError('Unable to list dataset versions.', 503);
  }
}

export async function grantDatasetAccess(
  requester: UserRecord,
  datasetId: string,
  targetUserId: number,
  permission: 'READ' | 'USE_IN_EXPERIMENT' | 'EDIT' | 'MANAGE'
): Promise<{ datasetId: string; userId: number; permission: string }> {
  if (!isDatabaseConfigured()) {
    const ds = fallbackCustomDatasets.get(datasetId);
    if (!ds) throw new NotFoundError('Dataset not found.');
    const reqPerm = fallbackDatasetAccess.get(datasetId)?.get(requester.id);
    if (requester.role !== 'admin' && ds.ownerUserId !== requester.id && reqPerm !== 'MANAGE') {
      throw new ForbiddenError('Access denied: only the dataset owner or manager can grant access.');
    }
    const map = fallbackDatasetAccess.get(datasetId) ?? new Map<number, string>();
    map.set(targetUserId, permission);
    fallbackDatasetAccess.set(datasetId, map);
    return { datasetId, userId: targetUserId, permission };
  }

  try {
    const [ds] = await db.select().from(datasets).where(eq(datasets.id, datasetId)).limit(1);
    if (!ds) throw new NotFoundError('Dataset not found.');

    const [reqGrant] = await db
      .select()
      .from(datasetAccess)
      .where(and(eq(datasetAccess.datasetId, datasetId), eq(datasetAccess.userId, requester.id)))
      .limit(1);

    if (
      requester.role !== 'admin' &&
      ds.ownerUserId !== requester.id &&
      reqGrant?.permission !== 'MANAGE'
    ) {
      throw new ForbiddenError('Access denied: only the dataset owner or manager can grant access.');
    }

    await db
      .insert(datasetAccess)
      .values({
        datasetId,
        userId: targetUserId,
        permission,
        grantedBy: requester.id,
      })
      .onConflictDoUpdate({
        target: [datasetAccess.datasetId, datasetAccess.userId],
        set: { permission, grantedBy: requester.id },
      });

    return { datasetId, userId: targetUserId, permission };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (grantDatasetAccess):', error);
    throw new InfrastructureError('Unable to grant dataset access.', 503);
  }
}

export async function createExperiment(
  requester: UserRecord,
  input: {
    labId: string;
    researchProjectId?: string | null;
    title: string;
    objective?: string;
    hypothesis?: string;
    executionType?: string;
    datasetId?: string;
    datasetVersion?: string;
    modelConfig?: Record<string, unknown>;
    hyperparameters?: Record<string, unknown>;
    codeSnapshot?: string;
    seed?: number;
    runtimeEnvironment?: string;
    results?: Record<string, unknown> | null;
    status?: string;
  }
): Promise<ExperimentDto> {
  const id = `exp_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date();
  const status = input.status ?? 'COMPLETED';
  const completedAt = status === 'COMPLETED' ? now : null;
  const configurationSnapshot = {
    datasetId: input.datasetId ?? 'xor',
    datasetVersion: input.datasetVersion ?? '1.0.0',
    modelConfig: input.modelConfig ?? {},
    hyperparameters: input.hyperparameters ?? {},
    seed: input.seed ?? 42,
    runtimeEnvironment: input.runtimeEnvironment ?? 'SERVER PYTHON WORKER',
    frozenAt: now.toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const record: ExperimentDto = {
      id,
      userId: requester.id,
      labId: input.labId,
      researchProjectId: input.researchProjectId ?? null,
      title: input.title,
      objective: input.objective ?? '',
      hypothesis: input.hypothesis ?? '',
      executionType: input.executionType ?? 'python_execution',
      datasetId: input.datasetId ?? 'xor',
      datasetVersion: input.datasetVersion ?? '1.0.0',
      modelConfig: input.modelConfig ?? {},
      hyperparameters: input.hyperparameters ?? {},
      configurationSnapshot,
      codeSnapshot: input.codeSnapshot ?? '',
      seed: input.seed ?? 42,
      runtimeEnvironment: input.runtimeEnvironment ?? 'SERVER PYTHON WORKER',
      results: input.results ?? {},
      status,
      version: 1,
      createdAt: now.toISOString(),
      completedAt: completedAt ? completedAt.toISOString() : null,
    };
    fallbackExperiments.set(id, record);
    return record;
  }

  try {
    const inserted = await db
      .insert(experiments)
      .values({
        id,
        userId: requester.id,
        labId: input.labId,
        researchProjectId: input.researchProjectId ?? null,
        title: input.title,
        objective: input.objective ?? '',
        hypothesis: input.hypothesis ?? '',
        executionType: input.executionType ?? 'python_execution',
        datasetId: input.datasetId ?? 'xor',
        datasetVersion: input.datasetVersion ?? '1.0.0',
        modelConfigJson: input.modelConfig ?? {},
        hyperparametersJson: input.hyperparameters ?? {},
        configurationSnapshotJson: configurationSnapshot,
        codeSnapshot: input.codeSnapshot ?? '',
        seed: input.seed ?? 42,
        runtimeEnvironment: input.runtimeEnvironment ?? 'SERVER PYTHON WORKER',
        resultsJson: input.results ?? {},
        status,
        completedAt,
      })
      .returning();

    const r = inserted[0];
    return {
      id: r.id,
      userId: r.userId,
      labId: r.labId,
      researchProjectId: r.researchProjectId,
      title: r.title,
      objective: r.objective,
      hypothesis: r.hypothesis,
      executionType: r.executionType,
      datasetId: r.datasetId,
      datasetVersion: r.datasetVersion,
      modelConfig: r.modelConfigJson,
      hyperparameters: r.hyperparametersJson,
      configurationSnapshot: r.configurationSnapshotJson,
      codeSnapshot: r.codeSnapshot,
      seed: r.seed,
      runtimeEnvironment: r.runtimeEnvironment,
      results: r.resultsJson,
      status: r.status,
      version: r.version ?? 1,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    };
  } catch (error) {
    console.error('Database query failed (createExperiment):', error);
    throw new InfrastructureError('Unable to persist experiment record.', 503);
  }
}

export async function listExperiments(
  requester: UserRecord,
  options?: { limit?: number; offset?: number; labId?: string }
): Promise<{ items: ExperimentDto[]; limit: number; offset: number }> {
  const limit = Math.max(1, Math.min(100, options?.limit ?? 25));
  const offset = Math.max(0, options?.offset ?? 0);

  if (!isDatabaseConfigured()) {
    const all = Array.from(fallbackExperiments.values())
      .filter((e) => requester.role === 'admin' || e.userId === requester.id)
      .filter((e) => !options?.labId || e.labId === options.labId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { items: all.slice(offset, offset + limit), limit, offset };
  }

  try {
    const condition =
      requester.role === 'admin'
        ? options?.labId
          ? eq(experiments.labId, options.labId)
          : undefined
        : options?.labId
          ? and(eq(experiments.userId, requester.id), eq(experiments.labId, options.labId))
          : eq(experiments.userId, requester.id);

    const rows = await db
      .select()
      .from(experiments)
      .where(condition)
      .orderBy(desc(experiments.createdAt))
      .limit(limit)
      .offset(offset);

    return {
      limit,
      offset,
      items: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        labId: r.labId,
        researchProjectId: r.researchProjectId,
        title: r.title,
        objective: r.objective,
        hypothesis: r.hypothesis,
        executionType: r.executionType,
        datasetId: r.datasetId,
        datasetVersion: r.datasetVersion,
        modelConfig: r.modelConfigJson,
        hyperparameters: r.hyperparametersJson,
        configurationSnapshot: r.configurationSnapshotJson,
        codeSnapshot: r.codeSnapshot,
        seed: r.seed,
        runtimeEnvironment: r.runtimeEnvironment,
        results: r.resultsJson,
        status: r.status,
        version: r.version ?? 1,
        createdAt: r.createdAt.toISOString(),
        completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      })),
    };
  } catch (error) {
    console.error('Database query failed (listExperiments):', error);
    throw new InfrastructureError('Unable to list experiments.', 503);
  }
}

export async function getExperimentById(
  requester: UserRecord,
  experimentId: string
): Promise<ExperimentDto> {
  if (!isDatabaseConfigured()) {
    const found = fallbackExperiments.get(experimentId);
    if (!found) throw new NotFoundError('Experiment not found.');
    assertOwner(found.userId, requester, 'experiment');
    return found;
  }

  try {
    const rows = await db
      .select()
      .from(experiments)
      .where(eq(experiments.id, experimentId))
      .limit(1);
    if (!rows[0]) throw new NotFoundError('Experiment not found.');
    const r = rows[0];
    assertOwner(r.userId, requester, 'experiment');
    return {
      id: r.id,
      userId: r.userId,
      labId: r.labId,
      researchProjectId: r.researchProjectId,
      title: r.title,
      objective: r.objective,
      hypothesis: r.hypothesis,
      executionType: r.executionType,
      datasetId: r.datasetId,
      datasetVersion: r.datasetVersion,
      modelConfig: r.modelConfigJson,
      hyperparameters: r.hyperparametersJson,
      configurationSnapshot: r.configurationSnapshotJson,
      codeSnapshot: r.codeSnapshot,
      seed: r.seed,
      runtimeEnvironment: r.runtimeEnvironment,
      results: r.resultsJson,
      status: r.status,
      version: r.version ?? 1,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (getExperimentById):', error);
    throw new InfrastructureError('Unable to retrieve experiment.', 503);
  }
}

export async function updateExperiment(
  requester: UserRecord,
  experimentId: string,
  patch: {
    title?: string;
    objective?: string;
    hypothesis?: string;
    modelConfig?: Record<string, unknown>;
    hyperparameters?: Record<string, unknown>;
    results?: Record<string, unknown>;
    status?: 'DRAFT' | 'COMPLETED' | 'FAILED';
  },
  expectedVersion?: number
): Promise<ExperimentDto> {
  const existing = await getExperimentById(requester, experimentId);
  if (expectedVersion !== undefined && existing.version !== expectedVersion) {
    throw new PreconditionFailedError(
      `Experiment version conflict: expected version ${expectedVersion}, current version is ${existing.version}.`,
      { expectedVersion, currentVersion: existing.version }
    );
  }

  const nextVersion = existing.version + 1;
  const nextStatus = patch.status ?? existing.status;
  const now = new Date();
  const completedAt =
    nextStatus === 'COMPLETED' ? existing.completedAt ?? now.toISOString() : existing.completedAt;

  if (!isDatabaseConfigured()) {
    const updated: ExperimentDto = {
      ...existing,
      title: patch.title ?? existing.title,
      objective: patch.objective ?? existing.objective,
      hypothesis: patch.hypothesis ?? existing.hypothesis,
      modelConfig: patch.modelConfig ?? existing.modelConfig,
      hyperparameters: patch.hyperparameters ?? existing.hyperparameters,
      results: patch.results ?? existing.results,
      status: nextStatus,
      version: nextVersion,
      completedAt,
    };
    fallbackExperiments.set(existing.id, updated);
    return updated;
  }

  try {
    const whereClause =
      expectedVersion !== undefined
        ? and(eq(experiments.id, existing.id), eq(experiments.version, expectedVersion))
        : eq(experiments.id, existing.id);

    const rows = await db
      .update(experiments)
      .set({
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.objective !== undefined ? { objective: patch.objective } : {}),
        ...(patch.hypothesis !== undefined ? { hypothesis: patch.hypothesis } : {}),
        ...(patch.modelConfig !== undefined ? { modelConfigJson: patch.modelConfig } : {}),
        ...(patch.hyperparameters !== undefined ? { hyperparametersJson: patch.hyperparameters } : {}),
        ...(patch.results !== undefined ? { resultsJson: patch.results } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(nextStatus === 'COMPLETED' && !existing.completedAt ? { completedAt: now } : {}),
        version: nextVersion,
        updatedAt: now,
      })
      .where(whereClause)
      .returning();

    if (!rows[0]) {
      throw new PreconditionFailedError('Experiment was modified concurrently. Refresh and retry.');
    }

    const r = rows[0];
    if (patch.status === 'COMPLETED' && existing.status !== 'COMPLETED') {
      await domainEvents.publish({
        eventType: 'experiment.completed',
        aggregateType: 'experiment',
        aggregateId: r.id,
        actorUserId: requester.id,
        payload: { labId: r.labId, version: r.version },
      });
    }

    return {
      id: r.id,
      userId: r.userId,
      labId: r.labId,
      researchProjectId: r.researchProjectId,
      title: r.title,
      objective: r.objective,
      hypothesis: r.hypothesis,
      executionType: r.executionType,
      datasetId: r.datasetId,
      datasetVersion: r.datasetVersion,
      modelConfig: r.modelConfigJson,
      hyperparameters: r.hyperparametersJson,
      configurationSnapshot: r.configurationSnapshotJson,
      codeSnapshot: r.codeSnapshot,
      seed: r.seed,
      runtimeEnvironment: r.runtimeEnvironment,
      results: r.resultsJson,
      status: r.status,
      version: r.version,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    };
  } catch (error) {
    if (error instanceof PreconditionFailedError) throw error;
    console.error('Database query failed (updateExperiment):', error);
    throw new InfrastructureError('Unable to update experiment.', 503);
  }
}

export async function duplicateExperiment(
  requester: UserRecord,
  experimentId: string
): Promise<ExperimentDto> {
  const source = await getExperimentById(requester, experimentId);
  return createExperiment(requester, {
    labId: source.labId,
    researchProjectId: source.researchProjectId,
    title: `${source.title} (Copy)`.slice(0, 160),
    objective: source.objective,
    hypothesis: source.hypothesis,
    executionType: source.executionType,
    datasetId: source.datasetId,
    datasetVersion: source.datasetVersion,
    modelConfig: source.modelConfig,
    hyperparameters: source.hyperparameters,
    codeSnapshot: source.codeSnapshot,
    seed: source.seed,
    runtimeEnvironment: source.runtimeEnvironment,
    results: {},
    status: 'DRAFT',
  });
}

export async function deleteExperiment(requester: UserRecord, experimentId: string): Promise<void> {
  const existing = await getExperimentById(requester, experimentId);
  if (!isDatabaseConfigured()) {
    fallbackExperiments.delete(existing.id);
    return;
  }
  try {
    await db.delete(experiments).where(eq(experiments.id, existing.id));
  } catch (error) {
    console.error('Database query failed (deleteExperiment):', error);
    throw new InfrastructureError('Unable to delete experiment.', 503);
  }
}

export async function submitExperimentPrediction(
  requester: UserRecord,
  experimentId: string,
  input: {
    prediction: Record<string, unknown>;
    explanation: string;
  }
): Promise<ExperimentPredictionDto> {
  await getExperimentById(requester, experimentId);

  if (!isDatabaseConfigured()) {
    const dto: ExperimentPredictionDto = {
      id: crypto.randomUUID(),
      experimentId,
      userId: requester.id,
      prediction: input.prediction,
      explanation: input.explanation,
      submittedAt: new Date().toISOString(),
    };
    const arr = fallbackPredictions.get(experimentId) ?? [];
    arr.push(dto);
    fallbackPredictions.set(experimentId, arr);
    return dto;
  }

  try {
    const [inserted] = await db
      .insert(experimentPredictions)
      .values({
        experimentId,
        userId: requester.id,
        predictionJson: input.prediction,
        explanation: input.explanation,
      })
      .returning();

    return {
      id: inserted.id,
      experimentId: inserted.experimentId,
      userId: inserted.userId,
      prediction: inserted.predictionJson,
      explanation: inserted.explanation,
      submittedAt: inserted.submittedAt.toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (submitExperimentPrediction):', error);
    throw new InfrastructureError('Unable to record experiment prediction.', 503);
  }
}

export async function listExperimentPredictions(
  requester: UserRecord,
  experimentId: string
): Promise<ExperimentPredictionDto[]> {
  await getExperimentById(requester, experimentId);

  if (!isDatabaseConfigured()) {
    return fallbackPredictions.get(experimentId) ?? [];
  }

  try {
    const rows = await db
      .select()
      .from(experimentPredictions)
      .where(eq(experimentPredictions.experimentId, experimentId))
      .orderBy(desc(experimentPredictions.submittedAt));

    return rows.map((r) => ({
      id: r.id,
      experimentId: r.experimentId,
      userId: r.userId,
      prediction: r.predictionJson,
      explanation: r.explanation,
      submittedAt: r.submittedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listExperimentPredictions):', error);
    throw new InfrastructureError('Unable to list experiment predictions.', 503);
  }
}

export async function recordExperimentResult(
  requester: UserRecord,
  experimentId: string,
  input: {
    executionJobId?: string | null;
    resultData: Record<string, unknown>;
    metrics: Record<string, unknown>;
    summary?: string;
  }
): Promise<ExperimentResultDto> {
  await getExperimentById(requester, experimentId);

  if (!isDatabaseConfigured()) {
    const dto: ExperimentResultDto = {
      id: crypto.randomUUID(),
      experimentId,
      executionJobId: input.executionJobId ?? null,
      resultData: input.resultData,
      metrics: input.metrics,
      summary: input.summary ?? '',
      createdAt: new Date().toISOString(),
    };
    const arr = fallbackResults.get(experimentId) ?? [];
    arr.push(dto);
    fallbackResults.set(experimentId, arr);
    return dto;
  }

  try {
    const [inserted] = await db
      .insert(experimentResults)
      .values({
        experimentId,
        executionJobId: input.executionJobId ?? null,
        resultDataJson: input.resultData,
        metricsJson: input.metrics,
        summary: input.summary ?? '',
      })
      .returning();

    return {
      id: inserted.id,
      experimentId: inserted.experimentId,
      executionJobId: inserted.executionJobId,
      resultData: inserted.resultDataJson,
      metrics: inserted.metricsJson,
      summary: inserted.summary,
      createdAt: inserted.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (recordExperimentResult):', error);
    throw new InfrastructureError('Unable to record experiment result.', 503);
  }
}

export async function listExperimentResults(
  requester: UserRecord,
  experimentId: string
): Promise<ExperimentResultDto[]> {
  await getExperimentById(requester, experimentId);

  if (!isDatabaseConfigured()) {
    return fallbackResults.get(experimentId) ?? [];
  }

  try {
    const rows = await db
      .select()
      .from(experimentResults)
      .where(eq(experimentResults.experimentId, experimentId))
      .orderBy(desc(experimentResults.createdAt));

    return rows.map((r) => ({
      id: r.id,
      experimentId: r.experimentId,
      executionJobId: r.executionJobId,
      resultData: r.resultDataJson,
      metrics: r.metricsJson,
      summary: r.summary,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listExperimentResults):', error);
    throw new InfrastructureError('Unable to list experiment results.', 503);
  }
}

export async function storeArtifact(
  requester: UserRecord,
  input: {
    experimentId?: string | null;
    jobId?: string | null;
    kind: string;
    filename: string;
    mimeType?: string;
    content: string | Buffer;
  }
): Promise<ArtifactDto> {
  const id = `art_${crypto.randomUUID().slice(0, 12)}`;
  const safeName = input.filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 96) || `${id}.json`;
  const storageKey = `users/${requester.uid}/${id}/${safeName}`;
  const stored = await defaultObjectStore.putObject(storageKey, input.content);
  const mimeType = input.mimeType ?? 'application/json';

  if (!isDatabaseConfigured()) {
    const rec = {
      id,
      userId: requester.id,
      storageObjectId: crypto.randomUUID(),
      experimentId: input.experimentId ?? null,
      jobId: input.jobId ?? null,
      kind: input.kind,
      filename: safeName,
      mimeType,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      status: 'AVAILABLE',
      storageKey: stored.storageKey,
      createdAt: new Date().toISOString(),
    };
    fallbackArtifacts.set(id, rec);
    const { storageKey: _omit, ...dto } = rec;
    return dto;
  }

  try {
    return await db.transaction(async (tx) => {
      const [storageObj] = await tx
        .insert(storageObjects)
        .values({
          ownerId: requester.id,
          objectKey: stored.storageKey,
          storageProvider: 'local-fs',
          contentType: mimeType,
          sizeBytes: stored.sizeBytes,
          checksumSha256: stored.sha256,
          status: 'AVAILABLE',
        })
        .returning();

      const [r] = await tx
        .insert(artifacts)
        .values({
          id,
          userId: requester.id,
          storageObjectId: storageObj.id,
          experimentId: input.experimentId ?? null,
          jobId: input.jobId ?? null,
          kind: input.kind,
          filename: safeName,
          mimeType,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
          storageKey: stored.storageKey,
          status: 'AVAILABLE',
        })
        .returning();

      if (input.experimentId || input.jobId) {
        await tx.insert(artifactReferences).values({
          storageObjectId: storageObj.id,
          artifactType: input.kind,
          sourceEntityType: input.experimentId ? 'experiment' : 'execution_job',
          sourceEntityId: input.experimentId ?? input.jobId!,
        });
      }

      return {
        id: r.id,
        userId: r.userId,
        storageObjectId: r.storageObjectId,
        experimentId: r.experimentId,
        jobId: r.jobId,
        kind: r.kind,
        filename: r.filename,
        mimeType: r.mimeType,
        sizeBytes: r.sizeBytes,
        sha256: r.sha256,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      };
    });
  } catch (error) {
    await defaultObjectStore.deleteObject(stored.storageKey);
    console.error('Database query failed (storeArtifact):', error);
    throw new InfrastructureError('Unable to persist artifact metadata.', 503);
  }
}

export async function listArtifacts(requester: UserRecord, limit = 30): Promise<ArtifactDto[]> {
  const safeLimit = Math.max(1, Math.min(100, limit));
  if (!isDatabaseConfigured()) {
    return Array.from(fallbackArtifacts.values())
      .filter((a) => requester.role === 'admin' || a.userId === requester.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, safeLimit)
      .map(({ storageKey: _omit, ...dto }) => dto);
  }

  try {
    const rows =
      requester.role === 'admin'
        ? await db.select().from(artifacts).orderBy(desc(artifacts.createdAt)).limit(safeLimit)
        : await db
            .select()
            .from(artifacts)
            .where(eq(artifacts.userId, requester.id))
            .orderBy(desc(artifacts.createdAt))
            .limit(safeLimit);

    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      storageObjectId: r.storageObjectId,
      experimentId: r.experimentId,
      jobId: r.jobId,
      kind: r.kind,
      filename: r.filename,
      mimeType: r.mimeType,
      sizeBytes: r.sizeBytes,
      sha256: r.sha256,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listArtifacts):', error);
    throw new InfrastructureError('Unable to list artifacts.', 503);
  }
}

export async function downloadArtifact(
  requester: UserRecord,
  artifactId: string
): Promise<{ meta: ArtifactDto; data: Buffer }> {
  let meta: (ArtifactDto & { storageKey: string }) | null = null;
  if (!isDatabaseConfigured()) {
    meta = fallbackArtifacts.get(artifactId) ?? null;
  } else {
    try {
      const rows = await db
        .select()
        .from(artifacts)
        .where(eq(artifacts.id, artifactId))
        .limit(1);
      if (rows[0]) {
        const r = rows[0];
        meta = {
          id: r.id,
          userId: r.userId,
          storageObjectId: r.storageObjectId,
          experimentId: r.experimentId,
          jobId: r.jobId,
          kind: r.kind,
          filename: r.filename,
          mimeType: r.mimeType,
          sizeBytes: r.sizeBytes,
          sha256: r.sha256,
          status: r.status,
          storageKey: r.storageKey,
          createdAt: r.createdAt.toISOString(),
        };
      }
    } catch (error) {
      console.error('Database query failed (downloadArtifact):', error);
      throw new InfrastructureError('Unable to fetch artifact metadata.', 503);
    }
  }

  if (!meta) throw new NotFoundError('Artifact not found.');
  assertOwner(meta.userId, requester, 'artifact');

  const data = await defaultObjectStore.getObject(meta.storageKey);
  const { storageKey: _omit, ...publicMeta } = meta;
  return { meta: publicMeta, data };
}

export async function deleteArtifact(requester: UserRecord, artifactId: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    const art = fallbackArtifacts.get(artifactId);
    if (!art) throw new NotFoundError('Artifact not found.');
    assertOwner(art.userId, requester, 'artifact');
    for (const versions of fallbackModelVersions.values()) {
      if (versions.some((v) => v.modelArtifactId === artifactId)) {
        throw new ConflictError(
          'Artifact cannot be deleted while referenced by a published model version.'
        );
      }
    }
    await defaultObjectStore.deleteObject(art.storageKey);
    fallbackArtifacts.delete(artifactId);
    return;
  }

  try {
    const [art] = await db.select().from(artifacts).where(eq(artifacts.id, artifactId)).limit(1);
    if (!art) throw new NotFoundError('Artifact not found.');
    assertOwner(art.userId, requester, 'artifact');

    const [referencedModelVer] = await db
      .select({ id: modelVersions.id })
      .from(modelVersions)
      .where(eq(modelVersions.modelArtifactId, artifactId))
      .limit(1);
    if (referencedModelVer) {
      throw new ConflictError(
        'Artifact cannot be deleted while referenced by a published model version.'
      );
    }

    await db.transaction(async (tx) => {
      await tx.delete(artifacts).where(eq(artifacts.id, artifactId));
      if (art.storageObjectId) {
        await tx.delete(storageObjects).where(eq(storageObjects.id, art.storageObjectId));
      }
    });
    await defaultObjectStore.deleteObject(art.storageKey);
  } catch (error) {
    if (
      error instanceof NotFoundError ||
      error instanceof ForbiddenError ||
      error instanceof ConflictError
    ) {
      throw error;
    }
    console.error('Database query failed (deleteArtifact):', error);
    throw new InfrastructureError('Unable to delete artifact.', 503);
  }
}

export async function registerModel(
  requester: UserRecord,
  input: {
    experimentId?: string | null;
    name: string;
    architectureTopology: string;
    framework?: string;
    parameterCount?: number;
    checkpointArtifactId?: string | null;
    metrics?: Record<string, unknown>;
  }
): Promise<ModelDto> {
  const id = `mdl_${crypto.randomUUID().slice(0, 10)}`;
  if (!isDatabaseConfigured()) {
    const rec: ModelDto = {
      id,
      userId: requester.id,
      experimentId: input.experimentId ?? null,
      name: input.name,
      architectureTopology: input.architectureTopology,
      framework: input.framework ?? 'python-stdlib',
      parameterCount: input.parameterCount ?? 0,
      checkpointArtifactId: input.checkpointArtifactId ?? null,
      metrics: input.metrics ?? {},
      createdAt: new Date().toISOString(),
    };
    fallbackModels.set(id, rec);
    return rec;
  }

  try {
    const inserted = await db
      .insert(models)
      .values({
        id,
        userId: requester.id,
        experimentId: input.experimentId ?? null,
        name: input.name,
        architectureTopology: input.architectureTopology,
        framework: input.framework ?? 'python-stdlib',
        parameterCount: input.parameterCount ?? 0,
        checkpointArtifactId: input.checkpointArtifactId ?? null,
        metricsJson: input.metrics ?? {},
      })
      .returning();

    const r = inserted[0];
    return {
      id: r.id,
      userId: r.userId,
      experimentId: r.experimentId,
      name: r.name,
      architectureTopology: r.architectureTopology,
      framework: r.framework,
      parameterCount: r.parameterCount,
      checkpointArtifactId: r.checkpointArtifactId,
      metrics: r.metricsJson,
      createdAt: r.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Database query failed (registerModel):', error);
    throw new InfrastructureError('Unable to register model.', 503);
  }
}

export async function listModels(requester: UserRecord, limit = 30): Promise<ModelDto[]> {
  const safeLimit = Math.max(1, Math.min(100, limit));
  if (!isDatabaseConfigured()) {
    return Array.from(fallbackModels.values())
      .filter((m) => requester.role === 'admin' || m.userId === requester.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, safeLimit);
  }

  try {
    const rows =
      requester.role === 'admin'
        ? await db.select().from(models).orderBy(desc(models.createdAt)).limit(safeLimit)
        : await db
            .select()
            .from(models)
            .where(eq(models.userId, requester.id))
            .orderBy(desc(models.createdAt))
            .limit(safeLimit);

    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      experimentId: r.experimentId,
      name: r.name,
      architectureTopology: r.architectureTopology,
      framework: r.framework,
      parameterCount: r.parameterCount,
      checkpointArtifactId: r.checkpointArtifactId,
      metrics: r.metricsJson,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed (listModels):', error);
    throw new InfrastructureError('Unable to list models.', 503);
  }
}

export async function createModelVersion(
  requester: UserRecord,
  modelId: string,
  input: {
    architectureConfig: Record<string, unknown>;
    parameterCount: number;
    modelArtifactId?: string | null;
    trainingExperimentId?: string | null;
  }
): Promise<ModelVersionDto> {
  if (!isDatabaseConfigured()) {
    const mdl = fallbackModels.get(modelId);
    if (!mdl) throw new NotFoundError('Model not found.');
    assertOwner(mdl.userId, requester, 'model');
    const existing = fallbackModelVersions.get(modelId) ?? [];
    const nextNum = (existing.reduce((m, v) => Math.max(m, v.versionNumber), 0) || 0) + 1;
    const dto: ModelVersionDto = {
      id: crypto.randomUUID(),
      modelId,
      versionNumber: nextNum,
      architectureConfig: input.architectureConfig,
      parameterCount: input.parameterCount,
      modelArtifactId: input.modelArtifactId ?? null,
      trainingExperimentId: input.trainingExperimentId ?? null,
      createdAt: new Date().toISOString(),
    };
    existing.push(dto);
    fallbackModelVersions.set(modelId, existing);
    return dto;
  }

  try {
    return await db.transaction(async (tx) => {
      const [mdl] = await tx.select().from(models).where(eq(models.id, modelId)).limit(1);
      if (!mdl) throw new NotFoundError('Model not found.');
      assertOwner(mdl.userId, requester, 'model');

      if (input.modelArtifactId) {
        const [art] = await tx
          .select()
          .from(artifacts)
          .where(eq(artifacts.id, input.modelArtifactId))
          .limit(1);
        if (!art) throw new NotFoundError('Referenced model artifact not found.');
        assertOwner(art.userId, requester, 'artifact');
      }

      if (input.trainingExperimentId) {
        const [exp] = await tx
          .select()
          .from(experiments)
          .where(eq(experiments.id, input.trainingExperimentId))
          .limit(1);
        if (!exp) throw new NotFoundError('Referenced training experiment not found.');
        assertOwner(exp.userId, requester, 'experiment');
      }

      const latest = await tx
        .select({ num: modelVersions.versionNumber })
        .from(modelVersions)
        .where(eq(modelVersions.modelId, modelId))
        .orderBy(desc(modelVersions.versionNumber))
        .limit(1);
      const nextNum = (latest[0]?.num ?? 0) + 1;

      const [ver] = await tx
        .insert(modelVersions)
        .values({
          modelId,
          versionNumber: nextNum,
          architectureConfigJson: input.architectureConfig,
          parameterCount: input.parameterCount,
          modelArtifactId: input.modelArtifactId ?? null,
          trainingExperimentId: input.trainingExperimentId ?? null,
        })
        .returning();

      return {
        id: ver.id,
        modelId: ver.modelId,
        versionNumber: ver.versionNumber,
        architectureConfig: ver.architectureConfigJson,
        parameterCount: ver.parameterCount,
        modelArtifactId: ver.modelArtifactId,
        trainingExperimentId: ver.trainingExperimentId,
        createdAt: ver.createdAt.toISOString(),
      };
    });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (createModelVersion):', error);
    throw new InfrastructureError('Unable to create model version.', 503);
  }
}

export async function recordModelEvaluation(
  requester: UserRecord,
  modelId: string,
  input: {
    modelVersionId: string;
    datasetVersionId: string;
    evaluationMetrics: Record<string, unknown>;
    evaluationConfig?: Record<string, unknown>;
    executionJobId?: string | null;
  }
): Promise<ModelEvaluationDto> {
  if (!isDatabaseConfigured()) {
    const mdl = fallbackModels.get(modelId);
    if (!mdl) throw new NotFoundError('Model not found.');
    assertOwner(mdl.userId, requester, 'model');
    const dto: ModelEvaluationDto = {
      id: crypto.randomUUID(),
      modelVersionId: input.modelVersionId,
      datasetVersionId: input.datasetVersionId,
      evaluationMetrics: input.evaluationMetrics,
      evaluationConfig: input.evaluationConfig ?? {},
      executionJobId: input.executionJobId ?? null,
      createdAt: new Date().toISOString(),
    };
    const arr = fallbackModelEvaluations.get(modelId) ?? [];
    arr.push(dto);
    fallbackModelEvaluations.set(modelId, arr);
    return dto;
  }

  try {
    const [mdl] = await db.select().from(models).where(eq(models.id, modelId)).limit(1);
    if (!mdl) throw new NotFoundError('Model not found.');
    assertOwner(mdl.userId, requester, 'model');

    const [mv] = await db
      .select()
      .from(modelVersions)
      .where(and(eq(modelVersions.id, input.modelVersionId), eq(modelVersions.modelId, modelId)))
      .limit(1);
    if (!mv) throw new NotFoundError('Model version not found for this model.');

    const [dv] = await db
      .select()
      .from(datasetVersions)
      .where(eq(datasetVersions.id, input.datasetVersionId))
      .limit(1);
    if (!dv) throw new NotFoundError('Dataset version not found.');

    const [ds] = await db.select().from(datasets).where(eq(datasets.id, dv.datasetId)).limit(1);
    if (ds && !ds.isPublic && requester.role !== 'admin' && ds.ownerUserId !== requester.id) {
      const [grant] = await db
        .select()
        .from(datasetAccess)
        .where(and(eq(datasetAccess.datasetId, ds.id), eq(datasetAccess.userId, requester.id)))
        .limit(1);
      if (!grant) {
        throw new ForbiddenError('Access denied: you do not have access to this dataset version.');
      }
    }

    const [ev] = await db
      .insert(modelEvaluations)
      .values({
        modelVersionId: mv.id,
        datasetVersionId: input.datasetVersionId,
        evaluationMetricsJson: input.evaluationMetrics,
        evaluationConfigJson: input.evaluationConfig ?? {},
        executionJobId: input.executionJobId ?? null,
      })
      .returning();

    return {
      id: ev.id,
      modelVersionId: ev.modelVersionId,
      datasetVersionId: ev.datasetVersionId,
      evaluationMetrics: ev.evaluationMetricsJson,
      evaluationConfig: ev.evaluationConfigJson,
      executionJobId: ev.executionJobId,
      createdAt: ev.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (recordModelEvaluation):', error);
    throw new InfrastructureError('Unable to record model evaluation.', 503);
  }
}

export async function listModelVersionsAndEvaluations(
  requester: UserRecord,
  modelId: string
): Promise<{ versions: ModelVersionDto[]; evaluations: ModelEvaluationDto[] }> {
  if (!isDatabaseConfigured()) {
    const mdl = fallbackModels.get(modelId);
    if (!mdl) throw new NotFoundError('Model not found.');
    assertOwner(mdl.userId, requester, 'model');
    return {
      versions: fallbackModelVersions.get(modelId) ?? [],
      evaluations: fallbackModelEvaluations.get(modelId) ?? [],
    };
  }

  try {
    const [mdl] = await db.select().from(models).where(eq(models.id, modelId)).limit(1);
    if (!mdl) throw new NotFoundError('Model not found.');
    assertOwner(mdl.userId, requester, 'model');

    const verRows = await db
      .select()
      .from(modelVersions)
      .where(eq(modelVersions.modelId, modelId))
      .orderBy(desc(modelVersions.versionNumber));

    const verIds = verRows.map((v) => v.id);
    const evalRows =
      verIds.length > 0
        ? await db
            .select()
            .from(modelEvaluations)
            .where(inArray(modelEvaluations.modelVersionId, verIds))
            .orderBy(desc(modelEvaluations.createdAt))
        : [];

    return {
      versions: verRows.map((v) => ({
        id: v.id,
        modelId: v.modelId,
        versionNumber: v.versionNumber,
        architectureConfig: v.architectureConfigJson,
        parameterCount: v.parameterCount,
        modelArtifactId: v.modelArtifactId,
        trainingExperimentId: v.trainingExperimentId,
        createdAt: v.createdAt.toISOString(),
      })),
      evaluations: evalRows.map((ev) => ({
        id: ev.id,
        modelVersionId: ev.modelVersionId,
        datasetVersionId: ev.datasetVersionId,
        evaluationMetrics: ev.evaluationMetricsJson,
        evaluationConfig: ev.evaluationConfigJson,
        executionJobId: ev.executionJobId,
        createdAt: ev.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (listModelVersionsAndEvaluations):', error);
    throw new InfrastructureError('Unable to list model versions and evaluations.', 503);
  }
}

export async function getDatasetById(
  requester: UserRecord | undefined,
  datasetId: string
): Promise<DatasetDto> {
  if (!isDatabaseConfigured()) {
    const custom = fallbackCustomDatasets.get(datasetId);
    if (custom) {
      const isShared = requester ? fallbackDatasetAccess.get(datasetId)?.has(requester.id) : false;
      if (
        !custom.isPublic &&
        custom.visibility !== 'PUBLIC' &&
        (!requester || (requester.role !== 'admin' && custom.ownerUserId !== requester.id && !isShared))
      ) {
        throw new ForbiddenError('Access denied: you do not have read access to this dataset.');
      }
      return custom;
    }
    const builtin = BUILTIN_DATASETS.find((b) => b.id === datasetId);
    if (!builtin) throw new NotFoundError('Dataset not found.');
    return builtin;
  }

  try {
    const [r] = await db.select().from(datasets).where(eq(datasets.id, datasetId)).limit(1);
    if (!r) {
      const builtin = BUILTIN_DATASETS.find((b) => b.id === datasetId);
      if (!builtin) throw new NotFoundError('Dataset not found.');
      return builtin;
    }
    if (!r.isPublic && r.visibility !== 'PUBLIC') {
      if (!requester) {
        throw new ForbiddenError('Access denied: authentication required for private dataset.');
      }
      const [grant] = await db
        .select()
        .from(datasetAccess)
        .where(and(eq(datasetAccess.datasetId, datasetId), eq(datasetAccess.userId, requester.id)))
        .limit(1);
      if (requester.role !== 'admin' && r.ownerUserId !== requester.id && !grant) {
        throw new ForbiddenError('Access denied: you do not have read access to this dataset.');
      }
    }
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      version: r.version,
      visibility: r.visibility,
      isPublic: r.isPublic,
      currentVersionId: r.currentVersionId,
      schema: r.schemaJson,
      sampleCount: r.sampleCount,
      metadata: r.metadataJson,
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (getDatasetById):', error);
    throw new InfrastructureError('Unable to retrieve dataset.', 503);
  }
}

export async function updateDatasetMetadata(
  requester: UserRecord,
  datasetId: string,
  patch: {
    name?: string;
    description?: string;
    visibility?: 'PRIVATE' | 'SHARED' | 'PUBLIC';
  }
): Promise<DatasetDto> {
  if (!isDatabaseConfigured()) {
    const ds = fallbackCustomDatasets.get(datasetId);
    if (!ds) throw new NotFoundError('Dataset not found.');
    assertOwner(ds.ownerUserId, requester, 'dataset');
    if (patch.name !== undefined) ds.name = patch.name;
    if (patch.description !== undefined) ds.description = patch.description;
    if (patch.visibility !== undefined) {
      ds.visibility = patch.visibility;
      ds.isPublic = patch.visibility === 'PUBLIC';
    }
    return ds;
  }

  try {
    const [ds] = await db.select().from(datasets).where(eq(datasets.id, datasetId)).limit(1);
    if (!ds) throw new NotFoundError('Dataset not found.');
    if (ds.ownerUserId === null) {
      if (requester.role !== 'admin') {
        throw new ForbiddenError('System built-in datasets can only be modified by administrators.');
      }
    } else {
      assertOwner(ds.ownerUserId, requester, 'dataset');
    }

    const [updated] = await db
      .update(datasets)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.visibility !== undefined
          ? { visibility: patch.visibility, isPublic: patch.visibility === 'PUBLIC' }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(datasets.id, datasetId))
      .returning();

    return {
      id: updated.id,
      name: updated.name,
      description: updated.description,
      version: updated.version,
      visibility: updated.visibility,
      isPublic: updated.isPublic,
      currentVersionId: updated.currentVersionId,
      schema: updated.schemaJson,
      sampleCount: updated.sampleCount,
      metadata: updated.metadataJson,
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (updateDatasetMetadata):', error);
    throw new InfrastructureError('Unable to update dataset metadata.', 503);
  }
}

export async function getDatasetVersionById(
  requester: UserRecord | undefined,
  versionId: string
): Promise<DatasetVersionDto> {
  if (!isDatabaseConfigured()) {
    for (const [datasetId, versions] of fallbackDatasetVersions.entries()) {
      const found = versions.find((v) => v.id === versionId);
      if (found) {
        await getDatasetById(requester, datasetId);
        return found;
      }
    }
    throw new NotFoundError('Dataset version not found.');
  }

  try {
    const [ver] = await db
      .select()
      .from(datasetVersions)
      .where(eq(datasetVersions.id, versionId))
      .limit(1);
    if (!ver) throw new NotFoundError('Dataset version not found.');
    await getDatasetById(requester, ver.datasetId);

    return {
      id: ver.id,
      datasetId: ver.datasetId,
      versionNumber: ver.versionNumber,
      storageObjectId: ver.storageObjectId,
      fileFormat: ver.fileFormat,
      sizeBytes: ver.sizeBytes,
      checksumSha256: ver.checksumSha256,
      rowCount: ver.rowCount,
      featureMetadata: ver.featureMetadataJson,
      preprocessingMetadata: ver.preprocessingMetadataJson,
      isImmutable: ver.isImmutable,
      createdAt: ver.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    console.error('Database query failed (getDatasetVersionById):', error);
    throw new InfrastructureError('Unable to retrieve dataset version.', 503);
  }
}

export async function loadAuthorizedDatasetVersionPayload(
  requester: UserRecord | undefined,
  versionId: string
): Promise<{
  datasetId: string;
  versionId: string;
  filename: string;
  content: Buffer;
  sha256: string;
}> {
  const version = await getDatasetVersionById(requester, versionId);
  const safeFormat =
    (version.fileFormat || 'json').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'json';
  const filename = `dataset.${safeFormat}`;

  if (!isDatabaseConfigured() || !version.storageObjectId) {
    const buf =
      fallbackDatasetPayloads.get(version.id) ??
      Buffer.from(
        JSON.stringify({
          datasetId: version.datasetId,
          versionId: version.id,
          rowCount: version.rowCount,
          featureMetadata: version.featureMetadata,
        }),
        'utf8'
      );
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    return { datasetId: version.datasetId, versionId: version.id, filename, content: buf, sha256 };
  }

  const [obj] = await db
    .select()
    .from(storageObjects)
    .where(eq(storageObjects.id, version.storageObjectId))
    .limit(1);
  if (!obj) {
    throw new NotFoundError('Referenced dataset storage object not found.');
  }
  const buf = await defaultObjectStore.getObject(obj.objectKey);
  const actualSha256 = crypto.createHash('sha256').update(buf).digest('hex');
  if (version.checksumSha256 && actualSha256 !== version.checksumSha256) {
    throw new SemanticValidationError(
      'Dataset version integrity verification failed: SHA-256 checksum mismatch.'
    );
  }
  return {
    datasetId: version.datasetId,
    versionId: version.id,
    filename,
    content: buf,
    sha256: actualSha256,
  };
}

export async function validateDatasetVersion(
  requester: UserRecord,
  versionId: string
): Promise<{
  valid: boolean;
  versionId: string;
  datasetId: string;
  checksumVerified: boolean;
  expectedSha256: string;
  actualSha256: string | null;
  issues: string[];
  checkedAt: string;
}> {
  const version = await getDatasetVersionById(requester, versionId);
  const issues: string[] = [];
  let checksumVerified = false;
  let actualSha256: string | null = null;

  if (version.rowCount < 0) {
    issues.push('row_count cannot be negative.');
  }

  if (isDatabaseConfigured() && version.storageObjectId) {
    const [obj] = await db
      .select()
      .from(storageObjects)
      .where(eq(storageObjects.id, version.storageObjectId))
      .limit(1);
    if (!obj) {
      issues.push('Referenced storage object record is missing.');
    } else {
      const head = await defaultObjectStore.headObject(obj.objectKey);
      if (!head.exists) {
        issues.push('Underlying dataset payload is missing from object storage.');
      } else {
        const buf = await defaultObjectStore.getObject(obj.objectKey);
        actualSha256 = crypto.createHash('sha256').update(buf).digest('hex');
        checksumVerified = actualSha256 === version.checksumSha256;
        if (!checksumVerified) {
          issues.push('Checksum mismatch detected against immutable SHA-256 digest.');
        }
      }
    }
  } else {
    checksumVerified = Boolean(version.checksumSha256);
    actualSha256 = version.checksumSha256 || null;
  }

  return {
    valid: issues.length === 0,
    versionId: version.id,
    datasetId: version.datasetId,
    checksumVerified,
    expectedSha256: version.checksumSha256,
    actualSha256,
    issues,
    checkedAt: new Date().toISOString(),
  };
}

export async function getDatasetVersionStatistics(
  requester: UserRecord | undefined,
  versionId: string
): Promise<{
  versionId: string;
  datasetId: string;
  versionNumber: number;
  rowCount: number;
  sizeBytes: number;
  fileFormat: string;
  featureKeys: string[];
  preprocessingKeys: string[];
  isImmutable: boolean;
}> {
  const version = await getDatasetVersionById(requester, versionId);
  return {
    versionId: version.id,
    datasetId: version.datasetId,
    versionNumber: version.versionNumber,
    rowCount: version.rowCount,
    sizeBytes: version.sizeBytes,
    fileFormat: version.fileFormat,
    featureKeys: Object.keys(version.featureMetadata ?? {}),
    preprocessingKeys: Object.keys(version.preprocessingMetadata ?? {}),
    isImmutable: version.isImmutable,
  };
}

export async function getModelById(requester: UserRecord, modelId: string): Promise<ModelDto> {
  if (!isDatabaseConfigured()) {
    const mdl = fallbackModels.get(modelId);
    if (!mdl) throw new NotFoundError('Model not found.');
    assertOwner(mdl.userId, requester, 'model');
    return mdl;
  }
  const [mdl] = await db.select().from(models).where(eq(models.id, modelId)).limit(1);
  if (!mdl) throw new NotFoundError('Model not found.');
  assertOwner(mdl.userId, requester, 'model');
  return {
    id: mdl.id,
    userId: mdl.userId,
    experimentId: mdl.experimentId,
    name: mdl.name,
    architectureTopology: mdl.architectureTopology,
    framework: mdl.framework,
    parameterCount: mdl.parameterCount,
    checkpointArtifactId: mdl.checkpointArtifactId,
    metrics: mdl.metricsJson,
    createdAt: mdl.createdAt.toISOString(),
  };
}

export async function getModelVersionById(
  requester: UserRecord,
  versionId: string
): Promise<ModelVersionDto> {
  if (!isDatabaseConfigured()) {
    for (const [modelId, versions] of fallbackModelVersions.entries()) {
      const found = versions.find((v) => v.id === versionId);
      if (found) {
        await getModelById(requester, modelId);
        return found;
      }
    }
    throw new NotFoundError('Model version not found.');
  }
  const [ver] = await db
    .select()
    .from(modelVersions)
    .where(eq(modelVersions.id, versionId))
    .limit(1);
  if (!ver) throw new NotFoundError('Model version not found.');
  await getModelById(requester, ver.modelId);
  return {
    id: ver.id,
    modelId: ver.modelId,
    versionNumber: ver.versionNumber,
    architectureConfig: ver.architectureConfigJson,
    parameterCount: ver.parameterCount,
    modelArtifactId: ver.modelArtifactId,
    trainingExperimentId: ver.trainingExperimentId,
    createdAt: ver.createdAt.toISOString(),
  };
}

export async function getModelEvaluationById(
  requester: UserRecord,
  evaluationId: string
): Promise<ModelEvaluationDto> {
  if (!isDatabaseConfigured()) {
    for (const [modelId, evals] of fallbackModelEvaluations.entries()) {
      const found = evals.find((ev) => ev.id === evaluationId);
      if (found) {
        await getModelById(requester, modelId);
        return found;
      }
    }
    throw new NotFoundError('Model evaluation not found.');
  }
  const [ev] = await db
    .select()
    .from(modelEvaluations)
    .where(eq(modelEvaluations.id, evaluationId))
    .limit(1);
  if (!ev) throw new NotFoundError('Model evaluation not found.');
  await getModelVersionById(requester, ev.modelVersionId);
  return {
    id: ev.id,
    modelVersionId: ev.modelVersionId,
    datasetVersionId: ev.datasetVersionId,
    evaluationMetrics: ev.evaluationMetricsJson,
    evaluationConfig: ev.evaluationConfigJson,
    executionJobId: ev.executionJobId,
    createdAt: ev.createdAt.toISOString(),
  };
}

interface UploadTokenPayload {
  artifactId: string;
  userId: number;
  storageKey: string;
  mimeType: string;
  maxBytes: number;
  exp: number;
}

function signUploadToken(payload: UploadTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', UPLOAD_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyUploadToken(token: string): UploadTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new ValidationError('Invalid upload token format.');
  }
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', UPLOAD_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new ForbiddenError('Invalid upload token signature.');
  }
  let parsed: UploadTokenPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as UploadTokenPayload;
  } catch {
    throw new ValidationError('Malformed upload token payload.');
  }
  if (!parsed || typeof parsed.artifactId !== 'string' || Date.now() > parsed.exp) {
    throw new ForbiddenError('Artifact upload token has expired.');
  }
  return parsed;
}

export async function requestArtifactUpload(
  requester: UserRecord,
  input: {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    kind: string;
    experimentId?: string | null;
    jobId?: string | null;
  }
): Promise<{
  artifact: ArtifactDto;
  uploadToken: string;
  uploadUrl: string;
  expiresAt: string;
  maxBytes: number;
}> {
  if (!ALLOWED_ARTIFACT_MIME_TYPES.has(input.mimeType)) {
    throw new UnsupportedMediaTypeError(
      `Unsupported artifact MIME type '${input.mimeType}'. Allowed types: ${Array.from(ALLOWED_ARTIFACT_MIME_TYPES).join(', ')}.`
    );
  }
  if (input.sizeBytes <= 0) {
    throw new ValidationError('Artifact sizeBytes must be greater than zero.');
  }
  if (input.sizeBytes > MAX_ARTIFACT_UPLOAD_BYTES) {
    throw new PayloadTooLargeError(
      `Artifact size (${input.sizeBytes} bytes) exceeds maximum limit of ${MAX_ARTIFACT_UPLOAD_BYTES} bytes.`
    );
  }
  if (input.experimentId) {
    await getExperimentById(requester, input.experimentId);
  }

  const id = `art_${crypto.randomUUID().slice(0, 12)}`;
  const safeName =
    input.filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 96) || `${id}.bin`;
  const storageKey = `users/${requester.uid}/${id}/${safeName}`;
  const expiresAtMs = Date.now() + 15 * 60_000;
  const maxBytes = Math.min(MAX_ARTIFACT_UPLOAD_BYTES, Math.max(input.sizeBytes, 1024));

  const uploadToken = signUploadToken({
    artifactId: id,
    userId: requester.id,
    storageKey,
    mimeType: input.mimeType,
    maxBytes,
    exp: expiresAtMs,
  });

  if (!isDatabaseConfigured()) {
    const rec = {
      id,
      userId: requester.id,
      storageObjectId: crypto.randomUUID(),
      experimentId: input.experimentId ?? null,
      jobId: input.jobId ?? null,
      kind: input.kind,
      filename: safeName,
      mimeType: input.mimeType,
      sizeBytes: 0,
      sha256: '',
      status: 'PENDING_UPLOAD',
      storageKey,
      createdAt: new Date().toISOString(),
    };
    fallbackArtifacts.set(id, rec);
    const { storageKey: _omit, ...dto } = rec;
    return {
      artifact: dto,
      uploadToken,
      uploadUrl: `/api/v1/artifacts/upload-staging/${uploadToken}`,
      expiresAt: new Date(expiresAtMs).toISOString(),
      maxBytes,
    };
  }

  try {
    const artifact = await db.transaction(async (tx) => {
      const [storageObj] = await tx
        .insert(storageObjects)
        .values({
          ownerId: requester.id,
          objectKey: storageKey,
          storageProvider: 'local-fs',
          contentType: input.mimeType,
          sizeBytes: 0,
          checksumSha256: '',
          status: 'PENDING_UPLOAD',
        })
        .returning();

      const [r] = await tx
        .insert(artifacts)
        .values({
          id,
          userId: requester.id,
          storageObjectId: storageObj.id,
          experimentId: input.experimentId ?? null,
          jobId: input.jobId ?? null,
          kind: input.kind,
          filename: safeName,
          mimeType: input.mimeType,
          sizeBytes: 0,
          sha256: '',
          storageKey,
          status: 'PENDING_UPLOAD',
        })
        .returning();

      return {
        id: r.id,
        userId: r.userId,
        storageObjectId: r.storageObjectId,
        experimentId: r.experimentId,
        jobId: r.jobId,
        kind: r.kind,
        filename: r.filename,
        mimeType: r.mimeType,
        sizeBytes: r.sizeBytes,
        sha256: r.sha256,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      };
    });

    return {
      artifact,
      uploadToken,
      uploadUrl: `/api/v1/artifacts/upload-staging/${uploadToken}`,
      expiresAt: new Date(expiresAtMs).toISOString(),
      maxBytes,
    };
  } catch (error) {
    console.error('Database query failed (requestArtifactUpload):', error);
    throw new InfrastructureError('Unable to initiate artifact upload.', 503);
  }
}

export async function stageArtifactUpload(
  requester: UserRecord | undefined,
  uploadToken: string,
  rawBuffer: Buffer
): Promise<{ artifactId: string; sizeBytes: number; sha256: string }> {
  const tokenData = verifyUploadToken(uploadToken);
  if (requester && requester.role !== 'admin' && requester.id !== tokenData.userId) {
    throw new ForbiddenError('Access denied: upload token belongs to another user.');
  }
  if (rawBuffer.byteLength === 0) {
    throw new ValidationError('Uploaded artifact payload cannot be empty.');
  }
  if (rawBuffer.byteLength > tokenData.maxBytes || rawBuffer.byteLength > MAX_ARTIFACT_UPLOAD_BYTES) {
    throw new PayloadTooLargeError(
      `Uploaded artifact (${rawBuffer.byteLength} bytes) exceeds scoped limit (${tokenData.maxBytes} bytes).`
    );
  }

  const stored = await defaultObjectStore.putObject(tokenData.storageKey, rawBuffer);
  return {
    artifactId: tokenData.artifactId,
    sizeBytes: stored.sizeBytes,
    sha256: stored.sha256,
  };
}

export async function completeArtifactUpload(
  requester: UserRecord,
  artifactId: string
): Promise<ArtifactDto> {
  const meta = await getArtifactMetadataWithStorageKey(requester, artifactId);
  const head = await defaultObjectStore.headObject(meta.storageKey);
  if (!head.exists) {
    throw new ConflictError(
      'Artifact binary has not been uploaded to staging yet. Complete PUT upload before finalizing.'
    );
  }

  const rawBuf = await defaultObjectStore.getObject(meta.storageKey);
  if (rawBuf.byteLength > MAX_ARTIFACT_UPLOAD_BYTES) {
    await defaultObjectStore.deleteObject(meta.storageKey);
    throw new PayloadTooLargeError('Uploaded artifact exceeds maximum permitted size.');
  }

  // Validate content safety and format integrity
  if (rawBuf.byteLength >= 4) {
    const isElf = rawBuf[0] === 0x7f && rawBuf[1] === 0x45 && rawBuf[2] === 0x4c && rawBuf[3] === 0x46;
    const isPe = rawBuf[0] === 0x4d && rawBuf[1] === 0x5a;
    if (isElf || isPe) {
      await defaultObjectStore.deleteObject(meta.storageKey);
      throw new SemanticValidationError(
        'Rejected artifact: executable binary headers (ELF/PE) are not permitted.'
      );
    }
  }
  if (meta.mimeType === 'application/json') {
    try {
      JSON.parse(rawBuf.toString('utf8'));
    } catch {
      await defaultObjectStore.deleteObject(meta.storageKey);
      throw new SemanticValidationError(
        'Uploaded artifact with mimeType application/json contains invalid JSON syntax.'
      );
    }
  }

  const sha256 = crypto.createHash('sha256').update(rawBuf).digest('hex');
  const sizeBytes = rawBuf.byteLength;

  if (!isDatabaseConfigured()) {
    const rec = fallbackArtifacts.get(artifactId)!;
    rec.sizeBytes = sizeBytes;
    rec.sha256 = sha256;
    rec.status = 'AVAILABLE';
    const { storageKey: _omit, ...dto } = rec;
    await domainEvents.publish({
      eventType: 'artifact.created',
      aggregateType: 'artifact',
      aggregateId: dto.id,
      actorUserId: requester.id,
      payload: { kind: dto.kind, sizeBytes, sha256 },
    });
    return dto;
  }

  try {
    const updated = await db.transaction(async (tx) => {
      if (meta.storageObjectId) {
        await tx
          .update(storageObjects)
          .set({ sizeBytes, checksumSha256: sha256, status: 'AVAILABLE' })
          .where(eq(storageObjects.id, meta.storageObjectId));
      }
      const [row] = await tx
        .update(artifacts)
        .set({ sizeBytes, sha256, status: 'AVAILABLE' })
        .where(eq(artifacts.id, artifactId))
        .returning();

      if (row.storageObjectId && (row.experimentId || row.jobId)) {
        await tx.insert(artifactReferences).values({
          storageObjectId: row.storageObjectId,
          artifactType: row.kind,
          sourceEntityType: row.experimentId ? 'experiment' : 'execution_job',
          sourceEntityId: row.experimentId ?? row.jobId!,
        });
      }

      return {
        id: row.id,
        userId: row.userId,
        storageObjectId: row.storageObjectId,
        experimentId: row.experimentId,
        jobId: row.jobId,
        kind: row.kind,
        filename: row.filename,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        sha256: row.sha256,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      };
    });

    await domainEvents.publish({
      eventType: 'artifact.created',
      aggregateType: 'artifact',
      aggregateId: updated.id,
      actorUserId: requester.id,
      payload: { kind: updated.kind, sizeBytes, sha256 },
    });
    return updated;
  } catch (error) {
    console.error('Database query failed (completeArtifactUpload):', error);
    throw new InfrastructureError('Unable to finalize artifact upload.', 503);
  }
}

async function getArtifactMetadataWithStorageKey(
  requester: UserRecord,
  artifactId: string
): Promise<ArtifactDto & { storageKey: string }> {
  let meta: (ArtifactDto & { storageKey: string }) | null = null;
  if (!isDatabaseConfigured()) {
    meta = fallbackArtifacts.get(artifactId) ?? null;
  } else {
    const rows = await db.select().from(artifacts).where(eq(artifacts.id, artifactId)).limit(1);
    if (rows[0]) {
      const r = rows[0];
      meta = {
        id: r.id,
        userId: r.userId,
        storageObjectId: r.storageObjectId,
        experimentId: r.experimentId,
        jobId: r.jobId,
        kind: r.kind,
        filename: r.filename,
        mimeType: r.mimeType,
        sizeBytes: r.sizeBytes,
        sha256: r.sha256,
        status: r.status,
        storageKey: r.storageKey,
        createdAt: r.createdAt.toISOString(),
      };
    }
  }
  if (!meta) throw new NotFoundError('Artifact not found.');
  assertOwner(meta.userId, requester, 'artifact');
  return meta;
}

export async function getArtifactMetadata(
  requester: UserRecord,
  artifactId: string
): Promise<ArtifactDto> {
  const { storageKey: _omit, ...dto } = await getArtifactMetadataWithStorageKey(requester, artifactId);
  return dto;
}

export async function getArtifactWithStorageKey(
  requester: UserRecord,
  artifactId: string
): Promise<ArtifactDto & { storageKey: string }> {
  return getArtifactMetadataWithStorageKey(requester, artifactId);
}

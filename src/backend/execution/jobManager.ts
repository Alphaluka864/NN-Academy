import crypto from 'crypto';
import { EventEmitter } from 'events';
import { asc, eq, desc, inArray } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { artifacts, executionJobEvents, executionJobs, executionLogs } from '../../db/schema.ts';
import { observability } from '../core/observability.ts';
import { domainEvents } from '../core/events.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  SemanticValidationError,
} from '../core/errors.ts';
import {
  CollectedOutputArtifact,
  MountedDatasetInput,
  PythonExecutionWorkerPayload,
  runIsolatedPythonWorker,
} from './workerRunner.ts';
import {
  ExecutionJobType,
  ReproducibilityMetadata,
  ResolvedExecutionPolicy,
  RuntimeProfileId,
} from './runtimeProfiles.ts';

export interface ExecutionStreamEvent {
  id: number;
  event:
    | 'job_queued'
    | 'job_started'
    | 'training_progress'
    | 'artifact_created'
    | 'job_completed'
    | 'job_failed'
    | 'job_cancelled'
    | 'job_timed_out';
  jobId: string;
  state: ExecutionJobState;
  data: Record<string, unknown>;
  timestamp: string;
}

export interface ExecutionLogEntry {
  sequenceNumber: number;
  logLevel: string;
  message: string;
  createdAt: string;
}

export type ExecutionJobState =
  | 'CREATED'
  | 'QUEUED'
  | 'SCHEDULED'
  | 'PREPARING'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCEL_REQUESTED'
  | 'CANCELLED'
  | 'TIMED_OUT'
  | 'RESOURCE_EXHAUSTED'
  | 'REJECTED';

export interface JobStateTransition {
  state: ExecutionJobState;
  timestamp: string;
}

export interface ExecutionMetricsSnapshot {
  queueWaitMs: number | null;
  startupMs: number | null;
  executionMs: number | null;
  peakMemoryKb: number | null;
  outputBytes: number | null;
  artifactCount: number;
}

export interface ExecutionJobRecord {
  jobId: string;
  userId: number | null;
  experimentId: string | null;
  correlationId: string;
  executionType: 'python_execution' | 'pytorch_execution';
  jobType: ExecutionJobType;
  runtimeProfileId: RuntimeProfileId;
  runtimeImageDigest: string | null;
  datasetId: string;
  datasetVersionId: string | null;
  state: ExecutionJobState;
  stateHistory: JobStateTransition[];
  submittedAt: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMs: number | null;
  exitStatus: number | string | null;
  errorCategory: string | null;
  errorSummary: string | null;
  resourceLimits: {
    cpuLimitSec: number;
    dataLimitMB: number;
    timeoutMs: number;
    maxOutputBytes: number;
  };
  reproducibility: ReproducibilityMetadata | Record<string, unknown>;
  executionMetrics: ExecutionMetricsSnapshot;
}

export interface PrincipalQuotaUsage {
  principalKey: string;
  maxConcurrentJobs: number;
  activeJobs: number;
  submittedJobs: number;
  completedJobs: number;
  failedJobs: number;
  timedOutJobs: number;
  resourceExhaustedJobs: number;
  totalDurationMs: number;
  peakMemoryKb: number;
}

export const VALID_JOB_TRANSITIONS: Record<ExecutionJobState, ExecutionJobState[]> = {
  CREATED: ['QUEUED', 'REJECTED'],
  QUEUED: ['SCHEDULED', 'PREPARING', 'CANCEL_REQUESTED', 'FAILED'],
  SCHEDULED: ['PREPARING', 'CANCEL_REQUESTED', 'FAILED'],
  PREPARING: ['RUNNING', 'CANCEL_REQUESTED', 'FAILED'],
  RUNNING: ['COMPLETED', 'FAILED', 'CANCEL_REQUESTED', 'TIMED_OUT', 'RESOURCE_EXHAUSTED'],
  CANCEL_REQUESTED: ['CANCELLED', 'FAILED'],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
  TIMED_OUT: [],
  RESOURCE_EXHAUSTED: [],
  REJECTED: [],
};

const MAX_JOB_HISTORY = 120;
const MAX_CONCURRENT_WORKERS = 3;
const MAX_CONCURRENT_PER_PRINCIPAL = 3;
const TERMINAL_STATES = new Set<ExecutionJobState>([
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'TIMED_OUT',
  'RESOURCE_EXHAUSTED',
  'REJECTED',
]);

export class ExecutionJobManager {
  private readonly jobHistory: ExecutionJobRecord[] = [];
  private readonly jobMap = new Map<string, ExecutionJobRecord>();
  private readonly activeProcesses = new Map<string, { cancel: () => void }>();
  private readonly waitQueue: Array<() => void> = [];
  private readonly streamBus = new EventEmitter();
  private readonly streamHistory = new Map<string, ExecutionStreamEvent[]>();
  private readonly jobResults = new Map<string, PythonExecutionWorkerPayload>();
  private readonly jobLogs = new Map<string, ExecutionLogEntry[]>();
  private readonly jobArtifactLinks = new Map<string, Array<Record<string, unknown>>>();
  private readonly principalUsage = new Map<string, PrincipalQuotaUsage>();
  private readonly activeByPrincipal = new Map<string, Set<string>>();
  private runningCount = 0;

  constructor() {
    this.streamBus.setMaxListeners(100);
  }

  private getOrCreateQuota(principalKey: string): PrincipalQuotaUsage {
    let usage = this.principalUsage.get(principalKey);
    if (!usage) {
      usage = {
        principalKey,
        maxConcurrentJobs: MAX_CONCURRENT_PER_PRINCIPAL,
        activeJobs: 0,
        submittedJobs: 0,
        completedJobs: 0,
        failedJobs: 0,
        timedOutJobs: 0,
        resourceExhaustedJobs: 0,
        totalDurationMs: 0,
        peakMemoryKb: 0,
      };
      this.principalUsage.set(principalKey, usage);
    }
    return usage;
  }

  private trackPrincipalStart(principalKey: string, jobId: string) {
    const activeSet = this.activeByPrincipal.get(principalKey) ?? new Set<string>();
    if (activeSet.size >= MAX_CONCURRENT_PER_PRINCIPAL) {
      throw new RateLimitError(
        `Concurrent execution quota reached (max ${MAX_CONCURRENT_PER_PRINCIPAL} active jobs per user). Wait for an active job to finish or cancel it.`
      );
    }
    activeSet.add(jobId);
    this.activeByPrincipal.set(principalKey, activeSet);
    const quota = this.getOrCreateQuota(principalKey);
    quota.submittedJobs += 1;
    quota.activeJobs = activeSet.size;
  }

  private trackPrincipalEnd(
    principalKey: string,
    jobId: string,
    state: ExecutionJobState,
    durationMs?: number | null,
    peakMemoryKb?: number | null
  ) {
    const activeSet = this.activeByPrincipal.get(principalKey);
    if (activeSet) {
      activeSet.delete(jobId);
    }
    const quota = this.getOrCreateQuota(principalKey);
    quota.activeJobs = activeSet?.size ?? 0;
    if (state === 'COMPLETED') quota.completedJobs += 1;
    else if (state === 'TIMED_OUT') quota.timedOutJobs += 1;
    else if (state === 'RESOURCE_EXHAUSTED') quota.resourceExhaustedJobs += 1;
    else if (state === 'FAILED' || state === 'REJECTED') quota.failedJobs += 1;
    if (typeof durationMs === 'number' && Number.isFinite(durationMs)) {
      quota.totalDurationMs = Number((quota.totalDurationMs + durationMs).toFixed(2));
    }
    if (typeof peakMemoryKb === 'number' && peakMemoryKb > quota.peakMemoryKb) {
      quota.peakMemoryKb = peakMemoryKb;
    }
  }

  private emitStreamEvent(
    jobId: string,
    event: ExecutionStreamEvent['event'],
    state: ExecutionJobState,
    data: Record<string, unknown>
  ): ExecutionStreamEvent {
    const history = this.streamHistory.get(jobId) ?? [];
    const entry: ExecutionStreamEvent = {
      id: history.length + 1,
      event,
      jobId,
      state,
      data,
      timestamp: new Date().toISOString(),
    };
    history.push(entry);
    this.streamHistory.set(jobId, history);
    this.streamBus.emit(`stream:${jobId}`, entry);
    return entry;
  }

  createJob(params: {
    jobId: string;
    userId?: number | null;
    experimentId?: string | null;
    correlationId: string;
    executionType?: 'python_execution' | 'pytorch_execution';
    jobType?: ExecutionJobType;
    runtimeProfileId?: RuntimeProfileId;
    runtimeImageDigest?: string | null;
    datasetId: string;
    datasetVersionId?: string | null;
    timeoutMs?: number;
    policy?: ResolvedExecutionPolicy;
    reproducibility?: ReproducibilityMetadata | Record<string, unknown>;
  }): ExecutionJobRecord {
    const now = new Date().toISOString();
    const record: ExecutionJobRecord = {
      jobId: params.jobId,
      userId: params.userId ?? null,
      experimentId: params.experimentId ?? null,
      correlationId: params.correlationId,
      executionType: params.executionType ?? 'python_execution',
      jobType: params.jobType ?? params.policy?.jobType ?? 'python_script',
      runtimeProfileId: params.runtimeProfileId ?? params.policy?.profile.profileId ?? 'python_basics',
      runtimeImageDigest: params.runtimeImageDigest ?? params.policy?.profile.imageDigest ?? null,
      datasetId: params.datasetId,
      datasetVersionId: params.datasetVersionId ?? null,
      state: 'CREATED',
      stateHistory: [{ state: 'CREATED', timestamp: now }],
      submittedAt: now,
      startedAt: null,
      endedAt: null,
      durationMs: null,
      exitStatus: null,
      errorCategory: null,
      errorSummary: null,
      resourceLimits: {
        cpuLimitSec: params.policy?.cpuLimit ?? 6,
        dataLimitMB: params.policy?.memoryLimitMb ?? 512,
        timeoutMs: params.policy?.timeoutMs ?? params.timeoutMs ?? 6000,
        maxOutputBytes: params.policy?.maxOutputBytes ?? 524288,
      },
      reproducibility: params.reproducibility ?? {},
      executionMetrics: {
        queueWaitMs: null,
        startupMs: null,
        executionMs: null,
        peakMemoryKb: null,
        outputBytes: null,
        artifactCount: 0,
      },
    };
    this.jobHistory.unshift(record);
    this.jobMap.set(record.jobId, record);
    if (this.jobHistory.length > MAX_JOB_HISTORY) {
      const evicted = this.jobHistory.pop();
      if (evicted) this.jobMap.delete(evicted.jobId);
    }
    observability.recordJobQueued();
    return record;
  }

  transitionJob(
    record: ExecutionJobRecord,
    nextState: ExecutionJobState,
    updates?: Partial<
      Pick<
        ExecutionJobRecord,
        | 'startedAt'
        | 'endedAt'
        | 'durationMs'
        | 'exitStatus'
        | 'errorCategory'
        | 'errorSummary'
        | 'executionMetrics'
      >
    >
  ) {
    if (!VALID_JOB_TRANSITIONS[record.state].includes(nextState)) {
      throw new ConflictError(`Invalid job state transition: ${record.state} -> ${nextState}`);
    }
    record.state = nextState;
    record.stateHistory.push({ state: nextState, timestamp: new Date().toISOString() });
    if (updates) {
      Object.assign(record, updates);
    }
    if (TERMINAL_STATES.has(nextState)) {
      observability.recordJobOutcome(nextState === 'RESOURCE_EXHAUSTED' ? 'FAILED' : nextState);
    }
  }

  private async persistJobEvent(
    jobId: string,
    previousStatus: ExecutionJobState | null,
    newStatus: ExecutionJobState,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    if (!isDatabaseConfigured()) return;
    try {
      await db.insert(executionJobEvents).values({
        executionJobId: jobId,
        previousStatus,
        newStatus,
        eventType: 'STATE_TRANSITION',
        eventMetadataJson: metadata ?? {},
      });
    } catch (err) {
      console.error('[execution_job_events] DB persistence error:', err);
    }
  }

  private async persistJobRecord(
    record: ExecutionJobRecord,
    logSummary?: { stdout?: string; stderr?: string }
  ): Promise<void> {
    if (!isDatabaseConfigured()) return;
    try {
      await db.transaction(async (tx) => {
        await tx
          .insert(executionJobs)
          .values({
            jobId: record.jobId,
            userId: record.userId,
            experimentId: record.experimentId,
            correlationId: record.correlationId,
            executionType: record.executionType,
            jobType: record.jobType,
            runtimeProfileId: record.runtimeProfileId,
            runtimeImageDigest: record.runtimeImageDigest,
            datasetId: record.datasetId,
            datasetVersionId: record.datasetVersionId,
            state: record.state,
            stateHistoryJson: record.stateHistory,
            resourceLimitsJson: record.resourceLimits,
            reproducibilityJson: record.reproducibility as Record<string, unknown>,
            executionMetricsJson: record.executionMetrics as unknown as Record<string, unknown>,
            durationMs: record.durationMs !== null ? Math.round(record.durationMs) : null,
            exitStatus: record.exitStatus !== null ? String(record.exitStatus) : null,
            errorCategory: record.errorCategory,
            errorSummary: record.errorSummary,
            submittedAt: new Date(record.submittedAt),
            startedAt: record.startedAt ? new Date(record.startedAt) : null,
            endedAt: record.endedAt ? new Date(record.endedAt) : null,
          })
          .onConflictDoUpdate({
            target: executionJobs.jobId,
            set: {
              state: record.state,
              stateHistoryJson: record.stateHistory,
              executionMetricsJson: record.executionMetrics as unknown as Record<string, unknown>,
              durationMs: record.durationMs !== null ? Math.round(record.durationMs) : null,
              exitStatus: record.exitStatus !== null ? String(record.exitStatus) : null,
              errorCategory: record.errorCategory,
              errorSummary: record.errorSummary,
              startedAt: record.startedAt ? new Date(record.startedAt) : null,
              endedAt: record.endedAt ? new Date(record.endedAt) : null,
            },
          });

        if (logSummary?.stdout) {
          await tx.insert(executionLogs).values({
            executionJobId: record.jobId,
            logLevel: 'INFO',
            message: logSummary.stdout.slice(0, 8192),
            sequenceNumber: 1,
          });
        }
        if (logSummary?.stderr) {
          await tx.insert(executionLogs).values({
            executionJobId: record.jobId,
            logLevel: 'ERROR',
            message: logSummary.stderr.slice(0, 8192),
            sequenceNumber: 2,
          });
        }
      });
    } catch (err) {
      console.error('[execution_jobs] DB persistence error:', err);
    }
  }

  private async acquireWorkerSlot(): Promise<void> {
    if (this.runningCount < MAX_CONCURRENT_WORKERS) {
      this.runningCount += 1;
      observability.setWorkerLoad(this.runningCount, this.waitQueue.length);
      return;
    }
    await new Promise<void>((resolve) => {
      this.waitQueue.push(resolve);
      observability.setWorkerLoad(this.runningCount, this.waitQueue.length);
    });
    this.runningCount += 1;
    observability.setWorkerLoad(this.runningCount, this.waitQueue.length);
  }

  private releaseWorkerSlot(): void {
    this.runningCount = Math.max(0, this.runningCount - 1);
    const next = this.waitQueue.shift();
    observability.setWorkerLoad(this.runningCount, this.waitQueue.length);
    if (next) next();
  }

  async reconcileInterruptedJobs(): Promise<number> {
    if (!isDatabaseConfigured()) return 0;
    try {
      const stale = await db
        .select({ jobId: executionJobs.jobId, state: executionJobs.state })
        .from(executionJobs)
        .where(
          inArray(executionJobs.state, ['QUEUED', 'SCHEDULED', 'PREPARING', 'RUNNING', 'CANCEL_REQUESTED'])
        )
        .limit(100);

      let reconciled = 0;
      const now = new Date();
      for (const row of stale) {
        if (this.activeProcesses.has(row.jobId) || this.jobMap.has(row.jobId)) {
          continue;
        }
        await db
          .update(executionJobs)
          .set({
            state: 'FAILED',
            endedAt: now,
            errorCategory: 'WorkerInterrupted',
            errorSummary: 'Worker execution interrupted before completion (reconciled on worker startup).',
          })
          .where(eq(executionJobs.jobId, row.jobId));
        reconciled += 1;
      }
      return reconciled;
    } catch (err) {
      console.error('[reconcileInterruptedJobs] failed:', err);
      return 0;
    }
  }

  async executePythonJob(params: {
    clientJobId?: string;
    userId?: number | null;
    principalKey?: string;
    experimentId?: string | null;
    correlationId: string;
    executionType?: 'python_execution' | 'pytorch_execution';
    jobType?: ExecutionJobType;
    code: string;
    files?: Record<string, string>;
    entrypoint?: string;
    datasetId: 'xor' | 'circle' | 'moons' | 'spiral' | 'linear';
    datasetVersionId?: string | null;
    mountedDataset?: MountedDatasetInput | null;
    sampleCount: number;
    noise: number;
    seed: number;
    timeoutMs?: number;
    policy?: ResolvedExecutionPolicy;
    reproducibility?: ReproducibilityMetadata;
  }): Promise<{ job: ExecutionJobRecord; payload: PythonExecutionWorkerPayload }> {
    const cleanClient =
      typeof params.clientJobId === 'string'
        ? params.clientJobId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
        : '';
    const jobId =
      cleanClient && !this.jobMap.has(cleanClient)
        ? cleanClient
        : `job-${crypto.randomUUID().slice(0, 8)}`;

    const principalKey =
      params.principalKey ?? (params.userId ? `user:${params.userId}` : 'anon:local');

    this.trackPrincipalStart(principalKey, jobId);

    const job = this.createJob({
      jobId,
      userId: params.userId,
      experimentId: params.experimentId,
      correlationId: params.correlationId,
      executionType: params.executionType ?? 'python_execution',
      jobType: params.jobType,
      datasetId: params.datasetId,
      datasetVersionId: params.datasetVersionId,
      timeoutMs: params.timeoutMs,
      policy: params.policy,
      reproducibility: params.reproducibility,
    });

    if (!params.code.trim() && (!params.files || Object.keys(params.files).length === 0)) {
      this.transitionJob(job, 'REJECTED', {
        endedAt: new Date().toISOString(),
        exitStatus: 400,
        errorCategory: 'Invalid Configuration',
        errorSummary: 'Python source code is required.',
      });
      this.trackPrincipalEnd(principalKey, job.jobId, 'REJECTED');
      await this.persistJobRecord(job);
      throw Object.assign(new Error('Python source code is required.'), { job, httpStatus: 400 });
    }
    if (params.code.length > 25000) {
      this.transitionJob(job, 'REJECTED', {
        endedAt: new Date().toISOString(),
        exitStatus: 400,
        errorCategory: 'Invalid Configuration',
        errorSummary: 'Code exceeds 25,000 character workspace limit.',
      });
      this.trackPrincipalEnd(principalKey, job.jobId, 'REJECTED');
      await this.persistJobRecord(job);
      throw Object.assign(new Error('Code exceeds 25,000 character workspace limit.'), {
        job,
        httpStatus: 400,
      });
    }

    this.transitionJob(job, 'QUEUED');
    await this.persistJobRecord(job);

    await this.acquireWorkerSlot();
    const queueWaitMs = Math.max(0, Date.now() - Date.parse(job.submittedAt));
    const startedIso = new Date().toISOString();
    try {
      if ((job.state as ExecutionJobState) === 'CANCEL_REQUESTED') {
        this.transitionJob(job, 'CANCELLED', {
          endedAt: new Date().toISOString(),
          exitStatus: 'CANCELLED',
          errorSummary: 'Cancelled while queued.',
        });
        this.trackPrincipalEnd(principalKey, job.jobId, 'CANCELLED');
        await this.persistJobRecord(job);
        throw Object.assign(new Error('Python execution job was cancelled.'), {
          job,
          httpStatus: 409,
        });
      }

      this.transitionJob(job, 'PREPARING');
      this.transitionJob(job, 'RUNNING', { startedAt: startedIso });

      const payload = await runIsolatedPythonWorker({
        code: params.code,
        files: params.files,
        entrypoint: params.entrypoint,
        datasetId: params.datasetId,
        sampleCount: params.sampleCount,
        noise: params.noise,
        seed: params.seed,
        timeoutMs: params.timeoutMs,
        policy: params.policy,
        mountedDataset: params.mountedDataset,
        onSpawn: (_child, cancelFn) => {
          this.activeProcesses.set(job.jobId, { cancel: cancelFn });
        },
      });

      this.activeProcesses.delete(job.jobId);
      const endedIso = new Date().toISOString();
      const finalState: ExecutionJobState = payload.resourceExhausted
        ? 'RESOURCE_EXHAUSTED'
        : payload.exception
          ? 'FAILED'
          : 'COMPLETED';
      const metrics: ExecutionMetricsSnapshot = {
        queueWaitMs,
        startupMs: payload.startupMs ?? null,
        executionMs: payload.executionMs ?? payload.durationMs,
        peakMemoryKb: payload.peakMemoryKb ?? null,
        outputBytes: payload.outputBytes ?? null,
        artifactCount: payload.collectedOutputs?.length ?? 0,
      };

      this.transitionJob(job, finalState, {
        endedAt: endedIso,
        durationMs: payload.durationMs,
        exitStatus: payload.exception ? payload.exception.type : 0,
        errorCategory: payload.resourceExhausted
          ? 'Resource Limitation'
          : payload.exception
            ? payload.exception.type
            : null,
        errorSummary: payload.exception
          ? `${payload.exception.type}: ${payload.exception.message}`
          : null,
        executionMetrics: metrics,
      });
      this.trackPrincipalEnd(principalKey, job.jobId, finalState, payload.durationMs, payload.peakMemoryKb);
      await this.persistJobRecord(job, {
        stdout: payload.stdout,
        stderr: payload.stderr || payload.exception?.message,
      });
      for (let i = 0; i < job.stateHistory.length; i += 1) {
        const prev = i > 0 ? job.stateHistory[i - 1].state : null;
        await this.persistJobEvent(job.jobId, prev, job.stateHistory[i].state, {
          timestamp: job.stateHistory[i].timestamp,
        });
      }
      this.jobResults.set(job.jobId, payload);
      const memLogs: ExecutionLogEntry[] = [];
      if (payload.stdout) {
        memLogs.push({
          sequenceNumber: 1,
          logLevel: 'INFO',
          message: payload.stdout.slice(0, 8192),
          createdAt: endedIso,
        });
      }
      if (payload.stderr || payload.exception?.message) {
        memLogs.push({
          sequenceNumber: 2,
          logLevel: 'ERROR',
          message: (payload.stderr || payload.exception?.message || '').slice(0, 8192),
          createdAt: endedIso,
        });
      }
      this.jobLogs.set(job.jobId, memLogs);
      return { job, payload };
    } catch (err: unknown) {
      this.activeProcesses.delete(job.jobId);
      const terminal =
        err && typeof err === 'object' && 'terminalState' in err
          ? (err as { terminalState?: ExecutionJobState }).terminalState
          : undefined;
      const msg = err instanceof Error ? err.message : 'Python worker execution failed.';

      if (!TERMINAL_STATES.has(job.state)) {
        const target: ExecutionJobState =
          terminal === 'CANCELLED'
            ? 'CANCELLED'
            : terminal === 'TIMED_OUT'
              ? 'TIMED_OUT'
              : terminal === 'RESOURCE_EXHAUSTED'
                ? 'RESOURCE_EXHAUSTED'
                : 'FAILED';
        if (target === 'CANCELLED' && job.state !== 'CANCEL_REQUESTED') {
          this.transitionJob(job, 'CANCEL_REQUESTED');
        }
        const elapsed = Date.now() - Date.parse(startedIso);
        this.transitionJob(job, target, {
          endedAt: new Date().toISOString(),
          durationMs: elapsed,
          exitStatus: target,
          errorCategory:
            target === 'TIMED_OUT' || target === 'RESOURCE_EXHAUSTED'
              ? 'Resource Limitation'
              : 'Infrastructure Failure',
          errorSummary: msg,
        });
        this.trackPrincipalEnd(principalKey, job.jobId, target, elapsed);
        await this.persistJobRecord(job);
        for (let i = 0; i < job.stateHistory.length; i += 1) {
          const prev = i > 0 ? job.stateHistory[i - 1].state : null;
          await this.persistJobEvent(job.jobId, prev, job.stateHistory[i].state, {
            timestamp: job.stateHistory[i].timestamp,
            errorCategory: job.errorCategory,
          });
        }
      } else {
        this.trackPrincipalEnd(principalKey, job.jobId, job.state);
      }

      const httpStatus =
        terminal === 'CANCELLED' ? 409 : terminal === 'TIMED_OUT' ? 408 : terminal === 'RESOURCE_EXHAUSTED' ? 422 : 500;
      throw Object.assign(new Error(msg), { job, httpStatus });
    } finally {
      this.releaseWorkerSlot();
    }
  }

  async submitAsyncExecutionJob(params: {
    clientJobId?: string;
    userId?: number | null;
    principalKey?: string;
    experimentId?: string | null;
    correlationId: string;
    executionType?: 'python_execution' | 'pytorch_execution';
    jobType?: ExecutionJobType;
    code: string;
    files?: Record<string, string>;
    entrypoint?: string;
    datasetId: 'xor' | 'circle' | 'moons' | 'spiral' | 'linear';
    datasetVersionId?: string | null;
    mountedDataset?: MountedDatasetInput | null;
    sampleCount: number;
    noise: number;
    seed: number;
    timeoutMs?: number;
    policy?: ResolvedExecutionPolicy;
    reproducibility?: ReproducibilityMetadata;
    onExportedModel?: (
      job: ExecutionJobRecord,
      exportedModel: Record<string, unknown>
    ) => Promise<{ id: string; filename: string; sha256: string } | null>;
    onArtifactCollected?: (
      job: ExecutionJobRecord,
      output: CollectedOutputArtifact
    ) => Promise<{ id: string; filename: string; sha256: string } | null>;
  }): Promise<ExecutionJobRecord> {
    if (!params.code.trim() && (!params.files || Object.keys(params.files).length === 0)) {
      throw new SemanticValidationError('Python source code cannot be empty.');
    }
    if (params.code.length > 25000) {
      throw new SemanticValidationError('Code exceeds 25,000 character workspace limit.');
    }

    const cleanClient =
      typeof params.clientJobId === 'string'
        ? params.clientJobId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
        : '';
    const jobId =
      cleanClient && !this.jobMap.has(cleanClient)
        ? cleanClient
        : `job-${crypto.randomUUID().slice(0, 8)}`;

    const principalKey =
      params.principalKey ?? (params.userId ? `user:${params.userId}` : 'anon:local');

    this.trackPrincipalStart(principalKey, jobId);

    const job = this.createJob({
      jobId,
      userId: params.userId,
      experimentId: params.experimentId,
      correlationId: params.correlationId,
      executionType: params.executionType ?? 'python_execution',
      jobType: params.jobType,
      datasetId: params.datasetId,
      datasetVersionId: params.datasetVersionId,
      timeoutMs: params.timeoutMs,
      policy: params.policy,
      reproducibility: params.reproducibility,
    });

    this.transitionJob(job, 'QUEUED');
    await this.persistJobRecord(job);
    await this.persistJobEvent(job.jobId, 'CREATED', 'QUEUED', {
      datasetId: params.datasetId,
      executionType: job.executionType,
      runtimeProfileId: job.runtimeProfileId,
    });
    this.emitStreamEvent(job.jobId, 'job_queued', 'QUEUED', {
      datasetId: job.datasetId,
      executionType: job.executionType,
      runtimeProfileId: job.runtimeProfileId,
    });

    await domainEvents.publish({
      eventType: 'execution_job.submitted',
      aggregateType: 'execution_job',
      aggregateId: job.jobId,
      actorUserId: params.userId ?? null,
      correlationId: params.correlationId,
      payload: {
        datasetId: params.datasetId,
        executionType: job.executionType,
        runtimeProfileId: job.runtimeProfileId,
      },
    });

    const acceptedSnapshot: ExecutionJobRecord = {
      ...job,
      stateHistory: job.stateHistory.map((h) => ({ ...h })),
      resourceLimits: { ...job.resourceLimits },
      executionMetrics: { ...job.executionMetrics },
    };

    setImmediate(() => {
      void this.runAsyncWorkerExecution(job, { ...params, principalKey });
    });

    return acceptedSnapshot;
  }

  private async runAsyncWorkerExecution(
    job: ExecutionJobRecord,
    params: {
      principalKey: string;
      userId?: number | null;
      experimentId?: string | null;
      correlationId: string;
      code: string;
      files?: Record<string, string>;
      entrypoint?: string;
      datasetId: 'xor' | 'circle' | 'moons' | 'spiral' | 'linear';
      mountedDataset?: MountedDatasetInput | null;
      sampleCount: number;
      noise: number;
      seed: number;
      timeoutMs?: number;
      policy?: ResolvedExecutionPolicy;
      onExportedModel?: (
        job: ExecutionJobRecord,
        exportedModel: Record<string, unknown>
      ) => Promise<{ id: string; filename: string; sha256: string } | null>;
      onArtifactCollected?: (
        job: ExecutionJobRecord,
        output: CollectedOutputArtifact
      ) => Promise<{ id: string; filename: string; sha256: string } | null>;
    }
  ): Promise<void> {
    await this.acquireWorkerSlot();
    const queueWaitMs = Math.max(0, Date.now() - Date.parse(job.submittedAt));
    const startedIso = new Date().toISOString();
    try {
      const abortIfCancelRequested = async () => {
        if ((job.state as ExecutionJobState) !== 'CANCEL_REQUESTED') return false;
        this.transitionJob(job, 'CANCELLED', {
          endedAt: new Date().toISOString(),
          exitStatus: 'CANCELLED',
          errorSummary: 'Cancelled before worker launch.',
        });
        this.trackPrincipalEnd(params.principalKey, job.jobId, 'CANCELLED');
        await this.persistJobRecord(job);
        await this.persistJobEvent(job.jobId, 'CANCEL_REQUESTED', 'CANCELLED', {});
        this.emitStreamEvent(job.jobId, 'job_cancelled', 'CANCELLED', {
          reason: 'Cancelled before worker launch.',
        });
        return true;
      };

      if (await abortIfCancelRequested()) return;

      this.transitionJob(job, 'SCHEDULED');
      await this.persistJobEvent(job.jobId, 'QUEUED', 'SCHEDULED', { queueWaitMs });
      if (await abortIfCancelRequested()) return;

      this.transitionJob(job, 'PREPARING');
      await this.persistJobEvent(job.jobId, 'SCHEDULED', 'PREPARING', {});
      if (await abortIfCancelRequested()) return;

      this.transitionJob(job, 'RUNNING', { startedAt: startedIso });
      await this.persistJobRecord(job);
      await this.persistJobEvent(job.jobId, 'PREPARING', 'RUNNING', { startedAt: startedIso });
      this.emitStreamEvent(job.jobId, 'job_started', 'RUNNING', { startedAt: startedIso, queueWaitMs });

      await domainEvents.publish({
        eventType: 'execution_job.started',
        aggregateType: 'execution_job',
        aggregateId: job.jobId,
        actorUserId: params.userId ?? null,
        correlationId: params.correlationId,
      });

      const payload = await runIsolatedPythonWorker({
        code: params.code,
        files: params.files,
        entrypoint: params.entrypoint,
        datasetId: params.datasetId,
        sampleCount: params.sampleCount,
        noise: params.noise,
        seed: params.seed,
        timeoutMs: params.timeoutMs,
        policy: params.policy,
        mountedDataset: params.mountedDataset,
        onSpawn: (_child, cancelFn) => {
          this.activeProcesses.set(job.jobId, { cancel: cancelFn });
          if ((job.state as ExecutionJobState) === 'CANCEL_REQUESTED') {
            cancelFn();
          }
        },
      });

      this.activeProcesses.delete(job.jobId);
      this.jobResults.set(job.jobId, payload);
      const endedIso = new Date().toISOString();

      const memLogs: ExecutionLogEntry[] = [];
      if (payload.stdout) {
        memLogs.push({
          sequenceNumber: 1,
          logLevel: 'INFO',
          message: payload.stdout.slice(0, 8192),
          createdAt: endedIso,
        });
      }
      if (payload.stderr || payload.exception?.message) {
        memLogs.push({
          sequenceNumber: memLogs.length + 1,
          logLevel: 'ERROR',
          message: (payload.stderr || payload.exception?.message || '').slice(0, 8192),
          createdAt: endedIso,
        });
      }
      this.jobLogs.set(job.jobId, memLogs);

      let storedArtifactCount = 0;

      if (payload.collectedOutputs && payload.collectedOutputs.length > 0 && params.onArtifactCollected) {
        for (const outItem of payload.collectedOutputs) {
          const artifact = await params.onArtifactCollected(job, outItem).catch(() => null);
          if (artifact) {
            storedArtifactCount += 1;
            const list = this.jobArtifactLinks.get(job.jobId) ?? [];
            list.push(artifact);
            this.jobArtifactLinks.set(job.jobId, list);
            this.emitStreamEvent(job.jobId, 'artifact_created', job.state, {
              artifactId: artifact.id,
              filename: artifact.filename,
              sha256: artifact.sha256,
              source: 'outputs_dir',
            });
          }
        }
      }

      if (payload.exportedModel && params.onExportedModel) {
        const artifact = await params
          .onExportedModel(job, payload.exportedModel as Record<string, unknown>)
          .catch(() => null);
        if (artifact) {
          storedArtifactCount += 1;
          const list = this.jobArtifactLinks.get(job.jobId) ?? [];
          list.push(artifact);
          this.jobArtifactLinks.set(job.jobId, list);
          this.emitStreamEvent(job.jobId, 'artifact_created', job.state, {
            artifactId: artifact.id,
            filename: artifact.filename,
            sha256: artifact.sha256,
            source: 'model_state',
          });
        }
      }

      if (Array.isArray(payload.plotHistory) && payload.plotHistory.length > 0) {
        const latestMetric = payload.plotHistory[payload.plotHistory.length - 1];
        this.emitStreamEvent(job.jobId, 'training_progress', job.state, {
          pointsRecorded: payload.plotHistory.length,
          latest: latestMetric,
        });
      }

      const finalState: ExecutionJobState = payload.resourceExhausted
        ? 'RESOURCE_EXHAUSTED'
        : payload.exception
          ? 'FAILED'
          : 'COMPLETED';
      const metrics: ExecutionMetricsSnapshot = {
        queueWaitMs,
        startupMs: payload.startupMs ?? null,
        executionMs: payload.executionMs ?? payload.durationMs,
        peakMemoryKb: payload.peakMemoryKb ?? null,
        outputBytes: payload.outputBytes ?? null,
        artifactCount: Math.max(storedArtifactCount, payload.collectedOutputs?.length ?? 0),
      };

      this.transitionJob(job, finalState, {
        endedAt: endedIso,
        durationMs: payload.durationMs,
        exitStatus: payload.exception ? payload.exception.type : 0,
        errorCategory: payload.resourceExhausted
          ? 'Resource Limitation'
          : payload.exception
            ? payload.exception.type
            : null,
        errorSummary: payload.exception
          ? `${payload.exception.type}: ${payload.exception.message}`
          : null,
        executionMetrics: metrics,
      });
      this.trackPrincipalEnd(
        params.principalKey,
        job.jobId,
        finalState,
        payload.durationMs,
        payload.peakMemoryKb
      );
      await this.persistJobRecord(job, {
        stdout: payload.stdout,
        stderr: payload.stderr || payload.exception?.message,
      });
      await this.persistJobEvent(job.jobId, 'RUNNING', finalState, {
        durationMs: payload.durationMs,
        exitStatus: job.exitStatus,
        executionMetrics: metrics,
      });

      await domainEvents
        .publish({
          eventType: finalState === 'COMPLETED' ? 'execution_job.completed' : 'execution_job.failed',
          aggregateType: 'execution_job',
          aggregateId: job.jobId,
          actorUserId: params.userId ?? null,
          correlationId: params.correlationId,
          payload: { durationMs: payload.durationMs, errorSummary: job.errorSummary, metrics },
        })
        .catch((err) => {
          console.error('[domain_events] publish error:', err);
        });

      this.emitStreamEvent(
        job.jobId,
        finalState === 'COMPLETED' ? 'job_completed' : 'job_failed',
        finalState,
        {
          durationMs: payload.durationMs,
          exitStatus: job.exitStatus,
          errorSummary: job.errorSummary,
          executionMetrics: metrics,
        }
      );
    } catch (err: unknown) {
      this.activeProcesses.delete(job.jobId);
      const terminal =
        err && typeof err === 'object' && 'terminalState' in err
          ? (err as { terminalState?: ExecutionJobState }).terminalState
          : undefined;
      const msg = err instanceof Error ? err.message : 'Python worker execution failed.';

      if (!TERMINAL_STATES.has(job.state)) {
        const prev = job.state;
        const target: ExecutionJobState =
          terminal === 'CANCELLED'
            ? 'CANCELLED'
            : terminal === 'TIMED_OUT'
              ? 'TIMED_OUT'
              : terminal === 'RESOURCE_EXHAUSTED'
                ? 'RESOURCE_EXHAUSTED'
                : 'FAILED';
        if (target === 'CANCELLED' && job.state !== 'CANCEL_REQUESTED') {
          this.transitionJob(job, 'CANCEL_REQUESTED');
        }
        const elapsed = Date.now() - Date.parse(startedIso);
        this.transitionJob(job, target, {
          endedAt: new Date().toISOString(),
          durationMs: elapsed,
          exitStatus: target,
          errorCategory:
            target === 'TIMED_OUT' || target === 'RESOURCE_EXHAUSTED'
              ? 'Resource Limitation'
              : 'Infrastructure Failure',
          errorSummary: msg,
        });
        this.trackPrincipalEnd(params.principalKey, job.jobId, target, elapsed);
        await this.persistJobRecord(job, { stderr: msg });
        await this.persistJobEvent(job.jobId, prev, target, {
          errorCategory: job.errorCategory,
          errorSummary: msg,
        });
        const evtName =
          target === 'CANCELLED'
            ? 'job_cancelled'
            : target === 'TIMED_OUT'
              ? 'job_timed_out'
              : 'job_failed';
        this.emitStreamEvent(job.jobId, evtName, target, {
          errorCategory: job.errorCategory,
          errorSummary: msg,
        });
      } else {
        this.trackPrincipalEnd(params.principalKey, job.jobId, job.state);
      }
    } finally {
      this.releaseWorkerSlot();
    }
  }

  async getJob(
    jobId: string,
    requesterUserId?: number | null,
    requesterRole?: string
  ): Promise<ExecutionJobRecord> {
    let record = this.jobMap.get(jobId);
    if (!record && isDatabaseConfigured()) {
      const rows = await db
        .select()
        .from(executionJobs)
        .where(eq(executionJobs.jobId, jobId))
        .limit(1);
      if (rows[0]) {
        const row = rows[0];
        record = {
          jobId: row.jobId,
          userId: row.userId,
          experimentId: row.experimentId,
          correlationId: row.correlationId,
          executionType:
            (row.executionType as 'python_execution' | 'pytorch_execution') ?? 'python_execution',
          jobType: (row.jobType as ExecutionJobType) ?? 'python_script',
          runtimeProfileId: (row.runtimeProfileId as RuntimeProfileId) ?? 'python_basics',
          runtimeImageDigest: row.runtimeImageDigest ?? null,
          datasetId: row.datasetId,
          datasetVersionId: row.datasetVersionId ?? null,
          state: row.state as ExecutionJobState,
          stateHistory: (row.stateHistoryJson as JobStateTransition[]) ?? [],
          submittedAt: row.submittedAt.toISOString(),
          startedAt: row.startedAt ? row.startedAt.toISOString() : null,
          endedAt: row.endedAt ? row.endedAt.toISOString() : null,
          durationMs: row.durationMs,
          exitStatus: row.exitStatus,
          errorCategory: row.errorCategory,
          errorSummary: row.errorSummary,
          resourceLimits: (row.resourceLimitsJson as ExecutionJobRecord['resourceLimits']) ?? {
            cpuLimitSec: 6,
            dataLimitMB: 512,
            timeoutMs: 6000,
            maxOutputBytes: 524288,
          },
          reproducibility: row.reproducibilityJson ?? {},
          executionMetrics: (row.executionMetricsJson as unknown as ExecutionMetricsSnapshot) ?? {
            queueWaitMs: null,
            startupMs: null,
            executionMs: null,
            peakMemoryKb: null,
            outputBytes: null,
            artifactCount: 0,
          },
        };
      }
    }
    if (!record) {
      throw new NotFoundError('Execution job not found.');
    }
    if (
      record.userId !== null &&
      requesterRole !== 'admin' &&
      record.userId !== requesterUserId
    ) {
      throw new ForbiddenError('You do not have permission to view this execution job.');
    }
    return record;
  }

  async listJobs(requesterUserId?: number | null, requesterRole?: string, limit = 25) {
    const safeLimit = Math.max(1, Math.min(100, limit));
    if (isDatabaseConfigured() && requesterUserId !== null && requesterUserId !== undefined) {
      const rows =
        requesterRole === 'admin'
          ? await db
              .select()
              .from(executionJobs)
              .orderBy(desc(executionJobs.submittedAt))
              .limit(safeLimit)
          : await db
              .select()
              .from(executionJobs)
              .where(eq(executionJobs.userId, requesterUserId))
              .orderBy(desc(executionJobs.submittedAt))
              .limit(safeLimit);
      return {
        activeCount: this.activeProcesses.size,
        totalRecorded: rows.length,
        jobs: rows.map((row) => ({
          jobId: row.jobId,
          userId: row.userId,
          correlationId: row.correlationId,
          executionType: row.executionType,
          jobType: row.jobType,
          runtimeProfileId: row.runtimeProfileId,
          runtimeImageDigest: row.runtimeImageDigest,
          datasetId: row.datasetId,
          datasetVersionId: row.datasetVersionId,
          state: row.state as ExecutionJobState,
          stateHistory: row.stateHistoryJson,
          submittedAt: row.submittedAt.toISOString(),
          startedAt: row.startedAt?.toISOString() ?? null,
          endedAt: row.endedAt?.toISOString() ?? null,
          durationMs: row.durationMs,
          exitStatus: row.exitStatus,
          errorSummary: row.errorSummary,
          resourceLimits: row.resourceLimitsJson,
          reproducibility: row.reproducibilityJson,
          executionMetrics: row.executionMetricsJson,
        })),
      };
    }

    const visible = this.jobHistory.filter(
      (j) =>
        j.userId === null ||
        requesterRole === 'admin' ||
        (requesterUserId !== undefined && requesterUserId !== null && j.userId === requesterUserId)
    );
    return {
      activeCount: this.activeProcesses.size,
      totalRecorded: visible.length,
      jobs: visible.slice(0, safeLimit),
    };
  }

  async getJobEvents(jobId: string, requesterUserId?: number | null, requesterRole?: string) {
    const job = await this.getJob(jobId, requesterUserId, requesterRole);
    const streamEvents = this.streamHistory.get(jobId) ?? [];
    if (isDatabaseConfigured()) {
      const dbEvents = await db
        .select()
        .from(executionJobEvents)
        .where(eq(executionJobEvents.executionJobId, jobId))
        .orderBy(asc(executionJobEvents.createdAt));
      if (dbEvents.length > 0 && streamEvents.length === 0) {
        return {
          jobId: job.jobId,
          state: job.state,
          events: dbEvents.map((e, idx) => ({
            id: idx + 1,
            event: e.newStatus.toLowerCase(),
            jobId: e.executionJobId,
            state: e.newStatus as ExecutionJobState,
            data: e.eventMetadataJson,
            timestamp: e.createdAt.toISOString(),
          })),
        };
      }
    }
    return {
      jobId: job.jobId,
      state: job.state,
      events: streamEvents,
    };
  }

  hasStreamHistory(jobId: string): boolean {
    return this.streamHistory.has(jobId);
  }

  subscribeJobEvents(
    jobId: string,
    lastEventId: number,
    listener: (evt: ExecutionStreamEvent) => void
  ): () => void {
    const buffered = this.streamHistory.get(jobId) ?? [];
    for (const evt of buffered) {
      if (evt.id > lastEventId) {
        listener(evt);
      }
    }
    const channel = `stream:${jobId}`;
    this.streamBus.on(channel, listener);
    return () => {
      this.streamBus.off(channel, listener);
    };
  }

  async getJobLogs(
    jobId: string,
    requesterUserId?: number | null,
    requesterRole?: string
  ): Promise<ExecutionLogEntry[]> {
    await this.getJob(jobId, requesterUserId, requesterRole);
    if (isDatabaseConfigured()) {
      const rows = await db
        .select()
        .from(executionLogs)
        .where(eq(executionLogs.executionJobId, jobId))
        .orderBy(asc(executionLogs.sequenceNumber));
      if (rows.length > 0) {
        return rows.map((r) => ({
          sequenceNumber: r.sequenceNumber,
          logLevel: r.logLevel,
          message: r.message,
          createdAt: r.createdAt.toISOString(),
        }));
      }
    }
    return this.jobLogs.get(jobId) ?? [];
  }

  async getJobArtifacts(
    jobId: string,
    requesterUserId?: number | null,
    requesterRole?: string
  ): Promise<Array<Record<string, unknown>>> {
    await this.getJob(jobId, requesterUserId, requesterRole);
    if (isDatabaseConfigured()) {
      const rows = await db
        .select()
        .from(artifacts)
        .where(eq(artifacts.jobId, jobId))
        .orderBy(desc(artifacts.createdAt));
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          userId: r.userId,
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
      }
    }
    return this.jobArtifactLinks.get(jobId) ?? [];
  }

  async getJobResult(jobId: string, requesterUserId?: number | null, requesterRole?: string) {
    const job = await this.getJob(jobId, requesterUserId, requesterRole);
    const payload = this.jobResults.get(jobId) ?? null;
    return {
      job,
      result: payload,
      logs: await this.getJobLogs(jobId, requesterUserId, requesterRole),
      artifacts: await this.getJobArtifacts(jobId, requesterUserId, requesterRole),
    };
  }

  getWorkerStatus() {
    return {
      maxConcurrentWorkers: MAX_CONCURRENT_WORKERS,
      maxConcurrentPerPrincipal: MAX_CONCURRENT_PER_PRINCIPAL,
      runningWorkers: this.runningCount,
      activeProcesses: this.activeProcesses.size,
      queuedWaiters: this.waitQueue.length,
      recordedJobsInMemory: this.jobHistory.length,
    };
  }

  getWorkerPoolStatus(principalKey?: string) {
    const workerPool = this.getWorkerStatus();
    const quota = principalKey ? this.getOrCreateQuota(principalKey) : null;
    return {
      workerPool,
      quota,
    };
  }

  cancelJob(
    jobId: string,
    requesterUserId?: number | null,
    requesterRole?: string
  ): ExecutionJobRecord {
    const job = this.jobMap.get(jobId);
    if (!job) {
      throw new NotFoundError('Execution job not found.');
    }
    if (job.userId !== null && requesterRole !== 'admin' && job.userId !== requesterUserId) {
      throw new ForbiddenError('You do not have permission to cancel this execution job.');
    }
    const active = this.activeProcesses.get(jobId);
    if (!active) {
      if (
        job.state === 'QUEUED' ||
        job.state === 'SCHEDULED' ||
        job.state === 'PREPARING' ||
        job.state === 'RUNNING' ||
        job.state === 'CREATED'
      ) {
        if (job.state !== 'CREATED') {
          this.transitionJob(job, 'CANCEL_REQUESTED');
        }
        return job;
      }
      if (job.state === 'CANCEL_REQUESTED') {
        return job;
      }
      throw new ConflictError(`Job is already in terminal or non-running state (${job.state}).`, {
        job,
      });
    }
    if (
      job.state === 'RUNNING' ||
      job.state === 'PREPARING' ||
      job.state === 'QUEUED' ||
      job.state === 'SCHEDULED'
    ) {
      this.transitionJob(job, 'CANCEL_REQUESTED');
    }
    active.cancel();
    return job;
  }
}

export const defaultJobManager = new ExecutionJobManager();

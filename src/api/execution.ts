import { AuthFetchFn, apiRequest, createIdempotencyKey } from './client';

export type ExecutionJobType =
  | 'python_script'
  | 'numerical_experiment'
  | 'model_training'
  | 'model_evaluation'
  | 'dataset_analysis'
  | 'model_inference'
  | 'benchmark';

export type RuntimeProfileId =
  | 'python_basics'
  | 'scientific_python'
  | 'pytorch_cpu'
  | 'pytorch_gpu'
  | 'research_runtime';

export interface HostCapabilitiesInfo {
  executionEnvironment: string;
  isolationDriver: 'process-sandbox' | 'docker-container';
  pythonVersion: string;
  numpyInstalled: boolean;
  numpyVersion: string | null;
  torchInstalled: boolean;
  torchVersion: string | null;
  dockerAvailable: boolean;
  gpuAvailable: boolean;
  cpuCount: number;
  osPlatform: string;
  osRelease: string;
  arch: string;
}

export interface RuntimeProfileInfo {
  profileId: RuntimeProfileId;
  displayName: string;
  purpose: string;
  pythonVersionTarget: string;
  framework: 'python-stdlib' | 'numpy' | 'pytorch';
  frameworkVersionTarget: string;
  imageRef: string;
  imageDigest: string;
  approvedPackages: Record<string, string>;
  requiresGpu: boolean;
  available: boolean;
  availabilityReason: string;
  isolationDriver: 'process-sandbox' | 'docker-container';
  networkPolicy: 'disabled';
  nonRootUser: string;
  defaultLimits: {
    cpuLimit: number;
    memoryLimitMb: number;
    pidLimit: number;
    timeoutSeconds: number;
    diskQuotaMb: number;
    maxOutputBytes: number;
  };
}

export interface WorkerPoolStatusInfo {
  workerPool: {
    maxConcurrentWorkers: number;
    maxConcurrentPerPrincipal: number;
    runningWorkers: number;
    activeProcesses: number;
    queuedWaiters: number;
    recordedJobsInMemory: number;
  };
  quota: {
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
  } | null;
}

export interface SubmitExecutionJobPayload {
  clientJobId?: string;
  experimentId?: string;
  executionType?: 'python_execution' | 'pytorch_execution';
  jobType?: ExecutionJobType;
  code: string;
  files?: Record<string, string>;
  entrypoint?: string;
  runtime?: {
    profileId?: RuntimeProfileId;
    accelerator?: 'cpu' | 'gpu';
  };
  configuration?: {
    timeoutSeconds?: number;
    cpuLimit?: number;
    memoryLimitMb?: number;
  };
  inputs?: {
    datasetVersionId?: string;
  };
  reproducibility?: {
    randomSeed?: number;
  };
  datasetId: 'xor' | 'circle' | 'moons' | 'spiral' | 'linear';
  sampleCount?: number;
  noise?: number;
  seed?: number;
  timeoutMs?: number;
  saveCheckpointArtifact?: boolean;
}

export interface ExecutionJobSummary {
  jobId: string;
  state: string;
  datasetId: string;
  datasetVersionId?: string | null;
  executionType: string;
  jobType?: ExecutionJobType;
  runtimeProfileId?: RuntimeProfileId;
  runtimeImageDigest?: string | null;
  submittedAt: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMs: number | null;
  errorCategory?: string | null;
  errorSummary: string | null;
  reproducibility?: Record<string, unknown>;
  executionMetrics?: {
    queueWaitMs: number | null;
    startupMs: number | null;
    executionMs: number | null;
    peakMemoryKb: number | null;
    outputBytes: number | null;
    artifactCount: number;
  };
}

export async function getExecutionRuntimes(fetcher: AuthFetchFn) {
  const res = await apiRequest<{
    capabilities: HostCapabilitiesInfo;
    profiles: RuntimeProfileInfo[];
    jobTypes: Record<ExecutionJobType, { label: string; description: string; maxTimeoutSeconds: number; allowArtifacts: boolean }>;
    isolationControls: Record<string, unknown>;
  }>(fetcher, '/api/v1/execution-runtimes');
  return res.data;
}

export async function getExecutionWorkerPool(fetcher: AuthFetchFn) {
  const res = await apiRequest<WorkerPoolStatusInfo>(fetcher, '/api/v1/execution-workers');
  return res.data;
}

export async function submitAsyncExecutionJob(
  fetcher: AuthFetchFn,
  payload: SubmitExecutionJobPayload,
  idempotencyKey = createIdempotencyKey('exec')
) {
  const res = await apiRequest<{
    job: ExecutionJobSummary;
    runtimeProfileId?: RuntimeProfileId;
    reproducibility?: Record<string, unknown>;
    executionMetrics?: ExecutionJobSummary['executionMetrics'];
    links: { self: string; events: string; logs: string; results: string; artifacts?: string };
  }>(fetcher, '/api/v1/execution-jobs', {
    method: 'POST',
    json: payload,
    idempotencyKey,
  });
  return res.data;
}

export async function getExecutionJobStatus(fetcher: AuthFetchFn, jobId: string) {
  const res = await apiRequest<ExecutionJobSummary>(
    fetcher,
    `/api/v1/execution-jobs/${encodeURIComponent(jobId)}`
  );
  return res.data;
}

export async function getExecutionJobResults(fetcher: AuthFetchFn, jobId: string) {
  const res = await apiRequest<{
    job: ExecutionJobSummary;
    result: Record<string, unknown> | null;
    logs: Array<{ sequenceNumber: number; logLevel: string; message: string; createdAt: string }>;
    artifacts: Array<Record<string, unknown>>;
  }>(fetcher, `/api/v1/execution-jobs/${encodeURIComponent(jobId)}/results`);
  return res.data;
}

export async function cancelExecutionJob(fetcher: AuthFetchFn, jobId: string) {
  const res = await apiRequest<{ job: ExecutionJobSummary }>(
    fetcher,
    `/api/v1/execution-jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: 'POST' }
  );
  return res.data.job;
}

export function streamExecutionJobEvents(
  jobId: string,
  onEvent: (evt: { id: number; event: string; state: string; data: Record<string, unknown> }) => void,
  onError?: (err: unknown) => void
): () => void {
  if (typeof EventSource === 'undefined') {
    return () => {};
  }
  const source = new EventSource(`/api/v1/execution-jobs/${encodeURIComponent(jobId)}/events`);
  const handle = (e: MessageEvent) => {
    try {
      const parsed = JSON.parse(e.data) as {
        id: number;
        event: string;
        state: string;
        data: Record<string, unknown>;
      };
      onEvent(parsed);
      if (['COMPLETED', 'FAILED', 'CANCELLED', 'TIMED_OUT', 'RESOURCE_EXHAUSTED', 'REJECTED'].includes(parsed.state)) {
        source.close();
      }
    } catch {
      // ignore malformed keepalive
    }
  };
  for (const evtName of [
    'job_queued',
    'job_started',
    'training_progress',
    'artifact_created',
    'job_completed',
    'job_failed',
    'job_cancelled',
    'job_timed_out',
  ]) {
    source.addEventListener(evtName, handle as EventListener);
  }
  source.onerror = (err) => {
    onError?.(err);
  };
  return () => {
    source.close();
  };
}

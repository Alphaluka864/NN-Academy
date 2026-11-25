import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { UserRecord } from '../../db/users.ts';
import { validateCurriculumGovernance } from '../../engine/curriculumGovernance.ts';
import { domainEvents } from '../core/events.ts';
import { observability } from '../core/observability.ts';
import { resolveDeploymentEnvironment, validateRuntimeEnvironment } from '../core/runtimeConfig.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import { probeHostRuntimeCapabilities, resolveRuntimeConfiguration } from '../execution/runtimeProfiles.ts';
import { computeAuthoritativeForwardPass } from './simulation.ts';
import { defaultObjectStore } from '../storage/objectStore.ts';
import {
  ActiveOperationalAlert,
  DeploymentArchitectureOverview,
  LiveOperationsTelemetrySnapshot,
  OperationalAlertRule,
  OperationalHealthStatus,
  OperationsSmokeCheckReport,
  ServiceDependencyHealthItem,
  ServiceLevelObjectiveMetric,
  SmokeVerificationStep,
} from '../../types/academy.ts';

const PROCESS_STARTED_AT_MS = Date.now();

export const OPERATIONAL_ALERT_RULES: OperationalAlertRule[] = [
  {
    id: 'ALT-CRIT-01',
    severity: 'CRITICAL',
    component: 'postgresql',
    condition: 'Database readiness probe fails SELECT 1 or production lacks SQL credentials',
    thresholdSummary: 'Consecutive health probe failure >= 1 or probe latency > 5000ms timeout',
    runbookPath: 'infrastructure/runbooks/database-recovery.md',
    suggestedInvestigation:
      'Inspect Cloud SQL instance health, verify SQL_HOST/SQL_USER/SQL_DB_NAME/SQL_PASSWORD secrets, check connection pool saturation.',
  },
  {
    id: 'ALT-CRIT-02',
    severity: 'CRITICAL',
    component: 'object_storage',
    condition: 'Object storage directory or bucket probe fails read/write verification',
    thresholdSummary: 'Write/stat health probe fails on OBJECT_STORE_DIR',
    runbookPath: 'infrastructure/runbooks/incident-response.md',
    suggestedInvestigation:
      'Verify disk space, mount permissions, and OBJECT_STORE_DIR path configuration; do not purge experiment artifacts.',
  },
  {
    id: 'ALT-CRIT-03',
    severity: 'CRITICAL',
    component: 'execution_worker',
    condition: 'Python worker binary unavailable when active workload requires execution',
    thresholdSummary: 'pythonVersion === unavailable',
    runbookPath: 'infrastructure/runbooks/worker-recovery.md',
    suggestedInvestigation:
      'Check Python interpreter path (/usr/bin/python3), inspect worker container/process limits, restart worker service.',
  },
  {
    id: 'ALT-CRIT-04',
    severity: 'CRITICAL',
    component: 'api_gateway',
    condition: 'Elevated 5xx server error rate exceeds error budget threshold',
    thresholdSummary: 'HTTP 5xx ratio > 5% over >= 10 requests',
    runbookPath: 'infrastructure/runbooks/rollback.md',
    suggestedInvestigation:
      'Correlate failing endpoints via X-Correlation-Id logs, evaluate rollback trigger if regression followed recent deployment.',
  },
  {
    id: 'ALT-WARN-01',
    severity: 'WARNING',
    component: 'execution_queue',
    condition: 'Execution queue depth accumulating beyond worker slot capacity',
    thresholdSummary: 'queuedWaiters >= 5',
    runbookPath: 'infrastructure/runbooks/worker-recovery.md',
    suggestedInvestigation:
      'Inspect active jobs via GET /api/v1/execution-workers, check for long-running loops or timeout stalls, tune concurrency if CPU allows.',
  },
  {
    id: 'ALT-WARN-02',
    severity: 'WARNING',
    component: 'execution_worker',
    condition: 'Elevated execution job failure or timeout rate',
    thresholdSummary: '(failed + timedOut) / totalJobs >= 25% over >= 5 jobs',
    runbookPath: 'infrastructure/runbooks/worker-recovery.md',
    suggestedInvestigation:
      'Distinguish learner syntax errors from OOM/SIGKILL/RLIMIT_AS terminations inside execution_jobs error_category records.',
  },
  {
    id: 'ALT-WARN-03',
    severity: 'WARNING',
    component: 'ai_provider',
    condition: 'External GEMINI_API_KEY unconfigured or placeholder (degraded local RAG mode)',
    thresholdSummary: 'GEMINI_API_KEY unset or placeholder',
    runbookPath: 'infrastructure/runbooks/incident-response.md',
    suggestedInvestigation:
      'Core curriculum and simulation remain operational; inject GEMINI_API_KEY via runtime secret manager to restore live LLM synthesis.',
  },
  {
    id: 'ALT-WARN-04',
    severity: 'WARNING',
    component: 'api_gateway',
    condition: 'API p95 request latency above interactive responsiveness target',
    thresholdSummary: 'p95 latency > 1500ms',
    runbookPath: 'infrastructure/runbooks/deployment.md',
    suggestedInvestigation:
      'Inspect slow PostgreSQL queries, synchronous worker calls, or excessive payload serialization.',
  },
];

export const DEPLOYMENT_ARCHITECTURE_OVERVIEW: DeploymentArchitectureOverview = {
  environments: [
    {
      name: 'development',
      purpose: 'Local engineering, Vite HMR/SPA development, and direct simulation debugging',
      databaseMode: 'Local PostgreSQL or Cloud SQL dev instance (safe fallback in unit mode)',
      workerIsolation: 'Local Python process sandbox with RLIMIT_CPU/AS/FSIZE and AST gating',
      secretSource: '.env (gitignored) loaded via dotenv; never committed',
    },
    {
      name: 'testing',
      purpose: 'Automated CI PR gates, math reference verification, BOLA/IDOR & isolation suites',
      databaseMode: 'Isolated test schema / ephemeral CI PostgreSQL with strict post-test cleanup',
      workerIsolation: 'Isolated Python worker pool with fixed random seeds and temp directories',
      secretSource: 'CI ephemeral environment secrets; no production credentials accessible',
    },
    {
      name: 'staging',
      purpose: 'Pre-production release validation, container builds, migrations, and smoke checks',
      databaseMode: 'Dedicated Staging PostgreSQL with automated backup + restoration rehearsal',
      workerIsolation: 'Rootless container worker profile (uid 65534, --network none, read-only rootfs)',
      secretSource: 'Managed runtime secrets injected at container startup',
    },
    {
      name: 'production',
      purpose: 'Live Academy learner, engineering, and reproducible research workloads',
      databaseMode: 'Managed PostgreSQL (Cloud SQL) with connection pooling, PITR, and encrypted TLS',
      workerIsolation: 'Dedicated non-root isolated worker pool with enforced quotas & audit logging',
      secretSource: 'Production secret manager exclusively; fail-fast validation on missing critical config',
    },
  ],
  scalingStages: [
    {
      stage: 'Stage 1 — Local Operational Foundation (MVP)',
      topology: 'Single Express + Vite/SPA server, PostgreSQL, LocalObjectStore, bounded local worker pool',
      triggerToAdvance: 'Team onboarding / pre-release integration testing',
    },
    {
      stage: 'Stage 2 — Controlled Staging & Automated Smoke',
      topology: 'Containerized App + Worker images, Docker Compose / Cloud Run staging, CI/CD smoke gates',
      triggerToAdvance: 'Consistent multi-developer deployments & automated migration gating',
    },
    {
      stage: 'Stage 3 — Production Reliability Baseline',
      topology: 'Managed Cloud SQL with PITR, external Object Storage versioning, TLS, alerts, rollback runbooks',
      triggerToAdvance: 'Active external learners and persisted research records',
    },
    {
      stage: 'Stage 4 — Horizontal API & Redis Queue Coordination',
      topology: 'Multiple stateless API replicas behind load balancer + Redis job broker + dedicated worker nodes',
      triggerToAdvance: 'Measured p95 API latency > 500ms or sustained worker queue wait > 5s',
    },
    {
      stage: 'Stage 5 — Specialized CPU/GPU Worker Pools',
      topology: 'Separated CPU and CUDA GPU worker pools with explicit quota/cost accounting and preemption',
      triggerToAdvance: 'Verified PyTorch GPU curriculum demand justifying dedicated accelerator budget',
    },
  ],
  recoveryObjectives: {
    rpoTarget: 'RPO <= 15 minutes via automated Cloud SQL WAL archiving / point-in-time recovery + manifest checksums',
    rtoTarget: 'RTO <= 60 minutes for full PostgreSQL restore, object storage re-attachment, and smoke verification',
    backupScope: [
      'PostgreSQL database (users, learning progress, datasets, models, experiment runs, audit events)',
      'Object storage artifacts & SHA-256 integrity records',
      'Versioned infrastructure/ manifests, alert rules, and deployment configs',
      'Experiment reproducibility manifests & artifact metadata linkage',
    ],
    restorationChecklist: [
      '1. Restore PostgreSQL snapshot or PITR target into isolated staging/recovery database',
      '2. Reconnect or restore Object Storage directory/bucket preserving storageKey paths',
      '3. Verify metadata-to-artifact SHA-256 relationships (POST /api/v1/artifacts/:id/verify)',
      '4. Validate environment configuration & inject non-secret deployment settings',
      '5. Start API and isolated worker services and confirm GET /health/ready === 200',
      '6. Execute POST /api/v1/operations/smoke-check & infrastructure/scripts/smoke-test.mjs',
      '7. Verify core simulation, DB read/write, and worker execution outputs match baseline',
      '8. Record actual recovery duration (RTO) and any delta (RPO) in incident log',
    ],
  },
  alertRules: OPERATIONAL_ALERT_RULES,
  runbooks: [
    {
      id: 'RB-DEPLOY',
      title: 'Application Deployment & Controlled Rollout',
      path: 'infrastructure/runbooks/deployment.md',
      trigger: 'Planned staging or production release',
      stepsSummary: [
        'Verify CI quality gate (lint, build, full test suite, container image verification)',
        'Apply backward-compatible Drizzle/SQL schema migrations before traffic shift',
        'Deploy updated image, verify /health/live and /health/ready return HTTP 200',
        'Run automated smoke check script and monitor 5xx/latency for 15 minutes',
      ],
    },
    {
      id: 'RB-ROLLBACK',
      title: 'Production Rollback Procedure',
      path: 'infrastructure/runbooks/rollback.md',
      trigger: '5xx > 5%, failed smoke check, broken auth, or math correctness regression',
      stepsSummary: [
        'Halt rollout and route traffic back to last verified immutable image digest',
        'Keep backward-compatible schema additive columns intact (never destructively drop in rollback)',
        'Allow active worker jobs bounded drain before terminating old worker replicas',
        'Re-run smoke verification and publish incident notice if learner work was interrupted',
      ],
    },
    {
      id: 'RB-DB',
      title: 'PostgreSQL Backup Verification & Disaster Recovery',
      path: 'infrastructure/runbooks/database-recovery.md',
      trigger: 'Database outage, accidental data corruption, or scheduled DR drill',
      stepsSummary: [
        'Validate latest backup snapshot & PITR timestamp',
        'Restore into clean target instance without overwriting forensic state until verified',
        'Run metadata vs object-store SHA-256 verification and connectivity probe',
        'Record measured RTO and RPO in post-incident report',
      ],
    },
    {
      id: 'RB-WORKER',
      title: 'Execution Worker & Queue Recovery',
      path: 'infrastructure/runbooks/worker-recovery.md',
      trigger: 'Queue backlog >= 5 jobs, worker crash loop, or orphaned RUNNING jobs',
      stepsSummary: [
        'Inspect active queue depth via GET /api/v1/execution-workers',
        'Trigger boot reconciliation / cancel stuck jobs exceeding timeout limits',
        'Restart worker container/process and confirm isolated Python probe passes',
      ],
    },
    {
      id: 'RB-INCIDENT',
      title: 'Security & Reliability Incident Response',
      path: 'infrastructure/runbooks/incident-response.md',
      trigger: 'Critical security event, artifact tampering alert, or sustained SLO breach',
      stepsSummary: [
        'Detect -> Classify -> Contain -> Investigate -> Recover -> Validate -> Document -> Improve',
        'Preserve audit_events and structured logs with X-Correlation-Id without secret exposure',
        'Conduct blameless post-incident review identifying missing signals or failed assumptions',
      ],
    },
  ],
  reliabilityLimitations: [
    'Single-instance in-memory worker queue unless external Redis broker (REDIS_URL) is provisioned at Stage 4.',
    'Local filesystem Object Storage (.nna-object-store) must be swapped for S3/GCS ObjectStorageAdapter before multi-replica API scaling.',
    'Hosts without a live Docker daemon execute Python workers inside OS process-sandbox isolation (AST gate + restricted builtins + POSIX RLIMITs) rather than container cgroups.',
    'Hosts without NVIDIA CUDA / PyTorch GPU hardware fall back to CPU execution and reject unauthorized GPU requests.',
    'Backup restoration rehearsal script validates schema & SHA-256 integrity on staging/local snapshots rather than interrupting live production Cloud SQL.',
  ],
};

export interface DependencyProbeOverrides {
  forceDbFailure?: boolean;
  forceObjectStoreFailure?: boolean;
  forceWorkerFailure?: boolean;
}

export function getLivenessProbe() {
  return {
    ok: true,
    status: 'ALIVE' as const,
    uptimeSeconds: Math.max(0, Math.round((Date.now() - PROCESS_STARTED_AT_MS) / 1000)),
    pid: process.pid,
    environment: resolveDeploymentEnvironment(),
    timestamp: new Date().toISOString(),
  };
}

export async function evaluateLiveDependencies(
  jobManager: ExecutionJobManager,
  overrides?: DependencyProbeOverrides
): Promise<ServiceDependencyHealthItem[]> {
  const env = resolveDeploymentEnvironment();
  const isProd = env === 'production';

  // 1. PostgreSQL
  const dbConfigured = isDatabaseConfigured();
  let pgItem: ServiceDependencyHealthItem;
  if (overrides?.forceDbFailure) {
    pgItem = {
      id: 'postgresql',
      name: 'PostgreSQL (Cloud SQL)',
      critical: true,
      status: 'UNHEALTHY',
      latencyMs: null,
      detail: 'PostgreSQL health probe failed (simulated critical dependency outage).',
    };
  } else if (!dbConfigured) {
    pgItem = {
      id: 'postgresql',
      name: 'PostgreSQL (Cloud SQL)',
      critical: isProd,
      status: isProd ? 'UNHEALTHY' : 'DEGRADED',
      latencyMs: null,
      detail: isProd
        ? 'SQL_HOST/SQL_USER/SQL_DB_NAME missing in production mode.'
        : 'SQL credentials unset; running in non-production local fallback mode.',
    };
  } else {
    const start = performance.now();
    try {
      await db.execute(sql`SELECT 1`);
      pgItem = {
        id: 'postgresql',
        name: 'PostgreSQL (Cloud SQL)',
        critical: true,
        status: 'HEALTHY',
        latencyMs: Number((performance.now() - start).toFixed(2)),
        detail: `Connected (${process.env.SQL_DB_NAME}); SELECT 1 succeeded.`,
      };
    } catch {
      pgItem = {
        id: 'postgresql',
        name: 'PostgreSQL (Cloud SQL)',
        critical: true,
        status: 'UNHEALTHY',
        latencyMs: Number((performance.now() - start).toFixed(2)),
        detail: 'PostgreSQL connection or SELECT 1 probe failed.',
      };
    }
  }

  // 2. Object Storage
  const storeRoot = path.resolve(
    process.env.OBJECT_STORE_DIR || path.resolve(process.cwd(), '.nna-object-store')
  );
  let storageItem: ServiceDependencyHealthItem;
  if (overrides?.forceObjectStoreFailure) {
    storageItem = {
      id: 'object_storage',
      name: 'Object Storage (Artifacts & Datasets)',
      critical: true,
      status: 'UNHEALTHY',
      latencyMs: null,
      detail: 'Object storage probe failed (simulated write failure).',
    };
  } else {
    const start = performance.now();
    try {
      await fs.mkdir(storeRoot, { recursive: true });
      const probeKey = `_health/probe-${crypto.randomBytes(4).toString('hex')}.txt`;
      await defaultObjectStore.putObject(probeKey, 'ok');
      await defaultObjectStore.deleteObject(probeKey);
      storageItem = {
        id: 'object_storage',
        name: 'Object Storage (Artifacts & Datasets)',
        critical: true,
        status: 'HEALTHY',
        latencyMs: Number((performance.now() - start).toFixed(2)),
        detail: `Writable object store verified at ${path.basename(storeRoot) || storeRoot}.`,
      };
    } catch {
      storageItem = {
        id: 'object_storage',
        name: 'Object Storage (Artifacts & Datasets)',
        critical: true,
        status: 'UNHEALTHY',
        latencyMs: Number((performance.now() - start).toFixed(2)),
        detail: 'Object storage directory is not writable.',
      };
    }
  }

  // 3. Isolated Execution Worker Pool
  const workerStart = performance.now();
  const caps = await probeHostRuntimeCapabilities();
  const pool = jobManager.getWorkerStatus();
  const workerHealthy =
    !overrides?.forceWorkerFailure && Boolean(caps.pythonVersion && caps.pythonVersion !== 'unavailable');
  const workerItem: ServiceDependencyHealthItem = {
    id: 'execution_worker',
    name: 'Isolated Python/PyTorch Worker Pool',
    critical: false, // Core curriculum & TS simulation remain available on worker outage (§15.4)
    status: overrides?.forceWorkerFailure
      ? 'UNHEALTHY'
      : workerHealthy
        ? 'HEALTHY'
        : 'DEGRADED',
    latencyMs: Number((performance.now() - workerStart).toFixed(2)),
    detail: workerHealthy
      ? `Python ${caps.pythonVersion} (${caps.isolationDriver}); ${pool.runningWorkers}/${pool.maxConcurrentWorkers} active, ${pool.queuedWaiters} queued.`
      : 'Python execution runtime unavailable; browser simulation & curriculum remain operational.',
  };

  // 4. AI Provider (Optional Graceful Degradation)
  const geminiRaw = process.env.GEMINI_API_KEY?.trim() || '';
  const hasGemini = Boolean(geminiRaw && geminiRaw !== 'MY_GEMINI_API_KEY');
  const aiItem: ServiceDependencyHealthItem = {
    id: 'ai_provider',
    name: 'External AI Provider (Gemini)',
    critical: false,
    status: hasGemini ? 'HEALTHY' : 'DEGRADED',
    latencyMs: null,
    detail: hasGemini
      ? 'API key configured (secret redacted); contextual tutoring active.'
      : 'GEMINI_API_KEY unset/placeholder; graceful fallback to local grounded RAG tutor.',
  };

  // 5. Queue / Redis Coordinator
  const hasRedis = Boolean(process.env.REDIS_URL && process.env.REDIS_URL.trim().length > 0);
  const queueItem: ServiceDependencyHealthItem = {
    id: 'queue_redis',
    name: 'Job Queue Coordinator',
    critical: false,
    status: 'HEALTHY',
    latencyMs: null,
    detail: hasRedis
      ? 'External Redis queue URL configured alongside PostgreSQL authoritative state.'
      : `In-process bounded queue (${pool.maxConcurrentWorkers} workers) backed by PostgreSQL reconciliation (Redis optional until Stage 4).`,
  };

  return [pgItem, storageItem, workerItem, aiItem, queueItem];
}

export async function getReadinessProbe(
  jobManager: ExecutionJobManager,
  overrides?: DependencyProbeOverrides
) {
  const envReport = validateRuntimeEnvironment();
  const dependencies = await evaluateLiveDependencies(jobManager, overrides);
  const hasCriticalFailure =
    dependencies.some((d) => d.critical && d.status === 'UNHEALTHY') ||
    (envReport.environment === 'production' && !envReport.valid);
  const hasOptionalDegradation =
    dependencies.some((d) => !d.critical && d.status !== 'HEALTHY') ||
    envReport.warnings.length > 0;

  const status: 'READY' | 'DEGRADED_OPTIONAL' | 'NOT_READY' = hasCriticalFailure
    ? 'NOT_READY'
    : hasOptionalDegradation
      ? 'DEGRADED_OPTIONAL'
      : 'READY';

  return {
    httpStatus: hasCriticalFailure ? 503 : 200,
    ok: !hasCriticalFailure,
    status,
    environment: envReport.environment,
    environmentValid: envReport.valid,
    dependencies,
    evaluatedAt: new Date().toISOString(),
  };
}

export function evaluateOperationalAlerts(params: {
  dependencies: ServiceDependencyHealthItem[];
  totalRequests: number;
  totalServerErrors: number;
  p95LatencyMs: number;
  queueDepth: number;
  jobsCompleted: number;
  jobsFailed: number;
  jobsTimedOut: number;
}): ActiveOperationalAlert[] {
  const now = new Date().toISOString();
  const alerts: ActiveOperationalAlert[] = [];

  const depMap = new Map(params.dependencies.map((d) => [d.id, d]));
  const pg = depMap.get('postgresql');
  const storage = depMap.get('object_storage');
  const worker = depMap.get('execution_worker');
  const ai = depMap.get('ai_provider');

  const pushRule = (ruleId: string, metricValue: string, diagnosticEndpoint: string) => {
    const rule = OPERATIONAL_ALERT_RULES.find((r) => r.id === ruleId);
    if (!rule) return;
    alerts.push({
      ruleId: rule.id,
      severity: rule.severity,
      component: rule.component,
      metricValue,
      triggeredAt: now,
      diagnosticEndpoint,
      runbookPath: rule.runbookPath,
      suggestedInvestigation: rule.suggestedInvestigation,
    });
  };

  if (pg && pg.status === 'UNHEALTHY') {
    pushRule('ALT-CRIT-01', pg.detail, '/api/v1/health/ready');
  }
  if (storage && storage.status === 'UNHEALTHY') {
    pushRule('ALT-CRIT-02', storage.detail, '/api/v1/health/ready');
  }
  if (worker && worker.status === 'UNHEALTHY') {
    pushRule('ALT-CRIT-03', worker.detail, '/api/v1/execution-workers');
  }

  if (params.totalRequests >= 10) {
    const errRate = params.totalServerErrors / params.totalRequests;
    if (errRate > 0.05) {
      pushRule(
        'ALT-CRIT-04',
        `5xx rate ${(errRate * 100).toFixed(1)}% (${params.totalServerErrors}/${params.totalRequests})`,
        '/api/v1/operations/telemetry'
      );
    }
  }

  if (params.queueDepth >= 5) {
    pushRule('ALT-WARN-01', `queueDepth=${params.queueDepth}`, '/api/v1/execution-workers');
  }

  const finishedJobs = params.jobsCompleted + params.jobsFailed + params.jobsTimedOut;
  if (finishedJobs >= 5) {
    const failRatio = (params.jobsFailed + params.jobsTimedOut) / finishedJobs;
    if (failRatio >= 0.25) {
      pushRule(
        'ALT-WARN-02',
        `Failure/timeout rate ${(failRatio * 100).toFixed(1)}% (${params.jobsFailed + params.jobsTimedOut}/${finishedJobs})`,
        '/api/v1/executions'
      );
    }
  }

  if (ai && ai.status === 'DEGRADED') {
    pushRule('ALT-WARN-03', 'GEMINI_API_KEY unconfigured (local RAG fallback)', '/api/v1/health/ready');
  }

  if (params.p95LatencyMs > 1500) {
    pushRule('ALT-WARN-04', `p95=${params.p95LatencyMs}ms`, '/api/v1/operations/telemetry');
  }

  return alerts;
}

export async function getLiveOperationsTelemetry(
  jobManager: ExecutionJobManager
): Promise<LiveOperationsTelemetrySnapshot> {
  const readiness = await getReadinessProbe(jobManager);
  const envReport = validateRuntimeEnvironment();
  const obs = observability.getSnapshot();
  const pool = jobManager.getWorkerStatus();

  const totalHttp = obs.http.totalRequests;
  const httpSuccessPct =
    totalHttp > 0
      ? Number((((totalHttp - obs.http.totalServerErrors) / totalHttp) * 100).toFixed(2))
      : 100;
  const apiTarget = 99.9;
  const apiBudgetRemaining = Number(
    Math.max(0, Math.min(100, ((httpSuccessPct - (100 - (100 - apiTarget))) / (100 - apiTarget)) * 100)).toFixed(1)
  );
  const apiBudgetNormalized =
    httpSuccessPct >= apiTarget
      ? 100
      : Number(Math.max(0, 100 - ((apiTarget - httpSuccessPct) / (100 - apiTarget)) * 100).toFixed(1));

  const finishedJobs = obs.execution.jobsCompleted + obs.execution.jobsFailed + obs.execution.jobsTimedOut;
  const jobSuccessPct =
    finishedJobs > 0
      ? Number(((obs.execution.jobsCompleted / finishedJobs) * 100).toFixed(2))
      : 100;
  const jobTarget = 99.0;
  const jobBudgetNormalized =
    jobSuccessPct >= jobTarget
      ? 100
      : Number(Math.max(0, 100 - ((jobTarget - jobSuccessPct) / (100 - jobTarget)) * 100).toFixed(1));

  const storageHealthy =
    readiness.dependencies.find((d) => d.id === 'object_storage')?.status === 'HEALTHY';
  const storagePct = storageHealthy ? 100 : 0;

  const slos: ServiceLevelObjectiveMetric[] = [
    {
      id: 'SLO-API-AVAIL',
      name: 'API Availability (Non-5xx Ratio)',
      targetPct: apiTarget,
      currentPct: httpSuccessPct,
      errorBudgetRemainingPct: Number.isFinite(apiBudgetNormalized) ? apiBudgetNormalized : apiBudgetRemaining,
      status: httpSuccessPct >= apiTarget ? 'HEALTHY' : httpSuccessPct >= 99 ? 'DEGRADED' : 'UNHEALTHY',
      definition: 'Eligible API responses returning < 500 divided by total handled API requests.',
    },
    {
      id: 'SLO-JOB-RELIABILITY',
      name: 'Execution Worker Completion Reliability',
      targetPct: jobTarget,
      currentPct: jobSuccessPct,
      errorBudgetRemainingPct: jobBudgetNormalized,
      status: jobSuccessPct >= jobTarget ? 'HEALTHY' : jobSuccessPct >= 90 ? 'DEGRADED' : 'UNHEALTHY',
      definition: 'Completed jobs divided by terminal submitted jobs (excluding cancelled jobs).',
    },
    {
      id: 'SLO-ARTIFACT-STORE',
      name: 'Artifact Storage Read/Write Availability',
      targetPct: 99.9,
      currentPct: storagePct,
      errorBudgetRemainingPct: storageHealthy ? 100 : 0,
      status: storageHealthy ? 'HEALTHY' : 'UNHEALTHY',
      definition: 'Live ObjectStorageAdapter write/read/delete probe status.',
    },
  ];

  const activeAlerts = evaluateOperationalAlerts({
    dependencies: readiness.dependencies,
    totalRequests: obs.http.totalRequests,
    totalServerErrors: obs.http.totalServerErrors,
    p95LatencyMs: obs.http.latencyPercentilesMs.p95,
    queueDepth: pool.queuedWaiters,
    jobsCompleted: obs.execution.jobsCompleted,
    jobsFailed: obs.execution.jobsFailed,
    jobsTimedOut: obs.execution.jobsTimedOut,
  });

  const resourceAccounting = {
    activeWorkers: pool.runningWorkers,
    maxConcurrentWorkers: pool.maxConcurrentWorkers,
    queueDepth: pool.queuedWaiters,
    totalJobsSubmitted: obs.execution.jobsSubmitted,
    totalJobsCompleted: obs.execution.jobsCompleted,
    totalJobsFailed: obs.execution.jobsFailed,
    totalJobsTimedOut: obs.execution.jobsTimedOut,
    costDrivers: [
      {
        category: 'CPU Execution Workers',
        unit: 'concurrent worker slots & ms runtime',
        currentUsage: `${pool.runningWorkers}/${pool.maxConcurrentWorkers} active (${obs.execution.jobsSubmitted} submitted)`,
        quotaControl: 'Max 3 concurrent per principal; RLIMIT_CPU & timeout cap <= 120s',
      },
      {
        category: 'PostgreSQL Relational Storage',
        unit: 'connection pool (max 10) & storage GB',
        currentUsage: isDatabaseConfigured() ? 'Configured Cloud SQL pool' : 'Fallback in-memory mode',
        quotaControl: 'Statement/connection timeouts & indexed audit/metric retention',
      },
      {
        category: 'Object Storage (Artifacts & Datasets)',
        unit: 'stored bytes & artifact count',
        currentUsage: storageHealthy ? 'Active LocalObjectStore / bucket adapter' : 'Unavailable',
        quotaControl: 'Max artifact upload size limits & SHA-256 deduplication checks',
      },
      {
        category: 'AI Provider Usage',
        unit: 'tokens & 24h per-user request quota',
        currentUsage:
          readiness.dependencies.find((d) => d.id === 'ai_provider')?.status === 'HEALTHY'
            ? 'Live Gemini API active'
            : 'Local deterministic RAG (zero external API cost)',
        quotaControl: 'Daily per-learner AI usage budget enforced via /api/v1/assistant/usage',
      },
    ],
  };

  return {
    evaluatedAt: new Date().toISOString(),
    uptimeSeconds: getLivenessProbe().uptimeSeconds,
    livenessStatus: 'ALIVE',
    readinessStatus: readiness.status,
    environmentReport: envReport,
    dependencies: readiness.dependencies,
    slos,
    latencyPercentilesMs: obs.http.latencyPercentilesMs,
    activeAlerts,
    resourceAccounting,
    recentStructuredLogsCount: obs.structuredLogsBuffered,
  };
}

export async function runLiveSmokeVerification(
  requester: UserRecord,
  correlationId: string,
  jobManager: ExecutionJobManager
): Promise<OperationsSmokeCheckReport> {
  const overallStart = performance.now();
  const steps: SmokeVerificationStep[] = [];

  // Step 1: PostgreSQL Probe
  {
    const start = performance.now();
    try {
      if (isDatabaseConfigured()) {
        await db.execute(sql`SELECT 1`);
        steps.push({
          id: 'smoke-postgresql',
          label: 'PostgreSQL Connectivity (SELECT 1)',
          passed: true,
          durationMs: Number((performance.now() - start).toFixed(2)),
          evidence: `Executed SELECT 1 against ${process.env.SQL_DB_NAME}.`,
        });
      } else {
        steps.push({
          id: 'smoke-postgresql',
          label: 'PostgreSQL Connectivity (SELECT 1)',
          passed: resolveDeploymentEnvironment() !== 'production',
          durationMs: Number((performance.now() - start).toFixed(2)),
          evidence:
            resolveDeploymentEnvironment() === 'production'
              ? 'SQL credentials missing in production!'
              : 'Non-production fallback verified cleanly.',
        });
      }
    } catch (err) {
      steps.push({
        id: 'smoke-postgresql',
        label: 'PostgreSQL Connectivity (SELECT 1)',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Database probe failed.',
      });
    }
  }

  // Step 2: Object Storage Write + SHA-256 Read + Cleanup
  {
    const start = performance.now();
    const smokeKey = `_smoke/smoke-${crypto.randomBytes(6).toString('hex')}.txt`;
    const payload = `nna-smoke-${Date.now()}`;
    try {
      const meta = await defaultObjectStore.putObject(smokeKey, payload);
      const readBack = await defaultObjectStore.getObject(smokeKey);
      const digest = crypto.createHash('sha256').update(readBack).digest('hex');
      await defaultObjectStore.deleteObject(smokeKey);
      const passed = digest === meta.sha256 && readBack.toString('utf-8') === payload;
      steps.push({
        id: 'smoke-object-storage',
        label: 'Object Storage Write, SHA-256 Read & Cleanup',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `SHA-256 ${digest.slice(0, 16)}... verified and ephemeral probe cleaned up.`,
      });
    } catch (err) {
      await defaultObjectStore.deleteObject(smokeKey);
      steps.push({
        id: 'smoke-object-storage',
        label: 'Object Storage Write, SHA-256 Read & Cleanup',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Object store write/read probe failed.',
      });
    }
  }

  // Step 3: Deterministic Simulation Engine Check
  {
    const start = performance.now();
    try {
      const sim = computeAuthoritativeForwardPass({
        network: { layers: [2, 1], activation: 'linear' },
        inputs: [4, 5],
        weights: { layer_1: [[2, 3]] },
        biases: { layer_1: [1] },
      });
      const out = sim.output[0];
      const passed = Math.abs(out - 24) < 1e-6;
      steps.push({
        id: 'smoke-simulation',
        label: 'Authoritative Forward-Pass Simulation Engine',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `Computed y = 2*4 + 3*5 + 1 = ${out} (expected 24).`,
      });
    } catch (err) {
      steps.push({
        id: 'smoke-simulation',
        label: 'Authoritative Forward-Pass Simulation Engine',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Simulation smoke failed.',
      });
    }
  }

  // Step 4: Isolated Python Execution Worker Check
  {
    const start = performance.now();
    try {
      const caps = await probeHostRuntimeCapabilities();
      const policy = resolveRuntimeConfiguration({
        caps,
        jobType: 'python_script',
        executionType: 'python_execution',
        runtimeProfileId: 'python_basics',
        requesterRole: requester.role,
      });
      const { job, payload } = await jobManager.executePythonJob({
        userId: requester.id,
        principalKey: `smoke:${requester.id}:${Date.now()}`,
        correlationId,
        executionType: 'python_execution',
        jobType: 'python_script',
        code: 'smoke_sum = 17 + 25\nprint(f"SMOKE_OK:{smoke_sum}")\n',
        datasetId: 'linear',
        sampleCount: 20,
        noise: 0.05,
        seed: 42,
        timeoutMs: 5000,
        policy,
      });
      const passed =
        job.state === 'COMPLETED' &&
        !payload.exception &&
        payload.stdout.includes('SMOKE_OK:42');
      steps.push({
        id: 'smoke-worker',
        label: 'Isolated Python Execution Worker Lifecycle',
        passed,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: `Job ${job.jobId} finished as ${job.state} (${caps.isolationDriver}); stdout verified.`,
      });
    } catch (err) {
      steps.push({
        id: 'smoke-worker',
        label: 'Isolated Python Execution Worker Lifecycle',
        passed: false,
        durationMs: Number((performance.now() - start).toFixed(2)),
        evidence: err instanceof Error ? err.message : 'Worker smoke execution failed.',
      });
    }
  }

  // Step 5: Curriculum DAG Integrity Check
  {
    const start = performance.now();
    const gov = validateCurriculumGovernance();
    steps.push({
      id: 'smoke-curriculum',
      label: 'Curriculum DAG & Measurable Objectives Integrity',
      passed: gov.valid && gov.circularPrerequisiteCount === 0,
      durationMs: Number((performance.now() - start).toFixed(2)),
      evidence: `${gov.totalLevels} stages, ${gov.totalLessons} lessons, ${gov.circularPrerequisiteCount} cycles.`,
    });
  }

  const overallPassed = steps.every((s) => s.passed);
  const totalDurationMs = Number((performance.now() - overallStart).toFixed(2));
  const executedAt = new Date().toISOString();

  observability.logStructured(
    overallPassed ? 'info' : 'error',
    'operations.smoke_check_completed',
    {
      correlationId,
      userId: requester.id,
      overallPassed,
      totalDurationMs,
      passedCount: steps.filter((s) => s.passed).length,
      totalSteps: steps.length,
    },
    false
  );

  await observability.recordAuditEvent({
    userId: requester.id,
    correlationId,
    action: 'OPERATIONS_SMOKE_CHECK',
    resourceType: 'operations_smoke_suite',
    resourceId: executedAt,
    outcome: overallPassed ? 'SUCCESS' : 'ERROR',
    metadata: {
      overallPassed,
      totalDurationMs,
      steps: steps.map((s) => ({ id: s.id, passed: s.passed, durationMs: s.durationMs })),
    },
  });

  await domainEvents.publish({
    eventType: 'operations.smoke_check_executed',
    aggregateType: 'operations_smoke_suite',
    aggregateId: executedAt,
    actorUserId: requester.id,
    correlationId,
    payload: {
      overallPassed,
      totalDurationMs,
    },
  });

  return {
    executedAt,
    overallPassed,
    totalDurationMs,
    steps,
    executedBy: {
      userId: requester.id,
      role: requester.role,
    },
  };
}

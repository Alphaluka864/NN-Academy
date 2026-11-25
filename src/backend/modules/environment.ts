import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import { sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { UserRecord } from '../../db/users.ts';
import { evaluateDevEnvironmentMilestones } from '../../engine/devEnvironmentRunbook.ts';
import { runIndependentMathVerificationSuite } from '../../engine/qualityAssurance.ts';
import {
  EnvironmentPreflightReport,
  EnvironmentPreflightStep,
  LiveEnvironmentStatusReport,
  LiveHostToolVersion,
} from '../../types/academy.ts';
import { domainEvents } from '../core/events.ts';
import { observability } from '../core/observability.ts';
import { validateRuntimeEnvironment } from '../core/runtimeConfig.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import {
  probeHostRuntimeCapabilities,
  resolveRuntimeConfiguration,
} from '../execution/runtimeProfiles.ts';
import { defaultObjectStore } from '../storage/objectStore.ts';

const execFileAsync = promisify(execFile);

async function probeBinaryVersion(
  tool: LiveHostToolVersion['tool'],
  command: string,
  args: string[]
): Promise<LiveHostToolVersion> {
  try {
    const { stdout } = await execFileAsync(command, args, { timeout: 2500 });
    const firstLine = stdout.trim().split('\n')[0]?.trim() ?? '';
    return { tool, available: true, version: firstLine || 'detected' };
  } catch {
    return { tool, available: false, version: null };
  }
}

async function fileExists(relPath: string): Promise<boolean> {
  try {
    await fs.access(path.resolve(process.cwd(), relPath));
    return true;
  } catch {
    return false;
  }
}

async function probeDatabaseDetails(): Promise<{
  connected: boolean;
  databaseName: string | null;
  serverVersion: string | null;
  latencyMs: number | null;
}> {
  if (!isDatabaseConfigured()) {
    return { connected: false, databaseName: null, serverVersion: null, latencyMs: null };
  }
  const started = Date.now();
  try {
    const result = await db.execute(
      sql`SELECT current_database() AS db_name, version() AS pg_version`
    );
    const row = result.rows?.[0] as { db_name?: unknown; pg_version?: unknown } | undefined;
    const rawVersion = typeof row?.pg_version === 'string' ? row.pg_version : null;
    const shortVersion = rawVersion ? rawVersion.split(',')[0] : null;
    return {
      connected: true,
      databaseName: typeof row?.db_name === 'string' ? row.db_name : null,
      serverVersion: shortVersion,
      latencyMs: Date.now() - started,
    };
  } catch {
    return { connected: false, databaseName: null, serverVersion: null, latencyMs: null };
  }
}

async function runObjectStorageRoundTripProbe(): Promise<{
  writable: boolean;
  checksumVerified: boolean;
  cleanupVerified: boolean;
}> {
  const probeKey = `env-probe/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.txt`;
  const payload = Buffer.from(`nna-doc19-storage-probe:${crypto.randomUUID()}`, 'utf8');
  const expectedSha = crypto.createHash('sha256').update(payload).digest('hex');

  try {
    const stored = await defaultObjectStore.putObject(probeKey, payload);
    const readBack = await defaultObjectStore.getObject(probeKey);
    const actualSha = crypto.createHash('sha256').update(readBack).digest('hex');
    const checksumVerified =
      stored.sha256 === expectedSha && actualSha === expectedSha && readBack.equals(payload);

    await defaultObjectStore.deleteObject(probeKey);
    let cleanupVerified = false;
    try {
      await defaultObjectStore.getObject(probeKey);
    } catch {
      cleanupVerified = true;
    }

    return { writable: true, checksumVerified, cleanupVerified };
  } catch {
    try {
      await defaultObjectStore.deleteObject(probeKey);
    } catch {
      // ignore cleanup error
    }
    return { writable: false, checksumVerified: false, cleanupVerified: false };
  }
}

export async function evaluateLiveEnvironmentRunbook(
  _jobManager: ExecutionJobManager
): Promise<LiveEnvironmentStatusReport> {
  const [
    nodeTool,
    npmTool,
    pythonTool,
    gitTool,
    dockerTool,
    makeTool,
    caps,
    dbProbe,
    storageProbe,
    readme,
    makefile,
    compose,
    gitignore,
    envExample,
    runbookDoc,
  ] = await Promise.all([
    probeBinaryVersion('node', 'node', ['--version']),
    probeBinaryVersion('npm', 'npm', ['--version']),
    probeBinaryVersion('python3', 'python3', ['--version']),
    probeBinaryVersion('git', 'git', ['--version']),
    probeBinaryVersion('docker', 'docker', ['--version']),
    probeBinaryVersion('make', 'make', ['--version']),
    probeHostRuntimeCapabilities(),
    probeDatabaseDetails(),
    runObjectStorageRoundTripProbe(),
    fileExists('README.md'),
    fileExists('Makefile'),
    fileExists('docker-compose.yml'),
    fileExists('.gitignore'),
    fileExists('.env.example'),
    fileExists('infrastructure/runbooks/development-setup.md'),
  ]);

  const hostTools: LiveHostToolVersion[] = [
    nodeTool,
    npmTool,
    pythonTool,
    gitTool,
    dockerTool,
    makeTool,
  ];

  const envReport = validateRuntimeEnvironment();
  const rawRedis = process.env.REDIS_URL?.trim() ?? '';
  const redisConfigured = rawRedis.length > 0;
  const redisUsesTls = rawRedis.startsWith('rediss://');

  const mathResults = runIndependentMathVerificationSuite();
  const mathChecksPassed = mathResults.filter((m) => m.passed).length;

  const milestones = evaluateDevEnvironmentMilestones({
    hostTools,
    repoFilesPresent: {
      readme,
      makefile,
      compose,
      gitignore,
      envExample,
      runbookDoc,
    },
    databaseConnected: dbProbe.connected,
    databaseDetail: dbProbe.connected
      ? `Connected to ${dbProbe.databaseName ?? 'postgres'} (${dbProbe.latencyMs ?? 0}ms)`
      : 'PostgreSQL unreachable',
    redisConfigured,
    redisDetail: redisConfigured
      ? `Configured external coordinator (${redisUsesTls ? 'TLS rediss://' : 'redis://'})`
      : 'Using local bounded ExecutionJobManager queue (Stage 4 REDIS_URL optional)',
    objectStorageVerified:
      storageProbe.writable && storageProbe.checksumVerified && storageProbe.cleanupVerified,
    objectStorageDetail:
      storageProbe.writable && storageProbe.checksumVerified
        ? 'Put/SHA-256 verify/delete round-trip succeeded'
        : 'Object storage round-trip failed',
    environmentValid: envReport.valid,
    pythonAvailable: Boolean(caps.pythonVersion && caps.pythonVersion !== 'unavailable'),
    pythonVersion: caps.pythonVersion !== 'unavailable' ? caps.pythonVersion : null,
    numpyInstalled: caps.numpyInstalled,
    torchInstalled: caps.torchInstalled,
    dockerAvailable: caps.dockerAvailable,
    mathChecksPassed,
    mathChecksTotal: mathResults.length,
  });

  const hasBlocked = milestones.some((m) => m.status === 'BLOCKED');
  const allVerified = milestones.every((m) => m.status === 'VERIFIED');
  const overallStatus: LiveEnvironmentStatusReport['overallStatus'] = hasBlocked
    ? 'INCOMPLETE'
    : allVerified
      ? 'READY'
      : 'READY_WITH_LIMITS';

  return {
    evaluatedAt: new Date().toISOString(),
    overallStatus,
    environmentName: envReport.environment,
    hostTools,
    databaseProbe: dbProbe,
    redisConfig: {
      configured: redisConfigured,
      usesTls: redisUsesTls,
      modeSummary: redisConfigured
        ? `External Redis (${redisUsesTls ? 'TLS rediss://' : 'unencrypted redis://'})`
        : 'Local single-node bounded ExecutionJobManager queue (no external Redis required)',
    },
    objectStorageProbe: storageProbe,
    pythonWorkerProbe: {
      pythonAvailable: Boolean(caps.pythonVersion && caps.pythonVersion !== 'unavailable'),
      pythonVersion: caps.pythonVersion !== 'unavailable' ? caps.pythonVersion : null,
      numpyInstalled: caps.numpyInstalled,
      torchInstalled: caps.torchInstalled,
      torchVersion: caps.torchVersion,
      dockerAvailable: caps.dockerAvailable,
      isolationDriver: caps.isolationDriver,
    },
    milestones,
  };
}

export async function runLiveEnvironmentPreflightVerification(
  requester: UserRecord,
  correlationId: string,
  jobManager: ExecutionJobManager
): Promise<EnvironmentPreflightReport> {
  const started = Date.now();
  const steps: EnvironmentPreflightStep[] = [];

  // Step 1: Repository & Environment Config Validation
  const s1Start = Date.now();
  const [envStatus, composeExists, runbookExists] = await Promise.all([
    Promise.resolve(validateRuntimeEnvironment()),
    fileExists('docker-compose.yml'),
    fileExists('infrastructure/runbooks/development-setup.md'),
  ]);
  steps.push({
    id: 'env-repo-config',
    label: '1. Repository Compose, Runbook & Startup Env Validation',
    passed: envStatus.valid && composeExists && runbookExists,
    durationMs: Date.now() - s1Start,
    evidence: `env=${envStatus.environment} valid=${envStatus.valid} compose=${composeExists} runbook=${runbookExists}`,
  });

  // Step 2: PostgreSQL Version & Active Database Probe
  const s2Start = Date.now();
  const dbProbe = await probeDatabaseDetails();
  steps.push({
    id: 'postgres-connectivity',
    label: '2. PostgreSQL Version & Connectivity Verification (§7.2)',
    passed: dbProbe.connected,
    durationMs: Date.now() - s2Start,
    evidence: dbProbe.connected
      ? `db=${dbProbe.databaseName} version="${dbProbe.serverVersion}" latency=${dbProbe.latencyMs}ms`
      : 'PostgreSQL connection failed',
  });

  // Step 3: Object Storage Create -> SHA-256 -> Read -> Delete Probe
  const s3Start = Date.now();
  const storageProbe = await runObjectStorageRoundTripProbe();
  steps.push({
    id: 'object-storage-roundtrip',
    label: '3. Object Storage Checksum & Cleanup Verification (§9.4)',
    passed: storageProbe.writable && storageProbe.checksumVerified && storageProbe.cleanupVerified,
    durationMs: Date.now() - s3Start,
    evidence: `writable=${storageProbe.writable} sha256Verified=${storageProbe.checksumVerified} cleanupVerified=${storageProbe.cleanupVerified}`,
  });

  // Step 4: Isolated Python Execution & PyTorch Availability Probe
  const s4Start = Date.now();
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
    principalKey: `env-verify:${requester.id}:${Date.now()}`,
    correlationId,
    executionType: 'python_execution',
    jobType: 'python_script',
    code: [
      'import math',
      'x = [1.0, 2.0, 3.0]',
      'mean_val = sum(x) / len(x)',
      'sig0 = 1.0 / (1.0 + math.exp(0.0))',
      'print(f"ENV_WORKER_OK:mean={mean_val}:sig0={sig0}")',
    ].join('\n'),
    datasetId: 'linear',
    sampleCount: 20,
    noise: 0.05,
    seed: 42,
    timeoutMs: 4000,
    policy,
  });
  const workerOk =
    job.state === 'COMPLETED' &&
    !payload.exception &&
    payload.stdout.includes('ENV_WORKER_OK:mean=2.0:sig0=0.5');
  steps.push({
    id: 'python-worker-probe',
    label: '4. Isolated Python Worker & Runtime Package Probe (§13.2–§13.3)',
    passed: workerOk,
    durationMs: Date.now() - s4Start,
    evidence: workerOk
      ? `python=${caps.pythonVersion} torch=${caps.torchInstalled ? caps.torchVersion : 'not_installed_on_host'} driver=${caps.isolationDriver}`
      : `worker_error=${payload.exception?.message || payload.stderr}`,
  });

  // Step 5: Simulation Engine Numerical Sigmoid & Gradient Check (§14)
  const s5Start = Date.now();
  const mathResults = runIndependentMathVerificationSuite();
  const mathPassed = mathResults.filter((m) => m.passed).length;
  steps.push({
    id: 'simulation-math-smoke',
    label: '5. Simulation Engine Numerical & Gradient Verification (§14)',
    passed: mathPassed === mathResults.length && mathResults.length > 0,
    durationMs: Date.now() - s5Start,
    evidence: `${mathPassed}/${mathResults.length} closed-form & finite-difference checks passed`,
  });

  // Refresh live milestones snapshot for audit context
  const liveSnapshot = await evaluateLiveEnvironmentRunbook(jobManager);
  const overallPassed = steps.every((s) => s.passed);

  observability.logStructured('info', 'environment.preflight_verified', {
    correlationId,
    userId: requester.id,
    overallPassed,
    overallStatus: liveSnapshot.overallStatus,
    totalDurationMs: Date.now() - started,
  });

  await observability.recordAuditEvent({
    userId: requester.id,
    correlationId,
    action: 'ENV_PREFLIGHT_VERIFY',
    resourceType: 'development_environment',
    resourceId: liveSnapshot.environmentName,
    outcome: overallPassed ? 'SUCCESS' : 'ERROR',
    metadata: {
      overallStatus: liveSnapshot.overallStatus,
      stepsPassed: steps.filter((s) => s.passed).length,
      stepsTotal: steps.length,
    },
  });

  await domainEvents.publish({
    eventType: 'environment.preflight_verified',
    aggregateType: 'development_environment',
    aggregateId: liveSnapshot.environmentName,
    actorUserId: requester.id,
    correlationId,
    payload: {
      overallPassed,
      overallStatus: liveSnapshot.overallStatus,
      totalDurationMs: Date.now() - started,
    },
  });

  return {
    executedAt: new Date().toISOString(),
    overallPassed,
    totalDurationMs: Date.now() - started,
    steps,
    verifiedBy: {
      userId: requester.id,
      role: requester.role,
    },
  };
}

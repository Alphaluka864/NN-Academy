import crypto from 'crypto';
import { sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { UserRecord } from '../../db/users.ts';
import { validateCurriculumGovernance } from '../../engine/curriculumGovernance.ts';
import {
  TECHNICAL_DEBT_REGISTER,
  evaluateDocument20ReleaseReadiness,
  evaluateFeatureProposal,
} from '../../engine/productGovernance.ts';
import { runIndependentMathVerificationSuite } from '../../engine/qualityAssurance.ts';
import {
  FeatureProposalEvaluationInput,
  FeatureProposalEvaluationReport,
  LiveProductGovernanceReport,
  ReleaseApprovalVerificationReport,
  ReleaseChannelName,
} from '../../types/academy.ts';
import { domainEvents } from '../core/events.ts';
import { observability } from '../core/observability.ts';
import { validateRuntimeEnvironment } from '../core/runtimeConfig.ts';
import { ExecutionJobManager } from '../execution/jobManager.ts';
import { probeHostRuntimeCapabilities } from '../execution/runtimeProfiles.ts';
import { defaultObjectStore } from '../storage/objectStore.ts';

async function collectAggregateDbMetrics(): Promise<LiveProductGovernanceReport['measuredDbMetrics']> {
  if (!isDatabaseConfigured()) {
    return {
      databaseConnected: false,
      schemaTablesCount: 0,
      registeredUsersCount: 0,
      lessonCompletionsCount: 0,
      competencyAssessmentsCount: 0,
      executionJobsCount: 0,
      experimentRunsCount: 0,
      auditEventsCount: 0,
    };
  }

  try {
    const [tablesRes, countsRes] = await Promise.all([
      db.execute(
        sql`SELECT count(*)::int AS cnt FROM information_schema.tables WHERE table_schema = 'public'`
      ),
      db.execute(sql`
        SELECT
          (SELECT count(*)::int FROM users WHERE uid NOT LIKE 'uid-%') AS users_cnt,
          (SELECT count(*)::int FROM lesson_progress_records) AS lessons_cnt,
          (SELECT count(*)::int FROM competency_evidence) AS comp_cnt,
          (SELECT count(*)::int FROM execution_jobs) AS jobs_cnt,
          (SELECT count(*)::int FROM experiment_runs) AS runs_cnt,
          (SELECT count(*)::int FROM audit_events) AS audit_cnt
      `),
    ]);

    const tRow = tablesRes.rows?.[0] as { cnt?: unknown } | undefined;
    const cRow = countsRes.rows?.[0] as
      | {
          users_cnt?: unknown;
          lessons_cnt?: unknown;
          comp_cnt?: unknown;
          jobs_cnt?: unknown;
          runs_cnt?: unknown;
          audit_cnt?: unknown;
        }
      | undefined;

    return {
      databaseConnected: true,
      schemaTablesCount: Number(tRow?.cnt ?? 0),
      registeredUsersCount: Number(cRow?.users_cnt ?? 0),
      lessonCompletionsCount: Number(cRow?.lessons_cnt ?? 0),
      competencyAssessmentsCount: Number(cRow?.comp_cnt ?? 0),
      executionJobsCount: Number(cRow?.jobs_cnt ?? 0),
      experimentRunsCount: Number(cRow?.runs_cnt ?? 0),
      auditEventsCount: Number(cRow?.audit_cnt ?? 0),
    };
  } catch {
    return {
      databaseConnected: false,
      schemaTablesCount: 0,
      registeredUsersCount: 0,
      lessonCompletionsCount: 0,
      competencyAssessmentsCount: 0,
      executionJobsCount: 0,
      experimentRunsCount: 0,
      auditEventsCount: 0,
    };
  }
}

async function probeObjectStoreIntegrity(): Promise<boolean> {
  const key = `governance-probe/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.txt`;
  const payload = Buffer.from(`doc20-integrity:${crypto.randomUUID()}`, 'utf8');
  const expected = crypto.createHash('sha256').update(payload).digest('hex');
  try {
    const stored = await defaultObjectStore.putObject(key, payload);
    const readBack = await defaultObjectStore.getObject(key);
    const actual = crypto.createHash('sha256').update(readBack).digest('hex');
    return stored.sha256 === expected && actual === expected;
  } catch {
    return false;
  } finally {
    try {
      await defaultObjectStore.deleteObject(key);
    } catch {
      // ignore cleanup error
    }
  }
}

export async function evaluateLiveProductGovernance(
  jobManager: ExecutionJobManager
): Promise<LiveProductGovernanceReport> {
  const [dbMetrics, objectStorageVerified, caps] = await Promise.all([
    collectAggregateDbMetrics(),
    probeObjectStoreIntegrity(),
    probeHostRuntimeCapabilities(),
  ]);

  const envReport = validateRuntimeEnvironment();
  const curriculumReport = validateCurriculumGovernance();
  const mathResults = runIndependentMathVerificationSuite();
  const obsSnapshot = observability.getSnapshot();
  const workerStatus = jobManager.getWorkerStatus();

  const evaluated = evaluateDocument20ReleaseReadiness({
    environmentName: envReport.environment,
    environmentValid: envReport.valid,
    databaseConnected: dbMetrics.databaseConnected,
    schemaTablesCount: dbMetrics.schemaTablesCount,
    objectStorageVerified,
    curriculumValid: curriculumReport.valid,
    curriculumLessonsCount: curriculumReport.totalLessons,
    mathChecksPassed: mathResults.filter((m) => m.passed).length,
    mathChecksTotal: mathResults.length,
    pythonAvailable: Boolean(caps.pythonVersion && caps.pythonVersion !== 'unavailable'),
    dockerAvailable: caps.dockerAvailable,
    gpuAvailable: caps.gpuAvailable,
    totalServerErrors: obsSnapshot.http.totalServerErrors,
    p95LatencyMs: obsSnapshot.http.latencyPercentilesMs.p95,
    queuedJobsCount: workerStatus.queuedWaiters,
    totalJobsCompleted: obsSnapshot.execution.jobsCompleted,
    securityUnresolvedCritical: 0,
  });

  const gatesPassedCount = evaluated.acceptanceGates.filter((g) => g.status === 'PASS').length;

  return {
    evaluatedAt: new Date().toISOString(),
    currentSemver: '0.20.0',
    environmentName: envReport.environment,
    activeChannel: evaluated.activeChannel,
    overallReleasePosture: evaluated.overallReleasePosture,
    gatesPassedCount,
    gatesTotalCount: evaluated.acceptanceGates.length,
    acceptanceGates: evaluated.acceptanceGates,
    evolutionTriggers: evaluated.evolutionTriggers,
    measuredDbMetrics: dbMetrics,
    technicalDebtRegister: TECHNICAL_DEBT_REGISTER,
  };
}

export function evaluateFeatureProposalRequest(
  input: FeatureProposalEvaluationInput
): FeatureProposalEvaluationReport {
  return evaluateFeatureProposal(input);
}

export async function runAuditedReleaseGovernanceGate(
  requester: UserRecord,
  correlationId: string,
  jobManager: ExecutionJobManager,
  targetChannel?: ReleaseChannelName
): Promise<ReleaseApprovalVerificationReport> {
  const report = await evaluateLiveProductGovernance(jobManager);
  const requestedChannel = targetChannel ?? report.activeChannel;

  const criticalFailures = report.acceptanceGates
    .filter((g) => g.status === 'FAIL')
    .map((g) => g.blockerReason || `${g.gate} failed`);

  const blockingReasons = [...criticalFailures];
  if (requestedChannel === 'Stable' && report.environmentName !== 'production') {
    blockingReasons.push(
      `Stable channel promotion requires APP_ENV=production (active environment is ${report.environmentName}).`
    );
  }
  if (requestedChannel === 'Stable') {
    for (const g of report.acceptanceGates) {
      if (g.status !== 'PASS' && !g.waivableForCritical) {
        blockingReasons.push(`${g.gate} is ${g.status} and cannot be waived for Stable release.`);
      }
    }
  }

  const approved = blockingReasons.length === 0;

  observability.logStructured('info', 'governance.release_verified', {
    correlationId,
    userId: requester.id,
    targetChannel: requestedChannel,
    approved,
    gatesPassed: report.gatesPassedCount,
    gatesTotal: report.gatesTotalCount,
  });

  await observability.recordAuditEvent({
    userId: requester.id,
    correlationId,
    action: 'GOVERNANCE_RELEASE_VERIFY',
    resourceType: 'release_acceptance_gate',
    resourceId: `${report.currentSemver}:${requestedChannel}`,
    outcome: approved ? 'SUCCESS' : 'DENIED',
    metadata: {
      targetChannel: requestedChannel,
      approved,
      gatesPassedCount: report.gatesPassedCount,
      gatesTotalCount: report.gatesTotalCount,
      blockingReasonsCount: blockingReasons.length,
    },
  });

  await domainEvents.publish({
    eventType: 'governance.release_verified',
    aggregateType: 'release_acceptance_gate',
    aggregateId: `${report.currentSemver}:${requestedChannel}`,
    actorUserId: requester.id,
    correlationId,
    payload: {
      targetChannel: requestedChannel,
      approved,
      gatesPassedCount: report.gatesPassedCount,
    },
  });

  return {
    verifiedAt: new Date().toISOString(),
    targetChannel: requestedChannel,
    semverCandidate: report.currentSemver,
    approved,
    gatesPassedCount: report.gatesPassedCount,
    gatesTotalCount: report.gatesTotalCount,
    gates: report.acceptanceGates,
    blockingReasons,
    verifiedBy: {
      userId: requester.id,
      role: requester.role,
    },
  };
}

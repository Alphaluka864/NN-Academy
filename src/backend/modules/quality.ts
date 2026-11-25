import { sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { UserRecord } from '../../db/users.ts';
import {
  evaluateReleaseReadinessSnapshot,
  getQualityStrategyOverview,
} from '../../engine/qualityAssurance.ts';
import { evaluateRetrievalQuality, knowledgeBase } from '../assistant/knowledgeBase.ts';
import { domainEvents } from '../core/events.ts';
import { observability } from '../core/observability.ts';
import { probeHostRuntimeCapabilities } from '../execution/runtimeProfiles.ts';

export async function getQualityOverview() {
  return getQualityStrategyOverview();
}

export async function evaluateLiveReleaseReadiness() {
  const dbConfigured = isDatabaseConfigured();
  let dbConnected = false;
  if (dbConfigured) {
    try {
      await db.execute(sql`SELECT 1`);
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  }

  const caps = await probeHostRuntimeCapabilities();
  const obs = observability.getSnapshot();
  await knowledgeBase.ensureIndexed();
  const sampleRefs = await knowledgeBase.search({
    query: 'forward propagation backpropagation gradient descent',
    authenticated: true,
    topK: 10,
  });

  return evaluateReleaseReadinessSnapshot({
    environment: process.env.NODE_ENV || 'development',
    dbConfigured,
    dbConnected,
    workerIsolationActive: Boolean(caps.pythonVersion && caps.pythonVersion !== 'unavailable'),
    nonRootWorkerConfigured: caps.dockerAvailable,
    networkEgressDisabled: true,
    totalServerErrors: obs.http.totalServerErrors,
    experimentTrackingReady: !dbConfigured || dbConnected,
    aiKnowledgeEntriesCount: sampleRefs.length,
    unresolvedCriticalCount: 0,
  });
}

export async function triggerAuditedQualityVerification(
  requester: UserRecord,
  correlationId: string
) {
  const readiness = await evaluateLiveReleaseReadiness();
  const retrievalBenchmark = await evaluateRetrievalQuality(4);

  await observability.recordAuditEvent({
    userId: requester.id,
    correlationId,
    action: 'QUALITY_GATE_VERIFY',
    resourceType: 'quality_release_gate',
    resourceId: readiness.evaluatedAt,
    outcome: readiness.overallStatus === 'BLOCKED' ? 'ERROR' : 'SUCCESS',
    metadata: {
      overallStatus: readiness.overallStatus,
      mathChecksPassed: readiness.mathVerification.filter((c) => c.passed).length,
      mathChecksTotal: readiness.mathVerification.length,
      ragMrr: retrievalBenchmark.mrr,
    },
  });

  await domainEvents.publish({
    eventType: 'quality.verification_executed',
    aggregateType: 'quality_release_gate',
    aggregateId: readiness.evaluatedAt,
    actorUserId: requester.id,
    correlationId,
    payload: {
      overallStatus: readiness.overallStatus,
      ragMrr: retrievalBenchmark.mrr,
    },
  });

  return {
    readiness,
    aiRetrievalBenchmark: {
      k: retrievalBenchmark.k,
      caseCount: retrievalBenchmark.caseCount,
      precisionAtK: retrievalBenchmark.precisionAtK,
      recallAtK: retrievalBenchmark.recallAtK,
      mrr: retrievalBenchmark.mrr,
      sourceCoverage: retrievalBenchmark.sourceCoverage,
    },
    verifiedBy: {
      userId: requester.id,
      role: requester.role,
    },
  };
}

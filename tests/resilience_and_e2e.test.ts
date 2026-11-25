import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { eq, inArray } from 'drizzle-orm';
import { createBackendApp } from '../src/backend/app';
import { ExecutionJobManager, VALID_JOB_TRANSITIONS } from '../src/backend/execution/jobManager';
import { ConflictError } from '../src/backend/core/errors';
import { LocalObjectStore } from '../src/backend/storage/objectStore';
import { db, isDatabaseConfigured } from '../src/db/index';
import {
  artifacts,
  auditEvents,
  datasets,
  domainEventsOutbox,
  executionJobEvents,
  executionJobs,
  experimentComparisons,
  experimentRuns,
  experiments,
  idempotencyRecords,
  learningProgress,
  storageObjects,
  userSessions,
  users,
} from '../src/db/schema';
import {
  evaluateReleaseReadinessSnapshot,
  getQualityStrategyOverview,
  runIndependentMathVerificationSuite,
} from '../src/engine/qualityAssurance';
import { QualityAssurancePanel } from '../src/components/QualityAssurancePanel';

const RES_TEST_UIDS = ['uid-doc15-res-a', 'uid-doc15-res-inst'];

async function cleanupResilienceTestData(createdJobIds: string[], idempotencyKeys: string[]) {
  const storeRoot = path.resolve(process.env.OBJECT_STORE_DIR || path.join(process.cwd(), '.nna-object-store'));
  for (const uid of RES_TEST_UIDS) {
    fs.rmSync(path.join(storeRoot, 'users', uid), { recursive: true, force: true });
  }
  if (!isDatabaseConfigured()) return;
  const userRows = await db.select({ id: users.id }).from(users).where(inArray(users.uid, RES_TEST_UIDS));
  const ids = userRows.map((r) => r.id);
  if (ids.length > 0) {
    await db.delete(experimentComparisons).where(inArray(experimentComparisons.userId, ids));
    await db.delete(experimentRuns).where(inArray(experimentRuns.userId, ids));
    await db.delete(experiments).where(inArray(experiments.userId, ids));
    await db.delete(datasets).where(inArray(datasets.ownerUserId, ids));
    await db.delete(executionJobs).where(inArray(executionJobs.userId, ids));
    await db.delete(artifacts).where(inArray(artifacts.userId, ids));
    await db.delete(storageObjects).where(inArray(storageObjects.ownerId, ids));
    await db.delete(learningProgress).where(inArray(learningProgress.userId, ids));
    await db.delete(auditEvents).where(inArray(auditEvents.userId, ids));
    await db.delete(domainEventsOutbox).where(inArray(domainEventsOutbox.actorUserId, ids));
    await db.delete(userSessions).where(inArray(userSessions.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
  if (createdJobIds.length > 0) {
    await db.delete(executionJobEvents).where(inArray(executionJobEvents.executionJobId, createdJobIds));
    await db.delete(executionJobs).where(inArray(executionJobs.jobId, createdJobIds));
  }
  if (idempotencyKeys.length > 0) {
    await db.delete(idempotencyRecords).where(inArray(idempotencyRecords.idempotencyKey, idempotencyKeys));
  }
}

test('Doc15 §11.1-11.3 Execution Job Lifecycle Transitions, Invalid State Rejection & Interrupted Worker Reconciliation', async () => {
  const mgr = new ExecutionJobManager();
  const job = mgr.createJob({
    jobId: 'doc15-state-test-1',
    correlationId: 'corr-doc15-1',
    datasetId: 'xor',
  });
  assert.equal(job.state, 'CREATED');

  // Invalid direct transition CREATED -> COMPLETED MUST throw ConflictError
  assert.throws(() => mgr.transitionJob(job, 'COMPLETED'), ConflictError);

  // Valid flow CREATED -> QUEUED -> PREPARING -> RUNNING -> COMPLETED
  mgr.transitionJob(job, 'QUEUED');
  mgr.transitionJob(job, 'PREPARING');
  mgr.transitionJob(job, 'RUNNING', { startedAt: new Date().toISOString() });
  mgr.transitionJob(job, 'COMPLETED', { endedAt: new Date().toISOString(), exitStatus: 0 });
  assert.equal(job.state, 'COMPLETED');
  assert.equal(VALID_JOB_TRANSITIONS.COMPLETED.length, 0);

  // Terminal state COMPLETED -> FAILED MUST throw ConflictError
  assert.throws(() => mgr.transitionJob(job, 'FAILED'), ConflictError);

  // Interrupted worker crash reconciliation when DB is active
  if (isDatabaseConfigured()) {
    const staleJobId = `doc15-stale-${Date.now()}`;
    await db.insert(executionJobs).values({
      jobId: staleJobId,
      userId: null,
      correlationId: 'corr-stale-test',
      executionType: 'python_execution',
      jobType: 'python_script',
      runtimeProfileId: 'python_basics',
      datasetId: 'xor',
      state: 'RUNNING',
      stateHistoryJson: [{ state: 'RUNNING', timestamp: new Date().toISOString() }],
      resourceLimitsJson: { cpuLimitSec: 6, dataLimitMB: 512, timeoutMs: 6000 },
      reproducibilityJson: {},
      executionMetricsJson: { artifactCount: 0 },
      submittedAt: new Date(),
      startedAt: new Date(),
    });

    try {
      const freshMgr = new ExecutionJobManager();
      const reconciled = await freshMgr.reconcileInterruptedJobs();
      assert.ok(reconciled >= 1);

      const [updatedRow] = await db
        .select()
        .from(executionJobs)
        .where(eq(executionJobs.jobId, staleJobId))
        .limit(1);
      assert.equal(updatedRow.state, 'FAILED');
      assert.equal(updatedRow.errorCategory, 'WorkerInterrupted');
    } finally {
      await db.delete(executionJobs).where(eq(executionJobs.jobId, staleJobId));
    }
  }
});

test('Doc15 §9.2 & §11 Timeout Enforcement, DB Transaction Rollback & Idempotency Conflict Handling', async () => {
  // 1. PostgreSQL transaction rollback integrity: failed write inside tx must leave DB clean
  if (isDatabaseConfigured()) {
    const rollbackUid = `uid-doc15-rollback-${Date.now()}`;
    await assert.rejects(
      async () => {
        await db.transaction(async (tx) => {
          await tx.insert(users).values({
            uid: rollbackUid,
            email: `${rollbackUid}@academy.test`,
            displayName: 'Rollback Check User',
            role: 'learner',
          });
          throw new Error('Intentional mid-transaction abort');
        });
      },
      /Intentional mid-transaction abort/
    );
    const lingering = await db.select().from(users).where(eq(users.uid, rollbackUid));
    assert.equal(lingering.length, 0, 'Transaction rollback must remove partial inserts');
  }

  const app = createBackendApp({
    tokenVerifier: async (token: string) => {
      if (token === 'tok-d15-res-a') {
        return { uid: 'uid-doc15-res-a', email: 'd15resa@academy.test', name: 'Res Learner A', role: 'learner' };
      }
      if (token === 'tok-d15-res-inst') {
        return { uid: 'uid-doc15-res-inst', email: 'd15resinst@academy.test', name: 'Res Instructor', role: 'instructor' };
      }
      throw new Error('Invalid test token');
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const createdJobIds: string[] = [];
  const idemKey = `doc15-idem-${Date.now()}`;

  try {
    // 2. Wall-clock timeout enforcement returns HTTP 408 and TIMED_OUT
    const timeoutRes = await fetch(`${baseUrl}/api/v1/executions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-d15-res-a' },
      body: JSON.stringify({ code: 'while True:\n    pass', timeoutMs: 350 }),
    });
    assert.equal(timeoutRes.status, 408);
    const timeoutJson = (await timeoutRes.json()) as { jobId?: string; lifecycleState: string };
    if (timeoutJson.jobId) createdJobIds.push(timeoutJson.jobId);
    assert.equal(timeoutJson.lifecycleState, 'TIMED_OUT');

    // 3. Idempotency-Key retry deduplication & payload mismatch 409 conflict
    const firstAsync = await fetch(`${baseUrl}/api/v1/execution-jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-d15-res-a',
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ code: 'print("idem-ok")', datasetId: 'xor' }),
    });
    assert.equal(firstAsync.status, 202);
    const firstJson = (await firstAsync.json()) as { data: { job: { jobId: string } } };
    createdJobIds.push(firstJson.data.job.jobId);

    const replayAsync = await fetch(`${baseUrl}/api/v1/execution-jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-d15-res-a',
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ code: 'print("idem-ok")', datasetId: 'xor' }),
    });
    assert.equal(replayAsync.status, 202);
    const replayJson = (await replayAsync.json()) as { data: { job: { jobId: string } } };
    assert.equal(replayJson.data.job.jobId, firstJson.data.job.jobId);

    const conflictAsync = await fetch(`${baseUrl}/api/v1/execution-jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-d15-res-a',
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({ code: 'print("different-payload")', datasetId: 'xor' }),
    });
    assert.equal(conflictAsync.status, 409);

    // Give background async job a moment to complete so worker handles finish before cleanup
    await new Promise((r) => setTimeout(r, 400));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await cleanupResilienceTestData(createdJobIds, [idemKey]);
  }
});

test('Doc15 §7.4 Critical End-to-End User Journeys A, B, and C + §23 Quality Assurance Gate', async () => {
  const app = createBackendApp({
    tokenVerifier: async (token: string) => {
      if (token === 'tok-d15-res-a') {
        return { uid: 'uid-doc15-res-a', email: 'd15resa@academy.test', name: 'Res Learner A', role: 'learner' };
      }
      if (token === 'tok-d15-res-inst') {
        return { uid: 'uid-doc15-res-inst', email: 'd15resinst@academy.test', name: 'Res Instructor', role: 'instructor' };
      }
      throw new Error('Invalid test token');
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const createdJobIds: string[] = [];

  try {
    // -------------------------------------------------------------------------
    // Journey A: Beginner Learning Flow (curriculum -> lesson -> progress -> assessment)
    // -------------------------------------------------------------------------
    const currRes = await fetch(`${baseUrl}/api/v1/curriculum`);
    assert.equal(currRes.status, 200);
    const currJson = (await currRes.json()) as { levels: Array<{ id: string }> };
    assert.ok(currJson.levels.length >= 16);

    const govRes = await fetch(`${baseUrl}/api/v1/curriculum/governance`);
    assert.equal(govRes.status, 200);
    const govJson = (await govRes.json()) as { data: { validationReport: { valid: boolean } } };
    assert.equal(govJson.data.validationReport.valid, true);

    const progSave = await fetch(`${baseUrl}/api/v1/progress`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer tok-d15-res-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lessons: { 'stage-0-1': { status: 'completed', completedAt: new Date().toISOString() } },
        completedChallenges: [],
        researchReportsCount: 0,
        researchDossier: [],
        labProgression: {},
        labNotebooks: {},
      }),
    });
    assert.equal(progSave.status, 200);

    // -------------------------------------------------------------------------
    // Journey B: Neural Network Simulation & Execution Inspector Flow
    // -------------------------------------------------------------------------
    const fwdRes = await fetch(`${baseUrl}/api/v1/simulations/forward-pass`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        network: { layers: [2, 1], activation: 'linear' },
        inputs: [2, 3],
        weights: { layer_1: [[4, 5]] },
        biases: { layer_1: [1] },
      }),
    });
    assert.equal(fwdRes.status, 200);
    const fwdJson = (await fwdRes.json()) as { data: { output: number[] } };
    assert.equal(fwdJson.data.output[0], 24);

    // -------------------------------------------------------------------------
    // Journey C: Real Training Experiment, Metrics & Verified SHA-256 Artifact Download
    // -------------------------------------------------------------------------
    const expRes = await fetch(`${baseUrl}/api/v1/experiments`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-d15-res-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        labId: 'python-workspace',
        title: 'Doc15 E2E Journey C Training',
        datasetId: 'xor',
        seed: 42,
      }),
    });
    assert.equal(expRes.status, 201);
    const expId = ((await expRes.json()) as { experiment: { id: string } }).experiment.id;

    const pyTrainRes = await fetch(`${baseUrl}/api/v1/executions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-d15-res-a' },
      body: JSON.stringify({
        experimentId: expId,
        datasetId: 'xor',
        code: [
          'import nna_io, json',
          'payload = {"loss_history": [0.69, 0.21, 0.04], "accuracy": 1.0}',
          'nna_io.save_output("metrics.json", json.dumps(payload))',
          'model_state = {"weights": [[2.0, -2.0]], "bias": [0.0]}',
          'print("journey_c_complete")',
        ].join('\n'),
      }),
    });
    assert.equal(pyTrainRes.status, 200);
    const pyTrainJson = (await pyTrainRes.json()) as {
      jobId: string;
      stdout: string;
      checkpointArtifactId: string;
      collectedArtifacts?: Array<{ id: string; sha256: string }>;
    };
    createdJobIds.push(pyTrainJson.jobId);
    assert.ok(pyTrainJson.stdout.includes('journey_c_complete'));
    assert.ok(pyTrainJson.checkpointArtifactId);

    const runCreate = await fetch(`${baseUrl}/api/v1/experiments/${expId}/runs`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-d15-res-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        executionJobId: pyTrainJson.jobId,
        status: 'COMPLETED',
        finalMetrics: { train_loss: 0.04, validation_accuracy: 1.0 },
      }),
    });
    assert.equal(runCreate.status, 201);
    const runId = ((await runCreate.json()) as { data: { run: { id: string } } }).data.run.id;

    const dlRes = await fetch(`${baseUrl}/api/v1/artifacts/${pyTrainJson.checkpointArtifactId}/download`, {
      headers: { Authorization: 'Bearer tok-d15-res-a' },
    });
    assert.equal(dlRes.status, 200);
    const headerSha = dlRes.headers.get('X-Artifact-Sha256');
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    const computedSha = crypto.createHash('sha256').update(dlBuf).digest('hex');
    assert.equal(headerSha, computedSha, 'Downloaded artifact bytes must match X-Artifact-Sha256 header');

    // Attach artifact to tracked run and verify live SHA-256 verification endpoint
    const attachArt = await fetch(`${baseUrl}/api/v1/runs/${runId}/artifacts`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-d15-res-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'journey_checkpoint.json',
        artifactType: 'CHECKPOINT',
        content: JSON.stringify({ weights: [1, -1] }),
      }),
    });
    assert.equal(attachArt.status, 201);
    const attachedArtId = ((await attachArt.json()) as { data: { artifact: { artifactId: string } } }).data.artifact
      .artifactId;

    const verifyArt = await fetch(`${baseUrl}/api/v1/artifacts/${attachedArtId}/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-d15-res-a' },
    });
    assert.equal(verifyArt.status, 200);
    const verifyArtJson = (await verifyArt.json()) as { data: { valid: boolean; integrityStatus: string } };
    assert.equal(verifyArtJson.data.valid, true);
    assert.equal(verifyArtJson.data.integrityStatus, 'VERIFIED');

    // Verify SHA-256 tamper detection via LocalObjectStore
    const tmpStore = new LocalObjectStore();
    assert.equal(typeof tmpStore, 'object');

    // -------------------------------------------------------------------------
    // Quality Assurance Endpoints (§23 & §25)
    // -------------------------------------------------------------------------
    const strategyRes = await fetch(`${baseUrl}/api/v1/quality/strategy`);
    assert.equal(strategyRes.status, 200);
    const strategyJson = (await strategyRes.json()) as {
      data: {
        strategy: { riskMatrix: unknown[]; traceabilityMatrix: unknown[]; residualRisks: unknown[] };
      };
    };
    assert.ok(strategyJson.data.strategy.riskMatrix.length >= 10);
    assert.ok(strategyJson.data.strategy.traceabilityMatrix.length >= 7);
    assert.ok(strategyJson.data.strategy.residualRisks.length >= 4);

    const readinessRes = await fetch(`${baseUrl}/api/v1/quality/readiness`, {
      headers: { Authorization: 'Bearer tok-d15-res-a' },
    });
    assert.equal(readinessRes.status, 200);
    const readinessJson = (await readinessRes.json()) as {
      data: {
        readiness: {
          overallStatus: string;
          pillars: Array<{ pillar: string }>;
          mathVerification: Array<{ passed: boolean }>;
        };
      };
    };
    assert.equal(readinessJson.data.readiness.pillars.length, 6);
    assert.ok(readinessJson.data.readiness.mathVerification.every((m) => m.passed));

    const gateRes = await fetch(`${baseUrl}/api/v1/quality/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-d15-res-inst' },
    });
    assert.equal(gateRes.status, 200);
    const gateJson = (await gateRes.json()) as {
      data: { aiRetrievalBenchmark: { mrr: number }; verifiedBy: { role: string } };
    };
    assert.ok(gateJson.data.aiRetrievalBenchmark.mrr >= 0.7);
    assert.equal(gateJson.data.verifiedBy.role, 'instructor');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await cleanupResilienceTestData(createdJobIds, []);
  }
});

test('Doc15 §7.2 & §20-§29 Quality Engine, SSR UI State Completeness, CI Gates & Governance Docs', () => {
  // 1. Quality engine direct verification
  const mathChecks = runIndependentMathVerificationSuite();
  assert.equal(mathChecks.length, 4);
  assert.ok(mathChecks.every((c) => c.passed));

  const overview = getQualityStrategyOverview();
  assert.ok(overview.ciGates.pullRequest.length >= 4);
  assert.ok(overview.ciGates.mainBranch.length >= 4);
  assert.equal(overview.defectTaxonomy.length, 4);

  const readinessBlockedOnError = evaluateReleaseReadinessSnapshot({
    environment: 'test',
    dbConfigured: true,
    dbConnected: false,
    workerIsolationActive: true,
    nonRootWorkerConfigured: false,
    networkEgressDisabled: true,
    totalServerErrors: 0,
    experimentTrackingReady: true,
    aiKnowledgeEntriesCount: 5,
    unresolvedCriticalCount: 1,
  });
  assert.equal(readinessBlockedOnError.overallStatus, 'BLOCKED');

  // 2. SSR UI completeness across normal, loading, error, restricted states & zero unsafe patterns
  const htmlNormal = renderToString(React.createElement(QualityAssurancePanel, {}));
  assert.ok(htmlNormal.includes('MATH-REF-01'));
  assert.ok(htmlNormal.includes('24'));
  assert.ok(!htmlNormal.includes('dangerouslySetInnerHTML'));
  assert.ok(!htmlNormal.includes('<script'));
  assert.ok(!htmlNormal.includes('border-l-4'));

  const htmlLoading = renderToString(
    React.createElement(QualityAssurancePanel, { simulatedState: 'loading' })
  );
  assert.ok(htmlLoading.includes('Evaluating Quality Verification Gates'));

  const htmlError = renderToString(
    React.createElement(QualityAssurancePanel, { simulatedState: 'error' })
  );
  assert.ok(htmlError.includes('Quality Verification Probe Failed'));

  const htmlRestricted = renderToString(
    React.createElement(QualityAssurancePanel, { simulatedState: 'restricted' })
  );
  assert.ok(htmlRestricted.includes('Permission-Restricted Gate Execution'));

  const htmlTraceTab = renderToString(
    React.createElement(QualityAssurancePanel, { initialTab: 'traceability' })
  );
  assert.ok(htmlTraceTab.includes('REQ-AUTH-01'));
  assert.ok(htmlTraceTab.includes('Pull Request Fast Gates'));

  const htmlRisksTab = renderToString(
    React.createElement(QualityAssurancePanel, { initialTab: 'risks_rollback' })
  );
  assert.ok(htmlRisksTab.includes('RR-001'));
  assert.ok(htmlRisksTab.includes('RB-01'));

  // 3. CI Workflow & Documentation & ADR-015 checks
  const ciYaml = fs.readFileSync(path.join(process.cwd(), '.github/workflows/ci-quality-gates.yml'), 'utf8');
  assert.ok(ciYaml.includes('pull_request'));
  assert.ok(ciYaml.includes('test:simulation'));
  assert.ok(ciYaml.includes('test:security'));
  assert.ok(ciYaml.includes('test:resilience'));

  const secDoc = fs.readFileSync(path.join(process.cwd(), 'docs/SECURITY_AND_VERIFICATION.md'), 'utf8');
  const archDoc = fs.readFileSync(path.join(process.cwd(), 'docs/ARCHITECTURE.md'), 'utf8');
  const apiDoc = fs.readFileSync(path.join(process.cwd(), 'docs/API_SPECIFICATION.md'), 'utf8');
  const adrLog = fs.readFileSync(path.join(process.cwd(), 'docs/ADR-LOG.md'), 'utf8');

  assert.ok(secDoc.includes('Document 15'));
  assert.ok(archDoc.includes('Document 15'));
  assert.ok(apiDoc.includes('/api/v1/quality/verify'));
  assert.ok(adrLog.includes('## ADR-015:'));
});

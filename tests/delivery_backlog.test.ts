import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { inArray } from 'drizzle-orm';
import { createBackendApp } from '../src/backend/app';
import {
  CORE_ENGINEERING_LOOP_STEPS,
  DEFINITION_OF_DONE,
  DEFINITION_OF_READY,
  DELIVERY_BACKLOG_ITEMS,
  DELIVERY_MILESTONES,
  DELIVERY_RISK_REGISTER,
  DELIVERY_WORKSTREAMS,
  MVP_NON_GOALS,
  MVP_SCOPE_ITEMS,
  SPRINT_PLAN_SUMMARIES,
  evaluateMilestonesFromEvidence,
  getDeliveryPlanOverview,
  validateMilestoneDependencyDag,
} from '../src/engine/deliveryGovernance';
import { db, isDatabaseConfigured } from '../src/db/index';
import {
  auditEvents,
  domainEventsOutbox,
  executionJobs,
  userSessions,
  users,
} from '../src/db/schema';
import { AuthProvider } from '../src/contexts/AuthContext';
import { DeliveryBacklogPanel } from '../src/components/DeliveryBacklogPanel';
import { DeliveryMilestoneDefinition, LiveDeliveryReadinessReport } from '../src/types/academy';

const DELIVERY_TEST_UIDS = ['uid-doc17-learner', 'uid-doc17-inst'];

async function cleanupDeliveryTestData() {
  if (!isDatabaseConfigured()) return;
  const userRows = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.uid, DELIVERY_TEST_UIDS));
  const ids = userRows.map((r) => r.id);
  if (ids.length > 0) {
    await db.delete(executionJobs).where(inArray(executionJobs.userId, ids));
    await db.delete(auditEvents).where(inArray(auditEvents.userId, ids));
    await db.delete(domainEventsOutbox).where(inArray(domainEventsOutbox.actorUserId, ids));
    await db.delete(userSessions).where(inArray(userSessions.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
}

test('Doc17 §4 & §6 Milestone Dependency DAG Integrity & Cycle Rejection', () => {
  const realDag = validateMilestoneDependencyDag(DELIVERY_MILESTONES);
  assert.equal(realDag.valid, true);
  assert.equal(realDag.cycles.length, 0);
  assert.equal(DELIVERY_MILESTONES.length, 11);

  const circularMilestones: DeliveryMilestoneDefinition[] = [
    { id: 'M0', outcome: 'Root', dependsOn: [], targetSprints: [0] },
    { id: 'M1', outcome: 'Cyclic A', dependsOn: ['M2'], targetSprints: [1] },
    { id: 'M2', outcome: 'Cyclic B', dependsOn: ['M1'], targetSprints: [2] },
  ];
  const badDag = validateMilestoneDependencyDag(circularMilestones);
  assert.equal(badDag.valid, false);
  assert.ok(badDag.cycles.length >= 1);
});

test('Doc17 §2-§31 Structural Completeness, Schema §25 Fields & Evidence Honesty', () => {
  const plan = getDeliveryPlanOverview();

  assert.equal(CORE_ENGINEERING_LOOP_STEPS.length, 11);
  assert.deepEqual(
    CORE_ENGINEERING_LOOP_STEPS.map((s) => s.stepNumber),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  );

  assert.deepEqual(
    DELIVERY_WORKSTREAMS.map((w) => w.id),
    ['A', 'B', 'C', 'D', 'E', 'F', 'G']
  );

  assert.equal(SPRINT_PLAN_SUMMARIES.length, 16);
  assert.deepEqual(
    SPRINT_PLAN_SUMMARIES.map((s) => s.sprintNumber),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
  );

  const priorities = new Set(DELIVERY_BACKLOG_ITEMS.map((b) => b.priority));
  assert.ok(priorities.has('P0'));
  assert.ok(priorities.has('P1'));
  assert.ok(priorities.has('P2'));
  assert.ok(priorities.has('P3'));

  for (const item of DELIVERY_BACKLOG_ITEMS) {
    assert.ok(item.backlogId.length > 0);
    assert.ok(item.title.length > 0);
    assert.ok(item.relatedDocument.length > 0);
    assert.ok(item.problem.length > 0);
    assert.ok(item.expectedOutcome.length > 0);
    assert.ok(Array.isArray(item.dependencies));
    assert.ok(item.implementationNotes.length > 0);
    assert.ok(item.acceptanceCriteria.length >= 1);
    assert.ok(item.testingRequirements.length > 0);
    assert.ok(item.securityConsiderations.length > 0);
    assert.ok(item.estimatedEffort.length > 0);
    assert.ok(item.owner.length > 0);
  }

  assert.equal(MVP_SCOPE_ITEMS.length, 10);
  assert.equal(MVP_NON_GOALS.length, 4);
  assert.equal(DEFINITION_OF_READY.length, 7);
  assert.equal(DEFINITION_OF_DONE.length, 10);
  assert.equal(DELIVERY_RISK_REGISTER.length, 10);
  assert.equal(plan.metricsFramework.length, 4);
  assert.equal(plan.postMvpRoadmap.length, 5);

  // Evidence-honesty checks: DB offline + development environment MUST NOT fabricate M1 or M10 VERIFIED
  const devEval = evaluateMilestonesFromEvidence({
    curriculumLessonsCount: 17,
    curriculumCyclesCount: 0,
    mathChecksPassed: 4,
    mathChecksTotal: 4,
    databaseConnected: false,
    objectStorageWritable: true,
    pythonWorkerAvailable: true,
    dockerAvailable: false,
    environmentValid: true,
    environmentName: 'development',
    totalHttpRequestsObserved: 0,
    totalJobsCompleted: 0,
    iacComplete: true,
  });
  const m1Dev = devEval.find((m) => m.id === 'M1');
  const m10Dev = devEval.find((m) => m.id === 'M10');
  assert.equal(m1Dev?.status, 'CONDITIONAL');
  assert.equal(m10Dev?.status, 'CONDITIONAL');

  // Strict production verified check
  const prodEval = evaluateMilestonesFromEvidence({
    curriculumLessonsCount: 17,
    curriculumCyclesCount: 0,
    mathChecksPassed: 4,
    mathChecksTotal: 4,
    databaseConnected: true,
    objectStorageWritable: true,
    pythonWorkerAvailable: true,
    dockerAvailable: true,
    environmentValid: true,
    environmentName: 'production',
    totalHttpRequestsObserved: 100,
    totalJobsCompleted: 10,
    iacComplete: true,
  });
  assert.equal(prodEval.every((m) => m.status === 'VERIFIED'), true);
});

test('Doc17 Live Delivery Endpoints (/plan, /readiness, /verify-loop), RBAC & OpenAPI Contracts', async () => {
  const tokenMap = new Map<
    string,
    { uid: string; email: string; name: string; role: 'learner' | 'instructor' }
  >([
    [
      'tok-doc17-learner',
      {
        uid: 'uid-doc17-learner',
        email: 'doc17-learner@academy.local',
        name: 'Doc17 Learner',
        role: 'learner',
      },
    ],
    [
      'tok-doc17-inst',
      {
        uid: 'uid-doc17-inst',
        email: 'doc17-inst@academy.local',
        name: 'Doc17 Instructor',
        role: 'instructor',
      },
    ],
  ]);

  const app = createBackendApp({
    tokenVerifier: async (token) => {
      const hit = tokenMap.get(token);
      if (!hit) throw new Error('Invalid test token');
      return hit;
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Public plan overview
    const planRes = await fetch(`${baseUrl}/api/v1/delivery/plan`);
    assert.equal(planRes.status, 200);
    const planJson = (await planRes.json()) as {
      data: { plan: ReturnType<typeof getDeliveryPlanOverview> };
    };
    assert.equal(planJson.data.plan.dependencyDagValid, true);
    assert.equal(planJson.data.plan.milestones.length, 11);
    assert.equal(planJson.data.plan.sprints.length, 16);

    // 2. Unauthenticated readiness -> 401
    const unauthReadiness = await fetch(`${baseUrl}/api/v1/delivery/readiness`);
    assert.equal(unauthReadiness.status, 401);

    // 3. Learner authenticated readiness -> 200
    const learnerReadiness = await fetch(`${baseUrl}/api/v1/delivery/readiness`, {
      headers: { Authorization: 'Bearer tok-doc17-learner' },
    });
    assert.equal(learnerReadiness.status, 200);
    const readinessBody = (await learnerReadiness.json()) as {
      data: { readiness: LiveDeliveryReadinessReport };
    };
    assert.equal(readinessBody.data.readiness.dependencyDagValid, true);
    assert.equal(readinessBody.data.readiness.totalMilestonesCount, 11);
    const m10Live = readinessBody.data.readiness.milestones.find((m) => m.id === 'M10');
    assert.ok(m10Live);
    if (readinessBody.data.readiness.evidenceMetrics.environmentName !== 'production') {
      assert.equal(m10Live.status, 'CONDITIONAL');
    }

    // 4. Learner cannot run POST /api/v1/delivery/verify-loop -> 403
    const learnerLoopRes = await fetch(`${baseUrl}/api/v1/delivery/verify-loop`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-doc17-learner' },
    });
    assert.equal(learnerLoopRes.status, 403);

    // 5. Instructor runs live end-to-end Core MVP Loop verification -> 200 & 6/6 steps pass
    const instLoopRes = await fetch(`${baseUrl}/api/v1/delivery/verify-loop`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-doc17-inst' },
    });
    assert.equal(instLoopRes.status, 200);
    const loopJson = (await instLoopRes.json()) as {
      data: {
        loopReport: {
          overallPassed: boolean;
          steps: Array<{ id: string; passed: boolean; evidence: string }>;
        };
      };
    };
    assert.equal(loopJson.data.loopReport.overallPassed, true);
    assert.equal(loopJson.data.loopReport.steps.length, 6);
    assert.ok(loopJson.data.loopReport.steps.every((s) => s.passed));

    // 6. OpenAPI 3.1.0 contracts
    const specPublic = (await (await fetch(`${baseUrl}/api/v1/openapi.json`)).json()) as {
      paths: Record<string, unknown>;
    };
    assert.ok(specPublic.paths['/delivery/plan']);
    assert.ok(specPublic.paths['/delivery/readiness']);
    assert.equal(specPublic.paths['/delivery/verify-loop'], undefined);

    const specAdmin = (await (
      await fetch(`${baseUrl}/api/v1/openapi.json?scope=all`, {
        headers: { Authorization: 'Bearer tok-doc17-inst' },
      })
    ).json()) as { paths: Record<string, unknown> };
    assert.ok(specAdmin.paths['/delivery/verify-loop']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await cleanupDeliveryTestData();
  }
});

test('Doc17 Frontend DeliveryBacklogPanel SSR Completeness Across Tabs & States', () => {
  const htmlMilestones = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(DeliveryBacklogPanel, { initialTab: 'milestones' })
    )
  );
  assert.ok(htmlMilestones.includes('MVP Delivery Backlog, Milestones'));
  assert.ok(htmlMilestones.includes('Acyclic DAG Verified'));
  assert.ok(htmlMilestones.includes('11-Step Core Learning'));

  const htmlBacklog = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(DeliveryBacklogPanel, { initialTab: 'backlog' })
    )
  );
  assert.ok(htmlBacklog.includes('BL-S0-01'));
  assert.ok(htmlBacklog.includes('Explicit MVP Non-Goals'));
  assert.ok(htmlBacklog.includes('Sprint Execution Schedule'));

  const htmlGovernance = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(DeliveryBacklogPanel, { initialTab: 'governance' })
    )
  );
  assert.ok(htmlGovernance.includes('10-Point Definition of Done'));
  assert.ok(htmlGovernance.includes('Delivery Risk Register'));
  assert.ok(htmlGovernance.includes('DR-01'));

  const htmlLoading = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(DeliveryBacklogPanel, { simulatedState: 'loading' })
    )
  );
  assert.ok(htmlLoading.includes('Evaluating Live Milestone Readiness'));

  const htmlError = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(DeliveryBacklogPanel, { simulatedState: 'error' })
    )
  );
  assert.ok(htmlError.includes('Live Delivery Readiness Probe Unavailable'));

  const htmlRestricted = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(DeliveryBacklogPanel, { simulatedState: 'restricted' })
    )
  );
  assert.ok(htmlRestricted.includes('Audited Core Loop Execution Restricted'));
});

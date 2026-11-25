import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import { promisify } from 'node:util';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { inArray } from 'drizzle-orm';
import { createBackendApp } from '../src/backend/app';
import {
  DEV_FINAL_ACCEPTANCE_CRITERIA,
  DEV_FIRST_SESSION_TASKS,
  DEV_MACHINE_REQUIREMENTS,
  DEV_PRODUCTION_READINESS_CHECKLIST,
  DEV_SECURITY_MINIMUM_CONTROLS,
  DEV_SERVICE_RESPONSIBILITIES,
  DEV_STAGING_DEPLOYMENT_PIPELINE,
  TROUBLESHOOTING_RUNBOOK_ENTRIES,
  evaluateDevEnvironmentMilestones,
  getDocument19RunbookOverview,
} from '../src/engine/devEnvironmentRunbook';
import { db, isDatabaseConfigured } from '../src/db/index';
import {
  auditEvents,
  domainEventsOutbox,
  executionJobs,
  userSessions,
  users,
} from '../src/db/schema';
import { AuthProvider } from '../src/contexts/AuthContext';
import { EnvironmentRunbookPanel } from '../src/components/EnvironmentRunbookPanel';
import {
  EnvironmentPreflightReport,
  LiveEnvironmentStatusReport,
} from '../src/types/academy';

const execFileAsync = promisify(execFile);
const ENV_TEST_UIDS = ['uid-doc19-learner', 'uid-doc19-inst'];

async function cleanupEnvironmentTestData() {
  if (!isDatabaseConfigured()) return;
  const userRows = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.uid, ENV_TEST_UIDS));
  const ids = userRows.map((r) => r.id);
  if (ids.length > 0) {
    await db.delete(executionJobs).where(inArray(executionJobs.userId, ids));
    await db.delete(auditEvents).where(inArray(auditEvents.userId, ids));
    await db.delete(domainEventsOutbox).where(inArray(domainEventsOutbox.actorUserId, ids));
    await db.delete(userSessions).where(inArray(userSessions.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
}

test('Doc19 Structural Runbook Completeness (§4–§20)', () => {
  const runbook = getDocument19RunbookOverview();

  assert.equal(runbook.version, '1.0');
  assert.equal(DEV_MACHINE_REQUIREMENTS.length, 5);
  assert.equal(DEV_SERVICE_RESPONSIBILITIES.length, 7);
  assert.equal(TROUBLESHOOTING_RUNBOOK_ENTRIES.length, 6);
  assert.equal(DEV_FIRST_SESSION_TASKS.length, 10);
  assert.equal(DEV_FINAL_ACCEPTANCE_CRITERIA.length, 12);
  assert.equal(DEV_STAGING_DEPLOYMENT_PIPELINE.length, 9);
  assert.equal(DEV_PRODUCTION_READINESS_CHECKLIST.length, 10);
  assert.ok(DEV_SECURITY_MINIMUM_CONTROLS.length >= 9);

  const ids = TROUBLESHOOTING_RUNBOOK_ENTRIES.map((e) => e.id);
  assert.deepEqual(ids, ['TRB-01', 'TRB-02', 'TRB-03', 'TRB-04', 'TRB-05', 'TRB-06']);
});

test('Doc19 evaluateDevEnvironmentMilestones Honesty Rules (No False VERIFIED When Docker/PyTorch/DB Absent)', () => {
  const baseHostTools = [
    { tool: 'node' as const, available: true, version: 'v22.0.0' },
    { tool: 'npm' as const, available: true, version: '10.0.0' },
    { tool: 'python3' as const, available: true, version: 'Python 3.11.0' },
    { tool: 'git' as const, available: true, version: 'git version 2.40.0' },
    { tool: 'docker' as const, available: false, version: null },
    { tool: 'make' as const, available: true, version: 'GNU Make 4.3' },
  ];

  // Case 1: Host without Docker or PyTorch -> Milestones A, C, E MUST be CONDITIONAL (never VERIFIED)
  const limitedMilestones = evaluateDevEnvironmentMilestones({
    hostTools: baseHostTools,
    repoFilesPresent: {
      readme: true,
      makefile: true,
      compose: true,
      gitignore: true,
      envExample: true,
      runbookDoc: true,
    },
    databaseConnected: true,
    databaseDetail: 'Connected to postgres (4ms)',
    redisConfigured: false,
    redisDetail: 'Local bounded queue',
    objectStorageVerified: true,
    objectStorageDetail: 'Verified',
    environmentValid: true,
    pythonAvailable: true,
    pythonVersion: '3.11.0',
    numpyInstalled: false,
    torchInstalled: false,
    dockerAvailable: false,
    mathChecksPassed: 4,
    mathChecksTotal: 4,
  });

  const byId = Object.fromEntries(limitedMilestones.map((m) => [m.id, m]));
  assert.equal(byId.A.status, 'CONDITIONAL');
  assert.equal(byId.B.status, 'VERIFIED');
  assert.equal(byId.C.status, 'CONDITIONAL');
  assert.equal(byId.D.status, 'VERIFIED');
  assert.equal(byId.E.status, 'CONDITIONAL');
  assert.equal(byId.F.status, 'VERIFIED');

  // Case 2: Database outage -> Milestone C BLOCKED, Milestone D CONDITIONAL
  const dbOutageMilestones = evaluateDevEnvironmentMilestones({
    hostTools: baseHostTools,
    repoFilesPresent: {
      readme: true,
      makefile: true,
      compose: true,
      gitignore: true,
      envExample: true,
      runbookDoc: true,
    },
    databaseConnected: false,
    databaseDetail: 'ECONNREFUSED',
    redisConfigured: false,
    redisDetail: 'Local bounded queue',
    objectStorageVerified: true,
    objectStorageDetail: 'Verified',
    environmentValid: true,
    pythonAvailable: true,
    pythonVersion: '3.11.0',
    numpyInstalled: false,
    torchInstalled: false,
    dockerAvailable: false,
    mathChecksPassed: 4,
    mathChecksTotal: 4,
  });
  const byIdOutage = Object.fromEntries(dbOutageMilestones.map((m) => [m.id, m]));
  assert.equal(byIdOutage.C.status, 'BLOCKED');
  assert.equal(byIdOutage.D.status, 'CONDITIONAL');

  // Case 3: Full Docker + Redis + PyTorch provisioned -> All Milestones VERIFIED
  const fullMilestones = evaluateDevEnvironmentMilestones({
    hostTools: baseHostTools.map((t) =>
      t.tool === 'docker' ? { ...t, available: true, version: 'Docker 27.0.0' } : t
    ),
    repoFilesPresent: {
      readme: true,
      makefile: true,
      compose: true,
      gitignore: true,
      envExample: true,
      runbookDoc: true,
    },
    databaseConnected: true,
    databaseDetail: 'Connected',
    redisConfigured: true,
    redisDetail: 'TLS rediss://',
    objectStorageVerified: true,
    objectStorageDetail: 'Verified',
    environmentValid: true,
    pythonAvailable: true,
    pythonVersion: '3.11.0',
    numpyInstalled: true,
    torchInstalled: true,
    dockerAvailable: true,
    mathChecksPassed: 4,
    mathChecksTotal: 4,
  });
  assert.ok(fullMilestones.every((m) => m.status === 'VERIFIED'));
});

test('Doc19 Executable CLI dev-preflight.mjs Returns Structured Passing Checks', async () => {
  const { stdout } = await execFileAsync('node', ['infrastructure/scripts/dev-preflight.mjs'], {
    cwd: process.cwd(),
    timeout: 15000,
  });
  const parsed = JSON.parse(stdout) as {
    ok: boolean;
    checks: Array<{ id: string; passed: boolean; detail: string }>;
    hostTools: Array<{ tool: string; available: boolean }>;
  };

  assert.equal(parsed.ok, true);
  assert.equal(parsed.checks.length, 5);
  assert.ok(parsed.checks.every((c) => c.passed));
  assert.ok(parsed.hostTools.some((t) => t.tool === 'node' && t.available));
  assert.ok(parsed.hostTools.some((t) => t.tool === 'python3' && t.available));
});

test('Doc19 Live Environment APIs (/runbook, /status, /verify), RBAC & OpenAPI 3.1.0', async () => {
  const tokenMap = new Map<
    string,
    { uid: string; email: string; name: string; role: 'learner' | 'instructor' }
  >([
    [
      'tok-doc19-learner',
      {
        uid: 'uid-doc19-learner',
        email: 'doc19-learner@academy.local',
        name: 'Doc19 Learner',
        role: 'learner',
      },
    ],
    [
      'tok-doc19-inst',
      {
        uid: 'uid-doc19-inst',
        email: 'doc19-inst@academy.local',
        name: 'Doc19 Instructor',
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
    // 1. Public runbook
    const runbookRes = await fetch(`${baseUrl}/api/v1/environment/runbook`);
    assert.equal(runbookRes.status, 200);
    const runbookJson = (await runbookRes.json()) as {
      data: { runbook: ReturnType<typeof getDocument19RunbookOverview> };
    };
    assert.equal(runbookJson.data.runbook.troubleshootingRunbook.length, 6);
    assert.equal(runbookJson.data.runbook.finalAcceptanceCriteria.length, 12);

    // 2. Live status requires auth (401 unauth -> 200 learner)
    const unauthStatus = await fetch(`${baseUrl}/api/v1/environment/status`);
    assert.equal(unauthStatus.status, 401);

    const learnerStatusRes = await fetch(`${baseUrl}/api/v1/environment/status`, {
      headers: { Authorization: 'Bearer tok-doc19-learner' },
    });
    assert.equal(learnerStatusRes.status, 200);
    const statusJson = (await learnerStatusRes.json()) as {
      data: { status: LiveEnvironmentStatusReport };
    };
    const live = statusJson.data.status;
    assert.equal(live.milestones.length, 6);
    assert.equal(live.objectStorageProbe.writable, true);
    assert.equal(live.objectStorageProbe.checksumVerified, true);
    assert.equal(live.objectStorageProbe.cleanupVerified, true);
    assert.equal(live.pythonWorkerProbe.pythonAvailable, true);
    if (!live.pythonWorkerProbe.dockerAvailable) {
      const msA = live.milestones.find((m) => m.id === 'A');
      assert.equal(msA?.status, 'CONDITIONAL');
    }

    // 3. Audited 5-step verify RBAC (403 learner -> 200 instructor)
    const learnerVerify = await fetch(`${baseUrl}/api/v1/environment/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-doc19-learner' },
    });
    assert.equal(learnerVerify.status, 403);

    const instVerify = await fetch(`${baseUrl}/api/v1/environment/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-doc19-inst' },
    });
    assert.equal(instVerify.status, 200);
    const verifyJson = (await instVerify.json()) as {
      data: { preflight: EnvironmentPreflightReport };
    };
    assert.equal(verifyJson.data.preflight.overallPassed, true);
    assert.equal(verifyJson.data.preflight.steps.length, 5);
    assert.ok(verifyJson.data.preflight.steps.every((s) => s.passed));

    // 4. OpenAPI 3.1.0 visibility
    const specPublic = (await (await fetch(`${baseUrl}/api/v1/openapi.json`)).json()) as {
      paths: Record<string, unknown>;
    };
    assert.ok(specPublic.paths['/environment/runbook']);
    assert.ok(specPublic.paths['/environment/status']);
    assert.equal(specPublic.paths['/environment/verify'], undefined);

    const specAdmin = (await (
      await fetch(`${baseUrl}/api/v1/openapi.json?scope=all`, {
        headers: { Authorization: 'Bearer tok-doc19-inst' },
      })
    ).json()) as { paths: Record<string, unknown> };
    assert.ok(specAdmin.paths['/environment/verify']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await cleanupEnvironmentTestData();
  }
});

test('Doc19 Frontend EnvironmentRunbookPanel SSR Completeness Across Tabs & States', () => {
  const htmlMilestones = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EnvironmentRunbookPanel, { initialTab: 'milestones' })
    )
  );
  assert.ok(htmlMilestones.includes('Development Environment Setup, Local Infrastructure'));
  assert.ok(htmlMilestones.includes('Operating System'));
  assert.ok(htmlMilestones.includes('Isolated Execution Worker'));

  const htmlSetup = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EnvironmentRunbookPanel, { initialTab: 'setup_worker' })
    )
  );
  assert.ok(htmlSetup.includes('First Working Session Setup Tasks'));
  assert.ok(htmlSetup.includes('Minimum Security'));
  assert.ok(htmlSetup.includes('12-Point Environment Setup Acceptance Criteria'));

  const htmlTroubleshooting = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EnvironmentRunbookPanel, { initialTab: 'troubleshooting_staging' })
    )
  );
  assert.ok(htmlTroubleshooting.includes('TRB-01'));
  assert.ok(htmlTroubleshooting.includes('PyTorch or NumPy import failure inside worker'));
  assert.ok(htmlTroubleshooting.includes('First Staging Deployment Pipeline'));
  assert.ok(htmlTroubleshooting.includes('Pre-Production Verification Checklist'));

  const htmlLoading = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EnvironmentRunbookPanel, { simulatedState: 'loading' })
    )
  );
  assert.ok(htmlLoading.includes('Probing Development Environment'));

  const htmlError = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EnvironmentRunbookPanel, { simulatedState: 'error' })
    )
  );
  assert.ok(htmlError.includes('Live Environment Probe Unavailable'));

  const htmlRestricted = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EnvironmentRunbookPanel, { simulatedState: 'restricted' })
    )
  );
  assert.ok(htmlRestricted.includes('Audited Environment Preflight Restricted'));
});

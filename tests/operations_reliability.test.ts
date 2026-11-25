import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { inArray } from 'drizzle-orm';
import { createBackendApp } from '../src/backend/app';
import { observability } from '../src/backend/core/observability';
import {
  redactLogPayload,
  resolveDeploymentEnvironment,
  validateRuntimeEnvironment,
} from '../src/backend/core/runtimeConfig';
import { ExecutionJobManager } from '../src/backend/execution/jobManager';
import {
  DEPLOYMENT_ARCHITECTURE_OVERVIEW,
  evaluateOperationalAlerts,
  getLivenessProbe,
  getReadinessProbe,
} from '../src/backend/modules/operations';
import { db, isDatabaseConfigured } from '../src/db/index';
import {
  auditEvents,
  domainEventsOutbox,
  executionJobs,
  userSessions,
  users,
} from '../src/db/schema';
import { AuthProvider } from '../src/contexts/AuthContext';
import { OperationsReliabilityPanel } from '../src/components/OperationsReliabilityPanel';

const execFileAsync = promisify(execFile);
const OPS_TEST_UIDS = ['uid-doc16-learner', 'uid-doc16-inst'];

async function cleanupOperationsTestData() {
  if (!isDatabaseConfigured()) return;
  const userRows = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.uid, OPS_TEST_UIDS));
  const ids = userRows.map((r) => r.id);
  if (ids.length > 0) {
    await db.delete(executionJobs).where(inArray(executionJobs.userId, ids));
    await db.delete(auditEvents).where(inArray(auditEvents.userId, ids));
    await db.delete(domainEventsOutbox).where(inArray(domainEventsOutbox.actorUserId, ids));
    await db.delete(userSessions).where(inArray(userSessions.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
}

test('Doc16 §7 Multi-Environment Validation & §13.5 Log Secret Redaction', () => {
  assert.equal(resolveDeploymentEnvironment({ APP_ENV: 'production' }), 'production');
  assert.equal(resolveDeploymentEnvironment({ APP_ENV: 'staging' }), 'staging');
  assert.equal(resolveDeploymentEnvironment({ NODE_ENV: 'test' }), 'testing');
  assert.equal(resolveDeploymentEnvironment({}), 'development');

  // Strict production mode MUST reject missing DB credentials without leaking secrets
  const badProd = validateRuntimeEnvironment({
    APP_ENV: 'production',
    PORT: '3000',
  });
  assert.equal(badProd.valid, false);
  assert.ok(badProd.missingCritical.some((k) => k.includes('SQL_HOST')));
  assert.ok(badProd.missingCritical.includes('SQL_PASSWORD'));

  const secretPass = 'SuperSecretProdDbPassword99!';
  const goodProd = validateRuntimeEnvironment({
    APP_ENV: 'production',
    PORT: '3000',
    SQL_HOST: '10.0.0.5',
    SQL_USER: 'nna_prod',
    SQL_DB_NAME: 'nna_academy_prod',
    SQL_PASSWORD: secretPass,
    GEMINI_API_KEY: 'AIzaSyFakeSecretValueForTesting123456',
    OBJECT_STORE_DIR: '/var/lib/nna/objects',
    EXECUTION_WORKER_CONCURRENCY: '3',
    EXECUTION_JOB_TIMEOUT_SECONDS: '10',
  });
  assert.equal(goodProd.valid, true);
  assert.equal(goodProd.missingCritical.length, 0);
  const serializedGood = JSON.stringify(goodProd);
  assert.ok(!serializedGood.includes(secretPass));
  assert.ok(!serializedGood.includes('AIzaSyFakeSecretValue'));

  const redacted = redactLogPayload({
    password: 'my-password',
    apiKey: 'secret-key',
    nested: {
      authorizationHeader: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
      requestSummary: 'GET /api Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
      dsn: 'postgresql://user:pass@localhost:5432/nna',
      googleKey: 'AIzaSyExampleKeyValue1234567890abcd',
      safeField: 'hello-world',
    },
  });
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.apiKey, '[REDACTED]');
  const nested = redacted.nested as Record<string, unknown>;
  assert.equal(nested.authorizationHeader, '[REDACTED]');
  assert.equal(nested.requestSummary, 'GET /api Bearer [REDACTED]');
  assert.equal(nested.dsn, '[REDACTED]');
  assert.equal(nested.googleKey, '[REDACTED_API_KEY]');
  assert.equal(nested.safeField, 'hello-world');

  const logEntry = observability.logStructured('info', 'ops.redaction.test', {
    token: 'tok-sensitive-123',
    correlationId: 'corr-16-test',
  });
  assert.equal(logEntry.context.token, '[REDACTED]');
  assert.equal(logEntry.context.correlationId, 'corr-16-test');
});

test('Doc16 §12 & §14 Liveness vs Readiness (503 on Critical Dependency Failure) and Alert Evaluation', async () => {
  const mgr = new ExecutionJobManager();
  const live = getLivenessProbe();
  assert.equal(live.ok, true);
  assert.equal(live.status, 'ALIVE');

  const dbDownReadiness = await getReadinessProbe(mgr, { forceDbFailure: true });
  assert.equal(dbDownReadiness.httpStatus, 503);
  assert.equal(dbDownReadiness.ok, false);
  assert.equal(dbDownReadiness.status, 'NOT_READY');

  const storeDownReadiness = await getReadinessProbe(mgr, { forceObjectStoreFailure: true });
  assert.equal(storeDownReadiness.httpStatus, 503);
  assert.equal(storeDownReadiness.status, 'NOT_READY');

  const alerts = evaluateOperationalAlerts({
    dependencies: dbDownReadiness.dependencies,
    totalRequests: 20,
    totalServerErrors: 4, // 20% > 5% threshold
    p95LatencyMs: 2100, // > 1500ms threshold
    queueDepth: 6, // >= 5 threshold
    jobsCompleted: 3,
    jobsFailed: 2,
    jobsTimedOut: 1, // 50% >= 25% threshold
  });

  const ruleIds = new Set(alerts.map((a) => a.ruleId));
  assert.ok(ruleIds.has('ALT-CRIT-01'));
  assert.ok(ruleIds.has('ALT-CRIT-04'));
  assert.ok(ruleIds.has('ALT-WARN-01'));
  assert.ok(ruleIds.has('ALT-WARN-02'));
  assert.ok(ruleIds.has('ALT-WARN-04'));
});

test('Doc16 §11-§15 Live Health Probes, RBAC Operations Telemetry, Smoke Verification & OpenAPI Endpoints', async () => {
  const tokenMap = new Map<
    string,
    { uid: string; email: string; name: string; role: 'learner' | 'instructor' }
  >([
    [
      'tok-doc16-learner',
      {
        uid: 'uid-doc16-learner',
        email: 'doc16-learner@academy.local',
        name: 'Doc16 Learner',
        role: 'learner',
      },
    ],
    [
      'tok-doc16-inst',
      {
        uid: 'uid-doc16-inst',
        email: 'doc16-inst@academy.local',
        name: 'Doc16 Instructor',
        role: 'instructor',
      },
    ],
  ]);

  const app = createBackendApp({
    tokenVerifier: async (token) => {
      const claim = tokenMap.get(token);
      if (!claim) throw new Error('Invalid test token');
      return claim;
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 3000}`;

  try {
    // 1. Root & v1 liveness & readiness probes
    const liveRes = await fetch(`${baseUrl}/health/live`);
    assert.equal(liveRes.status, 200);
    const liveJson = (await liveRes.json()) as { ok: boolean; status: string };
    assert.equal(liveJson.ok, true);
    assert.equal(liveJson.status, 'ALIVE');

    const readyRes = await fetch(`${baseUrl}/health/ready`);
    assert.equal(readyRes.status, 200);
    const readyJson = (await readyRes.json()) as {
      ok: boolean;
      status: string;
      dependencies: Array<{ id: string }>;
    };
    assert.equal(readyJson.ok, true);
    assert.ok(readyJson.dependencies.some((d) => d.id === 'postgresql'));
    assert.ok(readyJson.dependencies.some((d) => d.id === 'object_storage'));

    // 2. Public deployment architecture endpoint
    const archRes = await fetch(`${baseUrl}/api/v1/operations/architecture`);
    assert.equal(archRes.status, 200);
    const archBody = (await archRes.json()) as {
      data: { architecture: typeof DEPLOYMENT_ARCHITECTURE_OVERVIEW };
    };
    assert.equal(archBody.data.architecture.environments.length, 4);
    assert.equal(archBody.data.architecture.scalingStages.length, 5);
    assert.ok(archBody.data.architecture.alertRules.length >= 8);
    assert.ok(archBody.data.architecture.runbooks.length >= 5);

    // 3. Telemetry RBAC check: 401 anon -> 403 learner -> 200 instructor
    const anonTel = await fetch(`${baseUrl}/api/v1/operations/telemetry`);
    assert.equal(anonTel.status, 401);

    const learnerTel = await fetch(`${baseUrl}/api/v1/operations/telemetry`, {
      headers: { Authorization: 'Bearer tok-doc16-learner' },
    });
    assert.equal(learnerTel.status, 403);

    const instTel = await fetch(`${baseUrl}/api/v1/operations/telemetry`, {
      headers: { Authorization: 'Bearer tok-doc16-inst' },
    });
    assert.equal(instTel.status, 200);
    const telText = await instTel.text();
    const telBody = JSON.parse(telText) as {
      data: {
        telemetry: {
          livenessStatus: string;
          slos: unknown[];
          resourceAccounting: { costDrivers: unknown[] };
        };
      };
    };
    assert.equal(telBody.data.telemetry.livenessStatus, 'ALIVE');
    assert.ok(telBody.data.telemetry.slos.length >= 3);
    assert.ok(telBody.data.telemetry.resourceAccounting.costDrivers.length >= 4);
    if (process.env.SQL_PASSWORD) {
      assert.ok(!telText.includes(process.env.SQL_PASSWORD));
    }

    // 4. Smoke verification RBAC + real execution check
    const learnerSmoke = await fetch(`${baseUrl}/api/v1/operations/smoke-check`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-doc16-learner' },
    });
    assert.equal(learnerSmoke.status, 403);

    const instSmoke = await fetch(`${baseUrl}/api/v1/operations/smoke-check`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-doc16-inst' },
    });
    assert.equal(instSmoke.status, 200);
    const smokeJson = (await instSmoke.json()) as {
      data: {
        smokeReport: {
          overallPassed: boolean;
          steps: Array<{ id: string; passed: boolean }>;
        };
      };
    };
    assert.equal(smokeJson.data.smokeReport.overallPassed, true);
    assert.equal(smokeJson.data.smokeReport.steps.length, 5);
    assert.ok(smokeJson.data.smokeReport.steps.every((s) => s.passed));

    // 5. OpenAPI checks
    const specPublic = (await (await fetch(`${baseUrl}/api/v1/openapi.json`)).json()) as {
      paths: Record<string, unknown>;
    };
    assert.ok(specPublic.paths['/health/live']);
    assert.ok(specPublic.paths['/health/ready']);
    assert.ok(specPublic.paths['/operations/architecture']);
    assert.equal(specPublic.paths['/operations/telemetry'], undefined);

    const specAdmin = (await (
      await fetch(`${baseUrl}/api/v1/openapi.json?scope=all`, {
        headers: { Authorization: 'Bearer tok-doc16-inst' },
      })
    ).json()) as { paths: Record<string, unknown> };
    assert.ok(specAdmin.paths['/operations/telemetry']);
    assert.ok(specAdmin.paths['/operations/smoke-check']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await cleanupOperationsTestData();
  }
});

test('Doc16 §16-§22 IaC Artifacts, Zero Hardcoded Secrets & Backup/Restoration DR Script', async () => {
  const requiredPaths = [
    'infrastructure/docker/app/Dockerfile',
    'infrastructure/docker/worker/Dockerfile',
    'infrastructure/compose/development.yml',
    'infrastructure/compose/testing.yml',
    'infrastructure/compose/staging.yml',
    'infrastructure/deployment/staging/config.json',
    'infrastructure/deployment/production/config.json',
    'infrastructure/monitoring/alerts/alerts-rules.json',
    'infrastructure/scripts/smoke-test.mjs',
    'infrastructure/scripts/backup-and-restore-verify.mjs',
    'infrastructure/runbooks/deployment.md',
    'infrastructure/runbooks/rollback.md',
    'infrastructure/runbooks/database-recovery.md',
    'infrastructure/runbooks/worker-recovery.md',
    'infrastructure/runbooks/incident-response.md',
    '.github/workflows/cd-staging-and-smoke.yml',
  ];

  for (const rel of requiredPaths) {
    const abs = path.resolve(process.cwd(), rel);
    assert.ok(fs.existsSync(abs), `Missing required Document 16 artifact: ${rel}`);
    const content = fs.readFileSync(abs, 'utf-8');
    assert.ok(!/AIza[0-9A-Za-z\-_]{20,}/.test(content), `Potential API key leak in ${rel}`);
    assert.ok(
      !/postgres(?:ql)?:\/\/[^$\s'"]+:[^$\s'"]+@/.test(content),
      `Potential hardcoded DB URI in ${rel}`
    );
  }

  // Execute real DR verification script
  const { stdout } = await execFileAsync(process.execPath, [
    path.resolve(process.cwd(), 'infrastructure/scripts/backup-and-restore-verify.mjs'),
  ]);
  const drResult = JSON.parse(stdout.trim()) as {
    ok: boolean;
    rpoDataLossBytes: number;
    verifiedConfigsCount: number;
  };
  assert.equal(drResult.ok, true);
  assert.equal(drResult.rpoDataLossBytes, 0);
  assert.ok(drResult.verifiedConfigsCount >= 3);
});

test('Doc16 §15 Frontend OperationsReliabilityPanel SSR Completeness Across Tabs & States', () => {
  const htmlTelemetry = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(OperationsReliabilityPanel, { initialTab: 'telemetry' })
    )
  );
  assert.ok(htmlTelemetry.includes('Infrastructure, Monitoring'));
  assert.ok(htmlTelemetry.includes('Health, SLIs'));

  const htmlLoading = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(OperationsReliabilityPanel, { simulatedState: 'loading' })
    )
  );
  assert.ok(htmlLoading.includes('Probing Live Service Dependencies'));

  const htmlError = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(OperationsReliabilityPanel, { simulatedState: 'error' })
    )
  );
  assert.ok(htmlError.includes('Operations Telemetry Probe Unreachable'));

  const htmlRestricted = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(OperationsReliabilityPanel, { simulatedState: 'restricted' })
    )
  );
  assert.ok(htmlRestricted.includes('Restricted Operational Controls'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { inArray } from 'drizzle-orm';
import { createBackendApp } from '../src/backend/app';
import {
  ARCHITECTURE_MATURITY_STAGES,
  COMPATIBILITY_GOVERNANCE_RULES,
  FINAL_GOVERNANCE_RULES_12,
  FIVE_CONNECTED_OUTCOMES,
  GOVERNANCE_ARTIFACTS_12,
  GOVERNANCE_DECISION_CATEGORIES,
  GOVERNANCE_REVIEW_CADENCE,
  INCIDENT_SEVERITIES,
  LONG_TERM_EVOLUTION_PHASES,
  PRODUCT_GOVERNANCE_PRINCIPLES,
  PRODUCT_SUCCESS_METRICS,
  RELEASE_ACCEPTANCE_GATES_10,
  RELEASE_CHANNELS,
  RELEASE_LIFECYCLE_12_STEPS,
  TECHNICAL_DEBT_CATEGORIES,
  TECHNICAL_DEBT_REGISTER,
  computeTechnicalDebtPriority,
  evaluateDocument20ReleaseReadiness,
  evaluateFeatureProposal,
  getDocument20GovernanceOverview,
} from '../src/engine/productGovernance';
import { db, isDatabaseConfigured } from '../src/db/index';
import {
  auditEvents,
  domainEventsOutbox,
  userSessions,
  users,
} from '../src/db/schema';
import { AuthProvider } from '../src/contexts/AuthContext';
import { ProductGovernancePanel } from '../src/components/ProductGovernancePanel';
import {
  FeatureProposalEvaluationReport,
  LiveProductGovernanceReport,
  ReleaseApprovalVerificationReport,
} from '../src/types/academy';

const GOV_TEST_UIDS = ['uid-doc20-learner', 'uid-doc20-inst'];

async function cleanupGovernanceTestData() {
  if (!isDatabaseConfigured()) return;
  const userRows = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.uid, GOV_TEST_UIDS));
  const ids = userRows.map((r) => r.id);
  if (ids.length > 0) {
    await db.delete(auditEvents).where(inArray(auditEvents.userId, ids));
    await db.delete(domainEventsOutbox).where(inArray(domainEventsOutbox.actorUserId, ids));
    await db.delete(userSessions).where(inArray(userSessions.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
}

test('Doc20 Structural Product Governance & Strategy Completeness (§2–§19)', () => {
  const overview = getDocument20GovernanceOverview();

  assert.equal(overview.version, '1.0');
  assert.equal(overview.currentSemver, '0.20.0');
  assert.equal(PRODUCT_GOVERNANCE_PRINCIPLES.length, 5);
  assert.equal(GOVERNANCE_DECISION_CATEGORIES.length, 5);
  assert.equal(overview.adrRequiredSections.length, 11);
  assert.equal(RELEASE_CHANNELS.length, 4);
  assert.equal(RELEASE_LIFECYCLE_12_STEPS.length, 12);
  assert.equal(RELEASE_ACCEPTANCE_GATES_10.length, 10);
  assert.equal(INCIDENT_SEVERITIES.length, 4);
  assert.equal(ARCHITECTURE_MATURITY_STAGES.length, 5);
  assert.equal(overview.architectureTriggers.length, 6);
  assert.equal(COMPATIBILITY_GOVERNANCE_RULES.length, 4);
  assert.equal(TECHNICAL_DEBT_CATEGORIES.length, 8);
  assert.ok(TECHNICAL_DEBT_REGISTER.length >= 5);
  assert.equal(PRODUCT_SUCCESS_METRICS.length, 5);
  assert.equal(GOVERNANCE_REVIEW_CADENCE.length, 8);
  assert.equal(GOVERNANCE_ARTIFACTS_12.length, 12);
  assert.equal(LONG_TERM_EVOLUTION_PHASES.length, 5);
  assert.equal(FINAL_GOVERNANCE_RULES_12.length, 12);
  assert.equal(FIVE_CONNECTED_OUTCOMES.length, 5);
});

test('Doc20 Technical Debt Priority Scoring & Feature Proposal Gate (§8.3, §9.2–§9.3)', () => {
  assert.equal(computeTechnicalDebtPriority(4, 4, 3), 48);
  assert.equal(computeTechnicalDebtPriority(10, 0, 2), 10); // Clamped to [1..5] => 5 * 1 * 2 = 10

  // Approved proposal
  const approved = evaluateFeatureProposal({
    title: 'Multi-seed ablation variance reporter',
    category: 'Research',
    priority: 'P1',
    hasObservableUserProblem: true,
    hasSupportingEvidence: true,
    duplicatesExistingCapability: false,
    complexityProportional: true,
    securityControllable: true,
    mathematicallyOrEmpiricallyVerifiable: true,
    supportsCoreLifecycle: true,
    rollbackPlanDefined: true,
    estimatedMaintenanceCost: 'low',
  });
  assert.equal(approved.decision, 'APPROVED_FOR_BACKLOG');
  assert.equal(approved.scoreOutOf9, 9);
  assert.equal(approved.triggeredRejectionReasons.length, 0);

  // Redesign required when rollback plan missing
  const redesign = evaluateFeatureProposal({
    title: 'Custom kernel timing display',
    category: 'Architecture',
    priority: 'P2',
    hasObservableUserProblem: true,
    hasSupportingEvidence: true,
    duplicatesExistingCapability: false,
    complexityProportional: true,
    securityControllable: true,
    mathematicallyOrEmpiricallyVerifiable: true,
    supportsCoreLifecycle: true,
    rollbackPlanDefined: false,
    estimatedMaintenanceCost: 'medium',
  });
  assert.equal(redesign.decision, 'REDESIGN_REQUIRED');
  assert.ok(redesign.requiredReviews.some((r) => r.includes('ADR')));

  // Rejected when security is uncontrollable or duplicates functionality
  const rejected = evaluateFeatureProposal({
    title: 'Unrestricted raw shell console',
    category: 'Security',
    priority: 'P3',
    hasObservableUserProblem: false,
    hasSupportingEvidence: false,
    duplicatesExistingCapability: true,
    complexityProportional: false,
    securityControllable: false,
    mathematicallyOrEmpiricallyVerifiable: false,
    supportsCoreLifecycle: false,
    rollbackPlanDefined: false,
    estimatedMaintenanceCost: 'high',
  });
  assert.equal(rejected.decision, 'REJECTED');
  assert.equal(rejected.scoreOutOf9, 0);
  assert.equal(rejected.triggeredRejectionReasons.length, 6);
});

test('Doc20 Release Acceptance Gate Honesty & Non-Waivable Failure Enforcement (§4.4)', () => {
  // 1. Development host without Docker -> CONDITIONAL_MVP
  const devEval = evaluateDocument20ReleaseReadiness({
    environmentName: 'development',
    environmentValid: true,
    databaseConnected: true,
    schemaTablesCount: 68,
    objectStorageVerified: true,
    curriculumValid: true,
    curriculumLessonsCount: 17,
    mathChecksPassed: 4,
    mathChecksTotal: 4,
    pythonAvailable: true,
    dockerAvailable: false,
    gpuAvailable: false,
    totalServerErrors: 0,
    p95LatencyMs: 30,
    queuedJobsCount: 0,
    totalJobsCompleted: 5,
    securityUnresolvedCritical: 0,
  });
  assert.equal(devEval.activeChannel, 'Development');
  assert.equal(devEval.overallReleasePosture, 'CONDITIONAL_MVP');

  // 2. Unresolved critical security finding OR math check failure -> BLOCKED
  const secBlocked = evaluateDocument20ReleaseReadiness({
    environmentName: 'production',
    environmentValid: true,
    databaseConnected: true,
    schemaTablesCount: 68,
    objectStorageVerified: true,
    curriculumValid: true,
    curriculumLessonsCount: 17,
    mathChecksPassed: 3,
    mathChecksTotal: 4,
    pythonAvailable: true,
    dockerAvailable: true,
    gpuAvailable: false,
    totalServerErrors: 0,
    p95LatencyMs: 30,
    queuedJobsCount: 0,
    totalJobsCompleted: 5,
    securityUnresolvedCritical: 1,
  });
  assert.equal(secBlocked.activeChannel, 'Stable');
  assert.equal(secBlocked.overallReleasePosture, 'BLOCKED');
  const secGate = secBlocked.acceptanceGates.find((g) => g.id === 'GATE-SEC');
  const mathGate = secBlocked.acceptanceGates.find((g) => g.id === 'GATE-MATH');
  assert.equal(secGate?.status, 'FAIL');
  assert.equal(secGate?.waivableForCritical, false);
  assert.equal(mathGate?.status, 'FAIL');

  // 3. Full production readiness -> RELEASE_READY
  const prodReady = evaluateDocument20ReleaseReadiness({
    environmentName: 'production',
    environmentValid: true,
    databaseConnected: true,
    schemaTablesCount: 68,
    objectStorageVerified: true,
    curriculumValid: true,
    curriculumLessonsCount: 17,
    mathChecksPassed: 4,
    mathChecksTotal: 4,
    pythonAvailable: true,
    dockerAvailable: true,
    gpuAvailable: false,
    totalServerErrors: 0,
    p95LatencyMs: 42,
    queuedJobsCount: 0,
    totalJobsCompleted: 12,
    securityUnresolvedCritical: 0,
  });
  assert.equal(prodReady.overallReleasePosture, 'RELEASE_READY');
  assert.ok(prodReady.acceptanceGates.every((g) => g.status === 'PASS'));
});

test('Doc20 Live Governance Endpoints (/overview, /status, /evaluate-feature, /release-verify), RBAC & OpenAPI', async () => {
  const tokenMap = new Map<
    string,
    { uid: string; email: string; name: string; role: 'learner' | 'instructor' }
  >([
    [
      'tok-doc20-learner',
      {
        uid: 'uid-doc20-learner',
        email: 'doc20-learner@academy.local',
        name: 'Doc20 Learner',
        role: 'learner',
      },
    ],
    [
      'tok-doc20-inst',
      {
        uid: 'uid-doc20-inst',
        email: 'doc20-inst@academy.local',
        name: 'Doc20 Instructor',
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
    // 1. Public overview
    const ovRes = await fetch(`${baseUrl}/api/v1/governance/overview`);
    assert.equal(ovRes.status, 200);
    const ovJson = (await ovRes.json()) as {
      data: { overview: ReturnType<typeof getDocument20GovernanceOverview> };
    };
    assert.equal(ovJson.data.overview.releaseAcceptanceGates10.length, 10);
    assert.equal(ovJson.data.overview.finalGovernanceRules12.length, 12);

    // 2. Auth-required status (401 unauth -> 200 learner)
    const unauthStatus = await fetch(`${baseUrl}/api/v1/governance/status`);
    assert.equal(unauthStatus.status, 401);

    const statusRes = await fetch(`${baseUrl}/api/v1/governance/status`, {
      headers: { Authorization: 'Bearer tok-doc20-learner' },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      data: { status: LiveProductGovernanceReport };
    };
    assert.equal(statusJson.data.status.acceptanceGates.length, 10);
    assert.equal(statusJson.data.status.evolutionTriggers.length, 6);
    assert.equal(statusJson.data.status.measuredDbMetrics.databaseConnected, true);
    assert.ok(statusJson.data.status.measuredDbMetrics.schemaTablesCount >= 68);

    // 3. Authenticated feature evaluation gate
    const evalRes = await fetch(`${baseUrl}/api/v1/governance/evaluate-feature`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-doc20-learner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Gradient magnitude histogram debugger',
        category: 'Product',
        priority: 'P1',
        hasObservableUserProblem: true,
        hasSupportingEvidence: true,
        duplicatesExistingCapability: false,
        complexityProportional: true,
        securityControllable: true,
        mathematicallyOrEmpiricallyVerifiable: true,
        supportsCoreLifecycle: true,
        rollbackPlanDefined: true,
        estimatedMaintenanceCost: 'low',
      }),
    });
    assert.equal(evalRes.status, 200);
    const evalJson = (await evalRes.json()) as {
      data: { evaluation: FeatureProposalEvaluationReport };
    };
    assert.equal(evalJson.data.evaluation.decision, 'APPROVED_FOR_BACKLOG');

    // 4. Release verification RBAC (403 learner -> 200 instructor)
    const learnerRelease = await fetch(`${baseUrl}/api/v1/governance/release-verify`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-doc20-learner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ targetChannel: 'Beta' }),
    });
    assert.equal(learnerRelease.status, 403);

    const instDevVerify = await fetch(`${baseUrl}/api/v1/governance/release-verify`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-doc20-inst',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ targetChannel: 'Development' }),
    });
    assert.equal(instDevVerify.status, 200);
    const devVerifyJson = (await instDevVerify.json()) as {
      data: { verification: ReleaseApprovalVerificationReport };
    };
    assert.equal(devVerifyJson.data.verification.approved, true);
    assert.equal(devVerifyJson.data.verification.gatesTotalCount, 10);

    // Attempting Stable promotion outside production MUST report approved: false honestly
    const instStableVerify = await fetch(`${baseUrl}/api/v1/governance/release-verify`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-doc20-inst',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ targetChannel: 'Stable' }),
    });
    assert.equal(instStableVerify.status, 200);
    const stableVerifyJson = (await instStableVerify.json()) as {
      data: { verification: ReleaseApprovalVerificationReport };
    };
    if (process.env.APP_ENV !== 'production') {
      assert.equal(stableVerifyJson.data.verification.approved, false);
      assert.ok(stableVerifyJson.data.verification.blockingReasons.length >= 1);
    }

    // 5. OpenAPI 3.1.0 visibility
    const specPublic = (await (await fetch(`${baseUrl}/api/v1/openapi.json`)).json()) as {
      paths: Record<string, unknown>;
    };
    assert.ok(specPublic.paths['/governance/overview']);
    assert.ok(specPublic.paths['/governance/status']);
    assert.ok(specPublic.paths['/governance/evaluate-feature']);
    assert.equal(specPublic.paths['/governance/release-verify'], undefined);

    const specAdmin = (await (
      await fetch(`${baseUrl}/api/v1/openapi.json?scope=all`, {
        headers: { Authorization: 'Bearer tok-doc20-inst' },
      })
    ).json()) as { paths: Record<string, unknown> };
    assert.ok(specAdmin.paths['/governance/release-verify']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await cleanupGovernanceTestData();
  }
});

test('Doc20 Frontend ProductGovernancePanel SSR Completeness Across Tabs & States', () => {
  const htmlGates = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(ProductGovernancePanel, { initialTab: 'release_gates' })
    )
  );
  assert.ok(htmlGates.includes('Release Management, Product Governance'));
  assert.ok(htmlGates.includes('Evidence-Based Architecture Change Triggers'));
  assert.ok(htmlGates.includes('Release Channels'));

  const htmlDebt = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(ProductGovernancePanel, { initialTab: 'debt_roadmap' })
    )
  );
  assert.ok(htmlDebt.includes('TD-001'));
  assert.ok(htmlDebt.includes('Feature Proposal Evaluation Gate'));
  assert.ok(htmlDebt.includes('Architecture Maturity Stages'));

  const htmlRules = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(ProductGovernancePanel, { initialTab: 'compatibility_rules' })
    )
  );
  assert.ok(htmlRules.includes('Evidence over assumptions'));
  assert.ok(htmlRules.includes('API, Schema, Model'));
  assert.ok(htmlRules.includes('12 Mandatory Final Governance Rules'));

  const htmlLoading = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(ProductGovernancePanel, { simulatedState: 'loading' })
    )
  );
  assert.ok(htmlLoading.includes('Evaluating Release Acceptance Gates'));

  const htmlError = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(ProductGovernancePanel, { simulatedState: 'error' })
    )
  );
  assert.ok(htmlError.includes('Live Product Governance Probe Unavailable'));

  const htmlRestricted = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(ProductGovernancePanel, { simulatedState: 'restricted' })
    )
  );
  assert.ok(htmlRestricted.includes('Audited Release Gate Approval Restricted'));
});

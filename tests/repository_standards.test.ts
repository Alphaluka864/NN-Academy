import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { inArray } from 'drizzle-orm';
import { createBackendApp } from '../src/backend/app';
import {
  AI_AGENT_GOVERNANCE,
  ARCHITECTURAL_BOUNDARY_RULES,
  DEVELOPMENT_PHASES_SPEC,
  ENGINEERING_DEFINITION_OF_DONE,
  FINAL_ENGINEERING_PRINCIPLES,
  GIT_WORKFLOW_STANDARDS,
  INITIAL_REPO_ACCEPTANCE_CRITERIA,
  NAMING_CONVENTIONS,
  REPOSITORY_DIRECTORY_OWNERSHIP,
  getDocument18StandardsOverview,
  inspectSourceFileBoundaries,
} from '../src/engine/repositoryStandards';
import { db, isDatabaseConfigured } from '../src/db/index';
import {
  auditEvents,
  domainEventsOutbox,
  userSessions,
  users,
} from '../src/db/schema';
import { AuthProvider } from '../src/contexts/AuthContext';
import { EngineeringStandardsPanel } from '../src/components/EngineeringStandardsPanel';
import { RepositoryStandardsAuditReport } from '../src/types/academy';

const STANDARDS_TEST_UIDS = ['uid-doc18-learner', 'uid-doc18-inst'];

async function cleanupStandardsTestData() {
  if (!isDatabaseConfigured()) return;
  const userRows = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.uid, STANDARDS_TEST_UIDS));
  const ids = userRows.map((r) => r.id);
  if (ids.length > 0) {
    await db.delete(auditEvents).where(inArray(auditEvents.userId, ids));
    await db.delete(domainEventsOutbox).where(inArray(domainEventsOutbox.actorUserId, ids));
    await db.delete(userSessions).where(inArray(userSessions.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
}

test('Doc18 §2-§22 Structural Specification Completeness', () => {
  const overview = getDocument18StandardsOverview();

  assert.equal(overview.version, '1.0');
  assert.equal(REPOSITORY_DIRECTORY_OWNERSHIP.length, 11);
  assert.ok(ARCHITECTURAL_BOUNDARY_RULES.length >= 6);
  assert.equal(NAMING_CONVENTIONS.length, 7);
  assert.ok(GIT_WORKFLOW_STANDARDS.branchTypes.length >= 5);
  assert.ok(GIT_WORKFLOW_STANDARDS.commitExamples.length >= 5);
  assert.ok(AI_AGENT_GOVERNANCE.requiredBeforeChange.length >= 6);
  assert.ok(AI_AGENT_GOVERNANCE.requiredAfterChange.length >= 5);
  assert.ok(AI_AGENT_GOVERNANCE.prohibitedBehaviors.length >= 7);
  assert.equal(ENGINEERING_DEFINITION_OF_DONE.length, 14);
  assert.equal(DEVELOPMENT_PHASES_SPEC.length, 7);
  assert.equal(INITIAL_REPO_ACCEPTANCE_CRITERIA.length, 12);
  assert.equal(FINAL_ENGINEERING_PRINCIPLES.length, 10);
});

test('Doc18 §2.3, §4.3 & §5.3 Boundary & Hygiene Scanner Catches Synthetic Violations Without False Positives', () => {
  const feDbFindings = inspectSourceFileBoundaries(
    'src/components/BadView.tsx',
    "import { db } from '../db/index';\nexport const x = db;"
  );
  assert.equal(feDbFindings.some((f) => f.ruleId === 'BND-FE-NO-DB' && f.severity === 'CRITICAL'), true);

  const feBackendFindings = inspectSourceFileBoundaries(
    'src/components/BadExec.tsx',
    "import { listModels } from '../backend/modules/engineering';\nexport const m = listModels;"
  );
  assert.equal(
    feBackendFindings.some((f) => f.ruleId === 'BND-FE-NO-BACKEND' && f.severity === 'CRITICAL'),
    true
  );

  const feNodeFindings = inspectSourceFileBoundaries(
    'src/components/BadFs.tsx',
    "import fs from 'fs/promises';\nexport const f = fs;"
  );
  assert.equal(
    feNodeFindings.some((f) => f.ruleId === 'BND-FE-NO-NODE-EXEC' && f.severity === 'CRITICAL'),
    true
  );

  const enginePureFindings = inspectSourceFileBoundaries(
    'src/engine/badMath.ts',
    "import express from 'express';\nimport React from 'react';\nexport const a = [express, React];"
  );
  assert.equal(
    enginePureFindings.filter((f) => f.ruleId === 'BND-ENG-PURE' && f.severity === 'CRITICAL').length,
    2
  );

  const moduleHttpFindings = inspectSourceFileBoundaries(
    'src/backend/modules/badModule.ts',
    "import { Request, Response } from 'express';\nexport function h(_r: Request, _s: Response) {}"
  );
  assert.equal(
    moduleHttpFindings.some((f) => f.ruleId === 'BND-MOD-NO-HTTP-COUPLING' && f.severity === 'CRITICAL'),
    true
  );

  const xssFindings = inspectSourceFileBoundaries(
    'src/components/BadHtml.tsx',
    'export function BadHtml() { return <div dangerouslySetInnerHTML={{ __html: "hi" }} />; }'
  );
  assert.equal(
    xssFindings.some((f) => f.ruleId === 'SEC-NO-DANGEROUS-HTML' && f.severity === 'CRITICAL'),
    true
  );

  const syntheticSecret = 'AIza' + 'SyD_SyntheticTestSecretPattern99999';
  const secretFindings = inspectSourceFileBoundaries(
    'src/engine/badSecret.ts',
    `const key = "${syntheticSecret}";\nexport default key;`
  );
  const secMatch = secretFindings.find((f) => f.ruleId === 'SEC-NO-HARDCODED-SECRET');
  assert.ok(secMatch);
  assert.equal(secMatch.severity, 'CRITICAL');
  assert.equal(secMatch.snippet, '[REDACTED POTENTIAL SECRET LINE]');

  const anyFindings = inspectSourceFileBoundaries(
    'src/engine/badAny.ts',
    'export function parse(v: any) { return v as any; }'
  );
  assert.equal(anyFindings.filter((f) => f.ruleId === 'TS-STRICT-NO-ANY').length, 1);

  // Prose strings & comments describing checks must NOT produce false positives
  const safeProseFindings = inspectSourceFileBoundaries(
    'src/engine/docProse.ts',
    '// never use dangerouslySetInnerHTML or : any\nexport const rule = "No dangerouslySetInnerHTML and no : any allowed";'
  );
  assert.equal(safeProseFindings.length, 0);
});

test('Doc18 Live Repository Standards Endpoints (/overview, /audit), RBAC, Real Codebase Compliance & OpenAPI', async () => {
  const tokenMap = new Map<
    string,
    { uid: string; email: string; name: string; role: 'learner' | 'instructor' }
  >([
    [
      'tok-doc18-learner',
      {
        uid: 'uid-doc18-learner',
        email: 'doc18-learner@academy.local',
        name: 'Doc18 Learner',
        role: 'learner',
      },
    ],
    [
      'tok-doc18-inst',
      {
        uid: 'uid-doc18-inst',
        email: 'doc18-inst@academy.local',
        name: 'Doc18 Instructor',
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
    const overviewRes = await fetch(`${baseUrl}/api/v1/standards/overview`);
    assert.equal(overviewRes.status, 200);
    const overviewJson = (await overviewRes.json()) as {
      data: { overview: ReturnType<typeof getDocument18StandardsOverview> };
    };
    assert.equal(overviewJson.data.overview.definitionOfDone14.length, 14);
    assert.equal(overviewJson.data.overview.finalPrinciples.length, 10);

    // 2. Unauthenticated audit -> 401
    const unauthAudit = await fetch(`${baseUrl}/api/v1/standards/audit`, { method: 'POST' });
    assert.equal(unauthAudit.status, 401);

    // 3. Learner audit -> 403
    const learnerAudit = await fetch(`${baseUrl}/api/v1/standards/audit`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-doc18-learner' },
    });
    assert.equal(learnerAudit.status, 403);

    // 4. Instructor runs live boundary & workflow audit on the real repository -> 200 & 0 critical violations
    const instAudit = await fetch(`${baseUrl}/api/v1/standards/audit`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-doc18-inst' },
    });
    assert.equal(instAudit.status, 200);
    const auditBody = (await instAudit.json()) as {
      data: { report: RepositoryStandardsAuditReport };
    };
    const report = auditBody.data.report;

    assert.equal(report.overallPassed, true, `Unexpected audit findings: ${JSON.stringify(report)}`);
    assert.equal(report.criticalViolationCount, 0);
    assert.equal(report.warningCount, 0);
    assert.ok(report.filesScannedCount >= 40);
    assert.equal(report.workflowChecks.length, 7);
    assert.ok(report.workflowChecks.every((wf) => wf.passed));

    // 5. OpenAPI 3.1.0 contracts
    const specPublic = (await (await fetch(`${baseUrl}/api/v1/openapi.json`)).json()) as {
      paths: Record<string, unknown>;
    };
    assert.ok(specPublic.paths['/standards/overview']);
    assert.equal(specPublic.paths['/standards/audit'], undefined);

    const specAdmin = (await (
      await fetch(`${baseUrl}/api/v1/openapi.json?scope=all`, {
        headers: { Authorization: 'Bearer tok-doc18-inst' },
      })
    ).json()) as { paths: Record<string, unknown> };
    assert.ok(specAdmin.paths['/standards/audit']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await cleanupStandardsTestData();
  }
});

test('Doc18 Frontend EngineeringStandardsPanel SSR Completeness Across Tabs & States', () => {
  const htmlBoundaries = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EngineeringStandardsPanel, { initialTab: 'boundaries' })
    )
  );
  assert.ok(htmlBoundaries.includes('Repository Architecture, Coding Standards'));
  assert.ok(htmlBoundaries.includes('BND-FE-NO-BACKEND'));
  assert.ok(htmlBoundaries.includes('src/components/'));

  const htmlStandards = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EngineeringStandardsPanel, { initialTab: 'standards' })
    )
  );
  assert.ok(htmlStandards.includes('Naming Conventions'));
  assert.ok(htmlStandards.includes('feat(simulation): add numerically stable softmax forward pass'));

  const htmlWorkflow = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EngineeringStandardsPanel, { initialTab: 'workflow_governance' })
    )
  );
  assert.ok(htmlWorkflow.includes('14-Point Engineering Definition of Done'));
  assert.ok(htmlWorkflow.includes('AI Development Agent Governance'));
  assert.ok(htmlWorkflow.includes('Engineering competence over code volume'));

  const htmlLoading = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EngineeringStandardsPanel, { simulatedState: 'loading' })
    )
  );
  assert.ok(htmlLoading.includes('Auditing Repository Boundaries'));

  const htmlError = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EngineeringStandardsPanel, { simulatedState: 'error' })
    )
  );
  assert.ok(htmlError.includes('Live Repository Standards Audit Unavailable'));

  const htmlRestricted = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(EngineeringStandardsPanel, { simulatedState: 'restricted' })
    )
  );
  assert.ok(htmlRestricted.includes('Repository Boundary Audit Restricted'));
});

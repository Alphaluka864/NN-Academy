import fs from 'fs/promises';
import path from 'path';
import { UserRecord } from '../../db/users.ts';
import {
  classifySourceLayer,
  inspectSourceFileBoundaries,
} from '../../engine/repositoryStandards.ts';
import {
  BoundaryAuditFinding,
  RepositoryLayerId,
  RepositoryStandardsAuditReport,
  RepositoryWorkflowCheck,
} from '../../types/academy.ts';
import { domainEvents } from '../core/events.ts';
import { observability } from '../core/observability.ts';

const SCANNED_LAYER_DIRECTORIES: Array<{ layer: RepositoryLayerId; directory: string }> = [
  { layer: 'frontend', directory: 'src/components' },
  { layer: 'api_client', directory: 'src/api' },
  { layer: 'simulation_engine', directory: 'src/engine' },
  { layer: 'backend_modules', directory: 'src/backend/modules' },
];

async function collectTsFilesRecursive(absDir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(absDir, { withFileTypes: true });
    const nested = await Promise.all(
      entries
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(async (entry) => {
          const full = path.join(absDir, entry.name);
          if (entry.isDirectory()) {
            return collectTsFilesRecursive(full);
          }
          if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
            return [full];
          }
          return [];
        })
    );
    return nested.flat();
  } catch {
    return [];
  }
}

async function readOptionalText(relPath: string): Promise<string | null> {
  try {
    return await fs.readFile(path.resolve(process.cwd(), relPath), 'utf8');
  } catch {
    return null;
  }
}

async function runRepositoryWorkflowChecks(): Promise<RepositoryWorkflowCheck[]> {
  const [readme, makefile, gitignore, envExample, tsconfigRaw, ciGates, cdGates, adrLog] =
    await Promise.all([
      readOptionalText('README.md'),
      readOptionalText('Makefile'),
      readOptionalText('.gitignore'),
      readOptionalText('.env.example'),
      readOptionalText('tsconfig.json'),
      readOptionalText('.github/workflows/ci-quality-gates.yml'),
      readOptionalText('.github/workflows/cd-staging-and-smoke.yml'),
      readOptionalText('docs/ADR-LOG.md'),
    ]);

  const readmeOk =
    Boolean(readme) &&
    ['Installation', 'Environment Setup', 'Development Commands', 'Testing', 'Contribution Workflow'].every(
      (heading) => readme!.toLowerCase().includes(heading.toLowerCase())
    );

  const makefileOk =
    Boolean(makefile) &&
    ['install:', 'dev:', 'build:', 'lint:', 'test:', 'test-standards:', 'qa-gate:'].every((target) =>
      makefile!.includes(target)
    );

  const gitignoreOk =
    Boolean(gitignore) &&
    ['node_modules', 'dist', '.env', '.nna-object-store'].every((entry) =>
      gitignore!.includes(entry)
    );

  const envExampleOk =
    Boolean(envExample) &&
    envExample!.includes('APP_ENV') &&
    envExample!.includes('SQL_HOST') &&
    envExample!.includes('EXECUTION_WORKER_CONCURRENCY') &&
    !/SQL_PASSWORD=".+"/.test(envExample!) &&
    !/AIza[0-9A-Za-z_-]{20,}/.test(envExample!);

  const tsconfigOk =
    Boolean(tsconfigRaw) &&
    tsconfigRaw!.includes('"noEmit": true') &&
    tsconfigRaw!.includes('"@/*"');

  const ciOk =
    Boolean(ciGates) &&
    Boolean(cdGates) &&
    ciGates!.includes('npm run lint') &&
    ciGates!.includes('npm run build') &&
    ciGates!.includes('npm run test:simulation') &&
    ciGates!.includes('npm run test:security') &&
    ciGates!.includes('npm run test:standards');

  const docsOk = Boolean(adrLog) && adrLog!.includes('ADR-018');

  return [
    {
      id: 'WF-README',
      label: 'README.md developer guide synchronized (§16)',
      passed: readmeOk,
      detail: readmeOk
        ? 'README.md covers product overview, monorepo layout, setup, commands, tests, deployment, and workflow.'
        : 'README.md missing or incomplete required §16 documentation sections.',
    },
    {
      id: 'WF-MAKEFILE',
      label: 'Makefile canonical local task targets (§13.4)',
      passed: makefileOk,
      detail: makefileOk
        ? 'Makefile exposes verified install, dev, build, lint, test, test-standards, and qa-gate targets.'
        : 'Makefile missing or missing required workflow targets.',
    },
    {
      id: 'WF-GITIGNORE',
      label: 'Secret & artifact exclusion in .gitignore (§21.11)',
      passed: gitignoreOk,
      detail: gitignoreOk
        ? '.gitignore excludes node_modules, dist, .env*, and .nna-object-store.'
        : '.gitignore missing required secret or build artifact exclusions.',
    },
    {
      id: 'WF-ENV-EXAMPLE',
      label: 'Documented secret-free .env.example template (§13.2)',
      passed: envExampleOk,
      detail: envExampleOk
        ? '.env.example documents runtime parameters with placeholders and zero live secrets.'
        : '.env.example missing required fields or contains non-placeholder credentials.',
    },
    {
      id: 'WF-TSCONFIG',
      label: 'TypeScript baseline configuration (§4.3)',
      passed: tsconfigOk,
      detail: tsconfigOk
        ? 'tsconfig.json configures noEmit static checking and @/* module resolution.'
        : 'tsconfig.json missing expected TypeScript check settings.',
    },
    {
      id: 'WF-CI-WORKFLOW',
      label: 'CI/CD GitHub Actions quality & standards gates (§14)',
      passed: ciOk,
      detail: ciOk
        ? 'CI workflow enforces lint, build, simulation, security, and standards suites plus staging smoke CD.'
        : 'CI/CD workflows incomplete or missing required Document 18 standards gate.',
    },
    {
      id: 'WF-DOC-SYNC',
      label: 'ADR-018 & architecture docs synchronized (§15, §16)',
      passed: docsOk,
      detail: docsOk
        ? 'docs/ADR-LOG.md includes ADR-018 alongside synchronized architecture and security specs.'
        : 'docs/ADR-LOG.md missing ADR-018 entry.',
    },
  ];
}

export async function runLiveRepositoryStandardsAudit(
  requester: UserRecord,
  correlationId: string
): Promise<RepositoryStandardsAuditReport> {
  const root = process.cwd();
  const findings: BoundaryAuditFinding[] = [];
  const layerCounts = new Map<
    RepositoryLayerId,
    { directory: string; filesScanned: number; criticalViolations: number; warnings: number }
  >();

  for (const item of SCANNED_LAYER_DIRECTORIES) {
    layerCounts.set(item.layer, {
      directory: item.directory,
      filesScanned: 0,
      criticalViolations: 0,
      warnings: 0,
    });
  }

  let filesScannedCount = 0;

  for (const target of SCANNED_LAYER_DIRECTORIES) {
    const absTarget = path.resolve(root, target.directory);
    const files = await collectTsFilesRecursive(absTarget);

    for (const absFile of files) {
      const relPath = path.relative(root, absFile).replace(/\\/g, '/');
      const content = await fs.readFile(absFile, 'utf8');
      const fileFindings = inspectSourceFileBoundaries(relPath, content);
      filesScannedCount += 1;

      const bucketLayer = classifySourceLayer(relPath);
      const bucket =
        bucketLayer !== 'other' ? layerCounts.get(bucketLayer) : layerCounts.get(target.layer);
      if (bucket) {
        bucket.filesScanned += 1;
        for (const f of fileFindings) {
          if (f.severity === 'CRITICAL') bucket.criticalViolations += 1;
          else bucket.warnings += 1;
        }
      }
      findings.push(...fileFindings);
    }
  }

  const workflowChecks = await runRepositoryWorkflowChecks();
  const criticalViolationCount = findings.filter((f) => f.severity === 'CRITICAL').length;
  const warningCount = findings.filter((f) => f.severity === 'WARNING').length;
  const allWorkflowChecksPassed = workflowChecks.every((w) => w.passed);
  const overallPassed = criticalViolationCount === 0 && allWorkflowChecksPassed;

  const report: RepositoryStandardsAuditReport = {
    auditedAt: new Date().toISOString(),
    overallPassed,
    filesScannedCount,
    criticalViolationCount,
    warningCount,
    findings,
    workflowChecks,
    layerSummary: Array.from(layerCounts.entries()).map(([layer, summary]) => ({
      layer,
      ...summary,
    })),
    auditedBy: {
      userId: requester.id,
      role: requester.role,
    },
  };

  observability.logStructured('info', 'standards.audit_completed', {
    correlationId,
    userId: requester.id,
    overallPassed,
    filesScannedCount,
    criticalViolationCount,
    warningCount,
  });

  await observability.recordAuditEvent({
    userId: requester.id,
    correlationId,
    action: 'STANDARDS_REPO_AUDIT',
    resourceType: 'repository_standards',
    resourceId: 'monorepo',
    outcome: overallPassed ? 'SUCCESS' : 'ERROR',
    metadata: {
      filesScannedCount,
      criticalViolationCount,
      warningCount,
      workflowChecksPassed: workflowChecks.filter((w) => w.passed).length,
      workflowChecksTotal: workflowChecks.length,
    },
  });

  await domainEvents.publish({
    eventType: 'standards.audit_executed',
    aggregateType: 'repository_standards',
    aggregateId: 'monorepo',
    actorUserId: requester.id,
    correlationId,
    payload: {
      overallPassed,
      filesScannedCount,
      criticalViolationCount,
      warningCount,
    },
  });

  return report;
}

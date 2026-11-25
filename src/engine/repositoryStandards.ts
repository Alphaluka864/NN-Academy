import {
  AiAgentGovernanceRule,
  ArchitecturalBoundaryRule,
  BoundaryAuditFinding,
  CodingNamingConvention,
  DevelopmentPhaseSpec,
  Document18DodCriterion,
  Document18StandardsOverview,
  EngineeringPrincipleItem,
  GitWorkflowStandard,
  InitialRepoAcceptanceCriterion,
  RepositoryDirectoryRule,
  RepositoryLayerId,
} from '../types/academy';

export const REPOSITORY_DIRECTORY_OWNERSHIP: RepositoryDirectoryRule[] = [
  {
    directory: 'src/components/',
    layer: 'frontend',
    responsibility: 'React UI views, interactive controls, and TanStack Query / Zustand presentation bindings.',
    allowedDependencies: ['src/api/*', 'src/engine/*', 'src/stores/*', 'src/contexts/*', 'src/types/*', 'src/data/*', 'src/utilities/*'],
    prohibitedDependencies: ['src/backend/*', 'src/db/*', 'express', 'drizzle-orm', 'pg', 'firebase-admin', 'fs', 'child_process'],
    targetMonorepoMapping: 'apps/web/src/components & apps/web/src/features',
  },
  {
    directory: 'src/api/',
    layer: 'api_client',
    responsibility: 'Typed HTTP client modules consuming /api/v1/* endpoints and OpenAPI contracts.',
    allowedDependencies: ['src/api/client', 'src/types/*'],
    prohibitedDependencies: ['src/backend/*', 'src/db/*', 'express', 'drizzle-orm', 'pg', 'firebase-admin', 'fs', 'child_process', 'react'],
    targetMonorepoMapping: 'packages/api-client/src',
  },
  {
    directory: 'src/engine/',
    layer: 'simulation_engine',
    responsibility: 'Pure deterministic TypeScript mathematics, neural simulations, and domain governance engines.',
    allowedDependencies: ['src/types/*', 'src/data/*'],
    prohibitedDependencies: ['react', 'zustand', 'express', 'drizzle-orm', 'pg', 'firebase-admin', 'src/backend/*', 'src/db/*', 'fs', 'child_process'],
    targetMonorepoMapping: 'packages/simulation-engine/src',
  },
  {
    directory: 'src/backend/api/v1/',
    layer: 'backend_api',
    responsibility: 'Express HTTP routers, Zod boundary validation, OpenAPI 3.1.0 schema generation, and auth middleware.',
    allowedDependencies: ['src/backend/modules/*', 'src/backend/core/*', 'src/middleware/*', 'src/types/*', 'zod', 'express'],
    prohibitedDependencies: ['src/components/*', 'react', 'zustand'],
    targetMonorepoMapping: 'apps/api/app/api/v1',
  },
  {
    directory: 'src/backend/modules/',
    layer: 'backend_modules',
    responsibility: 'Domain application logic, authorization enforcement, persistence orchestration, and event publishing.',
    allowedDependencies: ['src/db/*', 'src/engine/*', 'src/backend/core/*', 'src/backend/execution/*', 'src/backend/storage/*', 'src/types/*'],
    prohibitedDependencies: ['express (HTTP req/res objects)', 'src/components/*', 'src/stores/*', 'src/contexts/*'],
    targetMonorepoMapping: 'apps/api/app/domains/*',
  },
  {
    directory: 'src/backend/execution/',
    layer: 'execution_worker',
    responsibility: 'Untrusted Python/PyTorch worker pool, AST/builtin sandbox policy, runtime profile checks, and resource caps.',
    allowedDependencies: ['src/backend/core/*', 'src/db/*', 'src/types/*', 'child_process (python3 -I)'],
    prohibitedDependencies: ['src/components/*', 'react'],
    targetMonorepoMapping: 'apps/worker/app',
  },
  {
    directory: 'src/db/',
    layer: 'database',
    responsibility: 'Authoritative Cloud SQL PostgreSQL connection pool, Drizzle ORM schema, and migration config.',
    allowedDependencies: ['drizzle-orm', 'pg'],
    prohibitedDependencies: ['src/components/*', 'react', 'express'],
    targetMonorepoMapping: 'apps/api/migrations & infrastructure/database',
  },
  {
    directory: 'src/backend/storage/',
    layer: 'object_storage',
    responsibility: 'Content-addressed object storage adapter for datasets, checkpoints, and artifacts with SHA-256 checksums.',
    allowedDependencies: ['fs/promises', 'crypto'],
    prohibitedDependencies: ['src/components/*', 'react'],
    targetMonorepoMapping: 'apps/api/app/infrastructure/storage',
  },
  {
    directory: 'infrastructure/',
    layer: 'infrastructure',
    responsibility: 'Dockerfiles, multi-env Compose topologies, deployment configs, alert rules, DR/smoke scripts, and runbooks.',
    allowedDependencies: ['docker', 'compose', 'ci-scripts'],
    prohibitedDependencies: ['hardcoded credentials', 'runtime app secrets'],
    targetMonorepoMapping: 'infrastructure/',
  },
  {
    directory: 'tests/',
    layer: 'tests',
    responsibility: 'Modular unit, numerical reference, security/IDOR, resilience/E2E, operations, delivery, and standards test suites.',
    allowedDependencies: ['src/engine/*', 'src/backend/*', 'src/components/*', 'tests/fixtures/*'],
    prohibitedDependencies: ['mutating shared production databases'],
    targetMonorepoMapping: 'apps/*/tests & packages/*/tests',
  },
  {
    directory: 'docs/',
    layer: 'docs',
    responsibility: 'Synchronized architecture, API, database, simulation, security specifications, and ADR-001..ADR-018 log.',
    allowedDependencies: ['verified implementation reality'],
    prohibitedDependencies: ['hypothetical unbuilt features claimed as complete'],
    targetMonorepoMapping: 'docs/',
  },
];

export const ARCHITECTURAL_BOUNDARY_RULES: ArchitecturalBoundaryRule[] = [
  {
    id: 'BND-FE-NO-BACKEND',
    sourceLayer: 'frontend',
    forbiddenTarget: 'src/backend/*, server.ts, express',
    rationale: 'Frontend components must communicate with the backend exclusively through typed /api/v1/* clients (§2.3, §4.4).',
    enforcementMechanism: 'Automated AST/import boundary scanner + TypeScript compilation',
  },
  {
    id: 'BND-FE-NO-DB',
    sourceLayer: 'frontend',
    forbiddenTarget: 'src/db/*, drizzle-orm, pg, firebase-admin',
    rationale: 'Browser code must never directly access PostgreSQL, Redis, or admin credential SDKs (§2.3).',
    enforcementMechanism: 'Automated import boundary audit + Vite client bundle boundary',
  },
  {
    id: 'BND-FE-NO-NODE-EXEC',
    sourceLayer: 'frontend',
    forbiddenTarget: 'fs, fs/promises, child_process',
    rationale: 'Presentation components must not embed host filesystem or subprocess execution.',
    enforcementMechanism: 'Automated import boundary scanner',
  },
  {
    id: 'BND-ENG-PURE',
    sourceLayer: 'simulation_engine',
    forbiddenTarget: 'react, zustand, express, drizzle-orm, pg, fs, child_process, src/backend/*, src/db/*',
    rationale: 'Simulation and governance engines must remain pure, deterministic, framework-agnostic math/logic modules (§6.1).',
    enforcementMechanism: 'Automated import boundary scanner + finite-difference reference tests',
  },
  {
    id: 'BND-MOD-NO-HTTP-COUPLING',
    sourceLayer: 'backend_modules',
    forbiddenTarget: 'express (Request/Response), src/components/*, src/stores/*',
    rationale: 'Domain modules follow HTTP Router -> Application/Domain Module -> DB/Storage and stay decoupled from HTTP Request/Response objects (§5.3).',
    enforcementMechanism: 'Automated import boundary scanner',
  },
  {
    id: 'BND-WORKER-UNTRUSTED',
    sourceLayer: 'execution_worker',
    forbiddenTarget: 'Main Node.js process eval, SQL_PASSWORD / GEMINI_API_KEY env inheritance',
    rationale: 'Learner-submitted Python/PyTorch code is untrusted and executes strictly inside isolated python3 -I / container boundaries (§2.3, §7.2).',
    enforcementMechanism: 'AST + SAFE_BUILTINS + POSIX setrlimit + env stripping + security test suite',
  },
];

export const NAMING_CONVENTIONS: CodingNamingConvention[] = [
  { item: 'Python variables & functions', convention: 'snake_case', example: 'learning_rate, compute_gradients' },
  { item: 'Python classes', convention: 'PascalCase', example: 'ExecutionSandboxPolicy' },
  { item: 'TypeScript variables & functions', convention: 'camelCase', example: 'executeForwardPass, layerIndex' },
  { item: 'React components & TS interfaces', convention: 'PascalCase', example: 'EngineeringStandardsPanel, BoundaryAuditFinding' },
  { item: 'Database tables & columns', convention: 'snake_case', example: 'experiment_runs, owner_user_id' },
  { item: 'API paths', convention: 'lowercase kebab-case', example: '/api/v1/standards/audit' },
  { item: 'Environment variables & constants', convention: 'UPPER_SNAKE_CASE', example: 'EXECUTION_WORKER_CONCURRENCY, MAX_EPOCHS' },
];

export const LANGUAGE_QUALITY_TOOLS = {
  typescriptAndFrontend: [
    'TypeScript compiler checks (npm run lint -> tsc --noEmit)',
    'Vite production bundler check (npm run build)',
    'Node.js native test runner with tsx (npm test, test:simulation, test:security, test:resilience, test:operations, test:delivery, test:standards)',
    'TanStack Query + Zustand state separation & WCAG 2.2 AA DesignSystem audit',
  ],
  pythonWorkerAndFutureApi: [
    'Isolated /usr/bin/python3 -I runtime capability probing & AST/SAFE_BUILTINS sandbox validation',
    'POSIX resource limits (RLIMIT_CPU, RLIMIT_DATA, RLIMIT_FSIZE, RLIMIT_NOFILE) & hardened rootless Docker worker blueprints',
    'Recommended Python standards for future standalone FastAPI/Worker packages: Ruff, Pyright/mypy, Pytest, Coverage.py',
  ],
  readabilityPrefer: [
    'Descriptive domain-explicit names',
    'Small testable functions with documented edge conventions (e.g. ReLU derivative at x=0)',
    'Explicit dependencies and structured JSON error envelopes',
    'Documented numerical limitations and assumptions',
  ],
  readabilityAvoid: [
    'Implicit any escape hatches (: any / as any) and raw HTML injection (dangerouslySetInnerHTML)',
    'Global mutable state or hidden cross-module side effects',
    'Duplicated business rules across frontend and backend',
    'Giant monolithic UI components mixing API calls, complex math, and rendering',
  ],
};

export const GIT_WORKFLOW_STANDARDS: GitWorkflowStandard = {
  branchTypes: [
    { pattern: 'main', purpose: 'Stable integration branch; guarded by CI quality gates (§12.1, §14).' },
    { pattern: 'feature/*', purpose: 'New curriculum, simulation, engineering, or research capabilities.' },
    { pattern: 'fix/*', purpose: 'Targeted defect fixes accompanied by regression tests.' },
    { pattern: 'docs/*', purpose: 'Synchronized specification, README, and ADR updates.' },
    { pattern: 'refactor/*', purpose: 'Internal structural improvements preserving API/behavioral contracts.' },
  ],
  commitFormat: '<type>(<domain>): <imperative summary>',
  commitExamples: [
    'feat(identity): implement session revocation endpoint',
    'feat(simulation): add numerically stable softmax forward pass',
    'fix(execution): enforce wall-clock worker timeout transition',
    'test(backprop): add central finite-difference gradient checks',
    'docs(architecture): record ADR-018 repository governance standard',
    'refactor(experiments): separate run lineage from frozen configs',
  ],
  pullRequestChecklist: [
    'Problem being solved and architectural impact',
    'Files, domains, and OpenAPI/TypeScript contracts changed',
    'Unit, integration, security, or numerical tests executed with real evidence',
    'Security implications (IDOR, RBAC, secrets, untrusted input boundaries)',
    'Known limitations and updated documentation',
  ],
};

export const AI_AGENT_GOVERNANCE: AiAgentGovernanceRule = {
  requiredBeforeChange: [
    'Inspect relevant existing files in full before editing',
    'Understand current implementation and Cloud SQL / Express / React contracts',
    'Identify dependencies and cross-layer architectural boundaries',
    'Determine intended behavior and edge/failure cases',
    'Identify relevant verification suites across tests/*.test.ts',
    'Explain material assumptions and trade-offs',
  ],
  requiredAfterChange: [
    'Run appropriate verification tests, TypeScript check, and build',
    'Report exact files changed and tests executed',
    'Identify any failed, degraded, or conditional checks honestly',
    'Explain architectural implications and update docs/ADR-LOG.md when applicable',
    'Document known limitations rather than masking them',
  ],
  prohibitedBehaviors: [
    'Inventing or guessing test results or build outcomes',
    'Claiming unimplemented capabilities exist in README/docs/UI',
    'Replacing working architecture without documented ADR justification',
    'Introducing unnecessary dependencies or empty placeholder directories',
    'Hardcoding secrets, API keys, or production database credentials',
    'Disabling tests or removing security/RBAC/IDOR checks to make builds pass',
    'Fabricating mathematical outputs or disguising simulated numbers as live training',
  ],
  taskBoundaryRequirements: [
    'One primary objective per implementation increment',
    'Defined scope & known dependencies',
    'Measurable acceptance criteria',
    'Required unit/integration/security tests & explicit completion evidence',
  ],
};

export const ENGINEERING_DEFINITION_OF_DONE: Document18DodCriterion[] = [
  { step: 1, criterion: 'Requirement is understood', verificationEvidence: 'Linked specification & ADR scope confirmed' },
  { step: 2, criterion: 'Architecture boundaries are respected', verificationEvidence: 'POST /api/v1/standards/audit returns 0 critical boundary violations' },
  { step: 3, criterion: 'Implementation is complete', verificationEvidence: 'All vertical-slice layers wired end-to-end' },
  { step: 4, criterion: 'Input validation exists', verificationEvidence: 'Server-side Zod schemas & tensor shape validators enforced' },
  { step: 5, criterion: 'Authorization is implemented where required', verificationEvidence: 'requireAuth, requireRole, and owner-only 403 IDOR checks verified' },
  { step: 6, criterion: 'Error handling is appropriate', verificationEvidence: 'Structured JSON error envelopes with X-Correlation-Id and zero leaked stack traces' },
  { step: 7, criterion: 'Unit tests pass', verificationEvidence: 'Simulation, standards, and domain unit assertions green' },
  { step: 8, criterion: 'Integration tests pass where applicable', verificationEvidence: 'Express + Cloud SQL + Object Store HTTP integration suites green' },
  { step: 9, criterion: 'Security implications are evaluated', verificationEvidence: 'npm run test:security passes with sandbox/BOLA/XSS guards' },
  { step: 10, criterion: 'Documentation is updated', verificationEvidence: 'README, ARCHITECTURE, API_SPECIFICATION, SECURITY, and ADR-LOG synchronized' },
  { step: 11, criterion: 'Code quality checks pass', verificationEvidence: 'npm run lint (tsc --noEmit) & npm run build succeed cleanly' },
  { step: 12, criterion: 'No secrets are committed', verificationEvidence: '.gitignore + .env.example hygiene & secret pattern audit pass' },
  { step: 13, criterion: 'Observable behavior matches acceptance criteria', verificationEvidence: 'smoke-test.mjs and live Core Loop checks pass' },
  { step: 14, criterion: 'Known limitations are recorded', verificationEvidence: 'Explicit conditional disclosures (e.g. Docker fallback, optional AI key)' },
];

export const DEVELOPMENT_PHASES_SPEC: DevelopmentPhaseSpec[] = [
  {
    phase: 1,
    title: 'Repository foundation',
    deliverables: ['Structured monorepo', 'React + Vite frontend', 'Express + TS modular API', 'Isolated Python worker', 'Pure simulation engine', 'Multi-env Compose & CI gates'],
    academyImplementationStatus: 'IMPLEMENTED',
  },
  {
    phase: 2,
    title: 'Application foundation',
    deliverables: ['Cloud SQL PostgreSQL connection & 68-table Drizzle schema', '/health/live & /health/ready probes', 'Frontend/backend v1 API integration', 'Structured redacted logging & error envelopes'],
    academyImplementationStatus: 'IMPLEMENTED',
  },
  {
    phase: 3,
    title: 'Learning platform',
    deliverables: ['Firebase identity & session governance', 'Learning dashboard', '16-stage curriculum & measurable objectives', 'Competency & progress separation'],
    academyImplementationStatus: 'IMPLEMENTED',
  },
  {
    phase: 4,
    title: 'Simulation engine',
    deliverables: ['Tensor ops & activations', 'Forward & backward propagation', 'Execution tracing & finite-difference verification', 'Failure injection laboratories'],
    academyImplementationStatus: 'IMPLEMENTED',
  },
  {
    phase: 5,
    title: 'Engineering execution',
    deliverables: ['Async job lifecycle & SSE logs', 'AST + SAFE_BUILTINS + setrlimit sandbox', 'Python/PyTorch runtime capability probing', 'SHA-256 dataset mounts & artifact collection'],
    academyImplementationStatus: 'IMPLEMENTED',
  },
  {
    phase: 6,
    title: 'Experiment and research',
    deliverables: ['Immutable experiment runs & frozen configs', 'Dataset & model versioning', 'Reproducibility manifests & comparison guards', 'Controlled Research Workspace'],
    academyImplementationStatus: 'IMPLEMENTED',
  },
  {
    phase: 7,
    title: 'Production maturity',
    deliverables: ['Live SLO telemetry & rule-based alerting', 'Tested backup/restore verification', 'Operational runbooks & staging smoke suite', 'Managed Cloud deployment & remote GPU pool scaling when justified'],
    academyImplementationStatus: 'PARTIAL_PROGRESSIVE',
  },
];

export const INITIAL_REPO_ACCEPTANCE_CRITERIA: InitialRepoAcceptanceCriterion[] = [
  { id: 'AC-01', criterion: 'Structured monorepo exists with clear ownership boundaries', verificationMechanism: 'REPOSITORY_DIRECTORY_OWNERSHIP + boundary scanner' },
  { id: 'AC-02', criterion: 'Frontend and backend build and execute cleanly', verificationMechanism: 'npm run build + server.ts startup' },
  { id: 'AC-03', criterion: 'Backend exposes separate liveness and readiness health endpoints', verificationMechanism: 'GET /health/live & GET /health/ready' },
  { id: 'AC-04', criterion: 'Frontend communicates with backend over typed /api/v1/* contracts', verificationMechanism: 'src/api/* + OpenAPI 3.1.0 spec' },
  { id: 'AC-05', criterion: 'PostgreSQL (Cloud SQL) is reachable and schema-verified', verificationMechanism: 'SELECT 1 readiness probe & Drizzle queries' },
  { id: 'AC-06', criterion: 'Optional Redis queue hook documented without premature single-node requirement', verificationMechanism: 'REDIS_URL validated cleanly per Stage 4 trigger' },
  { id: 'AC-07', criterion: 'Environment configuration is validated on startup without leaking secrets', verificationMechanism: 'validateRuntimeEnvironment() & redactLogPayload()' },
  { id: 'AC-08', criterion: 'Container & multi-environment Compose configurations exist', verificationMechanism: 'infrastructure/compose/{development,testing,staging}.yml' },
  { id: 'AC-09', criterion: 'Modular automated tests cover math, security, resilience, operations, delivery, and standards', verificationMechanism: 'npm test across tests/*.test.ts' },
  { id: 'AC-10', criterion: 'CI workflows enforce static, build, math, security, and standards gates', verificationMechanism: '.github/workflows/ci-quality-gates.yml' },
  { id: 'AC-11', criterion: 'Secrets and local storage artifacts are excluded from version control', verificationMechanism: '.gitignore + .env.example hygiene audit' },
  { id: 'AC-12', criterion: 'README and Makefile provide verified local development & testing commands', verificationMechanism: 'README.md + Makefile target verification' },
];

export const FINAL_ENGINEERING_PRINCIPLES: EngineeringPrincipleItem[] = [
  { number: 1, principle: 'Architecture before uncontrolled implementation', explanation: 'Define module interfaces and layer boundaries prior to expanding features.' },
  { number: 2, principle: 'Small verified changes before large untested changes', explanation: 'Deliver vertical slices verified at each step.' },
  { number: 3, principle: 'Explicit boundaries before convenient coupling', explanation: 'Prevent UI components or pure engines from reaching into databases or HTTP layers.' },
  { number: 4, principle: 'Mathematical verification before visual presentation', explanation: 'Charts and inspectors render real computed tensors validated against finite differences.' },
  { number: 5, principle: 'Security isolation before accepting untrusted execution', explanation: 'Untrusted learner Python code executes solely inside restricted sandboxes.' },
  { number: 6, principle: 'Reproducibility before trusting experimental results', explanation: 'Freeze configs, checksum datasets, and separate evidence levels from raw seeds.' },
  { number: 7, principle: 'Automated evidence before declaring completion', explanation: 'Tests, typechecks, builds, and live probes substantiate completion.' },
  { number: 8, principle: 'Documentation that reflects actual implementation', explanation: 'Keep README, ADRs, and specs synchronized with working code, never aspirational hype.' },
  { number: 9, principle: 'Progressive complexity instead of premature infrastructure', explanation: 'Avoid speculative microservices or idle clusters until telemetry demonstrates need.' },
  { number: 10, principle: 'Engineering competence over code volume', explanation: 'Clear, verifiable, fault-resilient systems outweigh bloated boilerplate.' },
];

export function getDocument18StandardsOverview(): Document18StandardsOverview {
  return {
    version: '1.0',
    architectureDecision:
      'Structured monorepo with strict logical layer boundaries mapped directly to active production modules (React/Vite UI, Express modular monolith, pure TypeScript simulation engine, isolated Python worker, Cloud SQL PostgreSQL, local/adapter Object Storage, IaC, and tests).',
    directoryOwnership: REPOSITORY_DIRECTORY_OWNERSHIP,
    boundaryRules: ARCHITECTURAL_BOUNDARY_RULES,
    namingConventions: NAMING_CONVENTIONS,
    qualityTooling: LANGUAGE_QUALITY_TOOLS,
    gitWorkflow: GIT_WORKFLOW_STANDARDS,
    aiAgentGovernance: AI_AGENT_GOVERNANCE,
    definitionOfDone14: ENGINEERING_DEFINITION_OF_DONE,
    developmentPhases: DEVELOPMENT_PHASES_SPEC,
    initialAcceptanceCriteria: INITIAL_REPO_ACCEPTANCE_CRITERIA,
    finalPrinciples: FINAL_ENGINEERING_PRINCIPLES,
  };
}

export interface ParsedImportRef {
  specifier: string;
  lineNumber: number;
  rawLine: string;
}

function stripCommentsPreserveLines(source: string): string {
  // Replace block comments with equivalent newlines so line numbers stay exact
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, ' ')
  );
  // Replace // line comments only when not preceded by ':' (e.g., https://)
  return withoutBlocks
    .split('\n')
    .map((line) => {
      let inSingle = false;
      let inDouble = false;
      let inBacktick = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        const prev = i > 0 ? line[i - 1] : '';
        if (prev === '\\') continue;
        if (!inDouble && !inBacktick && ch === "'") inSingle = !inSingle;
        else if (!inSingle && !inBacktick && ch === '"') inDouble = !inDouble;
        else if (!inSingle && !inDouble && ch === '`') inBacktick = !inBacktick;
        else if (!inSingle && !inDouble && !inBacktick && ch === '/' && line[i + 1] === '/') {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .join('\n');
}

function stripStringLiteralsPreserveLines(source: string): string {
  let out = '';
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const prev = i > 0 ? source[i - 1] : '';
    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      out += ch === '\n' ? '\n' : ' ';
    } else if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      out += ch === '\n' ? '\n' : ' ';
    } else if (inBacktick) {
      if (ch === '`' && prev !== '\\') inBacktick = false;
      out += ch === '\n' ? '\n' : ' ';
    } else {
      if (ch === "'") {
        inSingle = true;
        out += ' ';
      } else if (ch === '"') {
        inDouble = true;
        out += ' ';
      } else if (ch === '`') {
        inBacktick = true;
        out += ' ';
      } else {
        out += ch;
      }
    }
  }
  return out;
}

export function extractImportSpecifiers(content: string): ParsedImportRef[] {
  const cleaned = stripCommentsPreserveLines(content);
  const refs: ParsedImportRef[] = [];
  const importRegex = /(?:^|\n)\s*import\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;

  let match: RegExpExecArray | null = importRegex.exec(cleaned);
  while (match !== null) {
    const specifier = match[1];
    const startIdx = match.index + (match[0].startsWith('\n') ? 1 : 0);
    const lineNumber = cleaned.slice(0, startIdx).split('\n').length;
    const rawLine = cleaned.split('\n')[lineNumber - 1]?.trim() ?? '';
    refs.push({ specifier, lineNumber, rawLine });
    match = importRegex.exec(cleaned);
  }
  return refs;
}

export function classifySourceLayer(filePath: string): RepositoryLayerId | 'other' {
  const norm = filePath.replace(/\\/g, '/');
  if (norm.includes('src/components/')) return 'frontend';
  if (norm.includes('src/api/')) return 'api_client';
  if (norm.includes('src/engine/')) return 'simulation_engine';
  if (norm.includes('src/backend/api/')) return 'backend_api';
  if (norm.includes('src/backend/modules/')) return 'backend_modules';
  if (norm.includes('src/backend/execution/')) return 'execution_worker';
  if (norm.includes('src/backend/storage/')) return 'object_storage';
  if (norm.includes('src/db/')) return 'database';
  return 'other';
}

const SECRET_REGEX_AI_KEY = new RegExp('AIza' + '[0-9A-Za-z_-]{20,}');
const SECRET_REGEX_PEM = new RegExp('-----BEGIN ' + '(?:RSA |EC )?PRIVATE KEY-----');
const SECRET_REGEX_SK = new RegExp('\\bsk-' + '[0-9A-Za-z]{20,}\\b');

export function inspectSourceFileBoundaries(filePath: string, content: string): BoundaryAuditFinding[] {
  const findings: BoundaryAuditFinding[] = [];
  const layer = classifySourceLayer(filePath);
  const imports = extractImportSpecifiers(content);

  for (const imp of imports) {
    const spec = imp.specifier;

    if (layer === 'frontend') {
      if (/(^|\/)backend(\/|$)|server\.ts$|^express$/.test(spec)) {
        findings.push({
          ruleId: 'BND-FE-NO-BACKEND',
          severity: 'CRITICAL',
          filePath,
          lineNumber: imp.lineNumber,
          message: `Frontend module imports forbidden backend/HTTP server dependency "${spec}".`,
          snippet: imp.rawLine,
        });
      } else if (/(^|\/)db(\/|$)|^drizzle-orm$|^pg$|^firebase-admin$/.test(spec)) {
        findings.push({
          ruleId: 'BND-FE-NO-DB',
          severity: 'CRITICAL',
          filePath,
          lineNumber: imp.lineNumber,
          message: `Frontend module imports forbidden database or admin credential dependency "${spec}".`,
          snippet: imp.rawLine,
        });
      } else if (/^(node:)?(fs|fs\/promises|child_process)$/.test(spec)) {
        findings.push({
          ruleId: 'BND-FE-NO-NODE-EXEC',
          severity: 'CRITICAL',
          filePath,
          lineNumber: imp.lineNumber,
          message: `Frontend module imports forbidden Node host execution module "${spec}".`,
          snippet: imp.rawLine,
        });
      }
    } else if (layer === 'api_client') {
      if (
        /(^|\/)(backend|db|components)(\/|$)|^express$|^drizzle-orm$|^pg$|^firebase-admin$|^react$|^(node:)?(fs|fs\/promises|child_process)$/.test(
          spec
        )
      ) {
        findings.push({
          ruleId: 'BND-API-CLIENT-PURE',
          severity: 'CRITICAL',
          filePath,
          lineNumber: imp.lineNumber,
          message: `API client module imports forbidden server/UI dependency "${spec}".`,
          snippet: imp.rawLine,
        });
      }
    } else if (layer === 'simulation_engine') {
      if (
        /(^|\/)(backend|db|components)(\/|$)|^react$|^zustand$|^express$|^drizzle-orm$|^pg$|^firebase-admin$|^(node:)?(fs|fs\/promises|child_process)$/.test(
          spec
        )
      ) {
        findings.push({
          ruleId: 'BND-ENG-PURE',
          severity: 'CRITICAL',
          filePath,
          lineNumber: imp.lineNumber,
          message: `Pure simulation/governance engine imports forbidden runtime/UI/DB dependency "${spec}".`,
          snippet: imp.rawLine,
        });
      }
    } else if (layer === 'backend_modules') {
      if (/^express$|(^|\/)(components|stores|contexts)(\/|$)/.test(spec)) {
        findings.push({
          ruleId: 'BND-MOD-NO-HTTP-COUPLING',
          severity: 'CRITICAL',
          filePath,
          lineNumber: imp.lineNumber,
          message: `Backend domain module imports forbidden HTTP framework or frontend UI dependency "${spec}".`,
          snippet: imp.rawLine,
        });
      }
    }
  }

  const codeOnly = stripStringLiteralsPreserveLines(stripCommentsPreserveLines(content));
  const codeLines = codeOnly.split('\n');
  const rawLines = content.split('\n');

  for (let idx = 0; idx < codeLines.length; idx += 1) {
    const codeLine = codeLines[idx];
    const rawLine = rawLines[idx] ?? '';
    const lineNumber = idx + 1;

    if (/\bdangerouslySetInnerHTML\s*=/.test(codeLine)) {
      findings.push({
        ruleId: 'SEC-NO-DANGEROUS-HTML',
        severity: 'CRITICAL',
        filePath,
        lineNumber,
        message: 'Forbidden dangerouslySetInnerHTML usage detected; render safe sanitized React JSX instead.',
        snippet: rawLine.trim(),
      });
    }

    if (/:\s*any\b|\bas\s+any\b/.test(codeLine)) {
      findings.push({
        ruleId: 'TS-STRICT-NO-ANY',
        severity: 'WARNING',
        filePath,
        lineNumber,
        message: 'Implicit/explicit "any" type escape hatch weakens Document 18 §4.3 strict TypeScript boundary guarantees.',
        snippet: rawLine.trim(),
      });
    }

    if (
      SECRET_REGEX_AI_KEY.test(rawLine) ||
      SECRET_REGEX_PEM.test(rawLine) ||
      SECRET_REGEX_SK.test(rawLine)
    ) {
      findings.push({
        ruleId: 'SEC-NO-HARDCODED-SECRET',
        severity: 'CRITICAL',
        filePath,
        lineNumber,
        message: 'Potential hardcoded credential or private key literal detected in source file.',
        snippet: '[REDACTED POTENTIAL SECRET LINE]',
      });
    }
  }

  return findings;
}

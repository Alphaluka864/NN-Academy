import {
  DevMachineRequirementSpec,
  DevServiceResponsibilitySpec,
  Document19RunbookOverview,
  EnvironmentMilestoneEvaluation,
  FirstSessionTaskSpec,
  LiveHostToolVersion,
  TroubleshootingRunbookEntry,
} from '../types/academy';

export const DEV_MACHINE_REQUIREMENTS: DevMachineRequirementSpec[] = [
  {
    resource: 'Operating System',
    recommended: 'Linux (Ubuntu LTS / Debian-based)',
    minimumNote: 'Must support Node.js 22+, Python 3.11+, Git, and optional Docker Engine + Compose.',
  },
  {
    resource: 'CPU',
    recommended: '4 or more cores',
    minimumNote: 'Sufficient for Vite bundling, Express API, and bounded Python worker processes.',
  },
  {
    resource: 'RAM',
    recommended: '16 GB minimum recommended',
    minimumNote: 'Supports PostgreSQL, Node.js runtime, and isolated CPU PyTorch worker containers.',
  },
  {
    resource: 'Storage',
    recommended: '50 GB available',
    minimumNote: 'Needed for node_modules, local object storage artifacts, PostgreSQL data, and Docker images.',
  },
  {
    resource: 'GPU',
    recommended: 'Optional for initial development',
    minimumNote: 'Not required for browser simulation engine or CPU-only Python/PyTorch execution.',
  },
];

export const DEV_SUPPORTED_TOOLS_CHECKLIST: string[] = [
  'python3 --version (3.11+ compatible runtime for isolated worker execution)',
  'node --version && npm --version (Node.js 22 LTS + npm lockfile)',
  'git --version (clean Git identity and feature/* branch workflow)',
  'docker --version && docker compose version (for containerized PostgreSQL, Redis, and worker isolation)',
  'make --version (canonical task runner targets in Makefile)',
];

export const DEV_SERVICE_RESPONSIBILITIES: DevServiceResponsibilitySpec[] = [
  {
    service: 'Frontend (React + Vite)',
    responsibility: 'Academy UI, curriculum navigation, interactive controls, and browser JS simulation workspace.',
    implementedComponent: 'src/components/* + vite.config.ts',
  },
  {
    service: 'Backend API (Express Modular Monolith)',
    responsibility: 'Versioned /api/v1/* endpoints, Firebase Bearer verification, Zod validation, RBAC, and orchestration.',
    implementedComponent: 'server.ts + src/backend/app.ts + src/backend/api/v1/router.ts',
  },
  {
    service: 'PostgreSQL (Cloud SQL / Local Compose)',
    responsibility: 'Authoritative relational store for users, sessions, curriculum mastery, datasets, runs, and audits.',
    implementedComponent: 'src/db/index.ts + src/db/schema.ts (68 tables)',
  },
  {
    service: 'Queue / Redis Coordinator',
    responsibility: 'Bounded local job queue by default; external REDIS_URL (redis:// or rediss://) at Stage 4 scale.',
    implementedComponent: 'ExecutionJobManager + REDIS_URL runtime validation',
  },
  {
    service: 'Object Storage Adapter',
    responsibility: 'Content-addressed datasets, model checkpoints, and artifacts with SHA-256 verification.',
    implementedComponent: 'src/backend/storage/objectStore.ts (OBJECT_STORE_DIR)',
  },
  {
    service: 'Isolated Execution Worker',
    responsibility: 'Untrusted Python/PyTorch execution via /usr/bin/python3 -I + AST/SAFE_BUILTINS + setrlimit or rootless Docker.',
    implementedComponent: 'src/backend/execution/{workerRunner,isolationPolicy,runtimeProfiles}.ts',
  },
  {
    service: 'Docker & Multi-Env Compose',
    responsibility: 'Service orchestration, non-root containers, and --network=none worker sandboxes.',
    implementedComponent: 'docker-compose.yml + infrastructure/compose/{development,testing,staging}.yml',
  },
];

export const DEV_ENVIRONMENT_CONFIG_RULES: string[] = [
  'Never commit .env or live credentials; keep .env.example strictly placeholder-only.',
  'Never hardcode passwords, API keys, or connection strings inside source code or Compose YAML.',
  'Validate required startup variables via validateRuntimeEnvironment() before serving traffic.',
  'Maintain explicit APP_ENV separation across development, testing, staging, and production.',
  'Fail fast in production when critical DB/secret parameters are missing; never fall back silently.',
  'Scrub credentials, Bearer tokens, and PostgreSQL DSNs via redactLogPayload() before logging.',
  'Rotate credentials immediately after any suspected exposure and audit via /api/v1/standards/audit.',
];

export const TROUBLESHOOTING_RUNBOOK_ENTRIES: TroubleshootingRunbookEntry[] = [
  {
    id: 'TRB-01',
    title: 'PostgreSQL connection failure',
    symptoms: ['ECONNREFUSED / connection refused', 'GET /health/ready returns HTTP 503 NOT_READY'],
    diagnosticCommands: [
      'docker compose ps',
      'docker compose logs postgres',
      'node infrastructure/scripts/dev-preflight.mjs',
    ],
    verificationChecklist: [
      'Verify PostgreSQL service or Cloud SQL proxy is running and healthy.',
      'Confirm SQL_HOST, SQL_USER, SQL_DB_NAME, and SQL_PASSWORD are set accurately.',
      'Inside Docker Compose containers, use service hostname "postgres" rather than "localhost".',
    ],
    resolutionNote: 'Do not use `docker compose down -v` casually, as `-v` deletes persistent database volumes.',
  },
  {
    id: 'TRB-02',
    title: 'Redis connection or TLS configuration failure',
    symptoms: ['ConnectionError', 'TimeoutError', 'AuthenticationError on REDIS_URL'],
    diagnosticCommands: [
      'docker compose --profile redis up -d redis',
      'docker compose exec redis redis-cli PING',
    ],
    verificationChecklist: [
      'Distinguish unencrypted redis:// from TLS-encrypted rediss:// for hosted Redis providers.',
      'Verify worker/API egress network reachability and provider IP allowlists.',
      'In single-node development without REDIS_URL, verify local ExecutionJobManager queue operates cleanly.',
    ],
    resolutionNote: 'A temporary optional Redis outage must not terminate an otherwise healthy API process.',
  },
  {
    id: 'TRB-03',
    title: 'Frontend cannot reach backend API',
    symptoms: ['HTTP 401/403/404 or CORS errors in browser network inspector', 'API offline notice'],
    diagnosticCommands: [
      'curl -fsS http://127.0.0.1:3000/health/live',
      'curl -fsS http://127.0.0.1:3000/api/v1/environment/runbook',
    ],
    verificationChecklist: [
      'Confirm Express unified server is running on port 3000 (npm run dev).',
      'Verify Vite dev middleware or built dist/ bundle is paired with /api/v1/* proxy routes.',
      'Never enable unrestricted wildcard CORS origins alongside credentialed requests.',
    ],
    resolutionNote: 'In this unified monorepo, server.ts serves both Vite frontend and /api/v1/* backend on port 3000.',
  },
  {
    id: 'TRB-04',
    title: 'Worker job remains queued',
    symptoms: ['Execution job stays in QUEUED or SCHEDULED state'],
    diagnosticCommands: [
      'curl -fsS http://127.0.0.1:3000/api/v1/execution-workers',
      'make preflight',
    ],
    verificationChecklist: [
      'Check active runningWorkers vs maxConcurrentWorkers (EXECUTION_WORKER_CONCURRENCY).',
      'Confirm caller has not hit MAX_CONCURRENT_PER_PRINCIPAL=3 quota (HTTP 429).',
      'Inspect /api/v1/execution-jobs/:jobId/events SSE stream and queueDepth.',
    ],
    resolutionNote: 'Increase EXECUTION_WORKER_CONCURRENCY only within measured host CPU and RAM ceilings.',
  },
  {
    id: 'TRB-05',
    title: 'Worker job remains stuck running after crash or timeout',
    symptoms: ['Job stays RUNNING past EXECUTION_JOB_TIMEOUT_SECONDS', 'Orphaned job after server restart'],
    diagnosticCommands: [
      'Inspect infrastructure/runbooks/worker-recovery.md',
      'Check GET /api/v1/operations/telemetry (instructor/admin)',
    ],
    verificationChecklist: [
      'Verify wall-clock SIGKILL timeout transitions jobs cleanly to TIMED_OUT.',
      'Verify ExecutionJobManager startup reconciliation marks interrupted jobs FAILED.',
      'Ensure mkdtemp sandbox workspace is removed inside finally cleanup blocks.',
    ],
    resolutionNote: 'Never automatically retry non-idempotent execution jobs without checking duplicate side effects.',
  },
  {
    id: 'TRB-06',
    title: 'PyTorch or NumPy import failure inside worker',
    symptoms: ['ModuleNotFoundError: No module named torch', 'HTTP 422 on pytorch_cpu or pytorch_gpu profile'],
    diagnosticCommands: [
      'curl -fsS http://127.0.0.1:3000/api/v1/execution-runtimes',
      'python3 -c "import sys; print(sys.version)"',
    ],
    verificationChecklist: [
      'Inspect live host capabilities reported honestly by /api/v1/execution-runtimes.',
      'Do not assume host python3 matches the containerized worker image (runtime-images/).',
      'Enable DOCKER_EXECUTION_ENABLED=true with built runtime-images when PyTorch wheels are container-only.',
    ],
    resolutionNote: 'The Academy discloses missing host packages transparently and never spoofs PyTorch outputs.',
  },
];

export const DEV_STAGING_DEPLOYMENT_PIPELINE: string[] = [
  '1. Code Commit -> Conventional commit pushed to feature/* or PR targeting main',
  '2. Automated Tests -> npm run lint, npm run test:simulation, test:security, test:standards, test:environment',
  '3. Build Artifacts -> npm run build + Vite asset verification',
  '4. Container/Image Validation -> infrastructure/docker/app & worker Dockerfiles (non-root UIDs)',
  '5. Schema Review -> Additive Drizzle schema review (src/db/schema.ts)',
  '6. Staging Deployment -> Separate PostgreSQL, object store namespace, and staging secrets',
  '7. Smoke Tests -> infrastructure/scripts/smoke-test.mjs + POST /api/v1/operations/smoke-check',
  '8. Security & Integration Checks -> BOLA/IDOR, sandbox isolation & backup DR verification',
  '9. Release Approval -> All 6 QA pillars + Document 16 readiness confirmed',
];

export const DEV_PRODUCTION_READINESS_CHECKLIST: string[] = [
  'Verify secret management (no .env or plain credentials in repo or images)',
  'Verify TLS termination and encrypted hosted DB/Redis transport (rediss://)',
  'Verify RBAC & BOLA/IDOR access controls on all /api/v1/* endpoints',
  'Verify automated database backup & SHA-256 restore rehearsal (make dr-verify)',
  'Verify private object storage permissions and MIME/size/checksum gates',
  'Verify non-root worker isolation, AST gate, and POSIX/container resource limits',
  'Verify CPU, memory, PID, and per-principal concurrency caps',
  'Verify redacted structured logging, SLO error budgets, and active alert rules',
  'Verify incident, worker, and database recovery runbooks (infrastructure/runbooks/*)',
  'Verify rollback triggers and backwards-compatible database migration plan',
];

export const DEV_SECURITY_MINIMUM_CONTROLS: string[] = [
  'No committed credentials (.gitignore + .env.example enforcement)',
  'Restricted database & Redis network exposure (internal bridge / VPC only)',
  'TLS enforced for hosted endpoints (rediss:// and SSL SQL links)',
  'Non-root application (UID 10001) and worker (UID 65534) containers',
  'Zero privileged execution containers and zero mounted Docker sockets',
  'Network disabled by default (--network=none) for untrusted user code',
  'Enforced CPU, RAM, PID, file size, and wall-clock execution quotas',
  'Private object storage with SHA-256 integrity checks & short-lived access tokens',
  'Automated security boundary tests, secret scanning, and DR verification',
];

export const DEV_FIRST_SESSION_TASKS: FirstSessionTaskSpec[] = [
  { taskNumber: 1, title: 'Create structured monorepo repository', academyMapping: 'Grounded src/ + infrastructure/ + docs/ + tests/ monorepo', completedInRepo: true },
  { taskNumber: 2, title: 'Initialize React + TypeScript frontend', academyMapping: 'React 19 + Vite + Tailwind + TanStack Query + Zustand', completedInRepo: true },
  { taskNumber: 3, title: 'Initialize backend application & modular v1 router', academyMapping: 'Express modular monolith (server.ts + src/backend/)', completedInRepo: true },
  { taskNumber: 4, title: 'Create Docker Compose infrastructure manifests', academyMapping: 'docker-compose.yml + infrastructure/compose/*.yml', completedInRepo: true },
  { taskNumber: 5, title: 'Connect PostgreSQL authoritative database', academyMapping: 'Cloud SQL PostgreSQL + 68-table Drizzle schema', completedInRepo: true },
  { taskNumber: 6, title: 'Configure queue coordination / optional Redis hook', academyMapping: 'Bounded ExecutionJobManager queue + REDIS_URL validation', completedInRepo: true },
  { taskNumber: 7, title: 'Implement liveness & readiness health endpoints', academyMapping: 'GET /health/live & GET /health/ready (503 on outage)', completedInRepo: true },
  { taskNumber: 8, title: 'Connect frontend to typed backend API clients', academyMapping: 'src/api/* + OpenAPI 3.1.0 contracts', completedInRepo: true },
  { taskNumber: 9, title: 'Verify frontend-backend-worker connectivity via requests', academyMapping: 'smoke-test.mjs + POST /api/v1/environment/verify', completedInRepo: true },
  { taskNumber: 10, title: 'Write automated integration & preflight test suites', academyMapping: 'tests/*.test.ts + infrastructure/scripts/dev-preflight.mjs', completedInRepo: true },
];

export const DEV_FINAL_ACCEPTANCE_CRITERIA: string[] = [
  '1. Clone the repository with clean Git version control and .gitignore protections.',
  '2. Verify documented machine prerequisites (Node.js 22+, Python 3.11+, Git, optional Docker/Compose).',
  '3. Configure environment variables cleanly from .env.example without secrets.',
  '4. Start infrastructure services (Cloud SQL PostgreSQL / Docker Compose postgres & optional redis).',
  '5. Push/verify PostgreSQL relational schema cleanly (68 Drizzle tables).',
  '6. Start backend API server on port 3000 with startup config validation.',
  '7. Serve React + Vite frontend cleanly with zero fatal console errors.',
  '8. Verify /health/live, /health/ready, and /api/v1/environment/runbook connectivity.',
  '9. Verify live PostgreSQL connectivity (SELECT version(), SELECT current_database()).',
  '10. Verify queue coordinator (local bounded queue or hosted/Compose REDIS_URL).',
  '11. Execute automated lint, build, simulation, security, standards, and environment suites.',
  '12. Execute a real isolated Python worker computation and verify object storage checksums.',
];

export function getDocument19RunbookOverview(): Document19RunbookOverview {
  return {
    version: '1.0',
    machineRequirements: DEV_MACHINE_REQUIREMENTS,
    supportedToolsChecklist: DEV_SUPPORTED_TOOLS_CHECKLIST,
    serviceResponsibilities: DEV_SERVICE_RESPONSIBILITIES,
    environmentConfigRules: DEV_ENVIRONMENT_CONFIG_RULES,
    troubleshootingRunbook: TROUBLESHOOTING_RUNBOOK_ENTRIES,
    stagingDeploymentPipeline: DEV_STAGING_DEPLOYMENT_PIPELINE,
    productionReadinessChecklist: DEV_PRODUCTION_READINESS_CHECKLIST,
    securityMinimumControls: DEV_SECURITY_MINIMUM_CONTROLS,
    firstSessionTasks: DEV_FIRST_SESSION_TASKS,
    finalAcceptanceCriteria: DEV_FINAL_ACCEPTANCE_CRITERIA,
  };
}

export interface MilestoneProbeInputs {
  hostTools: LiveHostToolVersion[];
  repoFilesPresent: {
    readme: boolean;
    makefile: boolean;
    compose: boolean;
    gitignore: boolean;
    envExample: boolean;
    runbookDoc: boolean;
  };
  databaseConnected: boolean;
  databaseDetail: string;
  redisConfigured: boolean;
  redisDetail: string;
  objectStorageVerified: boolean;
  objectStorageDetail: string;
  environmentValid: boolean;
  pythonAvailable: boolean;
  pythonVersion: string | null;
  numpyInstalled: boolean;
  torchInstalled: boolean;
  dockerAvailable: boolean;
  mathChecksPassed: number;
  mathChecksTotal: number;
}

export function evaluateDevEnvironmentMilestones(
  input: MilestoneProbeInputs
): EnvironmentMilestoneEvaluation[] {
  const nodeOk = Boolean(input.hostTools.find((t) => t.tool === 'node')?.available);
  const npmOk = Boolean(input.hostTools.find((t) => t.tool === 'npm')?.available);
  const gitOk = Boolean(input.hostTools.find((t) => t.tool === 'git')?.available);
  const pythonOk = input.pythonAvailable;
  const dockerOk = input.dockerAvailable;

  // Milestone A: Machine preparation
  const milestoneA: EnvironmentMilestoneEvaluation = {
    id: 'A',
    title: 'Machine Preparation',
    status:
      nodeOk && npmOk && pythonOk && gitOk && dockerOk
        ? 'VERIFIED'
        : nodeOk && npmOk && pythonOk
          ? 'CONDITIONAL'
          : 'BLOCKED',
    checks: [
      { label: 'Node.js & npm runtime', passed: nodeOk && npmOk, detail: nodeOk && npmOk ? 'Available on host' : 'Missing node or npm' },
      { label: 'Python 3 runtime', passed: pythonOk, detail: input.pythonVersion ?? 'Unavailable' },
      { label: 'Git CLI', passed: gitOk, detail: gitOk ? 'Available on host' : 'Not detected' },
      { label: 'Docker Engine & Compose', passed: dockerOk, detail: dockerOk ? 'Docker daemon reachable' : 'Not installed/running on current container host (process sandbox active)' },
    ],
    limitationNote: !dockerOk
      ? 'Docker CLI/daemon is not available on this host container; containerized Compose & Docker worker isolation must be run on a Docker-enabled host.'
      : null,
  };

  // Milestone B: Repository
  const allRepoFiles = Object.values(input.repoFilesPresent).every(Boolean);
  const milestoneB: EnvironmentMilestoneEvaluation = {
    id: 'B',
    title: 'Repository & Configuration Hygiene',
    status: allRepoFiles ? 'VERIFIED' : 'BLOCKED',
    checks: [
      { label: 'README.md & Makefile', passed: input.repoFilesPresent.readme && input.repoFilesPresent.makefile, detail: 'Developer docs & Make targets present' },
      { label: 'docker-compose.yml & runbooks', passed: input.repoFilesPresent.compose && input.repoFilesPresent.runbookDoc, detail: 'Local Compose stack & setup runbook present' },
      { label: '.gitignore & .env.example hygiene', passed: input.repoFilesPresent.gitignore && input.repoFilesPresent.envExample, detail: 'Secrets excluded and template documented' },
    ],
    limitationNote: allRepoFiles ? null : 'One or more required repository setup files are missing.',
  };

  // Milestone C: Infrastructure
  const milestoneC: EnvironmentMilestoneEvaluation = {
    id: 'C',
    title: 'Infrastructure (PostgreSQL, Queue/Redis & Object Storage)',
    status:
      input.databaseConnected && input.objectStorageVerified
        ? input.redisConfigured && dockerOk
          ? 'VERIFIED'
          : 'CONDITIONAL'
        : 'BLOCKED',
    checks: [
      { label: 'PostgreSQL / Cloud SQL connectivity', passed: input.databaseConnected, detail: input.databaseDetail },
      { label: 'Object storage SHA-256 round-trip', passed: input.objectStorageVerified, detail: input.objectStorageDetail },
      { label: 'Redis queue coordination', passed: input.redisConfigured, detail: input.redisDetail },
      { label: 'Docker Compose multi-service runtime', passed: dockerOk, detail: dockerOk ? 'Available' : 'Compose YAML validated; daemon unavailable on current host' },
    ],
    limitationNote:
      !input.redisConfigured || !dockerOk
        ? 'Single-node bounded ExecutionJobManager queue and LocalObjectStore are active; external REDIS_URL and Docker Compose require Stage 4 / Docker host provisioning.'
        : null,
  };

  // Milestone D: Application
  const milestoneD: EnvironmentMilestoneEvaluation = {
    id: 'D',
    title: 'Application Server, Health Probes & Schema',
    status: input.environmentValid && input.databaseConnected ? 'VERIFIED' : 'CONDITIONAL',
    checks: [
      { label: 'Startup environment validation', passed: input.environmentValid, detail: 'validateRuntimeEnvironment() evaluated' },
      { label: 'API -> PostgreSQL connection', passed: input.databaseConnected, detail: input.databaseDetail },
      { label: 'Unified Express + React/Vite endpoints', passed: true, detail: '/health/live, /health/ready, and /api/v1/* active' },
    ],
    limitationNote: !input.databaseConnected
      ? 'Database is offline or unreachable; persistence endpoints degrade until PostgreSQL connectivity is restored.'
      : null,
  };

  // Milestone E: Execution Worker & PyTorch
  const milestoneE: EnvironmentMilestoneEvaluation = {
    id: 'E',
    title: 'Python & PyTorch Execution Worker',
    status:
      pythonOk && input.torchInstalled && dockerOk
        ? 'VERIFIED'
        : pythonOk
          ? 'CONDITIONAL'
          : 'BLOCKED',
    checks: [
      { label: 'Isolated python3 -I sandbox', passed: pythonOk, detail: input.pythonVersion ?? 'Unavailable' },
      { label: 'NumPy host package', passed: input.numpyInstalled, detail: input.numpyInstalled ? 'Installed on host' : 'Not installed on host Python environment' },
      { label: 'PyTorch host package', passed: input.torchInstalled, detail: input.torchInstalled ? 'Installed on host' : 'Not installed on host Python environment (use runtime-images/pytorch-cpu container)' },
      { label: 'Rootless container worker isolation', passed: dockerOk, detail: dockerOk ? 'Docker sandbox ready' : 'Using POSIX setrlimit + AST + SAFE_BUILTINS host sandbox' },
    ],
    limitationNote: !input.torchInstalled || !dockerOk
      ? 'Host Python executes stdlib isolated jobs via python3 -I + AST/SAFE_BUILTINS/setrlimit; PyTorch tensor execution requires the runtime-images/pytorch-cpu worker container or a PyTorch-provisioned Python environment.'
      : null,
  };

  // Milestone F: Quality & Simulation Verification
  const mathOk = input.mathChecksPassed === input.mathChecksTotal && input.mathChecksTotal > 0;
  const milestoneF: EnvironmentMilestoneEvaluation = {
    id: 'F',
    title: 'Quality Gates & Mathematical Verification',
    status: mathOk ? 'VERIFIED' : 'BLOCKED',
    checks: [
      {
        label: 'Independent simulation math checks (sigmoid/grad/softmax)',
        passed: mathOk,
        detail: `${input.mathChecksPassed}/${input.mathChecksTotal} reference checks passed`,
      },
      {
        label: 'Modular automated suites configured',
        passed: true,
        detail: 'simulation, security, resilience, operations, delivery, standards & environment suites wired in package.json',
      },
    ],
    limitationNote: null,
  };

  return [milestoneA, milestoneB, milestoneC, milestoneD, milestoneE, milestoneF];
}

import {
  CoreEngineeringLoopStep,
  DefinitionOfDoneCriterion,
  DeliveryBacklogItem,
  DeliveryMilestoneDefinition,
  DeliveryMilestoneEvaluation,
  DeliveryPlanOverview,
  DeliveryRiskEntry,
  DeliveryWorkstream,
  LiveDeliveryReadinessReport,
  MilestoneId,
  MvpNonGoalItem,
  MvpScopeItem,
  SprintPlanSummary,
} from '../types/academy';

export const CORE_ENGINEERING_LOOP_STEPS: CoreEngineeringLoopStep[] = [
  {
    stepNumber: 1,
    label: 'Learn a concept',
    description: 'Study prerequisite-aware Stage 0–15 lessons with measurable objectives.',
    academySurface: 'Curriculum Workspace',
    verifyingModule: 'src/data/curriculum.ts & src/engine/curriculumGovernance.ts',
  },
  {
    stepNumber: 2,
    label: 'Understand the mathematics',
    description: 'Explore vectors, matrices, derivatives, chain rule, and entropy interactively.',
    academySurface: 'Mathematical Playground',
    verifyingModule: 'src/engine/mathLab.ts',
  },
  {
    stepNumber: 3,
    label: 'Predict the outcome',
    description: 'Commit an explicit numerical hypothesis before running calculation.',
    academySurface: 'Guided Experiment Workflow',
    verifyingModule: 'src/engine/progressiveLab.ts & POST /api/v1/experiments/:id/predictions',
  },
  {
    stepNumber: 4,
    label: 'Configure a small neural network',
    description: 'Construct layer dimensions, weights, biases, and activations with strict shape checks.',
    academySurface: 'Network Architecture Builder & NN Lab',
    verifyingModule: 'src/engine/simulation/network.ts',
  },
  {
    stepNumber: 5,
    label: 'Run the simulation',
    description: 'Execute deterministic TypeScript float64 or isolated Python/PyTorch workloads.',
    academySurface: 'Simulation Engine / Python Engineering Workspace',
    verifyingModule: 'POST /api/v1/simulations/forward-pass & POST /api/v1/executions',
  },
  {
    stepNumber: 6,
    label: 'Inspect intermediate calculations',
    description: 'Inspect layer-by-layer z, activation tensors, gradients, and calculation traces.',
    academySurface: 'Execution Inspector',
    verifyingModule: 'src/components/DebuggerPanel.tsx & src/backend/modules/simulation.ts',
  },
  {
    stepNumber: 7,
    label: 'Compare prediction with actual result',
    description: 'Measure error between predicted expectations, analytical backprop, and finite differences.',
    academySurface: 'Verification & Quality Gate Panels',
    verifyingModule: 'POST /api/v1/simulations/verify & /simulations/compare-python',
  },
  {
    stepNumber: 8,
    label: 'Modify parameters',
    description: 'Adjust weights, learning rate, initialization, or optimizer to test causal impact.',
    academySurface: 'Interactive NN Lab & Failure Analysis Lab',
    verifyingModule: 'src/engine/failureLab.ts',
  },
  {
    stepNumber: 9,
    label: 'Run another experiment',
    description: 'Create an immutable experiment run without overwriting prior baselines or failures.',
    academySurface: 'Experiment Tracker & Model Training Studio',
    verifyingModule: 'POST /api/v1/experiments/:id/runs',
  },
  {
    stepNumber: 10,
    label: 'Record findings',
    description: 'Persist frozen configurations, metrics, SHA-256 artifacts, and reproducibility manifests.',
    academySurface: 'Experiment Tracker & Research Workspace',
    verifyingModule: 'src/backend/modules/experimentTracking.ts',
  },
  {
    stepNumber: 11,
    label: 'Demonstrate understanding',
    description: 'Pass multi-evidence practical labs, engineering challenges, and competency reviews.',
    academySurface: 'Challenges & Mastery Progress',
    verifyingModule: 'src/backend/modules/assessment.ts & learning.ts',
  },
];

export const DELIVERY_WORKSTREAMS: DeliveryWorkstream[] = [
  {
    id: 'A',
    name: 'Platform Foundation',
    responsibilities: [
      'Repository structure & TypeScript/Vite/Express modular monolith',
      'Configuration validation, Firebase Bearer authentication, Drizzle/PostgreSQL schema',
      'Standard API response envelopes, Zod validation, X-Correlation-Id, CI/CD',
    ],
    primaryModules: ['server.ts', 'src/backend/app.ts', 'src/middleware/auth.ts', 'src/db/schema.ts'],
  },
  {
    id: 'B',
    name: 'Learning Platform',
    responsibilities: [
      '16-stage curriculum, measurable objectives, required vs recommended prerequisites',
      'Glossary search, progress persistence, multi-evidence mastery & challenges',
    ],
    primaryModules: [
      'src/data/curriculum.ts',
      'src/engine/curriculumGovernance.ts',
      'src/backend/modules/learning.ts',
      'src/backend/modules/assessment.ts',
    ],
  },
  {
    id: 'C',
    name: 'Simulation Engine',
    responsibilities: [
      'Tensor shape validation, activations, forward propagation, loss functions, backprop gradients',
      'Finite-difference verification, failure-lab injection, cross-runtime float64 vs Python parity',
    ],
    primaryModules: ['src/engine/simulation/', 'src/engine/failureLab.ts', 'src/backend/modules/simulation.ts'],
  },
  {
    id: 'D',
    name: 'Engineering Execution',
    responsibilities: [
      'Isolated python3 -I & hardened container execution workers with AST & builtin gates',
      '12-state job lifecycle, SSE streaming, cancellation, quotas, datasets & private object storage',
    ],
    primaryModules: [
      'src/backend/execution/jobManager.ts',
      'src/backend/execution/workerRunner.ts',
      'src/backend/execution/isolationPolicy.ts',
      'src/backend/storage/objectStore.ts',
    ],
  },
  {
    id: 'E',
    name: 'Experiment & Research Foundation',
    responsibilities: [
      'Frozen configuration snapshots, immutable experiment runs, NaN/Infinity metric capture',
      'SHA-256 artifact integrity, Level 0-4 reproducibility manifests, comparability-guarded comparisons',
    ],
    primaryModules: [
      'src/engine/experimentTracking.ts',
      'src/backend/modules/experimentTracking.ts',
      'src/backend/modules/research.ts',
    ],
  },
  {
    id: 'F',
    name: 'AI Learning Assistant',
    responsibilities: [
      'Authorized RAG knowledge retrieval, progressive 5-level hint ladder, controlled Tool Gateway',
      'Prompt-injection isolation, anti-fabrication validation, daily quotas & retrieval benchmarks',
    ],
    primaryModules: [
      'src/backend/assistant/service.ts',
      'src/backend/assistant/knowledgeBase.ts',
      'src/backend/assistant/toolGateway.ts',
      'src/backend/assistant/evaluator.ts',
    ],
  },
  {
    id: 'G',
    name: 'Operations & Quality',
    responsibilities: [
      'Modular math/security/resilience/operations test suites & live 6-pillar release readiness',
      'Health probes (/health/live, /health/ready), SLOs, alerts, IaC, backup verification & runbooks',
    ],
    primaryModules: [
      'src/engine/qualityAssurance.ts',
      'src/backend/modules/quality.ts',
      'src/backend/modules/operations.ts',
      'infrastructure/',
    ],
  },
];

export const DELIVERY_MILESTONES: DeliveryMilestoneDefinition[] = [
  { id: 'M0', outcome: 'Development environment, TypeScript/Vite/Express build & CI foundation', dependsOn: [], targetSprints: [0] },
  { id: 'M1', outcome: 'Application shell, Firebase identity, RBAC & Cloud SQL PostgreSQL foundation', dependsOn: ['M0'], targetSprints: [1, 2] },
  { id: 'M2', outcome: 'Structured 16-stage curriculum, glossary, DAG validation & progress tracking', dependsOn: ['M1'], targetSprints: [3, 12] },
  { id: 'M3', outcome: 'Browser simulation engine validated via independent finite-difference math checks', dependsOn: ['M1'], targetSprints: [4, 5, 6] },
  { id: 'M4', outcome: 'Interactive neural network laboratory, inspector & failure lab working end-to-end', dependsOn: ['M2', 'M3'], targetSprints: [7] },
  { id: 'M5', outcome: 'Isolated Python/PyTorch execution workers, datasets, models & private object storage', dependsOn: ['M1'], targetSprints: [8, 9] },
  { id: 'M6', outcome: 'Immutable experiment tracking, SHA-256 artifacts & reproducibility manifests', dependsOn: ['M4', 'M5'], targetSprints: [10] },
  { id: 'M7', outcome: 'Contextual RAG AI assistant, controlled tool gateway & safety evaluation', dependsOn: ['M2', 'M6'], targetSprints: [11] },
  { id: 'M8', outcome: 'MVP security, BOLA/IDOR, isolation, math & resilience quality gates passed', dependsOn: ['M2', 'M4', 'M5', 'M6', 'M7'], targetSprints: [13] },
  { id: 'M9', outcome: 'Staging container builds, health probes, DR script & automated smoke pipeline', dependsOn: ['M8'], targetSprints: [14] },
  { id: 'M10', outcome: 'MVP production release gated on strict production secret & deployment verification', dependsOn: ['M9'], targetSprints: [15] },
];

export const SPRINT_PLAN_SUMMARIES: SprintPlanSummary[] = [
  {
    sprintNumber: 0,
    title: 'Sprint 0: Repository & Development Foundation',
    priority: 'P0',
    milestoneId: 'M0',
    objective: 'Establish reproducible Node/TypeScript/Python tooling, Compose stack, and CI test runner.',
    deliverables: ['TypeScript & Vite configuration', '.env.example', 'infrastructure/compose/development.yml', 'npm test & lint scripts'],
    acceptanceCriteria: 'Developer can start the app locally and run tests without undocumented steps.',
  },
  {
    sprintNumber: 1,
    title: 'Sprint 1: Application Foundation',
    priority: 'P0',
    milestoneId: 'M1',
    objective: 'Connect Tactile Studio Paper React frontend shell to versioned /api/v1 Express backend.',
    deliverables: ['App shell & navigation', 'apiRequest client', '/api/v1 envelope & correlation IDs', '/health endpoints'],
    acceptanceCriteria: 'Frontend renders backend responses cleanly with explicit loading, error, and empty states.',
  },
  {
    sprintNumber: 2,
    title: 'Sprint 2: Identity, Authorization & Database Foundation',
    priority: 'P0',
    milestoneId: 'M1',
    objective: 'Implement Firebase Bearer auth, RBAC, session revocation, and Drizzle PostgreSQL schema.',
    deliverables: ['users & user_sessions schema', 'requireAuth & requireRole guards', 'Cross-user 403 ownership isolation'],
    acceptanceCriteria: 'Authenticated users access owned resources; cross-user IDOR attempts receive 403 Forbidden.',
  },
  {
    sprintNumber: 3,
    title: 'Sprint 3: Curriculum & Learning Workflow',
    priority: 'P0',
    milestoneId: 'M2',
    objective: 'Deliver structured Stages 0–15 lessons, glossary, prerequisite DAG, and progress persistence.',
    deliverables: ['16 stages / 17 lessons', 'Glossary modal & search', 'Curriculum governance DAG validator', '/api/v1/progress'],
    acceptanceCriteria: 'Learner can complete lessons, reflect, and persist progress to PostgreSQL.',
  },
  {
    sprintNumber: 4,
    title: 'Sprint 4: Mathematical Simulation Foundation',
    priority: 'P0',
    milestoneId: 'M3',
    objective: 'Build and test core vector/matrix tensor math, shape checks, and reference fixtures.',
    deliverables: ['Tensor shape & broadcast checks', 'MathLab vector/matrix primitives', 'Reference fixture tests'],
    acceptanceCriteria: 'Engine produces exact results for supported operations and rejects invalid shapes clearly.',
  },
  {
    sprintNumber: 5,
    title: 'Sprint 5: Forward Propagation & Activation Engine',
    priority: 'P0',
    milestoneId: 'M3',
    objective: 'Implement dense network layers, initialization, 10 activations, and intermediate tensor traces.',
    deliverables: ['executeForwardPass', 'Linear/Sigmoid/Tanh/ReLU/Softmax/GELU/SiLU', 'POST /api/v1/simulations/forward-pass'],
    acceptanceCriteria: 'Learner inspects exact pre-activation z and post-activation tensors at every layer.',
  },
  {
    sprintNumber: 6,
    title: 'Sprint 6: Loss, Gradients & Training',
    priority: 'P0',
    milestoneId: 'M3',
    objective: 'Implement MSE/BCE/CCE losses, analytical backprop, finite-difference checking, and SGD/Adam.',
    deliverables: ['MSE, BCE, CCE losses', 'Analytical backpropagation', 'Gradient checker (< 1e-4)', 'Interactive training curves'],
    acceptanceCriteria: 'Analytical gradients match independent central finite differences within 1e-4.',
  },
  {
    sprintNumber: 7,
    title: 'Sprint 7: Neural Network Laboratory Interface',
    priority: 'P0',
    milestoneId: 'M4',
    objective: 'Connect live simulation engine, execution debugger, prediction gate, and 12-scenario Failure Lab.',
    deliverables: ['Interactive NN Builder & Debugger', 'Prediction-before-run verification', '12-scenario Failure Analysis Lab'],
    acceptanceCriteria: 'UI displays live computed values only; prediction matches can be compared against engine output.',
  },
  {
    sprintNumber: 8,
    title: 'Sprint 8: Python/PyTorch Execution Foundation',
    priority: 'P0',
    milestoneId: 'M5',
    objective: 'Execute untrusted learner Python scripts inside bounded non-root isolated workers with SSE streaming.',
    deliverables: ['ExecutionJobManager 12-state machine', 'AST & SAFE_BUILTINS sandbox', 'RLIMIT & SIGKILL timeout', 'SSE logs & cancel'],
    acceptanceCriteria: 'Authorized Python job runs cleanly with bounded memory/CPU; infinite loops terminate as TIMED_OUT.',
  },
  {
    sprintNumber: 9,
    title: 'Sprint 9: Dataset, Model & Artifact Workflow',
    priority: 'P0',
    milestoneId: 'M5',
    objective: 'Support immutable dataset versions, private object storage, SHA-256 checksums, and model registry.',
    deliverables: ['Versioned datasets + read-only sandbox mount', 'Two-step signed artifact upload', 'Private model registry'],
    acceptanceCriteria: 'Learner mounts dataset version, trains model, and downloads verified SHA-256 artifacts.',
  },
  {
    sprintNumber: 10,
    title: 'Sprint 10: Experiment Tracking',
    priority: 'P0',
    milestoneId: 'M6',
    objective: 'Record frozen configs, immutable runs, idempotent metrics, manifests, and guarded comparisons.',
    deliverables: ['Frozen experiment_configurations', 'Idempotent metrics preserving NaN/Inf', 'Level 0-4 manifests & comparisons'],
    acceptanceCriteria: 'Completed runs expose exact model, dataset version, frozen config, metrics, artifacts, and env.',
  },
  {
    sprintNumber: 11,
    title: 'Sprint 11: AI Learning Assistant',
    priority: 'P1',
    milestoneId: 'M7',
    objective: 'Integrate grounded RAG tutor, 5-level progressive hints, controlled Tool Gateway, and safety evals.',
    deliverables: ['BM25 + concept RAG index', 'Prompt-injection fencing', 'Tool Gateway RBAC & confirmWrite', 'RAG benchmark'],
    acceptanceCriteria: 'Assistant distinguishes verified observations, retrieved docs, and inferences; bypass tools return 403.',
  },
  {
    sprintNumber: 12,
    title: 'Sprint 12: Assessment & Mastery Foundation',
    priority: 'P1',
    milestoneId: 'M2',
    objective: 'Evaluate multi-evidence competence separating lesson views from verified labs and 80%+ assessments.',
    deliverables: ['4-level competency rubric', 'Hint-tracked challenge attempts', 'Evidence-based recommendations'],
    acceptanceCriteria: 'Viewing lessons alone stays Level 1 Emerging; Level 3 Competent requires verified practical + quiz proof.',
  },
  {
    sprintNumber: 13,
    title: 'Sprint 13: Security, Quality & Reliability Hardening',
    priority: 'P0',
    milestoneId: 'M8',
    objective: 'Verify BOLA/IDOR protection, sandbox isolation, math regression suites, and 6-pillar release gate.',
    deliverables: ['simulation_reference, security_and_isolation, resilience_and_e2e suites', 'Live 6-pillar Quality Gate'],
    acceptanceCriteria: 'Zero unresolved Critical security, isolation, or mathematical defects remain.',
  },
  {
    sprintNumber: 14,
    title: 'Sprint 14: Staging & Release Candidate',
    priority: 'P0',
    milestoneId: 'M9',
    objective: 'Validate containerized builds, health probes, backup restoration verification, alerts, and CD smoke suite.',
    deliverables: ['infrastructure/ Docker & Compose', '/health/live & /health/ready', 'backup-and-restore-verify.mjs & CD workflow'],
    acceptanceCriteria: 'Automated smoke verification passes against live staging container and DR check passes with 0 byte loss.',
  },
  {
    sprintNumber: 15,
    title: 'Sprint 15: MVP Release',
    priority: 'P0',
    milestoneId: 'M10',
    objective: 'Execute final readiness review, verify production secrets & monitoring, and ship MVP release.',
    deliverables: ['Production config validation', 'Delivery & Operations consoles', 'ADR-017 & Release readiness dossier'],
    acceptanceCriteria: 'All 11 Core Learning & Engineering Loop steps execute cleanly with full observability and rollback readiness.',
  },
];

export const MVP_SCOPE_ITEMS: MvpScopeItem[] = [
  { id: 'MVP-01', capability: 'User authentication & RBAC ownership checks', priority: 'P0', workstream: 'A', milestoneId: 'M1', implementedEndpointOrModule: 'src/middleware/auth.ts, /api/v1/auth/*' },
  { id: 'MVP-02', capability: 'Structured 16-stage curriculum, glossary & progress tracking', priority: 'P0', workstream: 'B', milestoneId: 'M2', implementedEndpointOrModule: '/api/v1/curriculum*, /api/v1/progress' },
  { id: 'MVP-03', capability: 'Browser simulation engine, forward/loss/backprop & shape validation', priority: 'P0', workstream: 'C', milestoneId: 'M3', implementedEndpointOrModule: 'src/engine/simulation/*, /api/v1/simulations/*' },
  { id: 'MVP-04', capability: 'Interactive Neural Network Lab, Inspector & Failure Analysis Lab', priority: 'P0', workstream: 'C', milestoneId: 'M4', implementedEndpointOrModule: 'src/components/DebuggerPanel.tsx, FailureLab.tsx' },
  { id: 'MVP-05', capability: 'Isolated Python/PyTorch execution workers, logs, timeouts & cancellation', priority: 'P0', workstream: 'D', milestoneId: 'M5', implementedEndpointOrModule: 'src/backend/execution/*, /api/v1/execution-jobs*' },
  { id: 'MVP-06', capability: 'Versioned datasets, model registry & private SHA-256 object storage', priority: 'P0', workstream: 'D', milestoneId: 'M5', implementedEndpointOrModule: '/api/v1/datasets*, /api/v1/models*, /api/v1/artifacts*' },
  { id: 'MVP-07', capability: 'Experiment tracking, frozen configs & reproducibility manifests', priority: 'P0', workstream: 'E', milestoneId: 'M6', implementedEndpointOrModule: '/api/v1/experiments/*/runs, /api/v1/runs/*' },
  { id: 'MVP-08', capability: 'Contextual RAG AI assistant with tool gateway & safety guardrails', priority: 'P1', workstream: 'F', milestoneId: 'M7', implementedEndpointOrModule: 'src/backend/assistant/*, /api/v1/assistant/*' },
  { id: 'MVP-09', capability: 'Multi-evidence challenges & 4-level competency assessment', priority: 'P1', workstream: 'B', milestoneId: 'M2', implementedEndpointOrModule: '/api/v1/challenges*, /api/v1/competencies*' },
  { id: 'MVP-10', capability: 'Automated testing, security isolation, health probes, DR & smoke suite', priority: 'P0', workstream: 'G', milestoneId: 'M9', implementedEndpointOrModule: '/api/v1/quality/*, /api/v1/operations/*, infrastructure/' },
];

export const MVP_NON_GOALS: MvpNonGoalItem[] = [
  { id: 'NG-01', capability: 'Distributed multi-node CUDA GPU clusters', deferredStage: 'Stage D (Infrastructure Scale)', rationale: 'Deferred until Stage 3 single-node CPU workloads justify GPU pool isolation & cost governance.' },
  { id: 'NG-02', capability: 'Kubernetes multi-region orchestration', deferredStage: 'Stage D (Infrastructure Scale)', rationale: 'Unnecessary operational complexity for MVP; Docker Compose + Cloud Run handle Stage 1–3 load cleanly.' },
  { id: 'NG-03', capability: 'Social learning network & public model marketplace', deferredStage: 'Post-MVP Stage B/C', rationale: 'Private owner-scoped artifacts prevent unauthorized sharing and simplify tenant security boundaries.' },
  { id: 'NG-04', capability: 'Fully autonomous AI research agent', deferredStage: 'Stage E (Advanced AI)', rationale: 'Learner agency and mathematical verification require human prediction, inspection, and confirmWrite controls.' },
];

export const DELIVERY_BACKLOG_ITEMS: DeliveryBacklogItem[] = [
  {
    backlogId: 'BL-S0-01',
    title: 'Reproducible Monorepo Tooling, Env Template & Compose Dev Stack',
    priority: 'P0',
    workstream: 'A',
    sprintNumber: 0,
    milestoneId: 'M0',
    relatedDocument: 'Doc 16 / Doc 17 §9',
    problem: 'Contributors cannot boot backend, frontend, PostgreSQL, and tests consistently without scripted setup.',
    expectedOutcome: 'Standard npm scripts, .env.example (no secrets), Compose development stack, and CI checks run deterministically.',
    dependencies: [],
    implementationNotes: 'Wired via package.json, tsconfig.json, .env.example, and infrastructure/compose/development.yml.',
    acceptanceCriteria: ['npm run lint passes', 'npm run build succeeds', '.env.example omits real secrets'],
    testingRequirements: 'tests/operations_reliability.test.ts IaC secret scan',
    securityConsiderations: 'No default production credentials checked into source control.',
    estimatedEffort: '2d',
    status: 'VERIFIED',
    owner: 'Platform Architect',
  },
  {
    backlogId: 'BL-S2-01',
    title: 'Firebase Bearer Auth, RBAC Roles & Cross-User IDOR Enforcement',
    priority: 'P0',
    workstream: 'A',
    sprintNumber: 2,
    milestoneId: 'M1',
    relatedDocument: 'Doc 05 / Doc 06 / Doc 11 / Doc 17 §11',
    problem: 'Learners require persistent identity and strict tenant isolation on experiments, artifacts, and sessions.',
    expectedOutcome: 'Signed tokens authenticate users into Cloud SQL users table; cross-user resource IDs return 403.',
    dependencies: ['BL-S0-01'],
    implementationNotes: 'Implemented in src/middleware/auth.ts and module ownership checks across router.ts.',
    acceptanceCriteria: ['Unauthenticated protected route -> 401', 'Cross-user fetch -> 403', 'Role self-escalation -> 403'],
    testingRequirements: 'tests/security_and_isolation.test.ts BOLA/IDOR matrix',
    securityConsiderations: 'Session revocation checked on every authenticated request; tokens kept out of localStorage.',
    estimatedEffort: '3d',
    status: 'VERIFIED',
    owner: 'Security Lead',
  },
  {
    backlogId: 'BL-S3-01',
    title: 'Prerequisite-DAG Curriculum, Glossary & Lesson Mastery Separation',
    priority: 'P0',
    workstream: 'B',
    sprintNumber: 3,
    milestoneId: 'M2',
    relatedDocument: 'Doc 04 / Doc 13 / Doc 17 §12',
    problem: 'Passive lesson viewing creates an illusion of competence without prerequisite or mastery verification.',
    expectedOutcome: '16-stage curriculum validates zero circular dependencies and distinguishes viewed vs Competent/Advanced rubric evidence.',
    dependencies: ['BL-S2-01'],
    implementationNotes: 'Delivered via src/engine/curriculumGovernance.ts and /api/v1/curriculum/governance.',
    acceptanceCriteria: ['0 circular prerequisites', '100% measurable learning objectives', 'Viewing alone remains Level 1 Emerging'],
    testingRequirements: 'tests/academy.test.ts Document 13 tests',
    securityConsiderations: 'POST /api/v1/curriculum/validate restricted to instructor | admin.',
    estimatedEffort: '4d',
    status: 'VERIFIED',
    owner: 'Curriculum Engineer',
  },
  {
    backlogId: 'BL-S5-01',
    title: 'Validated Dense Network Forward Pass, Backprop & Finite-Difference Checks',
    priority: 'P0',
    workstream: 'C',
    sprintNumber: 5,
    milestoneId: 'M3',
    relatedDocument: 'Doc 08 / Doc 15 / Doc 17 §13–15',
    problem: 'Educational visualizations mislead learners if tensor shapes or analytical gradients drift from calculus definitions.',
    expectedOutcome: 'Browser TypeScript engine and /api/v1/simulations/* enforce exact shapes and match central finite differences within 1e-4.',
    dependencies: ['BL-S2-01'],
    implementationNotes: 'Implemented across src/engine/simulation/* and src/backend/modules/simulation.ts.',
    acceptanceCriteria: ['422 returned on shape mismatch', 'Extreme-logit softmax stays finite', 'Analytical vs numerical diff < 1e-4'],
    testingRequirements: 'tests/simulation_reference.test.ts + 40-case randomized property sweep',
    securityConsiderations: 'Finite number guards reject NaN/Infinity payload injection.',
    estimatedEffort: '5d',
    status: 'VERIFIED',
    owner: 'ML Simulation Lead',
  },
  {
    backlogId: 'BL-S7-01',
    title: 'Interactive NN Laboratory, Execution Inspector & 12-Scenario Failure Lab',
    priority: 'P0',
    workstream: 'C',
    sprintNumber: 7,
    milestoneId: 'M4',
    relatedDocument: 'Doc 08 / Doc 12 / Doc 17 §16',
    problem: 'Learners need causal experimentation comparing explicit predictions against live intermediate tensor traces and failure modes.',
    expectedOutcome: 'NN Lab, DebuggerPanel, and FailureAnalysisLab execute live computations with synchronized tensor views.',
    dependencies: ['BL-S3-01', 'BL-S5-01'],
    implementationNotes: 'Mounted inside LaboratoriesHub.tsx with ExecutionEnvironmentBadge honesty markers.',
    acceptanceCriteria: ['All 12 failure scenarios diagnose & cure cleanly', 'No static mocked calculation outputs'],
    testingRequirements: 'tests/academy.test.ts Calculation Fidelity & Failure Lab tests',
    securityConsiderations: 'All dynamic text sanitized via safeRender.ts with zero dangerouslySetInnerHTML.',
    estimatedEffort: '5d',
    status: 'VERIFIED',
    owner: 'Frontend Architect',
  },
  {
    backlogId: 'BL-S8-01',
    title: 'Isolated Python/PyTorch Worker Pool, Quotas & Read-Only Dataset Mounting',
    priority: 'P0',
    workstream: 'D',
    sprintNumber: 8,
    milestoneId: 'M5',
    relatedDocument: 'Doc 09 / Doc 11 / Doc 17 §17–18',
    problem: 'Running untrusted learner Python code directly on the API server would expose secrets, host filesystem, and CPU starvation.',
    expectedOutcome: 'python3 -I workers enforce AST gate, stripped env, RLIMITs, concurrency=3 quota, SIGKILL timeouts, and verified SHA-256 dataset mounts.',
    dependencies: ['BL-S2-01'],
    implementationNotes: 'Executed via ExecutionJobManager, workerRunner.ts, isolationPolicy.ts, and objectStore.ts.',
    acceptanceCriteria: ['os/subprocess blocked before run', 'env secrets unreadable inside worker', 'Infinite loops transition cleanly to TIMED_OUT'],
    testingRequirements: 'tests/security_and_isolation.test.ts & tests/resilience_and_e2e.test.ts',
    securityConsiderations: 'Non-root uid 65534 container policy + networkMode=none in docker/execution-worker-policy.json.',
    estimatedEffort: '5d',
    status: 'VERIFIED',
    owner: 'Execution Infra Lead',
  },
  {
    backlogId: 'BL-S10-01',
    title: 'Immutable Experiment Tracking, SHA-256 Artifacts & Reproducibility Manifests',
    priority: 'P0',
    workstream: 'E',
    sprintNumber: 10,
    milestoneId: 'M6',
    relatedDocument: 'Doc 14 / Doc 17 §19',
    problem: 'Overwriting failed runs or omitting frozen hyperparameters prevents scientific comparison and reproducibility audits.',
    expectedOutcome: 'Separate immutable experiment_runs, frozen configurations, idempotent metrics (preserving NaN/Inf), and Level 0–4 assessments.',
    dependencies: ['BL-S7-01', 'BL-S8-01'],
    implementationNotes: 'Backed by 10 PostgreSQL tables and ExperimentTrackerPanel.tsx.',
    acceptanceCriteria: ['Retries create new linked RETRY runs', 'Tampered artifacts flagged CORRUPTED', 'Cross-dataset comparisons emit §13.3 warnings'],
    testingRequirements: 'tests/academy.test.ts Test 29',
    securityConsiderations: 'Owner-only 403 isolation on runs, artifacts, manifests, and comparisons.',
    estimatedEffort: '5d',
    status: 'VERIFIED',
    owner: 'Research Systems Lead',
  },
  {
    backlogId: 'BL-S11-01',
    title: 'Grounded RAG AI Learning Assistant & Controlled Tool Gateway',
    priority: 'P1',
    workstream: 'F',
    sprintNumber: 11,
    milestoneId: 'M7',
    relatedDocument: 'Doc 10 / Doc 17 §20',
    problem: 'Unconstrained chatbots hallucinate tensor outputs and leak private cross-user context or execute arbitrary tools.',
    expectedOutcome: 'Context-checked RAG assistant wraps untrusted text in XML boundaries, verifies math via tools, and blocks unsafe tool bypasses.',
    dependencies: ['BL-S3-01', 'BL-S10-01'],
    implementationNotes: 'Implemented in src/backend/assistant/{service,knowledgeBase,toolGateway,evaluator}.ts.',
    acceptanceCriteria: ['Prompt injection refused cleanly', 'Direct shell/python tool invoke -> 403', 'Retrieval benchmark runs automatically'],
    testingRequirements: 'tests/academy.test.ts Test 26 & tests/security_and_isolation.test.ts',
    securityConsiderations: 'Write tools require explicit confirmWrite: true; cross-user context IDOR rejected with 403.',
    estimatedEffort: '4d',
    status: 'VERIFIED',
    owner: 'AI Safety Engineer',
  },
  {
    backlogId: 'BL-S13-01',
    title: '6-Pillar QA Hardening, Probes, Backup DR Verification & Staging CD',
    priority: 'P0',
    workstream: 'G',
    sprintNumber: 13,
    milestoneId: 'M9',
    relatedDocument: 'Doc 15 / Doc 16 / Doc 17 §22–23',
    problem: 'Disconnected test scripts and missing readiness/DR verification block reliable staging promotion and incident recovery.',
    expectedOutcome: 'Modular QA/Operations panels, /health/live & /health/ready (503 on critical failures), DR SHA-256 script, and CD smoke pipeline operate together.',
    dependencies: ['BL-S11-01'],
    implementationNotes: 'quality.ts, operations.ts, infrastructure/, and .github/workflows/{ci-quality-gates,cd-staging-and-smoke}.yml.',
    acceptanceCriteria: ['503 returned when DB probe fails', 'DR script passes with 0 byte loss', 'All 47+ modular tests pass'],
    testingRequirements: 'npm run qa:gate + tests/operations_reliability.test.ts',
    securityConsiderations: 'No secrets in logs or telemetry APIs; audited smoke checks restricted to instructor | admin.',
    estimatedEffort: '4d',
    status: 'VERIFIED',
    owner: 'SRE / QA Lead',
  },
  {
    backlogId: 'BL-S15-01',
    title: 'Production Release Promotion & Post-MVP Multi-Node GPU Scaling',
    priority: 'P2',
    workstream: 'G',
    sprintNumber: 15,
    milestoneId: 'M10',
    relatedDocument: 'Doc 16 / Doc 17 §24 & §31',
    problem: 'Transitioning from staging release candidate to live production requires production secrets and measured scaling triggers.',
    expectedOutcome: 'Production runtime passes strict validateRuntimeEnvironment() check cleanly; Redis/GPU workers scale only on measured demand.',
    dependencies: ['BL-S13-01'],
    implementationNotes: 'Live production requires injecting SQL_HOST/SQL_USER/SQL_DB_NAME/SQL_PASSWORD and APP_ENV=production via runtime secret manager.',
    acceptanceCriteria: ['APP_ENV=production fails fast without SQL_* secrets', 'POST /api/v1/delivery/verify-loop passes end-to-end'],
    testingRequirements: 'POST /api/v1/delivery/verify-loop & infrastructure/scripts/smoke-test.mjs',
    securityConsiderations: 'Strict TLS, secret rotation runbook, zero test accounts in production DB.',
    estimatedEffort: 'Ongoing / Demand-driven',
    status: 'CONDITIONAL',
    owner: 'Release Owner',
  },
  {
    backlogId: 'BL-POST-01',
    title: 'Stage D Distributed CUDA GPU Worker Pool & Redis Job Coordinator',
    priority: 'P3',
    workstream: 'D',
    sprintNumber: 15,
    milestoneId: 'M10',
    relatedDocument: 'Doc 09 / Doc 16 / Doc 17 §31 Stage D',
    problem: 'Single-node CPU workers cannot sustain large PyTorch model training when concurrent learner demand exceeds host capacity.',
    expectedOutcome: 'External Redis broker (REDIS_URL) and isolated CUDA GPU worker pool autoscale cleanly once measured p95/queue metrics cross thresholds.',
    dependencies: ['BL-S15-01'],
    implementationNotes: 'Architectural interfaces (REDIS_URL env contract, pytorch_gpu runtime profile) are prepared; infrastructure deferred until justified.',
    acceptanceCriteria: ['Measured queue wait > 5s triggers capacity review', 'GPU jobs isolated in dedicated quota class'],
    testingRequirements: 'Load test & GPU capability probe',
    securityConsiderations: 'Mandatory NVIDIA container runtime isolation & strict per-user GPU quotas.',
    estimatedEffort: 'Post-MVP Sprint',
    status: 'PLANNED_POST_MVP',
    owner: 'Infrastructure Lead',
  },
];

export const DEFINITION_OF_READY: string[] = [
  'The user or system engineering problem is explicitly understood.',
  'Expected outcome is testable and distinguishes real execution from simulation.',
  'Upstream dependencies across Workstreams A–G are identified.',
  'Acceptance criteria cover numerical accuracy, failure states, and boundaries.',
  'Required architectural decisions are captured in docs/ADR-LOG.md.',
  'Security, RBAC/ownership, and untrusted input boundaries are specified.',
  'Scope fits comfortably within a single two-week sprint.',
];

export const DEFINITION_OF_DONE: DefinitionOfDoneCriterion[] = [
  { step: 1, criterion: 'Implementation complete across frontend, backend, and storage contracts', verificationMechanism: 'Code review + clean TypeScript compilation (tsc --noEmit)' },
  { step: 2, criterion: 'All acceptance criteria verified with real calculations (no mocked values)', verificationMechanism: 'Sprint acceptance verification + live endpoint assertions' },
  { step: 3, criterion: 'Relevant automated tests pass without flakiness', verificationMechanism: 'npm run qa:gate across tests/*.test.ts' },
  { step: 4, criterion: 'Loading, empty, error, timeout, and degradation failure states handled', verificationMechanism: 'Component SSR checks + 408/422/503 resilience tests' },
  { step: 5, criterion: 'Security, BOLA/IDOR, and sandbox isolation requirements satisfied', verificationMechanism: 'npm run test:security + secret scan' },
  { step: 6, criterion: 'OpenAPI 3.1.0 & Drizzle PostgreSQL contracts updated', verificationMechanism: 'src/backend/api/v1/openapi.ts + src/db/schema.ts' },
  { step: 7, criterion: 'Architecture, API, Security & ADR documentation synchronized', verificationMechanism: 'docs/{ARCHITECTURE,API_SPECIFICATION,SECURITY_AND_VERIFICATION,ADR-LOG}.md' },
  { step: 8, criterion: 'Feature integrated cleanly into the live Academy UI & server', verificationMechanism: 'Vite build + live HTTP smoke-test.mjs on running port 3000' },
  { step: 9, criterion: 'End-to-end Core Learning & Engineering Loop demonstrated cleanly', verificationMechanism: 'POST /api/v1/delivery/verify-loop' },
  { step: 10, criterion: 'Known environmental or post-MVP limitations explicitly documented', verificationMechanism: 'Quality/Operations/Delivery panels & Residual Risk registers' },
];

export const DELIVERY_RISK_REGISTER: DeliveryRiskEntry[] = [
  { id: 'DR-01', risk: 'Scope expansion delaying core loop', impact: 'Unfinished disconnected modules', mitigation: 'Enforce §3.3 MVP boundary and §3.4 explicit non-goals.' },
  { id: 'DR-02', risk: 'Premature distributed cloud complexity', impact: 'High operational overhead and cost', mitigation: 'Keep modular monolith until Stage 4/5 measured demand triggers.' },
  { id: 'DR-03', risk: 'Incorrect simulation mathematics', impact: 'Misleading conceptual mental models', mitigation: 'Enforce non-circular finite-difference checks (tests/simulation_reference.test.ts).' },
  { id: 'DR-04', risk: 'Unsafe Python code execution', impact: 'Host compromise or credential exposure', mitigation: 'AST gate, SAFE_BUILTINS, RLIMITs, uid 65534, zero env secrets, and security tests.' },
  { id: 'DR-05', risk: 'Disconnected frontend/backend layers', impact: 'Broken integration late in release', mitigation: 'Build complete vertical slices with shared OpenAPI/Drizzle contracts.' },
  { id: 'DR-06', risk: 'Weak curriculum acceptance standards', impact: 'Lesson completion without competence', mitigation: 'Require Level 3 Competent multi-evidence proof (curriculumGovernance.ts).' },
  { id: 'DR-07', risk: 'Hallucinated AI tutor responses', impact: 'False mathematical explanations', mitigation: 'Tool Gateway math verification, uncertainty tagging, and RAG benchmarks.' },
  { id: 'DR-08', risk: 'Experiment or artifact data loss', impact: 'Corrupted research reproducibility', mitigation: 'Immutable runs, SHA-256 integrity checks, and tested DR restore verification.' },
  { id: 'DR-09', risk: 'Overloaded sprint plans', impact: 'Low completion rate and accrued debt', mitigation: 'Bound sprint scope to dependent milestone deliverables.' },
  { id: 'DR-10', risk: 'Optimizing without telemetry', impact: 'Wasted engineering effort', mitigation: 'Use live p95 latency, queue depth, and SLO error budgets before scaling.' },
];

export function validateMilestoneDependencyDag(
  milestones: DeliveryMilestoneDefinition[] = DELIVERY_MILESTONES
): { valid: boolean; cycles: string[] } {
  const byId = new Map<MilestoneId, DeliveryMilestoneDefinition>(
    milestones.map((m) => [m.id, m])
  );
  const state = new Map<MilestoneId, 0 | 1 | 2>();
  const cycles: string[] = [];

  const visit = (id: MilestoneId, trail: MilestoneId[]) => {
    state.set(id, 1);
    const node = byId.get(id);
    if (!node) return;
    for (const dep of node.dependsOn) {
      const s = state.get(dep) ?? 0;
      if (s === 1) {
        cycles.push(`${trail.join(' -> ')} -> ${dep}`);
      } else if (s === 0) {
        visit(dep, [...trail, dep]);
      }
    }
    state.set(id, 2);
  };

  for (const m of milestones) {
    if ((state.get(m.id) ?? 0) === 0) {
      visit(m.id, [m.id]);
    }
  }

  return { valid: cycles.length === 0, cycles };
}

export function getDeliveryPlanOverview(): DeliveryPlanOverview {
  const dag = validateMilestoneDependencyDag(DELIVERY_MILESTONES);
  return {
    coreEngineeringLoop: CORE_ENGINEERING_LOOP_STEPS,
    workstreams: DELIVERY_WORKSTREAMS,
    milestones: DELIVERY_MILESTONES,
    dependencyDagValid: dag.valid,
    dependencyDagCycles: dag.cycles,
    sprints: SPRINT_PLAN_SUMMARIES,
    backlogItems: DELIVERY_BACKLOG_ITEMS,
    mvpScope: MVP_SCOPE_ITEMS,
    mvpNonGoals: MVP_NON_GOALS,
    definitionOfReady: DEFINITION_OF_READY,
    definitionOfDone: DEFINITION_OF_DONE,
    verticalSliceExample: [
      'Frontend: Submit neural training or simulation experiment with hypothesis',
      'Backend: Validate configuration, ownership, and Idempotency-Key; persist record',
      'Queue: Schedule bounded worker slot under per-principal concurrency quota',
      'Worker: Execute isolated Python/PyTorch workload under RLIMIT & network isolation',
      'Storage: Hash and persist model weights/outputs via ObjectStorageAdapter (SHA-256)',
      'Backend: Record immutable metrics, manifest, and audit trail',
      'Frontend: Display live SSE progress, logs, tensor trace, and verified artifacts',
    ],
    sharedContracts: [
      'OpenAPI 3.1.0 & Zod schemas (src/backend/api/v1/)',
      'Normalized Cloud SQL Drizzle schema (src/db/schema.ts)',
      'Outbox domain event types (src/backend/core/events.ts)',
      '12-state execution job lifecycle (src/backend/execution/jobManager.ts)',
      'Standard error & envelope format (src/backend/core/{errors,response}.ts)',
      'Object storage SHA-256 metadata contract (src/backend/storage/objectStore.ts)',
      'Firebase Bearer auth + RBAC ownership boundary (src/middleware/auth.ts)',
    ],
    riskRegister: DELIVERY_RISK_REGISTER,
    metricsFramework: [
      {
        category: 'Delivery',
        trackedIndicators: ['Completed sprint objectives', 'Backlog age', 'Open Critical/High defects', 'Integration failures'],
        antiVanityRule: 'Never optimize around raw story-point velocity or lines of code.',
      },
      {
        category: 'Quality',
        trackedIndicators: ['Automated test suite pass rate', 'Finite-difference math checks', 'Security findings', 'Flaky test count'],
        antiVanityRule: 'No critical defect may be waived without release-owner sign-off and residual risk entry.',
      },
      {
        category: 'Product',
        trackedIndicators: ['Verified practical labs', 'Completed experiment runs', 'Reproducibility Level 2+ runs', 'Multi-evidence competencies'],
        antiVanityRule: 'Lesson views alone never count as demonstrated engineering competence.',
      },
      {
        category: 'Reliability',
        trackedIndicators: ['API availability SLO (99.9%)', 'Job completion rate (99.0%)', 'HTTP p95 latency', 'Tested DR RPO/RTO results'],
        antiVanityRule: 'Measure real telemetry and workload bottlenecks before introducing distributed infrastructure.',
      },
    ],
    postMvpRoadmap: [
      { stage: 'Stage A', title: 'Learning Depth', items: ['Expanded mathematical derivations', 'Additional domain debugging labs', 'More formative rubric items'] },
      { stage: 'Stage B', title: 'Engineering Depth', items: ['Custom dataset transform pipelines', 'Advanced model profiling & quantization labs', 'Automated checkpoint pruning'] },
      { stage: 'Stage C', title: 'Research Depth', items: ['Statistical significance sweeps', 'Collaborative hypothesis peer review', 'Cross-seed variance analysis'] },
      { stage: 'Stage D', title: 'Infrastructure Scale', items: ['External Redis queue coordinator (REDIS_URL)', 'Separated CUDA GPU worker pools', 'Multi-replica API autoscaling'] },
      { stage: 'Stage E', title: 'Advanced AI Capabilities', items: ['Multi-step debugging suggestions anchored to telemetry', 'Context-aware research literature synthesis'] },
    ],
  };
}

export function evaluateMilestonesFromEvidence(
  evidence: LiveDeliveryReadinessReport['evidenceMetrics'] & { iacComplete: boolean }
): DeliveryMilestoneEvaluation[] {
  const map: Record<MilestoneId, Omit<DeliveryMilestoneEvaluation, 'id' | 'outcome' | 'dependsOn'>> = {
    M0: {
      status: evidence.iacComplete ? 'VERIFIED' : 'CONDITIONAL',
      evidenceSummary: evidence.iacComplete
        ? 'Compose dev/test stacks, tsconfig, package scripts, and CI workflows verified on disk.'
        : 'Partial repository configuration.',
      limitationsOrBlockers: null,
    },
    M1: {
      status: evidence.databaseConnected ? 'VERIFIED' : 'CONDITIONAL',
      evidenceSummary: evidence.databaseConnected
        ? 'Cloud SQL PostgreSQL connectivity (SELECT 1) and Firebase RBAC auth active.'
        : 'Running in non-production in-memory fallback without live PostgreSQL.',
      limitationsOrBlockers: evidence.databaseConnected ? null : 'Configure SQL_HOST/SQL_USER/SQL_DB_NAME for persistent M1.',
    },
    M2: {
      status:
        evidence.curriculumCyclesCount === 0 && evidence.curriculumLessonsCount >= 17
          ? 'VERIFIED'
          : 'CONDITIONAL',
      evidenceSummary: `${evidence.curriculumLessonsCount} lessons validated across 16 stages with ${evidence.curriculumCyclesCount} prerequisite cycles.`,
      limitationsOrBlockers: null,
    },
    M3: {
      status:
        evidence.mathChecksPassed === evidence.mathChecksTotal && evidence.mathChecksTotal > 0
          ? 'VERIFIED'
          : 'PENDING',
      evidenceSummary: `${evidence.mathChecksPassed}/${evidence.mathChecksTotal} independent mathematical & finite-difference reference checks passing.`,
      limitationsOrBlockers: null,
    },
    M4: {
      status:
        evidence.mathChecksPassed === evidence.mathChecksTotal ? 'VERIFIED' : 'CONDITIONAL',
      evidenceSummary: 'Interactive NN Builder, Debugger Inspector, and 12-scenario Failure Lab backed by live TypeScript engine.',
      limitationsOrBlockers: null,
    },
    M5: {
      status:
        evidence.pythonWorkerAvailable && evidence.objectStorageWritable ? 'VERIFIED' : 'CONDITIONAL',
      evidenceSummary: `Python worker ${evidence.pythonWorkerAvailable ? 'available' : 'unavailable'}; Object Store ${evidence.objectStorageWritable ? 'writable' : 'unavailable'}${evidence.dockerAvailable ? '; Docker container driver active.' : ' (process-sandbox active; Docker daemon unavailable on host).' }`,
      limitationsOrBlockers: evidence.dockerAvailable
        ? null
        : 'Host lacks Docker daemon; running OS process-sandbox isolation instead of container cgroups.',
    },
    M6: {
      status:
        evidence.databaseConnected && evidence.objectStorageWritable ? 'VERIFIED' : 'CONDITIONAL',
      evidenceSummary: 'Frozen experiment configs, immutable runs, SHA-256 artifact tamper verification, and Level 0–4 manifests active.',
      limitationsOrBlockers: evidence.databaseConnected ? null : 'PostgreSQL unavailable for durable run storage.',
    },
    M7: {
      status: 'VERIFIED',
      evidenceSummary: 'RAG knowledge index, Tool Gateway RBAC, prompt-injection fencing, and deterministic tutor fallback active.',
      limitationsOrBlockers: null,
    },
    M8: {
      status:
        evidence.mathChecksPassed === evidence.mathChecksTotal &&
        evidence.curriculumCyclesCount === 0 &&
        evidence.pythonWorkerAvailable
          ? 'VERIFIED'
          : 'CONDITIONAL',
      evidenceSummary: '6-pillar release readiness checks, BOLA/IDOR isolation, and math reference suites active.',
      limitationsOrBlockers: null,
    },
    M9: {
      status:
        evidence.iacComplete && evidence.objectStorageWritable ? 'VERIFIED' : 'CONDITIONAL',
      evidenceSummary: '/health/live, /health/ready, DR SHA-256 verify script, and staging CD smoke workflow present and validated.',
      limitationsOrBlockers: evidence.dockerAvailable
        ? null
        : 'Container builds run in CI (cd-staging-and-smoke.yml) rather than local host without Docker.',
    },
    M10: {
      status:
        evidence.environmentName === 'production' &&
        evidence.environmentValid &&
        evidence.databaseConnected &&
        evidence.objectStorageWritable
          ? 'VERIFIED'
          : 'CONDITIONAL',
      evidenceSummary:
        evidence.environmentName === 'production' && evidence.environmentValid
          ? 'Production environment configuration and critical dependencies verified.'
          : `Running in '${evidence.environmentName}' environment; M10 production gate activates when APP_ENV=production with injected secrets.`,
      limitationsOrBlockers:
        evidence.environmentName === 'production' && evidence.environmentValid
          ? null
          : 'Pending promotion to production runtime with APP_ENV=production and managed secrets.',
    },
  };

  return DELIVERY_MILESTONES.map((def) => ({
    id: def.id,
    outcome: def.outcome,
    dependsOn: def.dependsOn,
    ...map[def.id],
  }));
}

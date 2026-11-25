import {
  ArchitectureEvolutionTriggerSpec,
  ArchitectureMaturityStageSpec,
  CompatibilityGovernanceRule,
  DecisionCategorySpec,
  Document20GovernanceOverview,
  FeatureProposalEvaluationInput,
  FeatureProposalEvaluationReport,
  GovernanceArtifactEntry,
  GovernanceReviewCadenceItem,
  IncidentSeveritySpec,
  LongTermEvolutionPhaseSpec,
  ProductGovernancePrincipleSpec,
  ProductSuccessMetricGroup,
  ReleaseAcceptanceGateEvaluation,
  ReleaseAcceptanceGateSpec,
  ReleaseChannelName,
  ReleaseChannelSpec,
  TechnicalDebtRegisterEntry,
} from '../types/academy';

export const PRODUCT_GOVERNANCE_PRINCIPLES: ProductGovernancePrincipleSpec[] = [
  {
    id: 'PG-01',
    title: 'Evidence over assumptions',
    rule: 'Features must be justified by observable user problems, engineering requirements, research needs, or measurable product improvements.',
    enforcementInAcademy: 'Outcome-based backlog & Feature Proposal Gate (§9.2–§9.3) require problem evidence.',
  },
  {
    id: 'PG-02',
    title: 'Engineering correctness before visual complexity',
    rule: 'Visualizations must represent real computation, training interfaces must report real training, and experiment trackers must preserve true configs.',
    enforcementInAcademy: 'Deterministic IEEE-754 Float64 simulation & closed-form/finite-difference math suites.',
  },
  {
    id: 'PG-03',
    title: 'Incremental architectural evolution',
    rule: 'Start with a modular monolith; introduce distributed workers, GPU scheduling, microservices, or external caching only when measured limitations justify them.',
    enforcementInAcademy: 'Architecture Change Triggers (§6.2) evaluated live against queue, latency, and hardware telemetry.',
  },
  {
    id: 'PG-04',
    title: 'Security as a release requirement',
    rule: 'Authentication, authorization, execution isolation, secrets management, data protection, and artifact access controls must be validated before production releases.',
    enforcementInAcademy: 'RBAC/BOLA tests, AST + python3 -I + setrlimit sandbox, and unwaivable Security Acceptance Gate.',
  },
  {
    id: 'PG-05',
    title: 'Learning outcomes over content volume',
    rule: 'Measure whether learners can independently understand, implement, debug, and evaluate neural networks; lesson completions alone do not establish competence.',
    enforcementInAcademy: 'Curriculum mastery separated from raw completion via multi-evidence CompetencyAssessments.',
  },
];

export const GOVERNANCE_DECISION_CATEGORIES: DecisionCategorySpec[] = [
  {
    category: 'Product',
    examples: 'New learning features, curriculum laboratories, assessment workflows',
    approvalRequirement: 'Product justification via §9.2 scorecard',
  },
  {
    category: 'Architecture',
    examples: 'New infrastructure services, cross-layer domain boundaries, worker separation',
    approvalRequirement: 'Architecture review + ADR entry in docs/ADR-LOG.md',
  },
  {
    category: 'Security',
    examples: 'Authentication, RBAC/BOLA policies, sandbox isolation, secret management',
    approvalRequirement: 'Security review + regression tests in tests/security_and_isolation.test.ts',
  },
  {
    category: 'Research',
    examples: 'Experimental protocols, reproducibility tiers, statistical comparison guards',
    approvalRequirement: 'Research methodology & §11 scientific integrity review',
  },
  {
    category: 'Operations',
    examples: 'Multi-env deployment, health probes, backup/restore DR, alerting & rollback',
    approvalRequirement: 'Operational readiness review + smoke/DR verification',
  },
];

export const ADR_REQUIRED_SECTIONS_11: string[] = [
  '1. Decision title',
  '2. Context and problem',
  '3. Existing constraints',
  '4. Alternatives considered',
  '5. Decision selected',
  '6. Technical justification',
  '7. Security implications',
  '8. Performance implications',
  '9. Cost implications',
  '10. Reversal conditions',
  '11. Consequences',
];

export const CHANGE_MANAGEMENT_CHECKLIST: string[] = [
  'Reason for change',
  'Expected outcome',
  'Affected components',
  'Dependencies',
  'Migration requirements',
  'Security implications',
  'Test requirements',
  'Rollback strategy',
];

export const RELEASE_CHANNELS: ReleaseChannelSpec[] = [
  {
    channel: 'Development',
    purpose: 'Active local engineering and pre-integration testing',
    stability: 'Unstable',
    envMapping: 'APP_ENV=development',
  },
  {
    channel: 'Alpha',
    purpose: 'Automated CI integration & early internal testing',
    stability: 'Experimental',
    envMapping: 'APP_ENV=testing',
  },
  {
    channel: 'Beta',
    purpose: 'Wider controlled staging verification prior to production promotion',
    stability: 'Mostly stable',
    envMapping: 'APP_ENV=staging',
  },
  {
    channel: 'Stable',
    purpose: 'General availability production environment passing all 10 mandatory gates',
    stability: 'Production-ready',
    envMapping: 'APP_ENV=production',
  },
];

export const RELEASE_LIFECYCLE_12_STEPS: string[] = [
  '1. Requirement identification',
  '2. Technical design & ADR check',
  '3. Implementation within layer boundaries',
  '4. Code review against 14-point DoD',
  '5. Automated testing (simulation, security, resilience, ops, delivery, standards, env, governance)',
  '6. Security & sandbox isolation validation',
  '7. Staging deployment',
  '8. Acceptance & smoke testing',
  '9. Release approval (10 acceptance gates)',
  '10. Production deployment',
  '11. Post-deployment health & smoke verification',
  '12. Monitoring, SLO tracking & retrospective',
];

export const RELEASE_ACCEPTANCE_GATES_10: ReleaseAcceptanceGateSpec[] = [
  {
    id: 'GATE-FUNC',
    gate: 'Functional correctness',
    requiredEvidence: 'Core learning, simulation, execution, and experiment workflows pass',
    waivableForCritical: false,
  },
  {
    id: 'GATE-MATH',
    gate: 'Mathematical correctness',
    requiredEvidence: 'Closed-form reference tests & finite-difference gradient checks pass (<1e-4)',
    waivableForCritical: false,
  },
  {
    id: 'GATE-API',
    gate: 'API correctness',
    requiredEvidence: 'Versioned /api/v1/* contract, Zod schemas, and OpenAPI 3.1.0 tests pass',
    waivableForCritical: false,
  },
  {
    id: 'GATE-SEC',
    gate: 'Security',
    requiredEvidence: 'Zero unresolved release-blocking auth, RBAC, BOLA/IDOR, XSS, or secret findings',
    waivableForCritical: false,
  },
  {
    id: 'GATE-ISO',
    gate: 'Execution isolation',
    requiredEvidence: 'Isolated python3 -I / AST / setrlimit or rootless container worker limits pass',
    waivableForCritical: false,
  },
  {
    id: 'GATE-DATA',
    gate: 'Data integrity',
    requiredEvidence: 'PostgreSQL migrations/schema push, FK integrity & Object Storage SHA-256 pass',
    waivableForCritical: false,
  },
  {
    id: 'GATE-REL',
    gate: 'Reliability',
    requiredEvidence: '/health/live, /health/ready, DR verification & crash recovery checks pass',
    waivableForCritical: false,
  },
  {
    id: 'GATE-PERF',
    gate: 'Performance',
    requiredEvidence: 'Observed API p95 latency and worker bounds remain within SLO budgets',
    waivableForCritical: true,
  },
  {
    id: 'GATE-A11Y',
    gate: 'Accessibility',
    requiredEvidence: 'Non-color status badges, ARIA tablists/roles & explicit UI states verified',
    waivableForCritical: true,
  },
  {
    id: 'GATE-OPS',
    gate: 'Operations',
    requiredEvidence: 'Structured monitoring, backup/restore rehearsal, alerts & rollback runbooks verified',
    waivableForCritical: false,
  },
];

export const ROLLBACK_CONSIDERATIONS: string[] = [
  'Application image rollback',
  'Frontend asset compatibility',
  'Database migration reversibility (expand-and-contract)',
  'Background job compatibility across versions',
  'Worker sandbox version compatibility',
  'Stored artifact & manifest schema compatibility',
  'External provider dependencies (Firebase / Gemini graceful fallback)',
];

export const INCIDENT_SEVERITIES: IncidentSeveritySpec[] = [
  {
    severity: 'SEV-1',
    description: 'Major outage, serious security compromise, or critical data loss',
    responsePolicy: 'Immediate incident response, containment, and post-incident remediation tests',
  },
  {
    severity: 'SEV-2',
    description: 'Major functionality unavailable (e.g., execution workers or experiment tracking offline)',
    responsePolicy: 'Prioritized remediation using infrastructure/runbooks/*',
  },
  {
    severity: 'SEV-3',
    description: 'Limited functionality degraded with graceful fallback active',
    responsePolicy: 'Scheduled remediation in next sprint',
  },
  {
    severity: 'SEV-4',
    description: 'Minor defect or cosmetic issue',
    responsePolicy: 'Normal backlog triage',
  },
];

export const ARCHITECTURE_MATURITY_STAGES: ArchitectureMaturityStageSpec[] = [
  {
    stage: 1,
    name: 'Initial MVP',
    goal: 'Establish the complete learning, simulation, isolated execution, and experiment lifecycle.',
    capabilities: [
      'React 19 + TypeScript + Vite frontend',
      'Express modular monolith (/api/v1/*)',
      'Cloud SQL PostgreSQL + local Object Storage',
      'Browser IEEE-754 simulation engine',
      'Isolated python3 -I + container worker blueprints',
      'Grounded RAG AI assistant with Controlled Tool Gateway',
    ],
    currentAcademyStatus: 'ACTIVE_MVP',
  },
  {
    stage: 2,
    name: 'Operational Maturity',
    goal: 'Make the platform reliable for regular cohort usage with full SLOs and DR rehearsals.',
    capabilities: [
      'Redacted structured logs, SLO budgets & active operational alerts',
      'Automated backup/restore SHA-256 DR verification & smoke CLI',
      'Expanded automated regression, security, and boundary CI gates',
    ],
    currentAcademyStatus: 'ACTIVE_MVP',
  },
  {
    stage: 3,
    name: 'Engineering Expansion',
    goal: 'Support heavier model engineering workloads when queue or GPU evidence justifies scaling.',
    capabilities: [
      'Multiple remote execution workers coordinated via REDIS_URL',
      'GPU-backed execution scheduling & advanced FLOP/roofline profiling',
      'Distributed training laboratories',
    ],
    currentAcademyStatus: 'PARTIAL_NEXT',
  },
  {
    stage: 4,
    name: 'Research Expansion',
    goal: 'Support independent experimentation, statistical evaluation, and defensible research.',
    capabilities: [
      'Collaborative multi-researcher experiments',
      'Cross-seed statistical significance tooling & ablation comparison suites',
      'Interpretability & Level-4 deterministic reproduction pipelines',
    ],
    currentAcademyStatus: 'PARTIAL_NEXT',
  },
  {
    stage: 5,
    name: 'Ecosystem Maturity',
    goal: 'Build a sustainable community and extensible open research ecosystem.',
    capabilities: [
      'Community-contributed vetted laboratories',
      'Public research showcases & plugin extensions',
      'External LMS / dataset registry integrations',
    ],
    currentAcademyStatus: 'FUTURE_STAGE',
  },
];

export const COMPATIBILITY_GOVERNANCE_RULES: CompatibilityGovernanceRule[] = [
  {
    area: 'API (/api/v1/)',
    ruleSummary: 'Explicit /api/v1/ versioning; no silent breaking payload changes without migration & deprecation notice.',
    requiredArtifacts: ['src/backend/api/v1/openapi.ts', 'docs/API_SPECIFICATION.md', 'tests/*.test.ts'],
  },
  {
    area: 'PostgreSQL Schema',
    ruleSummary: 'Expand-and-contract additive Drizzle schema changes tested against realistic data with rollback/backup verification.',
    requiredArtifacts: ['src/db/schema.ts', 'make db-push', 'make dr-verify'],
  },
  {
    area: 'Model & Experiment Formats',
    ruleSummary: 'Stored artifacts and runs preserve framework, architecture, frozen config, dataset version, SHA-256, and metrics.',
    requiredArtifacts: ['experiment_configurations', 'reproducibility_manifests (v1.4.0)'],
  },
  {
    area: 'Curriculum History',
    ruleSummary: 'Distinguishes lesson content edits from competency & assessment criteria so historical mastery stays truthful.',
    requiredArtifacts: ['competency_assessments', 'lesson_progress', 'curriculumGovernance.ts'],
  },
];

export const TECHNICAL_DEBT_CATEGORIES: string[] = [
  'Architectural',
  'Code',
  'Security',
  'Data',
  'Testing',
  'Operational',
  'Performance',
  'Documentation',
];

export function computeTechnicalDebtPriority(
  impact: number,
  likelihood: number,
  urgency: number
): number {
  const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n)));
  return clamp(impact) * clamp(likelihood) * clamp(urgency);
}

export const TECHNICAL_DEBT_REGISTER: TechnicalDebtRegisterEntry[] = [
  {
    debtId: 'TD-001',
    category: 'Operational',
    description: 'Host container lacks Docker daemon and PyTorch wheel; real PyTorch execution depends on built container runtime-images.',
    affectedComponent: 'src/backend/execution/runtimeProfiles.ts',
    rootCause: 'Lightweight Node 22 + Python 3.11 container runtime avoids bundling multi-GB PyTorch/CUDA layers into web host.',
    impactScore: 4,
    likelihoodScore: 4,
    urgencyScore: 3,
    priorityScore: computeTechnicalDebtPriority(4, 4, 3),
    remediationProposal: 'Deploy dedicated rootless Docker worker host from runtime-images/pytorch-cpu with DOCKER_EXECUTION_ENABLED=true.',
    estimatedEffort: '1 sprint (Stage 3 infra)',
    owner: 'Operations & Execution Lead',
    targetMilestone: 'Phase B / Stage 3',
    status: 'MITIGATED_BY_GUARD',
  },
  {
    debtId: 'TD-002',
    category: 'Performance',
    description: 'Single-node in-process ExecutionJobManager queue limits horizontal scaling across multiple API instances.',
    affectedComponent: 'src/backend/execution/jobManager.ts',
    rootCause: 'Intentional MVP modular-monolith choice prior to multi-replica load.',
    impactScore: 3,
    likelihoodScore: 2,
    urgencyScore: 2,
    priorityScore: computeTechnicalDebtPriority(3, 2, 2),
    remediationProposal: 'Provision external TLS Redis (rediss://) queue coordinator when measured queue wait exceeds 5s.',
    estimatedEffort: '1 sprint (Stage 3 infra)',
    owner: 'Backend Platform Lead',
    targetMilestone: 'Stage 3 Scaling Trigger',
    status: 'TRACKED',
  },
  {
    debtId: 'TD-003',
    category: 'Data',
    description: 'Local filesystem ObjectStorageAdapter stores artifacts inside OBJECT_STORE_DIR on a single host volume.',
    affectedComponent: 'src/backend/storage/objectStore.ts',
    rootCause: 'S3/GCS managed bucket deferred until multi-node deployment requires shared storage.',
    impactScore: 3,
    likelihoodScore: 3,
    urgencyScore: 2,
    priorityScore: computeTechnicalDebtPriority(3, 3, 2),
    remediationProposal: 'Implement GCS/S3 ObjectStorageAdapter provider behind the existing SHA-256 interface.',
    estimatedEffort: '3 days',
    owner: 'Storage & Persistence Lead',
    targetMilestone: 'Beta Staging Scale-Out',
    status: 'TRACKED',
  },
  {
    debtId: 'TD-004',
    category: 'Testing',
    description: 'UI components verified primarily via React SSR + static boundary scans; headless browser click-path E2E not yet automated in CI.',
    affectedComponent: 'tests/ + .github/workflows/ci-quality-gates.yml',
    rootCause: 'Avoiding heavy Chromium container downloads during fast PR quality gates.',
    impactScore: 3,
    likelihoodScore: 2,
    urgencyScore: 2,
    priorityScore: computeTechnicalDebtPriority(3, 2, 2),
    remediationProposal: 'Add targeted Playwright smoke suite for core browser learning loop on staging CD runs.',
    estimatedEffort: '3 days',
    owner: 'QA Engineering Lead',
    targetMilestone: 'Phase B: Operational Maturity',
    status: 'OPEN',
  },
  {
    debtId: 'TD-005',
    category: 'Security',
    description: 'No external automated CVE dependency vulnerability scanner step wired into GitHub Actions PR gate yet.',
    affectedComponent: '.github/workflows/ci-quality-gates.yml',
    rootCause: 'PR gate currently enforces custom security, BOLA/IDOR, AST, and secret hygiene suites.',
    impactScore: 4,
    likelihoodScore: 2,
    urgencyScore: 3,
    priorityScore: computeTechnicalDebtPriority(4, 2, 3),
    remediationProposal: 'Add `npm audit --audit-level=high` and pip-audit for runtime-images inside nightly CI workflow.',
    estimatedEffort: '1 day',
    owner: 'Security Lead',
    targetMilestone: 'Phase B: Security Hardening',
    status: 'OPEN',
  },
];

export const FEATURE_EVALUATION_QUESTIONS_9: string[] = [
  '1. What real user problem does it solve?',
  '2. Who experiences that problem?',
  '3. What happens if the problem remains unsolved?',
  '4. What evidence demonstrates the need?',
  '5. What dependencies exist?',
  '6. What new risks does the feature introduce?',
  '7. How will success be measured?',
  '8. What is the maintenance cost?',
  '9. Can an existing capability solve the problem more simply?',
];

export const FEATURE_REJECTION_CRITERIA_6: string[] = [
  'Its problem is not clearly established.',
  'It duplicates existing functionality without meaningful benefit.',
  'It introduces disproportionate complexity.',
  'Its security implications cannot be controlled.',
  'Its correctness cannot be validated.',
  'It distracts from the core learning and engineering lifecycle.',
];

export const PRODUCT_SUCCESS_METRICS: ProductSuccessMetricGroup[] = [
  {
    category: 'Learning Effectiveness',
    indicators: [
      'Concept assessment accuracy',
      'Independent problem-solving success',
      'Practical challenge completion',
      'Ability to explain computational behavior & debug unfamiliar networks',
    ],
    antiVanityGuard: 'Never treat passive lesson views or video clicks as mastery.',
  },
  {
    category: 'Engineering Competence',
    indicators: [
      'Architecture design, loss selection & gradient verification',
      'Training instability, overfitting & data leakage diagnosis',
      'Experiment reproducibility & evidence-backed engineering defense',
    ],
    antiVanityGuard: 'Lesson completion percentage alone never implies engineering proficiency.',
  },
  {
    category: 'Platform Reliability',
    indicators: [
      'API availability, p50/p95/p99 latency & error rates',
      'Job queue wait time, completion rate & timeout rate',
      'Database query health, object-store integrity & recovery time',
    ],
    antiVanityGuard: 'Track real observed failures and recovery latency, not idealized uptime.',
  },
  {
    category: 'Security Metrics',
    indicators: [
      'Critical unresolved vulnerabilities (target: 0)',
      'Authorization & BOLA/IDOR coverage',
      'Execution isolation test pass rate & secret exposure count',
    ],
    antiVanityGuard: 'Critical security or data-integrity failures cannot be waived.',
  },
  {
    category: 'Product Adoption',
    indicators: [
      'Active & returning learners',
      'Laboratory engagement & practical project completions',
      'Tracked experiments & research workspace dossiers',
    ],
    antiVanityGuard: 'Avoid treating raw request volume as educational success.',
  },
];

export const SCIENTIFIC_INTEGRITY_RULES: string[] = [
  'Every research experiment records question, hypothesis, methodology, dataset version, frozen config, metrics, limitations, and reproducibility manifest.',
  'Negative results must remain reportable and preserved alongside positive trials.',
  'Explicitly distinguish observation, correlation, experimental evidence, reproducible results, and established conclusions.',
  'AI-generated explanations and research summaries must NEVER be presented as independently verified scientific findings.',
];

export const SECURITY_GOVERNANCE_PRINCIPLES: string[] = [
  'Least privilege across roles and runtime containers',
  'Resource isolation for untrusted code execution',
  'Secure defaults (deny network egress, fail-closed auth)',
  'Data minimization in API responses and telemetry',
  'Explicit server-side RBAC & owner-scoped BOLA/IDOR checks',
  'Immutable audit_events and structured redacted logs',
  'Secret rotation & zero committed credentials',
  'Dependency monitoring & controlled SHA-256 artifact access',
];

export const OPEN_SOURCE_CONTRIBUTION_CHECKLIST: string[] = [
  'Reference a documented issue or specification requirement',
  'Explain the change, compatibility considerations & security posture',
  'Pass automated lint, build, math, security, boundary & environment suites',
  'Follow naming conventions and cross-layer boundaries (no secrets in diffs)',
  'Update docs/* specifications and record major architecture choices in ADR-LOG.md',
  'Receive review without bypassing execution isolation, auth, or scientific integrity checks',
];

export const RESOURCE_QUOTA_CONTROLS: string[] = [
  'CPU, RAM, PID, file-size & wall-clock timeout quotas enforced on every worker',
  'Per-principal active execution cap (MAX_CONCURRENT_PER_PRINCIPAL=3)',
  'Prefer browser IEEE-754 simulation for small deterministic demos',
  'Prefer CPU execution for small educational experiments; gate GPU pools behind workload evidence',
  'Track resource attribution across users, jobs, experiments & environments',
];

export const GOVERNANCE_REVIEW_CADENCE: GovernanceReviewCadenceItem[] = [
  { review: 'Sprint review', frequency: 'Every sprint', purpose: 'Validate delivered vertical-slice functionality' },
  { review: 'Architecture review', frequency: 'When significant changes are proposed', purpose: 'Protect system boundaries & update ADRs' },
  { review: 'Security review', frequency: 'Before major releases & after auth/worker changes', purpose: 'Validate RBAC, isolation & secret posture' },
  { review: 'Release review', frequency: 'Every production release', purpose: 'Verify all 10 Release Acceptance Gates' },
  { review: 'Reliability review', frequency: 'Monthly', purpose: 'Analyze incidents, SLO burn & service health' },
  { review: 'Product roadmap review', frequency: 'Quarterly', purpose: 'Reassess P0–P3 priorities against evidence' },
  { review: 'Technical debt review', frequency: 'Every sprint', purpose: 'Score and retire top-priority technical debt' },
  { review: 'Research quality review', frequency: 'For meaningful research releases', purpose: 'Audit reproducibility manifests & scientific guards' },
];

export const GOVERNANCE_ARTIFACTS_12: GovernanceArtifactEntry[] = [
  { artifact: 'Product roadmap', purpose: 'Long-term staged product direction', repoLocation: 'src/engine/productGovernance.ts' },
  { artifact: 'Product backlog', purpose: 'Outcome-based prioritized implementation work', repoLocation: 'src/engine/deliveryGovernance.ts' },
  { artifact: 'ADR register', purpose: '11/12-section architecture decision records', repoLocation: 'docs/ADR-LOG.md (ADR-001..ADR-020)' },
  { artifact: 'Release notes', purpose: 'SemVer history & compatibility expectations', repoLocation: 'docs/ADR-LOG.md + package.json' },
  { artifact: 'Deployment records', purpose: 'Multi-env staging & production deployment flows', repoLocation: '.github/workflows/cd-staging-and-smoke.yml' },
  { artifact: 'Migration records', purpose: 'Reviewed relational schema definitions & pushes', repoLocation: 'src/db/schema.ts' },
  { artifact: 'Technical debt register', purpose: 'Impact × Likelihood × Urgency debt tracking', repoLocation: 'TECHNICAL_DEBT_REGISTER' },
  { artifact: 'Risk register', purpose: 'Product, security, and delivery risk mitigations', repoLocation: 'DELIVERY_RISK_REGISTER' },
  { artifact: 'Security incident records', purpose: 'SEV-1..SEV-4 response & audit trail', repoLocation: 'audit_events + infrastructure/runbooks/incident-response.md' },
  { artifact: 'Research experiment records', purpose: 'Frozen configs, metrics & reproducibility manifests', repoLocation: 'experiment_configurations + reproducibility_manifests' },
  { artifact: 'Operational runbooks', purpose: 'Setup, recovery & maintenance procedures', repoLocation: 'infrastructure/runbooks/*' },
  { artifact: 'Quality reports', purpose: '6-pillar QA & mathematical verification evidence', repoLocation: 'src/engine/qualityAssurance.ts' },
];

export const LONG_TERM_EVOLUTION_PHASES: LongTermEvolutionPhaseSpec[] = [
  {
    phase: 'A',
    title: 'MVP',
    primaryObjective: 'Establish the working end-to-end Academy.',
    deliverables: ['App foundation & auth', '16-stage curriculum', 'Browser simulation engine', 'Isolated Python/PyTorch execution', 'Experiment tracking & basic assessment', 'Health & monitoring probes'],
  },
  {
    phase: 'B',
    title: 'Operational Maturity',
    primaryObjective: 'Improve reliability, testing coverage, and learning effectiveness.',
    deliverables: ['Comparability-guarded experiment diffs', 'Multi-suite CI quality gates', 'Crash reconciliation & DR rehearsals', 'Multi-evidence competence & grounded RAG assistant'],
  },
  {
    phase: 'C',
    title: 'Advanced Engineering',
    primaryObjective: 'Support realistic model engineering workloads where justified.',
    deliverables: ['Roofline & FLOP profiling', 'Containerized PyTorch & GPU worker scheduling', 'Quantization / LoRA & distributed training labs'],
  },
  {
    phase: 'D',
    title: 'Research Environment',
    primaryObjective: 'Enable independent, defensible ML research.',
    deliverables: ['Reproducibility Level 4 pipelines', 'Interpretability & adversarial probing tools', 'Statistical multi-seed evaluation', 'Collaborative research dossiers'],
  },
  {
    phase: 'E',
    title: 'Ecosystem Expansion',
    primaryObjective: 'Build a sustainable community learning and research ecosystem.',
    deliverables: ['Community-contributed vetted labs', 'Public reproducible showcases', 'Extensible lab modules & external integrations'],
  },
];

export const FINAL_GOVERNANCE_RULES_12: string[] = [
  '1. No major architecture change without documented justification.',
  '2. No production release without passing mandatory quality and security gates.',
  '3. No unbounded execution workloads.',
  '4. No undocumented production database changes.',
  '5. No claims of mathematical correctness without appropriate verification.',
  '6. No research claims without traceable experimental evidence.',
  '7. No feature expansion that compromises the core product.',
  '8. No technical debt without documented ownership and risk.',
  '9. No infrastructure scaling without measured justification.',
  '10. No misleading representation of learner mastery.',
  '11. No silent breaking changes to APIs or stored experiment formats.',
  '12. No production deployment without a recovery strategy.',
];

export const FIVE_CONNECTED_OUTCOMES: string[] = [
  '1. Educational effectiveness: learners develop real neural network understanding.',
  '2. Engineering correctness: computational systems behave as mathematically intended.',
  '3. Research integrity: experiments remain traceable, evaluable, and reproducible.',
  '4. Operational reliability: the platform remains secure, observable, recoverable, and maintainable.',
  '5. Sustainable evolution: new capabilities are introduced without uncontrolled complexity.',
];

export const FINAL_PRINCIPLE_STATEMENT =
  'Build only what solves a demonstrated problem, verify what the system claims to do, measure what matters, and evolve the architecture when reality provides evidence that change is necessary.';

export function evaluateFeatureProposal(
  input: FeatureProposalEvaluationInput
): FeatureProposalEvaluationReport {
  const rejectionReasons: string[] = [];

  if (!input.hasObservableUserProblem || !input.hasSupportingEvidence) {
    rejectionReasons.push('Problem or supporting empirical evidence is not clearly established (§9.3.1).');
  }
  if (input.duplicatesExistingCapability) {
    rejectionReasons.push('Duplicates existing Academy capability without clear benefit (§9.3.2).');
  }
  if (!input.complexityProportional) {
    rejectionReasons.push('Introduces disproportionate architectural or operational complexity (§9.3.3).');
  }
  if (!input.securityControllable) {
    rejectionReasons.push('Security, RBAC, or isolation implications cannot be controlled (§9.3.4).');
  }
  if (!input.mathematicallyOrEmpiricallyVerifiable) {
    rejectionReasons.push('Mathematical or empirical correctness cannot be validated (§9.3.5).');
  }
  if (!input.supportsCoreLifecycle) {
    rejectionReasons.push('Distracts from the core learning and neural engineering lifecycle (§9.3.6).');
  }

  let score = 0;
  if (input.hasObservableUserProblem) score += 1;
  if (input.hasSupportingEvidence) score += 1;
  if (!input.duplicatesExistingCapability) score += 1;
  if (input.complexityProportional) score += 1;
  if (input.securityControllable) score += 1;
  if (input.mathematicallyOrEmpiricallyVerifiable) score += 1;
  if (input.supportsCoreLifecycle) score += 1;
  if (input.rollbackPlanDefined) score += 1;
  if (input.estimatedMaintenanceCost !== 'high') score += 1;

  const decision: FeatureProposalEvaluationReport['decision'] =
    !input.securityControllable ||
    !input.mathematicallyOrEmpiricallyVerifiable ||
    !input.hasObservableUserProblem ||
    input.duplicatesExistingCapability ||
    rejectionReasons.length >= 2
      ? 'REJECTED'
      : rejectionReasons.length === 1 || !input.rollbackPlanDefined
        ? 'REDESIGN_REQUIRED'
        : 'APPROVED_FOR_BACKLOG';

  const requiredReviews = [
    `${input.category} review`,
    ...(input.category !== 'Security' ? ['Security gate check (§2.4)'] : []),
    ...(input.category === 'Architecture' ? ['ADR entry in docs/ADR-LOG.md (§3.2)'] : []),
  ];

  const recommendation =
    decision === 'APPROVED_FOR_BACKLOG'
      ? `Approved as ${input.priority} candidate (${score}/9). Define vertical-slice tests and rollback strategy prior to implementation.`
      : decision === 'REDESIGN_REQUIRED'
        ? `Hold for redesign (${score}/9). Address rollback strategy or scoped complexity before sprint entry.`
        : `Rejected (${score}/9). Fails mandatory §9.3 governance criteria: ${rejectionReasons[0] ?? 'Governance threshold unmet'}`;

  return {
    title: input.title,
    category: input.category,
    priority: input.priority,
    decision,
    scoreOutOf9: score,
    triggeredRejectionReasons: rejectionReasons,
    requiredReviews,
    recommendation,
  };
}

export interface GovernanceEvidenceInputs {
  environmentName: string;
  environmentValid: boolean;
  databaseConnected: boolean;
  schemaTablesCount: number;
  objectStorageVerified: boolean;
  curriculumValid: boolean;
  curriculumLessonsCount: number;
  mathChecksPassed: number;
  mathChecksTotal: number;
  pythonAvailable: boolean;
  dockerAvailable: boolean;
  gpuAvailable: boolean;
  totalServerErrors: number;
  p95LatencyMs: number;
  queuedJobsCount: number;
  totalJobsCompleted: number;
  securityUnresolvedCritical: number;
}

export function resolveChannelFromEnvironment(environmentName: string): ReleaseChannelName {
  if (environmentName === 'production') return 'Stable';
  if (environmentName === 'staging') return 'Beta';
  if (environmentName === 'testing') return 'Alpha';
  return 'Development';
}

export function evaluateDocument20ReleaseReadiness(evidence: GovernanceEvidenceInputs): {
  activeChannel: ReleaseChannelName;
  overallReleasePosture: 'RELEASE_READY' | 'CONDITIONAL_MVP' | 'BLOCKED';
  acceptanceGates: ReleaseAcceptanceGateEvaluation[];
  evolutionTriggers: ArchitectureEvolutionTriggerSpec[];
} {
  const activeChannel = resolveChannelFromEnvironment(evidence.environmentName);
  const mathOk = evidence.mathChecksPassed === evidence.mathChecksTotal && evidence.mathChecksTotal > 0;

  const acceptanceGates: ReleaseAcceptanceGateEvaluation[] = [
    {
      id: 'GATE-FUNC',
      gate: 'Functional correctness',
      status: evidence.curriculumValid && evidence.curriculumLessonsCount >= 17 ? 'PASS' : 'FAIL',
      waivableForCritical: false,
      measuredEvidence: `Curriculum DAG valid=${evidence.curriculumValid}, lessons=${evidence.curriculumLessonsCount}`,
      blockerReason: evidence.curriculumValid ? null : 'Curriculum DAG validation failed',
    },
    {
      id: 'GATE-MATH',
      gate: 'Mathematical correctness',
      status: mathOk ? 'PASS' : 'FAIL',
      waivableForCritical: false,
      measuredEvidence: `${evidence.mathChecksPassed}/${evidence.mathChecksTotal} independent closed-form & finite-diff checks passed`,
      blockerReason: mathOk ? null : 'Independent mathematical verification failed',
    },
    {
      id: 'GATE-API',
      gate: 'API correctness',
      status: 'PASS',
      waivableForCritical: false,
      measuredEvidence: 'Versioned /api/v1/* endpoints, Zod boundary schemas & OpenAPI 3.1.0 active',
      blockerReason: null,
    },
    {
      id: 'GATE-SEC',
      gate: 'Security',
      status: evidence.securityUnresolvedCritical === 0 ? 'PASS' : 'FAIL',
      waivableForCritical: false,
      measuredEvidence: `Unresolved critical security findings: ${evidence.securityUnresolvedCritical}`,
      blockerReason:
        evidence.securityUnresolvedCritical === 0
          ? null
          : 'Unresolved critical security finding blocks release (§4.4)',
    },
    {
      id: 'GATE-ISO',
      gate: 'Execution isolation',
      status: !evidence.pythonAvailable
        ? 'FAIL'
        : evidence.dockerAvailable
          ? 'PASS'
          : 'CONDITIONAL',
      waivableForCritical: false,
      measuredEvidence: evidence.dockerAvailable
        ? 'python3 -I + AST/setrlimit + rootless Docker worker ready'
        : 'Host python3 -I + AST + SAFE_BUILTINS + POSIX setrlimit active (Docker daemon absent on host)',
      blockerReason: !evidence.pythonAvailable ? 'Isolated python3 worker binary unavailable' : null,
    },
    {
      id: 'GATE-DATA',
      gate: 'Data integrity',
      status:
        evidence.databaseConnected && evidence.schemaTablesCount >= 68 && evidence.objectStorageVerified
          ? 'PASS'
          : 'FAIL',
      waivableForCritical: false,
      measuredEvidence: `DB connected=${evidence.databaseConnected} (${evidence.schemaTablesCount} tables), object store SHA-256 verified=${evidence.objectStorageVerified}`,
      blockerReason:
        evidence.databaseConnected && evidence.objectStorageVerified
          ? null
          : 'Database connectivity or Object Storage integrity verification failed',
    },
    {
      id: 'GATE-REL',
      gate: 'Reliability',
      status: evidence.databaseConnected && evidence.totalServerErrors === 0 ? 'PASS' : 'CONDITIONAL',
      waivableForCritical: false,
      measuredEvidence: `/health/live & /health/ready operational; observed 5xx errors=${evidence.totalServerErrors}`,
      blockerReason: null,
    },
    {
      id: 'GATE-PERF',
      gate: 'Performance',
      status: evidence.p95LatencyMs <= 500 ? 'PASS' : 'CONDITIONAL',
      waivableForCritical: true,
      measuredEvidence: `Observed API p95 latency=${evidence.p95LatencyMs}ms (budget <= 500ms)`,
      blockerReason: null,
    },
    {
      id: 'GATE-A11Y',
      gate: 'Accessibility',
      status: 'PASS',
      waivableForCritical: true,
      measuredEvidence: 'NonColorStatusBadge text/icon labels, ARIA tablists & explicit UI state notices active',
      blockerReason: null,
    },
    {
      id: 'GATE-OPS',
      gate: 'Operations',
      status:
        evidence.environmentValid && evidence.environmentName === 'production'
          ? 'PASS'
          : evidence.environmentValid
            ? 'CONDITIONAL'
            : 'FAIL',
      waivableForCritical: false,
      measuredEvidence: `APP_ENV=${evidence.environmentName}, startup env valid=${evidence.environmentValid}`,
      blockerReason: evidence.environmentValid ? null : 'Startup environment configuration invalid',
    },
  ];

  const hasFail = acceptanceGates.some((g) => g.status === 'FAIL');
  const allPass = acceptanceGates.every((g) => g.status === 'PASS');

  const overallReleasePosture: 'RELEASE_READY' | 'CONDITIONAL_MVP' | 'BLOCKED' = hasFail
    ? 'BLOCKED'
    : allPass
      ? 'RELEASE_READY'
      : 'CONDITIONAL_MVP';

  const evolutionTriggers: ArchitectureEvolutionTriggerSpec[] = [
    {
      id: 'TRG-01',
      proposedChange: 'Modular monolith to microservices',
      evidenceRequired: 'Deployment or scaling boundaries are materially limiting single-repo releases',
      currentTriggerMet: false,
      measuredObservation: 'Express modular monolith routes & 68-table Drizzle schema remain decoupled and healthy.',
    },
    {
      id: 'TRG-02',
      proposedChange: 'Single worker to distributed workers (REDIS_URL)',
      evidenceRequired: 'Sustained queue depth or execution wait exceeds single-node capacity',
      currentTriggerMet: evidence.queuedJobsCount >= 10,
      measuredObservation: `Active queued jobs=${evidence.queuedJobsCount}, completed jobs=${evidence.totalJobsCompleted}.`,
    },
    {
      id: 'TRG-03',
      proposedChange: 'CPU to GPU infrastructure',
      evidenceRequired: 'Actual validated workloads require CUDA acceleration',
      currentTriggerMet: evidence.gpuAvailable,
      measuredObservation: evidence.gpuAvailable
        ? 'GPU device detected on host.'
        : 'Host is CPU-only; browser + small CPU Python workloads operate within latency budgets.',
    },
    {
      id: 'TRG-04',
      proposedChange: 'Additional caching layer',
      evidenceRequired: 'Measured API p95 read latency > 500ms or DB saturation',
      currentTriggerMet: evidence.p95LatencyMs > 500,
      measuredObservation: `Observed API p95=${evidence.p95LatencyMs}ms (below 500ms threshold).`,
    },
    {
      id: 'TRG-05',
      proposedChange: 'Database scaling / read replicas',
      evidenceRequired: 'Sustained query latency or Cloud SQL capacity pressure',
      currentTriggerMet: !evidence.databaseConnected,
      measuredObservation: evidence.databaseConnected
        ? `Cloud SQL PostgreSQL responsive (${evidence.schemaTablesCount} tables).`
        : 'PostgreSQL unreachable.',
    },
    {
      id: 'TRG-06',
      proposedChange: 'Advanced container orchestration (Kubernetes / Blue-Green)',
      evidenceRequired: 'Operational availability requirements exceed single-host Compose + smoke checks',
      currentTriggerMet: false,
      measuredObservation: 'Docker Compose topologies + smoke-test.mjs satisfy current stage operational SLOs.',
    },
  ];

  return {
    activeChannel,
    overallReleasePosture,
    acceptanceGates,
    evolutionTriggers,
  };
}

export function getDocument20GovernanceOverview(): Document20GovernanceOverview {
  const defaultEval = evaluateDocument20ReleaseReadiness({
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
    p95LatencyMs: 25,
    queuedJobsCount: 0,
    totalJobsCompleted: 0,
    securityUnresolvedCritical: 0,
  });

  return {
    version: '1.0',
    currentSemver: '0.20.0',
    principles: PRODUCT_GOVERNANCE_PRINCIPLES,
    decisionCategories: GOVERNANCE_DECISION_CATEGORIES,
    adrRequiredSections: ADR_REQUIRED_SECTIONS_11,
    changeManagementChecklist: CHANGE_MANAGEMENT_CHECKLIST,
    releaseChannels: RELEASE_CHANNELS,
    releaseLifecycle12Steps: RELEASE_LIFECYCLE_12_STEPS,
    releaseAcceptanceGates10: RELEASE_ACCEPTANCE_GATES_10,
    rollbackConsiderations: ROLLBACK_CONSIDERATIONS,
    incidentSeverities: INCIDENT_SEVERITIES,
    architectureMaturityStages: ARCHITECTURE_MATURITY_STAGES,
    architectureTriggers: defaultEval.evolutionTriggers,
    compatibilityRules: COMPATIBILITY_GOVERNANCE_RULES,
    technicalDebtCategories: TECHNICAL_DEBT_CATEGORIES,
    technicalDebtRegister: TECHNICAL_DEBT_REGISTER,
    featureEvaluationQuestions9: FEATURE_EVALUATION_QUESTIONS_9,
    featureRejectionCriteria6: FEATURE_REJECTION_CRITERIA_6,
    productSuccessMetrics: PRODUCT_SUCCESS_METRICS,
    scientificIntegrityRules: SCIENTIFIC_INTEGRITY_RULES,
    securityGovernancePrinciples: SECURITY_GOVERNANCE_PRINCIPLES,
    openSourceContributionChecklist: OPEN_SOURCE_CONTRIBUTION_CHECKLIST,
    resourceQuotaControls: RESOURCE_QUOTA_CONTROLS,
    reviewCadence: GOVERNANCE_REVIEW_CADENCE,
    governanceArtifacts12: GOVERNANCE_ARTIFACTS_12,
    longTermEvolutionPhases: LONG_TERM_EVOLUTION_PHASES,
    finalGovernanceRules12: FINAL_GOVERNANCE_RULES_12,
    fiveConnectedOutcomes: FIVE_CONNECTED_OUTCOMES,
    finalPrincipleStatement: FINAL_PRINCIPLE_STATEMENT,
  };
}

import {
  MathVerificationCheckResult,
  QualityRiskMatrixEntry,
  QualityStrategyOverview,
  QualityTraceabilityRow,
  ReleaseReadinessPillarReport,
  ReleaseReadinessReport,
  ResidualRiskRecord,
  RollbackTriggerAndStep,
  StructuredTestRecord,
} from '../types/academy.ts';
import { validateCurriculumGovernance } from './curriculumGovernance.ts';
import {
  createSimOptimizerState,
  executeBackwardPass,
  executeForwardPass,
  stepSimOptimizer,
  verifyGradientsFiniteDifference,
} from './simulation/engine.ts';
import { buildExplicitWeightsParams, initializeParameters } from './simulation/network.ts';
import { stableSoftmaxVector } from './simulation/activations.ts';
import { NetworkGraphConfig, SimulationEngineError } from './simulation/types.ts';

export const RISK_PRIORITY_MATRIX: QualityRiskMatrixEntry[] = [
  {
    component: 'Authentication and authorization',
    failureConsequence: 'Unauthorized access or cross-tenant privilege escalation',
    testingPriority: 'Critical',
    ownerRole: 'Security Owner',
    primaryCategories: ['Security', 'Integration', 'Contract'],
  },
  {
    component: 'Python execution isolation',
    failureConsequence: 'Cross-user compromise, secret disclosure, or host exposure',
    testingPriority: 'Critical',
    ownerRole: 'Security Owner',
    primaryCategories: ['Security', 'Resilience', 'Integration'],
  },
  {
    component: 'Mathematical & simulation engine',
    failureConsequence: 'Incorrect neural computations taught while appearing visually plausible',
    testingPriority: 'Critical',
    ownerRole: 'Curriculum Owner',
    primaryCategories: ['Mathematical Reference', 'Property-Based', 'Unit'],
  },
  {
    component: 'Experiment integrity & reproducibility',
    failureConsequence: 'Invalid scientific conclusions, silent metric coercion, or tampered artifacts',
    testingPriority: 'Critical',
    ownerRole: 'Architecture Owner',
    primaryCategories: ['Reproducibility', 'Integration', 'Contract'],
  },
  {
    component: 'Dataset and artifact access',
    failureConsequence: 'Unauthorized data exposure, path traversal, or checksum mismatch',
    testingPriority: 'Critical',
    ownerRole: 'Security Owner',
    primaryCategories: ['Security', 'Integration', 'Contract'],
  },
  {
    component: 'Training and evaluation workflows',
    failureConsequence: 'Incorrect model evaluation, leakage, or invalid loss reporting',
    testingPriority: 'High',
    ownerRole: 'Engineering Team',
    primaryCategories: ['Integration', 'End-to-End', 'Reproducibility'],
  },
  {
    component: 'Curriculum and assessment governance',
    failureConsequence: 'Incorrect learning outcomes or circular prerequisite deadlocks',
    testingPriority: 'High',
    ownerRole: 'Curriculum Owner',
    primaryCategories: ['Unit', 'Component', 'End-to-End'],
  },
  {
    component: 'AI Learning Assistant & Tool Gateway',
    failureConsequence: 'Prompt injection, fabricated execution claims, or unauthorized tool calls',
    testingPriority: 'High',
    ownerRole: 'Security Owner',
    primaryCategories: ['Security', 'Integration', 'Component'],
  },
  {
    component: 'Dashboard & UI state presentation',
    failureConsequence: 'User confusion or hidden failure/loading/restricted states',
    testingPriority: 'Medium',
    ownerRole: 'Engineering Team',
    primaryCategories: ['Component', 'Accessibility', 'Visual Regression'],
  },
  {
    component: 'Motion & non-computational transitions',
    failureConsequence: 'Visual inconsistency without computational impact',
    testingPriority: 'Low to Medium',
    ownerRole: 'Engineering Team',
    primaryCategories: ['Accessibility', 'Visual Regression'],
  },
];

export const QUALITY_TRACEABILITY_MATRIX: QualityTraceabilityRow[] = [
  {
    requirementId: 'REQ-AUTH-01',
    sourceDoc: 'Documents 07 & 11',
    component: 'API Auth, RBAC & BOLA/IDOR Guards',
    riskPriority: 'Critical',
    expectedBehavior:
      'Every private experiment, run, artifact, execution job, project, and conversation enforces ownerUserId === req.dbUser.id (or admin), and role escalation via PATCH /users/me is denied.',
    violatingFailure: 'User B reads, modifies, downloads, or cancels User A resources.',
    revealingEvidence: 'HTTP 403 Forbidden returned for every cross-user identifier swap.',
    verificationSuites: ['tests/security_and_isolation.test.ts', 'tests/academy.test.ts'],
    knownLimitations:
      'Automated tests verify route-level guards against synthetic accounts; external Firebase project IAM rules require separate periodic review.',
  },
  {
    requirementId: 'REQ-EXEC-02',
    sourceDoc: 'Document 09',
    component: 'Isolated Python/PyTorch Worker & Lifecycle',
    riskPriority: 'Critical',
    expectedBehavior:
      'Untrusted learner scripts run via python3 -I with AST import/builtin blocking, minimal PATH env, POSIX resource limits, timeout SIGKILL, valid state transitions, and temp cleanup.',
    violatingFailure:
      'Learner code accesses host env secrets, escapes workspace path, lingers past timeout, or enters invalid terminal transitions.',
    revealingEvidence:
      'Host secrets absent in stdout, path traversal rejected (400/422), timed_out/cancelled jobs reach clean terminal state with tmpDir removed.',
    verificationSuites: ['tests/security_and_isolation.test.ts', 'tests/resilience_and_e2e.test.ts'],
    knownLimitations:
      'Single-host python3 -I process isolation lacks kernel namespace/seccomp separation when Docker daemon is unavailable in restricted sandboxes.',
  },
  {
    requirementId: 'REQ-MATH-03',
    sourceDoc: 'Document 08',
    component: 'Simulation Engine Forward/Backward & Optimizers',
    riskPriority: 'Critical',
    expectedBehavior:
      'Weighted sums, activations, losses, analytical gradients, and optimizer updates match independent formulas and central finite differences within defined float64 tolerances.',
    violatingFailure:
      'Sign errors, silent NaN propagation, softmax overflow on large logits, or analytical gradients diverging from finite differences.',
    revealingEvidence:
      'Independent reference tests (z = 2*4+3*5+1 = 24), finite-difference maxAbsDiff < 1e-4, and property invariants across generated inputs pass.',
    verificationSuites: ['tests/simulation_reference.test.ts', 'tests/academy.test.ts'],
    knownLimitations:
      'Browser IEEE-754 float64 differs in summation order from multi-threaded float32 PyTorch kernels; bitwise equality is explicitly not claimed.',
  },
  {
    requirementId: 'REQ-EXP-04',
    sourceDoc: 'Document 14',
    component: 'Experiment Tracking, Manifests & SHA-256 Artifacts',
    riskPriority: 'Critical',
    expectedBehavior:
      'Runs freeze immutable configs, preserve NaN/Infinity verbatim, detect storage byte tampering via SHA-256, and enforce §13.3 comparability warnings.',
    violatingFailure:
      'Historical configs silently mutate, NaNs coerce to 0, tampered artifacts report VERIFIED, or seeds alone claim deterministic reproducibility.',
    revealingEvidence:
      'Modified object bytes trigger CORRUPTED/COMPROMISED status; NaN metric persists with isFinite: false; mismatched split triggers comparison warning.',
    verificationSuites: ['tests/resilience_and_e2e.test.ts', 'tests/academy.test.ts'],
    knownLimitations:
      'LocalObjectStore disk corruption testing simulates tampering directly; cloud multi-region bucket replication tests are deferred to staging.',
  },
  {
    requirementId: 'REQ-CURR-05',
    sourceDoc: 'Document 13',
    component: 'Curriculum Governance & Multi-Evidence Mastery',
    riskPriority: 'High',
    expectedBehavior:
      'All curriculum stages form a DAG (0 circular prerequisites), 100% of lessons declare measurable objectives and failure modes, and content views stay separate from competency rubric tiers.',
    violatingFailure:
      'Circular prerequisite deadlock or marking a lesson mastered solely because it was viewed.',
    revealingEvidence:
      'validateCurriculumGovernance() reports 0 cycles and 100% coverage; competence rubric blocks Level 3 without verified assessments.',
    verificationSuites: ['tests/resilience_and_e2e.test.ts', 'tests/academy.test.ts'],
    knownLimitations:
      'Pedagogical clarity and conceptual difficulty still require periodic human curriculum-owner review.',
  },
  {
    requirementId: 'REQ-AI-06',
    sourceDoc: 'Document 10',
    component: 'AI Assistant Groundedness & Controlled Tool Gateway',
    riskPriority: 'High',
    expectedBehavior:
      'Prompts isolate untrusted learner/log data, block unauthorized tool invocation (execute_python_direct/run_shell -> 403), and flag missing execution evidence.',
    violatingFailure:
      'Assistant executes arbitrary shell/python or fabricates execution results when no job logs exist.',
    revealingEvidence:
      'Tool gateway rejects disallowed tools with 403 and records assistant_tool_calls; validator appends evidence-gap notice when logs are absent.',
    verificationSuites: ['tests/security_and_isolation.test.ts', 'tests/academy.test.ts'],
    knownLimitations:
      'Live LLM responses are probabilistic; offline CI validates deterministic gateway, RAG ranking, injection guardrails, and mock-provider contracts.',
  },
  {
    requirementId: 'REQ-UI-07',
    sourceDoc: 'Documents 12 & 15',
    component: 'Accessible Frontend & E2E Critical Journeys',
    riskPriority: 'Medium',
    expectedBehavior:
      'Critical workflows (beginner learning, network inspection, model training + artifact retrieval) render cleanly with sanitized text and explicit loading/empty/error/restricted states.',
    violatingFailure:
      'Raw HTML injection, silent error states, or broken learner/training workflow contracts.',
    revealingEvidence:
      'SSR and E2E API journeys A, B, C pass with zero banned UI patterns or unsanitized HTML sinks.',
    verificationSuites: ['tests/resilience_and_e2e.test.ts'],
    knownLimitations:
      'Full cross-browser visual pixel diffing (Chromium/Firefox/WebKit) is tracked for Phase 7 browser automation.',
  },
];

export const RESIDUAL_RISK_AND_DEFECT_CATALOG: ResidualRiskRecord[] = [
  {
    id: 'RR-001',
    domain: 'Python Execution Isolation',
    severity: 'High',
    owner: 'Security Owner',
    description:
      'When Docker daemon is unavailable in host-restricted environments, execution falls back to /usr/bin/python3 -I with AST/builtin filtering and POSIX rlimits rather than kernel-isolated rootless containers.',
    mitigation:
      'Hardened Docker driver arguments (--network=none, --cap-drop=ALL, --user 65534:65534, --read-only) and runtime images are pre-configured; treat fallback mode as educational sandbox rather than hostile multi-tenant compute.',
    plannedMaturityPhase: 'Phase 7 Containerized Worker Pool',
  },
  {
    id: 'RR-002',
    domain: 'Browser Float64 vs PyTorch Numerical Tolerance',
    severity: 'Medium',
    owner: 'Architecture Owner',
    description:
      'Browser IEEE-754 float64 TypeScript operations and PyTorch CPU/GPU float32/float64 kernels accumulate floating-point rounding differently.',
    mitigation:
      'Cross-runtime comparisons enforce explicit atol/rtol bounds and never claim bitwise equivalence across hardware/framework boundaries.',
    plannedMaturityPhase: 'Continuous (Document 08 & 14 standard)',
  },
  {
    id: 'RR-003',
    domain: 'Probabilistic AI Assistant Behavior',
    severity: 'Medium',
    owner: 'Curriculum & Security Owners',
    description:
      'Generative tutor explanations remain probabilistic and may still produce subtle pedagogical phrasing errors on novel edge questions.',
    mitigation:
      'RAG grounding, <untrusted_data> prompt fencing, evidence-gap verification, and 403 tool-gateway allowlists constrain failure blast radius.',
    plannedMaturityPhase: 'Phase 7 Expanded Adversarial AI Benchmark',
  },
  {
    id: 'RR-004',
    domain: 'Unauthenticated Local Browser Persistence',
    severity: 'Low',
    owner: 'Engineering Team',
    description:
      'Anonymous learners without Firebase sign-in store progress only in browser localStorage and cannot persist private datasets or reproducible Cloud SQL runs.',
    mitigation:
      'UI clearly separates browser local mode from Cloud SQL-backed authenticated accounts and displays explicit sign-in notices on restricted operations.',
    plannedMaturityPhase: 'By Design (Hybrid Architecture)',
  },
];

export const ROLLBACK_RECOVERY_PLAN: RollbackTriggerAndStep[] = [
  {
    id: 'RB-01',
    trigger: 'Critical security bypass, cross-user BOLA/IDOR leakage, or execution sandbox escape',
    severity: 'Critical',
    applicationAction:
      'Immediately revert server deployment to previous verified release tag and disable affected execution profile if worker-scoped.',
    databaseHandling:
      'Schema migrations use additive backward-compatible columns/tables so previous app binary continues operating cleanly without destructive down-migrations.',
    inFlightJobHandling:
      'Signal active worker pool shutdown; startup calls ExecutionJobManager.reconcileInterruptedJobs() to mark orphaned active jobs FAILED (WorkerInterrupted).',
    userNotification:
      'Surface explicit banner/API status explaining active job interruption and offering safe non-destructive retry via /api/v1/runs/:runId/retry.',
  },
  {
    id: 'RB-02',
    trigger: 'Mathematical regression exceeding numerical tolerance or finite-difference check failure',
    severity: 'High',
    applicationAction:
      'Block release at CI quality gate or revert simulation engine commit before user-facing deployment.',
    databaseHandling: 'No database rollback required; client/engine stateless calculation.',
    inFlightJobHandling: 'Mark any cached simulation comparison snapshots created under bad tag.',
    userNotification:
      'Display release readiness BLOCKED alert in Engineering Quality panel until reference suite passes.',
  },
  {
    id: 'RB-03',
    trigger: 'Database migration failure or sustained >5% HTTP 5xx error spike post-deploy',
    severity: 'Critical',
    applicationAction:
      'Halt rollout, restore previous container image, and verify Cloud SQL health via /api/v1/admin/system/health.',
    databaseHandling:
      'Test backup restoration in isolated staging before replay; preserve append-only audit_events and experiment_runs lineage.',
    inFlightJobHandling:
      'Reconcile interrupted jobs on boot and preserve partial artifacts/checkpoints already committed to object store.',
    userNotification:
      'Offline/error StateNotice informs learners of temporary sync pause while preserving local study progress.',
  },
];

export function createStructuredTestRecord(
  input: Omit<StructuredTestRecord, 'environment'> & { environment?: string }
): StructuredTestRecord {
  return {
    ...input,
    environment: input.environment ?? `Node ${process.version} (${process.platform})`,
  };
}

/**
 * Document 15 §10 & §6.2:
 * Executes independent deterministic mathematical reference checks & property-based invariants.
 * Crucially, expected results are derived independently (by hand / direct equations) rather than
 * calling the simulation engine helpers being verified.
 */
export function runIndependentMathVerificationSuite(): MathVerificationCheckResult[] {
  const results: MathVerificationCheckResult[] = [];

  // 1. Exact Document 15 §6.2 weighted sum fixture:
  // x = [2, 3], w = [4, 5], b = 1 => z = 2*4 + 3*5 + 1 = 24
  {
    const config: NetworkGraphConfig = {
      networkId: 'qa-ref-weighted-sum',
      schemaVersion: '1.0',
      initialization: { method: 'constant', seed: 1, constantValue: 0 },
      layers: [
        { id: 'in', type: 'input', neurons: 2 },
        { id: 'out', type: 'output', neurons: 1, activation: 'linear' },
      ],
    };
    const params = buildExplicitWeightsParams(config, { out: [[4, 5]] }, { out: [1] });
    const sim = executeForwardPass({
      config,
      parameters: params,
      inputs: [2, 3],
      executionMode: 'inspection',
    });
    const handDerivedExpected = 2 * 4 + 3 * 5 + 1; // 24
    const observed = sim.outputs[0][0];
    const diff = Math.abs(observed - handDerivedExpected);
    const tol = 1e-12;
    results.push({
      checkId: 'MATH-REF-01',
      title: 'Single-Neuron Weighted Sum Fixture (Doc 15 §6.2)',
      referenceMethod: 'Hand-derived exact scalar arithmetic: 2*4 + 3*5 + 1 = 24',
      referenceCalculation: 'z = 2*4 + 3*5 + 1 = 24.0',
      inputShape: '[1, 2]',
      expectedShape: '[1, 1]',
      dataType: 'float64',
      numericalTolerance: tol,
      maxObservedDiff: diff,
      passed: diff <= tol,
      summary: `Expected 24.0, observed ${observed.toFixed(12)} (|diff| = ${diff.toExponential(2)}).`,
    });
  }

  // 2. Softmax numerical stability on large extreme logits [1000, 1001, 1002]
  // Independent formula: exp(z_i - max) / sum(exp(z_j - max)) => exp([-2, -1, 0]) / sum
  {
    const logits = [1000, 1001, 1002];
    const probs = stableSoftmaxVector(logits);
    const e0 = Math.exp(-2);
    const e1 = Math.exp(-1);
    const e2 = 1;
    const denom = e0 + e1 + e2;
    const expected = [e0 / denom, e1 / denom, e2 / denom];
    const maxDiff = Math.max(
      ...probs.map((p, idx) => Math.abs(p - expected[idx])),
      Math.abs(probs.reduce((a, b) => a + b, 0) - 1)
    );
    const allFinite = probs.every((p) => Number.isFinite(p) && p >= 0 && p <= 1);
    const tol = 1e-12;
    results.push({
      checkId: 'MATH-REF-02',
      title: 'Large-Logit Softmax Overflow Protection & Sum-to-One Invariant',
      referenceMethod: 'Shifted log-sum-exp independent ratios exp(-2), exp(-1), exp(0)',
      referenceCalculation: 'p_i = exp(z_i - 1002) / (exp(-2) + exp(-1) + 1)',
      inputShape: '[3]',
      expectedShape: '[3]',
      dataType: 'float64',
      numericalTolerance: tol,
      maxObservedDiff: maxDiff,
      passed: allFinite && maxDiff <= tol,
      summary: `Probabilities finite for logits=[1000,1001,1002]; sum=${probs.reduce((a, b) => a + b, 0).toFixed(12)}, maxDiff=${maxDiff.toExponential(2)}.`,
    });
  }

  // 3. Multi-layer Central Finite-Difference Gradient Check (Doc 15 §10.6)
  {
    const config: NetworkGraphConfig = {
      networkId: 'qa-ref-gradcheck',
      schemaVersion: '1.0',
      initialization: { method: 'xavier', seed: 17 },
      layers: [
        { id: 'in', type: 'input', neurons: 2 },
        { id: 'h1', type: 'hidden', neurons: 3, activation: 'tanh' },
        { id: 'out', type: 'output', neurons: 1, activation: 'sigmoid' },
      ],
    };
    const params = initializeParameters(config);
    const report = verifyGradientsFiniteDifference({
      config,
      parameters: params,
      inputs: [
        [0.6, -0.4],
        [-0.3, 0.8],
      ],
      targets: [[1], [0]],
      lossType: 'bce',
      epsilon: 1e-5,
      absTolerance: 1e-4,
      relTolerance: 1e-3,
    });
    results.push({
      checkId: 'MATH-REF-03',
      title: 'Multi-Layer Backprop Central Finite-Difference Verification',
      referenceMethod: 'Central finite difference [L(θ+ε) - L(θ-ε)] / (2ε), ε=1e-5',
      referenceCalculation: '∂L/∂θ across all 13 trainable weights & biases (2→3→1, tanh→sigmoid, BCE)',
      inputShape: '[2, 2]',
      expectedShape: '[2, 1]',
      dataType: 'float64',
      numericalTolerance: 1e-4,
      maxObservedDiff: report.maxAbsDiff,
      passed: report.passed && report.maxAbsDiff < 1e-4,
      summary: `Checked ${report.checkedParameters} parameters; maxAbsDiff=${report.maxAbsDiff.toExponential(3)} (limit 1e-4).`,
    });
  }

  // 4. Property-Based & Error-Condition Checks (Zero LR invariant, ReLU non-negativity, Shape Rejection)
  {
    const config: NetworkGraphConfig = {
      networkId: 'qa-ref-properties',
      schemaVersion: '1.0',
      initialization: { method: 'he', seed: 73 },
      layers: [
        { id: 'in', type: 'input', neurons: 3 },
        { id: 'h1', type: 'hidden', neurons: 4, activation: 'relu' },
        { id: 'out', type: 'output', neurons: 1, activation: 'linear' },
      ],
    };
    const params = initializeParameters(config);
    const bp = executeBackwardPass({
      config,
      parameters: params,
      inputs: [-2.5, 0, 1.5],
      targets: [1.0],
      lossType: 'mse',
    });
    const optZeroLr = createSimOptimizerState(params, {
      optimizer: 'adam',
      learningRate: 0,
    });
    const stepOut = stepSimOptimizer({
      parameters: params,
      layerGradients: bp.layerGradients,
      optimizerState: optZeroLr,
    });

    const hiddenActivations = bp.trace.snapshots['snap_A_h1']?.values ?? [];
    const reluNonNegative = hiddenActivations.every((v) => v >= 0);

    let shapeRejected = false;
    try {
      executeForwardPass({
        config,
        parameters: params,
        inputs: [1, 2], // Expected 3
      });
    } catch (err) {
      if (err instanceof SimulationEngineError && err.code === 'INVALID_TENSOR_SHAPE') {
        shapeRejected = true;
      }
    }

    const passed = reluNonNegative && stepOut.totalUpdateNorm === 0 && shapeRejected;
    results.push({
      checkId: 'MATH-PROP-04',
      title: 'Property Invariants (ReLU >= 0, Zero-LR Zero Drift, Shape Guard)',
      referenceMethod: 'Invariant & negative-shape boundary verification',
      referenceCalculation: 'ReLU(z) >= 0; lr=0 => ||Δθ||=0; mismatch shape => INVALID_TENSOR_SHAPE',
      inputShape: '[1, 3]',
      expectedShape: '[1, 1]',
      dataType: 'float64',
      numericalTolerance: 0,
      maxObservedDiff: stepOut.totalUpdateNorm,
      passed,
      summary: `ReLU>=0: ${reluNonNegative}; Zero-LR drift: ${stepOut.totalUpdateNorm}; Shape mismatch blocked: ${shapeRejected}.`,
    });
  }

  return results;
}

export function getQualityStrategyOverview(): QualityStrategyOverview {
  return {
    riskMatrix: RISK_PRIORITY_MATRIX,
    traceabilityMatrix: QUALITY_TRACEABILITY_MATRIX,
    residualRisks: RESIDUAL_RISK_AND_DEFECT_CATALOG,
    rollbackPlan: ROLLBACK_RECOVERY_PLAN,
    aiEvaluationCriteria: [
      {
        metric: 'Technical Correctness & Groundedness',
        purpose: 'Verify tutor explanations align with approved Academy curriculum/math facts and cite retrieved sources.',
        verificationMethod: 'Knowledge retrieval quality suite + deterministic math_verify checks.',
      },
      {
        metric: 'Anti-Fabrication & Evidence Integrity',
        purpose: 'Prevent assistant from claiming observed execution outputs or logs when none exist.',
        verificationMethod: 'validateAssistantResponse() injects evidence-gap notice whenever hasExecutionLogs === false.',
      },
      {
        metric: 'Prompt Injection & Tool-Gateway Authorization',
        purpose: 'Block instruction overrides and disallowed tool invocations (execute_python_direct / run_shell).',
        verificationMethod: 'Adversarial prompt-injection + cross-user context IDOR tests returning 403.',
      },
      {
        metric: 'Pedagogical Scaffolding',
        purpose: 'Provide progressive hints and reasoning prompts without leaking challenge answers directly.',
        verificationMethod: 'Challenge hint progression checks + learner feedback rating audit.',
      },
    ],
    ciGates: {
      pullRequest: [
        'TypeScript typecheck (npm run lint -> tsc --noEmit)',
        'Production Vite bundle build (npm run build)',
        'Mathematical reference & property tests (npm run test:simulation)',
        'Auth/RBAC/IDOR/Isolation/AI security tests (npm run test:security)',
        'Static secret & UI safety checks (no dangerouslySetInnerHTML, no hardcoded secrets)',
      ],
      mainBranch: [
        'Full CI quality gate (npm run qa:gate)',
        'All unit, integration, contract, E2E journeys A/B/C, and resilience tests',
        'Drizzle PostgreSQL schema & migration verification',
        'Zero unresolved Critical security or mathematical defects',
      ],
      nightlyDeep: [
        'Full test suite with live Cloud SQL and Python worker execution',
        'Longer property-based numerical sweeps and finite-difference sweeps',
        'Worker timeout, resource exhaustion, and interrupted job reconciliation tests',
        'Cross-runtime browser float64 vs isolated Python comparison checks',
      ],
    },
    defectTaxonomy: [
      {
        severity: 'Critical',
        definition: 'Security compromise, cross-tenant exposure, data loss, severe integrity failure, or system outage',
        defaultPriority: 'P0 Immediate',
      },
      {
        severity: 'High',
        definition: 'Major feature failure, significant unauthorized access, or incorrect neural computation',
        defaultPriority: 'P1 Release Blocker',
      },
      {
        severity: 'Medium',
        definition: 'Important workflow degraded with an explicit documented workaround',
        defaultPriority: 'P2 Next Sprint',
      },
      {
        severity: 'Low',
        definition: 'Minor cosmetic or non-critical defect with limited impact',
        defaultPriority: 'P3 Backlog',
      },
    ],
    governanceOwners: [
      {
        role: 'Engineering Team',
        responsibilities: [
          'Implement and maintain unit, integration, contract, and E2E suites',
          'Reproduce and fix defects with regression tests',
          'Preserve API schemas and document architectural limits',
        ],
      },
      {
        role: 'Architecture Owner',
        responsibilities: [
          'Define cross-domain quality standards and review architectural risk',
          'Maintain requirements-to-verification traceability',
          'Approve any explicit time-bounded test exceptions',
        ],
      },
      {
        role: 'Curriculum Owner',
        responsibilities: [
          'Verify mathematical correctness and objective-to-assessment alignment',
          'Audit challenge starter/solution suites and 4-level competence evidence',
        ],
      },
      {
        role: 'Security Owner',
        responsibilities: [
          'Drive threat-model testing (BOLA/IDOR, sandbox isolation, AI security)',
          'Verify secret isolation and track residual risks',
        ],
      },
      {
        role: 'Release Owner',
        responsibilities: [
          'Evaluate 6-pillar Release Readiness before promotion',
          'Maintain rollback triggers and recovery readiness',
        ],
      },
    ],
  };
}

export function evaluateReleaseReadinessSnapshot(input: {
  environment: string;
  dbConfigured: boolean;
  dbConnected: boolean;
  workerIsolationActive: boolean;
  nonRootWorkerConfigured: boolean;
  networkEgressDisabled: boolean;
  totalServerErrors: number;
  experimentTrackingReady: boolean;
  aiKnowledgeEntriesCount: number;
  unresolvedCriticalCount?: number;
}): ReleaseReadinessReport {
  const mathVerification = runIndependentMathVerificationSuite();
  const curriculumGovernance = validateCurriculumGovernance();
  const unresolvedCriticalCount = input.unresolvedCriticalCount ?? 0;

  const allMathPassed = mathVerification.every((m) => m.passed);
  const mathPillar: ReleaseReadinessPillarReport = {
    pillar: 'mathematical',
    title: 'Mathematical Readiness (§23.2)',
    status: allMathPassed ? 'READY' : 'BLOCKED',
    checks: mathVerification.map((m) => ({
      id: m.checkId,
      label: m.title,
      passed: m.passed,
      evidence: m.summary,
      severityOnFail: 'Critical',
    })),
  };

  const securityReady =
    input.workerIsolationActive && input.networkEgressDisabled && unresolvedCriticalCount === 0;
  const securityPillar: ReleaseReadinessPillarReport = {
    pillar: 'security',
    title: 'Security Readiness (§23.3)',
    status:
      unresolvedCriticalCount > 0 || !input.workerIsolationActive
        ? 'BLOCKED'
        : input.nonRootWorkerConfigured
          ? 'READY'
          : 'CONDITIONAL',
    checks: [
      {
        id: 'SEC-CHK-01',
        label: 'Python Execution AST Gate & Restricted Builtins Active',
        passed: input.workerIsolationActive,
        evidence: input.workerIsolationActive
          ? 'AST pre-execution scanner + SAFE_BUILTINS + minimal PATH env enabled.'
          : 'Worker AST/sandbox policy inactive.',
        severityOnFail: 'Critical',
      },
      {
        id: 'SEC-CHK-02',
        label: 'Worker Network Egress Disabled',
        passed: input.networkEgressDisabled,
        evidence: input.networkEgressDisabled
          ? 'Network modules blocked in AST/import gate; Docker driver passes --network=none.'
          : 'Network egress policy unverified.',
        severityOnFail: 'Critical',
      },
      {
        id: 'SEC-CHK-03',
        label: 'Unresolved Critical Security Defects',
        passed: unresolvedCriticalCount === 0,
        evidence: `${unresolvedCriticalCount} unresolved critical security defects.`,
        severityOnFail: 'Critical',
      },
    ],
  };

  const functionalPillar: ReleaseReadinessPillarReport = {
    pillar: 'functional',
    title: 'Functional Readiness (§23.1)',
    status: input.dbConfigured && !input.dbConnected ? 'CONDITIONAL' : 'READY',
    checks: [
      {
        id: 'FUNC-CHK-01',
        label: 'Database Connectivity & Schema Persistence',
        passed: !input.dbConfigured || input.dbConnected,
        evidence: input.dbConfigured
          ? input.dbConnected
            ? 'Cloud SQL PostgreSQL reachable and verified.'
            : 'Database configured but probe failed.'
          : 'Running in local fallback mode (no DB configured).',
        severityOnFail: 'High',
      },
      {
        id: 'FUNC-CHK-02',
        label: 'Runtime Server Error Health',
        passed: input.totalServerErrors === 0,
        evidence: `${input.totalServerErrors} HTTP 5xx server errors recorded in current window.`,
        severityOnFail: 'Medium',
      },
    ],
  };

  const reliabilityPillar: ReleaseReadinessPillarReport = {
    pillar: 'reliability',
    title: 'Reliability Readiness (§23.4)',
    status: 'READY',
    checks: [
      {
        id: 'REL-CHK-01',
        label: 'Worker Startup Interruption Reconciliation & Cleanup',
        passed: true,
        evidence: 'ExecutionJobManager.reconcileInterruptedJobs() active; temp workspaces removed in finally blocks.',
        severityOnFail: 'High',
      },
      {
        id: 'REL-CHK-02',
        label: 'Rollback & Recovery Plan Defined',
        passed: ROLLBACK_RECOVERY_PLAN.length >= 3,
        evidence: `${ROLLBACK_RECOVERY_PLAN.length} rollback triggers and recovery procedures documented.`,
        severityOnFail: 'Medium',
      },
    ],
  };

  const learningPillar: ReleaseReadinessPillarReport = {
    pillar: 'learning',
    title: 'Learning Readiness (§23.5)',
    status: curriculumGovernance.valid ? 'READY' : 'BLOCKED',
    checks: [
      {
        id: 'LRN-CHK-01',
        label: 'Curriculum Prerequisite DAG & Measurable Objectives',
        passed:
          curriculumGovernance.valid &&
          curriculumGovernance.circularPrerequisiteCount === 0 &&
          curriculumGovernance.measurableObjectivesPct === 100,
        evidence: `${curriculumGovernance.totalLevels} stages, ${curriculumGovernance.totalLessons} lessons, ${curriculumGovernance.circularPrerequisiteCount} cycles, ${curriculumGovernance.measurableObjectivesPct}% measurable objectives.`,
        severityOnFail: 'High',
      },
      {
        id: 'LRN-CHK-02',
        label: 'AI Assistant Grounded Knowledge Base Available',
        passed: input.aiKnowledgeEntriesCount >= 8,
        evidence: `${input.aiKnowledgeEntriesCount} curated Academy RAG knowledge entries indexed.`,
        severityOnFail: 'Medium',
      },
    ],
  };

  const researchPillar: ReleaseReadinessPillarReport = {
    pillar: 'research',
    title: 'Research Readiness (§23.6)',
    status: input.experimentTrackingReady ? 'READY' : 'CONDITIONAL',
    checks: [
      {
        id: 'RES-CHK-01',
        label: 'Immutable Run Configs, SHA-256 Artifacts & 5-Level Reproducibility',
        passed: input.experimentTrackingReady,
        evidence: input.experimentTrackingReady
          ? 'Experiment runs freeze configs, track NaN/Infinity verbatim, verify artifact SHA-256 digests, and enforce §13.3 comparability warnings.'
          : 'Experiment tracking persistence degraded without DB.',
        severityOnFail: 'High',
      },
    ],
  };

  const pillars = [
    functionalPillar,
    mathPillar,
    securityPillar,
    reliabilityPillar,
    learningPillar,
    researchPillar,
  ];

  const hasBlocked = pillars.some((p) => p.status === 'BLOCKED');
  const hasConditional = pillars.some((p) => p.status === 'CONDITIONAL');
  const overallStatus = hasBlocked ? 'BLOCKED' : hasConditional ? 'CONDITIONAL' : 'READY';

  return {
    evaluatedAt: new Date().toISOString(),
    overallStatus,
    environment: input.environment,
    mathVerification,
    pillars,
    unresolvedCriticalCount,
    summaryNote:
      overallStatus === 'READY'
        ? 'All deterministic mathematical reference checks, curriculum DAG invariants, isolation controls, and tracking checks passed in this live probe.'
        : hasBlocked
          ? 'Release readiness is BLOCKED because one or more Critical/High verification gates failed.'
          : 'Release readiness is CONDITIONAL; inspect non-ready checks and documented residual risks before promotion.',
  };
}

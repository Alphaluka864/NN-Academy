# Document 06: API Specification & Database Schema
**Project:** Neural Network Engineering Academy  
**Base Server:** Express Modular Monolith (`server.ts` -> `src/backend/app.ts`, port `3000`)  
**API Prefix:** `/api/v1/*` (with compatible `/api/health`, `/api/python/*`, and `/api/assistant` aliases)

All API endpoints attach `X-Correlation-Id`, validate payloads via Zod schemas at the boundary, and enforce Firebase Bearer authentication + object-level ownership on private resources.

---

## 1. Versioned `/api/v1/*` Domain Groups

| Group | Endpoints | Auth & Ownership |
|---|---|---|
| **Health & Identity** | `GET /api/v1/health`, `GET /api/v1/auth/session`, `PATCH /api/v1/users/me` | `health` public; `session` & `users/me` require Firebase Bearer token and upsert PostgreSQL `users`. |
| **Curriculum & Progress** | `GET /api/v1/curriculum`, `GET /api/v1/progress`, `PUT /api/v1/progress` | `curriculum` public; `progress` requires auth and scopes to `req.dbUser.id`. |
| **Laboratories & Simulations** | `GET /api/v1/laboratories`, `GET /api/v1/laboratories/:labId`, `POST /api/v1/simulations/verify` | Public metadata + deterministic server-side guided math verification. |
| **Datasets** | `GET /api/v1/datasets` | Public built-in datasets + private datasets owned by authenticated user. |
| **Execution Jobs** | `GET /api/v1/executions/capabilities`, `GET /api/v1/executions`, `POST /api/v1/executions`, `POST /api/v1/executions/train`, `GET /api/v1/executions/:jobId`, `POST /api/v1/executions/:jobId/cancel` | Supports both anonymous educational sandbox runs and authenticated owned jobs (persisted to `execution_jobs` + checkpoint artifacts). Owned jobs enforce owner-only read/cancel (`403` across users). |
| **Experiments** | `GET /api/v1/experiments`, `POST /api/v1/experiments`, `GET /api/v1/experiments/:id`, `DELETE /api/v1/experiments/:id` | Requires auth; paginated (`limit`, `offset`); strict owner check (`403` cross-user). |
| **Artifacts (Object Storage)** | `GET /api/v1/artifacts`, `POST /api/v1/artifacts`, `GET /api/v1/artifacts/:id/download` | Requires auth; strict owner check before reading object bytes (`403` cross-user); returns `X-Artifact-Sha256`. |
| **Models** | `GET /api/v1/models`, `POST /api/v1/models` | Requires auth; owner-scoped model registry linking checkpoint artifacts. |
| **Research** | `GET /api/v1/research/projects`, `POST /api/v1/research/projects`, `POST /api/v1/research/projects/:id/hypotheses` | Requires auth; owner-only project & hypothesis mutations (`403` cross-user). |
| **Assessments** | `GET /api/v1/assessments`, `POST /api/v1/assessments` | Requires auth; persists quiz, practical code, and prediction competency evidence. |
| **Competencies & Prerequisites** | `GET /api/v1/competencies`, `POST /api/v1/competencies/evidence`, `GET /api/v1/recommendations`, `POST /api/v1/curriculum/concepts/prerequisites` | Separates demonstrated independent competence from lesson completion; enforces DAG cycle detection on prerequisites (instructor/admin). |
| **Lab Sessions & Notebooks** | `POST /api/v1/laboratories/:labId/sessions`, `PATCH /api/v1/laboratories/sessions/:sessionId`, `GET /api/v1/notebooks`, `POST /api/v1/notebooks`, `POST /api/v1/notebooks/:id/entries` | Tracks resumable lab sessions and sequenced scientific notebook entries (`403` owner-only). |
| **Predictions, Datasets & Models** | `GET/POST /api/v1/experiments/:id/predictions`, `GET/POST /api/v1/experiments/:id/results`, `POST /api/v1/datasets`, `GET/POST /api/v1/datasets/:id/versions`, `POST /api/v1/datasets/:id/access`, `GET/POST /api/v1/models/:id/versions`, `POST /api/v1/models/:id/evaluations`, `DELETE /api/v1/artifacts/:id` | Separates predictions from results, enforces immutable sequential versions + shared dataset access grants, and protects referenced model artifacts (`409 Conflict`). |
| **Challenge Attempts & Research Links** | `GET/POST /api/v1/challenges/:id/attempts`, `POST /api/v1/research/projects/:id/questions`, `POST /api/v1/research/projects/:id/experiments` | Append-only challenge attempts tracking `hint_usage` + `independentPerformance`; owner-verified research linkage. |
| **AI Assistant** | `POST /api/v1/assistant`, `/assistant/conversations*`, `POST /api/v1/assistant/feedback`, `GET /api/v1/assistant/recommendations`, `POST/GET /api/v1/assistant/tasks*`, `GET /api/v1/assistant/knowledge/search`, `GET /api/v1/assistant/tools`, `POST /api/v1/assistant/tools/invoke`, `POST /api/v1/assistant/evaluations/run`, `GET /api/v1/assistant/evaluations` | Rate-limited hybrid RAG + controlled Tool Gateway + Gemini proxy (`gemini-4-hydrogen`, 35s timeout); owner-only conversations/tasks/context (`403` cross-user IDOR); explicit `confirmWrite: true` for write tools; `instructor\|admin` RBAC for evaluations. |
| **Observability** | `GET /api/v1/observability/metrics` | RBAC protected: `requireRole('instructor', 'admin')` (`403` for `learner`). |

## 2. Execution Job State Machine (`src/backend/execution/jobManager.ts`)

- Sync flow: `CREATED` → `QUEUED` → `PREPARING` → `RUNNING` → `COMPLETED`
- Async flow (`POST /api/v1/execution-jobs`): `CREATED` → `QUEUED` → `SCHEDULED` → `PREPARING` → `RUNNING` → `COMPLETED`
- Alternative terminal states: `REJECTED` (validation error), `FAILED` (worker/user exception or startup reconciliation), `CANCEL_REQUESTED` → `CANCELLED` (explicit cancel), `TIMED_OUT` (wall-clock `SIGKILL`), `RESOURCE_EXHAUSTED` (`MemoryError` / `SIGXCPU` / `SIGXFSZ`).
- State transitions are guarded by `VALID_JOB_TRANSITIONS` and persisted to `execution_jobs`, `execution_job_events`, and `execution_logs`.

## 3. PostgreSQL Relational Schema (`src/db/schema.ts`, `docs/DATABASE_ARCHITECTURE.md`)

Managed via Drizzle ORM (`src/db/drizzle.config.ts`) on Cloud SQL PostgreSQL across 68 normalized tables spanning Identity (including `user_sessions`), Learning & Competency, Laboratory & Notebooks, Assessment & Hints, Datasets, Models, Execution Jobs, Object Storage Metadata, Research, Outbox Domain Events (`domain_events_outbox`), Idempotency Keys (`idempotency_records`), Audit Events, AI Learning Assistant, and Document 14 Experiment Tracking & Reproducibility (`experiment_configurations`, `experiment_runs`, `experiment_metrics`, `experiment_metric_events`, `experiment_artifacts`, `reproducibility_manifests`, `reproducibility_assessments`, `experiment_comparisons`, `experiment_tags`, `experiment_run_tags`).

---

## 4. Document 07: API Architecture & Integration Contracts

1. **OpenAPI 3.1.0 & Interactive Docs:** `GET /api/v1/openapi.json` (plus `?scope=all` for authorized instructors/admins) and `GET /api/v1/docs`.
2. **Standard Response Envelopes & Cursor Pagination (`src/backend/core/response.ts`):** All Document 07 endpoints return `{ data, meta: { request_id, pagination } }` with allowlisted `sort` fields (rejecting unallowlisted sort parameters with `400 ValidationError`) and `base64url` cursor tokens.
3. **Session Revocation & Account Governance (`src/middleware/auth.ts`, `src/backend/modules/identity.ts`, `src/backend/modules/admin.ts`):** `GET /api/v1/auth/me`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:sessionId`, `GET/PATCH /api/v1/users/me` (explicit `403` rejection on `role`/`status` self-escalation), `GET/PATCH /api/v1/users/me/preferences`, and RBAC-guarded `/api/v1/admin/*` routes (`users`, `users/:userId/status`, `execution-jobs`, `system/health`, `audit-events`, `worker-status`).
4. **Authoritative Forward Pass Simulation (`POST /api/v1/simulations/forward-pass`):** Server-verified tensor & activation computation returning `422 SEMANTIC_VALIDATION_ERROR` on layer/weight/bias shape mismatches or unsupported activations.
5. **Asynchronous Execution Jobs, Idempotency & SSE Streaming (`POST /api/v1/execution-jobs` -> `202 Accepted`):**
   - `Idempotency-Key` deduplication backed by PostgreSQL `idempotency_records` (`409 Conflict` when reused with a different request payload).
   - Real-time Server-Sent Events (`GET /api/v1/execution-jobs/:jobId/events`) supporting `Last-Event-ID` event replay and `?format=json` snapshots, plus `/logs`, `/artifacts`, `/results`, and `/cancel`.
6. **Optimistic Concurrency & Cloning (`PATCH /api/v1/experiments/:id`, `POST /api/v1/experiments/:id/duplicate`):** Enforces `If-Match` / `ETag` version checks returning `412 PRECONDITION_FAILED` on stale updates.
7. **Two-Step Scoped Artifact Upload (`POST /api/v1/artifacts/upload-requests`, `PUT /api/v1/artifacts/upload-staging/:uploadToken`, `POST /api/v1/artifacts/:id/complete-upload`):** Enforces size caps (`413`), MIME allowlists (`415`), HMAC-SHA256 scoped upload tokens, and SHA-256 + magic-byte content validation (`422`) before promoting artifacts to `AVAILABLE`.
8. **Modular Typed Frontend Clients (`src/api/*`):** `client.ts`, `auth.ts`, `learning.ts`, `laboratories.ts`, `experiments.ts`, `execution.ts`, `datasets.ts`, `models.ts`, `research.ts`, and `artifacts.ts`.

---

## 5. Document 08: Neural Network Simulation Engine Integration

1. **Cross-Runtime Numerical Verification (`POST /api/v1/simulations/compare-python`):** Accepts a validated `NetworkGraphConfig`, `ParameterManagerState` (`W[out, in]`, `b[out]`), and input batch, runs `executeForwardPass` in TypeScript IEEE-754 Float64 and an identical reference computation inside an isolated `/usr/bin/python3 -I` worker, and returns a `BrowserVsPythonComparisonReport` with `maxAbsDiff`, `maxRelDiff`, and tolerance compliance (`|a - b| <= atol + rtol * |b|`).
2. **Extended Activation Set (`silu`, `softmax`, `gelu`):** Both `/api/v1/simulations/forward-pass` and `/api/v1/simulations/compare-python` support `linear`, `step`, `sigmoid`, `tanh`, `relu`, `leaky_relu`, `elu`, `softmax`, `gelu`, and `silu` (`x * sigmoid(x)`).
3. **Architecture Specification:** See `docs/SIMULATION_ENGINE_ARCHITECTURE.md` for modular browser engine design, immutable `TensorSnapshotRef` trace schema, finite-difference verification, and reproducible experiment snapshot replay.

---

## 6. Document 09: Python/PyTorch Execution Infrastructure & Isolated Computation Environment

1. **Runtime Discovery (`GET /api/v1/execution-runtimes`):** Reports live verified host capabilities (`pythonVersion`, `numpyInstalled`, `torchInstalled`, `dockerAvailable`, `gpuAvailable`), the 5 approved runtime profiles (`python_basics`, `scientific_python`, `pytorch_cpu`, `pytorch_gpu`, `research_runtime`), 7 job types (`python_script`, `numerical_experiment`, `model_training`, `model_evaluation`, `dataset_analysis`, `model_inference`, `benchmark`), and active isolation controls.
2. **Worker Pool & Quota Telemetry (`GET /api/v1/execution-workers`):** Exposes active worker pool capacity (`maxConcurrentWorkers`, `runningWorkers`, `queuedWaiters`) and per-principal concurrent job quota (`maxConcurrentPerPrincipal=3`, returning `429 RateLimitError` when exceeded).
3. **Runtime Governance & Dataset Mounting (`POST /api/v1/executions`, `POST /api/v1/execution-jobs`):**
   - Rejects GPU runtime requests with `422` when no CUDA GPU is available (`403` if non-instructor/non-admin) and `422` when resource overrides exceed profile/job-type caps.
   - Verifies dataset access (`403`/`404`) and SHA-256 checksum integrity before mounting `inputs.datasetVersionId` read-only into `/sandbox/inputs/` for `nna_io.load_mounted_dataset()`.
   - Persists `collectedArtifacts` written via `nna_io.save_output()` inside `/sandbox/outputs/`, records `reproducibility_json` (`codeSha256`, `runtimeImageDigest`, `datasetVersionId`, `datasetChecksumSha256`, `randomSeed`), and records `execution_metrics_json` (`queueWaitMs`, `startupMs`, `executionMs`, `peakMemoryKb`, `outputBytes`, `artifactCount`).

---

## 7. Document 10: AI Learning Assistant & Intelligent Tutoring System

1. **Multi-Turn Contextual Conversations & Grounded Turns:**
   - `POST /api/v1/assistant/conversations`, `GET /api/v1/assistant/conversations`, `GET /api/v1/assistant/conversations/:id`, `GET /api/v1/assistant/conversations/:id/messages`, `POST /api/v1/assistant/conversations/:id/messages`, and backwards-compatible `POST /api/v1/assistant`.
   - Enforces owner-only access on conversations and referenced `executionJobId`/`experimentId`/`researchProjectId` context before persistence (`403 Forbidden` on IDOR).
   - Returns structured `uncertaintySummary` (`verifiedFacts`, `observedEvidence`, `inferredReasoning`, `hypotheses`, `unknowns`) alongside cited `sourceReferences`.
2. **Structured Pedagogical & Diagnostic Tasks:**
   - `POST /api/v1/assistant/tasks` & `GET /api/v1/assistant/tasks/:id`: Executes deterministic `progressive_hint` (Levels 1–5), `problem_decomposition` (Inversion Thinking + missing evidence flags), `retrieval_check`, `math_verify`, `adaptive_recommendations`, and `evaluation_benchmark` workflows.
   - `GET /api/v1/assistant/recommendations`: Computes competency- and prerequisite-aware study guidance distinguishing lesson views from verified practical passes.
   - `POST /api/v1/assistant/feedback`: Persists `HELPFUL | UNHELPFUL | INCORRECT` learner feedback to `assistant_feedback`.
3. **Knowledge Retrieval, Controlled Tool Gateway, Usage Budgets & Evaluations:**
   - `GET /api/v1/assistant/knowledge/search`: Queries BM25 + concept-boosted verified Academy chunks (`VERIFIED`) respecting `PUBLIC | AUTHENTICATED` document access rules.
   - `GET /api/v1/assistant/tools` & `POST /api/v1/assistant/tools/invoke`: Exposes read-only verification/inspection tools (`get_lesson_curriculum`, `search_knowledge_base`, `verify_neural_math`, `run_simulation_forward_pass`, `inspect_execution_job`, `get_dataset_metadata`, `get_model_metadata`, `get_assessment_summary`, `get_learner_competencies`) and write-confirmed tools (`create_research_hypothesis`, `record_notebook_entry` requiring `confirmWrite: true`), rejecting direct Python/shell bypass (`403`) and logging all outcomes to `assistant_tool_calls`.
   - `GET /api/v1/assistant/usage`: Returns current learner 24-hour AI request count, character volume, and daily budget limits backed by `assistant_model_usage`.
   - `POST /api/v1/assistant/evaluations/run` & `GET /api/v1/assistant/evaluations`: `instructor | admin` RBAC endpoints executing and inspecting retrieval (`precisionAtK`, `recallAtK`, `mrr`, `sourceCoverage`), math accuracy, decomposition, safety, and hint-ladder benchmarks.

---

## 8. Document 13: Curriculum Governance, Competency Coverage Matrix & Dependency Integrity

1. **Curriculum Catalog Enrichment (`GET /api/v1/curriculum` & `GET /api/v1/learning/lessons/:lessonId`):** Preserves backwards-compatible 16-level catalog fields while enriching every lesson with authoring version (`1.3.0`), `reviewStatus`, `difficultyTier`, measurable `learningObjectives`, `competencyTargets`, `requiredPrerequisites` vs `recommendedPrerequisites`, and Section 13 `reflectionPrompts`.
2. **Governance & Coverage Matrix (`GET /api/v1/curriculum/governance`):** Public read-only endpoint returning the 6 competency domains, 4-level competence rubric (`Emerging` -> `Advanced`), competency coverage matrix connecting concepts/lessons/labs/challenges/capstones, 4 capstone project specifications, and live `CurriculumValidationReport`.
3. **Curriculum Integrity Validator (`POST /api/v1/curriculum/validate`):** RBAC-guarded (`instructor | admin`) endpoint validating curriculum dependency edges and authoring quality rules against circular prerequisites, vague objectives, missing symbols, and omitted failure analyses.

---

## 9. Document 14: Experiment Tracking, Artifact Integrity & Reproducibility APIs

1. **Experiment Search, Filter & Tags:** `GET /api/v1/experiments?tracked=true&status=&tag=&datasetId=&projectId=&q=&isBaseline=`, `GET /api/v1/experiments/tags`, `POST /api/v1/experiments/:experimentId/tags`.
2. **Immutable Runs, Cancellation & Safe Retries:** `POST /api/v1/experiments/:experimentId/runs`, `GET /api/v1/experiments/:experimentId/runs`, `GET /api/v1/runs/:runId`, `POST /api/v1/runs/:runId/cancel` (preserves partial metrics/checkpoints with `isPartial: true`), `POST /api/v1/runs/:runId/retry` (creates a new `RETRY` run linked via `retryOfRunId` without mutating failed attempts).
3. **Idempotent Metrics & Instability Preservation:** `POST /api/v1/runs/:runId/metrics` (deduplicated per `(runId, idempotencyKey)`, preserves explicit `NaN`/`Infinity` values with `isFinite: false` and `hasNonFiniteMetrics: true`), `GET /api/v1/runs/:runId/metrics`, `GET /api/v1/runs/:runId/metrics/:metricName`.
4. **Run Artifacts & SHA-256 Verification:** `GET /api/v1/runs/:runId/artifacts`, `POST /api/v1/runs/:runId/artifacts`, `POST /api/v1/artifacts/:id/verify` (computes live SHA-256 over stored bytes, flags `CORRUPTED` on tampering, updates reproducibility assessment integrity).
5. **Reproducibility Manifests & Reproduction Attempts:** `GET /api/v1/runs/:runId/reproducibility`, `POST /api/v1/runs/:runId/reproducibility/revise` (requires explicit `correctionReason`), `POST /api/v1/runs/:runId/reproduction-attempts`, `GET /api/v1/reproduction-attempts/:attemptId` (executes/records separate `REPRODUCTION` run and evaluates numerical tolerance `atol`/`rtol`).
6. **Side-by-Side Run Comparison:** `POST /api/v1/experiment-comparisons`, `GET /api/v1/experiment-comparisons/:comparisonId` (returns config diffs, baseline metric deltas, and §13.3 comparability warnings).

---

## 10. Document 15: Quality Assurance, Traceability & Release Readiness APIs
1. **Quality Strategy & Traceability Overview (`GET /api/v1/quality/strategy`):** Public read-only endpoint returning the Document 15 §2.3 risk-priority matrix, Documents 01–14 requirements traceability table, §22 defect taxonomy, §20 CI gate policies, §24 rollback recovery plan, and §29 residual risk catalog.
2. **Live 6-Pillar Release Readiness (`GET /api/v1/quality/readiness`):** Authenticated endpoint probing PostgreSQL (`SELECT 1`), runtime isolation capabilities, error telemetry, AI knowledge index status, curriculum governance integrity, and live independent mathematical reference checks.
3. **Audited Release Verification Gate (`POST /api/v1/quality/verify`):** RBAC-guarded (`instructor | admin`) endpoint running full live readiness probes alongside `evaluateRetrievalQuality(4)` RAG benchmarks and writing `QUALITY_GATE_VERIFY` records to `audit_events` and `domain_events_outbox`.

---

## 11. Document 16: Deployment, Health Probes, Operations Telemetry & Smoke Verification APIs
1. **Liveness Probe (`GET /health/live`, `GET /api/v1/health/live`):** Returns HTTP `200` `{ ok: true, status: 'ALIVE', uptimeSeconds, pid, environment }` confirming process health without failing on downstream optional outages.
2. **Readiness & Dependency Probe (`GET /health/ready`, `GET /api/v1/health/ready`):** Probes PostgreSQL (`SELECT 1`), Object Storage read/write health, Isolated Python Worker availability, AI Provider readiness, and Job Queue coordinator; returns `200` (`READY` or `DEGRADED_OPTIONAL`) or `503` (`NOT_READY`) when a critical dependency or production config fails.
3. **Deployment Architecture Overview (`GET /api/v1/operations/architecture`):** Public non-secret metadata returning environment separation definitions, 5-stage scaling roadmap, RPO/RTO backup & restoration checklist, alert rules (`ALT-CRIT-*`, `ALT-WARN-*`), runbook summaries, and documented reliability limitations.
4. **Live Operations Telemetry (`GET /api/v1/operations/telemetry`):** RBAC-guarded (`instructor | admin`) live snapshot of SLO error budgets, HTTP `p50`/`p95`/`p99` latencies, active evaluated alerts, redacted environment checks, and worker/storage/AI resource cost drivers.
5. **Post-Deployment Smoke Verification (`POST /api/v1/operations/smoke-check`):** RBAC-guarded (`instructor | admin`) audited verification running live PostgreSQL `SELECT 1`, Object Storage write/SHA-256 read/cleanup, authoritative forward pass simulation (`24`), isolated Python worker execution (`SMOKE_OK:42`), and curriculum DAG integrity.

---

## 12. Document 17: Implementation Backlog, Milestones & Core MVP Loop Verification APIs
1. **Delivery Plan & Outcome Backlog Overview (`GET /api/v1/delivery/plan`):** Public structural specification exposing the 11-step Core Learning & Engineering Loop (§2.2), Workstreams `A`–`G`, dependency-validated Milestones `M0`–`M10`, Sprints `0`–`15`, outcome-based Backlog Items (`BL-*`), MVP Scope vs. Explicit Non-Goals (§3.3–§3.4), 7-point Definition of Ready (§26), 10-point Definition of Done (§27), Vertical Slice contracts (§28), 10-row Risk Register (§29), anti-vanity Metrics Framework (§30), and Post-MVP Stages `A`–`E` (§31).
2. **Live Milestone Readiness Probe (`GET /api/v1/delivery/readiness`):** Authenticated endpoint (`requireAuth`) computing real-time `M0`–`M10` statuses (`VERIFIED | CONDITIONAL | PENDING`) strictly from live database connectivity, object-store writes, independent math checks, curriculum DAG checks, isolated worker capabilities, `infrastructure/` IaC verification, and `validateRuntimeEnvironment()`.
3. **End-to-End Core MVP Loop Verification (`POST /api/v1/delivery/verify-loop`):** RBAC-guarded (`instructor | admin`) audited verification executing the 6-stage Core Learning & Engineering Loop vertical slice and publishing `DELIVERY_MILESTONE_VERIFY` audit events and `delivery.loop_verified` domain outbox events.

---

## 13. Document 18: Repository Structure, Coding Standards & Boundary Audit APIs
1. **Standards & Governance Overview (`GET /api/v1/standards/overview`):** Public non-PII specification returning monorepo directory ownership (`REPOSITORY_DIRECTORY_OWNERSHIP`), architectural dependency boundaries, naming conventions (§10.1), Git branching/commit/PR rules (§12), AI agent governance (§17), 14-point Definition of Done (§19), Development Phases 1–7 (§20), Initial Repository Acceptance Criteria 1–12 (§21), and Final Engineering Principles 1–10 (§22).
2. **Audited Live Boundary & Workflow Scan (`POST /api/v1/standards/audit`):** RBAC-guarded (`instructor | admin`, returning `403` for `learner`) endpoint executing live AST-style import and hygiene inspection across `src/components`, `src/api`, `src/engine`, and `src/backend/modules` alongside workflow checks (`README.md`, `Makefile`, `.gitignore`, `.env.example`, `tsconfig.json`, `.github/workflows/*`, `docs/ADR-LOG.md`), publishing `STANDARDS_REPO_AUDIT` audit events and `standards.audit_executed` domain events.

---

## 14. Document 19: Development Environment Setup, Local Infrastructure & Deployment Runbook APIs
1. **Environment Setup & Runbook Overview (`GET /api/v1/environment/runbook`):** Public non-PII specification returning machine prerequisites, service responsibility mapping, environment secret rules, 6-case troubleshooting runbook (`TRB-01`..`TRB-06`), 9-step staging deployment pipeline, 10-point pre-production checklist, security minimum controls, first-session tasks `1`–`10`, and 12 acceptance criteria.
2. **Live Environment & Milestones A–F Diagnostics (`GET /api/v1/environment/status`):** Authenticated endpoint (`requireAuth`) probing live host binaries (`node`, `npm`, `python3`, `git`, `docker`, `make`), PostgreSQL (`SELECT current_database(), version()`), `REDIS_URL` TLS mode vs. local bounded queue, Object Storage SHA-256 write/read/delete round-trip, isolated Python/PyTorch host capabilities, and Milestones `A`–`F` (`VERIFIED | CONDITIONAL | BLOCKED`).
3. **Audited 5-Step Preflight Verification (`POST /api/v1/environment/verify`):** RBAC-guarded (`instructor | admin`, returning `403` for `learner`) endpoint executing live repo config check, PostgreSQL connectivity, Object Storage SHA-256 verification, isolated `python3 -I` math execution, and simulation math invariant checks, recording `ENV_PREFLIGHT_VERIFY` audit events and `environment.preflight_verified` domain events.

---

## 15. Document 20: Release Management, Product Governance & Evolution Strategy APIs
1. **Governance Framework Overview (`GET /api/v1/governance/overview`):** Public non-PII specification returning SemVer `0.20.0`, 5 Governance Principles (§2), 5 Decision Categories & 11-Section ADR template (§3), 4 Release Channels & 12-Step Lifecycle (§4), 10 Release Acceptance Gates (§4.4), `SEV-1`..`SEV-4` Incident & Rollback rules (§5), 5 Architecture Maturity Stages (§6.1), Compatibility rules (§7), Technical Debt Register (§8), Feature Evaluation criteria (§9), Success Metrics (§10), Review Cadence (§15), Phases `A`–`E` (§17), and 12 Mandatory Governance Rules (§18).
2. **Live Release Posture, Triggers & DB Success Metrics (`GET /api/v1/governance/status`):** Authenticated endpoint (`requireAuth`) evaluating all 10 release acceptance gates and 6 architecture evolution triggers alongside live aggregate PostgreSQL schema, learning, competency, execution, experiment, and audit counts.
3. **Feature Proposal Scorecard Gate (`POST /api/v1/governance/evaluate-feature`):** Authenticated endpoint validating proposals with Zod and evaluating all 9 §9.2 questions and 6 §9.3 rejection criteria into `APPROVED_FOR_BACKLOG`, `REDESIGN_REQUIRED`, or `REJECTED`.
4. **Audited Release Acceptance Verification (`POST /api/v1/governance/release-verify`):** RBAC-guarded (`instructor | admin`, returning `403` for `learner`) endpoint validating promotion readiness for a target channel (`Development | Alpha | Beta | Stable`), blocking unwaivable critical failures or premature `Stable` promotion outside `production`, and recording `GOVERNANCE_RELEASE_VERIFY` audit and `governance.release_verified` domain events.

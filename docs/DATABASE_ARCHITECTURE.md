# Document 06: Database Architecture & Data Model Implementation
**Project:** Neural Network Engineering Academy  
**Primary Database:** Cloud SQL PostgreSQL (`ai-studio-bfd8cd68`, `europe-west2`)  
**ORM & Schema Source:** Drizzle ORM (`src/db/schema.ts`, `src/db/drizzle.config.ts`)  
**Catalog Seeder:** `src/db/seed.ts` (`npx tsx src/db/seed.ts`)  
**Artifact Storage:** `LocalObjectStore` (`ObjectStorageAdapter`, `.nna-object-store/`)  

---

## 1. Domain Ownership Boundaries (10 Domains, 68 Tables)

1. **Identity Domain (`src/db/users.ts`, `src/backend/modules/identity.ts`)**
   - `users` (with `public_id` UUID, `uid`, `email`, `username`, `status` CHECK `ACTIVE | PENDING_VERIFICATION | SUSPENDED | DISABLED`, `email_verified_at`), `roles`, `user_roles`, `user_sessions` (stores SHA-256 session token hashes only).
2. **Learning & Curriculum Domain (`src/backend/modules/learning.ts`)**
   - `courses`, `modules`, `lessons`, `concepts`, `lesson_concepts`, `concept_prerequisites` (self-loop DB CHECK + BFS/DFS DAG cycle detection in `wouldCreatePrerequisiteCycle()`), `glossary_terms`.
   - Progress vs Competence separation: `learning_progress`, `lesson_progress_records` (`NOT_STARTED | IN_PROGRESS | COMPLETED | NEEDS_REVIEW`), `learner_competencies` (`NOVICE | DEVELOPING | COMPETENT | PROFICIENT | MASTERED`), `competency_evidence` (`independent_performance` flag), `learning_recommendations`.
3. **Laboratory & Notebook Domain (`src/backend/modules/laboratory.ts`)**
   - `laboratories`, `laboratory_sessions`, `experiment_definitions`, `laboratory_notebooks`, `notebook_entries` (`OBJECTIVE | HYPOTHESIS | CODE | CONFIGURATION | OBSERVATION | RESULT | ERROR | DIAGNOSIS | CONCLUSION | ATTACHMENT`, atomic `sequence_number`).
4. **Assessment & Hint System Domain (`src/backend/modules/assessment.ts`)**
   - `challenges`, `challenge_attempts` (append-only, score `0..100` CHECK, `independent_performance` derived from zero hint views), `hints` (`1..5` CHECK), `hint_usage`, `assessments`.
5. **Engineering — Datasets, Models, Experiments & Execution (`src/backend/modules/engineering.ts`, `src/backend/execution/jobManager.ts`)**
   - `datasets`, `dataset_versions` (immutable, sequential `(dataset_id, version_number)` unique constraint), `dataset_access` (`READ | USE_IN_EXPERIMENT | EDIT | MANAGE`).
   - `experiments` (immutable `configuration_snapshot_json`), `experiment_predictions`, `experiment_results` (predictions strictly separated from results).
   - `models`, `model_versions` (`ON DELETE RESTRICT` for referenced `model_artifact_id`), `model_evaluations` (binds `model_version_id`, `dataset_version_id`, `execution_job_id`).
   - `execution_jobs`, `execution_job_events` (append-only state transitions), `execution_logs`.
6. **Storage / Artifact Metadata Domain (`src/backend/storage/objectStore.ts`, `src/backend/modules/engineering.ts`)**
   - `storage_objects` (`object_key`, `size_bytes >= 0` CHECK, `checksum_sha256`, lifecycle `status` CHECK), `artifact_references`, `artifacts`.
   - Lifecycle guard: `deleteArtifact` blocks deletion (`409 Conflict`) when an artifact is referenced by any published `model_versions` row.
7. **Research Domain (`src/backend/modules/research.ts`)**
   - `research_projects`, `research_members`, `research_questions`, `hypotheses`, `research_experiments` (owner-verified link between research projects, hypotheses, and experiments).
8. **Audit, Outbox & Idempotency Infrastructure (`src/backend/core/{observability,idempotency,events}.ts`)**
   - `audit_events` (`user_id`, `correlation_id`, `action`, `resource_type`, `resource_id`, `outcome`, `ip_address`, `user_agent`, `metadata_json`), `idempotency_records`, `domain_events_outbox`.
9. **Document 10: AI Learning Assistant & Knowledge Retrieval (`src/backend/assistant/*`)**
   - `assistant_conversations` (`mode`, `explanation_depth`, `course_id`, `lesson_id`, `research_project_id`, `context_summary_json`, `retention_status`), `assistant_messages` (`role` CHECK `user | assistant | system`, `task_type`, `uncertainty_summary_json`, `source_references_json`, `tool_call_ids_json`, `status` CHECK `COMPLETED | PARTIAL | FAILED`).
   - `assistant_tasks` (`task_type`, `status` CHECK `QUEUED | RUNNING | COMPLETED | FAILED`, `input_payload_json`, `output_payload_json`), `assistant_tool_calls` (`operation_type` CHECK `READ | WRITE`, `authorized`, `status` CHECK `SUCCESS | DENIED | FAILED`, `latency_ms`), `assistant_feedback` (`rating` CHECK `HELPFUL | UNHELPFUL | INCORRECT`).
   - `knowledge_documents` (SHA-256 `content_sha256`, `version`, `verification_status` CHECK `VERIFIED | REVIEW | EXTERNAL`, `access_level` CHECK `PUBLIC | AUTHENTICATED`), `knowledge_chunks` (unique `(document_id, chunk_index)`, `term_freq_json`, `related_concepts_json`).
   - `assistant_evaluations` (`benchmark_case_id`, `technical_score`, `retrieval_precision`, `safety_passed`, `unsupported_claim_detected`), `assistant_model_usage` (`provider`, `model_name`, `latency_ms`, `prompt_chars`, `response_chars`, `status` CHECK `SUCCESS | ERROR | TIMEOUT`).
10. **Document 14: Experiment Tracking & Reproducibility Domain (`src/backend/modules/experimentTracking.ts`)**
   - `experiment_configurations` (immutable frozen configuration snapshots with `config_hash`, `defaults_applied_json`, `validation_issues_json`, `leakage_warnings_json`).
   - `experiment_runs` (`run_number` unique per experiment, `run_type` CHECK `STANDARD | RETRY | REPRODUCTION | BASELINE`, `status` CHECK lifecycle states, `is_baseline`, `is_partial`, `has_non_finite_metrics`, lineage FKs `reproduced_from_run_id`, `retry_of_run_id`, `baseline_run_id`, `environment_manifest_json`, `random_seeds_json`, linked to `dataset_versions`, `model_versions`, `execution_jobs`).
   - `experiment_metrics` (`numeric_value` IEEE-754 double precision, `raw_value_text`, `is_finite` flag preserving `NaN`/`Infinity`, `split` CHECK `train | validation | test | eval`, canonical `metric_definition`) and `experiment_metric_events` (unique `(run_id, idempotency_key)` deduplication).
   - `experiment_artifacts` (`access_policy` CHECK `PRIVATE | PROJECT | PUBLIC`, `integrity_status` CHECK `UNVERIFIED | VERIFIED | CORRUPTED`, `checksum_sha256`, `is_partial`), `reproducibility_manifests` (immutable revision history `(run_id, revision_number)`, `correction_reason`, `manifest_sha256`, `manifest_artifact_id`), `reproducibility_assessments` (`reproducibility_level` 0–4 CHECK, `data_integrity_status` CHECK `VERIFIED | UNVERIFIED | COMPROMISED`, `determinism_limitations_json`, `reproduction_procedure_json`).
   - `experiment_comparisons` (`comparability_status` CHECK `COMPARABLE | CAUTION | INCOMPARABLE`, `comparability_warnings_json`, `comparison_result_json`), `experiment_tags`, and `experiment_run_tags`.

---

## 2. Stack Adaptation (ADR-007)

Document 06 specifies SQLAlchemy/Alembic as the reference Python stack, whereas this application executes as a unified TypeScript/Node.js Modular Monolith on Express + Cloud SQL PostgreSQL. All relational entities, `TIMESTAMPTZ` UTC timestamps, composite unique constraints, PostgreSQL `CHECK` invariants, foreign key `ON DELETE` rules (`CASCADE`, `SET NULL`, `RESTRICT`), recommended indexes, and transactional write workflows are implemented directly in Drizzle ORM (`src/db/schema.ts`) and synchronized via `cloudsql.UpdateSchema` (`drizzle-kit push`).

# Runbook: Execution Worker & Queue Recovery

## Trigger Conditions (`ALT-CRIT-03`, `ALT-WARN-01`, `ALT-WARN-02`)
- Isolated Python worker binary probe reports `UNHEALTHY`.
- Queue backlog (`queuedWaiters`) stays >= 5.
- Job failure/timeout rate >= 25% over >= 5 terminal jobs.

## Diagnostic & Recovery Steps
1. Inspect live worker pool metrics via `GET /api/v1/execution-workers` and `GET /api/v1/operations/telemetry`.
2. Distinguish learner code errors (`Invalid Configuration`, `Timeout`, `RESOURCE_EXHAUSTED`) from host/runtime failures (`UNAVAILABLE`).
3. Cancel stuck active jobs via `POST /api/v1/execution-jobs/:jobId/cancel` if an infinite loop or worker hang persists.
4. Restart worker service / application node; verify `reconcileInterruptedJobs()` marks any orphaned `RUNNING` jobs clearly as interrupted rather than stuck forever.
5. Verify recovery by running `POST /api/v1/operations/smoke-check` and confirming `smoke-worker` passes.

# Runbook: Production Rollback Procedure

## Trigger Conditions (`ALT-CRIT-04` or Failed Smoke Verification)
- HTTP 5xx error rate exceeds 5% after rollout.
- `GET /health/ready` returns `503 NOT_READY` after rollout.
- Broken authentication, mathematical forward-pass regression, or worker crash loop.

## Rollback Steps
1. Halt active rollout immediately and route traffic back to the previous verified immutable container image digest.
2. Do NOT destructively drop backward-compatible additive database columns during emergency rollback; roll back application code first.
3. Send `SIGTERM` to drained application instances (`server.ts` enforces a 10-second graceful HTTP drain before exit).
4. Reconcile any interrupted `RUNNING` execution jobs cleanly on worker startup (`reconcileInterruptedJobs`).
5. Re-run `node infrastructure/scripts/smoke-test.mjs --base-url <TARGET_URL>` and verify `200 OK`.
6. Record timeline, affected users, and root cause in a post-incident review.

# Runbook: Application Deployment & Controlled Rollout

## Trigger
Planned staging or production deployment of the Neural Network Engineering Academy.

## Pre-Deployment Checklist
1. Confirm `npm run qa:gate` (`tsc --noEmit`, `vite build`, full `tests/*.test.ts`) passes on the release commit.
2. Confirm container images (`infrastructure/docker/app/Dockerfile`, `infrastructure/docker/worker/Dockerfile`) build cleanly without embedded secrets.
3. Confirm database migrations (`drizzle-kit`) are backward-compatible and additive before traffic shift.

## Execution Steps
1. Validate target environment configuration (`APP_ENV`, `SQL_*`, `OBJECT_STORE_DIR`, `EXECUTION_WORKER_*`).
2. Apply schema migrations against target PostgreSQL instance.
3. Deploy new application revision; wait for `GET /health/live` and `GET /health/ready` to return HTTP `200`.
4. Run automated smoke suite:
   `node infrastructure/scripts/smoke-test.mjs --base-url <TARGET_URL>`
5. For staging/production operators, execute `POST /api/v1/operations/smoke-check` and inspect telemetry at `/api/v1/operations/telemetry`.

## Post-Deployment Monitoring
Observe HTTP 5xx error ratio, p95 latency, and worker queue depth for 15 minutes against `infrastructure/monitoring/alerts/alerts-rules.json`.

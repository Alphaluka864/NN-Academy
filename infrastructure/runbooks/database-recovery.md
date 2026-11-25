# Runbook: PostgreSQL Backup Verification & Disaster Recovery

## Recovery Objectives
- **RPO Target:** <= 15 minutes (automated Cloud SQL WAL archiving / Point-in-Time Recovery).
- **RTO Target:** <= 60 minutes (full DB restore, object store attachment, and smoke validation).

## Restoration Procedure
1. Identify the target recovery timestamp or verified snapshot prior to corruption/outage.
2. Restore PostgreSQL snapshot into an isolated target database instance without overwriting forensic source state.
3. Reconnect or restore Object Storage (`OBJECT_STORE_DIR` or managed bucket) preserving `storageKey` hierarchy (`datasets/`, `models/`, `experiments/`).
4. Verify SHA-256 integrity across artifact records (`POST /api/v1/artifacts/:id/verify`) and execute `node infrastructure/scripts/backup-and-restore-verify.mjs`.
5. Update `SQL_HOST` / `SQL_DB_NAME` configuration and confirm `GET /health/ready` returns `200`.
6. Execute `POST /api/v1/operations/smoke-check` and record measured RTO and any data delta (RPO).

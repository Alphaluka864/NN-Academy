# Runbook: Development Environment Setup & First Deployment (Document 19)

## 1. Machine Prerequisites
Verify tool versions before installing packages:
```bash
python3 --version
node --version
npm --version
git --version
make --version
docker --version && docker compose version
```

Recommended development baseline: Linux (Ubuntu LTS / Debian), 4+ CPU cores, 16 GB RAM, 50 GB storage. GPU hardware is optional for browser simulations and CPU worker execution.

---

## 2. Environment Configuration
Copy `.env.example` to `.env` (excluded by `.gitignore`; never commit secrets):
```bash
cp .env.example .env
```

Required local settings:
- `APP_ENV=development`
- `PORT=3000`
- `SQL_HOST`, `SQL_USER`, `SQL_DB_NAME`, `SQL_PASSWORD`
- `OBJECT_STORE_DIR=.nna-object-store`
- `EXECUTION_WORKER_CONCURRENCY=3`
- `EXECUTION_JOB_TIMEOUT_SECONDS=10`
- Optional Stage 4 external coordinator: `REDIS_URL=redis://127.0.0.1:6379/0` (or TLS `rediss://...`)

---

## 3. Infrastructure Startup & Verification

### PostgreSQL
```bash
docker compose up -d postgres
docker compose ps
docker compose exec postgres pg_isready -U "$SQL_USER" -d "${SQL_DB_NAME:-nna_dev}"
npx drizzle-kit push
```
Inside Docker Compose application containers, always connect via service hostname `postgres` instead of `localhost`. Never run `docker compose down -v` casually because `-v` deletes database volumes.

### Optional Redis Queue Coordinator
```bash
docker compose --profile redis up -d redis
docker compose exec redis redis-cli PING
```
Note: `redis://` is plaintext; hosted providers typically require `rediss://` TLS and network allowlisting.

### Object Storage & Preflight
```bash
make preflight
```
Runs `node infrastructure/scripts/dev-preflight.mjs`, verifying machine tools, `.env.example` / `.gitignore`, PostgreSQL connectivity (`SELECT version(), current_database()`), an ephemeral Object Storage SHA-256 put/get/delete round-trip, and isolated `/usr/bin/python3 -I` execution.

---

## 4. Application Startup & Verification
```bash
npm install
make dev
```
Verify live endpoints:
- `GET http://127.0.0.1:3000/health/live` -> HTTP `200` (`ALIVE`)
- `GET http://127.0.0.1:3000/health/ready` -> HTTP `200` (`READY` or `DEGRADED_OPTIONAL`)
- `GET http://127.0.0.1:3000/api/v1/environment/runbook` -> HTTP `200`
- `make smoke` -> full HTTP + math smoke check

---

## 5. Automated Test & Quality Gates
```bash
make lint             # tsc --noEmit
make build            # vite build
make test-simulation  # closed-form math, finite diffs & Python parity
make test-security    # BOLA/IDOR, RBAC, XSS & Python sandbox isolation
make test-standards   # Document 18 boundary & workflow hygiene
make test-environment # Document 19 milestones, host/DB/storage probes & SSR
make qa-gate          # complete lint + build + all suites
```

---

## 6. Troubleshooting Quick Reference (§19)
1. **PostgreSQL `connection refused`:** Check `docker compose ps`, `docker compose logs postgres`, and confirm `SQL_HOST` uses `postgres` inside containers.
2. **Redis `ConnectionError` / `AuthenticationError`:** Verify `redis://` vs `rediss://` TLS scheme, credentials, and worker/API network egress rules.
3. **Frontend cannot reach backend:** Confirm `server.ts` is listening on port `3000` and `/health/live` returns `200`.
4. **Worker job stays `QUEUED`:** Check `GET /api/v1/execution-workers` concurrency and per-principal quota (`MAX_CONCURRENT_PER_PRINCIPAL=3`).
5. **Worker job stays `RUNNING`:** Confirm wall-clock timeout (`EXECUTION_JOB_TIMEOUT_SECONDS`) and startup crash reconciliation (`infrastructure/runbooks/worker-recovery.md`).
6. **PyTorch `ModuleNotFoundError`:** Check live host capabilities at `GET /api/v1/execution-runtimes` and enable rootless `worker-sandbox` containers (`runtime-images/pytorch-cpu`) when host wheels are not installed.

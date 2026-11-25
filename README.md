# Neural Network Engineering Academy

An interactive learning, numerical simulation, isolated Python/PyTorch execution, experiment tracking, and research engineering environment for neural networks.

---

## 1. Product Overview

The Neural Network Engineering Academy integrates four connected engineering engines inside a single modular monorepo:

1. **Learning Engine**: 16-stage curriculum (17 lessons), distinguished required vs. recommended prerequisites, measurable learning objectives, Section 13 engineering reflections, and multi-evidence 6-domain competency mastery (`src/data/curriculum*.ts`, `src/engine/curriculumGovernance.ts`, `src/backend/modules/learning.ts`).
2. **Simulation Engine**: Pure deterministic TypeScript IEEE-754 Float64 tensor, activation, forward-pass, loss, backpropagation, optimizer, gradient checking, failure analysis, and architecture exploration laboratories (`src/engine/`).
3. **Engineering Engine**: Isolated untrusted Python/PyTorch execution workers (`/usr/bin/python3 -I` + AST pre-execution gate + `SAFE_BUILTINS` + POSIX `setrlimit`, optional rootless Docker profiles), SHA-256 read-only dataset mounting (`nna_io`), artifact verification, and real-time SSE job streaming (`src/backend/execution/`).
4. **Research & Experiment Engine**: Immutable experiment runs, frozen configuration snapshots, idempotent metric logging preserving `NaN`/`Infinity`, 5-level evidence-based reproducibility manifests, side-by-side comparison guards, and grounded AI tutoring with Controlled Tool Gateway (`src/backend/modules/experimentTracking.ts`, `src/backend/assistant/`).

---

## 2. Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, TanStack Query, Zustand, Recharts, D3, Lucide Icons
- **Backend API**: Node.js 22, Express 4 modular monolith (`server.ts` + `src/backend/app.ts`), Zod boundary validation, OpenAPI 3.1.0 (`/api/v1/openapi.json` & `/api/v1/docs`)
- **Database & Storage**: PostgreSQL (Cloud SQL) via Drizzle ORM (`src/db/schema.ts`, 68 normalized tables) + content-addressed Object Storage adapter (`src/backend/storage/objectStore.ts`)
- **Isolated Compute Worker**: `/usr/bin/python3 -I` process sandbox + hardened rootless Docker worker blueprints (`runtime-images/`, `docker/execution-worker-policy.json`)
- **Authentication**: Firebase Authentication (in-memory ID tokens + `firebase-admin` verification + RBAC + owner-level IDOR checks)
- **Testing & CI**: Node.js native `node:test` + `tsx`, independent closed-form math reference suites, security/isolation suites, resilience/E2E suites, and GitHub Actions CI/CD (`.github/workflows/`)

---

## 3. Repository Structure

Every directory enforces strict dependency boundaries verified by `POST /api/v1/standards/audit` and `npm run test:standards`:

```text
neural-network-engineering-academy/
├── server.ts                         # Express entry point, graceful SIGTERM/SIGINT drain, Vite middleware
├── package.json                      # Scripts & locked dependencies
├── tsconfig.json                     # TypeScript compiler configuration
├── Makefile                          # Canonical local developer task runner
├── docker-compose.yml                # Canonical local Postgres, optional Redis & PyTorch worker stack
├── .env.example                      # Documented environment template (no real secrets)
├── src/
│   ├── components/                   # React presentation layer (must NOT import backend/, db/, or Node fs)
│   ├── api/                          # Typed /api/v1/* HTTP client wrappers
│   ├── stores/                       # Zustand UI workspace state
│   ├── contexts/                     # Firebase Auth context (in-memory ID token)
│   ├── lib/                          # TanStack Query client & cache key registry
│   ├── utilities/                    # XSS-safe text rendering & URL guards
│   ├── engine/                       # Pure TypeScript simulation, math, QA, delivery & standards engines
│   ├── data/                         # Curriculum, glossary, challenge & architecture datasets
│   ├── types/                        # Shared domain & API TypeScript interfaces
│   ├── middleware/                   # Auth, correlation ID, and error handling middleware
│   ├── db/                           # Drizzle ORM schema, PostgreSQL pool & user store
│   └── backend/
│       ├── api/v1/                   # Thin HTTP routers & OpenAPI 3.1.0 generator
│       ├── modules/                  # Domain logic (identity, learning, simulation, execution, experiments, quality, operations, delivery, standards, environment, productGovernance)
│       ├── assistant/                # Grounded AI tutor, RAG knowledge base & Controlled Tool Gateway
│       ├── execution/                # Isolated Python sandbox, runtime profiles & job manager
│       ├── storage/                  # Object storage adapter & SHA-256 artifact handling
│       └── core/                     # Runtime config validation, redacted observability, events & envelopes
├── runtime-images/                   # Multi-stage Python/PyTorch execution container definitions
├── infrastructure/                   # Multi-env Dockerfiles, Compose files, alerts, preflight/DR/smoke scripts & runbooks
├── docs/                             # Synchronized Architecture, API, Database, Security specs & ADR-001..ADR-020
├── tests/                            # Modular test suites (academy, simulation, security, resilience, operations, delivery, standards, environment, governance)
└── .github/workflows/                # CI quality gates & staging smoke CD workflows
```

---

## 4. Installation

### Prerequisites

- **Node.js**: `>= 22` (`npm >= 10`)
- **Python**: `3.11+` (`/usr/bin/python3` available for isolated sandbox worker verification)
- **PostgreSQL**: Local PostgreSQL or provisioned Cloud SQL connection

### Install Dependencies

```bash
make install
# or directly:
npm install
```

---

## 5. Environment Setup

Copy `.env.example` into `.env` (which is excluded from Git by `.gitignore`) and supply local or secret-managed values:

```bash
cp .env.example .env
```

Key environment variables documented in `.env.example`:

- `APP_ENV`: `development` | `testing` | `staging` | `production`
- `PORT`: Server port (defaults to `3000`)
- `SQL_HOST`, `SQL_USER`, `SQL_DB_NAME`, `SQL_PASSWORD`: PostgreSQL / Cloud SQL connection parameters (never commit `SQL_PASSWORD`)
- `OBJECT_STORE_DIR`: Content-addressed artifact directory (defaults to `.nna-object-store`)
- `EXECUTION_WORKER_CONCURRENCY`, `EXECUTION_JOB_TIMEOUT_SECONDS`: Worker pool concurrency and wall-clock limits
- `GEMINI_API_KEY`: Optional server-side Gemini API key (grounded deterministic tools operate without it)
- `REDIS_URL`: Optional Stage 4 external queue coordinator URL

---

## 6. Development Commands

All verified task targets are available via `Makefile` or `npm run`:

| Command | Purpose |
|---|---|
| `make dev` / `npm run dev` | Start Express + Vite unified server on port `3000` |
| `make lint` / `npm run lint` | Run TypeScript static type check (`tsc --noEmit`) |
| `make build` / `npm run build` | Build production Vite frontend bundle (`dist/`) |
| `make test` / `npm test` | Run all modular `tests/*.test.ts` suites |
| `make test-simulation` | Run independent mathematical & cross-runtime parity checks |
| `make test-security` | Run BOLA/IDOR, RBAC, XSS, and Python sandbox isolation tests |
| `make test-resilience` | Run state-machine, crash-recovery, and E2E critical journey tests |
| `make test-operations` | Run health probe, redaction, SLO, alert, and DR verification tests |
| `make test-delivery` | Run milestone DAG, Core Loop, and backlog governance tests |
| `make test-standards` | Run Document 18 boundary scanner & workflow hygiene checks |
| `make test-environment` | Run Document 19 preflight, Milestones A–F & runbook checks |
| `make test-governance` | Run Document 20 release gates, triggers, debt & feature gate checks |
| `make preflight` | Execute `infrastructure/scripts/dev-preflight.mjs` host & DB check |
| `make db-push` | Push Drizzle schema (`src/db/schema.ts`) to PostgreSQL |
| `make smoke` | Run live post-boot HTTP smoke suite against `http://127.0.0.1:3000` |
| `make dr-verify` | Execute backup & restoration SHA-256 verification script |
| `make qa-gate` / `npm run qa:gate` | Run full static lint + build + entire test suite |

---

## 7. Testing

All test suites use deterministic fixtures and clean up any temporary database or filesystem state:

- `tests/academy.test.ts` — Core learning, simulation, execution, experiment, assistant, and UI SSR verification
- `tests/simulation_reference.test.ts` — Closed-form mathematical verification, central finite differences, property invariants, and TypeScript vs. Python parity
- `tests/security_and_isolation.test.ts` — Cross-user IDOR (`403`), privilege escalation rejection, Python AST/builtin isolation, and prompt-injection guards
- `tests/resilience_and_e2e.test.ts` — Job lifecycle, crash reconciliation, transaction rollback, Critical E2E User Journeys, and QA readiness
- `tests/operations_reliability.test.ts` — Health `/health/live` & `/health/ready`, secret redaction, operational alerts, IaC integrity, and DR verification
- `tests/delivery_backlog.test.ts` — Milestone `M0`–`M10` DAG validation, live readiness probes, and Core MVP Loop execution
- `tests/repository_standards.test.ts` — Cross-layer dependency boundaries, workflow hygiene, and `/api/v1/standards/*` governance verification
- `tests/environment_runbook.test.ts` — Machine prerequisites, honest Milestones A–F evaluation, CLI preflight, live `/api/v1/environment/*` diagnostics, and `EnvironmentRunbookPanel` SSR verification
- `tests/product_governance.test.ts` — Document 20 release acceptance gates, measured evolution triggers, technical debt scoring, feature proposal gate, live `/api/v1/governance/*` RBAC, and `ProductGovernancePanel` SSR verification

---

## 8. Deployment & Setup Runbooks

Containerized build and multi-environment deployment manifests live under root `docker-compose.yml` and `infrastructure/`:

- **Local Development Stack**: `docker-compose.yml` (`postgres`, optional `--profile redis`, `app`, optional `--profile worker-image`) and `infrastructure/runbooks/development-setup.md`
- **App Container**: `infrastructure/docker/app/Dockerfile` (multi-stage non-root UID `10001`)
- **Worker Container**: `infrastructure/docker/worker/Dockerfile` (hardened non-root UID `65534`)
- **Compose Topologies**: `infrastructure/compose/{development,testing,staging}.yml`
- **Preflight & Post-Deploy Verification**: `make preflight` and `node infrastructure/scripts/smoke-test.mjs --base-url http://127.0.0.1:3000`
- **CI/CD**: `.github/workflows/ci-quality-gates.yml` and `.github/workflows/cd-staging-and-smoke.yml`

---

## 9. Contribution Workflow

1. Branch from `main` using `feature/<scope>`, `fix/<scope>`, `docs/<scope>`, or `refactor/<scope>`.
2. Follow naming conventions (`camelCase` TS functions, `PascalCase` React components/classes, `snake_case` DB tables/Python symbols, `UPPER_SNAKE_CASE` env vars).
3. Respect strict layer boundaries (`src/components/` never imports `src/db/` or `src/backend/`; `src/engine/` remains pure; `src/backend/modules/` stays decoupled from Express `req`/`res`).
4. Commit using `<type>(<domain>): <imperative summary>` (e.g., `feat(simulation): add softmax overflow guard`).
5. Update affected specifications in `docs/` and record architectural changes in `docs/ADR-LOG.md`.
6. Ensure `make qa-gate` passes cleanly with zero critical boundary or security findings before merging.

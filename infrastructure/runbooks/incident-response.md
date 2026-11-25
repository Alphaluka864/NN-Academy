# Runbook: Security & Reliability Incident Response

## Lifecycle Workflow
`Detect -> Classify -> Contain -> Investigate -> Recover -> Validate -> Document -> Improve`

## Containment & Investigation Rules
1. Never expose raw passwords, `SQL_PASSWORD`, Bearer session tokens, or `GEMINI_API_KEY` in logs or incident tickets (`redactLogPayload` enforces automatic scrubbing).
2. Preserve `audit_events` and structured log entries keyed by `X-Correlation-Id`.
3. For suspected artifact tampering (`COMPROMISED` / `CORRUPTED` status from `POST /api/v1/artifacts/:id/verify`), revoke suspicious sessions (`DELETE /api/v1/auth/sessions/:sessionId`) and snapshot affected `storageKey` objects before cleanup.
4. If external AI provider is degraded (`ALT-WARN-03`), verify local grounded RAG tutoring remains operational and keep core curriculum/simulations live.
5. Conduct a blameless post-incident review documenting failed assumptions, missing monitoring signals, and preventive engineering actions.

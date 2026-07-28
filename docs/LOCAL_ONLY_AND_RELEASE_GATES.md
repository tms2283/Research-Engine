# Local-Only Acceptance And Release Gates

Date: 2026-05-07

This document locks the release-readiness criteria that require high-level judgment.

## Local-Only Acceptance Run

A release candidate must pass a local-only run:

1. Disable all cloud provider keys.
2. Start the API and Workbench UI.
3. Confirm provider status shows local fallback available and external providers not configured.
4. Create or load a test project.
5. Ingest local text.
6. Ingest a local PDF.
7. Ask a grounded question.
8. Generate a summary artifact.
9. Export a project bundle.
10. Export an Obsidian vault.
11. Verify activity/audit logs show no provider egress.

The run fails if source text is sent to a cloud provider or if local fallback produces a misleading source-grounded answer.

## Data Upgrade Gate

Before release:

- Back up `.rcc-data`.
- Open an existing pre-release database.
- Run migrations.
- Verify schema version.
- Verify existing projects load.
- Verify export/import still works.
- Verify restore can recover from backup.

Never ship a schema change without a migration and import/export compatibility note.

## Performance Budgets

Budgets should be measured before optimizing aggressively:

- API health response: fast enough for startup diagnostics.
- Project snapshot load: acceptable for a normal local project.
- Discovery with partial provider failures: bounded by provider timeouts.
- Ingestion: bounded by file size and parser limits.
- Search: acceptable for large local projects.
- Frontend load: no large-chunk warnings without an explicit reason.

Large frontend chunk reduction is a release task after feature correctness is stable.

## Packaging Decision

Pick one primary packaging path before release:

- Local web app for fastest iteration.
- Electron for desktop/offline UX.
- PWA for browser-based installability.
- Docker for portable server deployment.

Selected for current release track (2026-05-13): Local web app, with the API hosting the built UI from `dist/web` on the same local port.

Do not try to finish all packaging paths at once. The selected path must verify clean install, startup, data directory creation, upgrade, and browser smoke.

## Final Go/No-Go

Do not call the project complete until these pass:

- `npm test`.
- `npm run build`.
- Browser smoke.
- Local-only acceptance.
- Data-upgrade safety run.
- Backup/restore check.
- Provider-egress documentation.
- Source/citation quality checks.
- Packaging smoke for the chosen path.

## High-Level Decisions Now Closed

- Release readiness criteria are now explicit.
- Lower-model work can implement scripts, docs, and smoke tests from this checklist.
- Escalate only if a packaging choice forces a database location change, a schema migration risk, or a privacy/egress compromise.

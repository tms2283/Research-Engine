# UX, Performance, QA, And Release Design

Date: 2026-05-13

Purpose: specify the remaining Phase G/H/I/J finish work: accessibility, empty/loading/error states, onboarding, UI persistence, golden tests, scale readiness, background jobs, and final release gates.

## Status

Ready for implementation planning. UI-changing work should follow `AGENTS.md` and use the frontend workflow/browser verification where applicable.

## Goals

- Make the app pleasant and predictable across primary workflows.
- Keep large projects usable.
- Add stable QA checks around generated outputs.
- Finish release verification without changing the packaging direction.

## Locked Defaults For First Implementation Slice

- Keep the selected packaging path as local web app.
- Add pagination for API-backed lists before adding virtualization.
- Default page size is 50 where pagination is introduced.
- Add virtualization only for dense scrolling surfaces that can exceed roughly 100 visible items.
- Do not add a separate worker service; use a local request-driven job pattern if jobs become necessary.
- Treat release-gate work as verification and polish, not packaging redesign.

## UX And Accessibility

### Keyboard Navigation

Required coverage:

- main navigation rail;
- project selector;
- source list;
- reader passage navigation;
- selection pane actions;
- dialogs;
- settings controls;
- search/locator surface when added.

Rules:

- visible focus states;
- no keyboard traps;
- Escape closes dialogs/drawers where expected;
- Enter/Space activate buttons consistently;
- destructive actions remain confirmable.

### Labels And Semantics

Required:

- icon buttons have accessible labels;
- form controls have labels;
- status messages are announced where appropriate;
- toasts are non-blocking;
- loading states do not cause major layout shift.

### Empty, Loading, Error States

Every primary surface should have:

- empty state;
- loading state;
- error state;
- retry action where meaningful;
- local-only unavailable state where provider config is required.

### Onboarding/Demo Path

Provide:

- sample project creation path;
- small demo source set;
- suggested first actions;
- no requirement for cloud provider keys.

### UI State Persistence

Persist:

- active project;
- active surface;
- reader document;
- notebook discovery preferences;
- source filters;
- graph layout/view settings;
- locator filters once implemented.

Use local storage for UI-only preferences and SQLite for project-semantic state.

## QA And Golden Tests

### Golden Output Tests

Add stable tests for deterministic/local fallback outputs:

- artifact templates;
- source chat no-evidence response;
- citation validation warnings;
- learning output structure;
- audio script fallback.

Do not golden-test cloud model prose. Test structure, warnings, citations, and refusal behavior.

### Browser QA

Required viewports:

- desktop around 1440x900;
- mobile around Pixel 7 dimensions;
- at least one narrow-height desktop case for dense work surfaces.

Capture screenshots under `output/qa/` and document the run in `docs/BROWSER_VISUAL_QA_RUNBOOK.md` or release checklist.

## Performance And Scale

### Pagination/Virtualization

Apply to:

- source lists;
- passage lists;
- locator history/results;
- retrieval audits;
- artifacts/history;
- graph node lists;
- activity logs.

Prefer pagination first for API-backed lists. Use virtualization where dense scrolling is a better interaction.

### Background Job Pattern

Use a lightweight local job table before introducing a separate worker process.

Candidate jobs:

- multi-file ingestion;
- OCR/transcription;
- re-ingestion;
- embedding/re-embedding;
- export;
- saved search delta checks.

Job fields:

- id;
- project ID;
- type;
- status;
- progress;
- input metadata;
- result metadata;
- error message;
- retry count;
- timestamps.

Do not add an always-running background service until release needs it. A request-driven/local worker loop is enough for the first version.

### Runtime Budgets

Keep:

- bundle budget check passing;
- initial app shell responsive;
- provider calls timeout-bound;
- large lists paginated;
- extraction bounded by size limits.

## Release Gates

Release gate must verify:

- `npm test`;
- `npm run build`;
- `npm run check:bundle`;
- production start path;
- API-hosted UI loads;
- `/api/health` returns OK;
- local-only mode has no provider egress;
- no plaintext secrets in tracked files;
- import/export round-trip;
- backup/restore smoke;
- browser screenshots for primary surfaces;
- docs links are current.

## Dependency Policy

Before adding dependencies:

- check license;
- check maintenance status;
- check Windows support;
- check bundle impact;
- prefer server-only dependencies for parsing;
- avoid mandatory dependencies for optional features like OCR/transcription.

## Acceptance Criteria

- Primary workflows can be completed with keyboard and mouse.
- Empty/loading/error states exist for major surfaces.
- Golden tests cover deterministic generated-output structure.
- Large lists do not render unbounded rows.
- Final release checklist can be run from docs without tribal knowledge.
- No new release-blocking risks remain undocumented.

## Non-Goals

- No cloud deployment target in this release.
- No multi-user account system.
- No separate job service unless later packaging requires it.
- No visual redesign unrelated to usability and accessibility.

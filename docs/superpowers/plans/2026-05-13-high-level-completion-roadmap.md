# High-Level Completion Roadmap

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the remaining project plan from the newly completed high-level specs without re-opening settled architecture, evidence, egress, or release decisions.

**Architecture:** Execute in vertical slices that each deliver a testable product capability. Keep route-facing contracts stable, add schema only through migrations, and update `Memory.md` plus handoff docs after every slice.

**Tech Stack:** TypeScript, React, Express, SQLite/better-sqlite3, Zod, Vitest, Vite.

---

Implementation guardrails:

- `docs/IMPLEMENTATION_GUARDRAILS_FOR_5_3.md`

## Execution Rule

Before each implementation slice:

```powershell
npm test
npm run build
```

After each implementation slice:

```powershell
npm test
npm run build
```

For UI slices, also perform browser QA and capture/update screenshot evidence.

## Recommended Order

### Slice 1: Public Metadata Locator

Spec:

- `docs/superpowers/specs/2026-05-13-public-metadata-locator-design.md`

Plan:

- `docs/superpowers/plans/2026-05-13-public-metadata-locator.md`

Deliver:

- provider-class registry;
- deterministic query planner;
- additive diagnostics;
- adapter contract;
- policy/ranking split;
- no real specialized providers until manual research is approved.

### Slice 2: Retrieval And Grounding

Spec:

- `docs/superpowers/specs/2026-05-13-retrieval-grounding-evaluation-design.md`

Deliver:

- embedding provider contract;
- full retrieval config application;
- citation-first validation;
- no-evidence UX behavior;
- answer audit UI/API use;
- evaluation fixtures.

### Slice 3: Ingestion Formats

Spec:

- `docs/superpowers/specs/2026-05-13-ingestion-format-expansion-design.md`

Deliver in this order:

1. DOCX.
2. CSV/TSV.
3. XLSX.
4. EPUB.
5. transcript text.
6. image/OCR and audio transcription only after optional-provider decision.

### Slice 4: Workbench Feature Surfaces

Spec:

- `docs/superpowers/specs/2026-05-13-workbench-feature-surfaces-design.md`

Deliver in this order:

1. Artifact template/version/coverage improvements.
2. Evidence table and claim challenge workflow.
3. Graph search/filter/layout persistence.
4. Learning output quality improvements.
5. Audio settings/playback/fallback polish.

### Slice 5: UX, Accessibility, And UI State

Spec:

- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`

Deliver:

- keyboard navigation pass;
- focus and labels pass;
- empty/loading/error states;
- onboarding/demo path;
- UI state persistence.

### Slice 6: Performance, Jobs, And Scale

Spec:

- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`

Deliver:

- pagination/virtualization for large lists;
- local job table/pattern for long-running tasks;
- budget checks remain passing.

### Slice 7: Final Release Gate

Spec:

- `docs/LOCAL_ONLY_AND_RELEASE_GATES.md`
- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`

Deliver:

- release checklist execution;
- production start smoke;
- local-only egress verification;
- import/export round-trip;
- backup/restore smoke;
- browser QA screenshots;
- docs link audit.

## Tracking Updates Required Per Slice

After every slice update:

- `Memory.md`;
- `docs/TODO_PROGRESS.md`;
- `docs/HANDOFF_REMAINING_WORK_2026-05-08.md`;
- relevant spec or plan if implementation revealed a changed decision.

## Stop Conditions

Pause and escalate before implementation if a task requires:

- schema compatibility changes not covered by a migration;
- a new dependency with unclear license or data handling;
- provider calls not covered by egress policy;
- citation/evidence semantics outside the existing contract;
- changing the selected packaging path.

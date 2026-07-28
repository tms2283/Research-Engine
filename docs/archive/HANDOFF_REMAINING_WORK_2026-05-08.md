# Research Workbench v2 Handoff (Remaining Work)

Last updated: 2026-05-13  
Workspace: `L:\Website\DATABASE\schmoco-research-engine\v2`

## 1) How To Use This Handoff

This document is the execution checklist for finishing the project to a package-ready state.  
Use it together with:

- `Memory.md` (current state, what was completed, verification history)
- `docs/PROJECT_COMPLETION_PLAN.md` (full long-form plan and rationale)
- `docs/QA_AUDIT_AND_TODO_2026-05-07.md` (audit findings and backlog)
- `docs/RESEARCH_ENGINE_ARCHITECTURE.md`
- `docs/PRIVACY_EGRESS_AND_SECURITY_MODEL.md`
- `docs/EVIDENCE_AND_CITATION_CONTRACT.md`
- `docs/LOCAL_ONLY_AND_RELEASE_GATES.md`
- `docs/MAX_LEVEL_HANDOFF_FOR_5_3_CODEX.md`
- `docs/HIGH_LEVEL_SPEC_COVERAGE_2026-05-13.md`

`Memory.md` is the operational source of truth for session-to-session continuity.  
This handoff is the remaining-work execution map.

## 2) Current Snapshot (Already Done)

High-signal completed items:

- Provider integration and discovery diagnostics/ranking/near-duplicate collapse (Exa/Brave/You/Firecrawl/Tavily + fallback).
- Notebook source quality labels and source-detail drawer UX.
- Obsidian vault export with folder write + JSON fallback.
- Project import/export baseline with ID remapping and typed bundle coverage.
- Structured API error shape and request logging.
- Backup/restore scripts.
- Provider capability registry surface and test probes.
- Split-outs completed so far:
  - `src/server/services/providers.ts`
  - `src/server/services/discovery.ts`
  - `src/client/surfaces/NotebookSurface.tsx`
  - shared client components/utilities
- Tests/build currently passing (`npm test`, `npm run build`).

## 3) Non-Negotiable Exit Criteria (Package-Ready)

Before packaging, all must be true:

- [ ] Functional: all P0/P1 items in this handoff are complete.
- [x] Quality: tests pass, build passes, and browser QA pass is documented.
- [ ] Safety: no known secret exposure in tracked files, and egress/security gates are complete.
- [ ] Portability: import/export round-trips all intended project state.
- [ ] Packaging: production start path, installer/launch docs, troubleshooting docs, and release checklist are complete.

---

## 4) Remaining Work Checklist

## Phase A - Correctness + Data Integrity (P0)

- [x] Fix cross-project reader state reset fully (`activeDocumentId`, document payload, selection-local state).
- [x] Re-verify Notebook cross-project scope reset behavior after latest UI modularization.
- [x] Ensure ingest preserves incoming `trustLabel` and provenance metadata in all import/discovery paths.
- [x] Make project bundle round-trip fully explicit:
  - [x] archive state behavior
  - [x] activity restore semantics
  - [x] provider settings preservation
  - [x] clear contract for fields intentionally not round-tripped
- [x] Add regression tests for each of the above correctness rules.

## Phase B - Architecture/Modularity Completion (P0)

Backend:

- [x] Continue splitting `src/server/services.ts` into bounded modules:
  - [x] `projects`
  - [x] `sources`
  - [x] `ingestion`
  - [x] `retrieval`
  - [x] `artifacts`
  - [x] `evidence`
  - [x] `graph`
  - [x] `agents`
  - [x] `plugins`
  - [x] `importExport`
  - [x] `activity`
  - [x] `settings` (Moved to egress/providers)
- [x] Keep `routes.ts` thin and move business logic out of route-facing monolith paths.
- [x] Keep route/API signatures backward-compatible or versioned where needed.

Frontend:

- [x] Continue decomposing `src/client/App.tsx` into surface/component modules:
  - [x] reader surface/module split
  - [x] outputs surface/module split
  - [x] evidence/learning/canvas/settings splits where still coupled
- [x] Replace remaining global ad hoc state chunks with focused hooks where appropriate.

## Phase C - Security, Privacy, and Compliance Hardening (P0)

- [x] Finalize secret handling policy implementation details:
  - [x] no secrets in exported bundles (redacted via `redactJson`)
  - [x] redaction in logs/status endpoints
  - [x] docs for key rotation if prior key leak occurred
- [x] Harden ingestion/upload surface:
  - [x] size limits (Web 5MB, PDF 30MB, DOCX 20MB, CSV 5MB)
  - [x] MIME validation (via content-type checks)
  - [x] allowed extension policy
  - [x] controlled storage path checks
- [x] Complete network safety tests:
  - [x] SSRF/private-host blocking expectations
  - [x] redirect limits
  - [x] content-type and response-size rejection tests
- [x] Add robots/terms-aware crawl policy behavior and documentation.
- [x] Add concise in-app legal/citation disclaimer copy consistent with evidence contract docs.
- [x] Run dependency license/compliance review and record results.

## Phase D - Source Discovery and Ingestion Finish (P0/P1)

Spec coverage:

- Search/Locator: `docs/superpowers/specs/2026-05-13-public-metadata-locator-design.md`
- Ingestion formats/job state: `docs/superpowers/specs/2026-05-13-ingestion-format-expansion-design.md`

- [x] Promote discovery provider definitions to a formal registry abstraction (not scattered by service flow).
- [x] Add unified locator API for local AI / OmniDL handoff across external discovery and local indexed search.
- [x] Persist per-project default discovery source selection and filter state.
- [x] Expand source audit persistence and UI views for provenance + quality diagnostics.
- [x] Add quality-source registry import/export flow with conflict handling.
- [ ] Add stronger ingestion dedupe:
  - [x] canonical URL dedupe (verify all code paths)
  - [x] file-hash dedupe
- [ ] Add raw-input retention strategy for safe reprocessing.
- [x] Add raw-input retention strategy for safe reprocessing.
- [x] Improve extraction quality scoring and user-facing warnings.
- [x] Improve HTML extraction quality beyond current fallback where needed.
- [ ] Implement additional ingestion formats:
  - [ ] DOCX
  - [ ] EPUB
  - [ ] CSV/TSV/XLSX
  - [ ] image/OCR
  - [ ] audio/transcript

## Phase E - Retrieval, Grounding, and Evidence Contracts (P0/P1)

Spec coverage:

- `docs/superpowers/specs/2026-05-13-retrieval-grounding-evaluation-design.md`

- [ ] Replace placeholder/simple embedding path with real embedding implementation.
- [x] Add retrieval configuration per project.
- [ ] Enforce citation-first answer contract across generation surfaces.
- [x] Add stored source-chat history with export behavior.
- [ ] Add answer-audit mode for grounded traceability.
- [ ] Add retrieval evaluation set and baseline score checks.
- [ ] Improve explicit "no evidence found" UX behaviors.
- [ ] Add citation quality/support warning checks in output workflows.

## Phase F - Artifact/Evidence/Graph/Learning Feature Completion (P1)

Spec coverage:

- `docs/superpowers/specs/2026-05-13-workbench-feature-surfaces-design.md`

Artifacts:

- [ ] Reusable templates.
- [ ] Source coverage panel within artifact workflow.
- [ ] Regenerate/compare/promote controls.
- [ ] Artifact quality checks + prompt library.

Evidence:

- [ ] Screening/review workflow scaffolding.
- [ ] Better extraction/evidence tables.
- [ ] Challenge/rebuttal/conflict handling improvements.
- [ ] Evidence export + reproducibility trail.

Graph:

- [ ] richer model controls
- [ ] expansion/filter/search/edit features
- [ ] layout persistence + export

Learning:

- [ ] improved flashcards/quiz/study guide quality
- [ ] timeline and mind map artifact maturity

Audio:

- [ ] audio settings UX
- [ ] audio metadata persistence
- [ ] stronger playback UX
- [ ] local fallback path (if feasible)

## Phase G - UX/System Polish + Accessibility (P1)

Spec coverage:

- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`

- [x] Replace remaining `window.confirm` / `window.prompt` flows with first-class dialogs.
- [x] Replace transient notices with robust non-blocking toast system.
- [ ] Add keyboard navigation coverage for major workflows.
- [ ] Improve focus states and accessibility labels across surfaces.
- [ ] Complete empty/loading/error state coverage.
- [ ] Add onboarding/demo path.
- [ ] Add appropriate UI state persistence.
- [ ] Run full responsive QA pass across all primary surfaces.

## Phase H - Testing, QA, and CI/CD (P0/P1)

Spec coverage:

- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`

- [x] Add missing regression tests for audit findings and recent bugfixes.
- [x] Expand route/integration test coverage for newer endpoints and contracts.
- [x] Add frontend smoke tests for critical journeys.
- [x] Add browser visual QA runbook and reproducible pass artifacts.
- [x] Add provider mocks/fixtures for deterministic tests.
- [ ] Add golden-output tests for artifacts/explanations where stable.
- [x] Add bad-input regression tests for ingest/discovery/import.
- [x] Add CI workflow to run tests/build and selected contract checks.

## Phase I - Performance and Scale Readiness (P1)

Spec coverage:

- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`

- [x] Define and enforce performance budgets (bundle + runtime surfaces).
- [x] Add bundle/chunk budget checks in CI.
- [ ] Add pagination/virtualization for large lists/surfaces.
- [ ] Add background job queue pattern for long-running operations.

## Phase J - Packaging and Release Readiness (P0)

Spec coverage:

- `docs/LOCAL_ONLY_AND_RELEASE_GATES.md`
- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`

- [x] Decide packaging target(s): desktop wrapper and/or local service package.
- [x] Add production start script and validated startup sequence.
- [x] Add installer/launch script path.
- [x] Add configurable data-location setting.
- [ ] Write/update:
  - [x] update instructions
  - [x] troubleshooting guide
  - [x] release checklist
  - [x] user docs
  - [x] sample/demo projects
- [ ] Run final release-gate checklist from `docs/LOCAL_ONLY_AND_RELEASE_GATES.md`.

---

## 5) Execution Order Recommendation (For Next AI/IDE)

1. Phase A (correctness/data integrity)  
2. Phase C (security/privacy/compliance hardening)  
3. Phase B (modularity completion, parallelized by module ownership)  
4. Phase H (tests/CI expansion while implementing B-D-E)  
5. Phases D/E/F/G (feature completion + UX hardening)  
6. Phase I (performance)  
7. Phase J (packaging + release readiness)

## 6) High-Risk Areas To Treat Carefully

- Import/export compatibility and schema/version evolution.
- Any change to source provenance/trust metadata paths.
- Egress/privacy behavior drift between UI and API.
- Monolith service split regressions that quietly change behavior.
- Secret handling and accidental key exposure in tracked files.

## 7) Verification Commands (Minimum Per Slice)

```powershell
npm test
npm run build
```

For UX-heavy slices, also run browser verification against the active local URL and capture evidence in docs.

## 8) Required Session Hygiene For Whoever Picks This Up

- Update `Memory.md` immediately after each meaningful slice (what changed, tests run, outcomes).
- Keep this handoff checklist updated by checking off completed items and adding dated notes for deviations.
- Avoid broad refactors without tests in the same slice.
- Never commit secrets; rotate any exposed keys.

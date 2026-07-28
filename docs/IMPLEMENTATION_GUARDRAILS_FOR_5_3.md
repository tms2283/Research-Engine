# Implementation Guardrails For GPT-5.3 Codex

Date: 2026-05-13

Purpose: remove avoidable ambiguity from the remaining implementation work so GPT-5.3 Codex can execute without re-deciding scope, defaults, or schema direction.

Use this together with:

- `docs/MAX_LEVEL_HANDOFF_FOR_5_3_CODEX.md`
- `docs/HIGH_LEVEL_SPEC_COVERAGE_2026-05-13.md`
- `docs/superpowers/plans/2026-05-13-high-level-completion-roadmap.md`

## Global Rules

- Prefer additive changes over renames.
- Reuse existing tables before adding new ones.
- Keep route contracts backward-compatible unless a migration and import/export note are added.
- Prefer read-only audit/history UI before editable workflow UI.
- Prefer deterministic/local fallback behavior before optional provider integrations.
- Do not add large new dependencies unless the user explicitly approves them after review.

## Search/Locator

First implementation slice must:

- keep `POST /api/search/locate` stable;
- add provider-class registry, query planner, policy split, ranking split, and additive diagnostics;
- use fixture/test adapters or current discovery registry only for new provider-class plumbing;
- avoid real specialized public-index adapters until manual research is completed and approved;
- keep `accessPerformed: false` for all locator results;
- keep handler values fixed: `local_ingest`, `omni_dl`, `locator_only`, `manual_review`.

Do not:

- add new target-fetch behavior to locator;
- add account-bound provider flows;
- add background saved-search execution yet;
- change `locator_runs` or `locator_results` schema unless history rendering proves a hard blocker.

## Retrieval And Embeddings

Treat "real embedding implementation" as:

- keep `heuristic` as always-available fallback;
- use the existing local OpenAI-compatible path in [embeddingRegistry.ts](L:/Website/DATABASE/schmoco-research-engine/v2/src/server/services/embeddingRegistry.ts:1) as the first real non-heuristic embedding provider;
- keep cloud embedding optional and gated by the existing egress model;
- do not add a vector database in this phase.

First retrieval slice must:

- fully apply `lexicalWeight`, `vectorWeight`, `recencyWeight`, `qualityWeight`, and `minScore`;
- persist retrieval reasons in `retrieval_audits`;
- validate citation handles for source chat and artifacts;
- implement answer-audit as read-only UI over existing `retrieval_audits`.

Do not:

- add new evidence status enums;
- add editable audit records before the evidence slice;
- silently answer unsupported questions from model knowledge.

## Ingestion Formats

Implementation order is locked:

1. DOCX using existing `mammoth`.
2. CSV/TSV using existing `csv-parse`.
3. XLSX using a small reviewed dependency or bundled runtime support.
4. EPUB with safe archive parsing.
5. Transcript text files (`.txt`, `.md`, `.vtt`, `.srt`).
6. Image/OCR and audio transcription only if a local or already-approved provider path is available.

First slice defaults:

- use `sources.status` for ingestion state;
- do not add a job table unless the same slice introduces long-running asynchronous processing;
- cap structured preview/sample rows at 25;
- do not add row-window spreadsheet passage indexing in the first slice unless a retrieval test proves it is needed;
- store a user-visible unsupported warning for OCR/transcription when not configured.

Do not:

- make OCR or transcription mandatory;
- add shell-based binary execution without an explicit reviewed need;
- overwrite existing user annotations during re-ingestion.

## Artifact, Evidence, Graph, Learning, Audio

Artifact slice first:

- improve templates;
- add source coverage panel;
- add regenerate/compare/promote using existing `artifact_versions`;
- add citation/quality warnings.

Evidence slice second:

- start with tables and review state presentation;
- keep claim challenge/rebuttal deterministic and traceable;
- do not attempt autonomous claim adjudication.

Graph slice:

- start with search/filter/layout persistence/export;
- treat edit/merge controls as bounded manual actions.

Learning slice:

- improve structure and citation trails;
- do not optimize for pedagogy beyond source-grounded correctness in this phase.

Audio slice:

- keep script-only fallback mandatory;
- treat generated audio as optional enhancement.

## UX, Performance, And Release

Pagination defaults:

- for API-backed lists, use page size 50 by default;
- add pagination once a list can plausibly exceed 100 items;
- add virtualization only where pagination harms usability or scrolling density matters.

Background jobs:

- do not add a separate worker service;
- if needed, use a local SQLite-backed job table and request-driven worker loop.

Release gate:

- keep the selected packaging path as local web app;
- do not reopen Electron/PWA/Docker during finish work;
- treat release-gate work as verification and polish, not architecture change.

## Escalate Instead Of Guessing

Pause and escalate if implementation requires:

- schema changes that affect import/export compatibility;
- provider behavior outside current egress rules;
- a new dependency with unclear license, Windows behavior, or data handling;
- changes to citation/evidence semantics;
- changing the packaging path or local-only acceptance criteria.

# Research Workbench v2 - Live TODO Progress

Last updated: 2026-07-14

This is the live execution tracker for active implementation progress.

## 2026-07-18 — Remaining residuals closed

- [x] XLSX ingestion via JSZip OOXML (no new spreadsheet dep) + fixture
- [x] OCR / audio unavailable states explicit (`skipOcr`, transcription_unavailable)
- [x] services.ts: visuals, discovery, refresh, obscure, publicConfig, vault, flashcards → hub
- [x] Source list pagination (`limit`/`offset`, max 2000) + release drill + Notebook “Show more”
- [x] Verification: lint PASS; **248/248** tests

## 2026-07-18 — Eval remediation

- [x] Retrieval-config golden set (`minScore`, `sourceScope`, `maxPassages`, no-evidence, citations)
- [x] Ingestion format fixtures: DOCX, EPUB, transcript, TSV (+ empty refusal)
- [x] Memory.md pointer hygiene; TODO drills checkbox; `.rcc-release-smoke` ignore reinforce
- [x] services.ts critical CRUD/audio/audit → hub (stop dual-implementation drift)
- [x] CSS bundle budget headroom 80KB
- [x] Verification: lint PASS; **244/244** tests

## 2026-07-17 — Deployment GO

- [x] Implement `data:prune-raw` (orphan-only + optional referenced aging)
- [x] ConfirmDialog a11y + E2E a11y baseline (nav, labels, More+Escape)
- [x] Full predeploy gate: lint, **232/232** tests, build, server bundle, bundle budget, audit 0, drills, smoke, e2e **52/52**
- [x] Live `npm run data:backup` before ship
- [x] `docs/RELEASE_CHECKLIST.md` marked **GO** for local-web deployment

## 2026-07-16 — Tier A integrity residuals

- [x] Pin validated DNS results to outbound URL ingestion connects (`remoteFetch` + undici Agent; `remoteFetch.test.ts`).
- [x] Expand grounding golden fixtures (12 cases covering exact/multi-passage/mismatch/no-source/scoped/mixed/low-overlap).
- [x] Replace action-time provider `window.confirm` with in-app `ConfirmDialog` (Escape denies).
- [x] Automated release drills: backup/restore round-trip, schema upgrade data preserve, activity/graph bounds (`releaseDrills.test.ts`, `npm run qa:release-drills`).
- [x] Live restore rehearsal + clean-install production smoke (`npm run qa:release-smoke`) — disposable `.rcc-release-smoke/` only; live `.rcc-data` never mutated after copy.
- [x] Verification: `npm run lint` PASS; tests + `qa:release-smoke` PASS.
- [x] Formal accessibility **deploy baseline** (E2E subset) — deeper WCAG audit can continue post-ship.
- [x] `data:prune-raw` implemented.

## 2026-07-14 — Roadmap truth pass and critical remediation

- [x] Replace stale Master Plan with a roadmap-grounded, evidence-gated plan and completion dashboard.
- [x] Enforce exact request Host/Origin boundaries with regression tests.
- [x] Make project egress local-only by default and fail closed at provider and embedding boundaries.
- [x] Restore complete project snapshots and truthful provider/embedding health.
- [x] Implement bounded safe URL fetch, real HTML/PDF extraction, and history-preserving re-ingestion.
- [x] Fix nav density, route scroll reset, project-toast race, compact onboarding, and mobile Notebook reflow.
- [x] Replace placeholder visual CI with a production-server browser gate.
- [x] Remove vulnerable legacy packagers and reach `npm audit`: 0 vulnerabilities.
- [x] Verification: lint, build, server bundle, bundle budget, **212/212** tests, **48/48** browser checks, eight inspected screenshots.
- [x] Pin validated DNS results to outbound connections or adopt an equivalent rebinding-resistant transport.
- [x] Complete retrieval/grounding golden-fixture breadth and citation repair/refusal acceptance.
- [x] Execute clean-install, migration/upgrade, backup/restore, and large-project release drills.
- [x] Replace the action-time provider `window.confirm` with an accessible in-app approval dialog.

## 2026-07-07 — Repo cleanup

- [x] Deleted one-off refactor/temp scripts and agent scratch files from repo root
- [x] Archived `diagnose-state/` and dated handoffs under `docs/archive/`
- [x] Consolidated `TEST_STRATEGY.*`, `QA-SKILL.md` under `docs/`
- [x] Added `docs/README.md`, root `TODO.md`, tightened `.gitignore`
- [x] Cleared regenerable `dist/` and `output/` (rebuild with `npm run build`, `npm run qa:visual`)

## 2026-07-06 — Deploy prep + UX proposals (all approved)

- [x] F1 Outputs `[S#]` citation click-through → Reader (prior)
- [x] F2 Demo + single user project auto-constellation on first load (`demoConstellation.ts`, `useGraph` auto-link)
- [x] F3 `npm run qa:all` unified gate (`scripts/qa-all.mjs`)
- [x] F4 Agents run history → Outputs deep link; Learning FSRS due-tomorrow strip; Canvas passage → Reader
- [x] Canvas crash fix (null-safe visual spec maps)
- [x] Visual QA refresh: 8 screenshots in `output/qa/`
- [x] E2E hardened: canvas/settings nav, workspace-stable surface checks
- [x] Verification: lint, **188/188** tests, pipeline, qa:e2e, qa:all, qa:visual

## 2026-07-06 — Tier F: Outputs citation click-through (COMPLETE)

- [x] Clickable `[S#]` citations in artifact markdown (`CitationMarkdown`, `citationIndex.ts`)
- [x] Passage resolution: `citationRefs` / `passageIds` → `GET /api/passages/:id` → hybrid search fallback
- [x] Reader scroll-to-passage on citation open (`focusPassageId`)
- [x] Persist `citationRefs` in new artifact `sourceCoverageJson`
- [x] Verification: lint, **185/185** tests, auto-research pipeline PASS

## 2026-07-02 — Auto Research outline-first MVP (COMPLETE)

- [x] Spec alignment: outline-first workflow (generate → include/exclude/customize → run)
- [x] Backend: `src/server/hub/autoResearch.ts` — `generateAutoResearchOutline`, `startAutoResearchRun`
- [x] API routes: `POST /api/projects/:id/auto-research/outline`, `POST /api/projects/:id/auto-research/runs`
- [x] Contracts + types: `generateAutoResearchOutlineSchema`, `startAutoResearchRunSchema`, `AutoResearchOutline*`
- [x] Client API: `generateAutoResearchOutline`, `startAutoResearchRun` in `src/client/api.ts`
- [x] UI: Agents surface — topic, preset (quick/medium/full), Smart Mode, outline checkboxes, custom subtopics
- [x] Per-node Library coverage scores (current project: sources, artifacts, graph nodes)
- [x] Agent run budget: `mode: "auto_research"` with selected outline in `budgetJson`
- [x] Tests: contracts + API integration coverage for outline + run endpoints
- [x] Verification: lint, **157/157** tests, build

### Auto Research Phase B (COMPLETE — 2026-07-02)

- [x] Workspace-wide Library coverage (cross-project hybrid search / diverse passage selection)
- [x] Agent execution honors smart skip / link / gap-fill per outline node
- [x] Outline editor polish: reorder (up/down), per-node notes, persisted exclude preferences
- [x] Run progress polling UI for auto-research steps
- [x] Dedicated report artifact (outline + body + source manifest + coverage report)
- [x] Dedicated `AutoResearchSurface` + nav entry
- [x] Evidence conflict clusters + export trail UX
- [x] CI lint + visual QA artifact upload
- [x] Verification: lint, **159/159** tests, build, check:bundle

### Auto Research follow-ups (COMPLETE — 2026-07-02)

- [x] SSE outline stream + run progress stream
- [x] Drag-and-drop outline reorder
- [x] Re-run `npm run qa:visual` (4 screenshots)
- [x] User harness doc: `docs/AUTO_RESEARCH_USER_HARNESS.md`
- [x] Verification: lint, **160/160** tests, build, check:bundle, qa:visual

## 2026-06-29 — Knowledge Graph intelligence + composite skills (COMPLETE)

- [x] Composite skills: `/APEX`, `/ORIENT`, `/FORGE`, `/DOMINATE-RESEARCH-UI` (Cursor + OneDrive)
- [x] Graph Tier A–C backend + `GraphIntelligencePanel` UI
- [x] Learning Studio polish, Agents graph workspace, Canvas multi-grammar tabs
- [x] Migration v7, graph intelligence HTTP integration tests
- [x] Verification: lint, **155/155** tests (superseded by 157), build, check:bundle

## 2026-06-21 — Phase 0 complete (hub reconciliation)

- [x] Green full test suite: **139/139** (`npm test`)
- [x] `tsc --noEmit` + production build pass
- [x] Hub import/export round-trip restored
- [x] Locator runs history, planner variants, policy tags, `public_host_metadata` adapter
- [x] Retrieval config defaults + audit persistence
- [x] Artifact generation with research-card context + local-fallback egress
- [x] Client API structured error parsing
- [x] `HANDOFF.md` + `MASTER_PLAN.md` created/updated

**Next sprint:** Phase 1 — Search Web Part UX (see `MASTER_PLAN.md`)

---

## Current Sprint Focus

- [x] Fix reader cross-project document state and stale selection reset behavior.
- [x] Fix left rail document selection to target real document IDs.
- [x] Persist Notebook discovery preferences per project:
  - [x] source mode
  - [x] trust filter
  - [x] selected discovery providers
- [x] Add trust-level filtering in Notebook discovery results.
- [x] Update handoff checklist item for persisted per-project discovery defaults.
- [x] Replace remaining `window.confirm`/`window.prompt` flows with first-class in-app dialogs.
  - [x] Source delete confirmation dialog in Notebook
  - [x] Project delete confirmation dialog in Settings
- [x] Add quality-source registry export/import with conflict handling.
  - [x] API endpoints for export/import + add route wiring
  - [x] dry-run preview before apply import
  - [x] Settings UI controls and import report
- [x] Add ingestion file-hash dedupe.
- [x] Add CI workflow (`.github/workflows/ci.yml`) for test + build.
- [x] Add route coverage for new quality-source endpoints.
- [x] Improve extraction quality scoring + warning surfacing.
  - [x] quality-score banding (low/medium/high)
  - [x] replacement-character penalty in score
  - [x] warning counts + warning list in source audit payload
  - [x] warning visibility in Source Detail drawer
- [x] Expand route/service test coverage for latest quality-source + ingestion audit additions.
  - [x] conflict-reason assertions for quality-source import preview
  - [x] cross-project hash dedupe isolation test
  - [x] source audit warning/quality-band assertions
- [x] Replace transient footer notices with a robust non-blocking toast queue.
- [x] Validate single-process local production launch path (`npm run start:local-prod`) with built UI hosted by API.
- [x] Complete final App-shell modularity pass by extracting orchestration/state flows into `useAppShell`.
- [x] Add unified locator API for local AI / OmniDL handoff:
  - [x] `POST /api/search/locate`
  - [x] external discovery + local indexed passage search
  - [x] handler recommendations: `local_ingest`, `omni_dl`, `locator_only`, `manual_review`
  - [x] security-research tags and authorized-scope hints without target fetch/download
- [x] Complete max-level handoff foundation for GPT-5.3 Codex:
  - [x] durable locator run/result schema and API history
  - [x] per-project retrieval config schema/API
  - [x] retrieval audit persistence/API
  - [x] max-level search/retrieval handoff doc

## In Progress

- [x] Continue frontend state extraction from `App.tsx` into focused hooks.
  - [x] Extracted global markup creation flow into `useGlobalMarkup` hook.
  - [x] Extracted SelectionPane note/artifact actions into `useSelectionPaneActions` hook.
  - [x] Completed current App action extraction pass for high-churn inline handlers.
- [x] Expand source audit persistence/views.
  - [x] backend: source audit now returns persisted `recentEvents` from `activity_log`
  - [x] frontend: add richer timeline rendering/filtering in source detail
- [x] Verify canonical URL dedupe behavior across all ingestion code paths and tests.
- [x] Add frontend smoke tests for critical journeys (initial pass).
- [x] Add provider mocks/fixtures for deterministic tests (initial pass).
- [x] Run dependency license/compliance review and record results.
- [x] Add key rotation runbook documentation.

## Next Up (Ordered)

1. [x] Promote discovery provider definitions to a formal registry abstraction.
2. [x] Add raw-input retention strategy documentation/controls for safe reprocessing lifecycle.
3. [x] Improve HTML extraction quality beyond current fallback where needed.
4. [x] Add performance budgets and CI guardrails for bundle/runtime size.
5. [x] Execute final local-only release gates and complete go/no-go checklist.
6. [x] Continue search capability hardening: query strategies, provider expansion, result persistence, and locator UI.
  - [x] Add Notebook Search/Locator UI surface for `POST /api/search/locate`.
  - [x] Add locator run history browsing via `GET /api/projects/:projectId/locator-runs`.
  - [x] Add OmniDL handoff export controls (copy JSON payload for `recommendedHandler: "omni_dl"` targets).
  - [x] Add safe local ingest action for `recommendedHandler: "local_ingest"` results.
  - [x] Add provider-specific adapter implementations beyond current `web_search` + `local_index` classes.
  - [x] Expand active academic sites from 11 to 36 (IA Scholar, bioRxiv, ERIC, DOAB, zbMATH, World Bank, ChemRxiv, NIST, Gutenberg, 15+ OAI-PMH repositories).
  - [x] Add durable watchlist delta scheduler/executor with persisted watchlists, runs, hits, and delta events.

  - [x] Add deeper locator diagnostics UI (query-plan drilldown and provider-class coverage detail panes).
7. [x] GPT-5.3 Codex can continue from `docs/MAX_LEVEL_HANDOFF_FOR_5_3_CODEX.md`.
8. [x] Wire retrieval config controls into Settings.
9. [x] Add answer-audit UI using `GET /api/projects/:projectId/retrieval-audits`.
10. [x] Add golden/evaluation fixtures for answerable and unanswerable retrieval cases.
11. [x] Add a Search/Locator UI surface for `POST /api/search/locate` (separated from Notebook).
12. [x] Add citation-quality warnings in artifact and chat flows.
13. [x] Finish release-gate browser/local-only/manual QA checks.

## High-Level Spec Catch-Up

- [x] Add coverage index for remaining high-level work: `docs/HIGH_LEVEL_SPEC_COVERAGE_2026-05-13.md`.
- [x] Add ingestion format expansion spec: `docs/superpowers/specs/2026-05-13-ingestion-format-expansion-design.md`.
- [x] Add retrieval/grounding/evaluation spec: `docs/superpowers/specs/2026-05-13-retrieval-grounding-evaluation-design.md`.
- [x] Add workbench feature surfaces spec: `docs/superpowers/specs/2026-05-13-workbench-feature-surfaces-design.md`.
- [x] Add UX/performance/release spec: `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`.
- [x] Add high-level completion roadmap: `docs/superpowers/plans/2026-05-13-high-level-completion-roadmap.md`.
- [x] Add lower-model implementation guardrails: `docs/IMPLEMENTATION_GUARDRAILS_FOR_5_3.md`.

## Search/Locator Public Metadata Backlog

- [x] Create an expanded Search/Locator spec plan for wide-area discovery, close-up query planning, and low-visibility public metadata discovery before implementing provider adapters or UI.
  - [x] Spec: `docs/superpowers/specs/2026-05-13-public-metadata-locator-design.md`
  - [x] Plan: `docs/superpowers/plans/2026-05-13-public-metadata-locator.md`
  - [x] Manual research note: `docs/SEARCH_LOCATOR_MANUAL_RESEARCH_NOTE.md`
- [x] Analyze downloaded "Ultimate Internet Search Engine" capability document and add usable items to the build plan.
  - [x] Intake note: `docs/SEARCH_LOCATOR_CAPABILITY_INTAKE_2026-05-14.md`
  - [x] Manual download/setup list recorded separately in the intake note.
- [x] Download explicitly approved open-source locator reference repositories into the ignored local cache.
  - [x] Local cache root: `L:\Website\DATABASE\schmoco-research-engine\v2\.rcc-data\search-locator-resources`
  - [x] Downloaded shallow reference copies for Crawl4AI, SpiderFoot, Scrapy, scrapy-playwright, Recon-ng, theHarvester, Sherlock, Pastepwn, TorBot, and crypto-tracer.
  - [x] Recorded pinned commits and remaining account/API/manual-only resources in `docs/SEARCH_LOCATOR_CAPABILITY_INTAKE_2026-05-14.md`.
- [x] Integrate downloaded local tool candidates into the locator module where appropriate:
  - [x] Add `external_adapter` provider records and capability flags for: Crawl4AI, SpiderFoot, Scrapy stack, Recon-ng, theHarvester, Sherlock, Pastepwn, TorBot, crypto-tracer.
  - [x] Implement a generic external-tool adapter runner contract:
  - command path and args allowlist
  - timeout and max-output limits
  - normalized JSON result envelope (`provider`, `query`, `resultType`, `provenance`, `risk`, `recommendedHandler`)
  - [x] Build SpiderFoot integration first as an optional adapter (`manual_review` default, metadata-only output).
  - [x] Build Crawl4AI integration as an optional adapter for public-page metadata extraction only (no deep crawling by default).
  - [x] Add lightweight optional adapters for theHarvester and Sherlock with explicit authorized-scope checks.
  - [x] Keep Recon-ng, Pastepwn, TorBot, and crypto-tracer disabled by default behind policy flags until dedicated guardrail tests are complete.
  - [x] Add integration tests for adapter timeouts, malformed output handling, non-zero exit handling, and policy-gated denial behavior.
  - [x] Add settings and docs for local-tool enable/disable toggles and per-tool risk labels.
  - [x] Document environment configuration for local adapter enable/disable and limits in `README.md`.
- [x] Expand the locator provider registry from the intake note:
  - [x] surface search: Serper, SerpAPI, DataForSEO
  - [x] historical/archive: Wayback CDX, Common Crawl URL Index, Common Crawl Host Index
  - [x] academic metadata: Semantic Scholar, PubMed/NCBI, Unpaywall
  - [x] infrastructure metadata: Shodan, Censys, ZoomEye, FOFA, BinaryEdge, Netlas, SecurityTrails, crt.sh, IPinfo, MaxMind, GreyNoise
  - [x] exposure/snippet metadata: GitHub Gists, HaveIBeenPwned, paste-site metadata providers
  - [x] low-visibility indexes: DarkOwl, OnionEngine, Datastreamer, Webz, Ahmia
  - [x] public records: CourtListener, OpenCorporates, USAspending.gov, SEC EDGAR
  - [x] blockchain metadata: Etherscan, Blockchain.com Explorer, BlockCypher, Chainalysis Reactor, Arkham Intelligence
  - [x] image/face search candidates gated behind consent/privacy review
- [x] Implement low-risk official/public API adapters first:
  - [x] Wayback CDX (`archive_catalog`, `archive_shadow`)
  - [x] crt.sh (`certificate_catalog`)
  - [x] Semantic Scholar / PubMed / Unpaywall
  - [x] SEC EDGAR / USAspending / OpenCorporates
  - [x] Etherscan / BlockCypher
- [x] Add privacy/safety gates before high-risk providers:
  - [x] non-clickable warning behavior for high-risk low-visibility results
  - [x] authorized-scope enforcement for exposure and infrastructure metadata
  - [x] consent/privacy guardrail for people, social, image, and face search
- [x] Include wide-area discovery provider classes:
  - [x] provider-class contract + capability registry + provider-class coverage diagnostics scaffold
  - [x] `web_search`
  - [x] `public_host_metadata` (public host/service metadata indexes)
  - [x] `certificate_catalog` (certificate transparency and domain-certificate catalogs)
  - [x] `url_observation_index` (search existing public URL observation records only by default)
  - [x] `archive_catalog` (historical web indexes and crawl catalogs)
  - [x] `code_repository_index` (repository search)
  - [x] `package_catalog`
  - [x] `known_issue_catalog` (vendor notes, changelogs, issue trackers, and advisory-style catalogs)
  - [x] `knowledge_graph` (Wikidata/SPARQL-style entity expansion)
  - [x] `local_index`
- [x] Include close-up query planning:
  - [x] provider-aware query operator planner (`site:`, `filetype:`, `inurl:`, exact phrase, date/time filters, repository/package/known-issue/native provider filters) - initial deterministic slice
  - [x] strategy packs for known-issue/vendor-note, package, repository, dataset, file-type, domain, organization, and product searches - initial slice for current providers
  - [x] result normalization, confidence scoring, provenance, dedupe, and `recommendedHandler` rules for downstream OmniDL/local-AI use
- [x] Include low-visibility public metadata planning:
  - [x] `low_visibility_index` (specialized public indexes; metadata only by default)
  - [x] `exposure_metadata` (authorized email/domain/org exposure metadata; no raw sensitive-value collection)
  - [x] `reputation_metadata` (URL/domain/IP/hash reputation metadata)
  - [x] `infrastructure_history` (passive DNS/WHOIS/certificate/history providers)
  - [x] `public_snippet_index` (public code/snippet metadata; no sensitive-value collection)
  - [x] `archive_shadow` (historical sightings and changed/removed resources)
  - [x] `watchlist_delta` (saved searches, recurring deltas, and newly-seen result reporting)
- [x] Review `L:\SentinelLLM\llm_key_scanner` as prior art for the spec plan:
  - [x] search-query templates and target-priority heuristics
  - [x] repository discovery patterns
  - [x] sensitive-value vocabulary and entropy concepts as metadata quality signals
  - [x] continuous monitoring/watchlist and priority-queue ideas
- [x] Keep the Workbench boundary explicit in the spec: locator/search may find, classify, rank, remember, and point; downstream user-chosen tools handle deeper retrieval when needed.

## Verification Snapshot

- `npm run lint`: pass (2026-07-02)
- `npm test` (full suite): pass (38 files, **157** tests) (2026-07-02)
- `npm run build`: pass (2026-07-02)
- `npm run check:bundle`: run after substantive UI edits
- `npm test -- src/server/locatorCapabilities.test.ts src/server/locatorQueryPlanner.test.ts src/server/locator.test.ts src/shared/contracts.test.ts`: pass
- `npm test -- src/server/routes.test.ts src/server/api.integration.test.ts`: pass
- `npm test -- src/client/api.test.ts`: pass
- `npm test` (full suite): pass (26 files, 103 tests)
- `npm run build`: pass
- `npm run check:bundle`: pass
- `npm run build`: pass
- `npm test -- src/client/api.test.ts`: pass
- `npm run check:bundle`: pass
- `npm test` (full suite): pass (26 files, 103 tests)
- `npm test -- src/server/locator.test.ts src/server/locatorCapabilities.test.ts src/server/locatorQueryPlanner.test.ts`: pass
- `npm test` (full suite): pass (26 files, 106 tests)
- `npm run check:bundle`: pass
- `npm run build`: pass
- `npm test -- src/server/locatorWatchlists.test.ts src/client/api.test.ts src/server/api.integration.test.ts src/server/locator.test.ts src/server/db/migrations.test.ts src/shared/contracts.test.ts`: pass
- `npm test` (full suite): pass (27 files, 113 tests)
- `npm run check:bundle`: pass
- `npm test -- src/shared/contracts.test.ts src/server/locatorExternalAdapters.test.ts src/server/locatorPublicApiAdapters.test.ts src/server/locator.test.ts src/server/locatorCapabilities.test.ts src/server/api.integration.test.ts src/client/api.test.ts`: pass
- `npm run build`: pass
- `npm test` (full suite): pass (29 files, 128 tests)
- `npm run build`: pass
- `npm run build`: pass
- `npm test -- src/client/api.test.ts src/server/locator.test.ts`: pass
- `npm run build`: pass
- `npm test` (full suite): pass (26 files, 103 tests)
- `npm run check:bundle`: pass
- `npm test -- src/server/routes.test.ts`: pass
- `npm test -- src/server/phase-d-ingestion.test.ts`: pass
- `npm test -- src/server/routes.test.ts src/server/phase-d-ingestion.test.ts`: pass
- `npm test -- src/server/api.integration.test.ts`: pass
- `npm test -- src/server/routes.test.ts src/server/phase-d-ingestion.test.ts src/server/api.integration.test.ts`: pass
- `npm test -- src/server/phase-d-ingestion.test.ts src/server/api.integration.test.ts`: pass
- `npm test -- src/client/components/SourceDetailDrawer.smoke.test.ts src/server/phase-d-ingestion.test.ts src/server/api.integration.test.ts`: pass
- `npm test -- src/server/routes.test.ts src/server/api.integration.test.ts src/server/phase-d-ingestion.test.ts src/client/components/SourceDetailDrawer.smoke.test.ts`: pass
- `npm test -- src/server/routes.test.ts src/server/api.integration.test.ts src/server/phase-d-ingestion.test.ts src/server/phase-c-security.test.ts src/client/components/SourceDetailDrawer.smoke.test.ts`: pass
- `npm test -- src/client/components/Header.smoke.test.ts src/client/components/SurfaceContainer.smoke.test.ts src/client/components/SourceDetailDrawer.smoke.test.ts src/server/routes.test.ts src/server/api.integration.test.ts src/server/phase-d-ingestion.test.ts src/server/phase-c-security.test.ts`: pass
- `npm test -- src/server/phase-c-security.test.ts src/server/api.integration.test.ts src/server/routes.test.ts`: pass
- `npm test -- src/client/api.test.ts`: pass
- `npm test` (full suite): pass (21 files, 85 tests)
- `npm test -- src/server/academicDiscovery.test.ts src/server/routes.test.ts src/server/api.integration.test.ts`: pass
- `npm run check:bundle`: pass
- `npm test -- src/server/ingestionHtmlExtraction.test.ts src/server/phase-d-ingestion.test.ts`: pass
- `npm test` (full suite): pass (22 files, 87 tests)
- `npm run build`: pass
- `npm test` (full suite): pass (23 files, 93 tests)
- `npm run check:bundle`: pass
- `npm test` (full suite): pass (24 files, 98 tests)
- `npm run build`: pass
- `npm run check:bundle`: pass
- Browser visual QA artifacts captured:
  - `output/qa/workbench-desktop-1440x900.png`
  - `output/qa/workbench-mobile-pixel7.png`
- `npm test -- src/shared/contracts.test.ts src/server/locatorQueryPlanner.test.ts src/server/locator.test.ts src/client/api.test.ts`: pass
- `npm run build`: pass
- `npm run data:backup`: pass
- `npm run data:prune-raw`: pass
- `npm run check:bundle`: pass
- `npm test -- src/server/api.integration.test.ts`: pass
- `npm test -- src/server/routes.test.ts src/server/phase-d-ingestion.test.ts src/client/components/SourceDetailDrawer.smoke.test.ts`: pass

# Research Command Center v2 Memory

Last updated: 2026-05-06 19:31

## Active Workspace

Use this folder as the active project:

`L:\Website\DATABASE\schmoco-research-engine\v2`

Ignore the nested `SchmoCo-Research-Engine` folder/repo if it still exists. The user said they are deleting it and will handle repository setup later.

## Project Summary

Research Command Center v2 is a local-first research workbench inspired by Obsidian-style note organization and NotebookLM-style source discovery, source chat, and artifact generation.

The app should help a user:

- Discover high-quality sources from configurable indexes.
- Avoid duplicate and redundant source lists while preserving repeat evidence as weight/metadata.
- Ingest web, text, Markdown, PDF, and future document/audio/image sources.
- Read source passages, capture selections, and attach notes/highlights/markups.
- Ask source-grounded questions with citations and uncertainty.
- Generate research artifacts, visual explanations, learning outputs, evidence boards, graphs, and audio scripts.
- Export project bundles and eventually Obsidian-compatible Markdown vaults.

## Current Tech Stack

- Frontend: React 18, TypeScript, Vite, custom CSS, lucide-react icons.
- Backend: Express, TypeScript, SQLite via better-sqlite3.
- Parsing/extraction: Cheerio, pdf-parse.
- Validation: Zod shared contracts.
- Tests: Vitest.
- Graph: Cytoscape.
- Rich text: TipTap.

## Important Files

- `README.md`: run instructions and current implemented spine.
- `package.json`: scripts and dependencies.
- `.env.example`: provider environment variables.
- `.gitignore`: ignores `node_modules`, `dist`, `.rcc-data`, `.env`, and `*.local`.
- `src/client/App.tsx`: main React app and most current UI surfaces.
- `src/client/api.ts`: frontend API client and response types.
- `src/client/styles.css`: app styling.
- `src/shared/types.ts`: shared domain types.
- `src/shared/contracts.ts`: shared Zod request schemas.
- `src/server/index.ts`: Express server entry.
- `src/server/routes.ts`: API route wiring.
- `src/server/services.ts`: current service monolith; planned to split by bounded context.
- `src/server/academicDiscovery.ts`: quality source catalog, academic provider adapters, discovery normalization, dedupe.
- `src/server/db/schema.ts`: SQLite schema source of truth.
- `src/server/db/migrations.ts`: schema migration runner.
- `src/server/db/test-harness.ts`: in-memory test database setup.

## Planning And Specs

- `docs/PROJECT_COMPLETION_PLAN.md`: master completion plan, slices, priorities, verification commands.
- `docs/superpowers/specs/2026-05-03-slice-1-architecture-migrations-provider-registry-design.md`: Slice 1 design.
- `docs/superpowers/plans/2026-05-03-slice-1-architecture-migrations-provider-registry.md`: detailed Slice 1 implementation plan.
- `docs/superpowers/specs/2026-05-05-max-intelligence-decision-log.md`: high-reasoning decisions for source quality, security, import/export, citations, evidence semantics, visual artifacts, notes, graph/queue/monitor behavior, and local-only release gates.

## Current Build Status

Last verified on 2026-05-07 18:28 in `L:\Website\DATABASE\schmoco-research-engine\v2`:

- `npm test`: passed, 10 test files, 55 tests.
- `npm run build`: passed.
- Build warning status: the previous Vite large-chunk warning is resolved by manual chunking in `vite.config.ts`.
- Browser verification note: the local Browser Use path was not callable in this session, and CLI/browser fallbacks could not be pushed all the way through interactive Canvas navigation without adding extra tooling. The UI pass below was still verified through test/build, but it should get a clean browser QA pass in a later session.
- Latest local verification note: project-management changes passed unit tests and production build; a Playwright CLI app-shell screenshot rendered successfully, but interactive Settings navigation was not available without adding Playwright as a repo dependency.
- Latest import/export note: project bundle import now works for sources, documents, passages, selections, claims, citations, artifacts, artifact versions, notes, markups, tasks, agent runs/steps, graph nodes/edges, and global plugin install records. Future soft-delete/archive state still requires export-contract expansion before it can round-trip.
- Latest API foundation note: API routes now return structured error payloads with validation details and log redacted route/status/duration metadata after each response.
- Latest source-management note: imported sources can now be renamed or deleted from the notebook source scope panel, with backend metadata updates keeping documents, search titles, and source graph labels in sync.
- Latest backup note: local data backup/restore commands now exist. Backup was verified against the real `.rcc-data` directory; restore was not executed because it intentionally replaces `.rcc-data`.

## Running Local Services

As of the last check:

- Web dev server: `http://127.0.0.1:5177`
- API server: `http://127.0.0.1:8787`

If the ports are already occupied, check listeners with:

```powershell
Get-NetTCPConnection -LocalPort 5177,8787 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress,LocalPort,OwningProcess
```

## Progress Log

### 2026-05-05

- Confirmed the original `v2` workspace is the active target after the user decided to delete the nested GitHub-backed repo folder.
- Baseline verification in original `v2`:
  - `npm test` passed with 21 tests before source-quality changes.
  - `npm run build` passed with the known large-chunk warning.
- Updated `docs/superpowers/specs/2026-05-05-max-intelligence-decision-log.md` with missing high-level decisions for:
  - Source relevance, dedupe, redundancy clusters, and coverage gaps.
  - Token-saving research cards and cached visual specs.
  - Visual explanation modes and artifact quality gates.
  - Obsidian-style first-class notes and Markdown/vault export semantics.
  - Graph, reading queue, monitor, and NotebookLM-style expansion behavior.
- Implemented first source-quality build increment:
  - Added `sourceIds` to `discoverSourcesSchema`.
  - Added `src/shared/contracts.test.ts` to verify selected discovery source IDs.
  - Added academic provider selection via `resolveAcademicProviderSelection`.
  - Updated `discoverAcademicIndex` to accept selected academic provider IDs.
  - Changed exact duplicate handling to keep the highest-scoring representative and preserve supporting repeats as metadata.
  - Added redundancy metadata to public discovery results: `sourceId`, `sourceName`, `dedupeKey`, `providerScore`, `redundancyCount`, and `supportingRepeats`.
  - Updated frontend API types for the richer discovery result.
  - Updated Notebook UI to show academic index toggles and duplicate/repeat badges.
  - Stored discovery provenance and redundancy metadata when importing selected results.
- Post-change verification:
  - `npm test` passed with 5 test files and 23 tests.
  - `npm run build` passed with the known large-chunk warning.
- Created `Memory.md` as the living handoff/progress ledger for the project.
- Continued GPT-5.5/MAX-level source-quality work:
  - Added academic discovery diagnostics for provider status, provider failures, no-result gaps, low provider diversity, selected provider count, represented provider count, and redundant record count.
  - Added `discoverAcademicIndexReport` so the backend can return `{ results, diagnostics }` while preserving the existing flat `discoverAcademicIndex` wrapper.
  - Added an injected-provider test seam so academic discovery diagnostics can be tested without live network calls.
  - Wired academic diagnostics through `discoverSources` for `academic` and academic-fallback `all` searches.
  - Updated frontend API types with optional `DiscoveryDiagnostics`.
  - Added a Notebook diagnostics strip showing represented indexes, collapsed repeats, and coverage gaps.
- Post-diagnostics verification:
  - `npm test` passed with 5 test files and 25 tests.
  - `npm run build` passed with the known large-chunk warning.
- Added the first token-saving research-card foundation:
  - Created `src/server/researchCards.ts`.
  - Added deterministic source cards with citation handles, identifiers, provider provenance, passage IDs, keyword summaries, token estimates, and warnings such as `metadata_only`.
  - Added deterministic project coverage cards with source counts, ready-source counts, passage counts, token estimates, kind/trust distributions, and coverage gaps.
  - Added `src/server/researchCards.test.ts`.
  - Added `getResearchCards(projectId)` service and `GET /api/projects/:projectId/research-cards`.
  - Added frontend API typing and `api.getResearchCards(projectId)` for future UI/artifact generation.
- Post-research-card verification:
  - `npm test` passed with 6 test files and 29 tests.
  - `npm run build` passed with the known large-chunk warning.
- Added the first deterministic visual-spec foundation:
  - Created `src/server/visualSpecs.ts`.
  - Added a source coverage visual spec that converts research cards into a compact renderer contract: source refs, passage refs, coverage/source nodes, weighted edges, warnings, coverage-gap annotations, and chart-ready distributions.
  - Added `src/server/visualSpecs.test.ts`.
  - Added `getSourceCoverageVisualSpec(projectId)` and `GET /api/projects/:projectId/visual-specs/source-coverage`.
  - Added frontend API typing and `api.getSourceCoverageVisualSpec(projectId)`.
  - Added `src/client/api.test.ts` to verify the client calls the visual-spec endpoint.
- Post-visual-spec verification:
  - `npm test -- src/server/routes.test.ts` passed with 6 tests.
  - `npm test -- src/client/api.test.ts` passed with 1 test after the expected red/green cycle.
  - `npm test` passed with 8 test files and 32 tests.
  - `npm run build` passed with the known large-chunk warning.
- Added near-duplicate source clustering for academic discovery:
  - `mergeAcademicResults` now collapses highly similar academic titles even when DOI/URL keys differ.
  - The highest-scoring source remains the representative result.
  - Collapsed near-duplicates are preserved in `supportingRepeats` with `redundancyReason: "near_title"` and a deterministic similarity score.
  - The Notebook UI repeat badge now says "matching or similar records."
- Added Obsidian-style Markdown vault export foundation:
  - Created `src/server/obsidianVault.ts`.
  - Added deterministic Markdown file generation for project index, source notes, selection notes, and artifacts.
  - Source/note files include YAML frontmatter, stable file paths, passage IDs, source links, selection quotes, and Obsidian backlinks.
  - Added `exportObsidianVault(projectId)` and `GET /api/projects/:projectId/obsidian-vault`.
  - Added frontend API typing and `api.exportObsidianVault(projectId)`.
  - Added an Output Studio "Obsidian" export control. It writes Markdown files through the browser directory picker when available and falls back to a JSON vault payload otherwise.
- Post-near-duplicate and Obsidian verification:
  - `npm test -- src/server/academicDiscovery.test.ts` passed with 15 tests after the expected red/green cycle.
  - `npm test -- src/server/obsidianVault.test.ts` passed with 1 test after the expected red/green cycle.
  - `npm test -- src/server/routes.test.ts` passed with 7 tests.
  - `npm test -- src/client/api.test.ts` passed with 2 tests.
  - `npm test` passed with 9 test files and 36 tests.
  - `npm run build` passed with the known large-chunk warning.
  - Browser Use tools were unavailable, so Playwright CLI was used as fallback.
  - `npx --yes playwright screenshot --browser=chromium --viewport-size=1440,900 --wait-for-selector=.app-shell http://127.0.0.1:5177 output/playwright/app-shell.png` passed and produced a rendered app-shell screenshot, which was inspected and then removed as a temporary QA artifact.
  - Visual smoke note: the app shell rendered, but the currently loaded French document text shows mojibake replacement characters. This appears to be an existing text extraction/encoding cleanup issue, not part of the Obsidian/source-clustering changes.

### 2026-05-06

- Continued the "finish everything else left to do" pass with a locally finishable P0 project-management slice:
  - Added shared validation for project updates.
  - Added backend `updateProject` and `deleteProject` services.
  - Added `PATCH /api/projects/:projectId` and `DELETE /api/projects/:projectId`.
  - Added frontend API methods for project update/delete.
  - Added Settings UI controls for project name, description, default explanation depth, autonomy level, and deletion.
  - Added focused service/client tests for project update/delete behavior.
  - Verification:
    - `npm test -- src/server/services.test.ts` passed with 7 tests.
    - `npm test -- src/client/api.test.ts` passed with 4 tests.
    - `npm test` passed with 10 test files and 58 tests.
    - `npm run build` passed.
    - `npx --yes playwright screenshot --browser=chromium --viewport-size=1440,900 --wait-for-selector=.app-shell http://127.0.0.1:5177 output/playwright/app-shell-project-crud.png` rendered the app shell successfully; the temporary screenshot was inspected and removed.
- Added a conservative project bundle import path:
  - Added `importProjectBundleSchema`.
  - Added backend `importProjectBundle` with bundle/schema version checks, new-project creation, ID remapping, FTS passage indexing, graph node/edge remapping, and JSON reference remapping.
  - Added `POST /api/projects/import`.
  - Added frontend `api.importProject`.
  - Added a Settings import control that accepts exported JSON bundles and switches to the imported project.
  - Verification:
    - `npm test -- src/server/services.test.ts` passed with 8 tests.
    - `npm test -- src/client/api.test.ts` passed with 5 tests.
    - `npm test` passed with 10 test files and 60 tests.
    - `npm run build` passed.
- Added structured API error responses and request logging:
  - Route errors now return `{ error: { code, message, details, retryable } }`.
  - Zod validation failures return HTTP 422 with path/message issue details.
  - Not-found messages map to HTTP 404; unsupported/future bundle schema errors map to HTTP 409.
  - The API router logs method, redacted route path, status, and duration after each response.
  - Frontend API error parsing now supports the new structured error shape.
  - Verification:
    - `npm test -- src/server/routes.test.ts` passed with 10 tests.
    - `npm test -- src/client/api.test.ts` passed with 6 tests.
    - `npm test` passed with 10 test files and 62 tests.
    - `npm run build` passed.
- Expanded project bundle portability:
  - Added shared `NoteRecord`, `AgentRunBundle`, and `PluginInstallRecord` types.
  - `exportProjectBundle()` now includes notes, typed agent runs/steps, and plugin install records.
  - `importProjectBundle()` now recreates notes and agent traces with remapped IDs, and merges plugin installs by name/version to avoid duplicate global plugin rows.
  - Client API and Settings import flow now use the expanded bundle contract.
  - Verification:
    - `npm test -- src/server/services.test.ts` passed with 8 tests.
    - `npm test -- src/client/api.test.ts` passed with 6 tests.
    - `npm run build` passed after shared type import cleanup.
    - `npm test` passed with 10 test files and 62 tests.
- Added source metadata management:
  - Added `trustLabelSchema` and `updateSourceSchema`.
  - Added `getSource`, `updateSource`, and `deleteSource` services.
  - Added `PATCH /api/sources/:sourceId` and `DELETE /api/sources/:sourceId`.
  - Added frontend API methods and notebook source-scope rename/delete controls.
  - Source rename updates source metadata, document title, passage FTS title, and source graph node labels.
  - Source delete relies on SQLite cascade behavior for documents/passages/selections/citations/graph records.
  - Verification:
    - `npm test -- src/server/services.test.ts` passed with 9 tests.
    - `npm test -- src/client/api.test.ts` passed with 7 tests.
    - `npm test` passed with 10 test files and 64 tests.
    - `npm run build` passed.
- Added local data backup/restore commands:
  - Added `src/server/maintenance.ts`.
  - Added `npm run data:backup` and `npm run data:restore -- <backup-directory>`.
  - Backup copies `.rcc-data` to `.rcc-backups/rcc-data-*` and verifies the backup looks like an RCC data directory.
  - Restore validates the source, creates a `pre-restore-*` safety backup, then replaces `.rcc-data`.
  - Added `.rcc-backups/` to `.gitignore`.
  - Documented commands in `README.md`.
  - Verification:
    - `npm run data:backup` passed and wrote `.rcc-backups/rcc-data-2026-05-06T23-30-40-653Z`.
    - `npm run build` passed.
    - `npm test` passed with 10 test files and 64 tests.

- Continued the high-level/MAX pass with deterministic visual explanation infrastructure:
  - Added a visual spec registry via `listVisualSpecDefinitions()` and `GET /api/visual-specs`.
  - Added a deterministic concept-map visual spec via `buildConceptMapVisualSpec(sourceCards)`.
  - Added `getConceptMapVisualSpec(projectId)` and `GET /api/projects/:projectId/visual-specs/concept-map`.
  - Added frontend API methods and types for visual spec definitions and concept maps.
  - Updated the Canvas surface with a Visual Spec Registry strip, coverage/concept metrics, and deterministic concept nodes from the concept map.
- Added ingestion text-quality normalization:
  - Created `src/server/textQuality.ts`.
  - Repairs common UTF-8 text that was decoded as Latin-1, such as `gÃ©nÃ©ration` -> `génération`.
  - Flags unrecoverable replacement-character text without pretending it can be fixed.
  - `ingestSource` now stores `textQualityWarnings` and `textRepairApplied` in source metadata.
  - Research cards now surface encoding issues through `text_quality_issue` warnings and provider provenance.
- Verification:
  - `npm test -- src/server/visualSpecs.test.ts` passed with 3 tests after the expected red/green cycle.
  - `npm test -- src/server/routes.test.ts` passed with 8 tests.
  - `npm test -- src/client/api.test.ts` passed with 3 tests.
  - `npm test -- src/server/textQuality.test.ts` passed with 2 tests after the expected red/green cycle.
  - `npm test -- src/server/services.test.ts` passed with 3 tests after source-ingestion integration.
  - `npm test -- src/server/researchCards.test.ts` passed with 4 tests after text-quality warning propagation.
  - `npm test` passed with 10 test files and 44 tests.
  - `npm run build` passed with the known large-chunk warning.
  - Browser Use tools were still unavailable. Playwright CLI could capture a static screenshot but could not run the needed interactive Canvas navigation without adding a repo dependency, so no new interactive browser smoke was kept.
- Completed the remaining high-level/MAX foundation pass:
  - Extended research cards beyond sources:
    - `passageCards` with citation handles, excerpts, source refs, token estimates, and keywords.
    - `claimCards` with support status, confidence, cited source refs, passage refs, and citation refs.
    - `conceptCards` aggregated from source/passage keywords.
  - `GET /api/projects/:projectId/research-cards` now returns `sourceCards`, `passageCards`, `claimCards`, `conceptCards`, and `coverageCard`.
  - Added deterministic visual specs for:
    - `claim_evidence_matrix` via `GET /api/projects/:projectId/visual-specs/claim-evidence-matrix`.
    - `learning_path` via `GET /api/projects/:projectId/visual-specs/learning-path`.
    - `source_comparison_table` via `GET /api/projects/:projectId/visual-specs/source-comparison`.
    - `source_timeline` via `GET /api/projects/:projectId/visual-specs/source-timeline`.
  - The visual spec registry now covers source coverage, concept map, claim-evidence matrix, learning path, source comparison, and source timeline.
  - Added frontend API contracts for all six visual spec endpoints.
  - Web discovery now returns connector diagnostics for Tavily/Wikipedia/manual fallback paths, not only academic discovery.
  - Artifact generation now builds and stores research-card context in `artifact_versions.prompt_json` and source/card refs in `artifact_versions.source_coverage_json`.
  - Gemini artifact prompts now include a compact research-card summary before raw notebook snippets; local fallback artifacts include a `Research Card Context` section.
- Final high-level pass verification:
  - `npm test -- src/server/researchCards.test.ts` passed with 7 tests.
  - `npm test -- src/server/visualSpecs.test.ts` passed with 7 tests.
  - `npm test -- src/server/routes.test.ts` passed with 9 tests.
  - `npm test -- src/client/api.test.ts` passed with 3 tests.
  - `npm test -- src/server/services.test.ts` passed with 5 tests.
  - `npm test` passed with 10 test files and 54 tests.
  - `npm run build` passed with the known large-chunk warning.

### 2026-05-07

- Completed a medium-level Canvas usability pass on top of the finished visual-spec backend:
  - `CanvasSurface` now fetches all existing visual specs in parallel:
    - source coverage
    - concept map
    - claim evidence matrix
    - learning path
    - source comparison
    - source timeline
  - Expanded the Canvas metrics strip so the board shows claims, path steps, and timeline event counts in addition to concepts, sources, and passages.
  - Added left/right board rails for:
    - warnings and coverage gaps
    - concept-to-source link summaries
  - Added lower detail panels so the Canvas is usable as a work surface instead of only a floating-node preview:
    - claim evidence matrix summary and compact table
    - learning path sequence cards
    - source comparison summary rows
    - source timeline event list
  - Added the supporting CSS for the new Canvas rails, detail panels, status pills, compact tables, and responsive collapse behavior.
- Medium-pass verification:
  - `npm test` passed with 10 test files and 54 tests.
  - `npm run build` passed with the known large-chunk warning.
  - Attempted browser QA after the UI change, but the Browser Use path was unavailable and Playwright-style fallback was blocked by missing runtime/tooling for an interactive Canvas capture in this session.
- Continued the medium-level Canvas pass with cross-panel focus behavior:
  - Added clickable focus states across the Canvas board and detail panels.
  - Claim rows, learning-path steps, source comparison rows, timeline rows, concept-link rows, warning cards, document cards, selection cards, concept cards, and source cards now all drive a shared local focus state.
  - Added board-level source cards so source-oriented interactions have visible targets on the Canvas itself.
  - Added a focus banner and active/dimmed visual treatment so related entities stay readable while unrelated ones fade back.
  - Cleaned the comparison/timeline separators back to ASCII while touching those rows.
- Post-interaction verification:
  - `npm test` passed with 10 test files and 54 tests.
  - `npm run build` passed with the known large-chunk warning.
- Intentionally skipped for a higher-level or higher-effort pass:
  - Smart semantic layout for concept/source nodes and actual drawn edge routing on the Canvas.
  - Heavier judgment-based prioritization of which claims, links, and warnings deserve the most visual emphasis.
  - More advanced multi-view Canvas behavior such as clustering, filtering, or collapsing redundant evidence lanes.
- Resumed high-level Canvas work and implemented the first true relationship renderer:
  - Added a deterministic SVG edge layer inside the Canvas board.
  - Added a project coverage hub node connected to visible source nodes.
  - Drawn Canvas edges now represent coverage-to-source, concept-to-source, and document/selection-to-source relationships.
  - Edge opacity and stroke emphasis now respond to the shared Canvas focus state.
  - Added helper functions for deterministic card centers and curved edge paths.
  - Scoped the Canvas `active`/`dimmed` focus styling to `.canvas-surface` so generic app `.active` states do not accidentally inherit Canvas border/shadow behavior.
- Post-edge-renderer verification:
  - `npm test` passed with 10 test files and 54 tests.
  - `npm run build` passed with the known large-chunk warning.
- Remaining higher-effort Canvas work:
  - Replace the current deterministic positions with a stronger semantic layout algorithm that reduces overlap as source/concept counts grow.
  - Add a fuller focus/filter model for redundant evidence lanes and claim clusters.
  - Run a real browser QA pass once Browser Use or a reliable interactive Playwright runtime is callable again.
- Finished the currently listed high-level tasks:
  - Canvas semantic layout:
    - Replaced the remaining hand-placed Canvas node coordinates with deterministic semantic lanes.
    - Coverage now anchors the top of the board, sources form the evidence spine, concepts sit in an explanation lane, documents/selections/artifacts sit in input/output lanes.
    - Source cards remain visible as anchors in concept and claim emphasis modes so edges do not point at hidden endpoints.
  - Canvas filtering:
    - Added emphasis controls for all, sources, concepts, claims, and warnings.
    - Detail panels and board rails now hide or reveal rows based on the active emphasis mode while preserving the shared focus behavior.
  - Source-quality clustering:
    - Academic dedupe now uses abstract, venue, and year agreement in addition to near-title similarity.
    - Supporting repeat metadata can now mark `near_metadata` redundancy, not only `near_title`.
    - Added regression coverage for metadata-driven duplicate collapse.
  - Obsidian export:
    - Added first-class concept notes under `Concepts/`.
    - Project index now links concept notes.
    - Concept notes include frontmatter, source backlinks, passage refs, source/passage counts, and concept weight.
    - Obsidian vault manifest now includes `conceptCount`.
- Final high-level verification:
  - `npm test` passed with 10 test files and 55 tests.
  - `npm run build` passed with the known large-chunk warning.
- High-level queue status:
  - The listed high-level tasks in this memory file are now complete enough to move back to lower-level implementation, visual QA, and production hardening.
  - Remaining work is not blocked on high-level model judgment; it is mostly browser QA, performance/chunking, responsive polish, and additional connector/import implementation.
- Continued production hardening:
  - Added Vite manual chunking for React, TipTap/ProseMirror editor code, visual graph/PDF code, and lucide icons.
  - Removed the old single large JavaScript bundle shape.
  - First chunking attempt produced Rollup circular chunk warnings from an over-broad catch-all vendor chunk; this was tightened so only known heavy groups are split.
  - Current build emits no large-chunk warning and no circular chunk warning.
- Post-chunking verification:
  - `npm test` passed with 10 test files and 55 tests.
  - `npm run build` passed.

## Immediate Next Build Work

The high-level/MAX architecture pass and follow-up high-level completion pass are complete. Recommended next work:

1. Build visual renderers and UI polish:
   - Tighten Canvas responsive behavior after a real browser QA pass.
   - Add smaller polish interactions such as hover tooltips, keyboard focus cleanup, and clearer empty states.
   - Keep monitoring bundle growth as new visual libraries or PDF/doc tooling enter the frontend.

2. Finish source-quality UI polish:
   - Show provider failure/partial result metadata in more detail, including per-index status.
   - Expand coverage gap summaries beyond provider failure, no results, and low provider diversity.
   - Let users distinguish metadata-only, fetchable, imported, and ready states.

3. Continue source-quality refinement:
   - Add stronger ranking inputs and source type hints.
   - Expand near-duplicate clustering beyond title similarity by adding abstract/venue/year signals.
   - Extend ingestion encoding cleanup with source-level refetch prompts for unrecoverable replacement-character text.

4. Extend Obsidian-style note model:
   - Add note frontmatter fields and graph backlinks.
   - Add first-class concept notes.
   - Add zipped vault export or local folder export status UI.

## Working Notes For Future Sessions

- Keep changes in original `v2`, not the nested repo folder.
- Use TDD for backend behavior changes.
- For UI changes, run `npm test`, `npm run build`, and a browser smoke check when feasible.
- Update this `Memory.md` immediately after meaningful progress, verification, or a user direction change.
- Do not copy `.env`, `.rcc-data`, `node_modules`, `dist`, or local output artifacts into future repos.

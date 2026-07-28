# Research Workbench v2 QA Audit And Completion TODO

Date: 2026-05-07

Scope:
- Code audit of the current `v2` app
- Browser smoke and UI inspection
- Modularity review
- Consolidated completion backlog

Naming convention:
- Research Workbench: user-facing app surface.
- Research Engine: reusable backend/core subsystem.

Verification run during this audit:
- `npm test` -> passed, 10 files / 70 tests
- `npm run build` -> passed
- Browser Use bootstrapped and used against `http://127.0.0.1:4173/`

## Top Issues Found

### P1: Cross-project state leaks in the frontend

- `src/client/App.tsx`
  - `activeDocumentId` is only initialized when empty, so switching projects can leave the previous document selected.
  - Notebook `sourceIds` are only initialized when empty, so source scope can leak from one project into another.
  - These are correctness issues, not just polish.

Impact:
- The reader can show the wrong document or fail after a project switch.
- Notebook chat/report generation can run against stale source selections.

### P1: Source trust metadata is discarded on ingest

- `src/shared/contracts.ts`
  - `ingestSourceSchema` does not accept `trustLabel`.
- `src/server/services.ts`
  - `ingestSource()` recomputes trust from URL only.

Impact:
- Discovery/import pipelines cannot preserve source trust set by upstream discovery.
- Academic results that should land as `primary_source` can be silently downgraded.

### P1: Project bundle export/import is not fully round-trippable

- `src/shared/types.ts`
  - `ProjectBundle` includes `activity`.
- `src/server/services.ts`
  - `exportProjectBundle()` exports `activity`.
  - `importProjectBundle()` does not restore it.

Impact:
- Export/import is lossy even though the bundle type suggests otherwise.
- Audit history and recent-activity context are dropped.

### P2: "All sources" discovery mode is not truly "all"

- `src/server/services.ts`
  - `discoverSources()` returns the first successful provider family instead of merging web + academic results.

Impact:
- "All sources" behaves like a fallback chain, not a combined search.
- Coverage can look thinner than it really is.

### P2: Encoding/text quality is still visibly rough

- Browser inspection showed mojibake in ingested content.
- `src/client/App.tsx` also still contains at least one mojibake separator in Notebook catalog copy.

Impact:
- User trust drops fast when visible text looks corrupted.
- Source credibility judgments become harder.

### P2: App structure is already too monolithic

- `src/client/App.tsx` -> 3172 lines
- `src/server/services.ts` -> 2404 lines

Impact:
- High change risk
- Harder onboarding
- Harder focused testing
- Slower QA and refactors

## Modularity Problems

### Frontend modularization candidates

Break `src/client/App.tsx` into:

- `src/client/app/AppShell.tsx`
- `src/client/app/Header.tsx`
- `src/client/app/LeftRail.tsx`
- `src/client/surfaces/NotebookSurface.tsx`
- `src/client/surfaces/ReaderSurface.tsx`
- `src/client/surfaces/GraphSurface.tsx`
- `src/client/surfaces/OutputsSurface.tsx`
- `src/client/surfaces/AgentsSurface.tsx`
- `src/client/surfaces/EvidenceSurface.tsx`
- `src/client/surfaces/LearningSurface.tsx`
- `src/client/surfaces/CanvasSurface.tsx`
- `src/client/surfaces/SettingsSurface.tsx`
- `src/client/components/SelectionPane.tsx`
- `src/client/components/ArtifactEditor.tsx`
- `src/client/components/ProviderRow.tsx`
- `src/client/components/MarkdownLite.tsx`
- `src/client/hooks/useProjectState.ts`
- `src/client/hooks/useNotice.ts`
- `src/client/utils/export.ts`
- `src/client/utils/text.ts`
- `src/client/utils/agentRuns.ts`

### Backend modularization candidates

Break `src/server/services.ts` into bounded contexts:

- `src/server/services/projects.ts`
- `src/server/services/sources.ts`
- `src/server/services/discovery.ts`
- `src/server/services/ingestion.ts`
- `src/server/services/retrieval.ts`
- `src/server/services/artifacts.ts`
- `src/server/services/evidence.ts`
- `src/server/services/agents.ts`
- `src/server/services/plugins.ts`
- `src/server/services/importExport.ts`
- `src/server/services/activity.ts`
- `src/server/services/providers.ts`
- `src/server/services/graph.ts`

### CSS modularization candidates

Split `src/client/styles.css` into:

- `app-shell.css`
- `notebook.css`
- `reader.css`
- `graph.css`
- `outputs.css`
- `evidence.css`
- `learning.css`
- `canvas.css`
- `settings.css`
- `tokens.css`

## Comprehensive TODO To Finish The Project

This is the execution backlog I would use from here.

### 1. Fix correctness bugs first

- [ ] Reset `activeDocumentId`, `documentPayload`, and selection state when project changes.
- [ ] Reset Notebook `sourceIds`, Notebook chat state, and Notebook editor state when project changes.
- [ ] Add `trustLabel` to source ingestion contract and preserve discovery/import trust labels.
- [ ] Make project bundle import restore `activity` or explicitly remove it from the exported contract.
- [ ] Make `sourceMode = "all"` return merged, deduped academic + web results.
- [ ] Remove mojibake literals from UI strings.
- [ ] Add regression tests for each of the above.

### 2. Finish project lifecycle

- [ ] Implement soft-delete/archive restore semantics cleanly.
- [ ] Expand import/export compatibility notes and tests.
- [ ] Add explicit export/import coverage for archive state and future schema evolution.
- [ ] Add export/import validation report UI.
- [ ] Log export/import events in activity.

### 3. Finish source discovery quality system

- [ ] Move active provider definitions into a true provider registry.
- [ ] Add per-connector provenance to every result.
- [ ] Add per-connector failure details in UI.
- [ ] Merge, rank, and dedupe across academic + web providers consistently.
- [ ] Add richer ranking signals:
  - domain reputation
  - source type
  - repeat support count
  - metadata completeness
  - recency when relevant
- [ ] Add result filters:
  - source type
  - trust label
  - provider
  - metadata-only vs fetchable
  - imported vs not imported
- [ ] Add "why this source was chosen" explanation UI.
- [ ] Add "why similar sources were collapsed" UI.
- [ ] Add "why excluded" UI for catalog sources.
- [ ] Store source-audit records and expose them in-app.
- [ ] Add quality-source registry import/export.
- [ ] Add mocked relevance tests and connector tests.

### 4. Harden ingestion

- [ ] Preserve incoming trust and provenance metadata.
- [ ] Add canonical URL dedupe.
- [ ] Add file-hash dedupe.
- [ ] Add re-ingest / refresh source flow.
- [ ] Store raw input safely for reprocessing.
- [ ] Add extraction quality score and visible warnings.
- [ ] Improve HTML extraction beyond cheerio fallback.
- [ ] Add robust PDF rendering pipeline for page-based highlights.
- [ ] Add DOCX ingestion.
- [ ] Add EPUB ingestion.
- [ ] Add CSV/TSV/XLSX ingestion.
- [ ] Add image/OCR ingestion.
- [ ] Add transcript/audio ingestion.
- [ ] Add ingestion job status/progress model.
- [ ] Add safer fetch policy:
  - redirects
  - size limits
  - content-type validation
  - host safety tests
  - robots/terms-aware crawl rules

### 5. Upgrade retrieval and grounded answers

- [ ] Replace simple embedding placeholder with a real embedding path.
- [ ] Add retrieval config per project.
- [ ] Add answer contract that always carries evidence/citations.
- [ ] Add stored source-chat history.
- [ ] Add answer audit mode.
- [ ] Add retrieval evaluation set.
- [ ] Add better "no evidence found" UX.
- [ ] Add citation quality checks and support warnings.

### 6. Finish artifact system

- [ ] Add reusable artifact templates.
- [ ] Add explicit source coverage panel for artifacts.
- [ ] Add citation rendering inside artifacts.
- [ ] Improve artifact editor ergonomics.
- [ ] Add export formats beyond current basics where needed.
- [ ] Add regenerate / compare / promote-version controls.
- [ ] Add artifact quality checks.
- [ ] Add prompt library.

### 7. Finish evidence and trust workflows

- [ ] Add evidence review workflow setup.
- [ ] Add source screening workflow.
- [ ] Add extraction table / evidence table.
- [ ] Improve claim extraction.
- [ ] Add challenge and rebuttal workflow.
- [ ] Add conflict detection.
- [ ] Add evidence quality indicators.
- [ ] Add evidence export.
- [ ] Add reproducibility trail for evidence review.

### 8. Finish reader and annotation UX

- [ ] Add real reader layout modes.
- [ ] Add exact highlight anchoring.
- [ ] Add note types.
- [ ] Add reader search.
- [ ] Expand source metadata editor to include:
  - authors
  - year
  - venue
  - DOI
  - richer source type data
- [ ] Add "use in synthesis" controls.
- [ ] Add keyboard shortcuts.

### 9. Finish graph features

- [ ] Improve graph data model.
- [ ] Add graph expansion controls.
- [ ] Add graph editing.
- [ ] Add graph filters/search.
- [ ] Add graph export.
- [ ] Add layout persistence.

### 10. Finish learning outputs

- [ ] Improve flashcards.
- [ ] Improve quiz generation.
- [ ] Add fuller study guide structure.
- [ ] Add mind map artifact.
- [ ] Add timeline artifact.

### 11. Finish audio overview

- [ ] Add audio settings UI.
- [ ] Store audio metadata.
- [ ] Add local TTS fallback if feasible.
- [ ] Add better playback UI.

### 12. Finish canvas

- [ ] Persist canvas layouts.
- [ ] Add canvas item creation.
- [ ] Add drag/drop and direct manipulation.
- [ ] Add canvas export into artifacts.
- [ ] Add cluster/filter controls for dense boards.

### 13. Finish agent runs and plugins

- [ ] Define real agent-run semantics.
- [ ] Add actual step execution model.
- [ ] Add plugin manifest validation.
- [ ] Add plugin enable/disable.
- [ ] Add plugin settings UI.

### 14. Finish settings and provider configuration

- [ ] Add provider settings persistence model.
- [ ] Keep secrets entirely out of browser storage in production path.
- [ ] Expand provider probes:
  - embeddings
  - crawl/extraction
  - audio generation
  - failure diagnostics
- [ ] Add model routing.
- [ ] Add capability detection.
- [ ] Add per-feature model assignment.
- [ ] Add provider cost/latency metadata.

### 15. Local model readiness

- [ ] Add local model setup guide.
- [ ] Add local model smoke tests.
- [ ] Add output repair pipeline.
- [ ] Add context budgeting.
- [ ] Add local embeddings path.
- [ ] Add local-only acceptance run.

### 16. UI/UX completion

- [ ] Break `App.tsx` into modules.
- [ ] Split CSS by feature and add tokens.
- [ ] Add responsive QA for all surfaces.
- [ ] Add complete empty states.
- [ ] Add real loading states.
- [ ] Replace transient notice pattern with non-blocking toasts.
- [ ] Replace `window.confirm` / `window.prompt` remnants with proper dialogs.
- [ ] Improve focus states and accessible labeling.
- [ ] Add keyboard navigation for major flows.
- [ ] Add command palette.
- [ ] Add source detail drawer.
- [ ] Add onboarding/demo path.
- [ ] Add UI state persistence where appropriate.

### 17. Testing and QA completion

- [ ] Add regression tests for the audit findings above.
- [ ] Add route/integration tests for newer endpoints.
- [ ] Add frontend smoke tests.
- [ ] Add browser visual QA runs.
- [ ] Add provider mocks/fixtures.
- [ ] Add golden-output tests for artifacts and explanations.
- [ ] Add bad-input regression tests for ingest/discovery/import.
- [ ] Add CI script/workflow.

### 18. Performance and scale

- [ ] Set performance budgets.
- [ ] Add bundle/chunk budget checks.
- [ ] Add pagination/virtualization for large surfaces.
- [ ] Continue shrinking heavy visual/editor bundles.
- [ ] Add background job queue for long operations.

### 19. Security, privacy, and compliance

- [ ] Write privacy model document.
- [ ] Write provider egress controls policy.
- [ ] Write secret handling policy.
- [ ] Harden file upload handling.
- [ ] Add robots/terms checks for crawl/search sources.
- [ ] Add citation/legal disclaimer language.
- [ ] Review dependency licenses.
- [ ] Add network safety tests.

### 20. Packaging and distribution

- [ ] Decide packaging path.
- [ ] Add production start script.
- [ ] Add installer or launch script.
- [ ] Add configurable data location.
- [ ] Add update instructions.
- [ ] Add troubleshooting guide.
- [ ] Add release checklist.
- [ ] Add user documentation.
- [ ] Add sample/demo projects.

## Recommended Execution Order

1. Fix the four audit findings first.
2. Split `App.tsx` and `services.ts` before adding many more features.
3. Finish discovery quality + ingestion hardening together.
4. Upgrade retrieval contract and artifact quality together.
5. Do a full browser QA pass after modularization.
6. Then finish secondary surfaces: graph, learning, canvas, agents, packaging.

## Definition Of "Complete Enough To Ship A Serious Beta"

- No cross-project state leakage
- No lossy export/import surprises
- Discovery can justify and dedupe its results
- Ingestion supports the primary source types reliably
- Source-grounded answers always show evidence quality clearly
- Reader/Notebook/Outputs/Evidence/Settings all have browser-verified responsive QA
- Provider behavior, egress, and local fallbacks are documented
- The app can be run, backed up, restored, and upgraded without hand-holding

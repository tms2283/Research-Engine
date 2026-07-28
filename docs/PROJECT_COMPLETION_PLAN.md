# Research Command Center 2.0 Completion Plan

Date: 2026-05-03

This document is the project handoff and remaining-work checklist for finishing the standalone Research Command Center 2.0 app in `L:\Website\DATABASE\schmoco-research-engine\v2`.

It assumes the current app already has:

- Local SQLite project/source/document storage.
- URL, text, Markdown, and PDF text ingestion.
- Notebook surface with source discovery, academic-only mode, selective import, source scoping, source chat, report generation, audio overview script generation, and quality source catalog UI.
- Reader with passage display and text-selection capture.
- Selection Intelligence panel with depth explanations, related passages, graph context, citations, debate points, and actions.
- Artifact generation, artifact versions, basic export bundle, claim/citation records, evidence board, graph APIs, tasks, markups, agent-run traces, plugin registry skeleton, learning outputs, canvas view, and provider settings.
- Active academic discovery connectors for Crossref, arXiv, Europe PMC, PubMed, ClinicalTrials.gov, PLOS, Semantic Scholar, DOAJ, NASA NTRS, Internet Archive, and Open Library.

The goal is to turn the current prototype into a complete, reliable, local-first research workbench.

## Audit Notes Added 2026-05-03

This plan was reviewed after the first draft. The original draft covered the main product surfaces well, but it was missing several finish-critical tracks:

- Architecture boundaries and API contract governance.
- Schema migration rules and data compatibility policy.
- Security, privacy, robots.txt, and terms-of-use compliance.
- Local-model configuration, model evaluation, and citation-quality benchmarks.
- Quality-source audit artifacts that a local model can produce systematically.
- Release gates, performance budgets, and acceptance criteria.

Those missing tracks are now included below. Treat them as required work, not optional polish.

## Model And Thinking Allocation Notes

These notes are for coding-agent execution of this plan, not for the app's runtime provider choices. The app should still support local-first and user-configured providers as described elsewhere.

Use `GPT-5.5` with max thinking only where a wrong decision would create expensive rework, data loss risk, weak citation trust, privacy/security exposure, or a brittle architecture boundary. In this plan, that means:

- Cross-slice architecture decisions: bounded contexts, migration policy, export/import compatibility, provider capability contracts, and API versioning.
- Security/privacy design and review: provider egress controls, SSRF/network safety, file upload handling, robots.txt/terms behavior, secret handling, and compliance posture.
- Retrieval/citation/evidence correctness: citation-first answer contracts, unsupported-claim refusal behavior, retrieval evaluation design, claim challenge logic, conflict detection, and artifact quality gates.
- Local-model acceptance criteria: deciding what quality bar is required for local-only workflows, structured-output repair, embedding model compatibility, and no-egress verification.
- Final release gate review: packaging decision, data upgrade safety, performance budgets, and whether all Definition of Done requirements are truly satisfied.

Use a different model/thinking level without degrading app quality for implementation work once the design is settled:

- `GPT-5.4` or `GPT-5.3 Codex` with high thinking: feature implementation, focused refactors, route/service work, UI module splits, provider adapters, and nontrivial test creation.
- `GPT-5.4` or `GPT-5.3 Codex` with medium thinking: ordinary bug fixes, wiring typed contracts through existing patterns, docs, export format work, and browser QA follow-up fixes.
- `GPT-5.4 Mini` with low/medium thinking: mechanical edits, fixture generation, repetitive normalizer tests, checklist updates, changelog notes, formatting, and low-risk documentation.

Escalate back to `GPT-5.5` with max thinking if implementation uncovers unclear ownership boundaries, schema compatibility questions, a security/privacy ambiguity, evidence-quality ambiguity, or conflicting product requirements.

Status note added 2026-05-05: the first max-thinking pass was applied to Slice 1. The Slice 1 spec and implementation plan now include current-state reconciliation notes for the existing `db/schema.ts` and `db/test-harness.ts` files, duplicate schema ownership, migration safety, and directory-index resolution risk. Cross-slice max-thinking decisions for source audits, security/egress, import/export, retrieval/citations, evidence semantics, and release gates are captured in `docs/superpowers/specs/2026-05-05-max-intelligence-decision-log.md`.

## Product Finish Definition

The project is complete when a user can:

1. Create, rename, archive, restore, export, import, and delete research projects.
2. Discover sources from configurable quality indexes.
3. Add URLs, files, notes, pasted text, and discovered records to a project.
4. Ingest sources safely and reliably, with retry/error state and readable extracted content.
5. Read sources, capture exact passages, attach notes/highlights, and maintain source scope.
6. Ask grounded questions and receive citation-backed answers with explicit uncertainty.
7. Generate editable artifacts with source coverage, artifact versions, citations, and exports.
8. Extract and review claims, evidence, weak support, conflicting support, and gaps.
9. Explore a useful graph of sources, claims, concepts, selections, artifacts, tasks, and notes.
10. Create learning outputs: flashcards, quiz, study guide, timeline, mind map, briefing, FAQ, and audio script/audio.
11. Monitor topics for new sources and convert alerts into a reading queue.
12. Use the app locally without cloud services, while optionally configuring cloud providers.
13. Run tests/build/browser QA with documented commands.
14. Package or deploy the app in a repeatable way.
15. Inspect provider behavior, source provenance, model prompts, retrieval inputs, and generated-output evidence trails.
16. Run a local-model-only workflow with documented model, embedding, crawl, extraction, and TTS settings.
17. Know what data leaves the machine for every enabled provider.
18. Upgrade the app without corrupting or orphaning existing project data.

## Remaining Work By Priority

### P0: Stabilize The Foundation

- [ ] Add project update endpoints.
  - Rename project.
  - Update description.
  - Change default depth.
  - Change autonomy level.
  - Archive/unarchive.
  - Delete with confirmation.
  - Status 2026-05-06: rename, description, default depth, autonomy level, hard delete endpoint, and Settings UI controls are implemented. Archive/unarchive and soft-restore behavior remain open.
- [ ] Add project import endpoint.
  - Accept exported JSON bundle.
  - Validate schema/version.
  - Recreate project, sources, documents, passages, selections, claims, artifacts, graph nodes, graph edges, tasks, markups, and plugin state.
  - Preserve original IDs only when safe; otherwise map old IDs to new IDs.
  - Status 2026-05-06: endpoint and Settings JSON import are implemented for the current `ProjectBundle` fields with safe ID remapping. Notes, agent runs/steps, and global plugin install records now round-trip. Future soft-delete/archive state still needs export-contract expansion.
- [ ] Add database migrations.
  - Current `db.ts` initializes tables, but long-term changes need migration versioning.
  - Create a `schema_migrations` table.
  - Add idempotent migrations for new tables and columns.
- [ ] Add backup/restore commands.
  - Export `.rcc-data` safely.
  - Restore from backup.
  - Verify backup integrity.
  - Status 2026-05-06: implemented `npm run data:backup` and `npm run data:restore -- <backup-directory>`. Backup verifies the copied directory; restore validates source and creates a pre-restore safety backup before replacing `.rcc-data`.
- [ ] Add structured error responses.
  - Replace generic thrown errors with endpoint-safe error objects.
  - Include `code`, `message`, `details`, and retryability.
  - Status 2026-05-06: implemented for API routes with Zod validation details, not-found mapping, unsupported-version mapping, and frontend structured-error parsing.
- [ ] Add API request logging.
  - Timestamp.
  - Route.
  - Duration.
  - Status.
  - Redacted request metadata.
  - Status 2026-05-06: implemented lightweight API route logging with method, redacted route path, status, and duration. Timestamp is provided by the process logger/terminal; richer log sinks remain open.
- [ ] Add app-level health diagnostics.
  - API health.
  - Database path.
  - Provider configuration.
  - Writable data directory.
  - Ingestion dependencies.
  - Status 2026-05-06: implemented in `/api/health` with app/schema versions, data/db paths, data/files writability checks, provider status, and ingestion dependency flags.
- [ ] Add a formal app version and data schema version.
  - Store app version in package metadata and health output.
  - Store schema version in SQLite.
  - Include schema version in every project export.
  - Refuse unsafe imports from unknown future schema versions.
  - Status 2026-05-06: implemented through `APP_VERSION`, SQLite `schema_migrations`, health output, project export schema metadata, and future-schema import refusal.
- [ ] Add project-level activity/audit log.
  - Project created.
  - Source added/re-ingested/deleted.
  - Artifact generated/edited/exported.
  - Provider call made.
  - Quality source added/changed.
  - Claim status changed.
- [ ] Add soft-delete and restore where possible.
  - Projects.
  - Sources.
  - Artifacts.
  - Notes/markups.
  - Tasks.
  - Keep hard delete as explicit permanent-delete action.

### P0: Architecture And Contracts

- [ ] Split backend modules by bounded context.
  - `projects`
  - `sources`
  - `discovery`
  - `ingestion`
  - `retrieval`
  - `artifacts`
  - `evidence`
  - `graph`
  - `providers`
  - `exports`
  - `settings`
- [ ] Split `src/server/services.ts`.
  - It currently contains too many responsibilities.
  - Move related row mappers, service functions, and provider code into focused files.
  - Keep route handlers thin.
- [ ] Add route contract tests.
  - Every API route should have a success test and at least one validation/error test.
  - Contract tests should use the shared Zod schemas.
- [ ] Version API responses that may be exported or used by plugins.
  - Project bundle.
  - Discovery result.
  - Artifact version.
  - Quality source registry.
  - Provider status.
- [ ] Add stable internal IDs for source providers.
  - Never rename provider IDs casually.
  - If a source name changes, keep old IDs with aliases.
- [ ] Add a machine-readable capability registry.
  - Discovery providers.
  - Extraction providers.
  - Embedding providers.
  - Generation providers.
  - TTS providers.
  - Export providers.
- [ ] Add a developer architecture document.
  - Data model.
  - Provider interface.
  - Ingestion flow.
  - Retrieval flow.
  - Artifact generation flow.
  - Source-quality flow.

### P0: Security, Privacy, And Compliance

- [ ] Add a privacy model document.
  - What data is stored locally.
  - What data can be sent to providers.
  - Which features work offline.
  - Which features require external services.
- [ ] Add provider egress controls.
  - Project-level setting: local only, ask each time, allow configured providers.
  - Per-action confirmation when sending source text to a cloud model.
  - Redaction option for sensitive source content.
- [ ] Add secret handling policy.
  - Prefer `.env` for local single-user mode.
  - Never store provider secrets in exported project bundles.
  - Redact secrets in logs and provider status output.
- [ ] Harden file upload handling.
  - File size limit.
  - Extension allowlist.
  - MIME sniffing.
  - Store under controlled data directory only.
  - Avoid executing or opening uploaded files with shell commands.
- [ ] Add robots.txt and terms-of-use checks for crawl/site-search sources.
  - Store source-level crawl policy.
  - Respect disallow rules by default.
  - Add rate limits per domain.
  - Document manual override if user chooses to crawl anyway.
- [ ] Add citation/legal disclaimer language.
  - Research assistant, not legal/medical/financial advice.
  - Citation trail may be incomplete.
  - User must verify high-stakes outputs.
- [ ] Add license/compliance review for dependencies.
  - Runtime dependencies.
  - Optional provider SDKs.
  - Export libraries.
  - OCR/TTS libraries.
- [ ] Add network safety tests.
  - Block localhost/private IP URL ingestion by default.
  - Block file URLs from remote source ingestion.
  - Enforce redirect and timeout limits.
  - Verify large-response rejection.

### P0: Source Discovery And Quality Source System

- [ ] Add source-index selection to the discovery UI.
  - Let users choose all active connectors or specific sources.
  - Group by category.
  - Show query status: active connector, adapter ready, site search, metadata enrichment, catalog only.
  - Persist user defaults per project.
- [ ] Add backend schema for selected source IDs.
  - Extend `discoverSourcesSchema` with optional `sourceIds`.
  - Validate IDs against the active connector catalog.
  - If omitted, use default active academic connectors for academic mode.
- [ ] Split active discovery providers into a registry.
  - Move provider metadata and provider function into a consistent structure.
  - Shape:
    - `source`
    - `fetch(query, limit)`
    - `normalize(payload)`
    - `defaultLimit`
    - `timeoutMs`
    - `rateLimit`
    - `enabledByDefault`
    - `crawlPolicy`
    - `qualityTier`
    - `resultTypeHints`
- [ ] Add connector-level failure reporting.
  - Current discovery uses `Promise.allSettled` and silently drops failed providers.
  - Return partial result metadata:
    - Provider succeeded.
    - Provider failed.
    - Timeout.
    - Rate-limited.
    - Empty result.
- [ ] Add discovery result provenance.
  - Include `sourceId`, `sourceName`, `queryUsed`, `retrievedAt`, `providerScore`, and `dedupeKey` in API output.
  - Keep display payload concise but preserve metadata for import.
- [ ] Improve result ranking.
  - Current interleaving gives provider diversity.
  - Add scoring inputs:
    - Exact title/query match.
    - DOI or stable ID present.
    - Abstract/description present.
    - Full text available.
    - Recent year when relevant.
    - Source authority tier.
    - Duplicate penalty.
- [ ] Add result filters.
  - Year range.
  - Has DOI.
  - Has full text.
  - Source category.
  - Result type: article, book, trial, report, dataset, law, patent, primary source.
- [ ] Add "explain why this source is high quality".
  - Use catalog metadata plus source-specific evidence.
  - Avoid model-only quality claims.
- [ ] Add "why excluded" view.
  - Show sources excluded because API keys or manual setup are required.
  - Allow user to enable manually if they add credentials later.
- [ ] Store quality-source audit records.
  - Candidate URL.
  - Evaluated date.
  - Evaluator: human, model, script.
  - Quality tier.
  - Query status.
  - Manual setup determination.
  - Probe result.
  - Adapter recommendation.
  - Terms/robots notes.
- [ ] Add quality-source registry import/export.
  - Export built-in and user-added sources.
  - Import a reviewed candidate list.
  - Validate no duplicate IDs/domains.
  - Show conflicts before applying.
- [ ] Add source-provider relevance tests.
  - Fixed test queries.
  - Expected provider participation.
  - Minimum metadata fields.
  - Dedupe behavior.
  - No empty-title results.

### P0: Ingestion Hardening

- [ ] Harden URL fetching.
  - SSRF protection.
  - Block private IP ranges by default.
  - Redirect limit.
  - Content length limit.
  - Content type allowlist.
  - Timeout and retry policy.
  - User-agent policy.
- [ ] Add robust HTML extraction.
  - Use Readability-style extraction.
  - Extract title, byline, site name, published date, canonical URL, language, and main text.
  - Preserve selected metadata in source metadata JSON.
  - Keep Cheerio fallback for simple pages.
- [ ] Add PDF page rendering and coordinate-stable highlights.
  - Current PDF text extraction works.
  - Add PDF viewer.
  - Store page number and coordinate anchors for highlights.
  - Preserve text offsets where possible.
- [ ] Add DOCX ingestion.
  - Extract headings, paragraphs, tables, comments if available.
  - Preserve source kind as `docx`.
- [ ] Add EPUB ingestion.
  - Extract chapter structure.
  - Preserve table of contents.
- [ ] Add CSV/TSV/XLSX ingestion.
  - Treat as structured sources.
  - Generate table summaries and schema metadata.
- [x] Add image/OCR ingestion.
  - Accept images.
  - Extract text via OCR when configured.
  - Store image metadata.
- [ ] Add transcript/audio ingestion.
  - Accept transcript text.
  - Optional local/cloud speech-to-text.
- [ ] Add ingestion job state.
  - Queued.
  - Fetching.
  - Extracting.
  - Chunking.
  - Summarizing.
  - Embedding.
  - Ready.
  - Failed.
  - Retryable.
- [ ] Add source re-ingestion.
  - Re-fetch source.
  - Compare old/new content.
  - Preserve existing notes/highlights where anchors still match.
- [ ] Add canonical URL dedupe.
  - Normalize DOI URLs.
  - Normalize arXiv URLs.
  - Normalize trailing slashes and tracking params.
  - Use canonical tags for web pages.
- [ ] Add file hash dedupe.
  - Compute SHA-256 for uploaded files.
  - Warn before duplicate imports.
- [ ] Store original raw input safely.
  - Preserve uploaded file path or text snapshot.
  - Preserve fetched URL response metadata.
  - Do not overwrite raw input on re-ingest without versioning.
- [ ] Add extraction quality scoring.
  - Word count.
  - Boilerplate ratio.
  - Link density.
  - Language detected.
  - Main-content confidence.
  - Warning when extraction looks bad.
- [ ] Add source type classifier.
  - Article.
  - Paper.
  - Book.
  - Dataset.
  - Legal text.
  - Trial.
  - Report.
  - Audio/video transcript.
  - User note.

### P0: Retrieval And Grounded Answers

- [ ] Replace simple keyword scoring with embeddings.
  - Support local embeddings first if possible.
  - Support OpenAI-compatible embeddings optionally.
  - Store vector metadata by passage.
- [ ] Add retrieval configuration.
  - Top K.
  - Source scope.
  - Recency bias.
  - Trust/source filters.
  - Passage length.
- [ ] Add citation-first answer contract.
  - Every answer should include citations to source passages.
  - If evidence is missing, answer "not found in current sources".
  - Separate evidence, inference, and uncertainty.
- [ ] Store chat history.
  - Chat threads.
  - Messages.
  - Source scope used.
  - Retrieval results used.
  - Model metadata.
- [ ] Add chat export.
  - Markdown.
  - JSON.
  - Citation table.
- [ ] Add "answer audit" mode.
  - Show retrieved passages.
  - Show why each passage was selected.
  - Show unsupported statements.
- [ ] Add retrieval evaluation set.
  - Seed at least 10 small local projects with known answerable/unanswerable questions.
  - Check top retrieved passage contains expected evidence.
  - Check model answers refuse unsupported questions.
  - Check citations point to the correct passage.
- [ ] Add citation quality checks.
  - Every generated factual paragraph has at least one citation when sources are available.
  - Citations reference existing passage IDs.
  - Cited passages contain lexical or semantic support for the claim.
- [ ] Add "no evidence found" UX.
  - Show searched sources.
  - Show suggested next source queries.
  - Let user broaden source scope.

### P0: Artifact System

- [ ] Add artifact templates.
  - Summary.
  - Briefing.
  - FAQ.
  - Timeline.
  - Comparison.
  - Study guide.
  - Flashcards.
  - Quiz.
  - Mind map.
  - Claim-evidence tree.
  - Deep research report.
  - Audio script.
- [ ] Add artifact source coverage.
  - Store source IDs used.
  - Store passage IDs cited.
  - Store excluded source IDs and why they were not used.
- [ ] Add artifact citation rendering.
  - Inline citations.
  - Footnotes.
  - Source bibliography.
- [ ] Improve artifact editor.
  - Save edits.
  - Create new version on edit.
  - Compare versions.
  - Restore old version.
  - Add comments/markups on artifact sections.
- [ ] Add artifact export formats.
  - Markdown.
  - HTML.
  - TXT.
  - JSON.
  - DOCX.
  - PDF.
  - CSV for tables.
- [ ] Add artifact regeneration controls.
  - Same prompt, same sources.
  - New prompt, same sources.
  - Same prompt, new source scope.
  - Tone/detail controls.
- [ ] Add artifact quality checks.
  - Missing citations.
  - Unsupported claims.
  - Too few sources used.
  - Source over-reliance.
  - Stale source warning.
  - Empty or malformed output.
- [ ] Add prompt library.
  - Store prompt templates for every artifact type.
  - Version prompt templates.
  - Record template version in artifact metadata.
  - Allow local overrides.

### P0: Evidence Board And Trust

- [ ] Add evidence review setup.
  - Research question.
  - Inclusion criteria.
  - Exclusion criteria.
  - Required extraction fields.
  - Review type: academic, policy, product, legal, health, technical.
- [ ] Add source screening workflow.
  - Unscreened.
  - Included.
  - Excluded.
  - Maybe.
  - Exclusion reason.
- [ ] Add extraction table.
  - Rows: source or study.
  - Columns: user-defined extraction fields.
  - Support manual edits.
  - Support AI-assisted extraction with citations.
- [ ] Add claim extraction.
  - Extract candidate claims from artifacts and source passages.
  - Link each claim to supporting passages.
  - Store confidence and support status.
- [ ] Add challenge workflow.
  - User can challenge a claim.
  - System searches current source scope for support/refutation.
  - Claim status updates with evidence trail.
- [ ] Add conflict detection.
  - Identify claims that appear to contradict each other.
  - Show both evidence sets.
- [ ] Add evidence quality indicators.
  - Primary vs secondary source.
  - Peer-reviewed vs preprint vs report vs opinion.
  - Sample size or study type when available.
  - Date/recency.
  - Full text available.
- [ ] Add evidence export.
  - Review protocol.
  - Included/excluded source table.
  - Extraction table.
  - Claims and support.
  - Synthesis.
- [ ] Add evidence review reproducibility.
  - Store search queries used.
  - Store source providers used.
  - Store inclusion/exclusion criteria snapshots.
  - Store extraction-field definitions.
  - Store model/provider metadata for AI-assisted extraction.
- [ ] Add inter-rater/manual review support later.
  - Human reviewer.
  - Review decision timestamp.
  - Conflict between reviewers.
  - Resolution note.

### P1: Reader And Annotation Experience

- [ ] Add proper reader layout modes.
  - Source text.
  - Metadata.
  - Highlights.
  - Notes.
  - Citations.
  - Claims.
  - Related passages.
- [ ] Add exact text highlighting.
  - Persist char offsets.
  - Re-anchor after source re-ingestion where possible.
- [ ] Add note types.
  - Note.
  - Highlight.
  - Question.
  - Counterpoint.
  - Citation.
  - Task.
- [ ] Add reader search.
  - Search within current source.
  - Search across project.
  - Filter by source kind.
- [ ] Add source metadata editor.
  - Title.
  - Authors.
  - Year.
  - Venue.
  - DOI.
  - URL.
  - Source type.
  - Trust label.
  - Status 2026-05-06: partial source metadata management is implemented. API supports title, URL, trust label, summary, and metadata patching; notebook UI exposes rename/delete controls. Rich author/year/venue/DOI editing remains open.
- [ ] Add "use in synthesis" controls.
  - Include/exclude source from default scope.
  - Include/exclude selected passages.
- [ ] Add reader keyboard shortcuts.
  - Search.
  - Highlight.
  - Note.
  - Ask about selection.
  - Add to evidence.

### P1: Knowledge Graph

- [ ] Improve graph data model.
  - Distinguish project, source, document, passage, selection, note, claim, artifact, task, concept, entity.
  - Store edge provenance.
  - Store confidence.
- [ ] Add graph expansion.
  - Expand around a source.
  - Expand around a claim.
  - Expand around a concept.
  - Suggest missing sources.
- [ ] Add graph editing.
  - Rename node.
  - Merge duplicate nodes.
  - Delete node.
  - Add manual edge.
  - Change edge type.
- [ ] Add graph filters.
  - Node kind.
  - Edge kind.
  - Confidence.
  - Source scope.
  - Current selection neighborhood.
- [ ] Add graph search.
  - Search nodes.
  - Jump to source/reader/artifact.
- [ ] Add graph export.
  - JSON.
  - GraphML.
  - Mermaid.
  - PNG/SVG screenshot.
- [ ] Add graph layout persistence.
  - Store node positions.
  - Restore per project.

### P1: Reading Queue And Topic Monitor

- [ ] Add reading queue table.
  - Project ID.
  - Source candidate metadata.
  - Status: queued, reading, done, dismissed.
  - Priority.
  - Reason added.
  - Linked graph node/task/monitor.
- [ ] Add UI for reading queue.
  - Queue list.
  - Add source to queue.
  - Import queued source.
  - Dismiss source.
- [ ] Add topic monitor model.
  - Query.
  - Source IDs.
  - Frequency.
  - Last run.
  - Enabled.
- [ ] Add monitor run service.
  - Run configured source discovery.
  - Dedupe against existing sources and previous alerts.
  - Store alerts.
- [ ] Add monitor UI.
  - Create monitor from current query.
  - Run now.
  - Review alerts.
  - Convert alert to source or reading queue item.
- [ ] Add automation later.
  - Desktop/local scheduled run.
  - Server cron run.
  - Manual-only fallback.

### P1: Learning Outputs

- [ ] Improve flashcards.
  - Structured card JSON.
  - Front/back.
  - Cloze support.
  - Source citation.
  - Difficulty.
  - Export to Anki CSV/APKG if feasible.
- [ ] Improve quiz.
  - Multiple choice.
  - Short answer.
  - Answer key.
  - Citation per answer.
- [ ] Add study guide sections.
  - Key ideas.
  - Terms.
  - Misconceptions.
  - Practice questions.
  - Source trail.
- [ ] Add mind map artifact.
  - Generate editable Mermaid.
  - Render preview.
  - Export Markdown/SVG.
- [ ] Add timeline artifact.
  - Extract dated events.
  - Show source citations.
  - Export CSV/Markdown.

### P1: Audio Overview

- [ ] Add audio overview settings.
  - Length.
  - Tone.
  - Number of hosts.
  - Include caveats.
  - Include source names.
- [ ] Store audio metadata.
  - Script artifact ID.
  - Audio file path.
  - Provider.
  - Voice IDs.
  - Duration.
- [ ] Add local TTS option if feasible.
  - Keep ElevenLabs optional.
  - Support script generation without TTS.
- [ ] Add playback UI.
  - Play/pause.
  - Seek.
  - Download MP3.
  - View script.

### P1: Canvas

- [ ] Make canvas persistent.
  - Store canvas items.
  - Store positions.
  - Store edges/links.
- [ ] Add canvas item creation.
  - Source card.
  - Passage card.
  - Claim card.
  - Note card.
  - Artifact card.
  - Free text.
- [ ] Add drag/drop.
  - Move items.
  - Resize items.
  - Connect items.
- [ ] Add canvas to artifact export.
  - Export JSON.
  - Export image.

### P1: Agent Runs And Plugins

- [ ] Define agent-run meaning.
  - Current app has a trace skeleton.
  - Decide whether agent runs are task plans, research workflows, or automation logs.
- [ ] Add real agent step execution.
  - Discover.
  - Ingest.
  - Search.
  - Extract claims.
  - Generate artifact.
  - Ask for user approval when needed.
- [ ] Add plugin manifest validation.
  - Name.
  - Version.
  - Capabilities.
  - Required settings.
  - Local/remote status.
- [ ] Add plugin enable/disable.
  - Installed.
  - Enabled.
  - Disabled.
  - Failed.
- [ ] Add plugin settings UI.
  - Provider keys.
  - Endpoint URLs.
  - Models.
  - Rate limits.

### P1: Settings And Provider Configuration

- [ ] Add provider settings persistence.
  - OpenAI-compatible chat endpoint.
  - OpenAI-compatible embedding endpoint.
  - Gemini.
  - Local model.
  - Tavily or search provider.
  - Firecrawl or crawl provider.
  - ElevenLabs.
- [ ] Keep secrets out of browser local storage for production.
  - Use `.env` for local-only.
  - Use server-side encrypted storage later if needed.
- [ ] Add provider test buttons.
  - Test chat.
  - Test embeddings.
  - Test search.
  - Test crawl/extraction.
  - Test TTS.
- [ ] Add model routing.
  - Cheap model for extraction.
  - Strong model for synthesis.
  - Local model fallback.
  - Embedding model.
- [ ] Add model capability detection.
  - Chat/completion support.
  - JSON/structured output support.
  - Context window.
  - Embedding dimensions.
  - Vision support.
  - Audio support.
- [ ] Add per-feature model assignment.
  - Source summarization.
  - Extraction table fill.
  - Claim extraction.
  - Chat.
  - Deep report.
  - Flashcards.
  - Audio script.
- [ ] Add provider cost/latency metadata.
  - Local/free.
  - Cloud/free tier.
  - Cloud/paid.
  - Unknown.
  - Show warning before large cloud runs.

### P1: Local Model Readiness

- [ ] Add a local model guide.
  - Recommended local chat model sizes.
  - Recommended embedding models.
  - Expected RAM/VRAM.
  - Example OpenAI-compatible local endpoints.
  - Known limitations for small models.
- [ ] Add local model smoke tests.
  - Can answer a trivial prompt.
  - Can produce valid JSON for a small schema.
  - Can summarize one passage.
  - Can refuse when evidence is missing.
- [ ] Add model output repair pipeline.
  - Parse structured output.
  - Retry once with validation errors.
  - Fall back to deterministic local output if unavailable.
  - Store validation failures for debugging.
- [ ] Add context budgeting.
  - Count approximate tokens for passages.
  - Reserve response budget.
  - Truncate by source diversity and relevance.
  - Warn when source scope is too large.
- [ ] Add local embeddings path.
  - Store embedding model ID.
  - Store embedding dimensions.
  - Detect dimension mismatch.
  - Re-embed when model changes.
- [ ] Add a "local-only acceptance run".
  - Disable external providers.
  - Ingest local text/PDF.
  - Ask grounded question.
  - Generate summary.
  - Export project.
  - Confirm no provider egress occurred.

### P1: UI/UX Completion

- [ ] Break `src/client/App.tsx` into feature modules.
  - `components/Header.tsx`
  - `components/LeftRail.tsx`
  - `features/notebook/NotebookSurface.tsx`
  - `features/reader/ReaderSurface.tsx`
  - `features/evidence/EvidenceSurface.tsx`
  - `features/graph/GraphSurface.tsx`
  - `features/outputs/OutputsSurface.tsx`
  - `features/learning/LearningSurface.tsx`
  - `features/canvas/CanvasSurface.tsx`
  - `features/settings/SettingsSurface.tsx`
- [ ] Split CSS by feature or introduce design tokens.
- [ ] Add responsive QA for all surfaces.
  - Desktop.
  - Tablet.
  - Mobile.
- [ ] Add empty states.
  - No project.
  - No sources.
  - No document selected.
  - No evidence.
  - No graph nodes.
  - No artifacts.
- [ ] Add loading states.
  - Discovery.
  - Ingestion.
  - Chat.
  - Artifact generation.
  - Graph loading.
  - Export.
- [ ] Add non-blocking toasts.
  - Success.
  - Warning.
  - Error.
- [ ] Add confirmation dialogs.
  - Delete project.
  - Delete source.
  - Delete artifact.
  - Re-ingest source.
- [ ] Add accessible labels and focus states.
- [ ] Add keyboard navigation for major workflows.
- [ ] Add command palette.
  - Open project.
  - Add source.
  - Search project.
  - Generate artifact.
  - Open settings.
  - Run source discovery.
- [ ] Add source-detail drawer.
  - Metadata.
  - Ingestion status.
  - Quality note.
  - Provider provenance.
  - Actions: open, re-ingest, exclude, delete.
- [ ] Add onboarding/demo path.
  - Explain local-first mode.
  - Create demo project.
  - Add sample source.
  - Show next-step checklist.
- [ ] Add UI persistence.
  - Last active project.
  - Last surface.
  - Source scope.
  - Collapsed panels.
  - Reader display options.

### P1: Testing And QA

- [ ] Add unit tests for every source normalizer.
- [ ] Add service tests for:
  - Project CRUD.
  - Source ingestion.
  - Hybrid search.
  - Artifact generation fallback.
  - Claim update.
  - Markup creation.
  - Export/import.
- [ ] Add API integration tests.
  - Health.
  - Project create/list/get.
  - Discover.
  - Ingest text.
  - Ask chat.
  - Generate artifact.
  - Export bundle.
- [ ] Add frontend smoke tests.
  - Load app.
  - Create project.
  - Add text source.
  - Open reader.
  - Capture selection.
  - Generate artifact.
- [ ] Add browser visual QA.
  - Notebook.
  - Reader.
  - Evidence.
  - Graph.
  - Outputs.
  - Settings.
- [ ] Add CI script.
  - `npm test`
  - `npm run build`
  - Optional Playwright smoke.
- [ ] Add provider mock fixtures.
  - Crossref.
  - arXiv.
  - PubMed.
  - DOAJ.
  - NASA NTRS.
  - Internet Archive.
  - Open Library.
  - Firecrawl if added.
- [ ] Add golden-output tests.
  - Artifact template structure.
  - Citation rendering.
  - Export bundle shape.
  - Quality-source audit JSON.
- [ ] Add regression tests for known bad cases.
  - Empty discovery result title.
  - Duplicate DOI from multiple providers.
  - Bad URL ingestion.
  - Unsupported file type.
  - Missing provider key.
  - Malformed model JSON.

### P1: Performance And Scale

- [ ] Set performance budgets.
  - App first load target.
  - API health response target.
  - Discovery response target with partial provider failures.
  - Ingestion time expectations by file size.
  - Search response target by project size.
- [ ] Add chunking performance tests.
  - Very small documents.
  - Very large documents.
  - Many documents in one project.
  - Mixed source kinds.
- [ ] Add pagination/virtualization.
  - Sources list.
  - Passages.
  - Artifacts.
  - Claims.
  - Discovery results.
- [ ] Reduce frontend bundle size.
  - Current build warns about a large chunk.
  - Split heavy graph/editor/PDF modules with dynamic imports.
  - Verify lazy-loaded surfaces still work.
- [ ] Add background job queue.
  - Ingestion.
  - Embedding.
  - Artifact generation.
  - Topic monitor.
  - Export.
  - Audio generation.

### P2: Packaging And Distribution

- [ ] Decide packaging path.
  - Local web app only.
  - Electron desktop wrapper.
  - PWA.
  - Docker image.
- [ ] Add production start script.
  - Build frontend.
  - Serve static assets.
  - Start API.
- [ ] Add installer or run script.
  - Windows PowerShell start script.
  - Checks Node version.
  - Installs dependencies if needed.
  - Opens browser.
- [ ] Add data-location setting.
  - Default `.rcc-data`.
  - Custom path.
  - Backup path.
- [ ] Add update instructions.
- [ ] Add troubleshooting guide.
- [ ] Add release checklist.
  - Clean install works.
  - Existing data upgrade works.
  - Local-only acceptance run works.
  - Optional provider run works.
  - Export/import round trip works.
  - Browser smoke test works.
- [ ] Add user documentation.
  - Quick start.
  - Source discovery.
  - Local models.
  - Cloud providers.
  - Quality source catalog.
  - Evidence board.
  - Export/import.
  - Privacy model.
- [ ] Add sample projects.
  - Small academic topic.
  - Policy/think-tank topic.
  - Legal/source-text topic.
  - Local-only demo with no provider keys.

## Quality Source Queryability System

The app should treat "quality source" as two related but separate things:

1. A reputable source in the catalog.
2. A source that the app can query automatically.

A source can be reputable but not queryable. A source can also be queryable but not useful for a specific research task. Keep these concerns separate.

### Current Query Status Values

- `active_connector`
  - The app has a working provider adapter today.
  - It can query the source, normalize results, dedupe, and return importable source cards.
- `adapter_ready`
  - The source has a public no-key API, OAI-PMH endpoint, RSS feed, sitemap, or stable search endpoint.
  - The app has not implemented the adapter yet.
- `site_search`
  - The source is reputable and public, but there is no clean no-key API.
  - Querying requires source-specific site search, crawl, sitemap parsing, or search-result scraping.
- `metadata_enrichment`
  - The source is not a general query index.
  - It enriches records found elsewhere.
  - Example: Unpaywall by DOI.
- `catalog_only`
  - Useful authority/reference/directory source.
  - Not directly queryable for discovery yet.

### Current Query Strategy Values

- `rest_json`: REST endpoint returning JSON.
- `atom_xml`: Atom/RSS/XML query endpoint.
- `oai_pmh`: OAI-PMH repository protocol.
- `site_search`: Public web search/result pages.
- `crawl`: Crawl from sitemap, category pages, or listing pages.
- `metadata_lookup`: Lookup by DOI, PMID, URL, or other known identifier.
- `none`: Not queryable yet.

## Instructions For A Local Model To Evaluate Quality Sources

Use this exact process for each candidate source.

### Step 1: Normalize The Candidate

Input fields:

- `name`
- `homepageUrl`
- `documentationUrl`
- `category`
- `candidateReason`
- `sourceFromUserList`: true/false

Normalize:

- Force HTTPS if available.
- Remove tracking parameters.
- Identify the root domain.
- Identify whether the candidate is:
  - Academic index.
  - Repository.
  - Journal/publisher.
  - Government data portal.
  - Think tank.
  - Legal source.
  - Primary source archive.
  - Metadata enrichment service.
  - Directory/reference source.

### Step 2: Verify Legitimacy And Quality

Use only evidence from the source itself or stable institutional context. Do not rely on marketing copy alone.

Check:

- Is the owner/operator identifiable?
- Is it a university, government agency, public institution, known nonprofit, scholarly infrastructure provider, court/legal authority, recognized publisher, or reputable research organization?
- Is the content primary-source, peer-reviewed, curated, institutional, or otherwise evidence-bearing?
- Is there transparent documentation, editorial policy, collection policy, data policy, or API documentation?
- Are results stable and citable?
- Are records likely to include enough metadata:
  - Title.
  - URL or stable ID.
  - Authors/creators.
  - Year/date.
  - Abstract/description.
  - DOI/PMID/arXiv ID/report ID when relevant.
- Are terms of use compatible with light local querying/crawling?
- Is robots.txt permissive for the intended crawl/search behavior?

Classify `qualityTier`:

- `tier_1`: official primary source, government, university repository, established scholarly index, court/legal authority, DOI/metadata infrastructure.
- `tier_2`: reputable nonprofit, think tank, publisher, domain-specific index, curated archive.
- `tier_3`: useful public source but mixed content, weaker metadata, or less consistent editorial control.
- `exclude`: poor quality, spammy, unclear ownership, credentials required, forbidden access, or unreliable.

### Step 3: Detect Manual Setup Requirements

Exclude from the default final list if any of these are required:

- API key.
- Account.
- Email registration.
- OAuth.
- Paid subscription.
- Institutional login.
- Manual data-use agreement.
- Approval request.
- Browser login/cookie session.

It is acceptable to keep such sources in an `excludedSources` list with the reason.

Important nuance:

- If an API requires manual setup but the public website is crawlable, catalog the public website separately as `site_search`.
- Example: `base-search` can be `site_search` while a separate `base-api` candidate is excluded.

### Step 4: Identify Queryability

Try queryability in this order:

1. Official REST/JSON API.
2. Official XML, Atom, RSS, or OAI-PMH endpoint.
3. Official bulk metadata file or downloadable index.
4. Official sitemap or search page.
5. Public website crawl/search.
6. Metadata enrichment by identifier only.
7. Catalog/reference only.

Assign:

- `queryStatus`
- `queryStrategy`
- `queryTemplate`
- `documentationUrl`
- `requiresManualSetup`
- `qualityNote`

### Step 5: Run A Probe Query

Use safe, light test queries:

- `"climate change"`
- `"machine learning"`
- `"public health"`
- `"housing policy"`

For APIs:

- Request 1-3 records.
- Use a timeout.
- Do not paginate deeply.
- Record HTTP status.
- Inspect response shape.

For site search:

- Fetch only the search results page.
- Do not crawl result pages yet.
- Check if result links, titles, snippets, and dates are visible in HTML.

For OAI-PMH:

- Request `Identify`.
- Request `ListMetadataFormats`.
- Request `ListRecords` with a small set if possible.

### Step 6: Decide Adapter Type

Choose one:

- `direct_search_adapter`
  - Query endpoint returns records directly.
  - Best case.
- `repository_oai_adapter`
  - OAI-PMH returns records; search may require harvesting or local indexing.
  - Good for repositories but may need local index build.
- `site_search_adapter`
  - Parse public search results.
  - Needs per-site selectors and robots/rate-limit review.
- `crawl_to_local_index`
  - Source cannot query arbitrary terms well, but has sitemaps/listing pages.
  - Build local index by crawling metadata.
- `metadata_enricher`
  - Use only after DOI/ID/URL found elsewhere.
- `manual_catalog_only`
  - Keep as a recommended source but not automatically queried.
- `exclude`
  - Manual setup, low quality, forbidden, or unsuitable.

### Step 7: Create Adapter Spec

For every source that is not excluded, produce:

```json
{
  "id": "stable-kebab-case-id",
  "name": "Human Name",
  "category": "Multi-Disciplinary",
  "homepageUrl": "https://example.org/",
  "documentationUrl": "https://example.org/api",
  "accessType": "public_api",
  "queryStatus": "adapter_ready",
  "queryStrategy": "rest_json",
  "queryTemplate": "https://example.org/search?q={query}&limit={limit}",
  "requiresManualSetup": false,
  "qualityTier": "tier_1",
  "qualityNote": "Why this belongs in the catalog.",
  "manualSetupReason": null,
  "probe": {
    "query": "climate change",
    "testedAt": "YYYY-MM-DD",
    "httpStatus": 200,
    "recordCount": 3,
    "titlePath": "results[].title",
    "urlPath": "results[].url",
    "datePath": "results[].year",
    "abstractPath": "results[].abstract"
  },
  "normalizationPlan": {
    "title": "string",
    "uri": "url or stable id",
    "authors": "array",
    "year": "number",
    "venue": "string",
    "abstract": "string",
    "doi": "optional",
    "sourceSpecificId": "optional"
  },
  "risks": [
    "Rate limits undocumented",
    "Search endpoint returns mixed media"
  ],
  "recommendedAction": "implement_adapter"
}
```

### Step 8: Implement Adapter

For `rest_json`, `atom_xml`, and simple XML adapters:

1. Add or update catalog source metadata.
2. Add `fetchSource(query, limit)`.
3. Add `normalizeSourceResults(payload)`.
4. Convert each result to `AcademicDiscoveryResult` with:
   - `title`
   - `uri`
   - `description`
   - `content`
   - `kind`
   - `trustLabel`
   - `sourceId`
   - `dedupeKey`
   - `score`
5. Add the fetcher to the active provider list.
6. Add tests with representative payloads.
7. Run:
   - `npm test -- src/server/academicDiscovery.test.ts`
   - `npm test`
   - `npm run build`
8. Probe live discovery with a harmless query.

### Step 9: Use Dedupe Rules

Use this priority:

1. DOI.
2. PMID/PMCID.
3. arXiv ID.
4. Clinical trial NCT ID.
5. Report/record stable ID.
6. Canonical URL.
7. Normalized title plus year.

Do not dedupe different editions/books too aggressively. For Open Library, work records and Internet Archive item records may represent related but not identical objects.

### Step 10: Store Source-Specific Caveats

Every adapter should include caveats when relevant:

- Abstract only.
- Full text may require separate fetch.
- Metadata-only.
- Mixed content type.
- Rate-limited.
- Requires polite use.
- Search relevance is weak.
- Results may include non-scholarly records.

### Step 11: Produce A Local-Model Audit File

For each candidate source, the local model should write one JSON file under a review folder such as:

`quality-source-audits/YYYY-MM-DD/source-id.json`

The file should contain:

- Candidate input.
- Evidence checked.
- Manual setup decision.
- Queryability classification.
- Probe result.
- Adapter recommendation.
- Risks.
- Final disposition.

Disposition values:

- `activate_now`
- `adapter_ready`
- `site_search_candidate`
- `metadata_enrichment_only`
- `catalog_only`
- `exclude_manual_setup`
- `exclude_quality`
- `exclude_terms_or_robots`
- `needs_human_review`

The model should also maintain an index file:

`quality-source-audits/YYYY-MM-DD/index.json`

Index shape:

```json
{
  "runDate": "YYYY-MM-DD",
  "inputList": "Quality Source List.txt",
  "counts": {
    "activateNow": 0,
    "adapterReady": 0,
    "siteSearchCandidate": 0,
    "metadataEnrichmentOnly": 0,
    "catalogOnly": 0,
    "excluded": 0,
    "needsHumanReview": 0
  },
  "sources": [
    {
      "id": "source-id",
      "name": "Source Name",
      "disposition": "adapter_ready",
      "auditFile": "source-id.json"
    }
  ]
}
```

### Step 12: Local Model Prompt For Source Evaluation

Use this prompt template when asking a local model to evaluate one source. Give it one candidate at a time.

```text
You are auditing one candidate source for a local-first research discovery catalog.

Candidate:
- Name: {name}
- URL: {url}
- Category: {category}
- Notes from user/source list: {notes}

Rules:
- Do not assume an endpoint exists. Verify from the candidate URL, official docs, or live low-volume probes.
- Exclude default API access if it requires an API key, account, email registration, OAuth, paid plan, institutional login, approval, or browser session.
- If API access requires setup but the public website is crawlable, classify the public website separately as site_search_candidate.
- Prefer official structured APIs over crawling.
- Respect robots.txt and terms-of-use signals.
- Use only a harmless probe query and request no more than 3 records.
- Do not browse or crawl deeply.
- If evidence is ambiguous, choose needs_human_review.

Return one JSON object matching the adapter spec in this document. Include a final disposition.
```

### Step 13: Local Model Batch Procedure

Run candidates in batches so failures do not poison the whole audit.

1. Convert the source list into normalized candidate records.
2. Process one candidate at a time.
3. Save each candidate audit JSON immediately.
4. If a probe times out, retry once with a smaller request.
5. If the second attempt fails, mark `needs_human_review`.
6. After every 10 candidates, update the run index.
7. After the full batch, produce:
   - `sources-to-activate.json`
   - `sources-adapter-ready.json`
   - `sources-site-search.json`
   - `sources-catalog-only.json`
   - `sources-excluded.json`
   - `human-review-needed.json`

### Step 14: Acceptance Criteria For A New Active Connector

A source can become `active_connector` only when all are true:

- No manual setup required.
- Live low-volume probe succeeds or a stable mocked fixture exists for tests.
- Normalizer maps title and URL/stable ID for every result.
- Dedupe key is stable.
- Empty or malformed records are filtered.
- Source metadata includes documentation URL and quality note.
- Unit tests cover the representative payload.
- Discovery works when this provider fails.
- Provider has timeout and rate-limit policy.
- `npm test` and `npm run build` pass.

## Which Existing Candidate Sources To Process Next

Start with these because they likely have useful no-manual-setup APIs or OAI-PMH:

1. ERIC.
2. PubMed Central OAI-PMH.
3. WHO IRIS OAI-PMH.
4. DOAB.
5. bioRxiv/medRxiv.
6. World Bank.
7. BLS v1.
8. Eurostat.
9. OECD.
10. IMF.
11. HathiTrust metadata/OAI.
12. MIT DSpace OAI.
13. eScholarship OAI.
14. Harvard DASH OAI.
15. Princeton DataSpace OAI.
16. Georgetown repository OAI.
17. MPRA OAI.
18. CDC WONDER, if the query flow is stable enough.

Use site-search/crawl evaluation for these:

1. Pew Research.
2. NIST.
3. Google Patents.
4. CRS Reports.
5. GAO Reports.
6. Cornell LII.
7. CourtListener public search if API requires auth.
8. PhilPapers.
9. SSRN.
10. Project Gutenberg.
11. RePEc/IDEAS.
12. EconPapers.
13. NBER.
14. IZA.
15. Bruegel.
16. CEPR.
17. PIIE.
18. RAND.
19. Brookings.
20. Urban Institute.
21. Wilson Center.
22. Carnegie.
23. Chatham House.
24. Hoover.
25. Resources for the Future.

Keep excluded by default unless the user configures credentials:

1. CORE API.
2. IEEE Xplore API.
3. Dimensions API.
4. Congress.gov API if key required.
5. GovInfo API if key required.
6. UN Comtrade if registration required.
7. OpenAlex if current official access requires a key or email setup. If later verified no-key access is available, reclassify.
8. Unpaywall as default active query source, because it requires an email identifier. It can remain as optional metadata enrichment.

## Firecrawl Versus Per-Source Adapters

Short answer: use Firecrawl or a similar crawler for fetching and extraction, but do not use it as the only discovery/query layer.

Firecrawl is useful for:

- Turning a known URL into clean Markdown/text.
- Crawling a bounded site or sitemap.
- Scraping pages that do not expose a clean API.
- Normalizing messy HTML extraction.
- Reducing the amount of custom extraction code.

Firecrawl does not fully replace adapters because:

- Discovery is not the same as crawling. A scholarly API can search millions of records by metadata; a crawler only sees pages it is given or allowed to crawl.
- APIs expose structured fields that crawlers often cannot infer reliably:
  - DOI.
  - Authors.
  - Year.
  - Venue.
  - Abstract.
  - Trial ID.
  - Report ID.
  - Full-text availability.
  - Citation metadata.
- Adapters can respect source-specific query semantics.
  - PubMed search terms are not the same as Crossref query terms.
  - ClinicalTrials.gov has study fields.
  - BLS/World Bank/Eurostat are data APIs, not article pages.
- Crawling search result pages can be brittle.
  - HTML changes break selectors.
  - Some sites block automated browsing.
  - Some result pages are JavaScript-heavy.
  - Robots/terms may limit crawling.
- APIs are usually cheaper and faster.
  - Smaller payloads.
  - Stable schemas.
  - Less bandwidth.
  - Better rate-limit behavior.
- Adapters improve provenance.
  - The app can say exactly which index produced a result and which identifier supports it.
- Adapters make dedupe possible.
  - DOI/PMID/arXiv/NCT IDs beat fuzzy title matching.

Best architecture:

1. Use adapters for source discovery and structured metadata.
2. Use Firecrawl or another extraction service for known URLs that need readable full text.
3. Use Firecrawl for `site_search` sources only after checking robots/terms and only where no public API exists.
4. Store Firecrawl as a configurable provider, not a hard dependency.
5. Keep a local fallback extractor so the app still works without external services.

Decision matrix:

| Need | Prefer Adapter | Prefer Firecrawl/Crawler | Use Both |
| --- | --- | --- | --- |
| Search millions of scholarly records | Yes | No | Sometimes |
| Get DOI/authors/year/venue reliably | Yes | No | Yes, for full text after metadata |
| Extract readable article body from a known URL | No | Yes | Yes |
| Query official statistical data | Yes | No | No |
| Crawl think-tank reports with no API | No | Yes, after robots/terms check | Sometimes |
| Dedupe records across providers | Yes | No | Yes |
| Build local index from public pages | Sometimes | Yes | Yes |
| Run fully local without external crawl service | Local adapter/local crawler | No, unless self-hosted | Optional |

Recommended provider split:

- `DiscoveryProvider`
  - Crossref, PubMed, DOAJ, NASA NTRS, Open Library, etc.
- `ExtractionProvider`
  - Local Cheerio/Readability extractor.
  - Firecrawl optional.
  - PDF extractor.
- `MetadataEnrichmentProvider`
  - Crossref DOI lookup.
  - Unpaywall optional.
  - Open Library by ISBN.
- `EmbeddingProvider`
  - Local model.
  - OpenAI-compatible API.
- `GenerationProvider`
  - Local model.
  - Cloud model.

## Firecrawl Integration Tasks

- [ ] Add `FIRECRAWL_API_KEY` and `FIRECRAWL_BASE_URL` to `.env.example`.
- [ ] Add provider status for Firecrawl.
- [ ] Add `ExtractionProvider` interface.
- [ ] Implement local extraction provider.
- [ ] Implement Firecrawl extraction provider.
- [ ] Add setting:
  - Local only.
  - Firecrawl first, local fallback.
  - Local first, Firecrawl fallback.
- [ ] Add per-source extraction policy.
  - API metadata only.
  - Fetch URL locally.
  - Fetch URL with Firecrawl.
  - Do not fetch full text automatically.
- [ ] Store extraction provider metadata on documents.
- [ ] Add tests with mocked Firecrawl responses.
- [ ] Add UI indicator showing extraction provider used.

## Suggested Implementation Order From Here

### Slice 1: Architecture, Migrations, And Provider Registry

Model note: use `GPT-5.5` with max thinking for the initial architecture/migration/provider-contract design and final review. Use `GPT-5.3 Codex` or `GPT-5.4` with high thinking for the actual refactor and tests once the boundaries are fixed.

- Add schema version table.
- Split provider/discovery registry from service monolith.
- Add route contract tests for discovery and quality sources.
- Add app version/schema version to health output.

### Slice 2: Source Controls And Provider Registry

Model note: use `GPT-5.4` or `GPT-5.3 Codex` with high thinking for implementation. Escalate to `GPT-5.5` max only if provider identity, provenance, or UI/source-selection semantics conflict with the Slice 1 contracts.

- Move discovery providers into a registry.
- Add selected source IDs to discovery schema.
- Add source selector UI.
- Show provider failures in discovery results.
- Verify with tests and browser QA.

### Slice 3: Quality Source Audit Runner

Model note: use `GPT-5.5` with max thinking to design the audit schema, disposition taxonomy, and acceptance criteria because this affects source quality and future adapters. Use `GPT-5.4` medium/high or `GPT-5.4 Mini` medium for batch candidate processing, JSON fixture generation, and repetitive audit-file cleanup.

- Create candidate/audit JSON schema.
- Add local-model prompt and batch runner docs/scripts.
- Generate reviewed source lists from the attached source list.
- Implement next no-key adapters from `adapter_ready` list.

### Slice 4: Security And Ingestion Pipeline

Model note: use `GPT-5.5` with max thinking for threat analysis, SSRF controls, provider egress policy, robots/terms behavior, and ingestion state design. Use `GPT-5.3 Codex` or `GPT-5.4` high for implementation after those decisions are written down.

- Add provider egress controls.
- Add hardened fetch wrapper.
- Add robust readability extraction.
- Add ingestion job state.
- Add retry/re-ingest.
- Add canonical URL and file hash dedupe.

### Slice 5: Project CRUD And Import/Export

Model note: use `GPT-5.5` with max thinking for import/export schema compatibility, ID remapping, unsafe future-version refusal, backup/restore safety, and data-loss review. Use `GPT-5.4` high for endpoint/UI implementation and tests.

- Add rename/archive/delete.
- Add project import.
- Add migration versioning.
- Add backup/restore guide.

### Slice 6: Retrieval Upgrade

Model note: use `GPT-5.5` with max thinking for retrieval evaluation design, citation-first answer contract, unsupported-question behavior, and embedding migration/compatibility decisions. Use `GPT-5.4` or `GPT-5.3 Codex` high for vector-store implementation and service wiring.

- Add embeddings.
- Add vector search.
- Add retrieval audit output.
- Store chat threads/messages.

### Slice 7: Evidence Board V1

Model note: use `GPT-5.5` with max thinking for review workflow semantics, claim challenge behavior, conflict detection, confidence/support-status definitions, and reproducibility requirements. Use `GPT-5.4` high for UI/service implementation after the evidence model is settled.

- Add review setup.
- Add source screening.
- Add extraction table.
- Add claim challenge workflow.

### Slice 8: Artifact Editor And Exports

Model note: use `GPT-5.4` or `GPT-5.3 Codex` high for editor/version/export implementation. Escalate to `GPT-5.5` max only for artifact quality gates, unsupported-claim rules, citation rendering guarantees, or export compatibility decisions.

- Save artifact edits.
- Version diff/restore.
- Add DOCX/PDF export.
- Add citation bibliography.

### Slice 9: Reader Polish

Model note: use `GPT-5.4` high for PDF coordinates, highlight re-anchoring, and reader state work. `GPT-5.5` max is only necessary if re-ingestion anchoring rules threaten data integrity or citation accuracy across source versions.

- PDF page rendering.
- Coordinate highlights.
- Source metadata editor.
- Better note/highlight management.

### Slice 10: Graph, Queue, Monitor

Model note: use `GPT-5.4` or `GPT-5.3 Codex` medium/high for graph layout persistence, queue, and monitor implementation. Escalate to `GPT-5.5` max only for graph/evidence semantics that affect trust, provenance, or automated topic-monitor behavior.

- Persistent graph layouts.
- Graph edit/merge.
- Reading queue.
- Topic monitor.

### Slice 11: Performance, Local-Only Acceptance, And Packaging

Model note: use `GPT-5.5` with max thinking for the final release gate: local-only acceptance, packaging path, data upgrade safety, performance budget tradeoffs, and go/no-go review. Use `GPT-5.4 Mini` or `GPT-5.4` medium for mechanical docs, scripts, checklist updates, and repeated smoke-test triage.

- Add local-only acceptance run.
- Add performance budgets.
- Split large frontend chunks.
- Production static serving.
- Desktop/PWA/Docker decision.
- Run scripts.
- Troubleshooting docs.

## Verification Commands

Run from `L:\Website\DATABASE\schmoco-research-engine\v2`.

```powershell
npm test
npm run build
```

Run dev app:

```powershell
npm run dev
```

Expected local URLs:

- Web: `http://127.0.0.1:5177`
- API: `http://127.0.0.1:8787`

Useful API checks:

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/health'
Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/projects'
(Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/quality-sources').sources |
  Select-Object name,category,queryStatus,queryStrategy
```

Provider egress check:

```powershell
# Run with no provider keys set, then verify chat/artifact flows use local fallbacks.
Get-Content .env.example
Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/providers/status'
```

Discovery probe:

```powershell
$project = (Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/projects').projects[0]
$body = @{
  projectId = $project.id
  query = 'climate change'
  sourceMode = 'academic'
  maxResults = 12
} | ConvertTo-Json
Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/sources/discover' -Method Post -ContentType 'application/json' -Body $body
```

Quality source audit sanity checks:

```powershell
# After a source-audit batch exists, every candidate should have a disposition.
Get-ChildItem quality-source-audits -Recurse -Filter *.json
```

## Definition Of Done For Any Future Slice

Every implementation slice should include:

- Updated types/contracts where needed.
- Backend service changes.
- Route/API changes if needed.
- Frontend API client changes if needed.
- UI changes if user-facing.
- Unit/service tests.
- Build verification.
- Browser smoke test for UI changes.
- A short note in this document or a changelog if the project direction changes.

Do not mark a slice complete until:

- `npm test` passes.
- `npm run build` passes.
- Any touched UI was checked in browser at desktop and mobile widths.
- Any new provider was tested with a live low-volume probe or mocked if live probing is unsafe.
- Any new external provider has privacy/egress behavior documented.
- Any new crawler/site-search behavior has robots/terms notes.
- Any schema change has a migration and import/export compatibility note.
- Any local-model feature has a local-only fallback or a clear unsupported-state message.

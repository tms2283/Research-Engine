# Max-Intelligence Decision Log

Date: 2026-05-05

Purpose: capture the high-reasoning decisions that should be settled before lower-cost implementation agents work through the remaining slices. This document does not replace `docs/PROJECT_COMPLETION_PLAN.md`; it constrains implementation where architecture, data safety, privacy, evidence quality, or release readiness would otherwise be ambiguous.

## Global Execution Rule

Use the expensive model/thinking pass to settle contracts, safety policy, and evaluation criteria. Once a decision below is written into a slice plan, implementation should move to `GPT-5.3 Codex` or `GPT-5.4` with high thinking unless a new ambiguity appears.

Escalate back to max-thinking only for:

- Schema compatibility or import/export ID remapping.
- Security/privacy/egress policy.
- Retrieval, citation, claim, or evidence semantics.
- Local-only acceptance criteria.
- Final release go/no-go decisions.

## Slice 1: Architecture, Migrations, Provider Registry

Decision: keep the bounded-context split from the Slice 1 spec, but implementation must reconcile the current partial state first.

Constraints:

- `src/server/db/schema.ts` and `src/server/db/test-harness.ts` already exist and must be reused.
- Remove the duplicate `SCHEMA_SQL` source of truth from `src/server/db.ts`.
- Migration v1 must be idempotent and non-destructive for existing prototype databases.
- Registry fields are additive in Slice 1; provider selection and failure reporting wait for Slice 2.
- Directory-index imports such as `from "./db"` are acceptable for the current TypeScript/Vite/tsx toolchain, but must be rechecked before any direct Node ESM packaging.

## Slice 2: Source Controls, Relevance, Dedupe, Diversity

Decision: discovery must optimize for source usefulness and coverage, not raw result count.

Discovery result contract:

- A discovered source is not "good" until it has enough inspectable evidence to justify import: stable identifier or canonical URL, title, source/provider provenance, snippet or abstract, source type, and a quality rationale based on deterministic metadata.
- Metadata-only results may be shown when useful, but must be labeled as metadata-only and should not be treated as fetched source content.
- Imported/fetched results must prefer readable full text, authoritative landing pages, primary documents, PDFs, datasets, or source pages with enough extractable body text.
- The UI should separate `discovered`, `fetchable`, `imported`, and `ready` states so the user can see whether the app has only found a record or actually has usable content.

Ranking semantics:

- Score relevance with a blend of exact query/title match, abstract/snippet match, source authority tier, stable identifier, full-text availability, recency when relevant, source type fit, and provider confidence.
- Do not let high-authority but off-topic sources outrank strongly relevant sources.
- Do not let weak web summaries outrank primary or scholarly sources when both cover the same claim.
- Preserve provider diversity during initial ranking, then rerank within clusters after dedupe.

Redundancy and clustering:

- Dedupe exact duplicates by DOI, PMID/PMCID, arXiv ID, NCT ID, ISBN/work ID when appropriate, canonical URL, then normalized title plus year.
- Cluster near-duplicates and same-claim repeats separately from exact duplicates. Examples: syndicated articles, summaries of the same report, multiple papers all making the same narrow point, and pages that quote the same source.
- For each redundancy cluster, include the best 1 or 2 representatives in fetched/imported results by default.
- Preserve the remaining redundant sources as `supporting_repeats` metadata with count, source IDs, provider IDs, and the repeated claim/topic they support.
- Repeated support should increase confidence or coverage weight for the represented claim, but should not fill the source list with near-identical content.
- When a cluster contains conflicting versions, do not collapse it into repeats. Mark it as a potential conflict and keep representatives from both sides.

Coverage semantics:

- A source set is comprehensive only when it covers major subtopics, evidence types, time periods, and viewpoints needed by the query.
- Discovery should report coverage gaps: missing primary sources, missing counterarguments, missing recent sources, missing historical/background sources, missing datasets, or overreliance on one provider/domain.
- Source coverage is not the same as source count. Ten redundant sources may count as one coverage unit.

Acceptance criteria:

- A fixed test query should return diverse source types when available, not ten versions of the same page.
- Exact duplicates are hidden from default import while preserving repeat-weight metadata.
- Near-duplicate clusters show representative sources plus a repeat count.
- Metadata-only records are clearly labeled and never masquerade as fetched content.
- Discovery returns provider failures and coverage gaps without failing the whole search.

## Slice 3: Quality Source Audit Runner

Decision: the audit runner is a conservative evidence-gathering pipeline, not a model-only classifier.

Required behavior:

- Each candidate source gets one persisted audit JSON file before the batch moves to the next candidate.
- If official docs, endpoint behavior, robots/terms signals, or probe output are ambiguous, disposition must be `needs_human_review`.
- Do not infer that an API exists from a homepage. Verify from official docs or a live low-volume probe.
- Default-active sources must require no API key, account, registration, paid plan, institutional login, data-use agreement, OAuth, or browser session.
- Public site search may be cataloged separately when an API requires manual setup but the public website is crawlable.

Disposition semantics:

- `activate_now`: safe no-manual-setup connector with tests or a successful low-volume probe.
- `adapter_ready`: structured access exists, but implementation/tests are still pending.
- `site_search_candidate`: no acceptable API, but public search/crawl may be allowed after robots/terms review.
- `metadata_enrichment_only`: useful only when another source supplies an identifier.
- `catalog_only`: useful recommendation but not automatically queryable.
- `exclude_manual_setup`: blocked by key, login, approval, payment, or institutional access.
- `exclude_quality`: ownership, metadata, reliability, or editorial controls are too weak.
- `exclude_terms_or_robots`: automated access is not acceptable by default.
- `needs_human_review`: evidence is incomplete or contradictory.

## Slice 4: Security, Privacy, And Ingestion

Decision: all provider calls and remote fetches must pass through explicit policy gates before expanding ingestion or generation features.

Provider egress policy:

- Project mode must be one of `local_only`, `ask_each_time`, or `allow_configured_providers`.
- Provider calls that may send source text require a policy check with the provider id, capability, destination host, source scope, and approximate content size.
- Logs must record that an egress decision happened, but must redact secrets and source text.
- Exported project bundles must never include provider secrets.

Remote fetch policy:

- Only `http:` and `https:` URLs are eligible for remote ingestion.
- Block localhost, loopback, private ranges, link-local, multicast, reserved IPs, and metadata-service addresses for both the original host and every redirect target.
- DNS resolution must be checked close to request time where the runtime exposes it; if that is not possible, document the remaining DNS-rebinding risk and keep redirect/timeout/size limits strict.
- Enforce content-length and streamed byte limits before parsing.
- Enforce redirect limits, per-request timeout, and a clear user-agent.
- Treat robots.txt and terms notes as source-level policy for crawl/site-search, not as a generic global toggle.

File upload policy:

- Use extension allowlists plus magic/MIME sniffing where practical.
- Store uploads only under the controlled data directory.
- Never execute uploaded files or pass uploaded paths to shell commands.
- Preserve raw input metadata without trusting original filenames as safe paths.

## Slice 5: Project CRUD, Import, Export, Backup

Decision: import/export must favor data safety over convenience.

Bundle envelope:

- Include `bundleVersion`, `appVersion`, `schemaVersion`, `exportedAt`, and a stable `project` object.
- Export source/document/passage/selection/claim/artifact/task/markup/graph records with internal references intact.
- Do not export provider secrets, absolute local raw-file paths by default, logs containing source text, or transient provider credentials.

Import policy:

- Reject bundles with unknown future `schemaVersion`.
- Migrate older known bundle versions through explicit bundle migration functions.
- Import in one SQLite transaction.
- Create a new project by default.
- Preserve original record IDs only if they cannot collide with existing records; otherwise remap all project-local IDs and every internal reference consistently.
- Return an import report with created counts, remapped counts, skipped records, warnings, and schema/bundle versions.

Delete policy:

- Soft-delete should be the default for user-facing delete flows.
- Permanent delete must be a separate explicit action and should not be bundled with ordinary archive/delete endpoints.

Backup/restore policy:

- Backup must cover SQLite plus managed files under `.rcc-data`.
- Restore must verify archive integrity before replacing live data.
- If restore replaces the live database, create a pre-restore backup first.

## Slice 6: Retrieval, Grounded Answers, Citations

Decision: citation correctness is a product contract, not presentation polish.

Answer contract:

- If no retrieved passage supports the answer, the answer must say the evidence is not found in current sources.
- Separate direct evidence, inference, uncertainty, and suggested next source searches.
- Every factual paragraph in a generated answer or artifact must either include at least one citation or be explicitly labeled as inference/uncertainty.
- Citations must reference existing passage IDs, selection IDs, or source IDs. Never fabricate a citation label that is not backed by stored records.

Retrieval audit output:

- Store query, source scope, retrieval configuration, retrieved passage IDs, scores, and reason fields.
- Show why each passage was selected using deterministic metadata where possible.
- Store model/provider metadata separately from retrieval metadata.

Evaluation minimum:

- At least 10 small local projects with known answerable and unanswerable questions.
- Check that expected evidence appears in top retrieved passages for answerable questions.
- Check that unsupported questions are refused.
- Check that citation IDs exist and cited passages contain lexical or semantic support.

## Cross-Cutting: Token-Saving Research Intelligence Layer

Decision: expensive model calls should consume compact, precomputed research objects instead of raw full source dumps whenever possible.

Precompute and cache these deterministic or low-cost objects:

- Source cards: title, canonical URL, source type, trust label, abstract/snippet, extraction quality, word count, date, authors, provider provenance, identifiers, and warnings.
- Passage cards: passage ID, source ID, heading, compact excerpt, keywords, entities, dates, claims, and citation handle.
- Claim cards: normalized claim text, source support set, conflicting support set, repeat count, confidence in support assignment, and review status.
- Concept cards: label, aliases, definition candidates, prerequisite links, examples, counterexamples, and related passages.
- Coverage cards: subtopics, represented sources, missing areas, redundant clusters, and viewpoint distribution.
- Visual specs: chart-ready series, graph nodes/edges, timeline events, comparison dimensions, process steps, analogy mappings, and uncertainty annotations.

Generation workflow:

- Retrieval should pass cards and cited excerpts first, then fetch larger passages only when the model needs more context.
- Artifact generation should use source coverage cards and claim cards to avoid repeatedly rediscovering structure.
- Visual generation should start from typed visual specs, not free-form prompts. The model may choose a visual type, but renderer code should own layout and rendering.
- Cache every generated explanation variant, visual spec, and artifact version with the source/card versions used to create it.
- Invalidate cached outputs when sources are re-ingested, claims are challenged, or the user changes source scope.

Quality constraints:

- Token saving must not hide evidence. Every card that supports a claim must preserve links to source IDs and passage IDs.
- If cards are stale, generated output must warn or force refresh.
- The system should prefer reusable local renderers for timelines, concept maps, comparison matrices, flow diagrams, evidence trees, and knowledge graphs.
- Model-generated prose may explain; deterministic renderers should draw.

Acceptance criteria:

- Generating a summary, visual, or explanation can run from cached cards for an unchanged project.
- The user can inspect the passages behind every card-backed claim.
- Visual artifacts can be regenerated from stored specs without calling a model.
- A source re-ingest marks dependent cards and artifacts stale.

## Slice 7: Evidence Board

Decision: support status, confidence, and review state must stay separate.

Support status definitions:

- `supported`: direct current-source evidence supports the claim.
- `weak`: some related evidence exists but it is indirect, incomplete, low-quality, or overgeneralized.
- `unsupported`: current sources do not support the claim after a challenge/search.
- `conflicting`: current sources contain plausible evidence on both sides or a direct contradiction.
- `needs_verification`: no completed review decision yet.

Confidence is not the same as support status. Confidence should express how reliable the system thinks the current status assignment is, not whether the claim is true.

Claim challenge workflow:

- Preserve the original claim text.
- Record the challenge query, source scope, retrieved passages, model/provider metadata if used, and final status decision.
- Do not overwrite previous challenge evidence; append a review event.
- A conflict should show both evidence sets rather than forcing a winner.

Reproducibility:

- Store review question, inclusion/exclusion criteria, extraction-field definitions, provider/source queries, and source-provider snapshots.
- AI-assisted extraction must cite the source passage or mark the field as uncited.

## Slice 8: Artifact Editor, Visual Outputs, And Explanation Modes

Decision: visual and multi-mode explanation features are core research outputs, not decorative post-processing.

Artifact taxonomy:

- Text artifacts: summary, briefing, FAQ, study guide, glossary, report, audio script.
- Structured artifacts: comparison matrix, timeline, claim-evidence table, extraction table, flashcards, quiz.
- Visual artifacts: mind map, concept graph, evidence tree, flow diagram, causal diagram, process diagram, infographic panel, visual analogy, chart, and canvas board.
- Interactive artifacts: expandable concept map, draggable evidence board, filterable comparison table, timeline with source drilldown, graph neighborhood explorer.

Visual spec contract:

- Store visual artifacts as typed JSON specs plus rendered output. Do not store only an image or model prose.
- Every visual spec must include `visualType`, `title`, `nodes` or `series` or `sections`, source references, uncertainty/caveat annotations, and renderer version.
- Renderers should be deterministic React/SVG/Canvas components where practical.
- Raster image generation is optional and should be used only when a bitmap concept materially improves understanding; it must not replace citation-backed visual specs.

Explanation modes:

- Keep the existing depth modes, but add orthogonal presentation modes: `prose`, `diagram`, `chart`, `analogy`, `socratic`, `worked_example`, `comparison`, `timeline`, and `teach_back`.
- A difficult topic should be explorable through multiple presentation modes using the same underlying cards and source scope.
- The system should show when a presentation mode is unavailable because the source set lacks the required structure, such as dates for a timeline or quantitative values for a chart.

Artifact quality gates:

- A visual artifact with factual content must cite source passages or claim cards.
- A chart must expose its data table and source trail.
- A visual analogy must label which parts are analogy and which parts are evidence-backed facts.
- An infographic panel must not compress away uncertainty or conflicting evidence.
- Generated visuals should not invent relationships that are not in graph edges, claim cards, or source-backed model output.

Acceptance criteria:

- One source-backed topic can produce at least three modes: prose explanation, concept diagram, and comparison or timeline when data permits.
- Visual specs can be exported with citations.
- Artifact versions record prompt/card/source scope and renderer version.
- Unsupported visual claims are flagged before display or labeled as inference.

## Slice 9: Reader, Notes, Highlights, And Obsidian-Style Organization

Decision: notes are first-class knowledge objects with durable links, not just text fields attached to sources.

Note model:

- Support source notes, passage notes, selection notes, claim notes, concept notes, artifact notes, project notes, and daily/import notes.
- Notes should be Markdown-compatible and exportable to an Obsidian-style vault.
- Every note has stable frontmatter: id, projectId, type, title, createdAt, updatedAt, sourceRefs, aliases, tags, and backlinks.
- Notes may link to sources, passages, selections, claims, concepts, graph nodes, artifacts, tasks, and other notes.
- Backlinks are stored as graph edges so note organization and knowledge graph stay aligned.

Organization semantics:

- Folders are for user navigation; graph links are the source of truth for relationships.
- Suggested tags should come from concepts, source types, evidence status, and user-defined project taxonomy.
- Auto-generated notes must be clearly marked as generated and should preserve source trails.
- The app should support "map of content" notes: curated index notes that organize a topic, subtopic, or project path.
- Notes should be usable without cloud providers and should not require generation to be useful.

Obsidian export:

- Export notes as Markdown files with frontmatter and wiki-style links where possible.
- Export source metadata and artifact metadata as companion Markdown or JSON files.
- Preserve backlinks, tags, aliases, and citation references.
- Avoid absolute local file paths in exports unless the user explicitly chooses a local vault export mode.

Acceptance criteria:

- A user can create and link notes manually without model calls.
- Captured selections can become notes with source/passage backlinks.
- Generated concept notes include citations and generated status.
- Exported Markdown can be read as a coherent vault with project index, source notes, concept notes, and artifact notes.

## Slice 10: Graph, Reading Queue, Monitor, And NotebookLM-Style Expansion

Decision: graph and expansion features should help users decide what to read or ask next, not merely visualize everything.

Graph semantics:

- Keep separate node kinds for source, passage, claim, concept, note, artifact, task, and monitor alert.
- Graph edges must distinguish evidence support, citation, semantic similarity, prerequisite, elaboration, contradiction, created-from, and user link.
- Graph layout is user-facing state and should be persisted separately from graph meaning.
- Merging graph nodes must preserve aliases, backlinks, evidence references, and prior IDs as aliases or redirects.

Reading queue:

- Queue items should represent source candidates, source gaps, contradiction checks, or follow-up questions.
- Every queue item needs reason, originating query/artifact/claim, source/provider provenance if known, and status.
- Redundant candidates should attach to the best representative queue item rather than becoming separate queue spam.

Monitor semantics:

- Topic monitors should reuse the same discovery, dedupe, quality, and coverage rules as manual source discovery.
- New monitor alerts should say what is new: new source, changed source, new contradiction, new primary evidence, or gap filled.
- Monitors should never auto-import large source sets without user approval unless the project autonomy policy permits it.

NotebookLM-style expansion:

- Expansion should propose paths: definitions, prerequisites, counterarguments, evidence gaps, primary sources, recent updates, visualizations, and learning checks.
- Expansion proposals should be tasks or queue items with source/claim context, not ephemeral chat suggestions.
- The user should be able to promote an expansion path into a note, graph node, source search, or artifact.

Acceptance criteria:

- Graph view can filter by node kind and edge kind.
- Reading queue dedupes redundant recommendations while preserving repeat counts.
- Monitor results use the same quality labels and cluster behavior as discovery.
- Expansion suggestions are grounded in stored project objects and can be acted on directly.

## Slice 11: Local-Only Acceptance, Performance, Packaging

Decision: release readiness requires a no-egress acceptance run and a data-upgrade safety check.

Local-only acceptance:

- Disable all cloud provider keys.
- Ingest local text and PDF.
- Ask a grounded question.
- Generate a summary artifact.
- Export the project.
- Verify provider status and audit logs show no provider egress.

Performance release gate:

- Establish budgets before optimizing: app first load, health response, discovery with partial failures, ingestion by file size, and search by project size.
- Large frontend chunk reduction is a release task only after feature correctness is stable.

Packaging gate:

- Pick one primary path first: local web app, Electron, PWA, or Docker.
- Verify a clean install.
- Verify upgrade from an existing `.rcc-data` directory.
- Verify direct runtime module resolution for the selected packaging path, especially directory-index imports created in Slice 1.

Go/no-go rule:

- Do not call the app complete until tests, build, browser smoke, local-only acceptance, data upgrade, backup/restore, and provider-egress documentation all pass.

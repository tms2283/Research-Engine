# Research Workbench v2 — Master Plan

**Plan date:** 2026-07-14  
**Product boundary:** Track A — standalone, local-first personal research workbench  
**Primary roadmap:** `docs/superpowers/plans/2026-05-13-high-level-completion-roadmap.md`  
**Detailed backlog:** `docs/PROJECT_COMPLETION_PLAN.md`  
**Execution boundary:** `docs/TRACK_A_BOUNDARY.md`  
**Status rule:** A capability is complete only when its acceptance evidence exists. A passing build alone is not completion.

---

## Executive Design

### Design purpose

Research Workbench exists to let one person turn scattered information into inspectable knowledge without surrendering custody of their sources, reasoning, or private data.

### The crux

The decisive design choice is whether trust is merely described by the interface or enforced as an invariant at every system boundary. It must be enforced. Discovery, ingestion, retrieval, provider use, and generation are different stages of one evidence chain; a dishonest transition in any stage invalidates the whole chain.

### Master Concept — The Evidence-Preserving Research Loop

Every item that enters the Workbench moves through one coherent loop:

```text
Locate → Acquire with consent → Extract → Index → Retrieve → Reason → Verify → Export
   ↑                                                                       ↓
   └──────────── provenance, policy, observable state, and audit ─────────┘
```

The loop is local by default, source trails are never optional, provider use is explicit, degraded behavior is visible, and no subsystem may report success it did not actually achieve.

This concept is the filter for the entire plan. A feature that adds surface area without strengthening or completing the loop is lower priority than a small change that restores its integrity.

---

## Phase 1 — Listening: What This Product Must Mean

### Primary user

A technically capable individual researcher who needs one durable local workspace for finding, reading, comparing, and synthesizing sources. They may configure external providers, but the product must remain useful without them.

### Human needs

- **Custody:** the user knows where their information lives and what leaves the machine.
- **Trust:** claims can be traced to passages, sources, retrieval decisions, and provider actions.
- **Momentum:** the common path from question to useful evidence is short and comprehensible.
- **Recovery:** provider, parser, network, and partial-data failures degrade gracefully and can be retried.
- **Continuity:** project state, annotations, versions, and evidence survive refreshes, re-ingestion, upgrades, and export/import.
- **Agency:** automation accelerates judgment but never impersonates judgment.

### Product promise

The Workbench may be uncertain, incomplete, offline, or degraded; it may never be deceptively confident.

### Product Definition of Done

A release candidate must let the user, without cloud credentials:

1. Create, rename, archive, restore, export, import, and deliberately delete projects.
2. Locate relevant public metadata and local evidence with inspectable query strategy and provenance.
3. Ingest supported local files and safe remote sources into readable, structured, searchable passages.
4. Read, annotate, select, cite, and navigate sources without losing state.
5. Ask grounded questions that either cite stored evidence or clearly refuse unsupported answers.
6. Create evidence-aware artifacts and learning outputs with version history and citation validation.
7. Review claims, conflicts, gaps, and retrieval audits without mistaking model suggestions for adjudication.
8. Explore and export a graph whose derived relationships are distinguishable from evidence-backed ones.
9. Export an Obsidian vault and a versioned project bundle, then restore both data and application state safely.
10. Complete the documented local-only, upgrade, backup/restore, browser, performance, and security gates.

Optional cloud or local-model providers may enrich this loop only after the provider, capability, consent, and redaction policy all allow the specific action.

---

## Phase 2 — Excavation: Problem Map

### Existing strengths to preserve

- React/Vite client, Express API, SQLite/better-sqlite3 storage, Zod contracts, and Vitest verification form a coherent local-web stack.
- Project, source, passage, selection, claim, artifact, graph, task, agent, plugin, retrieval-audit, and activity concepts already exist.
- The route-facing API and import/export contracts are established and should evolve additively.
- A deterministic heuristic embedding path and local fallbacks provide a viable offline base.
- Locator, retrieval, artifact, evidence, graph, learning, and settings surfaces already provide substantial functional coverage.
- Bundle, build, unit/integration, and scripted browser QA mechanisms already exist.

### Live integrity gaps discovered by audit

These are release blockers even when the test suite is green:

| Gap | Structural consequence | Priority |
|---|---|---:|
| Loopback API reflects arbitrary browser origins | A hostile page can read or mutate local research data | Stop-ship |
| New projects and UI actions opt into egress too readily | “Local-first” is not the enforced default | Stop-ship |
| Provider capability and approval checks fail open | Unknown or unapproved provider actions may proceed | Stop-ship |
| Provider tests and embedding fallback can report false health | Settings and audits cannot be trusted | Stop-ship |
| Project snapshot returns empty arrays for persisted domains | The main application view is not a truthful projection of storage | Stop-ship |
| URL/PDF quick-add can create ready-looking records without acquired text | Ingestion success does not mean evidence is searchable | Stop-ship |
| Re-ingestion semantics can dedupe instead of refresh | Sources cannot evolve without ambiguity | High |
| Navigation can preserve an invalid scroll position | Successful project selection can look like a blank screen | High |
| Dense navigation and incomplete labels weaken accessibility | Major capabilities become hidden or keyboard-hostile | High |
| CI artifact steps do not prove a real running-product smoke | Release evidence is weaker than the release claim | High |
| Vulnerable transitive HTTP dependencies remain | Remote-content attack surface includes known advisories | High |

### Core tensions

1. **Local utility versus optional cloud power.** Resolve through local defaults, capability-specific gates, explicit approval, redaction, and observable provider state.
2. **Broad source discovery versus safe acquisition.** Resolve by keeping locator results metadata-only until a separate acquisition policy authorizes fetching.
3. **Fast fallback versus truthful health.** Resolve by degrading automatically while exposing both the requested provider and the provider actually used.
4. **Simple project snapshots versus bounded-context ownership.** Resolve with one composed read model sourced from authoritative domain lists, never placeholder arrays.
5. **Feature density versus cognitive clarity.** Resolve with a small primary workflow spine and progressive access to specialist surfaces.
6. **Backward compatibility versus correctness.** Resolve through additive contracts and migrations, except where a fail-open behavior must be made fail-closed.

### Scope boundary

In scope:

- Track A projects, sources, passages, selections, annotations, evidence, artifacts, graph, learning, locator, safe ingestion, retrieval, export, local provider configuration, and `/api/ais/*` extension contracts.
- Optional OmniDL handoff for capture Workbench should not perform.
- A local web app whose API serves the production client from one loopback origin.

Out of scope:

- Central Brain, MemoryLog, central Postgres, mandatory multi-app orchestration, behavioral profiling, multi-user collaboration, cloud deployment, paywall bypass, stealth crawling, and account-bound access.
- Electron/PWA/Docker expansion for this release.
- Autonomous claim adjudication or authoritative medical, legal, or financial conclusions.

---

## Phase 3 — Vision: Governing Principles

### Seven product laws

1. **One chain of custody.** Every derived object can identify the source material, transformation, policy, and provider that produced it.
2. **Local is the zero-configuration state.** Absence of a setting, key, approval, capability, or policy means no external egress.
3. **Truth before continuity.** Fallback may preserve work, but status must say what failed and what actually ran.
4. **Evidence before eloquence.** Unsupported factual output refuses or labels inference; it never fabricates citation-shaped confidence.
5. **Metadata before access.** Locator finds and classifies; ingestion acquires only after a separate safety and consent decision.
6. **Preserve user work.** Re-ingestion, migration, restore, and regeneration never silently overwrite annotations, evidence decisions, or current versions.
7. **Release claims require evidence.** “Complete,” “healthy,” “ready,” and “production” are testable states, not copywriting.

### System invariants

- Browser requests with an untrusted `Origin` or `Host` never reach API routes.
- Project creation defaults to `local_only`; partial updates preserve the current egress mode.
- Unknown provider capabilities are disabled.
- A provider action requiring approval cannot run when approval is absent.
- A provider health result is positive only after the named provider responds successfully.
- Embedding fallback changes the reported active/actual provider and records degradation.
- A project snapshot contains the persisted records owned by every included domain.
- A source cannot become `ready` until readable content or an explicit metadata-only terminal state exists.
- Remote URL fetching blocks unsafe protocols, loopback/private/reserved destinations, unsafe redirects, oversized bodies, and excessive latency.
- Citation handles resolve to stored records before grounded output is accepted.
- Import/export and migrations preserve supported data or fail explicitly before mutation.
- Primary UI flows remain usable by keyboard and at desktop, mobile, and short-height viewports.

---

## Phase 4 — Conceptual Architecture

### A. Trust Kernel

The Trust Kernel is the small set of policy decisions every boundary consults:

- request-origin and host trust;
- project egress mode;
- provider and capability enablement;
- per-action approval and redaction;
- remote-acquisition safety;
- citation validity;
- truthful operational status.

It owns decisions, not feature behavior. Locator, ingestion, retrieval, agents, artifacts, audio, and embeddings consume the same decisions so policy cannot drift between surfaces.

### B. Research Project

Owns identity, lifecycle, project preferences, semantic state, activity history, and the composed project read model. It is the user’s unit of custody and export.

### C. Discovery and Locator

Finds public/local metadata, creates deterministic query plans, normalizes provenance, ranks candidates, assigns safe handlers, and remembers runs. It never implies that a target was accessed when it only observed metadata.

### D. Acquisition and Ingestion

Acquires authorized content, validates it, extracts format structure, records state transitions, deduplicates, versions materially changed documents, and emits passages. Acquisition policy is distinct from discovery ranking.

### E. Retrieval and Grounding

Applies the full retrieval configuration, combines lexical and compatible embeddings, records score reasons, supplies evidence, validates citations, and produces a no-evidence decision when support is insufficient.

### F. Knowledge and Review

Owns selections, notes, markups, claims, citations, tasks, evidence decisions, conflicts, and graph relationships. It distinguishes stored evidence, deterministic inference, provider suggestion, and reviewer judgment.

### G. Synthesis and Learning

Creates versioned artifacts, explanations, visual specifications, study materials, and audio scripts. Outputs carry source coverage, citation warnings, provider metadata, and local-only fallback semantics.

### H. Operations and Portability

Owns provider diagnostics, embedding operational state, jobs, performance budgets, migrations, backup/restore, project bundles, Obsidian export, release verification, and audit evidence.

### Conceptual flow

```mermaid
flowchart LR
  Q["Research intent"] --> L["Discovery / Locator"]
  L -->|"metadata + provenance"| D{"Acquisition decision"}
  D -->|"safe and approved"| I["Ingestion"]
  D -->|"heavy or restricted"| O["OmniDL / manual handoff"]
  I --> P["Documents + passages"]
  P --> R["Retrieval + audit"]
  R --> G{"Evidence sufficient?"}
  G -->|"no"| N["No-evidence response + next search"]
  G -->|"yes"| S["Synthesis / review / learning"]
  S --> V["Citation validation + versioning"]
  V --> E["Export / reuse"]
  T["Trust Kernel"] -. policy .-> D
  T -. policy .-> R
  T -. policy .-> S
  A["Activity + operational truth"] -. observes .-> L
  A -. observes .-> I
  A -. observes .-> R
  A -. observes .-> S
```

### Navigation hierarchy

Primary workflow:

1. **Notebook** — project home, source library, grounded question entry.
2. **Search** — locate public/local evidence and decide what to ingest.
3. **Research** — run bounded research plans and inspect progress.
4. **Insights** — review evidence-aware synthesis.

Contextual/specialist destinations:

- Reader, Evidence, Graph, Outputs, Learning, Canvas, Agents, Activity, and Settings.

Primary navigation should express the research loop rather than expose every internal domain with equal visual weight.

---

## Phase 5 — Delivery Program

The roadmap is executed as vertical slices. Slice 0 is added ahead of the original roadmap because the audit found control-plane failures that invalidate downstream acceptance evidence. This is a sequencing correction, not a change to the settled product boundary.

### Status vocabulary

- **Verified:** acceptance evidence is current and linked or reproducible.
- **Implemented, unverified:** code exists but the complete gate has not been rerun.
- **Partial:** only part of the acceptance contract exists.
- **Blocked:** an explicit decision or external prerequisite prevents safe progress.
- **Not started:** no acceptance-grade implementation exists.

No phase may be labeled complete solely because UI or route scaffolding exists.

### Slice 0 — Restore the Trust Kernel

**Purpose:** Make every later test result and product state believable.

**Dependencies:** none. This is the release-critical foundation.

**Deliverables:**

- Restrict loopback API access to trusted loopback hosts and configured same-origin development/production origins; reject untrusted browser origins before routes.
- Make `local_only` the default project egress mode and preserve it on partial updates.
- Make capability lookup and action approval fail closed; apply policy at the server boundary rather than trusting UI callers.
- Report provider tests honestly; distinguish configured, reachable, active, degraded, and actual provider.
- Add embedding provider probing and circuit breaking so a failed provider is demoted and not retried on every request.
- Compose project snapshots from authoritative claim, citation, note, markup, task, agent-run, and plugin data.
- Add regression tests for hostile-origin denial, egress denial, capability denial, snapshot truth, provider degradation, and honest health.
- Patch or constrain vulnerable runtime HTTP dependencies without breaking parsers or Express contracts.

**Acceptance evidence:**

- A request with an attacker origin receives no project data and cannot mutate state.
- A new project performs no external provider calls until its mode/capability/approval permits them.
- A failed embedding provider results in heuristic output labeled `heuristic`, a degraded status, and no repeated failing calls until explicit retry/reactivation.
- The project snapshot and domain endpoints agree for persisted records.
- Targeted security/integration tests, full test suite, typecheck, build, server bundle, and dependency audit pass or have an explicit residual-risk record.

**Do not:** add auth accounts, remote access, or a second policy subsystem.

### Slice 1 — Make Acquisition and Ingestion Truthful

**Purpose:** A “ready” source must be usable evidence, not a bookmark wearing an ingestion label.

**Dependencies:** Slice 0 origin, egress, and provider policy.

**Deliverables:**

- Separate metadata-only save, safe URL acquisition, local-file ingestion, and OmniDL/manual handoff in language and behavior.
- Fetch ordinary allowed web/PDF sources with protocol, DNS/IP, redirect, timeout, response-size, and content-type controls.
- Parse uploaded and fetched PDFs into text; retain raw input safely and record extraction method/quality/warnings.
- Complete input-kind handling for PDF, text, Markdown, CSV/TSV, DOCX, EPUB, transcript formats, and optional image/audio unsupported states.
- Represent ingestion through explicit `queued/fetching/extracting/chunking/embedding/ready/failed/retryable` states using the existing source state first.
- Implement re-ingestion as content-aware versioning: preserve source identity and user-created records; create a new document when content changes.
- Preserve table schema, book chapters, transcript speakers/timestamps, and meaningful passage headings.
- Make malformed, empty, unsupported, oversized, or blocked inputs fail with user-safe, retry-aware errors.

**Acceptance evidence:**

- URL ingestion proves a network request occurred, content was extracted, passages were created, and final URL/content type/byte count are recorded.
- PDF fixtures produce non-empty passages; malformed PDFs fail safely.
- SSRF tests cover private/reserved hostnames and IPs, redirect chains, timeout, and response limits.
- Re-ingestion preserves annotations and earlier document evidence while exposing the current version.
- Every supported format has a small deterministic fixture and service/route test.

**Do not:** fetch paywalled/restricted targets, execute macros/scripts, shell out to uncontrolled binaries, or make OCR/transcription mandatory.

### Slice 2 — Complete the Public Metadata Locator

**Purpose:** Find broadly and explainably while remaining metadata-first.

**Dependencies:** Slice 0 Trust Kernel; Slice 1 handler/acquisition semantics.

**Deliverables:**

- Deterministic provider-class registry and query planner.
- Stable locator adapter contract, normalization, ranking, policy, and diagnostics.
- Wide-area, close-up, and low-visibility strategy classes with explicit implemented/planned states.
- Fixed safe handler taxonomy: `local_ingest`, `omni_dl`, `locator_only`, `manual_review`.
- Result provenance, sensitivity/risk tags, redacted size-limited provider metadata, and `accessPerformed: false` for metadata-only operations.
- History that records query plan, provider coverage, failure/empty states, and policy notes.
- Search UI controls that progressively disclose provider classes, authorized scope, diagnostics, and handoff actions.

**Acceptance evidence:**

- Identical inputs yield identical query plans.
- Existing `POST /api/search/locate` clients remain compatible.
- Sensitive/ambiguous records default to manual review or locator-only.
- Heavy/binary results route to OmniDL; normal readable documents may route to local ingestion.
- Partial provider failures are visible and do not erase successful results.

**Do not:** add privileged access, active target probing, bulk retrieval, raw secret collection, account-bound OAuth, or implicit scheduling.

### Slice 3 — Finish Retrieval, Grounding, and Evaluation

**Purpose:** Make “grounded” a mechanically testable output property.

**Dependencies:** trustworthy passages from Slice 1; provider truth from Slice 0.

**Deliverables:**

- Apply lexical, vector, recency, quality, maximum-passage, minimum-score, scope, and provider settings in one explainable ranking path.
- Keep heuristic embeddings always available; support configured local OpenAI-compatible embeddings; keep cloud embeddings optional and egress-gated.
- Store actual embedding provider/model on passages and warn or re-embed on incompatible dimensions/providers.
- Persist retrieval contributions, filters, scope reasons, selected passages, provider state, and no-evidence decisions.
- Validate every citation handle before accepting grounded chat or artifact output.
- Present read-only answer audits and concise warning badges.
- Provide deterministic fixtures for exact support, multi-passage support, ambiguity, citation mismatch, no source, scoped source, low quality, mixed recency/provider, and local-only behavior.

**Acceptance evidence:**

- All retrieval configuration fields affect results or are explicitly unavailable.
- Unsupported questions produce a no-evidence response rather than uncited factual prose.
- At least ten evaluation fixtures verify ranking, refusal, citation resolution, and warning semantics.
- Lexical search remains useful when embeddings fail.
- Mixed/incompatible embedding state is visible and never silently compared as if homogeneous.

**Do not:** add a vector database until measured SQLite constraints justify one, or allow deterministic repair to fabricate support.

### Slice 4 — Complete Evidence-Aware Workbench Surfaces

**Purpose:** Turn stored evidence into reusable knowledge products without erasing uncertainty.

**Dependencies:** Slice 3 citation and retrieval contracts; truthful snapshot from Slice 0.

**Deliverables:**

- **Artifacts:** templates, source coverage, regenerate-as-new-version, comparison, promotion, citation validation, and quality warnings.
- **Evidence:** inspectable rows, support/conflict/gap states, source/passage links, reproducible export, and bounded challenge/rebuttal workflow.
- **Graph:** search, filters, layout persistence, export, predictable expansion, and clear distinction between evidence-backed and derived edges.
- **Learning:** structured flashcards, quizzes, guides, timelines, and mind maps with citations or inference labels.
- **Audio:** settings, script metadata, resilient playback, guaranteed local script fallback, and optional approved provider audio.
- **Agents/plugins:** transparent run state, steps, outputs, provider decisions, failure state, cancellation boundaries, and project snapshot visibility.

**Acceptance evidence:**

- Regeneration never overwrites the current artifact version.
- Evidence exports reproduce claim, source, passage, support state, and reviewer/provider provenance.
- Graph layout survives reload and export contains evidence metadata.
- Learning answers/explanations resolve source trails.
- Audio script generation works with every cloud key removed.
- Every surface has empty, loading, error, local-only, and citation-trail behavior plus route/service and browser checks.

**Do not:** treat a model’s suggestion as reviewer truth, add real-time collaboration, or require cloud generation.

### Slice 5 — Make the Interface Legible, Accessible, and Stateful

**Purpose:** Let the user perceive and control the research loop at every viewport and input mode.

**Dependencies:** stable surface behavior from Slices 0–4.

**Deliverables:**

- A focused four-destination primary workflow with specialist destinations progressively disclosed.
- Scroll restoration/reset rules that never strand a newly selected project or surface below the visible viewport.
- Keyboard coverage, focus visibility, Escape behavior, semantic labels, announced status, and non-blocking toasts.
- Clear empty/loading/error/retry/local-only states on every primary surface.
- Demo project and first-action path requiring no cloud keys.
- Persistence of active project/surface, reader document, discovery/locator preferences, source filters, and graph view state at the correct local-storage or SQLite layer.
- Desktop, Pixel 7-sized mobile, and short-height desktop browser verification.

**Acceptance evidence:**

- Core journeys work by keyboard and mouse without traps.
- Selecting a project or surface always reveals its heading/action area.
- No icon-only actionable control lacks an accessible name.
- Stale toasts do not contradict the newly active state.
- Primary actions remain visible and understandable at required viewports.

**Do not:** conduct a visual redesign unrelated to usability, or persist project-semantic decisions only in browser storage.

### Slice 6 — Scale and Operational Resilience

**Purpose:** Keep the research loop responsive as local projects grow and operations become long-running.

**Dependencies:** stable domain semantics.

**Deliverables:**

- Pagination before virtualization for API-backed lists that can exceed 100 items; default page size 50.
- Bounded provider timeouts, extraction sizes, retrieval work, and export operations.
- A local SQLite-backed, request-driven job pattern only where operations genuinely outlive a request.
- Observable progress, retry count, safe error, cancellation boundary, and result metadata for long operations.
- Measured budgets for health, snapshot load, discovery with partial failure, ingestion, search, and frontend assets.

**Acceptance evidence:**

- Large-list fixtures do not render or return unbounded records.
- Interrupted/retried jobs do not duplicate or corrupt source state.
- Bundle budget and measured runtime targets pass on the reference machine.
- Degraded providers create bounded work rather than retry storms.

**Do not:** add a separate worker service or optimize without measurements.

### Slice 7 — Portability and Final Release Gate

**Purpose:** Prove the local web product can be installed, upgraded, trusted, recovered, and used without tribal knowledge.

**Dependencies:** every prior slice’s acceptance evidence.

**Deliverables:**

- Production API-hosted UI startup and health smoke.
- Local-only acceptance run with all cloud keys absent and egress audit proving no cloud calls.
- Existing-database migration, schema version, project load, import/export, backup, restore, and rollback evidence.
- Secrets scan, dependency/license/advisory review, documentation link audit, and provider privacy/egress documentation.
- CI that starts the built product, waits for health, exercises a deterministic browser smoke, and uploads real screenshots/logs.
- Release checklist with go/no-go owner, timestamp, environment, results, and residual risks.

**Acceptance evidence:**

- `npm run lint`, `npm test`, `npm run build`, server build, bundle check, deterministic browser QA, and release checks pass from a clean install.
- An existing data directory upgrades without loss and can be restored from the pre-upgrade backup.
- A project bundle round-trips all supported project-owned records.
- No tracked plaintext secret or unresolved high-severity runtime advisory remains.
- All release claims correspond to reproducible evidence.

**Do not:** reopen the packaging choice or call the product production-ready while a stop-ship item remains.

---

## Phase 6 — Refinement and Quality Governance

### Dependency order

```text
Slice 0 Trust Kernel
  ├─→ Slice 1 Acquisition/Ingestion ─→ Slice 3 Retrieval/Grounding ─→ Slice 4 Surfaces
  ├─→ Slice 2 Locator ────────────────┘
  └─→ truthful operational state across all slices

Slices 0–4 ─→ Slice 5 UX/Accessibility ─→ Slice 6 Scale ─→ Slice 7 Release
```

Work may overlap only where contracts are stable and acceptance evidence remains isolated. Security, egress, ingestion-state, citation, migration, and export semantics are not parallel-edit zones.

### Definition of Ready for a slice

- The owning conceptual domain and user journey are named.
- Dependencies and settled contracts are identified.
- Required migrations and import/export implications are understood.
- Provider calls have an egress and redaction decision.
- New dependencies have license, maintenance, Windows, data-handling, and bundle review.
- Acceptance tests can be described before implementation.

### Definition of Done for a slice

- Contracts, service behavior, UI behavior, audit state, and documentation agree.
- Success, validation failure, provider failure, local-only, retry, and empty paths are covered where applicable.
- Targeted tests pass, followed by the full test/build gates.
- Touched UI is verified at required viewports and by keyboard.
- No existing user-owned record is silently discarded.
- `Memory.md`, `docs/TODO_PROGRESS.md`, relevant roadmap/spec, and handoff state are updated with evidence—not optimism.

### Verification matrix

| Concern | Required evidence |
|---|---|
| API trust boundary | Host/origin allow-and-deny integration tests; destructive route denial |
| Egress | Local-only, unapproved, unknown-capability, approved, and redacted action tests |
| Provider health | Strict live/mock probe; degraded state; actual-provider metadata; circuit behavior |
| Snapshot integrity | Snapshot versus authoritative domain-list parity test |
| Remote ingestion | SSRF, redirect, timeout, size, MIME, HTML, PDF, empty, and malformed cases |
| Re-ingestion | Stable source ID, new document version, preserved user records, changed hash |
| Retrieval | Deterministic ranking fixtures, no-evidence refusal, citation resolution, mixed-provider warning |
| Artifact/evidence | Version preservation, provenance export, unsupported-claim warning |
| Accessibility | Keyboard journey, accessible-name audit, viewport screenshots |
| Scale | Pagination/limit assertions, measured budgets, retry idempotence |
| Portability | Migration, bundle round-trip, backup/restore, production start, local-only run |

### Risk register

| Risk | Early signal | Containment |
|---|---|---|
| Existing dirty worktree causes accidental overwrite | Large unrelated diff or missing untracked modules | Patch only audited files; inspect diffs per file; never reset user changes |
| Fail-closed egress breaks expected cloud workflows | Provider path returns local fallback after explicit enablement | Test policy matrix; expose denial reason; keep enablement/approval distinct |
| CORS hardening breaks extension/dev use | Trusted local origin or extension cannot connect | Explicit configurable allowlist; no wildcard; test dev, packaged, and extension contract |
| SSRF defense is incomplete under DNS rebinding | Host resolves differently between validation and connection | Resolve and constrain connection path; revalidate redirects; document residual if transport cannot pin |
| PDF/format parser increases attack or dependency surface | advisory, unbounded memory, malformed fixture crash | server-only parser, byte limits, timeout, license/advisory review, malformed fixtures |
| Embedding fallback mixes incompatible vectors | empty vector results or misleading scores | store actual provider/dimensions; filter/warn; re-embed explicitly |
| Snapshot composition becomes slow | project load grows superlinearly | measure; paginate heavy domains or split summaries without falsifying counts |
| Re-ingestion or migration loses annotations | orphan count or changed IDs | transaction, pre-change backup, version old content, anchor audit, rollback test |
| UI simplification hides specialist capability | increased navigation steps or discovery failures | progressive “More” navigation, command/search access, task-based user test |
| CI relies on external providers | flaky smoke and false release failures | deterministic demo fixtures; cloud-free browser path; isolate optional live probes |

### Decision records

1. **Packaging:** local web app; API hosts built UI from the same loopback origin.
2. **Storage:** local SQLite remains authoritative; schema changes require migrations.
3. **Egress:** local-only by default; cloud is optional, capability-scoped, and explicitly approved where policy requires.
4. **Locator:** metadata-first; no privileged access or implicit target retrieval.
5. **Acquisition:** ordinary safe sources may be fetched locally; restricted/heavy sources use manual or OmniDL handoff.
6. **Retrieval:** SQLite hybrid retrieval with heuristic/local embeddings before any vector-database decision.
7. **Grounding:** citation validation and no-evidence behavior are mandatory product semantics.
8. **Automation:** deterministic/local fallbacks are required; provider enhancements may not erase provenance.
9. **Jobs:** request-driven local job pattern before a separate worker.
10. **Completion:** current evidence overrides historical checkmarks.

---

## Builder Handoff Brief

### Core intent

Build a compact research instrument whose power comes from maintaining evidence and policy continuity across the whole workflow. It should feel calm, precise, recoverable, and honest under failure.

### Non-negotiables

- Local-first, fail-closed egress and request boundaries.
- Metadata discovery is distinct from content acquisition.
- Actual provider and actual outcome are always reported.
- Persisted project data is never replaced by placeholder projections.
- Ready means readable/searchable or explicitly metadata-only—never silently empty.
- Citations resolve; unsupported answers refuse or label inference.
- Re-ingestion, regeneration, migration, and import preserve user work and history.
- Every release claim has reproducible evidence.

### Flexible zones

- Exact internal module boundaries, helper names, and repository layout.
- Visual styling and component composition that preserve the navigation hierarchy and accessibility rules.
- Parser/provider implementation choices after dependency review.
- Whether a large read model is paginated or summarized, provided counts and dedicated domain views remain truthful.
- The exact local job scheduling mechanism, provided it is bounded, persistent, inspectable, and does not require a separate service.

### Known tensions

- Strict origin enforcement must coexist with Vite development and the optional extension; solve with explicit configuration, never reflection.
- `allow_configured_providers` still needs a clear distinction between project permission and per-action approval; denial must be explainable.
- Safe URL acquisition and DNS-rebinding resistance can conflict with generic HTTP clients; choose the strongest enforceable connection strategy and record any residual risk.
- Heuristic fallback preserves availability but can lower retrieval quality; surface degradation and keep lexical retrieval authoritative when vectors are incompatible.
- A complete snapshot is convenient but can become expensive; preserve truth first, then optimize its shape with measured pagination/summaries.

### Critical user journeys

1. First launch → create local-only project → add local text/PDF → ask grounded question → inspect citation.
2. Search → inspect provenance/handler → safely ingest or hand off → read resulting passages.
3. Provider settings → enable capability → approve action → observe actual provider and audit; denial remains understandable.
4. Generate artifact → inspect coverage/warnings → regenerate → compare/promote without losing versions.
5. Review claim/evidence/conflict → follow passage → export reproducible trail.
6. Close/reopen/upgrade → recover active context and all project-owned records.
7. Back up → restore → import/export round-trip → verify counts and provenance.

### Failure sensitivities

- Middleware order: origin/host rejection must occur before API and file access.
- UI approval cannot substitute for server policy.
- Fallback exceptions must not be swallowed before operational state changes.
- Source status must transition after, not before, extraction/index success.
- Re-ingestion transactions must not cascade-delete user records.
- Citation repair must never invent a matching source.
- Browser state restoration must not preserve a visually impossible scroll position.

### Open Builder questions

These are implementation decisions, not permission to weaken intent:

1. What explicit development/extension origin configuration offers the smallest safe compatibility surface?
2. Can the current HTTP transport pin validated DNS results, or must the residual rebinding limitation be documented and isolated?
3. Which existing PDF parser API provides bounded, server-only extraction with the least new surface area?
4. What snapshot payload size triggers a measured split into summary counts plus paginated domain reads?
5. Which user actions under `allow_configured_providers` require fresh approval versus durable project approval?

### Immediate implementation gradient

1. Lock origin/host and egress/capability policy with regression tests.
2. Restore truthful snapshot and provider/embedding operational state.
3. Make URL/PDF acquisition create real searchable evidence and safe failure states.
4. Correct scroll/navigation/accessibility defects that obscure successful state.
5. Run targeted then full verification; patch runtime advisories.
6. Update roadmap/handoff status using the status vocabulary in this plan.
7. Continue the original roadmap from Locator through final release gate.

---

## Evidence Update — 2026-07-14

Historical record. The counts in this section are not the current suite.

The first implementation gradient has been executed and verified:

- exact Host/Origin boundary tests pass;
- local-only, configured-provider approval, unrestricted mode, redaction, and cloud-embedding isolation tests pass;
- snapshot, provider probe, embedding circuit, URL/robots/redirect/size, PDF extraction, and re-ingestion tests pass;
- all 212 automated tests pass;
- the built production UI passes 48 browser checks with zero warnings and zero failed API responses;
- eight desktop/mobile screenshots were captured and inspected after correcting header, onboarding, toast-race, scroll, and mobile Notebook defects;
- full `npm audit` reports zero vulnerabilities;
- bundle limits pass at 778.4KB JS, 66.1KB CSS, and 431.4KB largest chunk.

This evidence accepts the implemented Trust Kernel slice while preserving the DNS-rebinding residual and the later roadmap/release work below.

---

## Completion Dashboard

### Current evidence — 2026-10-06

July 18 / 248 tests, the 2026-07-14 note of 212 tests, and the conflicting 534-vs-546 counts are history. Post-change `npm test` passed **110 files / 552 tests**. The browser was not re-run.

Season 1 closed the truth gaps on this tree: `unrestricted` is not a selectable egress mode, configured-provider calls record an allow or deny decision, the detector routes are unmounted, new documents store `sha256:` beside the legacy hash, and a project switch does not return another project's passage.

This table intentionally starts conservative. Historical “complete” labels are not inherited without current acceptance evidence.

| Slice | Current assessment | Exit condition |
|---|---|---|
| 0. Trust Kernel | **Acceptance evidence passed** | Security, egress, snapshot, provider truth, and dependency gates pass |
| 1. Acquisition/Ingestion | **Accepted 2026-07-18** (text/web/PDF/CSV/TSV/DOCX/EPUB/XLSX/transcript + OCR/audio unavailable states) | Real URL/PDF/format/re-ingestion evidence and safety tests pass |
| 2. Public Metadata Locator | **Implemented; deterministic and browser acceptance passed** | Optional provider-specific live evidence remains separate |
| 3. Retrieval/Grounding | **Retrieval-config golden set accepted 2026-07-18** (maxPassages, minScore, sourceScope, no-evidence, citations) | Full config, provider compatibility, audits, citations, and 10+ fixtures pass |
| 4. Workbench Surfaces | **Core accepted; hub ownership for visuals/discovery/CRUD 2026-07-18** | Cross-surface provenance, versioning, local-only, and browser gates pass |
| 5. UX/Accessibility | **Deploy baseline accepted 2026-07-17** (E2E landmark/labels/Escape; ConfirmDialog a11y); deeper WCAG optional post-ship | Keyboard, state, three viewports, and navigation acceptance pass |
| 6. Scale/Resilience | **Accepted 2026-07-18** (activity/graph/source list bounds + Notebook windowed source rail) | Bounded lists/jobs/provider work and measured budgets pass |
| 7. Release | **GO for local-web 2026-07-17** | Clean-install, local-only, upgrade, recovery, CI/browser, and advisory gates pass |

The dashboard is updated only after evidence is produced. Detailed task tracking belongs in `docs/TODO_PROGRESS.md`; session state belongs in `HANDOFF.md`.

---

## Canonical Verification Commands

```powershell
cd L:\AIS\schmoco-research-engine\v2
npm run lint
npm test
npm run build
npm run build:server
npm run check:bundle
npm run qa:all
npm audit --omit=dev
```

Browser and release checks must run against the built, API-hosted UI with cloud credentials absent for the local-only gate. Optional live-provider probes are separate, low-volume evidence and must never be required for deterministic CI.

---

## Source Documents

- `docs/superpowers/plans/2026-05-13-high-level-completion-roadmap.md`
- `docs/PROJECT_COMPLETION_PLAN.md`
- `docs/IMPLEMENTATION_GUARDRAILS_FOR_5_3.md`
- `docs/TRACK_A_BOUNDARY.md`
- `docs/LOCAL_ONLY_AND_RELEASE_GATES.md`
- `docs/PRIVACY_EGRESS_AND_SECURITY_MODEL.md`
- `docs/EVIDENCE_AND_CITATION_CONTRACT.md`
- `docs/superpowers/specs/2026-05-13-public-metadata-locator-design.md`
- `docs/superpowers/specs/2026-05-13-retrieval-grounding-evaluation-design.md`
- `docs/superpowers/specs/2026-05-13-ingestion-format-expansion-design.md`
- `docs/superpowers/specs/2026-05-13-workbench-feature-surfaces-design.md`
- `docs/superpowers/specs/2026-05-13-ux-performance-release-design.md`

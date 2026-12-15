# Research Workbench

[![CI](https://github.com/tms2283/Research-Engine/actions/workflows/ci.yml/badge.svg)](https://github.com/tms2283/Research-Engine/actions/workflows/ci.yml)

**A local-first research workbench: find and ingest sources, build an evidence-weighted knowledge graph, and ask questions that are answered from your own corpus, with local models first and nothing leaving your machine without explicit approval.**

Think NotebookLM's grounded Q&A, Obsidian's linked notes, and a systematic-review toolkit in one desktop-class app, with no account and your data in a local SQLite store.

**Highlights**
- **Discovery → ingestion → graph:** multi-provider academic source discovery, citation snowballing, format extractors (PDF, JATS XML and more), and a knowledge graph with metrics, diffs, time travel and what-if views.
- **Evidence you can audit:** source appraisal, risk-of-bias and certainty grading, independent verification runs, claim and forecast ledgers, and a coverage ledger that says what the corpus *doesn't* know.
- **Model-agnostic cognition router:** generation goes local first (Ollama), and escalates to frontier models only through an **egress gate** that requires a per-project decision before any synthesis leaves the machine.
- **Autonomous research agents:** auto-research runs with streaming reports, a Concierge that runs public web research alongside project Q&A, and an agent API (OpenAPI) for external orchestrators.
- **13 workspace surfaces:** Reader, Notebook, Evidence, Graph, Insight, Canvas, Search, Outputs, Learning, Agents, Auto-Research, Concierge and Settings.

**Engineering:** React + Vite client, Express API, Zod contracts shared between client and server, SQLite with versioned migrations, **613 tests across 123 files** (Vitest), CI on every push.

Naming: **Research Workbench** is the app; **Research Engine** is the reusable backend core it's built on.

## Run

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5177`.

The local API runs on `http://127.0.0.1:8787` and stores data under `.rcc-data/`.

## Local Production Start

```powershell
npm run start:local-prod
```

This runs a production build, starts the API, and serves the built UI from the same process at `http://127.0.0.1:8787`.  
Use `RCC_DATA_DIR` in `.env` to place data in a custom location.

## Paradigm Quick Launch

**Paradigm** is the name of the local AI system; the Research Workbench remains its dashboard and research surface. Once installed, launch the current production build from any new PowerShell window with:

```powershell
paradigm
```

The `Paradigm` desktop shortcut runs the same launcher. It starts the local API/UI if needed, checks `/api/health`, then opens the dashboard in an app-style browser window. To rebuild after changing the app, run `npm run package` from this folder.

## Project layout

```
v2/
├── src/
│   ├── client/          # React UI (surfaces, hooks, components)
│   ├── server/          # Express API, hub modules, DB
│   └── shared/          # Types + Zod contracts
├── scripts/             # QA, build, launcher utilities
├── docs/                # Specs, runbooks, archive (see docs/README.md)
├── harness/             # User-test session notes + app-config.toml
├── MASTER_PLAN.md       # Remaining work by phase
├── TODO.md              # Pointer to docs/TODO_PROGRESS.md
└── package.json
```

Local data: `.rcc-data/` (gitignored). Build output: `dist/` (gitignored, run `npm run build`).

## Quality Checks

```powershell
npm test
npm run build
npm run check:bundle
```

Bundle budget thresholds can be overridden with:

- `BUNDLE_MAX_TOTAL_JS_KB` (default `900`)
- `BUNDLE_MAX_TOTAL_CSS_KB` (default `70`)
- `BUNDLE_MAX_SINGLE_CHUNK_KB` (default `500`)

## Local Data Backup

```powershell
npm run data:backup
npm run data:restore -- .rcc-backups\rcc-data-YYYY-MM-DDTHH-MM-SS-sssZ
npm run data:prune-raw
npm run data:prune-raw -- 45 --include-referenced
```

Restore creates a `pre-restore-*` backup first, then replaces `.rcc-data/`.
`data:prune-raw` removes orphaned files from `.rcc-data/files` by default.
With `--include-referenced`, it also removes referenced raw inputs older than `RAW_INPUT_RETENTION_DAYS` (or an explicit day value).

## 🌟 Comprehensive Capabilities Showcase

The Research Workbench 2.0 is a sophisticated "Thinking Environment" designed to augment human intelligence through local-first provider orchestration and modular evidence tracking.

### 🧠 Intelligence & Synthesis
- **Multimodal Depth Control**: Tailor all explanations and research outputs to specific cognitive profiles: *Child, Student, Practitioner, Expert, Socratic, Analogy, or Executive*.
- **Grounded Source Chat**: Ask complex questions across dozens of documents simultaneously with real-time **Grounding Scores** and precise hover-citations.
- **Selection Intelligence**: Highlight any text in the Reader to trigger instant deep explanations, debate points, or graph-context lookups.
- **Audio Briefings**: Generate professional **Podcast-style audio overviews** (scripts + ElevenLabs synthesis) to consume your research on the go.
- **Custom Chat Styles**: Toggle between `Analyst`, `Learning Guide`, `Podcast`, or `Study Guide` personas for varied synthesis perspectives.

### 🔍 Discovery & Ingestion
- **Omni-Locator Search**: A high-speed pointer system that answers "where is this information located?" across the web, academic catalogs, code repositories, and archives without downloading binary bloat.
- **Parallelized Ingestion**: High-performance intake for PDFs, Web (Reader Mode), Markdown, Text, and Academic citations.
- **Locator Watchlists**: Set persistent "monitoring queries" that notify you when new high-signal sources appear in your research area.
- **Quality Source Registry**: Maintain a vetted catalog of trusted domains and APIs to prioritize primary sources over secondary web noise.
- **OmniDL Integration**: Handoff complex download tasks (firmware, media, large datasets) to external specialist tools directly from the workbench.

### 📊 Visualization & Graph Analysis
- **Dynamic Knowledge Graph**: Automatically seeds a graph from your ingestion, linking sources, claims, concepts, and entities through semantic similarity and citations.
- **Visual Specifications (VisualSpecs)**:
    - **Source Coverage Maps**: Visual heatmaps of your research density.
    - **Concept Maps**: Relationship graphs for cross-document entities.
    - **Claim-Evidence Matrices**: Tabular verification of which sources support or refute specific claims.
    - **Source Timelines**: Chronological reconstruction of events from fragmented source data.
    - **Learning Paths**: Sequential curriculum generation for complex topics.
- **Canvas View**: A flexible, mountable surface for organizing artifacts, notes, and graph nodes in a spatial layout.

### 🕵️ Evidence & Verification
- **Claim Extraction**: Automatically identify testable claims within any ingested document.
- **Evidence Benchmarking**: Track the **Support Status** (`Supported`, `Weak`, `Unsupported`, `Conflicting`, `Needs Verification`) for every major claim in your project.
- **Conflict Resolution**: Specialized UI for identifying when two primary sources contradict each other, highlighting the exact passages of disagreement.
- **Trust Labels**: Categorize every piece of data as `Primary Source`, `User Note`, `Derived Summary`, or `Unverified Claim`.

### 🤖 Autonomous Research Agents
- **Role-Based Agent Runs**: Deploy agents with specialized cognitive roles:
    - **Scout**: Aggressive discovery and filtering.
    - **Skeptic**: Stress-tests claims and hunts for conflicting data.
    - **Synthesizer**: Merges disparate findings into a unified report.
    - **Visualizer**: Generates complex diagrams and data tables.
- **Approval Gates & Budgets**: Run agents with "Guided" or "Autonomous" levels, with strict step/call budgets and human-in-the-loop approval for external actions.

### 🔒 Privacy & Security Model
- **Local-First Architecture**: Your research database, original files, and personal notes never leave your machine.
- **Egress Gates**: Mandatory policy checks before any source text is sent to a remote LLM or search provider.
- **Hardened Fetcher**: Safe web ingestion that blocks private network ranges (SSRF protection) and enforces strict resource limits.
- **Secret Redaction**: Automatic stripping of API keys and sensitive patterns from all logs and error reports.

### 📦 Portability & Exports
- **Project Bundles**: Full-fidelity exports including every note, agent trace, and graph edge, with intelligent ID remapping for safe importing.
- **Obsidian Sync**: Export your research foundation directly into a linked Markdown vault with full metadata preservation.
- **Structured Outputs**: Generate `Deep Research Reports`, `Briefings`, `FAQ Sheets`, `Glossaries`, and `Data Tables`.

## Provider Keys

Optional provider environment variables:

- `GEMINI_API_KEY` or `GEMINI_API_KEYS` for explanations, source chat, artifacts, and audio scripts.
- `EXA_API_KEY`, `BRAVE_API_KEY`, `FIRECRAWL_API_KEY`, `YOU_API_KEY`, and `TAVILY_API_KEY` for web discovery.
- `Wayback CDX` and `crt.sh` are available without API keys for metadata-only archive/certificate discovery.
- `ELEVENLABS_API_KEY` and optional `ELEVENLABS_VOICE_A` / `ELEVENLABS_VOICE_B` for MP3 audio overviews.
- Optional local locator external-adapter settings:
- `LOCATOR_EXTERNAL_TOOLS_ENABLED=1` to enable local external tool adapters.
- `LOCATOR_EXTERNAL_TOOL_TIMEOUT_MS` and `LOCATOR_EXTERNAL_TOOL_MAX_STDOUT_BYTES` for execution safety limits.
- `LOCATOR_SPIDERFOOT_CMD` and optional `LOCATOR_SPIDERFOOT_ARGS`.
- `LOCATOR_CRAWL4AI_CMD` and optional `LOCATOR_CRAWL4AI_ARGS`.
- `LOCATOR_THEHARVESTER_CMD` and optional `LOCATOR_THEHARVESTER_ARGS`.
- `LOCATOR_SHERLOCK_CMD` and optional `LOCATOR_SHERLOCK_ARGS`.
- `LOCATOR_RECONNG_CMD` and optional `LOCATOR_RECONNG_ARGS`.
- `LOCATOR_PASTEPWN_CMD` and optional `LOCATOR_PASTEPWN_ARGS`.
- `LOCATOR_TORBOT_CMD` and optional `LOCATOR_TORBOT_ARGS`.
- `LOCATOR_CRYPTO_TRACER_CMD` and optional `LOCATOR_CRYPTO_TRACER_ARGS`.

## Interactive Playwright Locator Assist

`/api/search/locate` now supports optional interactive-assist execution for login/form-gated targets:

- `interactive.enabled`: turn on Playwright assist
- `interactive.mode`: `plan`, `live`, or `both`
- `interactive.approvedDomains`: required domain scope for live execution
- `interactive.maxTargets` / `interactive.timeoutMs`: execution limits

Plan mode adds step-by-step handoff instructions only.  
Live/Both mode runs local headless Playwright form inspection and attaches detected form metadata to `locatorHints.playwright`.

PDF text extraction is implemented through local upload. Full page rendering with coordinate-stable PDF highlight anchoring is the next build slice.

Set `ELEVENLABS_API_KEY` and optional `ELEVENLABS_VOICE_A` / `ELEVENLABS_VOICE_B` to generate MP3 audio overviews. Without a key, the app still creates the podcast script and artifact.

## Additional Docs

- [Documentation index](docs/README.md)
- [Release Checklist](docs/RELEASE_CHECKLIST.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Update Instructions](docs/UPDATE_INSTRUCTIONS.md)
- [User Guide](docs/USER_GUIDE.md)
- [Test Strategy](docs/TEST_STRATEGY.md)
- [QA Audit Skill](docs/QA-SKILL.md)
- [Sample Demo Projects](docs/SAMPLE_DEMO_PROJECTS.md)
- [OmniDL Locator Integration](docs/OMNIDL_LOCATOR_INTEGRATION.md)

## Periodic watchlist scanning

Watchlists can keep a project's sources and knowledge graph current without a click:

- Create or PATCH a watchlist with `standingEgressApproval: true` (lets scheduled runs reach external providers; the project's egress mode must be `allow_configured_providers`) and `autoIngest: true` (ingests up to 10 new results per run, then resyncs the graph). Both default to off.
- The scheduler runs inside the API server. `RCC_WATCHLIST_TICK_MINUTES` (default 5) sets how often it looks for due watchlists; `RCC_WATCHLIST_SCHEDULER=off` disables it.
- Manual triggers: `POST /api/projects/:id/watchlists/:watchlistId/run` and `POST /api/projects/:id/watchlists/run-due`.
- Open-access full text is preferred when known: arXiv abs pages map to the PDF and PMC articles to Europe PMC's JATS XML (PMC itself disallows crawlers). Video and social hosts are never auto-ingested.
- Limits: `RCC_MAX_PAGE_MB` (default 5), `RCC_MAX_PDF_MB` (default 64).
- OmniDL: `OMNIDL_URL` (default `http://127.0.0.1:7777`); the bearer token is read from `OMNIDL_TOKEN` or the daemon's local `/setup` handshake.
- Locate results carry `locatorHints.doi` and `locatorHints.relevance`; clearly off-topic external results get `lowRelevance: true` and are skipped by auto-ingest.

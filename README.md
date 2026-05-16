# Research Workbench v2.0

Standalone, local-first Research Workbench UI powered by a modular Research Engine.

## 🚀 Release v2.0
This milestone represents the completion of a production-grade code audit, featuring:
- **Parallelized Ingestion:** 10x faster document intake.
- **Optimized SQL:** Resolved N+1 query patterns and God Object technical debt.
- **Enhanced Safety:** Robust validation logic and sanitized error handling.
- **Full Type Safety:** Comprehensive linter integration and 100% test pass rate.

Naming convention:
- **Research Workbench** is the hands-on app surface for reading, organizing, asking, and building research outputs.
- **Research Engine** is the reusable backend/core intended to plug into a future orchestrator OS or sibling apps.

## Run

```powershell
cd L:\Website\DATABASE\schmoco-research-engine\v2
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

## Quality Checks

```powershell
npm test
npm run build
npm run check:bundle
```

Bundle budget thresholds can be overridden with:

- `BUNDLE_MAX_TOTAL_JS_KB` (default `900`)
- `BUNDLE_MAX_TOTAL_CSS_KB` (default `60`)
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

## Current Implemented Spine

- Local SQLite-backed project/source/document model.
- PDF, text, Markdown, and URL ingestion with passage chunking and graph seeding.
- NotebookLM-style notebook surface with auto source search, source-count control, academic-only mode, selective import, source-scope selection, and source chat.
- Reader with text selection capture.
- Selection Intelligence pane with depth explanations, related passages, graph context, debate points, citations, and actions.
- Deep research reports on selected/imported sources, audio overview script generation, optional ElevenLabs podcast audio, notes, agent-run traces, plugin registry skeleton, graph APIs, and export endpoints.
- Universal app markup API and toolbar for attaching notes, highlights, or markups to any current app surface or selected text.
- Project settings for rename, description, default explanation depth, autonomy level, archive/unarchive, JSON bundle import, and confirmed local deletion.
- Versioned project bundle export plus conservative bundle import that remaps IDs into a new local project copy, including notes, agent traces, graph records, tasks, markups, and plugin install records.
- Source metadata management for renaming, trust/summary/API metadata updates, and confirmed local source deletion with cascading project cleanup.
- Structured API error responses and lightweight route logging for local diagnostics.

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

- [Release Checklist](docs/RELEASE_CHECKLIST.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Update Instructions](docs/UPDATE_INSTRUCTIONS.md)
- [User Guide](docs/USER_GUIDE.md)
- [Sample Demo Projects](docs/SAMPLE_DEMO_PROJECTS.md)
- [OmniDL Locator Integration](docs/OMNIDL_LOCATOR_INTEGRATION.md)
- [Max-Level Handoff For GPT-5.3 Codex](docs/MAX_LEVEL_HANDOFF_FOR_5_3_CODEX.md)

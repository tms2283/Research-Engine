# Research Command Center 2.0

Standalone, local-first prototype for the Research Command Center blueprint.

## Run

```powershell
cd L:\Website\DATABASE\schmoco-research-engine\v2
npm install
npm run dev
```

Open `http://127.0.0.1:5177`.

The local API runs on `http://127.0.0.1:8787` and stores data under `.rcc-data/`.

## Local Data Backup

```powershell
npm run data:backup
npm run data:restore -- .rcc-backups\rcc-data-YYYY-MM-DDTHH-MM-SS-sssZ
```

Restore creates a `pre-restore-*` backup first, then replaces `.rcc-data/`.

## Current Implemented Spine

- Local SQLite-backed project/source/document model.
- PDF, text, Markdown, and URL ingestion with passage chunking and graph seeding.
- NotebookLM-style notebook surface with auto source search, source-count control, academic-only mode, selective import, source-scope selection, and source chat.
- Reader with text selection capture.
- Selection Intelligence pane with depth explanations, related passages, graph context, debate points, citations, and actions.
- Deep research reports on selected/imported sources, audio overview script generation, optional ElevenLabs podcast audio, notes, agent-run traces, plugin registry skeleton, graph APIs, and export endpoints.
- Universal app markup API and toolbar for attaching notes, highlights, or markups to any current app surface or selected text.
- Project settings for rename, description, default explanation depth, autonomy level, JSON bundle import, and confirmed local deletion.
- Versioned project bundle export plus conservative bundle import that remaps IDs into a new local project copy, including notes, agent traces, graph records, tasks, markups, and plugin install records.
- Source metadata management for renaming, trust/summary/API metadata updates, and confirmed local source deletion with cascading project cleanup.
- Structured API error responses and lightweight route logging for local diagnostics.

PDF text extraction is implemented through local upload. Full page rendering with coordinate-stable PDF highlight anchoring is the next build slice.

Set `ELEVENLABS_API_KEY` and optional `ELEVENLABS_VOICE_A` / `ELEVENLABS_VOICE_B` to generate MP3 audio overviews. Without a key, the app still creates the podcast script and artifact.

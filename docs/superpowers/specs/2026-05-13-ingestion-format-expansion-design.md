# Ingestion Format Expansion Design

Date: 2026-05-13

Purpose: specify the remaining Phase D ingestion work: DOCX, EPUB, CSV/TSV/XLSX, image/OCR, audio/transcript, ingestion job state, re-ingestion, and format-specific metadata.

## Status

Ready for implementation planning. This spec does not add new dependencies by itself. Implementation should prefer libraries already present in `package.json` and bundled workspace runtimes where practical.

## Goals

- Support more source types without weakening the existing safe-ingestion boundary.
- Preserve enough structure for retrieval, citation, and evidence workflows.
- Make ingestion status explicit, retryable, and inspectable.
- Keep all raw inputs under controlled data directories.
- Avoid silent data loss when re-ingesting changed sources.

## Current Baseline

Already implemented:

- source records with kind/title/URI/hash/trust/status/metadata;
- document and passage records;
- URL/text/Markdown/PDF ingestion;
- hardened remote fetch policy;
- raw-input retention strategy;
- canonical URL and file-hash dedupe;
- extraction quality score and warnings;
- source audit surface with recent events.

## Locked Defaults For First Implementation Slice

- Implement formats in this order: DOCX, CSV/TSV, XLSX, EPUB, transcript text.
- Do not implement OCR or audio transcription unless a local or already-approved provider path is already available in the repo.
- Reuse `sources.status` for ingestion state before adding any new job table.
- Preview/sample row cap for structured data is 25 rows.
- Do not add row-window spreadsheet passage indexing in the first slice unless a retrieval test proves it is needed.
- Re-ingestion must preserve existing user-created records and create new document records when content materially changes.

## Format Requirements

### DOCX

DOCX ingestion should extract:

- headings;
- paragraphs;
- tables as Markdown-like text blocks;
- footnotes/endnotes when available;
- document properties when safely readable;
- comments only if the parser exposes them without macro execution.

Rules:

- never execute macros;
- preserve source kind as `docx`;
- store extraction method and warnings;
- preserve section headings so passage headings are meaningful.

Preferred approach: use the existing `mammoth` dependency first. Do not add another DOCX dependency in the first slice unless `mammoth` blocks a concrete acceptance criterion.

### EPUB

EPUB ingestion should extract:

- title/author metadata;
- table of contents;
- chapter order;
- chapter headings;
- readable text;
- stable chapter anchors when available.

Rules:

- treat EPUB as an archive format and validate paths before reading entries;
- ignore scripts/styles/media for text indexing;
- store chapter-level metadata for future reader navigation.

### CSV/TSV/XLSX

Structured table ingestion should not flatten everything into a single paragraph.

Extract:

- sheet/table names;
- column headers;
- row counts;
- inferred column types;
- sample rows;
- compact table summary passages;
- optional row-window passages for retrieval.

Rules:

- preserve enough table schema to answer "which column/row supports this?";
- avoid indexing huge tables row-by-row by default;
- cap preview/sample rows;
- store structured metadata in `source.metadata` and `document` metadata where available.

Preferred approach:

- CSV/TSV: existing `csv-parse`.
- XLSX: use bundled workspace libraries or add a small dependency only after license review. Do not add a heavy spreadsheet framework in this phase.

### Image/OCR

Image ingestion should be optional and clearly configured.

Extract:

- image metadata;
- OCR text if an OCR provider is configured;
- OCR confidence and page/region hints where available.

Rules:

- no OCR dependency should be mandatory for basic app startup;
- when OCR is unavailable, store the image source with a clear "OCR unavailable" status/warning;
- never shell out to a binary without controlled paths and documented install requirements.

### Audio/Transcript

Transcript ingestion should be implemented before audio transcription.

Transcript text:

- preserve speaker labels when present;
- preserve timestamps when present;
- chunk by speaker turn/time window;
- support `.txt`, `.md`, `.vtt`, and `.srt` in the first slice.

Audio files:

- store file metadata;
- mark transcription as unavailable unless a local or configured provider exists;
- transcription provider choice must follow the egress model.

## Ingestion Job State

Add explicit states:

- `queued`
- `fetching`
- `extracting`
- `chunking`
- `embedding`
- `ready`
- `failed`
- `retryable`

The existing `sources.status` field should hold the current state for the first slice. Add a separate job table only when the same implementation slice introduces real asynchronous/background processing.

Each state transition should create an activity event with:

- source ID;
- state;
- timestamp;
- retryability;
- warning count;
- user-safe message.

## Re-Ingestion

Re-ingestion should:

- preserve original source ID;
- create a new document record when content materially changes;
- keep previous document/passages for audit until a cleanup policy exists;
- compare old/new hashes;
- attempt anchor remapping for selections when exact text still exists;
- record warnings for orphaned selections.

Do not overwrite user notes, selections, claims, or citations silently.

## Dedupe Policy

Keep current dedupe layers:

1. canonical URI;
2. content/file hash;
3. source-specific stable identifier where available.

Add format-specific identifiers:

- DOCX: file hash and document properties if safe.
- EPUB: title/author/identifier metadata plus file hash.
- CSV/XLSX: file hash plus sheet/table signature.
- transcripts: file hash plus source URI.

## Retrieval Compatibility

Every format must produce passages with:

- source ID;
- document ID;
- ordinal;
- heading or structural label where possible;
- content;
- char offsets if meaningful;
- token estimate;
- extraction metadata.

For tables, first-slice passages should represent:

- table summary;
- schema;
- named sheets.

Selected row-window passages are deferred unless a later retrieval slice proves they are necessary.

## UI Requirements

Future UI work should use the repo's frontend workflow from `AGENTS.md`.

UI should show:

- source kind;
- ingestion status;
- extraction method;
- quality warnings;
- retry button when retryable;
- structured metadata summary for tables/books/transcripts;
- clear unsupported-state messages for OCR/transcription when no provider is configured.

## Acceptance Criteria

- Each new format has unit/service tests with small fixtures.
- Malformed files fail with user-safe errors.
- Unsupported optional capabilities show clear warnings rather than crashing.
- No parser executes embedded code or trusts archive paths.
- Re-ingestion does not delete user-created records.
- `npm test` and `npm run build` pass.

## Non-Goals

- No full spreadsheet editor.
- No rich EPUB reader in the first slice.
- No mandatory OCR or transcription service.
- No background queue daemon unless the separate performance/job-queue slice implements it.

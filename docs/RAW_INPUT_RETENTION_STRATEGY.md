# Raw Input Retention Strategy

Date: 2026-05-12

## Goal

Keep ingestion reprocessing possible while preventing unbounded growth of `.rcc-data/files`.

## Storage model

- Uploaded raw files (PDF/DOCX payloads) are written to `.rcc-data/files`.
- `documents.raw_path` stores the file reference.

## Cleanup controls

Maintenance command:

```powershell
npm run data:prune-raw
```

Default behavior:

- Removes orphaned files in `.rcc-data/files` that are no longer referenced by any `documents.raw_path`.

Age-based referenced-file pruning (explicit opt-in):

```powershell
npm run data:prune-raw -- 45 --include-referenced
```

- Removes files still referenced in `documents.raw_path` when document age exceeds the specified days.
- If day count is omitted, `RAW_INPUT_RETENTION_DAYS` from environment is used (default `30`).

## Safety stance

- Default mode is conservative (orphan-only).
- Referenced-file pruning requires explicit `--include-referenced`.
- Teams needing long-term reprocessing should avoid referenced-file pruning or set high retention windows.

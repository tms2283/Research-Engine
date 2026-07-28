# Research Command Center v2 Memory

**Last updated:** 2026-07-18

> **Authoritative session state:** [`HANDOFF.md`](HANDOFF.md)  
> **Live sprint checklist:** [`docs/TODO_PROGRESS.md`](docs/TODO_PROGRESS.md)  
> **Roadmap dashboard:** [`MASTER_PLAN.md`](MASTER_PLAN.md)  
> This file is a historical progress ledger. Do **not** treat verification numbers below HANDOFF as current.

## Current verified state (pointer — see HANDOFF)

Track A local-web release candidate is **GO** (signed 2026-07-17). Re-verify with:

```powershell
npm run lint
npm test -- --maxWorkers=2
npm run check:bundle
npm audit --omit=dev
```

As of the 2026-07-18 residual close-out: lint PASS, **248/248** tests, bundle budget PASS. See HANDOFF for the signed GO cut.

## Active Workspace

**Canonical path (Track A only):** `L:\AIS\schmoco-research-engine\v2`  
Boundary: `docs/TRACK_A_BOUNDARY.md`. Track B (Brain/MemoryLog/Postgres) is out of scope for Scholar runtime.

## Project Summary

Local-first research workbench: discover → ingest → read/annotate → grounded synthesis → evidence/graph/learning → export. Optional OmniDL handoff for restricted capture.

## Current Tech Stack

- Frontend: React 18, TypeScript, Vite, custom CSS, lucide-react
- Backend: Express, TypeScript, SQLite (better-sqlite3)
- Parsing: Cheerio, pdf-parse, mammoth, csv-parse, JSZip (EPUB/XLSX), optional tesseract OCR
- Validation: Zod shared contracts
- Tests: Vitest + scripted Playwright e2e/drills/smoke

## Progress Log (historical)

### 2026-07-18 — Eval remediation + residual close-out

- Retrieval config: `minScore` / `sourceScope` / `requireCitations` enforced + golden tests
- Ingestion: DOCX / EPUB / transcript / TSV / XLSX; OCR/audio unavailable states
- services.ts: visuals, discovery, refresh, vault, flashcards, publicConfig → hub
- Scale: source list pagination + Notebook “Show more”; release drills
- Ledger hygiene: this file remains a pointer — see HANDOFF for **248/248** verification

### 2026-07-17 — Deployment GO (local web)

See HANDOFF. Full predeploy gate + browser E2E passed.

### 2026-07-02 — Auto Research outline-first MVP

- Outline + run APIs, Agents/AutoResearch surfaces, Smart Mode, report artifacts
- Historical note: suite was 157 tests at that cut (superseded)

### Earlier history

Older May–June entries remain in git history. Prefer HANDOFF + MASTER_PLAN Completion Dashboard for current slice status.

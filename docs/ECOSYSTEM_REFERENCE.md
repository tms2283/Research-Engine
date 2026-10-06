# Scholar — Integration Reference (Track A Only)

**Boundary doc:** [`docs/TRACK_A_BOUNDARY.md`](TRACK_A_BOUNDARY.md) — read this first. Track B (Brain, MemoryLog, central orchestrator) is **out of scope** for this repo.

**Canonical workspace:** `L:\AIS\schmoco-research-engine\v2`

---

## Scholar's Role

| Owns | Delegates to |
|------|----------------|
| Discovery curation, locator pointers, trust labels | OmniDL for bypass/capture |
| Ingestion of safe/local content, passage graph | OmniDL for restricted URLs |
| Depth engine, visuals, audio, evidence, artifacts | — (local providers in-app) |
| Project bundles, Obsidian export | — |
| AIS API for extension (define, explain, humanize) | — |

**Ports:** API `127.0.0.1:8787`, Vite dev `5177`, data `.rcc-data/`

---

## Integration Checklist (Before Merging Changes)

- [ ] No new direct fetch for paywalled/restricted content — use `captureViaOmniDL` or locator `omni_dl` handoff
- [ ] Extension AIS routes remain backward-compatible (`/api/ais/*`)
- [ ] Locator contract unchanged or versioned (`POST /api/search/locate`)
- [ ] Shared types in `src/shared/types.ts`, contracts in `src/shared/contracts.ts`
- [ ] `npm run lint` and `npm test` pass (no verification bypass)
- [ ] No Track B dependencies introduced (Core Brain, MemoryLog writes, central PG)

---

## Optional Sibling Hooks (Not Required to Run Scholar)

| App | Path | When used |
|-----|------|-----------|
| OmniDL | `L:\AIS\OmniDL` | Capture payloads, vault refs, bypass |
| Extension | `L:\AIS\OmniDL\apps\extension` | AIS menu → `/api/ais/*` |
| POP | `X:\PROJECTS\Projects\POP_APP` | OS-wide Save/Extract → `POST /api/pop/capture` (Scholar is the notebook; POP is capture only) |

Cartographer, RoundTable, Core Brain, SCF, subscription cockpit — **parked for Scholar**; do not wire unless explicitly requested. (Clarity = mental-health app; unrelated to Scholar.)

---

## Anti-Patterns

- Duplicate article extraction logic (OmniDL is canonical for capture)
- Scholar-side bypass or evasion code
- Hardcoded provider keys in client bundle
- Cross-app direct database reads
- Track B orchestration or MemoryLog as a Scholar runtime requirement

---

*Last updated: 2026-06-27 — Track A standalone boundary enforced.*

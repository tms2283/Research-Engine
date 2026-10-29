# Track A Boundary — Standalone Research Workbench

**Scope:** This repository (`schmoco-research-engine/v2`) is **Track A only**: a local-first personal research workbench.

**Out of scope (Track B — do not implement here):**
- Central Brain orchestrator (`core/server`)
- MemoryLog / LearningService as runtime requirements
- Central Postgres knowledge graph adoption
- Agent-governed "Cognitive OS" wiring
- Behavioral signal processing (Clarity/BAPS) as mandatory runtime
- Multi-app orchestration beyond optional hooks

Track B code and docs may exist elsewhere under `L:\AIS\` but **must not drive Scholar implementation, handoffs, or acceptance criteria**.

---

## Track A — What Scholar Owns

- Projects, sources, passages, selections, graph, evidence, artifacts
- Discovery/locator (find, rank, point — not bypass)
- Safe ingestion (web/PDF/text/markdown where allowed)
- Reader, synthesis, depth/explain, export bundles
- AIS API for the browser extension (`/api/ais/*`)

**Data:** Local SQLite in `.rcc-data/` — no central DB required.

---

## Optional Integration Hooks (Track A only)

These are **contracts**, not dependencies on Track B:

| Partner | Role | Contract |
|---------|------|----------|
| **OmniDL** | Capture/bypass for restricted URLs | `captureViaOmniDL`, locator `recommendedHandler: "omni_dl"` |
| **Extension** | In-page UI | `/api/ais/*` on port 8787 |
| **POP** | OS/web capture of selections | `POST /api/pop/capture`, vault `save-selection` — Scholar stores notes/sources; POP does not replace the Scholar GUI |

Do **not** add direct fetch for paywalled content in Scholar. Route through OmniDL.

---

## Canonical Workspace

```
L:\AIS\schmoco-research-engine\v2
```

Deleted duplicate Scholar trees (2026-06-27):
- `X:\VAULT\v2`
- `L:\Website\DATABASE\schmoco-research-engine`
- `L:\Website\MANUS2\DATABASE\schmoco-research-engine`
- `L:\MyDrive\v2`
- `L:\AIS_Grok\schmoco-research-engine`
- Legacy pre-v2 folders under this repo root: `desktop/`, `nexus/`, `artifacts/`

---

## Completeness rule

Track A research is unbounded once the core workbench is verified and sufficiently complete.

Track B stays outside this repository. The sentence above is the completeness rule for research inside Track A. It does not say the workbench is already complete.

*For ecosystem-wide context (including parked Track B), see `L:\AIS\HANDOFF.md` — but Scholar agents should treat this file as the execution boundary.*

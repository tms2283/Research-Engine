# BP — Blueprint Review: Research Command Center v2
**Architect:** Gemini BP v1.0
**Date:** 2026-05-28

---

## PHASE 1 — Understand the Intent
Research Command Center v2 is a **local-first research workbench** designed to synthesize the organization of Obsidian with the proactive discovery and grounding of NotebookLM. Its fundamental purpose is to enable users to discover, ingest, and reason over high-quality sources without cloud-dependency, turning raw information into verifiable research artifacts. The one thing it must do well above all else is **maintain a high-fidelity chain of evidence from source to synthesis.**

---

## PHASE 2 — The Ideal vs. The Reality

### The Ideal
An ideal version would be a **strictly modular event-driven architecture**.
- **Core Domain:** A shared "Evidence Kernel" that manages the immutable relationship between Passages, Selections, and Citations.
- **Provider Layer:** A pluggable adapter system where Discovery, Extraction, and Intelligence providers are treated as interchangeable utilities.
- **Frontend:** A set of autonomous "Surfaces" that communicate via a central project context, keeping the core "App Shell" thin and purely orchestrational.

### The Reality: "The Architectural Schism"
The project is currently caught between two eras.
- **Service Monolith vs. Bounded Contexts:** There is a heavy "Spine" (`services.ts`) that is being slowly dismantled into a modular directory (`src/server/services/`). This creates a "dual-wiring" problem where some logic is modern and modular (Locator) while other parts are legacy and monolithic (General project management).
- **The Frontend Bloat:** `App.tsx` remains a massive monolithic orchestrator (2600+ lines). While hooks are being extracted, the component still carries too much state and layout logic, making it a high-friction area for UI iteration.
- **Spine Integrity:** The project HAS a clear spine—the SQLite schema and Zod contracts—which is its strongest asset. However, the logic *around* that spine is currently a "patchwork" of refactors.

---

## PHASE 3 — The Archaeology Report

### Redundancy
- **Discovery vs. Locator:** We have two parallel systems for finding sources. `academicDiscovery.ts` (Legacy) and `services/locator/` (Modern) do significantly overlapping work.
- **Type Duplication:** `src/client/api.ts` contains manual re-declarations of types that exist in `src/shared/types.ts`. This is a classic "Fossil" from an era before shared contracts were fully enforced.

### Bloat
- **Visual Specs:** The `visualSpecs.ts` system is highly specific and deterministic. While powerful, it adds significant server-side complexity to what could be frontend-driven visualization logic, potentially overengineering the "Explanation" phase.

### Fossils
- **monolith-services.ts:** The remains of the original service monolith still host critical logic, acting as a "gravity well" that prevents full modularization.
- **Mocked Seams:** There are several test-only seams injected into production files that should be handled by a proper DI (Dependency Injection) or registry system.

### Seams
- **The "Locator" Seam:** The new modular locator logic in `src/server/services/locator/` is technically superior but feels "bolted on." It has its own registry and capabilities, while the rest of the app uses the older `Discovery` pattern.

---

## PHASE 4 — The Pain Point Forecast

- **Friction Point 1: The "Everything" Component:** `App.tsx` will eventually become unmaintainable. Any change to a single surface (like the Canvas) risks breaking the global state of the entire workbench.
- **Friction Point 2: Contract Brittleness:** Because the frontend manually re-declares types, any change to the database schema will require two manual updates (Shared Types + Client API), leading to the exact desync seen in the recent refactor.
- **Friction Point 3: Search Confusion:** Users will experience friction between "Discovering" (finding new stuff) and "Locating" (finding specific things). The UI currently treats these as separate surfaces/tabs, but for a researcher, they are part of a single "Sourcing" flow.

---

## PHASE 5 — The Sketch: "The Evidence Kernel"

If redesigned today, the project would be refined into:

### 1. The Evidence Kernel (Core)
A tiny, high-integrity core responsible ONLY for the **Project -> Source -> Passage -> Selection** graph. This is the source of truth. All other features (Agents, Artifacts, Learning) are "Consumers" of this kernel.

### 2. The Unified Discovery Hub
Merge `Discovery` and `Locator` into a single **"Sourcing Service"**.
- One registry for ALL providers (Academic, Web, Local, External Tools).
- One pipeline: `Query -> Plan -> Fetch -> Normalize -> Dedupe -> Ingest`.

### 3. The Surface-First Frontend
Empty out `App.tsx` entirely. 
- Use a **Plugin/Surface Architecture** where `Notebook`, `Reader`, `Canvas`, etc., are truly independent modules.
- The `App Shell` should only manage **Active Project**, **Navigation**, and the **Toast/Dialog** queues.

### 4. Direct Contract Consumption
Remove all type declarations from `api.ts`. The frontend should import types directly from `shared/types.ts`. If the server changes, the frontend *must* fail to compile immediately, preventing silent "False Completion" states.

---
**Vision Summary:** The power of RCC v2 lies in its evidence-grounding. The complexity is currently in its "wiring." By collapsing the Schism (monolith vs. modular) and enforcing direct contract consumption, we can cut the complexity in half while doubling the reliability of the evidence chain.

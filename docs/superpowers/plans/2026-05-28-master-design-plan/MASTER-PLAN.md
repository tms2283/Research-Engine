# Master Design Plan: Research Command Center v2
**Architect:** The Master Planner + Genius Mode
**Case ID:** plan-20260528-rcc-v2-rebirth
**Status:** DESIGN COMPLETE (Phase 1-6)

---

## 1. Design Purpose
Research Command Center v2 is a **living evidence ecosystem** that transforms the chaos of information into the structural integrity of **verifiable truth**.

## 2. The Crux
The single most important decision is the **Collapsing of the Contract Schism**. The design must force the frontend and backend to inhabit the same immutable type-geometry, or the "Evidence Chain" will remain brittle and prone to silent failures (as seen in the ~512 error cascade).

## 3. Master Concept: "The Fractal Grounding"
Every node in the system (Source, Passage, Claim, Artifact) must be **self-similar in its grounding**. A claim is only valid if it mirrors the passage; an artifact is only valid if it mirrors the claims. Grounding is not a "feature"—it is the **Topology of the System**.

---

## 4. Phase 1-2: Listening & Excavation (The Problem Space)
*   **The Intent:** Local-first research that survives "Cloud Starvation."
*   **The Tensions:** 
    *   **Modular vs. Monolith:** The system is "half-transformed," leading to orphaned logic in `locator/`.
    *   **Manual vs. Auto:** Multi-agent workflows (Architect -> Implementer) are failing because of "False Completion" (marking tasks done without verification).
    *   **Type Fragmentation:** The frontend is a "fossilized" clone of the backend, not a live consumer.

---

## 5. Phase 3-4: Conceptual Architecture (The Vision)

### Domain A: The Immutable Kernel (The Spine)
*   **Role:** Sole authority for the SQLite schema and Zod contracts.
*   **Responsibility:** Enforce the "Grounding Geometry."
*   **Pattern:** **Contract-First Development.** If `shared/types.ts` doesn't compile, the universe stops.

### Domain B: The Unified Sourcing Hub (The Nervous System)
*   **Role:** Synthesize `Discovery` and `Locator` into a single reactive pipeline.
*   **Mechanism:** **Provider Swarms.** Instead of sequential adapters, use a capability-based registry where any provider (Academic, Web, Local) can bid on a "Research Intent."
*   **Flow:** `Intent -> Planning -> Swarm -> Dedupe -> Grounded Import`.

### Domain C: The Surface-First Interface (The Skin)
*   **Role:** Autonomous, context-aware workspaces.
*   **Refinement:** **Surface Independence.** The `App.tsx` monolith is dismantled. The `Canvas`, `Reader`, and `Notebook` become "Sub-Apps" that subscribe to a shared **Project Signal**.

---

## 6. Phase 5: Refinement (Genius-Mode Enhancements)

### Enhancement 1: Emergent Topic Swarms
Instead of static "Watchlists," the system should detect **Conceptual Convergence**. If multiple sources mention a new term, the system automatically elevates it to a "Candidate Concept" without user prompting.

### Enhancement 2: The "Shadow" Verification Loop
Implement a background "Integrity Daemon." It periodically runs `tsc` and `vitest` in a separate process/worker and updates a **System Health Badge** in the UI. No more "False Completions."

### Enhancement 3: Multi-Dimensional Grounding
In the `Reader`, show a **"Grounding Heatmap"**. Passages with high citation-density glow; "Orphaned Text" (text not yet used in any claim or artifact) remains dim. This visualizes the "Unmined Evidence."

---

## 7. Phase 6: Builder Handoff Brief

### Core Intent
The system must feel **unbreakable**. The user should trust the citation trail as much as they trust their own eyes.

### Non-Negotiables (The "Death" List)
1.  **Direct Type Import:** `src/client/api.ts` MUST NOT declare types. It must import them from `shared/types.ts`.
2.  **Mapper Fidelity:** Database mappers (`rowProject`, etc.) MUST be updated before any new feature work.
3.  **Unified Locator:** The distinction between `Discovery` and `Locator` must be erased at the service level.

### Flexible Zones
*   The exact SVG routing in the `Canvas` is secondary to the correctness of the nodes.
*   The specific local model (Gemma vs. Llama) is interchangeable as long as it respects the **Grounding Prompt**.

### Critical User Journey
1.  User enters a "vague research intent."
2.  The **Unified Sourcing Hub** plans a multi-provider strategy.
3.  The **Fractal Grounding** daemon ensures every result is deduped by `hash` and `URI`.
4.  The **Grounding Heatmap** shows the user exactly what they haven't read yet.

### Decision Note: The "Trunk" Recovery
We will not fix the ~512 errors one-by-one. We will **Reconcile the Spine** (Shared Types) first. This will collapse ~80% of errors instantly, leaving only the "Leaf" integration work.

---
**Architect's Final Note:** This is no longer a prototype. This is a fortress for the truth.

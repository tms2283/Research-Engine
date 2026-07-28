# Status Report: Locator & Watchlist Architectural Refactor

**Date:** 2026-05-27
**Subject:** Assessment of uncommitted architectural changes in `v2/src/server/services/locator`.
**Status:** **CRITICAL INCOMPLETE** (High Potential / High Friction)

---

## 1. Executive Summary
The codebase currently contains a "half-finished" but highly sophisticated architectural refactor. It transforms the app from a simple "Search & Fetch" tool into a **Strategic Discovery Engine**. However, because it was uncommitted and incomplete, it has left the project in a non-compiling state with ~512 TypeScript errors and ~38 failing server tests.

## 2. What was the refactor supposed to do?
The refactor moves the engine toward a **"Query Planning"** model. Instead of just sending your topic to a search engine, it now:
- **Intelligent Planning:** Uses a `LocatorQueryPlan` to generate multiple "strategy variants" (e.g., if you search for a "whitepaper," it automatically adds `filetype:pdf` strategies; if you search for "security," it adds vulnerability database strategies).
- **Specialized Provider Registry:** Sets up a modular system for 36+ specialized providers (Wayback Machine, SEC EDGAR, ClinicalTrials, Shodan, etc.), moving away from a monolithic service.
- **Agentic Watchlists:** Implements a "Topic Monitoring" system where the app can autonomously track a query, detect new results over time, and alert you to "deltas" in your research.
- **Risk & Security Aware:** Adds a "Sensitivity" layer (Metadata-only, Manual Review, etc.) for high-stakes research.

## 3. How bad is the current state?
**Realistically: High Complexity.**
- **Type Mismatch:** The core `types.ts` file was never updated to support the 40+ new interfaces required by the new logic.
- **Schema Drift:** The database expects a simple `sources` table, but the code is trying to write to `locator_watchlists`, `locator_watchlist_hits`, and `locator_watchlist_events` which don't exist in the current SQL schema.
- **UI Breakage:** The frontend is calling old "monolithic" endpoints that the backend has deleted or renamed.

## 4. Value Proposition: Repair vs. Rollback

### Path A: Rollback to Stable v2.0.0
- **Pros:** 100% working app in 5 minutes. Tests pass. You can use it immediately.
- **Cons:** You lose the "Agentic" planning and Watchlist features. The app remains a "reactive" search tool rather than an "active" research agent.

### Path B: Repair and Finish (The "Master Coder" Path)
- **Pros:** The app becomes significantly more powerful. It will be able to find resources you didn't explicitly ask for by "reasoning" about the query. It will accurately identify duplicates across different providers (e.g., finding the same paper on both arXiv and PubMed).
- **Cons:** It will take a concerted effort (estimated 15-20 turns) to methodically patch the types, migrate the database, and rewire the UI.

## 5. Recommendation
The quality of the new code in `locator/` is **production-grade**. It was written by someone (or an agent) with deep architectural knowledge. **I recommend Repairing rather than Rolling Back**, as the "Watchlist" and "Query Planning" features are exactly what you need for a truly "autonomous/agentic" resource engine.

---

## 6. Immediate Action Plan (if Repair is chosen)
1.  **Phase 1 (Data):** Update `src/server/db/schema.ts` with the 3 missing Watchlist tables.
2.  **Phase 2 (Types):** Methodically reconcile `src/shared/types.ts` with the imports used in `locator/*.ts`.
3.  **Phase 3 (Wiring):** Update the main `services.ts` to export the new modular functions.
4.  **Phase 4 (UI):** Fix the `NotebookSurface` components to use the new `locate` API.

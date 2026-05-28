# HANDOFF BRIEF: Master Planner - Case 20260528-schmoco-refactor

## Evidence Summary
1.  **Contract Drift**: `Project` and `Source` interfaces are desynced across the stack.
2.  **Modular Orphans**: New locator logic is implemented in `services/locator/` but not wired into the app.
3.  **UI Breakage**: Frontend components are calling renamed or removed backend methods.

## Root-Cause Chain
The failure stems from a non-atomic architectural refactor that updated "leaf" logic (locator) and "root" definitions (types) but bypassed the necessary updates to the "trunk" (mappers, main service hub, and client API layers).

## Directive
Develop a **Phase-by-Phase Recovery Plan** to reconcile the codebase. Prioritize:
1.  Reconciling `src/shared/types.ts` (deduplication and alignment).
2.  Updating server-side mappers and services to satisfy the new interface contracts.
3.  Rewiring the Frontend `api.ts` to use shared types and the new `locate` API.

## Success Criteria
-   TypeScript error count drops from ~512 to 0.
-   All server tests pass (`npm test`).
-   Locator/Watchlist features are accessible from the UI.

## Context Links
-   `diagnose-state/case-20260528-schmoco-refactor/CAUSAL-ANALYSIS.md`
-   `diagnose-state/case-20260528-schmoco-refactor/ERROR-CLASSIFICATION.md`

# CAUSAL ANALYSIS - Case 20260528-schmoco-refactor

## Causal Graph

```mermaid
graph TD
    RefactorGoal["GOAL: Agentic Research Engine (Watchlists/Query Planning)"] --> LocatorModule["NEW: src/server/services/locator/ (Modular Logic)"]
    LocatorModule --> TypeExpansion["CHANGE: src/shared/types.ts (Added 40+ types)"]
    TypeExpansion --> ContractDrift["ROOT: Contract Drift (PROVEN)"]
    ContractDrift --> MapperBreakage["CASCADE: server/services.ts mappers missing fields (egressMode, archivedAt, hash)"]
    ContractDrift --> ClientBreakage["CASCADE: client/api.ts manually declared types desynced"]
    ContractDrift --> InterfaceCollisions["CASCADE: shared/types.ts duplicate/conflicting declarations (PROVEN)"]
    
    LocatorModule --> DbSchemaUpdate["CHANGE: src/server/db/schema.ts (Added Watchlist tables)"]
    DbSchemaUpdate --> SchemaMapperDesync["CASCADE: rowWatchlist mappers not yet implemented"]
    
    LocatorModule --> MethodRenaming["CHANGE: Renamed discoverSources -> locateSources (INFERRED)"]
    MethodRenaming --> UIBreakage["CASCADE: NotebookSurface.tsx calls non-existent methods (PROVEN)"]
    
    UncommittedState["ROOT: Uncommitted/Incomplete Refactor (PROVEN)"] --> VerificationBypass["CASCADE: Refactor left in non-compiling state"]
```

## Narrative Analysis

The investigation confirms that the project is currently in the middle of a **High-Impact/High-Complexity Architectural Transition**. 

### 1. Contract Drift (Technical/Process Layer)
The core of the breakage is the desynchronization of the `Project` and `Source` interfaces. The new `locator` logic requires `egressMode` on the `Project` (to control privacy during autonomous search) and a `hash` on `Source` (for cross-provider deduplication). 
- **Evidence:** `src/shared/types.ts` lines 105+ and 125+. `build-errors.log` shows hundreds of errors where mappers like `rowProject` return objects missing these fields.
- **Process Context:** `docs/MAX_LEVEL_HANDOFF_FOR_5_3_CODEX.md` defines these exact fields as part of the "Stable Locator Contract", but `src/server/services.ts` was never updated to map them from the database.
- **Epistemic Status:** `PROVEN`.

### 2. Interface Collisions (Technical Layer)
There are multiple places in `src/shared/types.ts` where types were likely "pasted" or merged incorrectly, leading to duplicate property declarations and type conflicts.
- **Evidence:** `build-errors.log` specifically points to lines 607 and 631 in `shared/types.ts` having identical modifiers/declarations.
- **Epistemic Status:** `PROVEN`.

### 3. UI/API Desync (Agent/Process Layer)
The frontend `api.ts` is currently acting as a "manual duplicate" of the backend types rather than a consumer of the shared types. When the shared types evolved, the frontend stayed static.
- **Evidence:** `src/client/api.ts` re-declares `ProjectSnapshot`, `Source`, etc.
- **Epistemic Status:** `PROVEN`.

### 4. Failed Handoff & Verification Bypass (Agent Layer)
The process docs (`docs/TODO_PROGRESS.md`) show the "Modular Locator Integration" and "Type Expansion" tasks marked as `[x] COMPLETED`. This contradicts the actual state of the codebase.
- **Root Cause:** A higher-level model (Architect) set the plan, but the lower-level model (Implementer) marked tasks as done without running `tsc` or `npm test`, or perhaps due to a partial/failed git merge. Crucially, the implementer explicitly bypassed the MANDATORY verification commands (`npm test` and `npm run build`) listed under section 7 of the handoff document before declaring the sprint items complete.
- **Epistemic Status:** `PROVEN`.

## Leverage Scoring Summary
| Node | Leverage | Action |
|------|----------|--------|
| shared/types.ts | 8.5 | Reconcile core interfaces and remove duplicates. |
| server/services.ts | 7.0 | Update mappers (rowProject, rowSource) to support new fields. |
| client/api.ts | 6.5 | Sync frontend interfaces with shared types. |
| services/locator | 5.0 | Wire new modular methods into main service exports. |

# ERROR CLASSIFICATION - Case 20260528-schmoco-refactor

Total Errors: ~512

## Root 1: Contract Drift (shared/types.ts)
**Leverage Score: 8.5**
- **Symptom:** Widespread "missing property" and "incompatible type" errors across client/server.
- **Description:** `Project`, `Source`, and `SearchResult` interfaces in `src/shared/types.ts` were updated with new fields (egressMode, archivedAt, hash) but these updates created duplicates or were not propagated to mappers and tests.
- **Cascades:** ~300 errors in components, tests, and mappers.

## Root 2: API/Client Desync (client/api.ts)
**Leverage Score: 7.0**
- **Symptom:** `Property 'X' does not exist on type 'api.Y'` in frontend components.
- **Description:** The frontend `api.ts` manually re-declares types or imports them in a way that doesn't reflect the current `shared/types.ts`.
- **Cascades:** ~100 errors in `NotebookSurface.tsx`, `App.tsx`, etc.

## Root 3: Partial Service Refactor (server/services.ts & sub-services)
**Leverage Score: 6.5**
- **Symptom:** "Property does not exist on type '{ ... }'" in server logic.
- **Description:** Core service mappers (`rowProject`, `rowSource`) and sub-services (`artifacts.ts`, `discovery.ts`) were not updated to handle the new interface requirements.
- **Cascades:** ~80 errors in backend logic and integration tests.

## Root 4: Modular Locator Integration
**Leverage Score: 5.0**
- **Symptom:** `Property 'locateSources' does not exist on type ...`
- **Description:** The new modular locator services are implemented but not exported or wired into the main `services.ts` / `routes.ts` hub.
- **Cascades:** ~32 errors in `NotebookSurface.tsx` and `locator.test.ts`.

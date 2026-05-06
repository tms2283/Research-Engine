# Slice 1 — Architecture, Migrations, And Provider Registry

Date: 2026-05-03

## Source Plan

This spec implements **Slice 1** of `docs/PROJECT_COMPLETION_PLAN.md`. The master plan governs all slices; this design covers only the foundation work that must land before any P0/P1 product work.

## Max-Intelligence Design Review Added 2026-05-05

The Slice 1 design remains valid, with these execution constraints:

- The workspace already contains `src/server/db/schema.ts` and `src/server/db/test-harness.ts`; implementation should reconcile and reuse them instead of recreating them.
- `src/server/db.ts` and `src/server/db/schema.ts` currently contain byte-identical schema strings. Slice 1 must remove that duplicate source of truth before adding migrations.
- `src/server/db/index.ts` is acceptable for the current TypeScript/Vite/tsx toolchain, but direct Node ESM packaging must be rechecked in Slice 11 because native directory-index resolution can differ from the dev toolchain.
- Schema migration v1 must be conservative: if an existing database has the expected prototype tables but no `schema_migrations` row, record v1 without destructive changes; if any expected table is missing, run the idempotent schema SQL inside the migration transaction.
- Provider and discovery registry changes should be additive in Slice 1. Do not change public discovery response shape beyond version metadata until Slice 2 adds selected provider IDs and failure reporting.

## Goals (from the plan)

1. Add schema version table.
2. Split provider/discovery registry from service monolith.
3. Add route contract tests for discovery and quality sources.
4. Add app version/schema version to health output.

The plan also lists these Architecture-And-Contracts items, which Slice 1 partially satisfies:

- Split backend modules by bounded context (`projects`, `sources`, `discovery`, `ingestion`, `retrieval`, `artifacts`, `evidence`, `graph`, `providers`, `exports`, `settings`).
- Split `src/server/services.ts`. Move row mappers, service functions, and provider code into focused files. Keep route handlers thin.
- Add route contract tests using shared Zod schemas.
- Version API responses that may be exported or used by plugins.
- Add a machine-readable capability registry.

## Non-Goals For Slice 1

- No project update/delete/archive endpoints (Slice 5).
- No project import endpoint (Slice 5).
- No structured error responses (Slice 4 will revisit).
- No API request logging (Slice 4).
- No activity/audit log (Slice 5).
- No soft-delete (Slice 5).
- No discovery provider failure reporting in API output (Slice 2).
- No frontend changes.

## Approved Approach

Approach A — Bounded context modules with `src/server/services/` subdirectory, separate `src/server/providers/` directory for external API adapters, and a `src/server/db/` directory for database internals.

## Directory Structure After Slice 1

```
src/server/
├── db/
│   ├── index.ts                  re-exports getDb, nowIso, json, parseJson
│   ├── schema.ts                 SCHEMA_SQL (moved from db.ts)
│   ├── seed.ts                   default workspace/project seed
│   ├── mappers.ts                rowProject/rowSource/rowDocument/etc.
│   └── migrations.ts             schema_migrations table + runMigrations()
├── providers/
│   ├── registry.ts               ProviderCapability interface + PROVIDER_REGISTRY
│   ├── gemini.ts                 callGemini()
│   ├── tavily.ts                 searchTavily(), wikipediaFallback()
│   └── elevenlabs.ts             generateElevenLabsDialogue()
├── discovery/
│   └── registry.ts               DiscoveryProvider interface + ACTIVE_DISCOVERY_PROVIDERS
├── services/
│   ├── projects.ts
│   ├── sources.ts                listSources, addQualitySource, listQualitySourceCatalog, discoverSources
│   ├── ingestion.ts              ingestSource, fetchReadableText, extractPdfText, isBlockedHost
│   ├── retrieval.ts              hybridSearch, passagesForSources
│   ├── artifacts.ts              generateArtifact, listArtifacts, listArtifactVersions, extractSimpleClaims
│   ├── evidence.ts               listClaims, listCitations, updateClaim
│   ├── graph.ts                  graphNeighborhood, ensureGraphNode, ensureGraphEdge
│   ├── intelligence.ts           explainSelection, chatWithSources
│   ├── audio.ts                  createAudioOverview
│   ├── annotations.ts            createSelection, createMarkup, createNoteFromSelection, listMarkups, listSelections, listNotes, getDocument
│   ├── tasks.ts                  createTask, updateTask, listTasks
│   ├── agents.ts                 createAgentRun, listAgentRuns, updateAgentRun, getAgentRun
│   ├── plugins.ts                listPlugins, installPlugin
│   ├── exports.ts                exportProjectBundle
│   └── settings.ts               providerStatus
├── academicDiscovery.ts          unchanged data + normalizers; uses discovery/registry
├── config.ts                     unchanged
├── index.ts                      unchanged
├── routes.ts                     updated imports only
└── utils.ts                      unchanged
```

`src/server/services.ts` is deleted. Every export it provided is preserved by re-export from one of the new files; nothing visible to `routes.ts` or the frontend changes.

## Schema Versioning

A new table is added by migration v1:

```sql
create table if not exists schema_migrations (
  version integer primary key,
  label text not null,
  applied_at text not null
);
```

`db/migrations.ts` exports:

```typescript
interface Migration {
  version: number;
  label: string;
  up: (db: Database.Database) => void;
}

export const MIGRATIONS: Migration[];
export const CURRENT_SCHEMA_VERSION: number;  // = max(MIGRATIONS.version)
export function runMigrations(db: Database.Database): { applied: number[]; current: number };
export function getSchemaVersion(db: Database.Database): number;
```

Migration v1 is **idempotent**: it runs the existing `SCHEMA_SQL` (already wrapped in `if not exists`) plus the `schema_migrations` table creation, then records `(1, 'initial-schema', nowIso())`. For pre-existing databases that have all tables but no `schema_migrations` row, the runner detects the situation and inserts the v1 row without re-running anything.

The runner is wrapped in a SQLite transaction. Any failure rolls back.

`getDb()` runs migrations on first acquisition.

## App Version And Health Endpoint

`package.json` already has `"version": "0.1.0"`. We add a `src/server/version.ts` that reads it once at startup:

```typescript
export const APP_NAME = "Research Command Center 2.0";
export const APP_VERSION = "0.1.0";  // synced manually with package.json; fail-loud if drift
```

The `/api/health` endpoint changes from `{ ok: true, app: "..." }` to:

```json
{
  "ok": true,
  "app": "Research Command Center 2.0",
  "appVersion": "0.1.0",
  "schemaVersion": 1,
  "dataDir": ".../.rcc-data",
  "dbPath": ".../.rcc-data/research-command-center.sqlite",
  "dbWritable": true,
  "filesDir": ".../.rcc-data/files",
  "filesWritable": true,
  "providers": {
    "gemini": false,
    "tavily": false,
    "elevenLabs": false,
    "localFallback": true
  },
  "ingestion": {
    "pdfParse": true,
    "cheerio": true
  }
}
```

`dbWritable` and `filesWritable` are checked by attempting a tiny write to a sentinel file in each directory.

## Provider Registry

`providers/registry.ts` exposes a typed registry of every external capability:

```typescript
export type ProviderKind =
  | "discovery"
  | "extraction"
  | "embedding"
  | "generation"
  | "tts"
  | "export"
  | "metadata_enrichment";

export interface ProviderCapability {
  id: string;                    // stable kebab-case ID, never renamed
  aliases?: string[];            // historical IDs, see plan rule about stable IDs
  name: string;
  kind: ProviderKind;
  requiresKey: boolean;
  envKeys: string[];             // names of env vars that configure this provider
  configured: () => boolean;     // checks providerEnv at call time
  egressTarget: string | null;   // hostname data leaves to, or null for local-only
  costTier: "local_free" | "cloud_free" | "cloud_paid" | "unknown";
  capabilities: string[];        // free-form capability strings used elsewhere
  notes: string;
}

export const PROVIDER_REGISTRY: ProviderCapability[];
export function listProviders(kind?: ProviderKind): ProviderCapability[];
export function getProvider(id: string): ProviderCapability | undefined;
```

`services/settings.ts`'s `providerStatus()` is rewritten to derive its output from `PROVIDER_REGISTRY` instead of hard-coding the four entries it has today. The shape of the response is preserved.

## Discovery Provider Registry

The 11 active providers in `academicDiscovery.ts` are wrapped into a `DiscoveryProvider` interface in `discovery/registry.ts`:

```typescript
export interface DiscoveryProvider {
  id: string;                    // matches AcademicDiscoverySource.id
  meta: AcademicDiscoverySource;
  fetch: (query: string, limit: number) => Promise<AcademicDiscoveryResult[]>;
  defaultLimit: number;
  timeoutMs: number;
  enabledByDefault: boolean;
}

export const ACTIVE_DISCOVERY_PROVIDERS: DiscoveryProvider[];
```

`discoverAcademicIndex` iterates the registry instead of a hardcoded array of lambdas. The 11 fetch functions stay where they are; only the wiring changes.

The full Slice-2 enrichment of `DiscoveryProvider` (with `normalize`, `rateLimit`, `crawlPolicy`, `qualityTier`, `resultTypeHints`, partial-failure reporting) is **deferred to Slice 2**. Slice 1 lays the registry shape so Slice 2 only adds fields.

## API Response Versioning

Every response that may be exported or consumed by plugins gets an explicit version field. Slice 1 adds it to:

- `/api/health` — `appVersion`, `schemaVersion` (already designed above)
- `/api/projects/:id/export` — bundle gains `bundleVersion: 1`, `appVersion`, `schemaVersion`
- `/api/quality-sources` — response gains `registryVersion: 1`
- `/api/providers/status` — response gains `providerStatusVersion: 1`

Frontend types are updated to accept the new fields without requiring them; no consumer breaks.

## Route Contract Tests

A new file `src/server/routes.test.ts` exercises the service layer through the same Zod schemas used by routes. Tests use `:memory:` SQLite via a test-only `setupTestDb()` helper.

Coverage in Slice 1:

- `health.test.ts` (or section) — health output shape, schemaVersion present, providers object present
- `projects.test.ts` — createProject success, createProject validation error, getProject not found, listProjects empty seed
- `sources.test.ts` — discoverSources schema validation, listQualitySourceCatalog returns sources + excludedSources + registryVersion, addQualitySource without `noManualSetupConfirmed: true` rejected
- `ingestion.test.ts` — ingestSource with neither uri nor content rejected
- `retrieval.test.ts` — hybridSearch with empty project returns empty array
- `artifacts.test.ts` — generateArtifact validation; deferred until Slice 2 for full success path
- `migrations.test.ts` — runMigrations on fresh DB → applied [1]; runMigrations on already-migrated DB → applied []; getSchemaVersion returns 1

The plan calls for "every API route should have a success test and at least one validation/error test." Slice 1 establishes the harness and covers the routes touched by Slice 1's refactor; routes not touched (agent runs, plugins, audio overview live calls) can be filled in incrementally during their own slices.

## Stable Provider IDs

The plan requires "Add stable internal IDs for source providers. Never rename provider IDs casually. If a source name changes, keep old IDs with aliases."

Slice 1:

- Documents the existing 11 active provider IDs as **frozen**: `crossref`, `arxiv`, `europepmc`, `pubmed`, `clinicaltrials`, `plos`, `semanticscholar`, `doaj`, `nasa-ntrs`, `internet-archive`, `open-library`.
- Adds an `aliases?: string[]` field to `AcademicDiscoverySource` and `ProviderCapability`. Empty for now; future renames must populate it.
- Adds a test that asserts every active provider ID matches the frozen list and that `aliases` does not collide with another active ID.

## Capability Registry — What Goes In It For Slice 1

Initial entries:

- `gemini` (generation) — envKeys `["GEMINI_API_KEY"]`, egress `generativelanguage.googleapis.com`, costTier `cloud_paid`
- `tavily` (discovery) — envKeys `["TAVILY_API_KEY"]`, egress `api.tavily.com`, costTier `cloud_paid`
- `elevenlabs` (tts) — envKeys `["ELEVENLABS_API_KEY"]`, egress `api.elevenlabs.io`, costTier `cloud_paid`
- `local-fallback` (generation) — envKeys `[]`, egress `null`, costTier `local_free`
- `wikipedia` (discovery) — envKeys `[]`, egress `en.wikipedia.org`, costTier `cloud_free`
- Plus one entry per active discovery provider (11 entries) — costTier `cloud_free`, egress varies

This is the seed set. Future slices add embedding providers, Firecrawl, OCR, etc.

## Migration / Compatibility Rules

Slice 1 introduces no breaking schema changes. The existing `.rcc-data/research-command-center.sqlite` continues to work:

- First boot after upgrade: `runMigrations` sees no `schema_migrations` row, finds all expected tables, marks v1 as already applied without altering data.
- Fresh boot: `runMigrations` creates `schema_migrations` and runs `SCHEMA_SQL`, then records v1.

API surface and request/response shapes of every existing endpoint are preserved; new fields (`appVersion`, `schemaVersion`, `bundleVersion`, etc.) are additive.

## Dev/Test Verification

Slice 1 is complete when:

- `npm test` passes (existing tests + new migration tests + new route contract tests).
- `npm run build` passes.
- Manual probes:
  - `Invoke-RestMethod http://127.0.0.1:8787/api/health` returns the new shape.
  - `Invoke-RestMethod http://127.0.0.1:8787/api/quality-sources` includes `registryVersion`.
  - `Invoke-RestMethod http://127.0.0.1:8787/api/projects/:id/export` includes `bundleVersion`, `appVersion`, `schemaVersion`.
  - Existing `.rcc-data` database still loads without errors and `schema_migrations` has one row after first boot.
- No frontend regressions (manual smoke test that app loads, projects list works).

## Risks

- **Circular imports.** Splitting `services.ts` into many files can introduce cycles if a domain function inside `services/artifacts.ts` calls something in `services/retrieval.ts` which calls back into `services/artifacts.ts`. Mitigation: row mappers live in `db/mappers.ts`, graph helpers in `services/graph.ts`, and shared id-generator stays at module top of each service that needs it.
- **Test database pollution.** Tests that touch the real `.rcc-data` could corrupt the user's database. Mitigation: every test uses `:memory:` SQLite via `setupTestDb()`.
- **Migration runner on upgraded DB.** The detection logic for "already-applied v1" must be conservative — if any expected table is missing, treat as fresh and run the SQL (which is `if not exists` so it's safe).

## Out-Of-Slice Followups Logged In Plan

After Slice 1 lands, the next slices in order: Slice 2 (Source Controls), Slice 3 (Quality Source Audit Runner), Slice 4 (Security and Ingestion). The plan's master ordering is followed strictly.

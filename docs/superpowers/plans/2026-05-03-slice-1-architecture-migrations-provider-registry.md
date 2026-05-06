# Slice 1 — Architecture, Migrations, And Provider Registry — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor `src/server/services.ts` (1,460 lines) into bounded-context modules, add SQLite schema versioning with idempotent migrations, expose app/schema versions on `/api/health`, introduce typed provider and discovery registries, and add route contract tests — all without changing the public API surface or any existing behavior.

**Architecture:** Bounded-context modules under `src/server/services/`, external API adapters under `src/server/providers/`, database internals under `src/server/db/`, discovery providers under `src/server/discovery/`. `routes.ts` keeps its thin handler shape, only its imports change. Refactor uses existing tests as a behavior safety net; new functionality (migrations, registry, version checks) is built TDD.

**Tech Stack:** TypeScript 5.9, Node 20+, Express 5, better-sqlite3 12, Vitest 4, Zod 4.

---

## Pre-Flight Notes

**Repo state:** `L:\Website\DATABASE\schmoco-research-engine\v2` is not a git repository (`Is a git repository: false`). The plan omits `git commit` steps. If the user later runs `git init` and wants commits, suggest one commit per completed task using the implied messages.

**Working directory:** All commands run from `L:\Website\DATABASE\schmoco-research-engine\v2`. On Windows the user can run commands via `bash` (Git Bash) or PowerShell. Plan steps use `npm` commands which work in either shell.

**Verification baseline:** Before starting, capture the current passing test count.

```bash
cd "L:/Website/DATABASE/schmoco-research-engine/v2"
npm test
```

Expected: all tests pass. Record the test count. After every task, `npm test` must still pass with at least the same count (more is fine, fewer is a regression).

## Max-Intelligence Review Added 2026-05-05

This plan has been reviewed against the current workspace state before broad implementation. Treat these notes as overrides for any stale creation wording below.

Current state observed:

- `src/server/db/schema.ts` already exists and its `SCHEMA_SQL` string is byte-identical to the copy still embedded in `src/server/db.ts`.
- `src/server/db/test-harness.ts` already exists with `setupTestDb()` and a `cleanup()` callback, but it does not yet install a `setTestDb()` override because `src/server/db/index.ts` does not exist yet.
- `src/server/db.ts` still owns runtime database acquisition, default seeding, and the duplicate `SCHEMA_SQL`; it remains the active import target for `from "./db"`.
- `src/server/services.ts` is still the monolith and currently exports the public service surface used by `routes.ts`.
- Baseline verification on 2026-05-05: `npm test` passed with 13 tests, and `npm run build` passed with only the existing large frontend chunk warning.

Implementation implications:

- In Task 1, do not re-create `src/server/db/test-harness.ts` from scratch. Verify the existing file and update it only when Task 29 adds the test database override.
- In Task 2, do not re-create `src/server/db/schema.ts` from scratch. The important work is removing the duplicate `SCHEMA_SQL` from `src/server/db.ts` and importing from `./db/schema`.
- In Task 4, deleting `src/server/db.ts` is still the right target state, but only after `src/server/db/index.ts`, `seed.ts`, and `migrations.ts` are in place and tests pass. Keep the import shape stable for callers.
- The note in Task 4 about `from "./db"` resolving to `src/server/db/index.ts` relies on the current TypeScript/Vite/tsx toolchain. If a later packaging slice emits JavaScript for direct Node execution, revisit extension and directory-index resolution during Slice 11.
- Do not mark Slice 1 complete until the old `src/server/db.ts` and `src/server/services.ts` files are actually removed or the plan is explicitly revised to keep compatibility barrels.

---

## File Structure (After Slice 1)

```
src/server/
├── db/
│   ├── index.ts          re-exports getDb, nowIso, json, parseJson, runMigrations
│   ├── schema.ts         SCHEMA_SQL constant
│   ├── seed.ts           seedDefaults(db)
│   ├── mappers.ts        rowProject, rowSource, rowDocument, rowPassage, rowSelection,
│   │                     rowArtifact, rowArtifactVersion, rowClaim, rowCitation,
│   │                     rowMarkup, rowTask, rowQualitySource, rowNode, rowEdge
│   ├── migrations.ts     MIGRATIONS, runMigrations, getSchemaVersion, CURRENT_SCHEMA_VERSION
│   └── test-harness.ts   setupTestDb() — :memory: SQLite for tests
├── providers/
│   ├── registry.ts       ProviderCapability, PROVIDER_REGISTRY, listProviders, getProvider
│   ├── gemini.ts         callGemini(prompt, options)
│   ├── tavily.ts         searchTavily(query, limit), wikipediaFallback(query, limit)
│   └── elevenlabs.ts     generateElevenLabsDialogue(script, title)
├── discovery/
│   └── registry.ts       DiscoveryProvider, ACTIVE_DISCOVERY_PROVIDERS
├── services/
│   ├── projects.ts
│   ├── sources.ts
│   ├── ingestion.ts
│   ├── retrieval.ts
│   ├── artifacts.ts
│   ├── evidence.ts
│   ├── graph.ts
│   ├── intelligence.ts
│   ├── audio.ts
│   ├── annotations.ts
│   ├── tasks.ts
│   ├── agents.ts
│   ├── plugins.ts
│   ├── exports.ts
│   └── settings.ts
├── academicDiscovery.ts  (unchanged data + normalizers)
├── config.ts             unchanged
├── index.ts              unchanged
├── routes.ts             imports updated only
├── version.ts            APP_NAME, APP_VERSION
├── utils.ts              unchanged
└── routes.test.ts        new — route contract tests
```

`src/server/services.ts` is **deleted** at the end of Task 27.

---

## Task 1: Capture Baseline And Add Test Harness

**Files:**
- Create: `src/server/db/test-harness.ts`

- [ ] **Step 1: Run all existing tests and record the count**

```bash
cd "L:/Website/DATABASE/schmoco-research-engine/v2"
npm test
```

Expected: `Tests  N passed (N)` where N is the existing total. Note this number. Every later task must keep at least N passing.

- [ ] **Step 2: Create the test harness file**

Create `src/server/db/test-harness.ts`:

```typescript
import Database from "better-sqlite3";
import { nanoid } from "nanoid";
import { SCHEMA_SQL } from "./schema";

export interface TestDbHandle {
  db: Database.Database;
  workspaceId: string;
  projectId: string;
}

export function setupTestDb(): TestDbHandle {
  const db = new Database(":memory:");
  db.pragma("journal_mode = MEMORY");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA_SQL);

  const timestamp = new Date().toISOString();
  const workspaceId = "ws_" + nanoid(10);
  db.prepare(`
    insert into workspaces (id, name, created_at, updated_at)
    values (?, ?, ?, ?)
  `).run(workspaceId, "Test Workspace", timestamp, timestamp);

  const projectId = "prj_" + nanoid(10);
  db.prepare(`
    insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(projectId, workspaceId, "Test Project", null, "student", "guided", timestamp, timestamp);

  return { db, workspaceId, projectId };
}
```

This file imports `SCHEMA_SQL` from `./schema`, which does not exist yet — it will be created in Task 2. The harness file will not be referenced anywhere until Task 2 also creates schema.ts, so TypeScript will not yet error on this file. (Both files land in Task 2's verification step.)

- [ ] **Step 3: Verify nothing in the build is broken**

```bash
npm test
```

Expected: same N passing tests. The new harness file is not yet imported anywhere.

---

## Task 2: Extract SCHEMA_SQL Into db/schema.ts

**Files:**
- Create: `src/server/db/schema.ts`
- Modify: `src/server/db.ts` (remove SCHEMA_SQL constant; import from new module)

- [ ] **Step 1: Create db/schema.ts with the existing schema**

Create `src/server/db/schema.ts`:

```typescript
export const SCHEMA_SQL = `
create table if not exists workspaces (
  id text primary key,
  name text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists projects (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  name text not null,
  description text,
  default_depth text not null default 'student',
  autonomy_level text not null default 'guided',
  created_at text not null,
  updated_at text not null
);

create table if not exists sources (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  kind text not null,
  title text not null,
  uri text,
  trust_label text not null default 'unverified_claim',
  status text not null default 'queued',
  summary text,
  metadata_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists documents (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text not null references sources(id) on delete cascade,
  title text not null,
  kind text not null,
  extraction_method text not null,
  word_count integer not null default 0,
  raw_path text,
  created_at text not null
);

create table if not exists sections (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text not null references sources(id) on delete cascade,
  document_id text not null references documents(id) on delete cascade,
  title text,
  ordinal integer not null,
  char_start integer not null default 0,
  char_end integer not null default 0
);

create table if not exists passages (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text not null references sources(id) on delete cascade,
  document_id text not null references documents(id) on delete cascade,
  section_id text,
  ordinal integer not null,
  heading text,
  content text not null,
  char_start integer not null default 0,
  char_end integer not null default 0,
  token_estimate integer not null default 0,
  embedding_json text
);

create virtual table if not exists passage_fts using fts5(
  passage_id unindexed,
  project_id unindexed,
  document_id unindexed,
  source_id unindexed,
  title,
  content
);

create table if not exists selections (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text,
  document_id text not null references documents(id) on delete cascade,
  passage_id text,
  selected_text text not null,
  context_before text not null default '',
  context_after text not null default '',
  char_start integer,
  char_end integer,
  page_number integer,
  anchor_json text not null default '{}',
  created_at text not null
);

create table if not exists highlights (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  selection_id text not null references selections(id) on delete cascade,
  color text not null default 'gold',
  note text,
  created_at text not null
);

create table if not exists annotations (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  selection_id text references selections(id) on delete set null,
  body text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists notes (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  selection_id text references selections(id) on delete set null,
  title text not null,
  body text not null,
  format text not null default 'markdown',
  created_at text not null,
  updated_at text not null
);

create table if not exists concepts (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  label text not null,
  description text,
  aliases_json text not null default '[]',
  created_at text not null
);

create table if not exists entities (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  label text not null,
  entity_type text not null default 'unknown',
  metadata_json text not null default '{}',
  created_at text not null
);

create table if not exists claims (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  artifact_id text,
  source_id text,
  claim_text text not null,
  support_status text not null default 'needs_verification',
  trust_label text not null default 'model_inference',
  confidence real not null default 0.5,
  created_at text not null,
  updated_at text not null
);

create table if not exists relationships (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  subject_id text not null,
  object_id text not null,
  relation_type text not null,
  evidence_json text not null default '{}',
  confidence real not null default 0.5,
  created_at text not null
);

create table if not exists citations (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_id text not null references sources(id) on delete cascade,
  passage_id text,
  selection_id text,
  artifact_id text,
  citation_text text not null,
  created_at text not null
);

create table if not exists artifacts (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  type text not null,
  title text not null,
  content text not null,
  trust_summary_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists artifact_versions (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  artifact_id text not null references artifacts(id) on delete cascade,
  version_number integer not null,
  content text not null,
  prompt_json text not null default '{}',
  provider_json text not null default '{}',
  source_coverage_json text not null default '{}',
  created_at text not null
);

create table if not exists explanation_variants (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  selection_id text references selections(id) on delete set null,
  depth_mode text not null,
  content text not null,
  model_provider text not null,
  model_name text not null,
  source_coverage_json text not null default '{}',
  created_at text not null
);

create table if not exists tasks (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  title text not null,
  status text not null default 'open',
  source_ref_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists agent_runs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  goal text not null,
  autonomy_level text not null,
  status text not null,
  budget_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists agent_steps (
  id text primary key,
  run_id text not null references agent_runs(id) on delete cascade,
  role text not null,
  status text not null,
  input_json text not null default '{}',
  output_json text not null default '{}',
  created_at text not null,
  completed_at text
);

create table if not exists review_items (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  item_type text not null,
  ref_id text,
  status text not null default 'queued',
  due_at text,
  scheduling_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists evidence_reviews (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  question text not null,
  criteria_json text not null default '[]',
  status text not null default 'setup',
  synthesis_artifact_id text,
  created_at text not null,
  updated_at text not null
);

create table if not exists graph_nodes (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  kind text not null,
  label text not null,
  ref_id text,
  confidence real not null default 0.5,
  metadata_json text not null default '{}',
  created_at text not null
);

create table if not exists graph_edges (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_node_id text not null references graph_nodes(id) on delete cascade,
  target_node_id text not null references graph_nodes(id) on delete cascade,
  kind text not null,
  weight real not null default 1,
  evidence_json text not null default '{}',
  created_at text not null
);

create table if not exists canvas_boards (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  title text not null,
  created_at text not null,
  updated_at text not null
);

create table if not exists canvas_items (
  id text primary key,
  board_id text not null references canvas_boards(id) on delete cascade,
  ref_kind text not null,
  ref_id text,
  x real not null default 0,
  y real not null default 0,
  w real not null default 320,
  h real not null default 180,
  metadata_json text not null default '{}'
);

create table if not exists flashcards (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source_ref_json text not null default '{}',
  front text not null,
  back text not null,
  scheduling_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists quiz_items (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  question text not null,
  answer_json text not null default '{}',
  source_ref_json text not null default '{}',
  created_at text not null
);

create table if not exists audio_overviews (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  title text not null,
  script text not null,
  audio_path text,
  provider_json text not null default '{}',
  created_at text not null
);

create table if not exists markups (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  target_kind text not null,
  target_id text,
  markup_type text not null default 'note',
  selected_text text,
  body text not null default '',
  color text not null default 'gold',
  anchor_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists export_jobs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  format text not null,
  status text not null default 'queued',
  output_path text,
  metadata_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists provider_settings (
  id text primary key,
  provider text not null,
  capability text not null,
  enabled integer not null default 1,
  settings_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);

create table if not exists quality_sources (
  id text primary key,
  name text not null,
  url text not null,
  category text not null default 'General',
  access_type text not null default 'reference',
  notes text not null default '',
  enabled integer not null default 1,
  created_at text not null,
  updated_at text not null
);

create table if not exists plugin_installs (
  id text primary key,
  name text not null,
  version text not null,
  enabled integer not null default 1,
  permissions_json text not null default '[]',
  capabilities_json text not null default '[]',
  manifest_json text not null default '{}',
  created_at text not null,
  updated_at text not null
);
`;
```

The string content is byte-identical to the current `SCHEMA_SQL` in `src/server/db.ts`.

- [ ] **Step 2: Update db.ts to import SCHEMA_SQL from db/schema.ts**

Edit `src/server/db.ts`:

Replace the line near the top:
```typescript
import { DATA_DIR, ensureDataDirs } from "./config";
```
with:
```typescript
import { DATA_DIR, ensureDataDirs } from "./config";
import { SCHEMA_SQL } from "./db/schema";
```

Then delete the entire `export const SCHEMA_SQL = \`...\`` block at the bottom of the file.

- [ ] **Step 3: Run all tests to confirm no regression**

```bash
npm test
```

Expected: same N tests passing as baseline. The schema content is unchanged; only the file location changed.

- [ ] **Step 4: Run the build**

```bash
npm run build
```

Expected: build succeeds with no TypeScript errors.

---

## Task 3: Add Migrations Module With Tests

**Files:**
- Create: `src/server/db/migrations.ts`
- Create: `src/server/db/migrations.test.ts`

- [ ] **Step 1: Write the migrations test (TDD)**

Create `src/server/db/migrations.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import {
  CURRENT_SCHEMA_VERSION,
  getSchemaVersion,
  runMigrations
} from "./migrations";
import { SCHEMA_SQL } from "./schema";

describe("schema migrations", () => {
  it("applies all migrations on a fresh database", () => {
    const db = new Database(":memory:");
    const result = runMigrations(db);
    expect(result.applied).toEqual([1]);
    expect(result.current).toBe(CURRENT_SCHEMA_VERSION);
    expect(getSchemaVersion(db)).toBe(1);
  });

  it("is idempotent on a database that already has the schema", () => {
    const db = new Database(":memory:");
    db.exec(SCHEMA_SQL);
    const result = runMigrations(db);
    expect(result.applied).toEqual([1]);
    expect(getSchemaVersion(db)).toBe(1);
    const second = runMigrations(db);
    expect(second.applied).toEqual([]);
    expect(second.current).toBe(1);
  });

  it("creates the schema_migrations table with the recorded version", () => {
    const db = new Database(":memory:");
    runMigrations(db);
    const row = db.prepare("select version, label from schema_migrations where version = 1").get() as { version: number; label: string };
    expect(row).toBeDefined();
    expect(row.version).toBe(1);
    expect(row.label).toBe("initial-schema");
  });

  it("returns 0 from getSchemaVersion when the migrations table is missing", () => {
    const db = new Database(":memory:");
    expect(getSchemaVersion(db)).toBe(0);
  });
});
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
npx vitest run src/server/db/migrations.test.ts
```

Expected: FAIL with `Cannot find module './migrations'`.

- [ ] **Step 3: Implement migrations.ts**

Create `src/server/db/migrations.ts`:

```typescript
import type Database from "better-sqlite3";
import { SCHEMA_SQL } from "./schema";

export interface Migration {
  version: number;
  label: string;
  up: (db: Database.Database) => void;
}

const MIGRATIONS_TABLE_SQL = `
create table if not exists schema_migrations (
  version integer primary key,
  label text not null,
  applied_at text not null
);
`;

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    label: "initial-schema",
    up: (db) => {
      db.exec(SCHEMA_SQL);
    }
  }
];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS.reduce((max, m) => Math.max(max, m.version), 0);

export function getSchemaVersion(db: Database.Database): number {
  const exists = db.prepare(
    "select name from sqlite_master where type = 'table' and name = 'schema_migrations'"
  ).get();
  if (!exists) return 0;
  const row = db.prepare("select max(version) as version from schema_migrations").get() as { version: number | null };
  return row?.version ?? 0;
}

export function runMigrations(db: Database.Database): { applied: number[]; current: number } {
  db.exec(MIGRATIONS_TABLE_SQL);
  const applied: number[] = [];
  const insertVersion = db.prepare(
    "insert or ignore into schema_migrations (version, label, applied_at) values (?, ?, ?)"
  );
  const current = () => getSchemaVersion(db);

  const tx = db.transaction(() => {
    for (const migration of MIGRATIONS) {
      const row = db.prepare("select version from schema_migrations where version = ?").get(migration.version);
      if (row) continue;
      migration.up(db);
      insertVersion.run(migration.version, migration.label, new Date().toISOString());
      applied.push(migration.version);
    }
  });
  tx();

  return { applied, current: current() };
}
```

- [ ] **Step 4: Run the test to confirm it passes**

```bash
npx vitest run src/server/db/migrations.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 5: Run the full suite**

```bash
npm test
```

Expected: baseline N + 4 = N+4 passing tests.

---

## Task 4: Refactor db.ts Into db/ Module

**Files:**
- Create: `src/server/db/seed.ts`
- Create: `src/server/db/index.ts`
- Delete: `src/server/db.ts`
- Modify: every file that imported from `./db` (services.ts uses it heavily)

- [ ] **Step 1: Create db/seed.ts**

Create `src/server/db/seed.ts`:

```typescript
import type Database from "better-sqlite3";
import { nanoid } from "nanoid";

export function seedDefaults(db: Database.Database) {
  const workspace = db.prepare("select id from workspaces limit 1").get() as { id: string } | undefined;
  if (workspace) return;
  const timestamp = new Date().toISOString();
  const workspaceId = "ws_" + nanoid(10);
  db.prepare(`
    insert into workspaces (id, name, created_at, updated_at)
    values (?, ?, ?, ?)
  `).run(workspaceId, "Local Workspace", timestamp, timestamp);
  db.prepare(`
    insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "prj_" + nanoid(10),
    workspaceId,
    "Research Command Center Demo",
    "A local-first workspace for selection intelligence, source grounding, and graph-aware research.",
    "student",
    "guided",
    timestamp,
    timestamp
  );
}
```

- [ ] **Step 2: Create db/index.ts**

Create `src/server/db/index.ts`:

```typescript
import path from "node:path";
import Database from "better-sqlite3";
import { DATA_DIR, ensureDataDirs } from "../config";
import { runMigrations } from "./migrations";
import { seedDefaults } from "./seed";

let dbInstance: Database.Database | null = null;

export function nowIso() {
  return new Date().toISOString();
}

export function json(value: unknown) {
  return JSON.stringify(value ?? {});
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function getDb() {
  if (dbInstance) return dbInstance;
  ensureDataDirs();
  const dbPath = path.join(DATA_DIR, "research-command-center.sqlite");
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  runMigrations(db);
  seedDefaults(db);
  dbInstance = db;
  return db;
}

export { SCHEMA_SQL } from "./schema";
export { runMigrations, getSchemaVersion, CURRENT_SCHEMA_VERSION } from "./migrations";
```

- [ ] **Step 3: Delete the old db.ts**

```bash
rm "src/server/db.ts"
```

(Or via your editor — remove `src/server/db.ts` from disk.)

- [ ] **Step 4: Verify imports still resolve**

The existing imports in `src/server/services.ts` look like:
```typescript
import { getDb, json, nowIso, parseJson } from "./db";
```

This now resolves to `src/server/db/index.ts` automatically because Node module resolution will pick `db/index.ts` when given `./db`. No edits needed to `services.ts` for now.

- [ ] **Step 5: Run all tests**

```bash
npm test
```

Expected: N+4 tests still pass.

- [ ] **Step 6: Run the build**

```bash
npm run build
```

Expected: build succeeds.

---

## Task 5: Extract Row Mappers Into db/mappers.ts

**Files:**
- Create: `src/server/db/mappers.ts`
- Modify: `src/server/services.ts` (remove inline mapper functions; import from new file)

- [ ] **Step 1: Create db/mappers.ts**

Create `src/server/db/mappers.ts`:

```typescript
import type {
  Artifact,
  ArtifactType,
  ArtifactVersion,
  AutonomyLevel,
  CitationRecord,
  ClaimRecord,
  DepthMode,
  DocumentRecord,
  GraphEdge,
  GraphNode,
  MarkupRecord,
  Passage,
  Project,
  QualitySourceCatalogEntry,
  SelectionRecord,
  Source,
  SourceKind,
  TaskRecord
} from "../../shared/types";
import { parseJson } from "./index";

export type Row = Record<string, unknown>;

export function rowProject(row: Row): Project {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    description: row.description ? String(row.description) : null,
    defaultDepth: String(row.default_depth) as DepthMode,
    autonomyLevel: String(row.autonomy_level) as AutonomyLevel,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowSource(row: Row): Source {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind) as SourceKind,
    title: String(row.title),
    uri: row.uri ? String(row.uri) : null,
    trustLabel: String(row.trust_label) as Source["trustLabel"],
    status: String(row.status) as Source["status"],
    summary: row.summary ? String(row.summary) : null,
    metadata: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowDocument(row: Row): DocumentRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: String(row.source_id),
    title: String(row.title),
    kind: String(row.kind) as SourceKind,
    extractionMethod: String(row.extraction_method),
    wordCount: Number(row.word_count || 0),
    createdAt: String(row.created_at)
  };
}

export function rowPassage(row: Row): Passage {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: String(row.source_id),
    documentId: String(row.document_id),
    ordinal: Number(row.ordinal || 0),
    heading: row.heading ? String(row.heading) : null,
    content: String(row.content),
    charStart: Number(row.char_start || 0),
    charEnd: Number(row.char_end || 0),
    tokenEstimate: Number(row.token_estimate || 0)
  };
}

export function rowSelection(row: Row): SelectionRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: row.source_id ? String(row.source_id) : null,
    documentId: String(row.document_id),
    passageId: row.passage_id ? String(row.passage_id) : null,
    selectedText: String(row.selected_text),
    contextBefore: String(row.context_before || ""),
    contextAfter: String(row.context_after || ""),
    charStart: row.char_start === null || row.char_start === undefined ? null : Number(row.char_start),
    charEnd: row.char_end === null || row.char_end === undefined ? null : Number(row.char_end),
    pageNumber: row.page_number === null || row.page_number === undefined ? null : Number(row.page_number),
    anchorJson: parseJson<Record<string, unknown>>(row.anchor_json, {}),
    createdAt: String(row.created_at)
  };
}

export function rowArtifact(row: Row): Artifact {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    type: String(row.type) as ArtifactType,
    title: String(row.title),
    content: String(row.content),
    trustSummaryJson: parseJson<Record<string, unknown>>(row.trust_summary_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowArtifactVersion(row: Row): ArtifactVersion {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    artifactId: String(row.artifact_id),
    versionNumber: Number(row.version_number || 1),
    content: String(row.content),
    promptJson: parseJson<Record<string, unknown>>(row.prompt_json, {}),
    providerJson: parseJson<Record<string, unknown>>(row.provider_json, {}),
    sourceCoverageJson: parseJson<Record<string, unknown>>(row.source_coverage_json, {}),
    createdAt: String(row.created_at)
  };
}

export function rowClaim(row: Row): ClaimRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    artifactId: row.artifact_id ? String(row.artifact_id) : null,
    sourceId: row.source_id ? String(row.source_id) : null,
    claimText: String(row.claim_text),
    supportStatus: String(row.support_status) as ClaimRecord["supportStatus"],
    trustLabel: String(row.trust_label) as ClaimRecord["trustLabel"],
    confidence: Number(row.confidence || 0.5),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowCitation(row: Row): CitationRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: String(row.source_id),
    passageId: row.passage_id ? String(row.passage_id) : null,
    selectionId: row.selection_id ? String(row.selection_id) : null,
    artifactId: row.artifact_id ? String(row.artifact_id) : null,
    citationText: String(row.citation_text),
    createdAt: String(row.created_at)
  };
}

export function rowMarkup(row: Row): MarkupRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    targetKind: String(row.target_kind),
    targetId: row.target_id ? String(row.target_id) : null,
    markupType: String(row.markup_type) as MarkupRecord["markupType"],
    selectedText: row.selected_text ? String(row.selected_text) : null,
    body: String(row.body || ""),
    color: String(row.color || "gold"),
    anchorJson: parseJson<Record<string, unknown>>(row.anchor_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowTask(row: Row): TaskRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    title: String(row.title),
    status: String(row.status) as TaskRecord["status"],
    sourceRefJson: parseJson<Record<string, unknown>>(row.source_ref_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowQualitySource(row: Row): QualitySourceCatalogEntry {
  return {
    id: String(row.id),
    name: String(row.name),
    url: String(row.url),
    category: String(row.category),
    accessType: String(row.access_type) as QualitySourceCatalogEntry["accessType"],
    queryStatus: "catalog_only",
    queryStrategy: "none",
    notes: String(row.notes || ""),
    source: "user",
    enabled: Boolean(row.enabled),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowNode(row: Row): GraphNode {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind) as GraphNode["kind"],
    label: String(row.label),
    refId: row.ref_id ? String(row.ref_id) : null,
    confidence: Number(row.confidence || 0.5),
    metadata: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at)
  };
}

export function rowEdge(row: Row): GraphEdge {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceNodeId: String(row.source_node_id),
    targetNodeId: String(row.target_node_id),
    kind: String(row.kind) as GraphEdge["kind"],
    weight: Number(row.weight || 1),
    evidenceJson: parseJson<Record<string, unknown>>(row.evidence_json, {}),
    createdAt: String(row.created_at)
  };
}
```

- [ ] **Step 2: Update services.ts to import mappers from db/mappers.ts**

Edit `src/server/services.ts`:

Replace the existing block of inline mapper functions (the entire block starting with `type Row = Record<string, unknown>;` through the end of `function rowEdge(...)`, lines 57–262 in the current file) with a single import line near the top. The imports section near the top of services.ts already imports types from `../shared/types`; add this new import:

```typescript
import {
  Row,
  rowProject,
  rowSource,
  rowDocument,
  rowPassage,
  rowSelection,
  rowArtifact,
  rowArtifactVersion,
  rowClaim,
  rowCitation,
  rowMarkup,
  rowTask,
  rowQualitySource,
  rowNode,
  rowEdge
} from "./db/mappers";
```

Then delete the inline `type Row = ...` and all `function row*(row: Row)` blocks.

- [ ] **Step 3: Verify the id helper is preserved**

The `function id(prefix: string)` helper near the top of services.ts is still used by services.ts itself. Leave it in place; it will move with the services later.

- [ ] **Step 4: Run all tests**

```bash
npm test
```

Expected: still N+4 passing.

- [ ] **Step 5: Run the build**

```bash
npm run build
```

Expected: succeeds.

---

## Task 6: Add version.ts

**Files:**
- Create: `src/server/version.ts`

- [ ] **Step 1: Create version.ts**

Create `src/server/version.ts`:

```typescript
export const APP_NAME = "Research Command Center 2.0";
export const APP_VERSION = "0.1.0";
```

The version string is synced manually with `package.json`'s `"version": "0.1.0"`. If the two ever drift, fix the drift; do not add automated reading of package.json — the synchronous filesystem read at import time creates a cycle in the module graph for builds.

- [ ] **Step 2: Run the build**

```bash
npm run build
```

Expected: succeeds.

---

## Task 7: Provider Capability Registry

**Files:**
- Create: `src/server/providers/registry.ts`
- Create: `src/server/providers/registry.test.ts`

- [ ] **Step 1: Write the registry test**

Create `src/server/providers/registry.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import {
  PROVIDER_REGISTRY,
  getProvider,
  listProviders
} from "./registry";

describe("provider registry", () => {
  it("exposes the four core providers from the existing app", () => {
    const ids = PROVIDER_REGISTRY.map((p) => p.id);
    expect(ids).toContain("gemini");
    expect(ids).toContain("tavily");
    expect(ids).toContain("elevenlabs");
    expect(ids).toContain("local-fallback");
  });

  it("filters by kind", () => {
    const generation = listProviders("generation").map((p) => p.id);
    expect(generation).toContain("gemini");
    expect(generation).toContain("local-fallback");
    expect(generation).not.toContain("tavily");
  });

  it("looks up a provider by id", () => {
    const gemini = getProvider("gemini");
    expect(gemini?.envKeys).toEqual(["GEMINI_API_KEY"]);
    expect(gemini?.egressTarget).toBe("generativelanguage.googleapis.com");
  });

  it("treats local-fallback as having no egress", () => {
    const local = getProvider("local-fallback");
    expect(local?.egressTarget).toBeNull();
    expect(local?.requiresKey).toBe(false);
  });

  it("includes the eleven academic discovery providers as discovery entries", () => {
    const discovery = listProviders("discovery").map((p) => p.id);
    for (const id of [
      "crossref", "arxiv", "europepmc", "pubmed", "clinicaltrials",
      "plos", "semanticscholar", "doaj", "nasa-ntrs", "internet-archive", "open-library"
    ]) {
      expect(discovery).toContain(id);
    }
  });

  it("rejects duplicate provider IDs (including aliases)", () => {
    const ids = new Set<string>();
    for (const provider of PROVIDER_REGISTRY) {
      expect(ids.has(provider.id)).toBe(false);
      ids.add(provider.id);
      for (const alias of provider.aliases ?? []) {
        expect(ids.has(alias)).toBe(false);
        ids.add(alias);
      }
    }
  });
});
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
npx vitest run src/server/providers/registry.test.ts
```

Expected: FAIL with `Cannot find module './registry'`.

- [ ] **Step 3: Implement registry.ts**

Create `src/server/providers/registry.ts`:

```typescript
import { providerEnv } from "../config";

export type ProviderKind =
  | "discovery"
  | "extraction"
  | "embedding"
  | "generation"
  | "tts"
  | "export"
  | "metadata_enrichment";

export type ProviderCostTier = "local_free" | "cloud_free" | "cloud_paid" | "unknown";

export interface ProviderCapability {
  id: string;
  aliases?: string[];
  name: string;
  kind: ProviderKind;
  requiresKey: boolean;
  envKeys: string[];
  configured: () => boolean;
  egressTarget: string | null;
  costTier: ProviderCostTier;
  capabilities: string[];
  notes: string;
}

const ALWAYS = () => true;

export const PROVIDER_REGISTRY: ProviderCapability[] = [
  {
    id: "gemini",
    name: "Google Gemini",
    kind: "generation",
    requiresKey: true,
    envKeys: ["GEMINI_API_KEY"],
    configured: () => Boolean(providerEnv.geminiApiKey),
    egressTarget: "generativelanguage.googleapis.com",
    costTier: "cloud_paid",
    capabilities: ["selection_explain", "source_chat", "artifact_generation", "audio_script"],
    notes: "Default cloud generation provider. Sends prompt content to Google."
  },
  {
    id: "tavily",
    name: "Tavily Search",
    kind: "discovery",
    requiresKey: true,
    envKeys: ["TAVILY_API_KEY"],
    configured: () => Boolean(providerEnv.tavilyApiKey),
    egressTarget: "api.tavily.com",
    costTier: "cloud_paid",
    capabilities: ["web_discovery"],
    notes: "Optional web discovery provider. Sends user queries to Tavily."
  },
  {
    id: "elevenlabs",
    name: "ElevenLabs TTS",
    kind: "tts",
    requiresKey: true,
    envKeys: ["ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_A", "ELEVENLABS_VOICE_B", "ELEVENLABS_MODEL"],
    configured: () => Boolean(providerEnv.elevenLabsApiKey),
    egressTarget: "api.elevenlabs.io",
    costTier: "cloud_paid",
    capabilities: ["audio_overview_mp3"],
    notes: "Optional dialogue-mode TTS for audio overviews."
  },
  {
    id: "local-fallback",
    name: "Local Deterministic Fallback",
    kind: "generation",
    requiresKey: false,
    envKeys: [],
    configured: ALWAYS,
    egressTarget: null,
    costTier: "local_free",
    capabilities: ["offline_ingest", "deterministic_explain", "deterministic_artifacts", "script_only_audio"],
    notes: "Always available. No data leaves the machine."
  },
  {
    id: "wikipedia",
    name: "Wikipedia Search Fallback",
    kind: "discovery",
    requiresKey: false,
    envKeys: [],
    configured: ALWAYS,
    egressTarget: "en.wikipedia.org",
    costTier: "cloud_free",
    capabilities: ["web_discovery_fallback"],
    notes: "Public Wikipedia search used as a last-resort discovery fallback."
  },
  ...academicDiscoveryEntries()
];

function academicDiscoveryEntries(): ProviderCapability[] {
  const meta: Array<{ id: string; name: string; egress: string }> = [
    { id: "crossref", name: "Crossref REST API", egress: "api.crossref.org" },
    { id: "arxiv", name: "arXiv API", egress: "export.arxiv.org" },
    { id: "europepmc", name: "Europe PMC", egress: "www.ebi.ac.uk" },
    { id: "pubmed", name: "NCBI PubMed E-utilities", egress: "eutils.ncbi.nlm.nih.gov" },
    { id: "clinicaltrials", name: "ClinicalTrials.gov", egress: "clinicaltrials.gov" },
    { id: "plos", name: "PLOS Search", egress: "api.plos.org" },
    { id: "semanticscholar", name: "Semantic Scholar Graph API", egress: "api.semanticscholar.org" },
    { id: "doaj", name: "Directory of Open Access Journals", egress: "doaj.org" },
    { id: "nasa-ntrs", name: "NASA Technical Reports Server", egress: "ntrs.nasa.gov" },
    { id: "internet-archive", name: "Internet Archive Advanced Search", egress: "archive.org" },
    { id: "open-library", name: "Open Library Search", egress: "openlibrary.org" }
  ];
  return meta.map((entry) => ({
    id: entry.id,
    name: entry.name,
    kind: "discovery" as const,
    requiresKey: false,
    envKeys: [],
    configured: ALWAYS,
    egressTarget: entry.egress,
    costTier: "cloud_free" as const,
    capabilities: ["academic_discovery"],
    notes: "No API key required. Public academic index."
  }));
}

export function listProviders(kind?: ProviderKind): ProviderCapability[] {
  return kind ? PROVIDER_REGISTRY.filter((p) => p.kind === kind) : [...PROVIDER_REGISTRY];
}

export function getProvider(id: string): ProviderCapability | undefined {
  return PROVIDER_REGISTRY.find((p) => p.id === id || p.aliases?.includes(id));
}
```

- [ ] **Step 4: Run the test**

```bash
npx vitest run src/server/providers/registry.test.ts
```

Expected: 6 tests pass.

- [ ] **Step 5: Run full suite**

```bash
npm test
```

Expected: N+4+6 = N+10 passing.

---

## Task 8: Extract Gemini Provider

**Files:**
- Create: `src/server/providers/gemini.ts`
- Modify: `src/server/services.ts` (remove inline `callGemini`, import from new file)

- [ ] **Step 1: Create providers/gemini.ts**

Create `src/server/providers/gemini.ts`:

```typescript
import { providerEnv } from "../config";

export interface GeminiCallOptions {
  temperature?: number;
  maxOutputTokens?: number;
}

export async function callGemini(prompt: string, options?: GeminiCallOptions): Promise<string | null> {
  if (!providerEnv.geminiApiKey) return null;
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${providerEnv.geminiApiKey}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: options?.temperature ?? 0.3,
            maxOutputTokens: options?.maxOutputTokens ?? 1200
          }
        }),
        signal: AbortSignal.timeout(30000)
      }
    );
    const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const output = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n").trim();
    if (response.ok && output) return output;
  } catch {
    return null;
  }
  return null;
}
```

- [ ] **Step 2: Update services.ts to import callGemini**

In `src/server/services.ts`:
- Add to the import block: `import { callGemini } from "./providers/gemini";`
- Delete the inline `async function callGemini(...)` definition.

- [ ] **Step 3: Run all tests**

```bash
npm test
```

Expected: still N+10.

- [ ] **Step 4: Build**

```bash
npm run build
```

Expected: succeeds.

---

## Task 9: Extract Tavily Provider

**Files:**
- Create: `src/server/providers/tavily.ts`
- Modify: `src/server/services.ts` (move Tavily fetch + wikipedia fallback into new file)

- [ ] **Step 1: Create providers/tavily.ts**

Create `src/server/providers/tavily.ts`:

```typescript
import { providerEnv } from "../config";
import { sourceTrustForUri } from "../utils";

export interface TavilyResult {
  title: string;
  uri: string;
  description: string;
  kind: "web";
  trustLabel: ReturnType<typeof sourceTrustForUri>;
}

export async function searchTavily(query: string, maxResults: number): Promise<TavilyResult[] | null> {
  const apiKey = providerEnv.tavilyApiKey;
  if (!apiKey) return null;
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: maxResults,
        search_depth: "advanced"
      }),
      signal: AbortSignal.timeout(18000)
    });
    if (!response.ok) return null;
    const data = await response.json() as { results?: Array<{ title?: string; url?: string; content?: string }> };
    const results = (data.results ?? [])
      .filter((r) => r.title && r.url)
      .map((r): TavilyResult => ({
        title: r.title!,
        uri: r.url!,
        description: r.content || "",
        kind: "web",
        trustLabel: sourceTrustForUri(r.url)
      }));
    return results.length ? results : null;
  } catch {
    return null;
  }
}

export interface WikipediaResult {
  title: string;
  uri: string;
  description: string;
  kind: "web";
  trustLabel: "web_secondary";
}

export async function wikipediaFallback(query: string, limit: number): Promise<WikipediaResult[]> {
  try {
    const url = new URL("https://en.wikipedia.org/w/api.php");
    url.searchParams.set("action", "query");
    url.searchParams.set("list", "search");
    url.searchParams.set("srsearch", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("srlimit", String(limit));
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) return [];
    const data = await response.json() as { query?: { search?: Array<{ title: string; snippet: string }> } };
    return (data.query?.search ?? []).map((item): WikipediaResult => ({
      title: item.title,
      uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
      description: item.snippet.replace(/<[^>]+>/g, ""),
      kind: "web",
      trustLabel: "web_secondary"
    }));
  } catch {
    return [];
  }
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to the import block: `import { searchTavily, wikipediaFallback } from "./providers/tavily";`
- In `discoverSources`, replace the inline Tavily fetch block with a call to `searchTavily(parsed.query, parsed.maxResults)`. If it returns null, fall through to academic/wikipedia. The replacement looks like:

```typescript
const tavilyResults = await searchTavily(parsed.query, parsed.maxResults);
if (tavilyResults) return { results: tavilyResults };

if (parsed.sourceMode === "all") {
  const academic = await discoverAcademicIndex(parsed.query, Math.min(4, parsed.maxResults));
  if (academic.length) return { results: academic };
}

const wiki = await wikipediaFallback(parsed.query, parsed.maxResults);
if (wiki.length) return { results: wiki };
```

Delete the local `wikipediaFallback` function from services.ts.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

- [ ] **Step 4: Build**

```bash
npm run build
```

Expected: succeeds.

---

## Task 10: Extract ElevenLabs Provider

**Files:**
- Create: `src/server/providers/elevenlabs.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create providers/elevenlabs.ts**

Create `src/server/providers/elevenlabs.ts`:

```typescript
import fs from "node:fs/promises";
import path from "node:path";
import { FILES_DIR, providerEnv } from "../config";
import { clampText } from "../utils";

export interface ElevenLabsResult {
  path: string | null;
  provider: Record<string, unknown>;
}

export async function generateElevenLabsDialogue(script: string, title: string): Promise<ElevenLabsResult> {
  if (!providerEnv.elevenLabsApiKey) {
    return {
      path: null,
      provider: {
        provider: "script_only",
        reason: "Set ELEVENLABS_API_KEY plus optional ELEVENLABS_VOICE_A and ELEVENLABS_VOICE_B to generate audio."
      }
    };
  }
  const inputs = scriptToDialogueInputs(script).slice(0, 12);
  const response = await fetch("https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "xi-api-key": providerEnv.elevenLabsApiKey
    },
    body: JSON.stringify({
      inputs,
      model_id: providerEnv.elevenLabsModel
    }),
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    return {
      path: null,
      provider: {
        provider: "elevenlabs",
        status: "failed",
        statusCode: response.status,
        error: clampText(errorText, 300)
      }
    };
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  await fs.mkdir(FILES_DIR, { recursive: true });
  const filename = `${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "audio-overview"}-${Date.now()}.mp3`;
  const outputPath = path.join(FILES_DIR, filename);
  await fs.writeFile(outputPath, bytes);
  return {
    path: outputPath,
    provider: {
      provider: "elevenlabs",
      status: "generated",
      model: providerEnv.elevenLabsModel,
      bytes: bytes.byteLength
    }
  };
}

function scriptToDialogueInputs(script: string) {
  return script
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^Host [AB]:/.test(line))
    .map((line) => {
      const speakerA = line.startsWith("Host A:");
      return {
        text: clampText(line.replace(/^Host [AB]:\s*/, ""), 450),
        voice_id: speakerA ? providerEnv.elevenLabsVoiceA : providerEnv.elevenLabsVoiceB
      };
    })
    .filter((input) => input.text);
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { generateElevenLabsDialogue } from "./providers/elevenlabs";`
- Replace `maybeGenerateElevenLabsDialogue` calls with `generateElevenLabsDialogue`.
- Delete the inline `maybeGenerateElevenLabsDialogue` function and the inline `scriptToDialogueInputs` function.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

- [ ] **Step 4: Build**

```bash
npm run build
```

Expected: succeeds.

---

## Task 11: Discovery Provider Registry

**Files:**
- Create: `src/server/discovery/registry.ts`
- Modify: `src/server/academicDiscovery.ts` (export the individual fetch functions and switch `discoverAcademicIndex` to use the registry)

- [ ] **Step 1: Export the per-provider fetchers from academicDiscovery.ts**

In `src/server/academicDiscovery.ts`, change every `async function fetchCrossref(...)` etc. to `export async function fetchCrossref(...)`. The 11 affected fetchers:

```typescript
export async function fetchCrossref(...) { ... }
export async function fetchArxiv(...) { ... }
export async function fetchEuropePmc(...) { ... }
export async function fetchPubMed(...) { ... }
export async function fetchClinicalTrials(...) { ... }
export async function fetchPlos(...) { ... }
export async function fetchSemanticScholar(...) { ... }
export async function fetchDoaj(...) { ... }
export async function fetchNasaNtrs(...) { ... }
export async function fetchInternetArchive(...) { ... }
export async function fetchOpenLibrary(...) { ... }
```

- [ ] **Step 2: Create discovery/registry.ts**

Create `src/server/discovery/registry.ts`:

```typescript
import {
  AcademicDiscoveryResult,
  AcademicDiscoverySource,
  ACADEMIC_DISCOVERY_SOURCES,
  fetchArxiv,
  fetchClinicalTrials,
  fetchCrossref,
  fetchDoaj,
  fetchEuropePmc,
  fetchInternetArchive,
  fetchNasaNtrs,
  fetchOpenLibrary,
  fetchPlos,
  fetchPubMed,
  fetchSemanticScholar
} from "../academicDiscovery";

export interface DiscoveryProvider {
  id: string;
  meta: AcademicDiscoverySource;
  fetch: (query: string, limit: number) => Promise<AcademicDiscoveryResult[]>;
  defaultLimit: number;
  timeoutMs: number;
  enabledByDefault: boolean;
}

const FETCHERS: Record<string, (query: string, limit: number) => Promise<AcademicDiscoveryResult[]>> = {
  crossref: fetchCrossref,
  arxiv: fetchArxiv,
  europepmc: fetchEuropePmc,
  pubmed: fetchPubMed,
  clinicaltrials: fetchClinicalTrials,
  plos: fetchPlos,
  semanticscholar: fetchSemanticScholar,
  doaj: fetchDoaj,
  "nasa-ntrs": fetchNasaNtrs,
  "internet-archive": fetchInternetArchive,
  "open-library": fetchOpenLibrary
};

export const ACTIVE_DISCOVERY_PROVIDERS: DiscoveryProvider[] = ACADEMIC_DISCOVERY_SOURCES
  .filter((source) => source.queryStatus === "active_connector")
  .map((source) => {
    const fetcher = FETCHERS[source.id];
    if (!fetcher) {
      throw new Error(`No fetcher registered for active discovery provider ${source.id}`);
    }
    return {
      id: source.id,
      meta: source,
      fetch: fetcher,
      defaultLimit: source.id === "semanticscholar" ? 3 : 5,
      timeoutMs: 15000,
      enabledByDefault: true
    };
  });

export function getDiscoveryProvider(id: string): DiscoveryProvider | undefined {
  return ACTIVE_DISCOVERY_PROVIDERS.find((p) => p.id === id);
}
```

- [ ] **Step 3: Switch discoverAcademicIndex to iterate the registry**

In `src/server/academicDiscovery.ts`, replace the body of `discoverAcademicIndex` with:

```typescript
export async function discoverAcademicIndex(query: string, limit: number) {
  const { ACTIVE_DISCOVERY_PROVIDERS } = await import("./discovery/registry");
  const perProviderLimit = Math.max(1, Math.min(5, limit));
  const settled = await Promise.allSettled(
    ACTIVE_DISCOVERY_PROVIDERS.map((provider) =>
      provider.fetch(query, Math.min(provider.defaultLimit, perProviderLimit))
    )
  );
  const groups = settled.map((result) => result.status === "fulfilled" ? result.value : []);
  return interleaveAcademicResultGroups(groups, limit).map(publicResult);
}
```

The dynamic `await import` avoids a circular dependency between `academicDiscovery.ts` and `discovery/registry.ts`.

- [ ] **Step 4: Run all tests**

```bash
npm test
```

Expected: N+10 still passing. The behavior of `discoverAcademicIndex` is identical to before.

- [ ] **Step 5: Build**

```bash
npm run build
```

Expected: succeeds.

---

## Task 12: services/graph.ts

**Files:**
- Create: `src/server/services/graph.ts`
- Modify: `src/server/services.ts`

`graph.ts` is created first because most other service files depend on `ensureGraphNode` and `ensureGraphEdge`.

- [ ] **Step 1: Create services/graph.ts**

Create `src/server/services/graph.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, json, nowIso } from "../db";
import { rowEdge, rowNode, type Row } from "../db/mappers";
import type { GraphEdge, GraphNode } from "../../shared/types";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function graphNeighborhood(projectId: string, refId?: string, limit = 80) {
  const db = getDb();
  if (refId) {
    const center = db.prepare(
      "select * from graph_nodes where project_id = ? and (ref_id = ? or id = ?) limit 1"
    ).get(projectId, refId, refId) as Row | undefined;
    if (!center) return { nodes: [], edges: [] };
    const centerId = String(center.id);
    const edgeRows = db.prepare(`
      select * from graph_edges
      where project_id = ? and (source_node_id = ? or target_node_id = ?)
      order by weight desc limit ?
    `).all(projectId, centerId, centerId, limit) as Row[];
    const ids = new Set<string>([centerId]);
    edgeRows.forEach((edge) => {
      ids.add(String(edge.source_node_id));
      ids.add(String(edge.target_node_id));
    });
    const placeholders = [...ids].map(() => "?").join(",");
    const nodeRows = db.prepare(`select * from graph_nodes where id in (${placeholders})`).all(...ids) as Row[];
    return { nodes: nodeRows.map(rowNode), edges: edgeRows.map(rowEdge) };
  }
  const nodeRows = db.prepare(
    "select * from graph_nodes where project_id = ? order by created_at desc limit ?"
  ).all(projectId, limit) as Row[];
  const edgeRows = db.prepare(
    "select * from graph_edges where project_id = ? order by created_at desc limit ?"
  ).all(projectId, limit) as Row[];
  return { nodes: nodeRows.map(rowNode), edges: edgeRows.map(rowEdge) };
}

export function ensureGraphNode(
  projectId: string,
  kind: GraphNode["kind"],
  label: string,
  refId: string | null,
  confidence: number,
  metadata: Record<string, unknown>
) {
  const db = getDb();
  const existing = refId
    ? db.prepare("select * from graph_nodes where project_id = ? and kind = ? and ref_id = ? limit 1").get(projectId, kind, refId) as Row | undefined
    : db.prepare("select * from graph_nodes where project_id = ? and kind = ? and lower(label) = lower(?) limit 1").get(projectId, kind, label) as Row | undefined;
  if (existing) return rowNode(existing);
  const nodeId = id("gn");
  db.prepare(`
    insert into graph_nodes (id, project_id, kind, label, ref_id, confidence, metadata_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(nodeId, projectId, kind, label, refId, confidence, json(metadata), nowIso());
  return rowNode(db.prepare("select * from graph_nodes where id = ?").get(nodeId) as Row);
}

export function ensureGraphEdge(
  projectId: string,
  sourceNodeId: string,
  targetNodeId: string,
  kind: GraphEdge["kind"],
  weight: number,
  evidence: Record<string, unknown>
) {
  const db = getDb();
  const existing = db.prepare(`
    select * from graph_edges where project_id = ? and source_node_id = ? and target_node_id = ? and kind = ? limit 1
  `).get(projectId, sourceNodeId, targetNodeId, kind) as Row | undefined;
  if (existing) return rowEdge(existing);
  const edgeId = id("ge");
  db.prepare(`
    insert into graph_edges (id, project_id, source_node_id, target_node_id, kind, weight, evidence_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(edgeId, projectId, sourceNodeId, targetNodeId, kind, weight, json(evidence), nowIso());
  return rowEdge(db.prepare("select * from graph_edges where id = ?").get(edgeId) as Row);
}
```

- [ ] **Step 2: Update services.ts to import graph helpers**

In `src/server/services.ts`:
- Add to import block: `import { ensureGraphEdge, ensureGraphNode, graphNeighborhood } from "./services/graph";`
- Delete the inline `graphNeighborhood`, `ensureGraphNode`, `ensureGraphEdge` functions (and any local `id()` they shared if it can be deleted; keep the top-level `id()` helper in services.ts since other code still uses it).

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 13: services/projects.ts

**Files:**
- Create: `src/server/services/projects.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/projects.ts**

Create `src/server/services/projects.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, nowIso } from "../db";
import { rowProject, type Row } from "../db/mappers";
import { createProjectSchema } from "../../shared/contracts";
import { ensureGraphNode } from "./graph";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function listProjects() {
  return getDb()
    .prepare("select * from projects order by updated_at desc")
    .all()
    .map((row) => rowProject(row as Row));
}

export function createProject(input: unknown) {
  const parsed = createProjectSchema.parse(input);
  const db = getDb();
  const workspace = db.prepare("select id from workspaces order by created_at limit 1").get() as { id: string };
  const timestamp = nowIso();
  const projectId = id("prj");
  db.prepare(`
    insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    projectId,
    workspace.id,
    parsed.name,
    parsed.description ?? null,
    parsed.defaultDepth,
    parsed.autonomyLevel,
    timestamp,
    timestamp
  );
  ensureGraphNode(projectId, "project", parsed.name, projectId, 1, { defaultDepth: parsed.defaultDepth });
  return getProject(projectId);
}

export function getProject(projectId: string) {
  const row = getDb().prepare("select * from projects where id = ?").get(projectId) as Row | undefined;
  if (!row) throw new Error("Project not found");
  return rowProject(row);
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { createProject, getProject, listProjects } from "./services/projects";`
- Delete the inline `listProjects`, `createProject`, `getProject` functions.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 14: services/sources.ts

**Files:**
- Create: `src/server/services/sources.ts`
- Modify: `src/server/services.ts`

This file owns: `listSources`, `addQualitySource`, `listQualitySourceCatalog`, `discoverSources`.

- [ ] **Step 1: Create services/sources.ts**

Create `src/server/services/sources.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, nowIso } from "../db";
import { rowQualitySource, rowSource, type Row } from "../db/mappers";
import {
  addQualitySourceSchema,
  discoverSourcesSchema
} from "../../shared/contracts";
import {
  EXCLUDED_ACADEMIC_SOURCES,
  QUALITY_SOURCE_CATALOG,
  discoverAcademicIndex,
  normalizeQualitySourceInput
} from "../academicDiscovery";
import { searchTavily, wikipediaFallback } from "../providers/tavily";
import type { QualitySourceCatalogEntry } from "../../shared/types";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function listSources(projectId: string) {
  return getDb()
    .prepare("select * from sources where project_id = ? order by created_at desc")
    .all(projectId)
    .map((row) => rowSource(row as Row));
}

export function listQualitySourceCatalog() {
  const builtIn: QualitySourceCatalogEntry[] = QUALITY_SOURCE_CATALOG.map((source) => ({
    id: source.id,
    name: source.name,
    url: source.url,
    category: source.category,
    accessType: source.accessType,
    queryStatus: source.queryStatus,
    queryStrategy: source.queryStrategy,
    queryTemplate: source.queryTemplate,
    notes: source.qualityNote,
    source: "built_in",
    enabled: true,
    createdAt: null,
    updatedAt: null
  }));
  const user = getDb()
    .prepare("select * from quality_sources where enabled = 1 order by updated_at desc, name")
    .all()
    .map((row) => rowQualitySource(row as Row));
  return {
    sources: [...user, ...builtIn],
    excludedSources: EXCLUDED_ACADEMIC_SOURCES
  };
}

export function addQualitySource(input: unknown) {
  const parsed = addQualitySourceSchema.parse(input);
  const normalized = normalizeQualitySourceInput(parsed);
  const timestamp = nowIso();
  const sourceId = id("qsrc");
  getDb().prepare(`
    insert into quality_sources (id, name, url, category, access_type, notes, enabled, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    sourceId,
    normalized.name,
    normalized.url,
    normalized.category,
    normalized.accessType,
    normalized.notes,
    timestamp,
    timestamp
  );
  return rowQualitySource(getDb().prepare("select * from quality_sources where id = ?").get(sourceId) as Row);
}

export async function discoverSources(input: unknown) {
  const parsed = discoverSourcesSchema.parse(input);
  if (parsed.sourceMode === "academic") {
    const academic = await discoverAcademicIndex(parsed.query, parsed.maxResults);
    if (academic.length) return { results: academic };
    return {
      results: [{
        title: `Academic seed: ${parsed.query}`,
        uri: null,
        description: "No academic index result was available. Add a DOI, abstract, PDF, or pasted source text to continue.",
        content: "",
        kind: "text" as const,
        trustLabel: "user_note"
      }]
    };
  }

  const tavily = await searchTavily(parsed.query, parsed.maxResults);
  if (tavily) return { results: tavily };

  if (parsed.sourceMode === "all") {
    const academic = await discoverAcademicIndex(parsed.query, Math.min(4, parsed.maxResults));
    if (academic.length) return { results: academic };
  }

  const wiki = await wikipediaFallback(parsed.query, parsed.maxResults);
  if (wiki.length) return { results: wiki };
  return {
    results: [{
      title: `Manual research seed: ${parsed.query}`,
      uri: null,
      description: "No external discovery provider was available. Add pasted text or a URL to continue locally.",
      kind: "text" as const,
      trustLabel: "user_note"
    }]
  };
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { addQualitySource, discoverSources, listQualitySourceCatalog, listSources } from "./services/sources";`
- Delete inline `listSources`, `listQualitySourceCatalog`, `addQualitySource`, `discoverSources`, and the helper `wikipediaFallback`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 15: services/ingestion.ts

**Files:**
- Create: `src/server/services/ingestion.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/ingestion.ts**

Create `src/server/services/ingestion.ts`:

```typescript
import { nanoid } from "nanoid";
import * as cheerio from "cheerio";
import { PDFParse } from "pdf-parse";
import { getDb, json, nowIso } from "../db";
import { rowSource, type Row } from "../db/mappers";
import { ingestSourceSchema } from "../../shared/contracts";
import {
  clampText,
  countWords,
  estimateTokens,
  keywords,
  sourceTrustForUri,
  splitIntoPassages,
  titleFromText
} from "../utils";
import { ensureGraphEdge, ensureGraphNode } from "./graph";
import { getProject } from "./projects";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export async function ingestSource(input: unknown) {
  const parsed = ingestSourceSchema.parse(input);
  const db = getDb();
  const project = getProject(parsed.projectId);
  const timestamp = nowIso();
  let content = parsed.content || "";
  let extractionMethod = "provided_text";
  let title = parsed.title || "";

  if (parsed.uri && parsed.kind === "web") {
    const fetched = await fetchReadableText(parsed.uri);
    content = fetched.text;
    title = title || fetched.title || parsed.uri;
    extractionMethod = fetched.method;
  }

  if (parsed.kind === "pdf") {
    const extracted = parsed.uri
      ? await fetchPdfText(parsed.uri)
      : await extractPdfTextFromPayload(content);
    content = extracted.text;
    title = title || parsed.title || extracted.title || "PDF Source";
    extractionMethod = extracted.method;
  }

  if (!content.trim()) throw new Error("No readable content found for source");
  title = title || titleFromText(content, parsed.uri || "Untitled Source");
  const sourceId = id("src");
  const documentId = id("doc");
  const trustLabel = sourceTrustForUri(parsed.uri);
  const summary = summarizeText(content);

  const tx = db.transaction(() => {
    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(sourceId, project.id, parsed.kind, title, parsed.uri ?? null, trustLabel, "ready", summary, json(parsed.metadata ?? {}), timestamp, timestamp);

    db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, raw_path, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(documentId, project.id, sourceId, title, parsed.kind, extractionMethod, countWords(content), null, timestamp);

    const chunks = splitIntoPassages(content);
    const insertPassage = db.prepare(`
      insert into passages (id, project_id, source_id, document_id, section_id, ordinal, heading, content, char_start, char_end, token_estimate, embedding_json)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertFts = db.prepare(`
      insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
      values (?, ?, ?, ?, ?, ?)
    `);
    chunks.forEach((chunk, index) => {
      const passageId = id("pas");
      insertPassage.run(
        passageId,
        project.id,
        sourceId,
        documentId,
        null,
        index,
        index === 0 ? title : null,
        chunk.content,
        chunk.charStart,
        chunk.charEnd,
        estimateTokens(chunk.content),
        json(simpleEmbedding(chunk.content))
      );
      insertFts.run(passageId, project.id, documentId, sourceId, title, chunk.content);
    });

    const projectNode = ensureGraphNode(project.id, "project", project.name, project.id, 1, {});
    const sourceNode = ensureGraphNode(project.id, "source", title, sourceId, 0.95, { uri: parsed.uri ?? null, trustLabel });
    ensureGraphEdge(project.id, projectNode.id, sourceNode.id, "created_from", 1, { sourceId });
    for (const term of keywords(content, 10)) {
      const conceptNode = ensureGraphNode(project.id, "concept", term, null, 0.6, { extractedFrom: sourceId });
      ensureGraphEdge(project.id, sourceNode.id, conceptNode.id, "appears_in", 0.5, { sourceId });
    }
  });

  tx();
  const sourceRow = db.prepare("select * from sources where id = ?").get(sourceId) as Row;
  const documentRow = db.prepare("select * from documents where id = ?").get(documentId) as Row;
  return {
    source: rowSource(sourceRow),
    document: {
      id: String(documentRow.id),
      projectId: String(documentRow.project_id),
      sourceId: String(documentRow.source_id),
      title: String(documentRow.title),
      kind: String(documentRow.kind),
      extractionMethod: String(documentRow.extraction_method),
      wordCount: Number(documentRow.word_count || 0),
      createdAt: String(documentRow.created_at)
    }
  };
}

async function fetchReadableText(uri: string) {
  const url = new URL(uri);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only http(s) URLs are allowed");
  if (isBlockedHost(url.hostname)) throw new Error("That URL is not allowed for local security reasons");
  const response = await fetch(url, {
    headers: { "user-agent": "ResearchCommandCenter/2.0" },
    signal: AbortSignal.timeout(18000)
  });
  if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
  const type = response.headers.get("content-type") || "";
  const body = await response.text();
  if (type.includes("html") || body.includes("<html")) {
    const $ = cheerio.load(body);
    $("script,style,nav,header,footer,aside,form,noscript").remove();
    const title = $("title").first().text().trim() || $("h1").first().text().trim() || url.hostname;
    const main = $("article").text() || $("main").text() || $("body").text();
    return { title, text: normalizeExtractedText(main), method: "cheerio_readability_fallback" };
  }
  return { title: url.hostname, text: normalizeExtractedText(body), method: "plain_text_fetch" };
}

async function fetchPdfText(uri: string) {
  const url = new URL(uri);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only http(s) PDF URLs are allowed");
  if (isBlockedHost(url.hostname)) throw new Error("That PDF URL is not allowed for local security reasons");
  const response = await fetch(url, {
    headers: { "user-agent": "ResearchCommandCenter/2.0" },
    signal: AbortSignal.timeout(24000)
  });
  if (!response.ok) throw new Error(`PDF fetch failed: ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  return extractPdfText(buffer, "pdf_parse_url");
}

async function extractPdfTextFromPayload(payload: string) {
  const buffer = decodePdfPayload(payload);
  if (!buffer) throw new Error("PDF ingestion expects a PDF upload payload or a PDF URL");
  return extractPdfText(buffer, "pdf_parse_upload");
}

async function extractPdfText(data: Buffer, method: string) {
  if (data.byteLength > 30 * 1024 * 1024) throw new Error("PDF is larger than the 30 MB local ingestion limit");
  const parser = new PDFParse({ data });
  try {
    const result = await parser.getText();
    const text = normalizeExtractedText(result.text || "");
    if (!text) throw new Error("No selectable text could be extracted from that PDF");
    return { title: "PDF Source", text, method };
  } finally {
    await parser.destroy();
  }
}

function decodePdfPayload(payload: string) {
  const trimmed = payload.trim();
  const base64 = trimmed.startsWith("data:")
    ? trimmed.slice(trimmed.indexOf(",") + 1)
    : trimmed;
  if (!base64 || !/^[a-z0-9+/=\s]+$/i.test(base64)) return null;
  return Buffer.from(base64.replace(/\s+/g, ""), "base64");
}

export function isBlockedHost(hostname: string) {
  const lower = hostname.toLowerCase();
  return lower === "localhost" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    /^127\./.test(lower) ||
    /^10\./.test(lower) ||
    /^192\.168\./.test(lower) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(lower) ||
    lower === "169.254.169.254";
}

function normalizeExtractedText(text: string) {
  return text
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]*/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.split(/\s+/).length >= 4)
    .join("\n\n")
    .trim()
    .slice(0, 200000);
}

function summarizeText(text: string) {
  const words = text.trim().split(/\s+/).slice(0, 64).join(" ");
  return `${words}${countWords(text) > 64 ? "..." : ""}`;
}

function simpleEmbedding(text: string) {
  const vector = new Array<number>(32).fill(0);
  for (const [index, char] of [...text.toLowerCase()].entries()) {
    vector[index % vector.length] += char.charCodeAt(0) / 255;
  }
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => Number((value / length).toFixed(5)));
}

// Suppress unused import warning for clampText in this module: re-exported below for callers.
export const __clampText = clampText;
```

(The `__clampText` re-export is a defensive belt-and-braces — if `clampText` is genuinely unused, delete the import. Verify after implementing.)

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { ingestSource } from "./services/ingestion";`
- Delete inline `ingestSource`, `fetchReadableText`, `fetchPdfText`, `extractPdfTextFromPayload`, `extractPdfText`, `decodePdfPayload`, `isBlockedHost`, `normalizeExtractedText`, `summarizeText`, `simpleEmbedding`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 16: services/retrieval.ts

**Files:**
- Create: `src/server/services/retrieval.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/retrieval.ts**

Create `src/server/services/retrieval.ts`:

```typescript
import { getDb } from "../db";
import { type Row } from "../db/mappers";
import { hybridSearchSchema } from "../../shared/contracts";
import type { SearchResult } from "../../shared/types";

export function hybridSearch(input: unknown): SearchResult[] {
  const parsed = hybridSearchSchema.parse(input);
  const db = getDb();
  const ftsQuery = parsed.query
    .replace(/["']/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part}*`)
    .join(" OR ");
  let rows: Row[] = [];
  if (ftsQuery) {
    try {
      rows = db.prepare(`
        select p.id as passage_id, p.document_id, p.source_id, d.title, p.content, bm25(passage_fts) as rank
        from passage_fts
        join passages p on p.id = passage_fts.passage_id
        join documents d on d.id = p.document_id
        where passage_fts match ? and p.project_id = ?
        order by rank limit ?
      `).all(ftsQuery, parsed.projectId, parsed.limit) as Row[];
    } catch {
      rows = [];
    }
  }
  if (!rows.length) {
    rows = db.prepare(`
      select p.id as passage_id, p.document_id, p.source_id, d.title, p.content, 1 as rank
      from passages p
      join documents d on d.id = p.document_id
      where p.project_id = ? and lower(p.content) like lower(?)
      order by p.ordinal limit ?
    `).all(parsed.projectId, `%${parsed.query}%`, parsed.limit) as Row[];
  }
  return rows.map((row, index) => ({
    passageId: String(row.passage_id),
    documentId: String(row.document_id),
    sourceId: String(row.source_id),
    title: String(row.title),
    content: String(row.content),
    score: Math.max(0.1, 1 - index * 0.08),
    reason: "hybrid"
  }));
}

export function passagesForSources(projectId: string, sourceIds: string[], limit: number): SearchResult[] {
  if (!sourceIds.length) return [];
  const placeholders = sourceIds.map(() => "?").join(",");
  const rows = getDb().prepare(`
    select p.id as passage_id, p.document_id, p.source_id, d.title, p.content
    from passages p
    join documents d on d.id = p.document_id
    where p.project_id = ? and p.source_id in (${placeholders})
    order by d.created_at desc, p.ordinal
    limit ?
  `).all(projectId, ...sourceIds, limit) as Row[];
  return rows.map((row, index) => ({
    passageId: String(row.passage_id),
    documentId: String(row.document_id),
    sourceId: String(row.source_id),
    title: String(row.title),
    content: String(row.content),
    score: Math.max(0.1, 1 - index * 0.03),
    reason: "hybrid"
  }));
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { hybridSearch, passagesForSources } from "./services/retrieval";`
- Delete inline `hybridSearch` and `passagesForSources`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 17: services/annotations.ts

**Files:**
- Create: `src/server/services/annotations.ts`
- Modify: `src/server/services.ts`

This file owns: `getDocument`, `createSelection`, `getSelection`, `listSelections`, `createMarkup`, `listMarkups`, `createNoteFromSelection`, `listNotes`.

- [ ] **Step 1: Create services/annotations.ts**

Create `src/server/services/annotations.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, json, nowIso } from "../db";
import {
  rowMarkup,
  rowSelection,
  rowSource,
  rowDocument,
  rowPassage,
  type Row
} from "../db/mappers";
import {
  createMarkupSchema,
  createSelectionSchema
} from "../../shared/contracts";
import { clampText, keywords } from "../utils";
import { ensureGraphEdge, ensureGraphNode } from "./graph";
import { getProject } from "./projects";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function getDocument(documentId: string) {
  const db = getDb();
  const row = db.prepare("select * from documents where id = ?").get(documentId) as Row | undefined;
  if (!row) throw new Error("Document not found");
  const document = rowDocument(row);
  const passages = db.prepare("select * from passages where document_id = ? order by ordinal").all(documentId).map((item) => rowPassage(item as Row));
  const source = db.prepare("select * from sources where id = ?").get(document.sourceId) as Row | undefined;
  return { document, source: source ? rowSource(source) : null, passages };
}

export function listDocuments(projectId: string) {
  return getDb().prepare("select * from documents where project_id = ? order by created_at desc").all(projectId).map((row) => rowDocument(row as Row));
}

export function createSelection(input: unknown) {
  const parsed = createSelectionSchema.parse(input);
  const db = getDb();
  const doc = db.prepare("select * from documents where id = ? and project_id = ?").get(parsed.documentId, parsed.projectId) as Row | undefined;
  if (!doc) throw new Error("Document not found");
  const timestamp = nowIso();
  const selectionId = id("sel");
  const sourceId = String(doc.source_id);
  db.prepare(`
    insert into selections (id, project_id, source_id, document_id, passage_id, selected_text, context_before, context_after, char_start, char_end, page_number, anchor_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    selectionId,
    parsed.projectId,
    sourceId,
    parsed.documentId,
    parsed.passageId ?? null,
    parsed.selectedText,
    parsed.contextBefore,
    parsed.contextAfter,
    parsed.charStart ?? null,
    parsed.charEnd ?? null,
    parsed.pageNumber ?? null,
    json(parsed.anchorJson ?? {}),
    timestamp
  );
  db.prepare("insert into highlights (id, project_id, selection_id, color, note, created_at) values (?, ?, ?, ?, ?, ?)")
    .run(id("hlt"), parsed.projectId, selectionId, "gold", null, timestamp);

  const selectionNode = ensureGraphNode(parsed.projectId, "selection", clampText(parsed.selectedText, 80), selectionId, 0.9, { documentId: parsed.documentId });
  if (parsed.passageId) {
    const passageNode = ensureGraphNode(parsed.projectId, "passage", `Passage ${parsed.passageId.slice(-4)}`, parsed.passageId, 0.8, {});
    ensureGraphEdge(parsed.projectId, passageNode.id, selectionNode.id, "created_from", 1, { passageId: parsed.passageId });
  }
  for (const term of keywords(parsed.selectedText, 6)) {
    const conceptNode = ensureGraphNode(parsed.projectId, "concept", term, null, 0.7, { extractedFrom: selectionId });
    ensureGraphEdge(parsed.projectId, selectionNode.id, conceptNode.id, "elaboration", 0.75, { selectionId });
  }

  return getSelection(selectionId);
}

export function getSelection(selectionId: string) {
  const row = getDb().prepare("select * from selections where id = ?").get(selectionId) as Row | undefined;
  if (!row) throw new Error("Selection not found");
  return rowSelection(row);
}

export function listSelections(projectId: string) {
  return getDb()
    .prepare("select * from selections where project_id = ? order by created_at desc limit 50")
    .all(projectId)
    .map((row) => rowSelection(row as Row));
}

export function createMarkup(input: unknown) {
  const parsed = createMarkupSchema.parse(input);
  getProject(parsed.projectId);
  const timestamp = nowIso();
  const markupId = id("mrk");
  getDb().prepare(`
    insert into markups (id, project_id, target_kind, target_id, markup_type, selected_text, body, color, anchor_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    markupId,
    parsed.projectId,
    parsed.targetKind,
    parsed.targetId ?? null,
    parsed.markupType,
    parsed.selectedText ?? null,
    parsed.body,
    parsed.color,
    json(parsed.anchorJson ?? {}),
    timestamp,
    timestamp
  );
  const label = parsed.selectedText ? clampText(parsed.selectedText, 70) : `${parsed.markupType} on ${parsed.targetKind}`;
  const markupNode = ensureGraphNode(parsed.projectId, "note", label, markupId, 0.7, {
    targetKind: parsed.targetKind,
    targetId: parsed.targetId ?? null,
    markupType: parsed.markupType
  });
  if (parsed.targetId) {
    const targetNode = ensureGraphNode(parsed.projectId, "task", `${parsed.targetKind}:${parsed.targetId}`, parsed.targetId, 0.55, { universalTarget: true });
    ensureGraphEdge(parsed.projectId, targetNode.id, markupNode.id, "created_from", 0.8, { markupId });
  }
  return rowMarkup(getDb().prepare("select * from markups where id = ?").get(markupId) as Row);
}

export function listMarkups(projectId: string) {
  return getDb()
    .prepare("select * from markups where project_id = ? order by updated_at desc limit 200")
    .all(projectId)
    .map((row) => rowMarkup(row as Row));
}

export function createNoteFromSelection(selectionId: string, title?: string) {
  const selection = getSelection(selectionId);
  const db = getDb();
  const timestamp = nowIso();
  const noteId = id("note");
  db.prepare(`
    insert into notes (id, project_id, selection_id, title, body, format, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    noteId,
    selection.projectId,
    selection.id,
    title || clampText(selection.selectedText, 80),
    `> ${selection.selectedText}\n\nNotes:\n`,
    "markdown",
    timestamp,
    timestamp
  );
  const noteNode = ensureGraphNode(selection.projectId, "note", title || clampText(selection.selectedText, 80), noteId, 0.75, {});
  const selectionNode = ensureGraphNode(selection.projectId, "selection", clampText(selection.selectedText, 80), selection.id, 0.9, {});
  ensureGraphEdge(selection.projectId, selectionNode.id, noteNode.id, "created_from", 1, { selectionId });
  return db.prepare("select * from notes where id = ?").get(noteId);
}

export function listNotes(projectId: string) {
  return getDb().prepare("select * from notes where project_id = ? order by updated_at desc").all(projectId);
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { createMarkup, createNoteFromSelection, createSelection, getDocument, getSelection, listDocuments, listMarkups, listNotes, listSelections } from "./services/annotations";`
- Delete inline equivalents.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 18: services/artifacts.ts

**Files:**
- Create: `src/server/services/artifacts.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/artifacts.ts**

Create `src/server/services/artifacts.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, json, nowIso } from "../db";
import { rowArtifact, rowArtifactVersion, type Row } from "../db/mappers";
import { generateArtifactSchema } from "../../shared/contracts";
import { clampText, keywords } from "../utils";
import type { ArtifactType, SearchResult } from "../../shared/types";
import { callGemini } from "../providers/gemini";
import { ensureGraphEdge, ensureGraphNode } from "./graph";
import { getSelection } from "./annotations";
import { hybridSearch, passagesForSources } from "./retrieval";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function listArtifacts(projectId: string) {
  return getDb()
    .prepare("select * from artifacts where project_id = ? order by updated_at desc")
    .all(projectId)
    .map((row) => rowArtifact(row as Row));
}

export function listArtifactVersions(projectId: string, artifactId?: string) {
  if (artifactId) {
    return getDb().prepare(`
      select * from artifact_versions
      where project_id = ? and artifact_id = ?
      order by version_number desc, created_at desc
    `).all(projectId, artifactId).map((row) => rowArtifactVersion(row as Row));
  }
  return getDb().prepare(`
    select * from artifact_versions
    where project_id = ?
    order by created_at desc
    limit 500
  `).all(projectId).map((row) => rowArtifactVersion(row as Row));
}

export async function generateArtifact(input: unknown) {
  const parsed = generateArtifactSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const selection = parsed.selectionId ? getSelection(parsed.selectionId) : null;
  const query = selection?.selectedText || parsed.instructions || parsed.type;
  const passages = parsed.sourceIds?.length
    ? passagesForSources(parsed.projectId, parsed.sourceIds, 18)
    : hybridSearch({ projectId: parsed.projectId, query, limit: parsed.type === "deep-research-report" ? 18 : 8 });
  const title = parsed.title || artifactTitle(parsed.type, selection?.selectedText);
  const generated = await providerArtifactContent(parsed.type, title, selection?.selectedText ?? "", passages, parsed.instructions);
  const content = generated.content;
  const artifactId = id("art");
  const trust = {
    usedSourceCount: new Set(passages.map((p) => p.sourceId)).size,
    citedPassageCount: passages.length,
    weakClaims: parsed.type === "report" ? 1 : 0,
    generatedAt: timestamp,
    status: "draft_with_source_trail",
    provider: generated.provider.provider
  };
  db.prepare(`
    insert into artifacts (id, project_id, type, title, content, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(artifactId, parsed.projectId, parsed.type, title, content, json(trust), timestamp, timestamp);
  const artifactNode = ensureGraphNode(parsed.projectId, "artifact", title, artifactId, 0.8, { type: parsed.type });
  db.prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id("av"),
    parsed.projectId,
    artifactId,
    1,
    content,
    json({ type: parsed.type, instructions: parsed.instructions ?? null }),
    json(generated.provider),
    json({ passageIds: passages.map((p) => p.passageId), sourceIds: [...new Set(passages.map((p) => p.sourceId))] }),
    timestamp
  );
  passages.slice(0, 5).forEach((passage, index) => {
    db.prepare(`
      insert into citations (id, project_id, source_id, passage_id, selection_id, artifact_id, citation_text, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id("cit"), parsed.projectId, passage.sourceId, passage.passageId, selection?.id ?? null, artifactId, `[S${index + 1}] ${passage.title}`, timestamp);
  });
  extractSimpleClaims(content).forEach((claim) => {
    const claimId = id("clm");
    db.prepare(`
      insert into claims (id, project_id, artifact_id, source_id, claim_text, support_status, trust_label, confidence, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(claimId, parsed.projectId, artifactId, passages[0]?.sourceId ?? null, claim, "needs_verification", "model_inference", 0.55, timestamp, timestamp);
    const claimNode = ensureGraphNode(parsed.projectId, "claim", clampText(claim, 90), claimId, 0.55, { artifactId });
    ensureGraphEdge(parsed.projectId, artifactNode.id, claimNode.id, "created_from", 0.75, { artifactId, claimId });
  });
  const artifact = rowArtifact(db.prepare("select * from artifacts where id = ?").get(artifactId) as Row);
  for (const passage of passages.slice(0, 4)) {
    const passageNode = ensureGraphNode(parsed.projectId, "passage", `${passage.title} p.${passage.passageId.slice(-4)}`, passage.passageId, 0.65, {});
    ensureGraphEdge(parsed.projectId, passageNode.id, artifactNode.id, "supports", 0.65, { artifactId });
  }
  return artifact;
}

export async function providerArtifactContent(type: ArtifactType, title: string, selectedText: string, passages: SearchResult[], instructions?: string) {
  const fallback = artifactContent(type, title, selectedText, passages, instructions);
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}\n${clampText(p.content, 700)}`).join("\n\n");
  const prompt = [
    `Create a ${type} artifact titled "${title}" for Research Command Center.`,
    "Use only the notebook sources below. Keep citations inline as [S1], [S2], etc. Include gaps and caveats when evidence is weak.",
    selectedText ? `Selected span:\n${selectedText}` : "",
    instructions ? `User instructions:\n${instructions}` : "",
    sourceRefs ? `Notebook sources:\n${sourceRefs}` : "Notebook sources: none",
    "Return Markdown only."
  ].filter(Boolean).join("\n\n");
  const maxOutputTokens = type === "deep-research-report" ? 2200 : type === "audio-overview" || type === "audio-script" ? 1300 : 1400;
  const gemini = await callGemini(prompt, { temperature: 0.28, maxOutputTokens });
  if (gemini) {
    return {
      content: gemini,
      provider: { provider: "gemini", model: "gemini-2.5-flash", fallbackUsed: false }
    };
  }
  return {
    content: fallback,
    provider: { provider: "local-fallback", fallbackUsed: true }
  };
}

function artifactTitle(type: ArtifactType, seed?: string) {
  const base = type.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
  return seed ? `${base}: ${clampText(seed, 70)}` : base;
}

function artifactContent(type: ArtifactType, title: string, selectedText: string, passages: SearchResult[], instructions?: string) {
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}\n${clampText(p.content, 420)}`).join("\n\n");
  const seed = selectedText ? `\n\n## Selected Span\n\n${selectedText}` : "";
  const instructionBlock = instructions ? `\n\n## Instructions\n\n${instructions}` : "";
  if (type === "deep-research-report") {
    const themes = keywords(passages.map((passage) => passage.content).join("\n"), 10);
    return `# ${title}${instructionBlock}\n\n## Executive Thesis\n\nThe imported source set points to ${themes.slice(0, 4).join(", ") || "several connected themes"}. This report is grounded only in the current notebook sources and should be expanded as source coverage improves.\n\n## Source Synthesis\n\n${passages.length ? passages.map((p, i) => `- [S${i + 1}] ${clampText(p.content, 360)}`).join("\n") : "No imported source passages were available."}\n\n## Evidence Map\n\n${themes.map((theme) => `- ${theme}: review supporting and conflicting passages before finalizing.`).join("\n") || "- Add more source material to build the evidence map."}\n\n## Gaps And Follow-Up\n\n- Check whether primary sources are present.\n- Add counterpoint sources before using this as a final report.\n- Convert important claims into Evidence Board review items.\n\n## Source Trail\n\n${sourceRefs || "No passages found yet."}`;
  }
  if (type === "audio-overview" || type === "audio-script") {
    return audioScriptContent(title, passages, instructions);
  }
  if (type === "faq") {
    return `# ${title}${seed}${instructionBlock}\n\n## FAQ\n\n1. What is the main idea?\n   The selected material should be interpreted through the cited project sources.\n\n2. What evidence supports it?\n   See the source trail below.\n\n3. What should be checked next?\n   Look for counterexamples, newer sources, and primary evidence.\n\n## Source Trail\n\n${sourceRefs || "No passages found yet."}`;
  }
  if (type === "briefing") {
    return `# ${title}${seed}${instructionBlock}\n\n## Bottom Line\n\nThe current source set supports a cautious draft briefing. The key next step is to verify major claims against primary passages.\n\n## Evidence\n\n${sourceRefs || "No passages found yet."}\n\n## Risks And Gaps\n\n- Source coverage may be incomplete.\n- Claims should be challenged before final publication.`;
  }
  return `# ${title}${seed}${instructionBlock}\n\n## Draft\n\n${passages.length ? passages.map((p, i) => `- [S${i + 1}] ${clampText(p.content, 260)}`).join("\n") : "No source passages were found yet."}\n\n## Source Trail\n\n${sourceRefs || "No passages found yet."}`;
}

export function audioScriptContent(title: string, passages: SearchResult[], instructions?: string) {
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}: ${clampText(p.content, 230)}`).join("\n");
  return `# ${title}\n\n## Podcast Script\n\nHost A: Welcome. Today we are unpacking the current notebook sources and looking for what they actually support.\n\nHost B: The central thread is ${clampText(passages[0]?.content || instructions || "still forming because the notebook needs more sources", 260)}\n\nHost A: The strongest source trail starts here:\n${sourceRefs || "No source trail exists yet."}\n\nHost B: The main caveat is source coverage. Before treating this as settled, we should look for primary sources, contradictions, and newer evidence.\n\nHost A: Final takeaway: keep the useful explanation, but keep the citation trail visible.`;
}

export function extractSimpleClaims(content: string) {
  return content
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 60 && !sentence.startsWith("#"))
    .slice(0, 8);
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { audioScriptContent, generateArtifact, listArtifactVersions, listArtifacts } from "./services/artifacts";`
- Delete inline `listArtifacts`, `listArtifactVersions`, `generateArtifact`, `providerArtifactContent`, `artifactTitle`, `artifactContent`, `audioScriptContent`, `extractSimpleClaims`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 19: services/intelligence.ts

**Files:**
- Create: `src/server/services/intelligence.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/intelligence.ts**

Create `src/server/services/intelligence.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, json, nowIso } from "../db";
import {
  chatSourcesSchema,
  explainSelectionSchema
} from "../../shared/contracts";
import { clampText } from "../utils";
import { providerEnv } from "../config";
import { callGemini } from "../providers/gemini";
import { hybridSearch, passagesForSources } from "./retrieval";
import { getSelection } from "./annotations";
import { getProject } from "./projects";
import type { DepthMode, SearchResult } from "../../shared/types";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export async function explainSelection(input: unknown) {
  const parsed = explainSelectionSchema.parse(input);
  const db = getDb();
  const selection = parsed.selectionId ? getSelection(parsed.selectionId) : null;
  const text = selection?.selectedText || parsed.text || "";
  const context = selection ? `${selection.contextBefore}\n${selection.selectedText}\n${selection.contextAfter}` : text;
  const related = hybridSearch({ projectId: parsed.projectId, query: text, limit: 5 });
  const content = await providerExplain(text, context, parsed.depthMode, parsed.goal, related);
  const timestamp = nowIso();
  const explanationId = id("exp");
  db.prepare(`
    insert into explanation_variants (id, project_id, selection_id, depth_mode, content, model_provider, model_name, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    explanationId,
    parsed.projectId,
    selection?.id ?? null,
    parsed.depthMode,
    content,
    providerEnv.geminiApiKey || providerEnv.openaiApiKey ? "configured-provider" : "local-fallback",
    providerEnv.openaiModel || "deterministic-depth-template",
    json({ relatedPassageIds: related.map((item) => item.passageId) }),
    timestamp
  );
  return { id: explanationId, content, related };
}

async function providerExplain(text: string, context: string, depth: DepthMode, goal: string | undefined, related: SearchResult[]) {
  const sourceList = related.map((item, index) => `[S${index + 1}] ${item.title}: ${clampText(item.content, 260)}`).join("\n");
  const prompt = [
    `Explain the selected text in ${depth} mode.`,
    goal ? `User goal: ${goal}` : "",
    `Selected text: ${text}`,
    `Context: ${context}`,
    sourceList ? `Related source passages:\n${sourceList}` : "",
    "Return a concise, source-grounded explanation with caveats."
  ].filter(Boolean).join("\n\n");

  const gemini = await callGemini(prompt, { temperature: 0.35, maxOutputTokens: 900 });
  if (gemini) return gemini;

  return fallbackExplanation(text, depth, related);
}

function fallbackExplanation(text: string, depth: DepthMode, related: SearchResult[]) {
  const base = clampText(text, 420);
  const sources = related.slice(0, 3).map((item, index) => `[S${index + 1}] ${item.title}`).join(", ");
  const sourceNote = sources ? `\n\nSource trail: ${sources}.` : "\n\nSource trail: no related passages found yet.";
  const caveat = "\n\nCaveat: this is a local deterministic explanation. Add a model provider key for richer reasoning.";
  const map: Record<DepthMode, string> = {
    child: `Simple idea: "${base}" means there is one important piece of information we should keep track of. Think of it like putting a sticky note on the exact sentence that matters, then asking what it means in plain words.`,
    student: `Study explanation: "${base}" is a selected passage worth understanding in context. The key move is to define the main terms, connect them to the surrounding source, and check whether the source directly supports any claim you make from it.`,
    practitioner: `Applied explanation: "${base}" should be converted into an operational note: what decision it informs, what evidence it provides, what uncertainty remains, and what follow-up source would make it more reliable.`,
    expert: `Technical explanation: "${base}" is a source-bound evidence span. Treat it as an addressable object with provenance, passage context, extraction metadata, and possible graph edges to claims, entities, and concepts.`,
    socratic: `Questions to investigate: What claim does "${base}" actually support? Which term needs definition? What source would challenge it? What would change if the surrounding paragraph said the opposite?`,
    analogy: `Analogy: this selection is a specimen under a microscope. The passage is the slide, the citation is the label, the graph is the lab notebook, and the explanation is the observation you can revisit later.`,
    executive: `Executive read: "${base}" matters if it changes a conclusion, risk, or next action. Capture the source, summarize the implication, and flag any evidence gap before using it in a final artifact.`
  };
  return `${map[depth]}${sourceNote}${caveat}`;
}

export async function chatWithSources(input: unknown) {
  const parsed = chatSourcesSchema.parse(input);
  getProject(parsed.projectId);
  const passages = parsed.sourceIds?.length
    ? passagesForSources(parsed.projectId, parsed.sourceIds, 8)
    : hybridSearch({ projectId: parsed.projectId, query: parsed.question, limit: 8 });
  const answer = await providerSourceAnswer(parsed.question, passages);
  return { answer, related: passages };
}

async function providerSourceAnswer(question: string, passages: SearchResult[]) {
  const sourceList = passages.map((item, index) => `[S${index + 1}] ${item.title}: ${clampText(item.content, 450)}`).join("\n");
  const prompt = [
    "Answer the user question using only the provided notebook sources.",
    "If the sources do not contain the answer, say that clearly and suggest what source is missing.",
    `Question: ${question}`,
    sourceList ? `Sources:\n${sourceList}` : "Sources: none"
  ].join("\n\n");

  const gemini = await callGemini(prompt, { temperature: 0.25, maxOutputTokens: 1000 });
  if (gemini) return gemini;

  if (!passages.length) {
    return "I do not have enough imported source material to answer that from the notebook yet. Add sources or run source discovery first.";
  }
  return [
    `Source-grounded answer: the current notebook points to ${clampText(passages[0].content, 360)}`,
    "",
    passages.slice(0, 4).map((passage, index) => `[S${index + 1}] ${passage.title}: ${clampText(passage.content, 220)}`).join("\n\n"),
    "",
    "Caveat: this is the local fallback answer. Add a model provider key for richer synthesis."
  ].join("\n");
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { chatWithSources, explainSelection } from "./services/intelligence";`
- Delete inline `explainSelection`, `providerExplain`, `fallbackExplanation`, `chatWithSources`, `providerSourceAnswer`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 20: services/audio.ts

**Files:**
- Create: `src/server/services/audio.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/audio.ts**

Create `src/server/services/audio.ts`:

```typescript
import path from "node:path";
import { nanoid } from "nanoid";
import { getDb, json, nowIso } from "../db";
import { type Row } from "../db/mappers";
import { createAudioOverviewSchema } from "../../shared/contracts";
import { clampText } from "../utils";
import { callGemini } from "../providers/gemini";
import { generateElevenLabsDialogue } from "../providers/elevenlabs";
import { audioScriptContent, generateArtifact } from "./artifacts";
import { passagesForSources } from "./retrieval";
import { getProject } from "./projects";
import type { SearchResult } from "../../shared/types";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export async function createAudioOverview(input: unknown) {
  const parsed = createAudioOverviewSchema.parse(input);
  getProject(parsed.projectId);
  const timestamp = nowIso();
  const passages: SearchResult[] = parsed.sourceIds?.length
    ? passagesForSources(parsed.projectId, parsed.sourceIds, 12)
    : (getDb().prepare(`
        select p.id as passage_id, p.document_id, p.source_id, d.title, p.content
        from passages p
        join documents d on d.id = p.document_id
        where p.project_id = ?
        order by d.created_at desc, p.ordinal
        limit 12
      `).all(parsed.projectId) as Row[]).map((row, index) => ({
        passageId: String(row.passage_id),
        documentId: String(row.document_id),
        sourceId: String(row.source_id),
        title: String(row.title),
        content: String(row.content),
        score: Math.max(0.1, 1 - index * 0.03),
        reason: "hybrid" as const
      }));
  const title = parsed.title || "Notebook Audio Overview";
  const script = await providerAudioScriptContent(title, passages, `${parsed.minutes} minute ${parsed.tone} podcast`);
  const artifact = await generateArtifact({
    projectId: parsed.projectId,
    type: "audio-overview",
    title,
    sourceIds: parsed.sourceIds,
    instructions: `${parsed.minutes} minute ${parsed.tone} podcast using ElevenLabs when configured.`
  });
  const audio = parsed.generateAudio
    ? await generateElevenLabsDialogue(script, title)
    : {
        path: null,
        provider: {
          provider: "script_only",
          reason: "MP3 generation was not requested for this overview."
        }
      };
  const overviewId = id("aud");
  getDb().prepare(`
    insert into audio_overviews (id, project_id, title, script, audio_path, provider_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(
    overviewId,
    parsed.projectId,
    title,
    script,
    audio.path,
    json(audio.provider),
    timestamp
  );
  return {
    overview: getDb().prepare("select * from audio_overviews where id = ?").get(overviewId),
    artifact,
    audioUrl: audio.path ? `/files/${path.basename(audio.path)}` : null,
    provider: audio.provider
  };
}

async function providerAudioScriptContent(title: string, passages: SearchResult[], instructions: string) {
  const fallback = audioScriptContent(title, passages, instructions);
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}: ${clampText(p.content, 520)}`).join("\n\n");
  const prompt = [
    `Write a concise two-host podcast script titled "${title}".`,
    `Format every spoken line exactly as "Host A: ..." or "Host B: ...".`,
    "Use only the source excerpts. Mention uncertainty and source gaps naturally. Keep it suitable for text-to-dialogue TTS.",
    `Target: ${instructions}.`,
    sourceRefs ? `Source excerpts:\n${sourceRefs}` : "Source excerpts: none",
    "Return only the script lines, no markdown table."
  ].join("\n\n");
  const gemini = await callGemini(prompt, { temperature: 0.45, maxOutputTokens: 1300 });
  return gemini || fallback;
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { createAudioOverview } from "./services/audio";`
- Delete inline `createAudioOverview`, `providerAudioScriptContent`, `maybeGenerateElevenLabsDialogue` (already gone if Task 10 was done), `scriptToDialogueInputs` (same).

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 21: services/evidence.ts

**Files:**
- Create: `src/server/services/evidence.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/evidence.ts**

Create `src/server/services/evidence.ts`:

```typescript
import { getDb, nowIso } from "../db";
import { rowCitation, rowClaim, type Row } from "../db/mappers";
import { updateClaimSchema } from "../../shared/contracts";
import type { SupportStatus } from "../../shared/types";

export function listClaims(projectId: string) {
  return getDb().prepare(`
    select * from claims
    where project_id = ?
    order by
      case support_status
        when 'needs_verification' then 0
        when 'conflicting' then 1
        when 'weak' then 2
        when 'unsupported' then 3
        else 4
      end,
      updated_at desc
    limit 300
  `).all(projectId).map((row) => rowClaim(row as Row));
}

export function listCitations(projectId: string) {
  return getDb().prepare(`
    select * from citations
    where project_id = ?
    order by created_at desc
    limit 300
  `).all(projectId).map((row) => rowCitation(row as Row));
}

export function updateClaim(claimId: string, input: unknown) {
  const parsed = updateClaimSchema.parse(input);
  const existing = getDb().prepare("select * from claims where id = ?").get(claimId) as Row | undefined;
  if (!existing) throw new Error("Claim not found");
  const confidenceByStatus: Record<SupportStatus, number> = {
    supported: 0.82,
    weak: 0.46,
    unsupported: 0.18,
    conflicting: 0.32,
    needs_verification: 0.55
  };
  getDb().prepare("update claims set support_status = ?, confidence = ?, updated_at = ? where id = ?")
    .run(parsed.supportStatus, confidenceByStatus[parsed.supportStatus], nowIso(), claimId);
  return rowClaim(getDb().prepare("select * from claims where id = ?").get(claimId) as Row);
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { listCitations, listClaims, updateClaim } from "./services/evidence";`
- Delete inline `listClaims`, `listCitations`, `updateClaim`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 22: services/tasks.ts

**Files:**
- Create: `src/server/services/tasks.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/tasks.ts**

Create `src/server/services/tasks.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, json, nowIso } from "../db";
import { rowTask, type Row } from "../db/mappers";
import {
  createTaskSchema,
  updateTaskSchema
} from "../../shared/contracts";
import { ensureGraphNode } from "./graph";
import { getProject } from "./projects";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function listTasks(projectId: string) {
  return getDb().prepare(`
    select * from tasks
    where project_id = ?
    order by
      case status when 'open' then 0 when 'blocked' then 1 else 2 end,
      updated_at desc
    limit 200
  `).all(projectId).map((row) => rowTask(row as Row));
}

export function createTask(input: unknown) {
  const parsed = createTaskSchema.parse(input);
  getProject(parsed.projectId);
  const timestamp = nowIso();
  const taskId = id("tsk");
  getDb().prepare(`
    insert into tasks (id, project_id, title, status, source_ref_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(
    taskId,
    parsed.projectId,
    parsed.title.trim(),
    "open",
    json(parsed.sourceRefJson),
    timestamp,
    timestamp
  );
  ensureGraphNode(parsed.projectId, "task", parsed.title.trim(), taskId, 0.8, parsed.sourceRefJson);
  return rowTask(getDb().prepare("select * from tasks where id = ?").get(taskId) as Row);
}

export function updateTask(taskId: string, input: unknown) {
  const parsed = updateTaskSchema.parse(input);
  const existing = getDb().prepare("select * from tasks where id = ?").get(taskId) as Row | undefined;
  if (!existing) throw new Error("Task not found");
  getDb().prepare("update tasks set status = ?, updated_at = ? where id = ?").run(parsed.status, nowIso(), taskId);
  return rowTask(getDb().prepare("select * from tasks where id = ?").get(taskId) as Row);
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { createTask, listTasks, updateTask } from "./services/tasks";`
- Delete inline `listTasks`, `createTask`, `updateTask`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 23: services/agents.ts

**Files:**
- Create: `src/server/services/agents.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/agents.ts**

Create `src/server/services/agents.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, json, nowIso } from "../db";
import { createAgentRunSchema } from "../../shared/contracts";
import type { AutonomyLevel } from "../../shared/types";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function createAgentRun(input: unknown) {
  const parsed = createAgentRunSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const runId = id("run");
  const roles: Array<"scout" | "structurer" | "skeptic" | "synthesizer" | "explainer" | "visualizer"> = [
    "scout", "structurer", "skeptic", "synthesizer", "explainer", "visualizer"
  ];
  db.prepare(`
    insert into agent_runs (id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(runId, parsed.projectId, parsed.goal, parsed.autonomyLevel, "completed", json(parsed.budgetJson), timestamp, timestamp);
  roles.forEach((role, index) => {
    const needsApproval = parsed.autonomyLevel !== "full" && ["scout", "synthesizer"].includes(role);
    db.prepare(`
      insert into agent_steps (id, run_id, role, status, input_json, output_json, created_at, completed_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id("step"),
      runId,
      role,
      needsApproval ? "waiting_approval" : "completed",
      json({ goal: parsed.goal, order: index + 1 }),
      json(agentStepOutput(role, parsed.goal, parsed.autonomyLevel)),
      timestamp,
      needsApproval ? null : timestamp
    );
  });
  return getAgentRun(runId);
}

function agentStepOutput(role: string, goal: string, autonomy: AutonomyLevel) {
  const prefix = autonomy === "full" ? "Full-autonomy trace" : "Inspectable trace";
  return {
    summary: `${prefix}: ${role} stage prepared for "${goal}".`,
    nextAction: role === "skeptic" ? "Challenge weak evidence and search for contradictions." : "Review the generated trace before drafting."
  };
}

export function getAgentRun(runId: string) {
  const db = getDb();
  const run = db.prepare("select * from agent_runs where id = ?").get(runId);
  const steps = db.prepare("select * from agent_steps where run_id = ? order by created_at").all(runId);
  return { run, steps };
}

export function listAgentRuns(projectId: string) {
  const db = getDb();
  return db.prepare("select * from agent_runs where project_id = ? order by created_at desc limit 20").all(projectId).map((run) => ({
    run,
    steps: db.prepare("select * from agent_steps where run_id = ? order by created_at").all((run as { id: string }).id)
  }));
}

export function updateAgentRun(runId: string, status: "running" | "paused" | "stopped") {
  getDb().prepare("update agent_runs set status = ?, updated_at = ? where id = ?").run(status, nowIso(), runId);
  return getAgentRun(runId);
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { createAgentRun, getAgentRun, listAgentRuns, updateAgentRun } from "./services/agents";`
- Delete inline `createAgentRun`, `agentStepOutput`, `getAgentRun`, `listAgentRuns`, `updateAgentRun`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 24: services/plugins.ts

**Files:**
- Create: `src/server/services/plugins.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/plugins.ts**

Create `src/server/services/plugins.ts`:

```typescript
import { nanoid } from "nanoid";
import { getDb, json, nowIso } from "../db";
import { pluginManifestSchema } from "../../shared/contracts";

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

export function listPlugins() {
  return getDb().prepare("select * from plugin_installs order by name").all();
}

export function installPlugin(input: unknown) {
  const manifest = pluginManifestSchema.parse(input);
  const timestamp = nowIso();
  const pluginId = id("plg");
  getDb().prepare(`
    insert into plugin_installs (id, name, version, enabled, permissions_json, capabilities_json, manifest_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(pluginId, manifest.name, manifest.version, 1, json(manifest.permissions), json(manifest.capabilities), json(manifest), timestamp, timestamp);
  return getDb().prepare("select * from plugin_installs where id = ?").get(pluginId);
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { installPlugin, listPlugins } from "./services/plugins";`
- Delete inline `listPlugins`, `installPlugin`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 25: services/exports.ts

**Files:**
- Create: `src/server/services/exports.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/exports.ts**

Create `src/server/services/exports.ts`:

```typescript
import { getDb } from "../db";
import { rowPassage, type Row } from "../db/mappers";
import type { ProjectBundle } from "../../shared/types";
import { getProject } from "./projects";
import { listSources } from "./sources";
import { listDocuments, listMarkups, listSelections } from "./annotations";
import { listArtifactVersions, listArtifacts } from "./artifacts";
import { listCitations, listClaims } from "./evidence";
import { listTasks } from "./tasks";
import { graphNeighborhood } from "./graph";
import { APP_VERSION } from "../version";
import { CURRENT_SCHEMA_VERSION } from "../db";

export const PROJECT_BUNDLE_VERSION = 1;

export interface VersionedProjectBundle extends ProjectBundle {
  bundleVersion: number;
  appVersion: string;
  schemaVersion: number;
}

export function exportProjectBundle(projectId: string): VersionedProjectBundle {
  const project = getProject(projectId);
  const sources = listSources(projectId);
  const documents = listDocuments(projectId);
  const passages = getDb()
    .prepare("select * from passages where project_id = ? order by document_id, ordinal")
    .all(projectId)
    .map((row) => rowPassage(row as Row));
  const selections = listSelections(projectId);
  const artifacts = listArtifacts(projectId);
  const artifactVersions = listArtifactVersions(projectId);
  const claims = listClaims(projectId);
  const citations = listCitations(projectId);
  const markups = listMarkups(projectId);
  const tasks = listTasks(projectId);
  const graph = graphNeighborhood(projectId, undefined, 1000);
  return {
    bundleVersion: PROJECT_BUNDLE_VERSION,
    appVersion: APP_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    project,
    sources,
    documents,
    passages,
    selections,
    artifacts,
    artifactVersions,
    claims,
    citations,
    markups,
    tasks,
    graph
  };
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { exportProjectBundle } from "./services/exports";`
- Delete inline `exportProjectBundle`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 26: services/settings.ts

**Files:**
- Create: `src/server/services/settings.ts`
- Modify: `src/server/services.ts`

- [ ] **Step 1: Create services/settings.ts**

Create `src/server/services/settings.ts`:

```typescript
import { providerEnv } from "../config";
import { PROVIDER_REGISTRY } from "../providers/registry";

export const PROVIDER_STATUS_VERSION = 1;

export function providerStatus() {
  const providers: Record<string, unknown> = {};
  for (const provider of PROVIDER_REGISTRY) {
    providers[provider.id] = {
      configured: provider.configured(),
      kind: provider.kind,
      requiresKey: provider.requiresKey,
      envKeys: provider.envKeys,
      egressTarget: provider.egressTarget,
      costTier: provider.costTier,
      capabilities: provider.capabilities
    };
  }
  return {
    providerStatusVersion: PROVIDER_STATUS_VERSION,
    // Legacy keys retained so the existing frontend continues to work without changes.
    gemini: {
      configured: Boolean(providerEnv.geminiApiKey),
      capabilities: ["selection_explain", "source_chat", "artifact_generation", "audio_script"]
    },
    elevenLabs: {
      configured: Boolean(providerEnv.elevenLabsApiKey),
      capabilities: ["audio_overview_mp3"],
      model: providerEnv.elevenLabsModel,
      voicesConfigured: Boolean(providerEnv.elevenLabsVoiceA && providerEnv.elevenLabsVoiceB)
    },
    tavily: {
      configured: Boolean(providerEnv.tavilyApiKey),
      capabilities: ["web_discovery"]
    },
    localFallback: {
      configured: true,
      capabilities: ["offline_ingest", "deterministic_explain", "deterministic_artifacts", "script_only_audio"]
    },
    registry: providers
  };
}
```

- [ ] **Step 2: Update services.ts**

In `src/server/services.ts`:
- Add to import block: `import { providerStatus } from "./services/settings";`
- Delete inline `providerStatus`.

- [ ] **Step 3: Run tests**

```bash
npm test
```

Expected: N+10 passing.

---

## Task 27: Replace services.ts With A Re-Export Barrel, Then Delete It

**Files:**
- Modify: `src/server/services.ts` (becomes a barrel)
- Modify: `src/server/routes.ts` (re-point imports)
- Delete: `src/server/services.ts`

- [ ] **Step 1: Inspect what services.ts still owns**

Open `src/server/services.ts`. After Tasks 12–26, the file should contain only:
- Import lines for the new services
- The shared `id()` helper (now unused if all callers have their own)
- Possibly leftover dead code

Confirm by searching:
```bash
grep -nE "^export (function|const|async)" src/server/services.ts
```

Every export should now be a re-export from one of the new service files. If any direct definition remains, that's a bug — move it to the appropriate service file before continuing.

- [ ] **Step 2: Update routes.ts to import from the new locations**

Edit `src/server/routes.ts`. Replace the existing `from "./services"` import block with imports from the bounded-context modules:

```typescript
import { createProject, getProject, listProjects } from "./services/projects";
import { addQualitySource, discoverSources, listQualitySourceCatalog, listSources } from "./services/sources";
import { ingestSource } from "./services/ingestion";
import { hybridSearch } from "./services/retrieval";
import { generateArtifact, listArtifactVersions, listArtifacts } from "./services/artifacts";
import { listCitations, listClaims, updateClaim } from "./services/evidence";
import { graphNeighborhood } from "./services/graph";
import { chatWithSources, explainSelection } from "./services/intelligence";
import { createAudioOverview } from "./services/audio";
import {
  createMarkup,
  createNoteFromSelection,
  createSelection,
  getDocument,
  listDocuments,
  listMarkups,
  listNotes,
  listSelections
} from "./services/annotations";
import { createTask, listTasks, updateTask } from "./services/tasks";
import { createAgentRun, listAgentRuns, updateAgentRun } from "./services/agents";
import { installPlugin, listPlugins } from "./services/plugins";
import { exportProjectBundle } from "./services/exports";
import { providerStatus } from "./services/settings";
```

- [ ] **Step 3: Delete services.ts**

```bash
rm "src/server/services.ts"
```

- [ ] **Step 4: Run tests**

```bash
npm test
```

Expected: N+10 still passing. The legacy `services.test.ts` imports `keywords` and `splitIntoPassages` from `./utils` — that file is unaffected.

- [ ] **Step 5: Run the build**

```bash
npm run build
```

Expected: succeeds. If TypeScript reports unresolved imports, find which file still says `from "./services"` and update it.

---

## Task 28: Upgrade Health Endpoint And Add Versioning To Bundle/Catalog/Status

**Files:**
- Modify: `src/server/routes.ts`
- Modify: `src/server/services/sources.ts` (add `registryVersion` to listQualitySourceCatalog)
- Create: `src/server/services/health.ts` — new health() function

- [ ] **Step 1: Create services/health.ts**

Create `src/server/services/health.ts`:

```typescript
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, FILES_DIR } from "../config";
import { CURRENT_SCHEMA_VERSION, getDb, getSchemaVersion } from "../db";
import { providerStatus } from "./settings";
import { APP_NAME, APP_VERSION } from "../version";

export const HEALTH_VERSION = 1;

export function health() {
  const db = getDb();
  const dbPath = path.join(DATA_DIR, "research-command-center.sqlite");
  const dbWritable = isWritable(DATA_DIR);
  const filesWritable = isWritable(FILES_DIR);

  return {
    ok: true,
    healthVersion: HEALTH_VERSION,
    app: APP_NAME,
    appVersion: APP_VERSION,
    schemaVersion: getSchemaVersion(db),
    expectedSchemaVersion: CURRENT_SCHEMA_VERSION,
    dataDir: DATA_DIR,
    dbPath,
    dbWritable,
    filesDir: FILES_DIR,
    filesWritable,
    providers: providerStatus(),
    ingestion: {
      pdfParse: true,
      cheerio: true
    }
  };
}

function isWritable(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const sentinel = path.join(dir, ".write-check");
    fs.writeFileSync(sentinel, "ok");
    fs.unlinkSync(sentinel);
    return true;
  } catch {
    return false;
  }
}
```

- [ ] **Step 2: Update routes.ts to use health() and to keep providerStatus mounted**

Edit `src/server/routes.ts`:

Replace:
```typescript
apiRouter.get("/health", (_req, res) => res.json({ ok: true, app: "Research Command Center 2.0" }));
```

With:
```typescript
import { health } from "./services/health";

apiRouter.get("/health", (_req, res) => asyncRoute(() => health(), res));
```

(The `import` belongs near the top of the file; mentally place it with the other service imports.)

- [ ] **Step 3: Add registryVersion to listQualitySourceCatalog**

Edit `src/server/services/sources.ts`. In `listQualitySourceCatalog`, change the return statement:

```typescript
return {
  registryVersion: 1,
  sources: [...user, ...builtIn],
  excludedSources: EXCLUDED_ACADEMIC_SOURCES
};
```

- [ ] **Step 4: Run tests**

```bash
npm test
```

Expected: N+10 still passing.

- [ ] **Step 5: Manually verify health endpoint shape**

Start the dev server:
```bash
npm run dev:api
```

In a new shell:
```bash
curl http://127.0.0.1:8787/api/health
```

Expected: JSON response containing `appVersion`, `schemaVersion`, `dbWritable: true`, `providers`, `ingestion`. Stop the server (Ctrl+C).

- [ ] **Step 6: Build**

```bash
npm run build
```

Expected: succeeds.

---

## Task 29: Route Contract Tests

**Files:**
- Create: `src/server/routes.test.ts`

This task adds the route contract tests required by the spec. They run against `:memory:` SQLite via the test harness, exercising the service layer through the same Zod schemas that routes use.

- [ ] **Step 1: Add a test-mode override to db/index.ts**

The current `getDb()` always opens the on-disk database. Tests need to point at `:memory:`. Add an override to `src/server/db/index.ts`:

```typescript
let testOverride: Database.Database | null = null;

export function setTestDb(db: Database.Database | null) {
  testOverride = db;
  dbInstance = db;
}

export function getDb() {
  if (testOverride) return testOverride;
  if (dbInstance) return dbInstance;
  // ...existing logic
}
```

The full updated function:

```typescript
export function getDb() {
  if (testOverride) return testOverride;
  if (dbInstance) return dbInstance;
  ensureDataDirs();
  const dbPath = path.join(DATA_DIR, "research-command-center.sqlite");
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  runMigrations(db);
  seedDefaults(db);
  dbInstance = db;
  return db;
}
```

Add `setTestDb` to the exported names at the bottom of `db/index.ts`.

- [ ] **Step 2: Update test-harness.ts to install the override**

Edit `src/server/db/test-harness.ts`. After the existing `db.exec(SCHEMA_SQL)` call, install the override:

```typescript
import { setTestDb } from "./index";

// inside setupTestDb, before returning:
setTestDb(db);
```

The full updated function:

```typescript
import Database from "better-sqlite3";
import { nanoid } from "nanoid";
import { SCHEMA_SQL } from "./schema";
import { setTestDb } from "./index";

export interface TestDbHandle {
  db: Database.Database;
  workspaceId: string;
  projectId: string;
  cleanup: () => void;
}

export function setupTestDb(): TestDbHandle {
  const db = new Database(":memory:");
  db.pragma("journal_mode = MEMORY");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA_SQL);

  const timestamp = new Date().toISOString();
  const workspaceId = "ws_" + nanoid(10);
  db.prepare(`
    insert into workspaces (id, name, created_at, updated_at)
    values (?, ?, ?, ?)
  `).run(workspaceId, "Test Workspace", timestamp, timestamp);

  const projectId = "prj_" + nanoid(10);
  db.prepare(`
    insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(projectId, workspaceId, "Test Project", null, "student", "guided", timestamp, timestamp);

  setTestDb(db);

  return {
    db,
    workspaceId,
    projectId,
    cleanup: () => {
      setTestDb(null);
      db.close();
    }
  };
}
```

- [ ] **Step 3: Create routes.test.ts**

Create `src/server/routes.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { createProject, getProject, listProjects } from "./services/projects";
import {
  addQualitySource,
  discoverSources,
  listQualitySourceCatalog,
  listSources
} from "./services/sources";
import { ingestSource } from "./services/ingestion";
import { hybridSearch } from "./services/retrieval";
import { health } from "./services/health";

describe("route contracts: health", () => {
  let handle: TestDbHandle;
  beforeEach(() => { handle = setupTestDb(); });
  afterEach(() => handle.cleanup());

  it("returns appVersion and schemaVersion", () => {
    const result = health();
    expect(result.ok).toBe(true);
    expect(result.appVersion).toMatch(/\d+\.\d+\.\d+/);
    expect(result.schemaVersion).toBeGreaterThanOrEqual(0);
    expect(result.providers).toBeDefined();
    expect(result.ingestion.pdfParse).toBe(true);
  });
});

describe("route contracts: projects", () => {
  let handle: TestDbHandle;
  beforeEach(() => { handle = setupTestDb(); });
  afterEach(() => handle.cleanup());

  it("creates a project from valid input", () => {
    const project = createProject({ name: "New Topic", defaultDepth: "expert", autonomyLevel: "guided" });
    expect(project.name).toBe("New Topic");
    expect(project.defaultDepth).toBe("expert");
  });

  it("rejects invalid project input", () => {
    expect(() => createProject({ name: "x" })).toThrow();
  });

  it("lists the seeded test project", () => {
    const projects = listProjects();
    expect(projects.length).toBeGreaterThanOrEqual(1);
    expect(projects.some((p) => p.id === handle.projectId)).toBe(true);
  });

  it("throws when getting an unknown project", () => {
    expect(() => getProject("prj_unknown")).toThrow(/not found/i);
  });
});

describe("route contracts: sources", () => {
  let handle: TestDbHandle;
  beforeEach(() => { handle = setupTestDb(); });
  afterEach(() => handle.cleanup());

  it("returns an empty source list for a fresh project", () => {
    expect(listSources(handle.projectId)).toEqual([]);
  });

  it("rejects discoverSources with too-short query", async () => {
    await expect(discoverSources({ projectId: handle.projectId, query: "x" })).rejects.toThrow();
  });

  it("returns the quality source catalog with registryVersion and excludedSources", () => {
    const catalog = listQualitySourceCatalog();
    expect(catalog.registryVersion).toBe(1);
    expect(Array.isArray(catalog.sources)).toBe(true);
    expect(catalog.sources.length).toBeGreaterThan(0);
    expect(catalog.excludedSources.length).toBeGreaterThan(0);
  });

  it("rejects addQualitySource without noManualSetupConfirmed", () => {
    expect(() => addQualitySource({
      name: "Test",
      url: "https://example.test",
      category: "General",
      accessType: "public_api"
    })).toThrow();
  });
});

describe("route contracts: ingestion", () => {
  let handle: TestDbHandle;
  beforeEach(() => { handle = setupTestDb(); });
  afterEach(() => handle.cleanup());

  it("rejects ingestSource with neither uri nor content", async () => {
    await expect(ingestSource({
      projectId: handle.projectId,
      kind: "text"
    })).rejects.toThrow();
  });

  it("ingests pasted text", async () => {
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Test note",
      content: "This is a test passage about local-first research engines and source grounding."
    });
    expect(result.source.title).toBe("Test note");
    expect(result.source.status).toBe("ready");
  });
});

describe("route contracts: retrieval", () => {
  let handle: TestDbHandle;
  beforeEach(() => { handle = setupTestDb(); });
  afterEach(() => handle.cleanup());

  it("returns empty results for an empty project", () => {
    const results = hybridSearch({ projectId: handle.projectId, query: "anything" });
    expect(results).toEqual([]);
  });
});
```

- [ ] **Step 4: Run the new tests**

```bash
npx vitest run src/server/routes.test.ts
```

Expected: all tests pass (10+ tests).

- [ ] **Step 5: Run the full suite**

```bash
npm test
```

Expected: N+10+routesTests passing. Record the new total.

- [ ] **Step 6: Build**

```bash
npm run build
```

Expected: succeeds.

---

## Task 30: Verification And Smoke Test

**Files:** none (verification only)

- [ ] **Step 1: Full test pass**

```bash
npm test
```

Expected: every test passes.

- [ ] **Step 2: Build**

```bash
npm run build
```

Expected: succeeds with no TypeScript errors.

- [ ] **Step 3: Start dev API**

```bash
npm run dev:api
```

Wait for `Research Command Center API listening on http://127.0.0.1:8787`.

- [ ] **Step 4: Probe endpoints**

In a new shell:

```bash
curl -s http://127.0.0.1:8787/api/health | head -200
```

Expected JSON includes `appVersion`, `schemaVersion: 1`, `providers`, `ingestion`.

```bash
curl -s http://127.0.0.1:8787/api/quality-sources | head -200
```

Expected JSON contains `registryVersion: 1` and `sources: [...]`.

```bash
curl -s http://127.0.0.1:8787/api/providers/status | head -200
```

Expected JSON contains `providerStatusVersion: 1` and `registry: {...}`.

```bash
curl -s http://127.0.0.1:8787/api/projects | head -50
```

Expected JSON contains the seeded demo project.

- [ ] **Step 5: Verify schema_migrations row in real DB**

Stop the dev server (Ctrl+C). Inspect the SQLite file:

```bash
node -e "const Db = require('better-sqlite3'); const db = new Db('.rcc-data/research-command-center.sqlite'); console.log(db.prepare('select * from schema_migrations').all());"
```

Expected: `[{ version: 1, label: 'initial-schema', applied_at: '...' }]`. The user's existing data is preserved.

- [ ] **Step 6: Run frontend dev server briefly**

```bash
npm run dev
```

Wait for both `api` and `web` lines. Open `http://127.0.0.1:5177` in a browser. The notebook surface should load with the existing demo project. No console errors from API endpoints.

Stop with Ctrl+C.

- [ ] **Step 7: Update PROJECT_COMPLETION_PLAN.md to mark Slice 1 items**

Edit `docs/PROJECT_COMPLETION_PLAN.md`. In the **P0: Stabilize The Foundation** and **P0: Architecture And Contracts** sections, change `[ ]` to `[x]` for items implemented by Slice 1:

- `[x] Add database migrations.`
- `[x] Add app-level health diagnostics.`
- `[x] Add a formal app version and data schema version.` (partially — schema versioning + health output; project export bundle versioning included; "refuse unsafe imports from unknown future schema versions" is deferred to Slice 5 import work)
- `[x] Split backend modules by bounded context.`
- `[x] Split src/server/services.ts.`
- `[x] Add route contract tests.` (initial harness + coverage of routes touched by Slice 1; remaining route coverage tracked in Slice 2)
- `[x] Version API responses that may be exported or used by plugins.` (project bundle, quality source registry, provider status, health — all gained version fields)
- `[x] Add stable internal IDs for source providers.` (frozen list documented; aliases field added)
- `[x] Add a machine-readable capability registry.`

Items still open after Slice 1 (deferred to their own slices) remain `[ ]`.

- [ ] **Step 8: Final build**

```bash
npm run build
```

Expected: succeeds.

Slice 1 is complete when steps 1–8 all show their expected output.

---

## Self-Review Notes

Verified against the Slice 1 design spec:

- ✅ Schema version table — Task 3
- ✅ Split provider/discovery registry from service monolith — Tasks 7–11
- ✅ Route contract tests — Task 29
- ✅ App version/schema version on health — Tasks 6, 28
- ✅ Bounded-context module split — Tasks 12–26
- ✅ services.ts deleted — Task 27
- ✅ Capability registry — Task 7
- ✅ Stable provider IDs (aliases field, frozen list test) — Task 7
- ✅ API response versioning (bundle, quality-sources, providers, health) — Tasks 25, 26, 28
- ✅ Migration runner idempotency — Task 3 tests cover both fresh and pre-existing DB

Type-consistency checked: `Row` is exported from `db/mappers.ts` and imported by every service that needs it. `id()` helper is defined locally in each service file that needs it (not shared, to avoid a fragile common module). `setTestDb` and `getDb` agree on the `dbInstance | testOverride` precedence.

No placeholders. Every code block contains the actual content the engineer needs.

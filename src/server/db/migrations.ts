import type Database from "better-sqlite3";
import { SCHEMA_SQL } from "./schema";

export interface Migration {
  version: number;
  label: string;
  up: (db: Database.Database) => void;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    label: "initial-schema",
    up: (db) => {
      console.log("RUNNING INITIAL SCHEMA MIGRATION. SCHEMA_SQL length:", SCHEMA_SQL.length);
      if (SCHEMA_SQL.includes("status text not null default 'completed'")) {
        console.log("SCHEMA_SQL CONTAINS STATUS COLUMN IN LOCATOR_RUNS");
      } else {
        console.log("SCHEMA_SQL DOES NOT CONTAIN STATUS COLUMN IN LOCATOR_RUNS!");
      }
      db.exec(SCHEMA_SQL);
      db.exec(`
        create table if not exists schema_migrations (
          version integer primary key,
          label text not null,
          applied_at text not null
        );
      `);
    }
  },
  {
    version: 2,
    label: "add-missing-columns-2026-06-10",
    up: (db) => {
      // Safely add columns if they don't exist
      try { db.exec("alter table agent_steps add column updated_at text not null default ''"); } catch (e) {}
      try { db.exec("alter table provider_settings add column project_id text references projects(id) on delete cascade"); } catch (e) {}
      try { db.exec("alter table locator_runs add column status text not null default 'completed'"); } catch (e) {}
      try { db.exec("alter table locator_runs add column result_count integer not null default 0"); } catch (e) {}
      try { db.exec("alter table locator_results add column uri text"); } catch (e) {}
      try { db.exec("alter table locator_results add column snippet text not null default ''"); } catch (e) {}
    }
  },
  {
    version: 3,
    label: "recreate-activity-log-nullable",
    up: (db) => {
      // SQLite doesn't support dropping NOT NULL, so we recreate
      db.exec(`
        create table activity_log_new (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          event_type text not null,
          message text not null,
          ref_kind text,
          ref_id text,
          payload_json text not null default '{}',
          created_at text not null
        );
        insert into activity_log_new (id, project_id, event_type, message, ref_kind, ref_id, payload_json, created_at)
        select id, project_id, event_type, message, ref_kind, ref_id, payload_json, created_at from activity_log;
        drop table activity_log;
        alter table activity_log_new rename to activity_log;
      `);
    }
  },
  {
    version: 4,
    label: "add-canonical-url-to-sources",
    up: (db) => {
      try { db.exec("alter table sources add column canonical_url text"); } catch (e) {}
    }
  },
  {
    version: 5,
    label: "locator-runs-mode-defaults",
    up: (db) => {
      try { db.exec("alter table locator_runs add column mode text not null default 'omni_locator'"); } catch (e) {}
      try { db.exec("alter table locator_runs add column intent text not null default 'general'"); } catch (e) {}
      try { db.exec("alter table locator_runs add column request_json text not null default '{}'"); } catch (e) {}
      try { db.exec("alter table locator_runs add column warnings_json text not null default '[]'"); } catch (e) {}
    }
  },
  {
    version: 6,
    label: "insight-reports-table",
    up: (db) => {
      db.exec(`
        create table if not exists insight_reports (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          cross_project_ids_json text not null default '[]',
          prompt text not null,
          mode text not null,
          frameworks_json text not null default '[]',
          report_json text not null,
          grounding_score real not null default 0,
          created_at text not null
        );
        create index if not exists idx_insight_reports_project on insight_reports(project_id, created_at desc);
      `);
    }
  },
  {
    version: 7,
    label: "graph-snapshots-table",
    up: (db) => {
      db.exec(`
        create table if not exists graph_snapshots (
          id text primary key,
          project_id text not null references projects(id) on delete cascade,
          label text not null,
          nodes_json text not null,
          edges_json text not null,
          created_at text not null
        );
        create index if not exists idx_graph_snapshots_project on graph_snapshots(project_id, created_at desc);
      `);
    }
  }
];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

export function getSchemaVersion(db: Database.Database): number {
  const table = db.prepare(
    "select name from sqlite_master where type = 'table' and name = 'schema_migrations'"
  ).get() as { name: string } | undefined;

  if (!table) return 0;

  const row = db.prepare(
    "select max(version) as version from schema_migrations"
  ).get() as { version: number | null } | undefined;

  return row?.version ?? 0;
}

export function runMigrations(db: Database.Database) {
  const applied: number[] = [];

  db.transaction(() => {
    db.exec(`
      create table if not exists schema_migrations (
        version integer primary key,
        label text not null,
        applied_at text not null
      );
    `);

    const insertVersion = db.prepare(
      "insert or ignore into schema_migrations (version, label, applied_at) values (?, ?, ?)"
    );

    for (const migration of MIGRATIONS) {
      const row = db.prepare(
        "select version from schema_migrations where version = ?"
      ).get(migration.version) as { version: number } | undefined;

      if (row) continue;

      migration.up(db);
      insertVersion.run(migration.version, migration.label, new Date().toISOString());
      applied.push(migration.version);
    }
  })();

  return {
    applied,
    current: getSchemaVersion(db)
  };
}

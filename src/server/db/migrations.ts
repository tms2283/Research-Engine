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
      db.exec(SCHEMA_SQL);
      db.exec(`
        create table if not exists schema_migrations (
          version integer primary key,
          label text not null,
          applied_at text not null
        );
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

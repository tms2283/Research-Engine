import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { CURRENT_SCHEMA_VERSION, getSchemaVersion, runMigrations } from "./migrations";
import { SCHEMA_SQL } from "./schema";

describe("schema migrations", () => {
  it("applies the initial migration on a fresh database", () => {
    const db = new Database(":memory:");
    const result = runMigrations(db);

    expect(result.applied).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(result.current).toBe(CURRENT_SCHEMA_VERSION);
    expect(getSchemaVersion(db)).toBe(CURRENT_SCHEMA_VERSION);
  });

  it("records the initial migration for an existing prototype schema", () => {
    const db = new Database(":memory:");
    db.exec(SCHEMA_SQL);

    const result = runMigrations(db);
    const row = db.prepare(
      "select version, label from schema_migrations where version = ?"
    ).get(CURRENT_SCHEMA_VERSION) as { version: number; label: string } | undefined;

    expect(result.applied).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(row).toMatchObject({
      version: CURRENT_SCHEMA_VERSION,
      label: "graph-snapshots-table"
    });
  });

  it("is idempotent after the first run", () => {
    const db = new Database(":memory:");

    runMigrations(db);
    const result = runMigrations(db);

    expect(result.applied).toEqual([]);
    expect(result.current).toBe(CURRENT_SCHEMA_VERSION);
  });

  it("returns 0 when the migrations table does not exist", () => {
    const db = new Database(":memory:");

    expect(getSchemaVersion(db)).toBe(0);
  });
});

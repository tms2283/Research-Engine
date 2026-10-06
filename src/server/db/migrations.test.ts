import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { CURRENT_SCHEMA_VERSION, getSchemaVersion, runMigrations } from "./migrations";
import { SCHEMA_SQL } from "./schema";

describe("schema migrations", () => {
  it("applies the initial migration on a fresh database", () => {
    const db = new Database(":memory:");
    const result = runMigrations(db);

    expect(result.applied).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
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

    expect(result.applied).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(row).toMatchObject({
      version: CURRENT_SCHEMA_VERSION,
      label: "egress-decisions-and-content-sha256"
    });
  });

  it("is idempotent after the first run", () => {
    const db = new Database(":memory:");

    runMigrations(db);
    const result = runMigrations(db);

    expect(result.applied).toEqual([]);
    expect(result.current).toBe(CURRENT_SCHEMA_VERSION);
  });

  it("installs the forecast ledger and its durable invariant triggers", () => {
    const db = new Database(":memory:");
    runMigrations(db);

    const objects = db.prepare(`
      select name, type from sqlite_master
      where name in (
        'forecast_shadows',
        'forecast_shadow_events',
        'forecast_shadows_identity_immutable',
        'forecast_shadows_exact_project_binding',
        'forecast_shadows_valid_lifecycle',
        'forecast_shadows_terminal_immutable',
        'forecast_shadow_events_immutable',
        'forecast_shadow_events_no_direct_delete'
      ) order by name
    `).all() as Array<{ name: string; type: string }>;

    expect(objects).toHaveLength(8);
    expect(objects.filter((object) => object.type === "table")).toHaveLength(2);
    expect(objects.filter((object) => object.type === "trigger")).toHaveLength(6);
  });

  it("installs the owner-adjudication ledger and append-only protections", () => {
    const db = new Database(":memory:");
    runMigrations(db);
    const objects = db.prepare(`
      select name, type from sqlite_master where name in (
        'owner_adjudication_tasks', 'owner_adjudication_events',
        'owner_adjudication_tasks_identity_immutable',
        'owner_adjudication_tasks_exact_project_binding',
        'owner_adjudication_tasks_valid_initial_state',
        'owner_adjudication_tasks_valid_lifecycle',
        'owner_adjudication_tasks_terminal_immutable',
        'owner_adjudication_events_immutable',
        'owner_adjudication_events_no_direct_delete'
      ) order by name
    `).all() as Array<{ name: string; type: string }>;
    expect(objects).toHaveLength(9);
    expect(objects.filter((object) => object.type === "table")).toHaveLength(2);
    expect(objects.filter((object) => object.type === "trigger")).toHaveLength(7);
  });

  it("returns 0 when the migrations table does not exist", () => {
    const db = new Database(":memory:");

    expect(getSchemaVersion(db)).toBe(0);
  });
});

import path from "node:path";
import Database from "better-sqlite3";
import { DATA_DIR, ensureDataDirs } from "../config";
import { runMigrations, getSchemaVersion, CURRENT_SCHEMA_VERSION } from "./migrations";
import { seedDefaults } from "./seed";
import { SCHEMA_SQL } from "./schema";

let dbInstance: Database.Database | null = null;
let testOverride: Database.Database | null = null;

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

export function setTestDb(db: Database.Database | null) {
  testOverride = db;
  dbInstance = db;
}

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

export { SCHEMA_SQL, runMigrations, getSchemaVersion, CURRENT_SCHEMA_VERSION };

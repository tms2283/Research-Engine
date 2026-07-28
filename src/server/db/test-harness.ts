import Database from "better-sqlite3";
import { nanoid } from "nanoid";
import { runMigrations, setTestDb } from "./index";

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
  runMigrations(db);

  const columns = db.prepare("PRAGMA table_info(locator_runs)").all() as any[];
  console.log("LOCATOR_RUNS COLUMNS IN TEST DB:", columns.map(c => c.name).join(", "));
  if (!columns.some(c => c.name === "status")) {
    console.error("CRITICAL: STATUS COLUMN MISSING IN LOCATOR_RUNS AFTER MIGRATION!");
  }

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

  db.prepare(`
    insert into graph_nodes (id, project_id, kind, label, confidence, metadata_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(
    "node_" + nanoid(10),
    projectId,
    "project",
    "Test Project",
    1.0,
    JSON.stringify({ defaultDepth: "student", autonomyLevel: "guided" }),
    timestamp
  );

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

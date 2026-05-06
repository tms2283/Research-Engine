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

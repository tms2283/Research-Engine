import { getDb, json, nowIso } from "../db/index";
import { createProjectSchema, updateProjectSchema } from "../../shared/contracts";
import { id, rowProject, Row } from "./common";
import { recordActivity } from "./activity";

export function listProjects() {
  const db = getDb();
  const rows = db.prepare(`
    select id, workspace_id, name, description, default_depth, autonomy_level, egress_mode, archived_at, created_at, updated_at
    from projects
    order by created_at desc
  `).all() as Row[];
  return rows.map((row) => rowProject(row));
}

export function getProject(projectId: string) {
  const row = getDb().prepare("select * from projects where id = ?").get(projectId) as Row | undefined;
  if (!row) throw new Error("Project not found");
  return rowProject(row);
}

export function createProject(input: unknown) {
  const parsed = createProjectSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const projectId = id("prj");
  const workspace = db.prepare("select id from workspaces limit 1").get() as { id: string } | undefined;
  if (!workspace) throw new Error("No workspace found");

  db.prepare(`
    insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, egress_mode, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    projectId,
    workspace.id,
    parsed.name,
    parsed.description ?? null,
    parsed.defaultDepth || "student",
    parsed.autonomyLevel || "guided",
    "allow_configured_providers",
    timestamp,
    timestamp
  );

  recordActivity(projectId, "project_created", `Created project "${parsed.name}"`, "project", projectId);

  return getProject(projectId);
}

export function updateProject(projectId: string, input: unknown) {
  const parsed = updateProjectSchema.parse(input);
  const before = getProject(projectId);
  const db = getDb();
  const timestamp = nowIso();

  db.prepare(`
    update projects
    set name = ?, description = ?, default_depth = ?, autonomy_level = ?, egress_mode = ?, archived_at = ?, updated_at = ?
    where id = ?
  `).run(
    parsed.name ?? before.name,
    parsed.description === undefined ? before.description : parsed.description,
    parsed.defaultDepth ?? before.defaultDepth,
    parsed.autonomyLevel ?? before.autonomyLevel,
    parsed.egressMode ?? before.egressMode,
    parsed.archived === true ? timestamp : parsed.archived === false ? null : before.archivedAt,
    timestamp,
    projectId
  );

  const updated = getProject(projectId);
  recordActivity(projectId, "project_updated", `Updated project settings for "${updated.name}"`, "project", projectId, {
    name: parsed.name,
    egressMode: parsed.egressMode,
    updatedAt: updated.updatedAt
  });

  return getProject(projectId);
}

export function deleteProject(projectId: string) {
  getProject(projectId);
  getDb().prepare("delete from projects where id = ?").run(projectId);
  return { projectId, deleted: true };
}

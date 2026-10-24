import { getDb, json, nowIso } from "../db/index";
import { createProjectSchema, updateProjectSchema } from "../../shared/contracts";
import { id, rowProject, Row } from "./common";
import { recordActivity } from "./activity";
import { ensureProjectRoom } from "./projectRoom";
import { Project } from "../../shared/types";

export async function listProjects(): Promise<Project[]> {
  const db = getDb();
  const rows = db.prepare(`
    select id, workspace_id, name, description, default_depth, autonomy_level, egress_mode, archived_at, created_at, updated_at
    from projects
    order by created_at desc
  `).all() as Row[];
  return rows.map((row) => rowProject(row));
}

export function getProject(projectId: string): Project {
  const row = getDb().prepare("select * from projects where id = ?").get(projectId) as Row | undefined;
  if (!row) throw new Error("Project not found");
  return rowProject(row);
}

export function createProject(input: unknown): Project {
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
    parsed.egressMode || "local_only",
    timestamp,
    timestamp
  );

  db.prepare(`
    insert into graph_nodes (id, project_id, kind, label, confidence, metadata_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id("node"),
    projectId,
    "project",
    parsed.name,
    1.0,
    json({ defaultDepth: parsed.defaultDepth || "student", autonomyLevel: parsed.autonomyLevel || "guided" }),
    timestamp
  );

  recordActivity(projectId, "project_created", `Created project "${parsed.name}"`, "project", projectId);
  ensureProjectRoom(projectId);

  return getProject(projectId);
}

export function updateProject(projectId: string, input: unknown): Project {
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
  const graphNode = db.prepare("select id, metadata_json from graph_nodes where project_id = ? and kind = 'project' limit 1").get(projectId) as { id: string; metadata_json: string } | undefined;
  if (graphNode) {
    const metadata = { ...JSON.parse(graphNode.metadata_json || "{}"), defaultDepth: updated.defaultDepth, autonomyLevel: updated.autonomyLevel };
    db.prepare("update graph_nodes set label = ?, metadata_json = ? where id = ?").run(updated.name, json(metadata), graphNode.id);
  }

  recordActivity(projectId, "project_updated", `Updated project settings for "${updated.name}"`, "project", projectId, {
    name: parsed.name,
    egressMode: parsed.egressMode,
    updatedAt: updated.updatedAt
  });

  return updated;
}

export function deleteProject(projectId: string) {
  getProject(projectId);
  getDb().prepare("delete from projects where id = ?").run(projectId);
  return { projectId, deleted: true };
}

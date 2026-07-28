import { getDb, json, nowIso } from "../db/index";
import { ActivityLogRecord } from "../../shared/types";
import { id, rowActivityLog, Row } from "./common";
import { redactJson } from "./egress";
import { getProject } from "./projects";

export function recordActivity(
  projectId: string,
  eventType: string,
  message: string,
  refKind: string | null = null,
  refId: string | null = null,
  payload: Record<string, unknown> = {}
) {
  const db = getDb();
  const timestamp = nowIso();
  const activityId = id("act");

  db.prepare(`
    insert into activity_log (id, project_id, event_type, message, ref_kind, ref_id, payload_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    activityId,
    projectId,
    eventType,
    message,
    refKind,
    refId,
    json(redactJson(payload)),
    timestamp
  );

  return rowActivityLog(db.prepare("select * from activity_log where id = ?").get(activityId) as Row);
}

export function listActivityLog(
  projectId: string,
  options: { limit?: number; offset?: number } = {}
) {
  getProject(projectId);
  const limit = Math.min(Math.max(options.limit ?? 1000, 1), 1000);
  const offset = Math.max(options.offset ?? 0, 0);
  return getDb().prepare(`
    select * from activity_log
    where project_id = ?
    order by created_at desc
    limit ? offset ?
  `).all(projectId, limit, offset).map((row) => rowActivityLog(row as Row));
}

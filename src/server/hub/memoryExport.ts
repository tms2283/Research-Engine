import { getDb, parseJson } from "../db/index";

/**
 * MemoryLog-shaped export (Track A contract only).
 * Compatible-ish with AIS MemoryLog fields without requiring Brain/Postgres.
 */
export function exportMemoryLogShaped(projectId: string, limit = 100) {
  const db = getDb();
  const activities = db.prepare(`
    select id, event_type, message, ref_kind, ref_id, payload_json, created_at
    from activity_log where project_id = ?
    order by created_at desc limit ?
  `).all(projectId, limit) as Array<Record<string, unknown>>;

  const lineEvents = db.prepare(`
    select e.id, e.kind, e.message, e.payload_json, e.created_at, l.id as line_id, l.title as line_title
    from research_line_events e
    join research_lines l on l.id = e.line_id
    where l.project_id = ?
    order by e.created_at desc limit ?
  `).all(projectId, limit) as Array<Record<string, unknown>>;

  const entries = [
    ...activities.map((row) => ({
      id: String(row.id),
      type: String(row.event_type),
      description: String(row.message),
      insight: null as string | null,
      solution: null as string | null,
      metrics: parseJson(String(row.payload_json || "{}"), {}),
      refKind: row.ref_kind ? String(row.ref_kind) : null,
      refId: row.ref_id ? String(row.ref_id) : null,
      source: "activity_log" as const,
      createdAt: String(row.created_at)
    })),
    ...lineEvents.map((row) => ({
      id: String(row.id),
      type: `research_line.${String(row.kind)}`,
      description: String(row.message),
      insight: `Research Line: ${String(row.line_title)}`,
      solution: null as string | null,
      metrics: {
        ...parseJson(String(row.payload_json || "{}"), {}),
        researchLineId: String(row.line_id)
      },
      refKind: "research_line",
      refId: String(row.line_id),
      source: "research_line_events" as const,
      createdAt: String(row.created_at)
    }))
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);

  return {
    contract: "memorylog.shaped.v1",
    projectId,
    count: entries.length,
    note: "Local Track A export — not written to central Brain MemoryLog. Optional ingest later via Brain contract.",
    entries
  };
}

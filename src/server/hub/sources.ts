import { getDb, json, nowIso } from "../db/index";
import { DocumentRecord, Passage, Source, SourceAuditPayload } from "../../shared/types";
import { Row, rowDocument, rowPassage, rowSource } from "./common";
import { updateSourceSchema } from "../../shared/contracts";
import { recordActivity, listActivityLog } from "./activity";
import { qualityBandForScore } from "../utils";

export function listSources(
  projectId: string,
  options: { limit?: number; offset?: number } = {}
): Source[] {
  const limit = Math.min(Math.max(options.limit ?? 2000, 1), 2000);
  const offset = Math.max(options.offset ?? 0, 0);
  return getDb()
    .prepare("select * from sources where project_id = ? order by title asc limit ? offset ?")
    .all(projectId, limit, offset)
    .map((r) => rowSource(r as Row));
}

export function countSources(projectId: string): number {
  const row = getDb().prepare("select count(*) as c from sources where project_id = ?").get(projectId) as { c: number };
  return Number(row.c);
}

export function listDocuments(projectId: string): DocumentRecord[] {
  return getDb().prepare("select * from documents where project_id = ? order by title asc").all(projectId).map((r) => rowDocument(r as Row));
}

export function getSource(sourceId: string): Source {
  const row = getDb().prepare("select * from sources where id = ?").get(sourceId) as Row | undefined;
  if (!row) throw new Error("Source not found");
  return rowSource(row);
}

export function updateSource(sourceId: string, input: unknown): Source {
  const parsed = updateSourceSchema.parse(input);
  const db = getDb();
  const source = getSource(sourceId);
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (parsed.title) { sets.push("title = ?"); vals.push(parsed.title); }
  if (parsed.uri !== undefined) { sets.push("uri = ?"); vals.push(parsed.uri); }
  if (parsed.trustLabel) { sets.push("trust_label = ?"); vals.push(parsed.trustLabel); }
  if (parsed.summary !== undefined) { sets.push("summary = ?"); vals.push(parsed.summary); }
  if (parsed.metadata) { sets.push("metadata_json = ?"); vals.push(json({ ...source.metadata, ...parsed.metadata })); }
  sets.push("updated_at = ?"); vals.push(nowIso());
  db.prepare(`update sources set ${sets.join(", ")} where id = ?`).run(...vals, sourceId);

  if (parsed.title) {
    db.prepare("update documents set title = ? where source_id = ?").run(parsed.title, sourceId);
    db.prepare("update passage_fts set title = ? where source_id = ?").run(parsed.title, sourceId);
    const graphNode = db.prepare("select id from graph_nodes where ref_id = ? and kind = 'source'").get(sourceId) as { id: string } | undefined;
    if (graphNode) {
      db.prepare("update graph_nodes set label = ? where id = ?").run(parsed.title, graphNode.id);
    }
  }

  return getSource(sourceId);
}

export async function deleteSource(projectId: string, sourceId: string): Promise<{ deleted: boolean }> {
  const source = getSource(sourceId);
  getDb().prepare("delete from sources where id = ? and project_id = ?").run(sourceId, projectId);
  recordActivity(projectId, "source_deleted", `Deleted source "${source.title}"`, "source", sourceId);
  return { deleted: true };
}

export async function getSourceAudit(sourceId: string): Promise<SourceAuditPayload> {
  const source = getSource(sourceId);
  const db = getDb();
  const documentRow = db.prepare(
    "select * from documents where source_id = ? order by created_at desc limit 1"
  ).get(sourceId) as Row | undefined;
  const document = documentRow ? rowDocument(documentRow) : null;
  const qualityScore = document?.qualityScore ?? 0;
  const warnings = Array.isArray(source.metadata.textQualityWarnings)
    ? (source.metadata.textQualityWarnings as string[])
    : [];
  const passageCount = db.prepare("select count(*) as c from passages where source_id = ?")
    .get(sourceId) as { c: number };
  const selectionCount = db.prepare("select count(*) as c from selections where source_id = ?")
    .get(sourceId) as { c: number };
  const recentEvents = listActivityLog(source.projectId)
    .filter((event) => event.refId === sourceId || event.eventType === "source_ingested")
    .slice(0, 20);

  return {
    source,
    document,
    stats: {
      wordCount: document?.wordCount ?? 0,
      passageCount: Number(passageCount.c),
      selectionCount: Number(selectionCount.c),
      qualityScore,
      qualityBand: qualityBandForScore(qualityScore),
      warningCount: warnings.length,
      warnings
    },
    recentEvents
  };
}

export function getDocument(documentId: string) {
  const row = getDb().prepare("select * from documents where id = ?").get(documentId) as Row | undefined;
  if (!row) throw new Error("Document not found");
  const document = rowDocument(row);
  const source = document.sourceId ? getSource(document.sourceId) : null;
  const passages = getDb()
    .prepare("select * from passages where document_id = ? order by ordinal asc")
    .all(documentId)
    .map((r) => rowPassage(r as Row));
  return { document, source, passages };
}

export function getPassage(passageId: string): Passage {
  const row = getDb().prepare("select * from passages where id = ?").get(passageId) as Row | undefined;
  if (!row) throw new Error("Passage not found");
  return rowPassage(row);
}

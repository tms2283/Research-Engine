import { getDb, json, nowIso } from "../db/index";
import { updateSourceSchema, refreshSourceSchema } from "../../shared/contracts";
import { 
  countWords, 
  estimateTokens, 
  titleFromText, 
  splitIntoPassages, 
  canonicalizeUri,
  simpleHash,
  calculateQualityScore,
  qualityBandForScore
} from "../utils";
import { 
  id, 
  rowSource, 
  rowDocument, 
  rowPassage, 
  Row,
  countWords as countWordsHelper
} from "./common";
import { recordActivity } from "./activity";
import { getProject } from "./projects";
import { rowActivityLog } from "./common";
import { normalizeTextQuality } from "../textQuality";
import {
  DocumentRecord,
  Project,
  Source,
  SourceKind,
  TrustLabel,
  DocumentPayload
} from "../../shared/types";

export function listSources(projectId: string) {
  return getDb().prepare(`
    select s.id, s.project_id, s.kind, s.title, s.uri, s.hash, s.trust_label, s.status, s.summary, s.metadata_json, s.created_at, s.updated_at,
      count(distinct d.id) as document_count,
      sum(d.word_count) as total_word_count,
      count(p.id) as passage_count
    from sources s
    left join documents d on d.source_id = s.id
    left join passages p on p.source_id = s.id
    where s.project_id = ?
    group by s.id
    order by s.created_at desc
  `).all(projectId).map((row) => rowSource(row as Row));
}

export function getSource(sourceId: string): Source {
  const row = getDb().prepare("select * from sources where id = ?").get(sourceId) as Row | undefined;
  if (!row) throw new Error("Source not found");
  return rowSource(row);
}

export function getSourceAudit(sourceId: string) {
  const db = getDb();
  const source = getSource(sourceId);
  const documentStats = db.prepare(`
    select 
      count(id) as document_count,
      sum(word_count) as total_word_count,
      avg(quality_score) as avg_quality_score
    from documents
    where source_id = ?
  `).get(sourceId) as { document_count: number; total_word_count: number; avg_quality_score: number | null };

  const passageCount = db.prepare("select count(id) as count from passages where source_id = ?").get(sourceId) as { count: number };
  const recentEvents = db.prepare(`
    select * from activity_log
    where project_id = ? and ref_kind = 'source' and ref_id = ?
    order by created_at desc
    limit 12
  `).all(source.projectId, sourceId).map((row) => rowActivityLog(row as Row));

  return {
    source,
    stats: {
      documentCount: documentStats.document_count,
      totalWordCount: documentStats.total_word_count || 0,
      passageCount: passageCount.count,
      qualityScore: Number(documentStats.avg_quality_score || 1.0),
      qualityBand: qualityBandForScore(Number(documentStats.avg_quality_score || 1.0)),
      warningCount: Array.isArray(source.metadata?.textQualityWarnings) ? source.metadata.textQualityWarnings.length : 0,
      warnings: Array.isArray(source.metadata?.textQualityWarnings) ? source.metadata.textQualityWarnings.map((value) => String(value)) : []
    },
    provenance: {
      intake: "manual_upload",
      discoverySourceId: typeof source.metadata?.discoverySourceId === "string" ? source.metadata.discoverySourceId : undefined,
      discoverySourceName: typeof source.metadata?.discoverySourceName === "string" ? source.metadata.discoverySourceName : undefined,
      dedupeKey: typeof source.metadata?.dedupeKey === "string" ? source.metadata.dedupeKey : undefined,
      hash: source.hash,
      canonicalUri: typeof source.metadata?.canonicalUri === "string" ? source.metadata.canonicalUri : (source.uri ?? undefined),
      supportingRepeatsCount: Array.isArray(source.metadata?.supportingRepeats) ? source.metadata.supportingRepeats.length : undefined
    },
    recentEvents
  };
}

export function updateSource(sourceId: string, input: unknown) {
  const parsed = updateSourceSchema.parse(input);
  const source = getSource(sourceId);
  const db = getDb();
  const timestamp = nowIso();

  db.prepare(`
    update sources
    set title = ?, uri = ?, trust_label = ?, summary = ?, metadata_json = ?, updated_at = ?
    where id = ?
  `).run(
    parsed.title ?? source.title,
    parsed.uri === undefined ? source.uri : parsed.uri,
    parsed.trustLabel ?? source.trustLabel,
    parsed.summary === undefined ? source.summary : parsed.summary,
    json(parsed.metadata ?? source.metadata),
    timestamp,
    sourceId
  );

  if (parsed.title) {
    db.prepare("update documents set title = ? where source_id = ?").run(parsed.title, sourceId);
    db.prepare("update passage_fts set title = ? where source_id = ?").run(parsed.title, sourceId);
  }

  recordActivity(source.projectId, "source_updated", `Updated source "${parsed.title ?? source.title}"`, "source", sourceId, {
    title: parsed.title,
    trustLabel: parsed.trustLabel,
    summary: parsed.summary
  });

  return getSource(sourceId);
}

export function deleteSource(sourceId: string) {
  const source = getSource(sourceId);
  getDb().prepare("delete from sources where id = ?").run(sourceId);
  recordActivity(source.projectId, "source_deleted", `Deleted source "${source.title}"`, "source", sourceId);
  return { sourceId, deleted: true };
}

export function getDocument(documentId: string): DocumentPayload {
  const db = getDb();
  const row = db.prepare("select * from documents where id = ?").get(documentId) as Row | undefined;
  if (!row) throw new Error("Document not found");
  const document = rowDocument(row);
  const passages = db.prepare("select * from passages where document_id = ? order by ordinal").all(documentId).map((item) => rowPassage(item as Row));
  const source = db.prepare("select * from sources where id = ?").get(document.sourceId) as Row | undefined;
  return { document, source: source ? rowSource(source) : null, passages };
}

export function listDocuments(projectId: string) {
  return getDb().prepare("select * from documents where project_id = ? order by created_at desc").all(projectId).map((row) => rowDocument(row as Row));
}

export async function refreshSource(sourceId: string, input: unknown) {
  const source = getSource(sourceId);
  const db = getDb();
  const timestamp = nowIso();

  let content = "";
  let extractionMethod = "manual_refresh";

  if ((source.kind === "web" || source.kind === "pdf") && source.uri) {
    const { fetchReadableText, fetchPdfText } = await import("./ingestion");
    const extracted = source.kind === "pdf" ? await fetchPdfText(source.uri) : await fetchReadableText(source.uri);
    content = extracted.text;
    extractionMethod = extracted.method;
  } else {
    throw new Error("Source refresh requires a source URL");
  }

  const textQuality = normalizeTextQuality(content);
  content = textQuality.text;
  const qualityScore = calculateQualityScore(content);
  const qualityBand = qualityBandForScore(qualityScore);

  const documentId = id("doc");
  const metadata = {
    ...(source.metadata || {}),
    lastRefreshAt: timestamp,
    ...(textQuality.warnings.length ? {
      textQualityWarnings: textQuality.warnings,
      textRepairApplied: textQuality.warnings.includes("repaired_latin1_utf8_mojibake")
    } : {}),
    extractionQuality: {
      score: qualityScore,
      band: qualityBand,
      warningCount: textQuality.warnings.length
    }
  };

  const chunks = splitIntoPassages(content);
  
  db.prepare(`
    update sources
    set status = ?, metadata_json = ?, updated_at = ?
    where id = ?
  `).run("ready", json(metadata), timestamp, source.id);

  db.prepare(`
    insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, quality_score, raw_path, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(documentId, source.projectId, source.id, source.title, source.kind, extractionMethod, countWordsHelper(content), qualityScore, null, timestamp);

  const insertPassage = db.prepare(`
    insert into passages (id, project_id, source_id, document_id, section_id, ordinal, heading, content, char_start, char_end, token_estimate)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  chunks.forEach((chunk, i) => {
    insertPassage.run(id("pas"), source.projectId, source.id, documentId, null, i, i === 0 ? source.title : null, chunk.content, chunk.charStart, chunk.charEnd, estimateTokens(chunk.content));
  });

  recordActivity(source.projectId, "source_refreshed", `Refreshed source "${source.title}"`, "source", source.id, {
    kind: source.kind,
    extractionMethod,
    passageCount: chunks.length
  });

  return {
    source: getSource(source.id),
    document: getDocument(documentId).document
  };
}

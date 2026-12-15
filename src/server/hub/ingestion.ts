import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";
import { DocumentRecord, Source, SourceKind } from "../../shared/types";
import { ingestSourceSchema, refreshSourceSchema } from "../../shared/contracts";
import { getDb, json, nowIso } from "../db/index";
import { FILES_DIR } from "../config";
import { id, Row, rowDocument, decodePdfPayload } from "./common";
import { getSource } from "./sources";
import { recordActivity } from "./activity";
import {
  titleFromText,
  countWords,
  splitIntoPassages,
  estimateTokens,
  calculateQualityScore,
  simpleHash,
  canonicalizeUri
} from "../utils";
import { normalizeTextQuality } from "../textQuality";
import { embedAndStorePassage } from "./embeddings";
import { extractDocxText, extractEpubText, extractImageText, extractPdfText, extractXlsxTables } from "./formatExtractors";
import { fetchRemoteResource } from "./remoteFetch";
import { captureTextViaOmniDL } from "./omnidlClient";
import { appraiseSource } from "./sourceAppraisal";
import { normalizeExtractedEvidence } from "./evidenceNormalization";

export async function ingestSource(input: unknown): Promise<{ document: DocumentRecord; source: Source }> {
  const parsed = ingestSourceSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  let kind: SourceKind = parsed.kind;
  let content = parsed.content || "";
  let rawBuffer: Buffer | null = null;
  let metadata: Record<string, unknown> = { ...(parsed.metadata || {}) };

  if (!content && parsed.uri) {
    let resource: Awaited<ReturnType<typeof fetchRemoteResource>> | null = null;
    try {
      resource = await fetchRemoteResource(parsed.uri);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!OMNIDL_FALLBACK_PATTERN.test(message)) throw error;
      const capture = await captureViaOmniDL(parsed.uri, { titleHint: parsed.title });
      if (!capture.success) throw error;
      content = capture.content;
      kind = "web";
      metadata = { ...metadata, capturedVia: "omnidl", directFetchError: message, requestedUrl: parsed.uri };
    }
    if (resource) {
    const isPdf = resource.contentType === "application/pdf" || new URL(resource.finalUrl).pathname.toLowerCase().endsWith(".pdf");
    kind = isPdf ? "pdf" : kind;
    metadata = {
      ...metadata,
      fetchedAt: resource.fetchedAt,
      requestedUrl: resource.requestedUrl,
      finalUrl: resource.finalUrl,
      contentType: resource.contentType || null,
      byteCount: resource.bytes.byteLength,
      redirectCount: resource.redirectCount
    };
    if (isPdf) {
      rawBuffer = resource.bytes;
      content = await extractPdfText(resource.bytes);
      metadata.pdfExtracted = true;
    } else {
      content = resource.bytes.toString("utf8");
    }
    }
  }

  if (kind === "pdf" && parsed.content) {
    rawBuffer = decodePdfPayload(parsed.content);
    if (!rawBuffer) throw new Error("Invalid PDF payload");
    content = await extractPdfText(rawBuffer);
    metadata.pdfExtracted = true;
  } else if (kind === "docx" && parsed.content) {
    content = await extractDocxText(parsed.content);
  } else if (kind === "epub" && parsed.content) {
    content = await extractEpubText(parsed.content);
  } else if (kind === "xlsx" && parsed.content) {
    const table = await extractXlsxTables(parsed.content);
    content = table.json;
    metadata.xlsxSheets = table.sheetNames;
    metadata.xlsxRowCount = table.rowCount;
    metadata.xlsxColumns = table.columnHeaders;
    metadata.tablePreviewCapped = table.rowCount >= 200;
  } else if (kind === "image" && parsed.content) {
    const deferOcr = Boolean((parsed.metadata as Record<string, unknown> | undefined)?.deferOcr);
    const skipOcr = Boolean((parsed.metadata as Record<string, unknown> | undefined)?.skipOcr);
    if (deferOcr) {
      metadata.ocrPayload = parsed.content;
      content = "OCR processing in background…";
    } else if (skipOcr) {
      metadata.ocrUnavailable = true;
      metadata.textQualityWarnings = [
        ...((metadata.textQualityWarnings as string[]) || []),
        "ocr_skipped"
      ];
      content = `[Image source stored without OCR]\nTitle hint: ${parsed.title || "untitled image"}\nOCR was skipped by request. Re-ingest without skipOcr to extract text locally.`;
    } else {
      try {
        content = await extractImageText(parsed.content);
        if (!content.trim()) {
          metadata.ocrUnavailable = true;
          content = `[Image source stored; OCR returned no text]\nRe-run OCR or add a transcript manually.`;
        }
      } catch (error) {
        metadata.ocrUnavailable = true;
        metadata.ocrError = error instanceof Error ? error.message : String(error);
        metadata.textQualityWarnings = [
          ...((metadata.textQualityWarnings as string[]) || []),
          "ocr_unavailable"
        ];
        content = `[Image source stored; OCR unavailable]\n${metadata.ocrError}\nAdd a transcript or retry when the local OCR path is healthy.`;
      }
    }
  } else if (kind === "audio" && parsed.content) {
    metadata.transcriptionUnavailable = true;
    metadata.textQualityWarnings = [
      ...((metadata.textQualityWarnings as string[]) || []),
      "transcription_unavailable"
    ];
    content = parsed.content.trim()
      || `[Audio source stored; transcription unavailable]\nProvide a transcript (.txt/.vtt/.srt) or configure an approved transcription provider.`;
  }

  if ((kind === "web" || looksLikeHtml(content)) && content.includes("<")) {
    const jats = extractJatsText(content);
    content = jats ?? extractMainTextFromHtml(content);
    metadata.htmlExtracted = true;
    if (jats) metadata.jatsExtracted = true;
  }
  if (kind === "csv" && content) content = normalizeCsv(content, metadata);
  if (!content.trim()) throw new Error("No readable content was extracted from this source");

  const quality = normalizeTextQuality(content);
  content = quality.text;
  if (quality.warnings.length) {
    metadata.textQualityWarnings = [
      ...new Set([
        ...((metadata.textQualityWarnings as string[]) || []),
        ...quality.warnings
      ])
    ];
    metadata.textRepairApplied = true;
  }

  const title = parsed.title || titleFromText(content, "New Source");
  const wordCount = countWords(content);
  const qualityScore = calculateQualityScore(content);
  const fingerprintText = metadata.ocrPayload
    ? String(metadata.ocrPayload).slice(0, 4000)
    : content;
  const hash = simpleHash(fingerprintText);
  const contentSha256 = `sha256:${createHash("sha256").update(Buffer.from(fingerprintText, "utf8")).digest("hex")}`;
  const canonicalUri = parsed.uri ? canonicalizeUri(parsed.uri) : null;
  const refreshSourceId = typeof metadata.refreshOf === "string" ? metadata.refreshOf : null;
  const refreshTarget = refreshSourceId ? getSource(refreshSourceId) : null;
  if (refreshTarget && refreshTarget.projectId !== parsed.projectId) throw new Error("Refresh source does not belong to this project");
  if (refreshTarget) metadata = { ...refreshTarget.metadata, ...metadata };
  metadata.contentSha256 = contentSha256;
  metadata.legacyFingerprint = "heuristic";
  const appraisal = appraiseSource({
    title,
    abstract: content,
    uri: parsed.uri ?? refreshTarget?.uri,
    metadata: appraisalMetadata(metadata)
  });
  metadata.sourceAppraisal = appraisal;
  const trustLabel = conservativeIngestionTrustLabel(
    parsed.trustLabel || refreshTarget?.trustLabel || "web_secondary",
    appraisal
  );

  if (!refreshTarget && canonicalUri) {
    const byUrl = db.prepare("select id from sources where project_id = ? and canonical_url = ?")
      .get(parsed.projectId, canonicalUri) as { id: string } | undefined;
    if (byUrl) return existingIngestion(byUrl.id);
  }

  if (!refreshTarget) {
    const existing = db.prepare("select id from sources where project_id = ? and hash = ?")
      .get(parsed.projectId, hash) as { id: string } | undefined;
    if (existing) return existingIngestion(existing.id);
  }

  if (refreshTarget && refreshTarget.hash === hash) {
    db.prepare("update sources set metadata_json = ?, status = 'ready', updated_at = ? where id = ?")
      .run(json(metadata), timestamp, refreshTarget.id);
    recordActivity(
      parsed.projectId,
      "source_refresh_unchanged",
      `Checked source "${refreshTarget.title}"; content is unchanged`,
      "source",
      refreshTarget.id
    );
    return existingIngestion(refreshTarget.id);
  }

  const sourceId = refreshTarget?.id || id("src");
  const extractionMethod = extractionMethodFor(kind, Boolean(parsed.content), metadata);
  const passages = splitIntoPassages(content);
  metadata.evidenceNormalization = {
    version: 1,
    ...normalizeExtractedEvidence({
      sourceId,
      content,
      extractionMethod,
      metadata,
      segments: passages
    })
  };
  if (refreshTarget) {
    db.prepare(`
      update sources
      set kind = ?, title = ?, uri = ?, canonical_url = ?, hash = ?, trust_label = ?, status = 'extracting', metadata_json = ?, updated_at = ?
      where id = ?
    `).run(
      kind,
      title,
      parsed.uri ?? refreshTarget.uri,
      canonicalUri ?? refreshTarget.canonicalUrl,
      hash,
      trustLabel,
      json(metadata),
      timestamp,
      sourceId
    );
  } else {
    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, 'extracting', ?, ?, ?)
    `).run(
      sourceId,
      parsed.projectId,
      kind,
      title,
      parsed.uri ?? null,
      canonicalUri,
      hash,
      trustLabel,
      json(metadata),
      timestamp,
      timestamp
    );
  }

  const docId = id("doc");
  let rawPath: string | null = typeof metadata.rawPath === "string" ? metadata.rawPath : null;
  if (kind === "pdf" && rawBuffer) {
    rawPath = `${docId}.pdf`;
    await fs.mkdir(FILES_DIR, { recursive: true });
    await fs.writeFile(path.join(FILES_DIR, rawPath), rawBuffer);
  }

  db.prepare(`
    insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, quality_score, raw_path, content_sha256, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    docId,
    parsed.projectId,
    sourceId,
    title,
    kind,
    extractionMethod,
    wordCount,
    qualityScore,
    rawPath,
    contentSha256,
    timestamp
  );

  if (!passages.length) {
    db.prepare("update sources set status = 'failed', updated_at = ? where id = ?").run(nowIso(), sourceId);
    throw new Error("No readable passages were produced from this source");
  }

  const insertPassage = db.prepare(`
    insert into passages (id, project_id, source_id, document_id, ordinal, content, char_start, char_end, token_estimate)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertFts = db.prepare(`
    insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
    values (?, ?, ?, ?, ?, ?)
  `);
  const passageIds: string[] = [];
  db.transaction(() => {
    passages.forEach((passage, ordinal) => {
      const passageId = id("psg");
      passageIds.push(passageId);
      insertPassage.run(
        passageId,
        parsed.projectId,
        sourceId,
        docId,
        ordinal,
        passage.content,
        passage.charStart,
        passage.charEnd,
        estimateTokens(passage.content)
      );
      insertFts.run(passageId, parsed.projectId, docId, sourceId, title, passage.content);
    });
  })();

  try {
    db.prepare("update sources set status = 'embedding', updated_at = ? where id = ?").run(nowIso(), sourceId);
    for (const passageId of passageIds) {
      const row = db.prepare("select content from passages where id = ?").get(passageId) as { content: string };
      await embedAndStorePassage(passageId, row.content);
    }
  } catch (error) {
    db.prepare("update sources set status = 'failed', updated_at = ? where id = ?").run(nowIso(), sourceId);
    throw error;
  }

  let backgroundJobId: string | null = null;
  if (kind === "image" && metadata.ocrPayload) {
    const { enqueueJob } = await import("./jobs");
    const job = enqueueJob(parsed.projectId, "image_ocr", {
      sourceId,
      documentId: docId,
      payload: metadata.ocrPayload
    });
    backgroundJobId = job.id;
  }

  const finalStatus = backgroundJobId ? "queued" : "ready";
  db.prepare("update sources set status = ?, updated_at = ? where id = ?").run(finalStatus, nowIso(), sourceId);
  recordActivity(
    parsed.projectId,
    refreshTarget ? "source_refreshed" : "source_ingested",
    `${refreshTarget ? "Refreshed" : "Ingested"} source "${title}" (${wordCount} words)`,
    "source",
    sourceId,
    { documentId: docId, extractionMethod, status: finalStatus }
  );

  return {
    document: rowDocument(db.prepare("select * from documents where id = ?").get(docId) as Row),
    source: getSource(sourceId),
    ...(backgroundJobId ? { jobId: backgroundJobId } : {})
  };

  function existingIngestion(existingSourceId: string) {
    const source = getSource(existingSourceId);
    const row = db.prepare("select * from documents where source_id = ? order by created_at desc limit 1").get(existingSourceId) as Row | undefined;
    if (!row) throw new Error("Existing source has no readable document");
    return { document: rowDocument(row), source };
  }
}

function appraisalMetadata(metadata: Record<string, unknown>) {
  const { sourceType: _sourceType, publicationStage: _publicationStage, sourceAppraisal: _sourceAppraisal, ...appraisalInput } = metadata;
  return appraisalInput;
}

function conservativeIngestionTrustLabel(
  requestedLabel: Source["trustLabel"],
  appraisal: ReturnType<typeof appraiseSource>
): Source["trustLabel"] {
  if (requestedLabel !== "primary_source") return requestedLabel;
  if (appraisal.retractionStatus === "retracted") return "unverified_claim";
  if (appraisal.evidenceClass === "evidence_synthesis" || appraisal.evidenceClass === "secondary") return "web_secondary";

  const hasStrongPrimaryRecordSignal = appraisal.studyDesign === "dataset"
    || appraisal.studyDesign === "registered_protocol";
  if (appraisal.evidenceClass === "primary_record"
    && (appraisal.publicationStage === "official_record" || appraisal.publicationStage === "registered_protocol")
    && hasStrongPrimaryRecordSignal) {
    return "primary_source";
  }
  return "unverified_claim";
}

function normalizeCsv(content: string, metadata: Record<string, unknown> = {}): string {
  try {
    const delimiter =
      metadata.delimiter === "tsv" || metadata.delimiter === "\t" || content.includes("\t")
        ? "\t"
        : ",";
    const lines = content.trim().split(/\r?\n/);
    const headers = lines[0].split(delimiter).map((header) => header.trim());
    const rows = lines.slice(1).map((line) => {
      const values = line.split(delimiter).map((value) => value.trim());
      return Object.fromEntries(headers.map((header, index) => [header, values[index] || ""]));
    });
    return JSON.stringify(rows);
  } catch (error) {
    console.warn("[Scholar] CSV parse failed, using raw content:", error);
    return content;
  }
}

function extractionMethodFor(kind: SourceKind, providedContent: boolean, metadata: Record<string, unknown>): string {
  if (kind === "csv") return "csv_parse_json";
  if (kind === "xlsx") return "xlsx_parse_json";
  if (kind === "transcript") return "transcript_extract";
  if (kind === "pdf") return providedContent ? "pdf_parse" : "pdf_parse_remote";
  if (kind === "docx") return "docx_extract";
  if (kind === "epub") return "epub_extract";
  if (kind === "image") return metadata.ocrPayload ? "image_ocr_queued" : metadata.ocrUnavailable ? "image_ocr_unavailable" : "image_ocr";
  if (kind === "audio") return metadata.transcriptionUnavailable ? "audio_transcription_unavailable" : "audio_transcript";
  if (metadata.htmlExtracted) return "html_extract";
  return providedContent ? "manual" : "remote_fetch";
}

/**
 * JATS full-text XML (PMC / Europe PMC): keep title, abstract and body only, one block per paragraph.
 * Generic tag-stripping would fuse journal front matter, reference lists and tables into one run-on blob.
 */
export function extractJatsText(xml: string): string | null {
  if (!/<article[\s>]/i.test(xml) || !/<body[\s>]/i.test(xml)) return null;
  const $ = cheerio.load(xml, { xmlMode: true });
  const blocks: string[] = [];
  const push = (text: string) => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean) blocks.push(clean);
  };
  push($("article-meta title-group article-title").first().text());
  $("article-meta abstract").first().find("p").each((_, el) => push($(el).text()));
  $("body").first().find("sec > title, p, caption").each((_, el) => {
    const node = $(el);
    if (node.is("p") && node.closest("table-wrap, fig").length) return;
    const text = node.text();
    push(node.is("title") ? `## ${text}` : text);
  });
  const joined = blocks.join("\n\n");
  return joined.length > 200 ? joined : null;
}

export function extractMainTextFromHtml(html: string): string {
  const $ = cheerio.load(html);
  $("script, style, nav, footer, header, aside, noscript").remove();
  const preferred = $("article").text().trim() || $("main").text().trim() || $("body").text().trim() || $.root().text();
  return preferred.replace(/\s+/g, " ").trim();
}

function looksLikeHtml(content: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(content);
}

export async function captureViaOmniDL(
  url: string,
  opts: { titleHint?: string } = {}
): Promise<{ content: string; title: string; success: boolean }> {
  try {
    const capture = await captureTextViaOmniDL(url, opts.titleHint);
    return { content: capture.content, title: capture.title, success: capture.success };
  } catch (error) {
    console.warn("[Scholar] OmniDL capture failed for", url, error instanceof Error ? error.message : String(error));
    return { content: "", title: opts.titleHint || "", success: false };
  }
}

/** Errors where a direct fetch was refused or stalled, so the OmniDL field agent is worth trying. */
const OMNIDL_FALLBACK_PATTERN = /HTTP (401|403|429|451|503)|timeout|aborted/i;
export async function refreshSource(sourceId: string, input: unknown = {}) {
  refreshSourceSchema.parse({ sourceId, ...(input as object) });
  const source = getSource(sourceId);
  if (!source.uri) {
    throw new Error("Source has no URI to refresh");
  }
  return ingestSource({
    projectId: source.projectId,
    kind: source.kind,
    title: source.title,
    uri: source.uri,
    trustLabel: source.trustLabel,
    metadata: { refreshOf: sourceId, ...(typeof input === "object" && input ? (input as Record<string, unknown>) : {}) }
  });
}

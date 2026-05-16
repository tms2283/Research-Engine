import fs from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pdf = require("pdf-parse");
import mammoth from "mammoth";
import { parse as csvParse } from "csv-parse/sync";
import { FILES_DIR } from "../config";
import { getDb, json, nowIso } from "../db/index";
import { ingestSourceSchema } from "../../shared/contracts";
import { 
  countWords, 
  estimateTokens, 
  titleFromText, 
  splitIntoPassages, 
  sourceTrustForUri, 
  calculateQualityScore,
  qualityBandForScore,
  isUrlAllowedByRobots,
  isBlockedHost,
  simpleHash
} from "../utils";
import { id, rowSource, rowDocument, Row, decodePdfPayload, decodeDocxPayload } from "./common";
import { recordActivity } from "./activity";
import { getProject } from "./projects";
import { embeddingRegistry, EmbeddingResult } from "./embeddingRegistry";
import { normalizeTextQuality } from "../textQuality";

export async function ingestSource(input: unknown) {
  const parsed = ingestSourceSchema.parse(input);
  const project = getProject(parsed.projectId);
  const db = getDb();
  const timestamp = nowIso();

  const canonicalUri = parsed.uri ? (await import("../utils")).canonicalizeUri(parsed.uri) : null;
  if (canonicalUri) {
     const existing = db.prepare(`
       select id from sources 
       where project_id = ? 
         and (uri is not null and (uri = ? or json_extract(metadata_json, '$.canonicalUri') = ?))
       limit 1
     `).get(project.id, canonicalUri, canonicalUri) as { id: string } | undefined;

     if (existing) {
       const existingSource = rowSource(db.prepare("select * from sources where id = ?").get(existing.id) as Row);
       const existingDocumentRow = db.prepare("select * from documents where source_id = ? order by created_at asc limit 1").get(existing.id) as Row | undefined;
       const existingDocument = existingDocumentRow ? rowDocument(existingDocumentRow) : null;
       if (!existingDocument) {
         throw new Error("Existing canonical URI match has no document");
       }
       return { source: existingSource, document: existingDocument };
     }
  }

  let content = parsed.content || "";
  let extractionMethod = "provided_text";
  let title = parsed.title || "";
  let rawBuffer: Buffer | null = null;

  if (parsed.uri && parsed.kind === "web") {
    const fetched = await fetchReadableText(parsed.uri);
    content = fetched.text;
    title = title || fetched.title || parsed.uri;
    extractionMethod = fetched.method;
  }

  if (parsed.kind === "pdf") {
    const extracted = parsed.uri
      ? await fetchPdfText(parsed.uri)
      : await extractPdfTextFromPayload(content);
    content = extracted.text;
    title = title || parsed.title || extracted.title || "PDF Source";
    extractionMethod = extracted.method;
    if (parsed.content) rawBuffer = decodePdfPayload(parsed.content);
  }

  if (parsed.kind === "docx") {
    const buffer = decodeDocxPayload(content);
    if (!buffer) throw new Error("DOCX ingestion expects a base64 DOCX payload");
    if (buffer.byteLength > 20 * 1024 * 1024) throw new Error("DOCX is larger than the 20 MB local ingestion limit");
    const result = await mammoth.extractRawText({ buffer });
    content = result.value;
    extractionMethod = "mammoth_docx_raw";
    rawBuffer = buffer;
  }

  if (parsed.kind === "csv") {
    if (Buffer.byteLength(content, "utf8") > 5 * 1024 * 1024) throw new Error("CSV is larger than the 5 MB local ingestion limit");
    try {
      const records = csvParse(content, { columns: true, skip_empty_lines: true });
      content = JSON.stringify(records, null, 2);
      extractionMethod = "csv_parse_json";
    } catch (caught) {
      throw new Error(`Failed to parse CSV: ${caught instanceof Error ? caught.message : String(caught)}`);
    }
  }

  const textQuality = normalizeTextQuality(content);
  content = textQuality.text;
  const qualityScore = calculateQualityScore(content);
  const qualityBand = qualityBandForScore(qualityScore);
  const sourceHash = simpleHash(rawBuffer ? rawBuffer.toString("base64") : content);

  const existingByHash = db.prepare(`
    select id from sources
    where project_id = ? and hash = ?
    limit 1
  `).get(project.id, sourceHash) as { id: string } | undefined;
  if (existingByHash) {
    const existingSource = rowSource(db.prepare("select * from sources where id = ?").get(existingByHash.id) as Row);
    const existingDocumentRow = db.prepare("select * from documents where source_id = ? order by created_at asc limit 1").get(existingByHash.id) as Row | undefined;
    const existingDocument = existingDocumentRow ? rowDocument(existingDocumentRow) : null;
    if (!existingDocument) {
      throw new Error("Existing source hash match has no document");
    }
    return { source: existingSource, document: existingDocument };
  }

  const sourceId = id("src");
  const documentId = id("doc");
  const trustLabel = parsed.trustLabel ?? sourceTrustForUri(parsed.uri);
  const summary = summarizeText(content);

  let rawPath: string | null = null;
  if (rawBuffer) {
    const ext = parsed.kind === "pdf" ? "pdf" : "docx";
    const fileName = `${documentId}.${ext}`;
    await fs.writeFile(path.join(FILES_DIR, fileName), rawBuffer);
    rawPath = fileName;
  }

  const metadata = {
    ...(parsed.metadata ?? {}),
    ...(canonicalUri ? { canonicalUri } : {}),
    ...(parsed.uri ? { robotsStatus: "checked_allowed" } : {}),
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
  const chunksWithEmbeddings = await Promise.all(
    chunks.map(async (chunk) => {
      const embedding = await embeddingRegistry.embed(chunk.content);
      return { ...chunk, embedding };
    })
  );

  const tx = db.transaction(() => {
    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(sourceId, project.id, parsed.kind, title, parsed.uri ?? null, sourceHash, trustLabel, "ready", summary, json(metadata), timestamp, timestamp);

    db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, quality_score, raw_path, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(documentId, project.id, sourceId, title, parsed.kind, extractionMethod, countWords(content), qualityScore, rawPath, timestamp);

    const insertPassage = db.prepare(`
      insert into passages (id, project_id, source_id, document_id, section_id, ordinal, heading, content, char_start, char_end, token_estimate, embedding_json, embedding_model, embedding_provider)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertFts = db.prepare(`
      insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
      values (?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < chunksWithEmbeddings.length; i++) {
      const chunk = chunksWithEmbeddings[i];
      const passageId = id("pas");

      insertPassage.run(
        passageId,
        project.id,
        sourceId,
        documentId,
        null,
        i,
        i === 0 ? title : null,
        chunk.content,
        chunk.charStart,
        chunk.charEnd,
        estimateTokens(chunk.content),
        json(chunk.embedding.embedding),
        chunk.embedding.model,
        chunk.embedding.provider
      );
      insertFts.run(passageId, project.id, documentId, sourceId, title, chunk.content);
    }
  });

  tx();

  recordActivity(project.id, "source_ingested", `Ingested source "${title}"`, "source", sourceId, {
    kind: parsed.kind,
    passageCount: chunksWithEmbeddings.length,
    wordCount: countWords(content)
  });

  return { source: getSource(sourceId), document: getDocument(documentId) };
}

function getSource(id: string) {
  return rowSource(getDb().prepare("select * from sources where id = ?").get(id) as Row);
}

function getDocument(id: string) {
  return rowDocument(getDb().prepare("select * from documents where id = ?").get(id) as Row);
}

export async function fetchReadableText(uri: string) {
  const originUrl = new URL(uri);
  if (!["http:", "https:"].includes(originUrl.protocol) || isBlockedHost(originUrl.hostname)) {
    throw new Error("That URL is not allowed for local security reasons");
  }
  if (!(await isUrlAllowedByRobots(uri))) throw new Error("This URL is disallowed by the site's robots.txt policy");
  const response = await fetch(uri, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
  const contentLengthHeader = Number(response.headers.get("content-length") || "0");
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > 5 * 1024 * 1024) {
    throw new Error("Fetched page is larger than the 5 MB local ingestion limit");
  }
  if (response.redirected) {
    const redirected = new URL(response.url);
    if (!["http:", "https:"].includes(redirected.protocol) || isBlockedHost(redirected.hostname)) {
      throw new Error("Redirect target is not allowed for local security reasons");
    }
  }
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/") && !type.includes("html") && !type.includes("xml")) {
    throw new Error("Fetched URL content type is not readable text");
  }
  const html = await response.text();
  if (Buffer.byteLength(html, "utf8") > 5 * 1024 * 1024) {
    throw new Error("Fetched page is larger than the 5 MB local ingestion limit");
  }
  const $ = cheerio.load(html);
  $("script, style, nav, footer, header, aside, noscript, iframe").remove();
  const title = $("title").text().trim() || $("h1").first().text().trim();
  const text = extractMainTextFromHtml($);
  return { title, text, method: "cheerio_readability_scored" };
}

export async function fetchPdfText(uri: string) {
  const originUrl = new URL(uri);
  if (!["http:", "https:"].includes(originUrl.protocol) || isBlockedHost(originUrl.hostname)) {
    throw new Error("That URL is not allowed for local security reasons");
  }
  if (!(await isUrlAllowedByRobots(uri))) throw new Error("This PDF URL is disallowed by the site's robots.txt policy");
  const response = await fetch(uri, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`PDF fetch failed: ${response.status}`);
  if (response.redirected) {
    const redirected = new URL(response.url);
    if (!["http:", "https:"].includes(redirected.protocol) || isBlockedHost(redirected.hostname)) {
      throw new Error("Redirect target is not allowed for local security reasons");
    }
  }
  const type = response.headers.get("content-type") || "";
  if (!type.includes("application/pdf")) {
    throw new Error("Fetched URL did not return a PDF content type");
  }
  const body = await response.arrayBuffer();
  return extractPdfTextFromPayload(Buffer.from(body));
}

async function extractPdfTextFromPayload(data: string | Buffer) {
  const buffer = typeof data === "string" ? decodePdfPayload(data) : data;
  if (!buffer) throw new Error("PDF extraction expects a base64 PDF payload or Buffer");
  if (buffer.byteLength > 30 * 1024 * 1024) throw new Error("PDF is larger than the 30 MB local ingestion limit");
  
  try {
    const PDFParseCtor = pdf?.PDFParse ?? pdf?.default?.PDFParse;
    if (typeof PDFParseCtor !== "function") {
      throw new Error("pdf parser adapter unavailable");
    }
    const parser = new PDFParseCtor({ data: buffer });
    try {
      const textResult = await parser.getText();
      const infoResult = await parser.getInfo().catch(() => null);
      return {
        text: typeof textResult?.text === "string" ? textResult.text : "",
        title: infoResult?.info?.Title || "",
        method: "pdf_parse_raw"
      };
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  } catch (caught) {
    throw new Error(`Failed to parse PDF: ${caught instanceof Error ? caught.message : String(caught)}`);
  }
}

function summarizeText(text: string) {
  const words = text.trim().split(/\s+/).slice(0, 64).join(" ");
  return `${words}${countWords(text) > 64 ? "..." : ""}`;
}

export function extractMainTextFromHtml($: cheerio.CheerioAPI) {
  const candidateSelectors = [
    "article",
    "main",
    "[role='main']",
    ".content",
    ".article",
    ".post",
    ".entry-content",
    "section"
  ];
  const candidates = candidateSelectors.flatMap((selector) => $(selector).toArray());
  const fallbackBody = $("body").toArray();
  const pool = candidates.length ? candidates : fallbackBody;

  let bestText = "";
  let bestScore = -Infinity;

  for (const node of pool) {
    const root = $(node);
    const paragraphs = root.find("p").toArray().map((p) => $(p).text().trim()).filter(Boolean);
    const joined = (paragraphs.length ? paragraphs.join("\n\n") : root.text())
      .replace(/\s+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
    if (!joined) continue;

    const linkTextLen = root.find("a").toArray()
      .map((a) => $(a).text())
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .length;
    const totalLen = joined.length || 1;
    const linkDensity = linkTextLen / totalLen;
    const paragraphBonus = Math.min(6, paragraphs.length) * 80;
    const score = totalLen + paragraphBonus - linkDensity * 1200;
    if (score > bestScore) {
      bestScore = score;
      bestText = joined;
    }
  }

  const fallback = $("body").text().replace(/\s+/g, " ").trim();
  return bestText || fallback;
}

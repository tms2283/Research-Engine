import mammoth from "mammoth";
import { createWorker } from "tesseract.js";
import { decodeDocxPayload } from "./common";
import { PDFParse } from "pdf-parse";

export async function extractDocxText(payload: string): Promise<string> {
  const buffer = decodeDocxPayload(payload);
  if (!buffer) throw new Error("Invalid DOCX payload");
  const result = await mammoth.extractRawText({ buffer });
  return result.value.trim();
}

export async function extractPdfText(buffer: Buffer): Promise<string> {
  if (!buffer.length || buffer.subarray(0, 4).toString() !== "%PDF") throw new Error("Invalid PDF payload");
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const text = result.text.replace(/\u0000/g, " ").replace(/[ \t]+\n/g, "\n").trim();
    if (!text) throw new Error("No readable text found in PDF");
    return text;
  } finally {
    await parser.destroy();
  }
}

export async function extractImageText(payload: string): Promise<string> {
  const trimmed = payload.trim();
  const dataUrl = trimmed.startsWith("data:")
    ? trimmed
    : `data:image/png;base64,${trimmed.replace(/\s+/g, "")}`;
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(dataUrl);
    return data.text.trim();
  } finally {
    await worker.terminate();
  }
}

export async function extractEpubText(payload: string): Promise<string> {
  const trimmed = payload.trim();
  const base64 = trimmed.startsWith("data:")
    ? trimmed.slice(trimmed.indexOf(",") + 1)
    : trimmed;
  const buffer = Buffer.from(base64.replace(/\s+/g, ""), "base64");
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buffer);
  const htmlParts: string[] = [];

  for (const [name, file] of Object.entries(zip.files)) {
    if (!name.endsWith(".xhtml") && !name.endsWith(".html") && !name.endsWith(".htm")) continue;
    if (file.dir) continue;
    const html = await file.async("string");
    htmlParts.push(stripHtml(html));
  }

  const text = htmlParts.join("\n\n").replace(/\s+/g, " ").trim();
  if (!text) throw new Error("No readable text found in EPUB");
  return text;
}

export interface XlsxExtractResult {
  json: string;
  sheetNames: string[];
  rowCount: number;
  columnHeaders: string[];
}

/** Parse OOXML spreadsheet via JSZip — no extra spreadsheet dependency. */
export async function extractXlsxTables(payload: string): Promise<XlsxExtractResult> {
  const trimmed = payload.trim();
  const base64 = trimmed.startsWith("data:")
    ? trimmed.slice(trimmed.indexOf(",") + 1)
    : trimmed;
  const buffer = Buffer.from(base64.replace(/\s+/g, ""), "base64");
  if (buffer.subarray(0, 2).toString() !== "PK") {
    throw new Error("Invalid XLSX payload");
  }
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buffer);

  const sharedStrings: string[] = [];
  const sharedXml = await zip.file("xl/sharedStrings.xml")?.async("string");
  if (sharedXml) {
    for (const match of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      const texts = [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1]));
      sharedStrings.push(texts.join(""));
    }
  }

  const workbookXml = await zip.file("xl/workbook.xml")?.async("string");
  const sheetNames: string[] = [];
  if (workbookXml) {
    for (const match of workbookXml.matchAll(/<sheet[^>]*name="([^"]+)"/g)) {
      sheetNames.push(decodeXml(match[1]));
    }
  }

  const sheetFiles = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (!sheetFiles.length) throw new Error("No worksheets found in XLSX");

  const allRows: Record<string, string>[] = [];
  let columnHeaders: string[] = [];

  for (let sheetIndex = 0; sheetIndex < sheetFiles.length; sheetIndex += 1) {
    const sheetXml = await zip.file(sheetFiles[sheetIndex])!.async("string");
    const sheetName = sheetNames[sheetIndex] || `Sheet${sheetIndex + 1}`;
    const cells = new Map<string, string>();
    for (const match of sheetXml.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*)>(?:<v>([\s\S]*?)<\/v>)?/g)) {
      const col = match[1];
      const row = Number(match[2]);
      const attrs = match[3] || "";
      const raw = match[4] ?? "";
      const isShared = /\bt="s"/.test(attrs);
      const value = isShared ? (sharedStrings[Number(raw)] ?? "") : decodeXml(raw);
      cells.set(`${col}${row}`, value);
    }

    const rowNumbers = [...new Set([...cells.keys()].map((key) => Number(key.replace(/^[A-Z]+/, ""))))]
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);
    if (!rowNumbers.length) continue;

    const headerRow = rowNumbers[0];
    const cols = [...new Set([...cells.keys()].filter((k) => k.endsWith(String(headerRow))).map((k) => k.replace(/\d+$/, "")))]
      .sort((a, b) => colIndex(a) - colIndex(b));
    const headers = cols.map((col, index) => cells.get(`${col}${headerRow}`)?.trim() || `col_${index + 1}`);
    if (!columnHeaders.length) columnHeaders = headers;

    const sampleLimit = 200;
    for (const rowNum of rowNumbers.slice(1, sampleLimit + 1)) {
      const record: Record<string, string> = { __sheet: sheetName };
      cols.forEach((col, index) => {
        record[headers[index]] = cells.get(`${col}${rowNum}`) || "";
      });
      allRows.push(record);
    }
  }

  if (!allRows.length) throw new Error("No readable rows found in XLSX");
  return {
    json: JSON.stringify(allRows),
    sheetNames: sheetNames.length ? sheetNames : ["Sheet1"],
    rowCount: allRows.length,
    columnHeaders
  };
}

function colIndex(col: string): number {
  let value = 0;
  for (const char of col) value = value * 26 + (char.charCodeAt(0) - 64);
  return value;
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

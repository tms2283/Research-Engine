export function parseJsonish(value: unknown): any {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value || {};
}

export function stripHtml(html: string): string {
  if (!html) return "";
  return html.replace(/<[^>]*>?/gm, "").replace(/\s+/g, " ").trim();
}

export function clampText(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 3) + "...";
}

export function formatShortDate(date: string | null | undefined): string {
  if (!date) return "n/a";
  try {
    return new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "n/a";
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function safeDownloadName(name: string, ext: string) {
  const base = name.replace(/[^\w.-]+/g, "_").slice(0, 80) || "export";
  return `${base}.${ext}`;
}

export type FileIngestKind = "pdf" | "docx" | "epub" | "image" | "text" | "markdown" | "transcript" | "csv" | "xlsx";

export function inferIngestKindFromFile(file: File): FileIngestKind {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "epub") return "epub";
  if (ext === "xlsx" || ext === "xlsm") return "xlsx";
  if (ext === "csv" || ext === "tsv") return "csv";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "vtt" || ext === "srt") return "transcript";
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "tiff"].includes(ext)) return "image";
  return "text";
}

export function diffLines(left: string, right: string): Array<{ type: "same" | "add" | "remove"; line: string }> {
  const leftLines = left.split("\n");
  const rightLines = right.split("\n");
  const max = Math.max(leftLines.length, rightLines.length);
  const rows: Array<{ type: "same" | "add" | "remove"; line: string }> = [];
  for (let i = 0; i < max; i += 1) {
    const a = leftLines[i];
    const b = rightLines[i];
    if (a === b) {
      if (a !== undefined) rows.push({ type: "same", line: a });
    } else {
      if (a !== undefined) rows.push({ type: "remove", line: a });
      if (b !== undefined) rows.push({ type: "add", line: b });
    }
  }
  return rows;
}

export async function readFileForIngest(file: File): Promise<{ kind: FileIngestKind; content: string }> {
  const kind = inferIngestKindFromFile(file);
  if (["text", "markdown", "transcript", "csv"].includes(kind)) {
    const text = await file.text();
    return { kind, content: text };
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  return { kind, content: base64 };
}

import { ZodError } from "zod";

export function apiErrorResponse(err: unknown) {
  if (err instanceof ZodError) return { error: "validation" };
  if (err instanceof Error) return { error: err.message };
  return { error: "validation" };
}

export function countWords(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function estimateTokens(text: string) {
  return Math.ceil(text.length / 4);
}

export function clampText(text: string, max = 1200) {
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length <= max ? cleaned : `${cleaned.slice(0, max - 1).trim()}...`;
}

export function titleFromText(text: string, fallback = "Untitled Source") {
  const firstLine = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  if (!firstLine) return fallback;
  return firstLine.slice(0, 120);
}

export function splitIntoPassages(text: string, maxWords = 220) {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: Array<{ content: string; charStart: number; charEnd: number }> = [];
  let current = "";
  let currentStart = 0;
  let cursor = 0;

  for (const paragraph of paragraphs.length ? paragraphs : [normalized]) {
    const foundAt = normalized.indexOf(paragraph, cursor);
    const start = foundAt >= 0 ? foundAt : cursor;
    const prospective = current ? `${current}\n\n${paragraph}` : paragraph;
    if (countWords(prospective) > maxWords && current) {
      chunks.push({ content: current, charStart: currentStart, charEnd: currentStart + current.length });
      current = paragraph;
      currentStart = start;
    } else {
      if (!current) currentStart = start;
      current = prospective;
    }
    cursor = start + paragraph.length;
  }

  if (current.trim()) {
    chunks.push({ content: current.trim(), charStart: currentStart, charEnd: currentStart + current.length });
  }

  return chunks.length ? chunks : [{ content: normalized, charStart: 0, charEnd: normalized.length }];
}

export function keywords(text: string, max = 12) {
  const stop = new Set([
    "about", "after", "again", "also", "and", "are", "because", "been", "between", "both", "but",
    "can", "could", "does", "for", "from", "has", "have", "into", "its", "more", "not", "that",
    "the", "their", "there", "these", "this", "through", "was", "were", "when", "where", "which",
    "while", "with", "would", "your"
  ]);
  const counts = new Map<string, number>();
  text.toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 3 && !stop.has(word))
    .forEach((word) => counts.set(word, (counts.get(word) || 0) + 1));

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([word]) => word);
}

export function sourceTrustForUri(uri?: string | null) {
  if (!uri) return "user_note";
  const lower = uri.toLowerCase();
  if (/\.(gov|edu)(\/|$)/.test(lower) || lower.includes("arxiv.org") || lower.includes("pubmed")) {
    return "primary_source";
  }
  if (lower.includes("wikipedia.org")) return "web_secondary";
  return "web_secondary";
}

export function canonicalizeUri(uri: string): string {
  try {
    const url = new URL(uri);
    url.hash = "";
    const params = new URLSearchParams(url.search);
    for (const key of [...params.keys()]) {
      if (key.toLowerCase().startsWith("utm_")) params.delete(key);
    }
    const sorted = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
    url.search = sorted.length ? `?${new URLSearchParams(sorted).toString()}` : "";
    const host = url.hostname.toLowerCase();
    const pathname = url.pathname.replace(/\/$/, "") || "";
    const port = url.port && url.port !== "80" && url.port !== "443" ? `:${url.port}` : "";
    return `${url.protocol}//${host}${port}${pathname}${url.search}`.toLowerCase();
  } catch {
    return uri.trim().toLowerCase().replace(/\/$/, "");
  }
}

export function simpleHash(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

export function calculateQualityScore(text: string): number {
  if (!text || text.length < 100) return 0.1;
  let score = 0.5;
  const words = countWords(text);
  if (words > 1000) score += 0.2;
  else if (words > 500) score += 0.1;
  const uniqueWords = new Set(text.toLowerCase().match(/\w+/g) || []).size;
  const diversity = uniqueWords / (words || 1);
  if (diversity > 0.4) score += 0.2;
  if (text.includes("\uFFFD")) score -= 0.3;
  return Math.max(0.1, Math.min(1.0, score));
}

export function qualityBandForScore(score: number): "high" | "medium" | "low" {
  if (score >= 0.8) return "high";
  if (score >= 0.4) return "medium";
  return "low";
}

export function simpleEmbedding(text: string) {
  const vector = new Array<number>(32).fill(0);
  for (const [index, char] of [...text.toLowerCase()].entries()) {
    vector[index % vector.length] += char.charCodeAt(0) / 255;
  }
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => Number((value / length).toFixed(5)));
}

export function isBlockedHost(hostname: string) {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return lower === "localhost" ||
    lower === "::1" ||
    lower === "0:0:0:0:0:0:0:1" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    /^127\./.test(lower) ||
    /^10\./.test(lower) ||
    /^192\.168\./.test(lower) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(lower) ||
    lower === "169.254.169.254" ||
    /^fe80:/i.test(lower) ||
    /^fc00:/i.test(lower) ||
    /^fd[0-9a-f]{2}:/i.test(lower);
}

export async function isUrlAllowedByRobots(_uri: string): Promise<boolean> {
  // Placeholder: in a production environment, this would fetch and parse robots.txt
  return true;
}

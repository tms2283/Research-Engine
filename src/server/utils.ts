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

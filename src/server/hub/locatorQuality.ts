/**
 * Cheap, deterministic quality signals for locate results: DOI extraction and
 * query relevance. No network and no model calls, so they are safe on every run.
 */

const DOI_PATTERN = /\b(10\.\d{4,9}\/[^\s"'<>?#]+)/i;

/** Extract a DOI from any of the given strings (URL, URI, title, snippet). Returns it lowercased and trimmed. */
export function extractDoi(...candidates: Array<string | null | undefined>): string | null {
  for (const candidate of candidates) {
    if (!candidate) continue;
    let text = candidate;
    try {
      text = decodeURIComponent(candidate);
    } catch {
      /* keep raw text */
    }
    const match = text.match(DOI_PATTERN);
    if (match) return match[1].replace(/[.,;:)\]]+$/, "").toLowerCase();
  }
  return null;
}

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "what", "how", "are", "was", "were", "into", "about",
  "your", "their", "its", "has", "have", "can", "does", "new", "latest", "recent", "paper", "papers", "study"
]);

/** Distinctive lowercase query tokens, reduced to a 4-char stem so "editing" matches "editors". */
export function queryStems(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
  return [...new Set(tokens.map((token) => (token.length > 4 ? token.slice(0, 4) : token)))];
}

/** Fraction (0..1) of query stems that appear in the result's title, snippet or URL. */
export function relevanceScore(query: string, ...fields: Array<string | null | undefined>): number {
  const stems = queryStems(query);
  if (stems.length === 0) return 1;
  const haystack = fields.filter(Boolean).join(" ").toLowerCase();
  const hits = stems.filter((stem) => haystack.includes(stem)).length;
  return hits / stems.length;
}

/**
 * True when too few query terms appear in an external result. Deliberately conservative: stem overlap cannot tell
 * "base editing" papers from "Therapy System Based on ..." papers, and wrongly suppressing a good paper is worse than
 * letting a borderline one through, so only clear off-topic results (little or no overlap) are flagged. Finer
 * discrimination needs embeddings.
 */
export function isLowRelevance(query: string, ...fields: Array<string | null | undefined>): boolean {
  return relevanceScore(query, ...fields) < LOW_RELEVANCE_THRESHOLD;
}
/** Below this fraction of matched query stems an external result is flagged as probably off-topic. */
export const LOW_RELEVANCE_THRESHOLD = 0.34;

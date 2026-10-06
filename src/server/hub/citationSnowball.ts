/**
 * Bounded citation expansion over Semantic Scholar's Academic Graph API.
 * It returns discovery metadata only; callers must explicitly ingest candidates
 * before they can be treated as sources or passages.
 *
 * Semantic Scholar documents `/paper/{id}/citations` and `/references` as
 * paginated endpoints and supports DOI-prefixed paper identifiers. We request
 * only a single bounded page per expansion.
 */

export type CitationDirection = "backward" | "forward";
export type CitationAttemptStatus = "succeeded" | "failed" | "inaccessible";

export interface CitationSnowballSeed {
  sourceId: string;
  sourceProvider: string;
  title: string;
  uri: string | null;
}

export interface CitationSnowballCandidate {
  sourceId: string;
  sourceProvider: "semanticscholar";
  title: string;
  uri: string | null;
  direction: CitationDirection;
  depth: number;
  seedSourceId: string;
  status: "candidate_not_ingested";
}

export interface CitationSnowballAttempt {
  provider: "semanticscholar";
  seedSourceId: string;
  direction: CitationDirection;
  depth: number;
  query: string;
  status: CitationAttemptStatus;
  resultSourceIds: string[];
  error?: string;
}

export interface CitationSnowballResult {
  candidates: CitationSnowballCandidate[];
  attempts: CitationSnowballAttempt[];
  limitations: string[];
}

export interface CitationSnowballResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type CitationFetch = (url: string, init?: RequestInit) => Promise<CitationSnowballResponse>;

export interface CitationSnowballInput {
  seeds: CitationSnowballSeed[];
  maximumDepth: number;
  maximumResults: number;
  maximumFetches: number;
  perExpansionLimit?: number;
  fetcher?: CitationFetch;
}

interface QueueEntry {
  paperId: string;
  seedSourceId: string;
  depth: number;
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function semanticPaperId(seed: CitationSnowballSeed): string | null {
  const uri = seed.uri || "";
  const doi = uri.match(/^https?:\/\/(?:dx\.)?doi\.org\/(.+)$/i)?.[1];
  if (doi) return `DOI:${decodeURIComponent(doi)}`;
  const pmid = uri.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i)?.[1];
  if (pmid) return `PMID:${pmid}`;
  const arxiv = uri.match(/arxiv\.org\/(?:abs|pdf)\/([^/?#]+)/i)?.[1];
  if (arxiv) return `ARXIV:${arxiv.replace(/\.pdf$/i, "")}`;
  if (seed.sourceProvider === "semanticscholar") {
    const id = uri.match(/semanticscholar\.org\/paper\/[^/]+\/([a-f0-9]{20,})/i)?.[1]
      || uri.match(/([a-f0-9]{40})/i)?.[1];
    if (id) return id;
  }
  return null;
}

function citationResultId(paper: Record<string, unknown>): string | null {
  const paperId = cleanText(paper.paperId);
  if (paperId) return `s2:${paperId}`;
  const doi = paper.externalIds && typeof paper.externalIds === "object"
    ? cleanText((paper.externalIds as Record<string, unknown>).DOI)
    : "";
  return doi ? `doi:${doi.toLowerCase()}` : null;
}

function citationUri(paper: Record<string, unknown>): string | null {
  const url = cleanText(paper.url);
  if (url) return url;
  const doi = paper.externalIds && typeof paper.externalIds === "object"
    ? cleanText((paper.externalIds as Record<string, unknown>).DOI)
    : "";
  return doi ? `https://doi.org/${encodeURIComponent(doi)}` : null;
}

function failureStatus(status: number): CitationAttemptStatus {
  return status === 401 || status === 403 ? "inaccessible" : "failed";
}

function nativeFetch(url: string, init?: RequestInit): Promise<CitationSnowballResponse> {
  return fetch(url, init);
}

/**
 * Expands scholarly seeds breadth-first. It fails closed: unrecognised seed IDs,
 * HTTP errors, malformed payloads, and cycles produce no inferred evidence.
 */
export async function snowballCitations(input: CitationSnowballInput): Promise<CitationSnowballResult> {
  const maximumDepth = Math.max(1, Math.min(3, Math.floor(input.maximumDepth)));
  const maximumResults = Math.max(1, Math.min(48, Math.floor(input.maximumResults)));
  const maximumFetches = Math.max(1, Math.min(48, Math.floor(input.maximumFetches)));
  const perExpansionLimit = Math.max(1, Math.min(24, Math.floor(input.perExpansionLimit ?? 6)));
  const fetcher = input.fetcher ?? nativeFetch;
  const attempts: CitationSnowballAttempt[] = [];
  const candidates: CitationSnowballCandidate[] = [];
  const limitations: string[] = [];
  const queue: QueueEntry[] = [];
  const seenPaperIds = new Set<string>();

  for (const seed of input.seeds) {
    const paperId = semanticPaperId(seed);
    if (!paperId) {
      limitations.push(`Skipped seed ${seed.sourceId}: no supported DOI, PMID, arXiv, or Semantic Scholar paper identifier.`);
      continue;
    }
    if (seenPaperIds.has(paperId)) continue;
    seenPaperIds.add(paperId);
    queue.push({ paperId, seedSourceId: seed.sourceId, depth: 1 });
  }
  if (!queue.length) return { candidates, attempts, limitations: [...limitations, "No identifiable scholarly seeds were available for citation expansion."] };

  while (queue.length && candidates.length < maximumResults && attempts.length < maximumFetches) {
    const current = queue.shift()!;
    for (const direction of ["backward", "forward"] as const) {
      if (candidates.length >= maximumResults || attempts.length >= maximumFetches) break;
      const endpoint = direction === "backward" ? "references" : "citations";
      const url = new URL(`https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(current.paperId)}/${endpoint}`);
      url.searchParams.set("limit", String(perExpansionLimit));
      url.searchParams.set("fields", "title,url,externalIds");
      const query = `${direction} citations for ${current.paperId}`;
      try {
        const response = await fetcher(url.toString(), { headers: { accept: "application/json" } });
        if (!response.ok) {
          attempts.push({ provider: "semanticscholar", seedSourceId: current.seedSourceId, direction, depth: current.depth, query, status: failureStatus(response.status), resultSourceIds: [], error: `HTTP ${response.status}` });
          continue;
        }
        const payload = await response.json();
        const rows = payload && typeof payload === "object" && Array.isArray((payload as Record<string, unknown>).data)
          ? (payload as { data: unknown[] }).data
          : null;
        if (!rows) {
          attempts.push({ provider: "semanticscholar", seedSourceId: current.seedSourceId, direction, depth: current.depth, query, status: "failed", resultSourceIds: [], error: "Malformed Semantic Scholar citation payload" });
          continue;
        }
        const resultIds: string[] = [];
        for (const row of rows) {
          const record = row && typeof row === "object" ? row as Record<string, unknown> : {};
          const paper = direction === "backward" ? record.citedPaper : record.citingPaper;
          if (!paper || typeof paper !== "object") continue;
          const paperRecord = paper as Record<string, unknown>;
          const sourceId = citationResultId(paperRecord);
          if (!sourceId || seenPaperIds.has(sourceId)) continue;
          seenPaperIds.add(sourceId);
          resultIds.push(sourceId);
          const title = cleanText(paperRecord.title) || "Untitled scholarly citation";
          candidates.push({ sourceId, sourceProvider: "semanticscholar", title, uri: citationUri(paperRecord), direction, depth: current.depth, seedSourceId: current.seedSourceId, status: "candidate_not_ingested" });
          if (current.depth < maximumDepth && candidates.length < maximumResults) {
            queue.push({ paperId: sourceId.slice(3), seedSourceId: current.seedSourceId, depth: current.depth + 1 });
          }
          if (candidates.length >= maximumResults) break;
        }
        attempts.push({ provider: "semanticscholar", seedSourceId: current.seedSourceId, direction, depth: current.depth, query, status: "succeeded", resultSourceIds: resultIds });
      } catch (error) {
        attempts.push({ provider: "semanticscholar", seedSourceId: current.seedSourceId, direction, depth: current.depth, query, status: "failed", resultSourceIds: [], error: error instanceof Error ? error.message : "Citation fetch failed" });
      }
    }
  }
  if (queue.length) limitations.push("Citation expansion stopped at the configured depth, result, or fetch budget.");
  return { candidates, attempts, limitations };
}

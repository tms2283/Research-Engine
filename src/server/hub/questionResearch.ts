import { z } from "zod";
import { redactSensitiveText } from "./egress";
import { discoveryRegistry } from "./discoveryRegistry";

const questionResearchSchema = z.object({
  query: z.string().min(2).max(8_000),
  maxResults: z.number().int().min(1).max(12).default(8)
});

// This path is deliberately limited to general web and scholarly search.
// It does not accept a project id and cannot retrieve project files.
const QUESTION_SEARCH_PROVIDERS = [
  "tavily",
  "wikipedia",
  "brave",
  "exa",
  "firecrawl",
  "you",
  "academic"
];

// These IDs scope the academic aggregate; they are not registry adapters.
const QUESTION_ACADEMIC_INDICES = [
  "crossref",
  "arxiv",
  "europepmc",
  "pubmed",
  "semanticscholar",
  "doaj",
  "openalex"
  // core, dimensions and base need accounts/API keys and have no fetchers; listing them
  // used to make the whole academic index fail with "Unknown academic source id".
];

function searchQueryFromQuestion(question: string): string {
  const withoutCode = question.replace(/```[\s\S]*?```/g, " [code omitted] ");
  const withoutLocalPaths = withoutCode.replace(/(?:[A-Za-z]:\\|\\\\[^\s]+|\/(?:Users|home)\/)[^\s]*/g, "[local path omitted]");
  const withoutCredentials = withoutLocalPaths.replace(
    /\b(password|passwd|token|secret|api[ _-]?key)\s*[:=]\s*["']?[^\s,"']+/gi,
    "$1=[redacted]"
  );
  return redactSensitiveText(withoutCredentials).replace(/\s+/g, " ").trim().slice(0, 500);
}

export async function discoverQuestionSources(input: unknown) {
  const parsed = questionResearchSchema.parse(input);
  const query = searchQueryFromQuestion(parsed.query);
  if (query.length < 2) throw new Error("The question did not contain enough non-sensitive text to search.");

  const discovery = await discoveryRegistry.discover("all", query, parsed.maxResults, {
    providerIds: QUESTION_SEARCH_PROVIDERS,
    sourceIds: QUESTION_ACADEMIC_INDICES
  });
  const searchedAt = new Date().toISOString();
  const results = discovery.results
    .filter((result) => result.sourceId !== "local_seed")
    .map((result) => ({
      title: result.title,
      url: result.uri,
      snippet: (result.description || result.content || "").slice(0, 2_000),
      trustLabel: result.trustLabel,
      source: result.sourceName || result.sourceId,
      score: result.score,
      publishedAt: (result as typeof result & { publishedAt?: string }).publishedAt || null
    }));

  return {
    querySubmitted: query,
    searchedAt,
    evidenceStatus: results.length ? "sources_found" : "no_online_sources",
    privacy: "Only the sanitized current question was submitted; this endpoint reads no local project, memory, or document content.",
    results,
    diagnostics: discovery.diagnostics
  };
}

import { createHash } from "node:crypto";
import { discoverAcademicIndexReport, normalizePubMedSearchQuery, type AcademicDiscoveryReport } from "../academicDiscovery";

export interface BioAsqQuestion {
  id: string;
  body: string;
  documents: string[];
}

export interface BioAsqDataset {
  questions: BioAsqQuestion[];
}

export interface BioAsqRetrievalRun {
  questionId: string;
  retrievedDocuments: string[];
  systemId: string;
  runId: string;
  provenanceLocator: string;
  datasetDigest: string;
}

export interface BioAsqQuestionScore {
  questionId: string;
  goldDocumentCount: number;
  retrievedCount: number;
  relevantRetrieved: number;
  recallAt10: number | null;
  averagePrecisionAt10: number | null;
  missingRun: boolean;
}

export interface BioAsqRetrievalReport {
  suite: "bioasq_task_b_phase_a_document_retrieval";
  scoringVersion: "1.0.0";
  datasetDigest: string;
  systemId: string;
  evaluatedQuestions: number;
  missingRuns: number;
  macroRecallAt10: number | null;
  meanAveragePrecisionAt10: number | null;
  questionScores: BioAsqQuestionScore[];
  debt: string[];
  limitations: readonly [
    "scores_document_retrieval_only",
    "does_not_score_snippets_answers_or_synthesis",
    "dataset_authenticity_is_bound_by_digest_not_verified_by_scholar",
    "official_challenge_submission_remains_external"
  ];
  receipt: string;
}

export type BioAsqBiomedicalProvider = "pubmed" | "europepmc";

export interface BioAsqCandidateList {
  provider: BioAsqBiomedicalProvider;
  queryVariantIndex: number;
  results: AcademicDiscoveryReport["results"];
}

export interface BioAsqFusedCandidate {
  documentId: string;
  reciprocalRankScore: number;
  bestRank: number;
  primaryPubMedRank: number | null;
  lexicalRank: number | null;
  providers: BioAsqBiomedicalProvider[];
  queryVariantIndexes: number[];
  appearances: number;
}

export interface ScholarBioAsqRetrievalSample {
  sampledDataset: BioAsqDataset;
  datasetDigest: string;
  runs: BioAsqRetrievalRun[];
  providerDiagnostics: Array<{
    questionId: string;
    attempts: Array<{ provider: BioAsqBiomedicalProvider; query: string; retryIndex: 0 | 1; diagnostics: AcademicDiscoveryReport["diagnostics"] }>;
    fusedRanking: BioAsqFusedCandidate[];
  }>;
  report: BioAsqRetrievalReport;
  searchProtocol: {
    providers: BioAsqBiomedicalProvider[];
    publicationDateEnd: string | null;
    maxResultsPerQuestion: 10;
    maxQueryVariants: 2;
    candidateLimitPerAttempt: number;
    maxTransientRetries: 1;
    fusion: {
      method: "hybrid_bm25_rrf";
      reciprocalRankConstant: 60;
      queryVariantAggregation: "best_rank_per_provider";
      bm25: { k1: 1.2; b: 0.75; titleWeight: 2 };
    };
  };
  limitations: readonly [
    "bounded_deterministic_question_sample",
    "bibliographic_metadata_search_only",
    "not_an_official_bioasq_submission"
  ];
}

/**
 * Scores captured document retrieval using BioASQ's at-most-10 Phase-A lane.
 * AP uses min(gold count, 10) as its denominator; questions without gold
 * documents are retained as debt and excluded from macro metrics.
 */
export function evaluateBioAsqRetrieval(
  datasetInput: BioAsqDataset,
  runsInput: BioAsqRetrievalRun[]
): BioAsqRetrievalReport {
  const dataset = normalizeDataset(datasetInput);
  const datasetDigest = digest(dataset);
  if (!Array.isArray(runsInput)) throw new Error("BioASQ runs must be an array.");
  const runByQuestion = new Map<string, BioAsqRetrievalRun>();
  const systems = new Set<string>();
  const questionIds = new Set(dataset.questions.map((question) => question.id));
  for (const run of runsInput) {
    required(run.questionId, "run questionId");
    required(run.systemId, "run systemId");
    required(run.runId, "run runId");
    absoluteLocator(run.provenanceLocator);
    if (run.datasetDigest !== datasetDigest) throw new Error("Run dataset digest does not match the supplied BioASQ dataset.");
    if (!questionIds.has(run.questionId)) throw new Error(`Run references unknown BioASQ question ${run.questionId}.`);
    if (runByQuestion.has(run.questionId)) throw new Error(`Duplicate run for BioASQ question ${run.questionId}.`);
    const retrievedDocuments = normalizeDocuments(run.retrievedDocuments, `retrieved documents for ${run.questionId}`);
    if (retrievedDocuments.length > 10) throw new Error("BioASQ Phase-A document runs may return at most 10 documents per question.");
    runByQuestion.set(run.questionId, { ...run, retrievedDocuments });
    systems.add(run.systemId);
  }
  if (systems.size > 1) throw new Error("Evaluate one systemId per BioASQ report.");
  const systemId = [...systems][0] ?? "missing_system_run";
  const questionScores = dataset.questions.map((question): BioAsqQuestionScore => {
    const run = runByQuestion.get(question.id);
    const gold = new Set(question.documents);
    if (!run) {
      return {
        questionId: question.id,
        goldDocumentCount: gold.size,
        retrievedCount: 0,
        relevantRetrieved: 0,
        recallAt10: gold.size ? 0 : null,
        averagePrecisionAt10: gold.size ? 0 : null,
        missingRun: true
      };
    }
    let hits = 0;
    let precisionSum = 0;
    run.retrievedDocuments.forEach((documentId, index) => {
      if (!gold.has(documentId)) return;
      hits += 1;
      precisionSum += hits / (index + 1);
    });
    return {
      questionId: question.id,
      goldDocumentCount: gold.size,
      retrievedCount: run.retrievedDocuments.length,
      relevantRetrieved: hits,
      recallAt10: gold.size ? hits / gold.size : null,
      averagePrecisionAt10: gold.size ? precisionSum / Math.min(gold.size, 10) : null,
      missingRun: false
    };
  });
  const scored = questionScores.filter((score) => score.recallAt10 !== null);
  const debt = [
    ...(questionScores.some((score) => score.goldDocumentCount === 0) ? ["question_without_gold_documents"] : []),
    ...(questionScores.some((score) => score.missingRun) ? ["missing_question_runs"] : []),
    ...(runsInput.length === 0 ? ["no_system_runs"] : [])
  ];
  const withoutReceipt = {
    suite: "bioasq_task_b_phase_a_document_retrieval" as const,
    scoringVersion: "1.0.0" as const,
    datasetDigest,
    systemId,
    evaluatedQuestions: scored.length,
    missingRuns: questionScores.filter((score) => score.missingRun).length,
    macroRecallAt10: scored.length ? mean(scored.map((score) => score.recallAt10!)) : null,
    meanAveragePrecisionAt10: scored.length ? mean(scored.map((score) => score.averagePrecisionAt10!)) : null,
    questionScores,
    debt,
    limitations: [
      "scores_document_retrieval_only",
      "does_not_score_snippets_answers_or_synthesis",
      "dataset_authenticity_is_bound_by_digest_not_verified_by_scholar",
      "official_challenge_submission_remains_external"
    ] as const
  };
  return { ...withoutReceipt, receipt: digest(withoutReceipt) };
}

export function bioAsqDatasetDigest(dataset: BioAsqDataset): string {
  return digest(normalizeDataset(dataset));
}

/** Runs a bounded first-N sample through Scholar's real biomedical metadata adapters. */
export async function runScholarBioAsqRetrievalSample(
  datasetInput: BioAsqDataset,
  options: {
    maxQuestions: number;
    systemId?: string;
    capturedAt?: string;
    publicationDateEnd?: string;
    providers?: BioAsqBiomedicalProvider[];
    candidateLimitPerAttempt?: number;
    /** Test/control seam; production default is a short 500 ms retry delay. */
    retryDelayMs?: number;
    discovery?: typeof discoverAcademicIndexReport;
  }
): Promise<ScholarBioAsqRetrievalSample> {
  if (!Number.isInteger(options.maxQuestions) || options.maxQuestions < 1 || options.maxQuestions > 100) {
    throw new Error("Scholar BioASQ sampling requires maxQuestions from 1 through 100.");
  }
  const normalized = normalizeDataset(datasetInput);
  const sampledDataset = { questions: normalized.questions.slice(0, options.maxQuestions) };
  const datasetDigest = bioAsqDatasetDigest(sampledDataset);
  const discovery = options.discovery ?? discoverAcademicIndexReport;
  const providers = normalizeBiomedicalProviders(options.providers);
  const candidateLimitPerAttempt = options.candidateLimitPerAttempt ?? 10;
  if (!Number.isInteger(candidateLimitPerAttempt) || candidateLimitPerAttempt < 10 || candidateLimitPerAttempt > 50) {
    throw new Error("candidateLimitPerAttempt must be an integer from 10 through 50.");
  }
  const retryDelayMs = options.retryDelayMs ?? 500;
  if (!Number.isInteger(retryDelayMs) || retryDelayMs < 0 || retryDelayMs > 2_000) {
    throw new Error("retryDelayMs must be an integer from 0 through 2000.");
  }
  const systemId = options.systemId?.trim() || (providers.length === 1 && providers[0] === "pubmed" && candidateLimitPerAttempt === 10
    ? "scholar_pubmed_hybrid_ranking_v1"
    : "scholar_biomedical_fusion_v1");
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  const publicationDateEnd = options.publicationDateEnd?.trim() || null;
  if (publicationDateEnd && !/^\d{4}\/\d{2}\/\d{2}$/.test(publicationDateEnd)) {
    throw new Error("publicationDateEnd must use YYYY/MM/DD for PubMed.");
  }
  const runs: BioAsqRetrievalRun[] = [];
  const providerDiagnostics: ScholarBioAsqRetrievalSample["providerDiagnostics"] = [];
  for (const question of sampledDataset.questions) {
    const normalizedQuestion = normalizePubMedSearchQuery(question.body);
    const queryVariants = [...new Set([normalizedQuestion, entityFocusedPubMedQuery(normalizedQuestion)])].slice(0, 2);
    const attempts: ScholarBioAsqRetrievalSample["providerDiagnostics"][number]["attempts"] = [];
    const candidateLists: BioAsqCandidateList[] = [];
    for (const [queryVariantIndex, variant] of queryVariants.entries()) {
      for (const provider of providers) {
        const query = biomedicalProviderQuery(provider, variant, publicationDateEnd);
        let discovered: AcademicDiscoveryReport | null = null;
        for (let retryIndex = 0 as 0 | 1; retryIndex <= 1; retryIndex = 1) {
          discovered = await discovery(query, candidateLimitPerAttempt, {
            sourceIds: [provider],
            perProviderLimit: candidateLimitPerAttempt
          });
          attempts.push({ provider, query, retryIndex, diagnostics: discovered.diagnostics });
          if (!hasTransientProviderFailure(discovered.diagnostics) || retryIndex === 1) break;
          if (retryDelayMs > 0) await delay(retryDelayMs);
        }
        if (discovered) candidateLists.push({ provider, queryVariantIndex, results: discovered.results });
      }
    }
    const fusedRanking = fuseBioAsqCandidateLists(candidateLists, 10, normalizedQuestion);
    const retrievedDocuments = fusedRanking.map((candidate) => candidate.documentId);
    runs.push({
      questionId: question.id,
      retrievedDocuments,
      systemId,
      runId: `scholar-bioasq-${question.id}-${digest({ capturedAt, retrievedDocuments }).slice(7, 19)}`,
      provenanceLocator: `urn:scholar:bioasq:${encodeURIComponent(question.id)}:${encodeURIComponent(capturedAt)}`,
      datasetDigest
    });
    providerDiagnostics.push({ questionId: question.id, attempts, fusedRanking });
  }
  return {
    sampledDataset,
    datasetDigest,
    runs,
    providerDiagnostics,
    report: evaluateBioAsqRetrieval(sampledDataset, runs),
    searchProtocol: {
      providers,
      publicationDateEnd,
      maxResultsPerQuestion: 10,
      maxQueryVariants: 2,
      candidateLimitPerAttempt,
      maxTransientRetries: 1,
      fusion: {
        method: "hybrid_bm25_rrf",
        reciprocalRankConstant: 60,
        queryVariantAggregation: "best_rank_per_provider",
        bm25: { k1: 1.2, b: 0.75, titleWeight: 2 }
      }
    },
    limitations: ["bounded_deterministic_question_sample", "bibliographic_metadata_search_only", "not_an_official_bioasq_submission"]
  };
}

/** Hybrid BM25 + RRF (k=60); provider variants collapse to best rank and no relevance labels enter. */
export function fuseBioAsqCandidateLists(lists: BioAsqCandidateList[], limit = 10, lexicalQuery = ""): BioAsqFusedCandidate[] {
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) throw new Error("BioASQ fused result limit must be from 1 through 10.");
  const states = new Map<string, {
    bestRank: number;
    primaryPubMedRank: number | null;
    providers: Set<BioAsqBiomedicalProvider>;
    queryVariantIndexes: Set<number>;
    appearances: number;
    providerRanks: Map<BioAsqBiomedicalProvider, number>;
    title: string;
    description: string;
  }>();
  for (const list of lists) {
    if (!Number.isInteger(list.queryVariantIndex) || list.queryVariantIndex < 0 || list.queryVariantIndex > 1) {
      throw new Error("BioASQ queryVariantIndex must be 0 or 1.");
    }
    const seenInList = new Set<string>();
    list.results.forEach((result, index) => {
      const documentId = resultPmid(result);
      if (!documentId || seenInList.has(documentId)) return;
      seenInList.add(documentId);
      const rank = index + 1;
      const state = states.get(documentId) ?? {
        bestRank: Number.POSITIVE_INFINITY,
        primaryPubMedRank: null,
        providers: new Set<BioAsqBiomedicalProvider>(),
        queryVariantIndexes: new Set<number>(),
        appearances: 0,
        providerRanks: new Map<BioAsqBiomedicalProvider, number>(),
        title: "",
        description: ""
      };
      state.bestRank = Math.min(state.bestRank, rank);
      if (list.provider === "pubmed" && list.queryVariantIndex === 0) {
        state.primaryPubMedRank = Math.min(state.primaryPubMedRank ?? Number.POSITIVE_INFINITY, rank);
      }
      state.providers.add(list.provider);
      state.queryVariantIndexes.add(list.queryVariantIndex);
      state.appearances += 1;
      state.providerRanks.set(list.provider, Math.min(state.providerRanks.get(list.provider) ?? Number.POSITIVE_INFINITY, rank));
      if ((result.title?.length ?? 0) > state.title.length) state.title = result.title ?? "";
      if ((result.description?.length ?? 0) > state.description.length) state.description = result.description ?? "";
      states.set(documentId, state);
    });
  }
  const lexicalRanks = rankCandidatesByBm25(states, lexicalQuery);
  const ranked = [...states.entries()].map(([documentId, state]) => {
    const providerScore = [...state.providerRanks.values()].reduce((score, rank) => score + 1 / (60 + rank), 0);
    const lexicalRank = lexicalRanks.get(documentId) ?? null;
    const score = providerScore + (lexicalRank === null ? 0 : 1 / (60 + lexicalRank));
    return { documentId, state, lexicalRank, score };
  });
  return ranked
    .sort((left, right) =>
      right.score - left.score
      || (left.state.primaryPubMedRank ?? Number.POSITIVE_INFINITY) - (right.state.primaryPubMedRank ?? Number.POSITIVE_INFINITY)
      || left.state.bestRank - right.state.bestRank
      || left.documentId.localeCompare(right.documentId, "en", { numeric: true })
    )
    .slice(0, limit)
    .map((candidate) => ({
      documentId: candidate.documentId,
      reciprocalRankScore: Number(candidate.score.toFixed(12)),
      bestRank: candidate.state.bestRank,
      primaryPubMedRank: candidate.state.primaryPubMedRank,
      lexicalRank: candidate.lexicalRank,
      providers: [...candidate.state.providers].sort(),
      queryVariantIndexes: [...candidate.state.queryVariantIndexes].sort((left, right) => left - right),
      appearances: candidate.state.appearances
    }));
}

function rankCandidatesByBm25(
  states: Map<string, { title: string; description: string }>,
  query: string
): Map<string, number> {
  const queryTerms = [...new Set(searchTokens(query))];
  if (!queryTerms.length || !states.size) return new Map();
  const documents = [...states.entries()].map(([documentId, state]) => ({
    documentId,
    tokens: searchTokens(`${state.title} ${state.title} ${state.description}`)
  }));
  const averageLength = documents.reduce((total, document) => total + document.tokens.length, 0) / documents.length || 1;
  const documentFrequency = new Map(queryTerms.map((term) => [
    term,
    documents.filter((document) => document.tokens.includes(term)).length
  ]));
  const scored = documents.map((document) => {
    const frequencies = new Map<string, number>();
    document.tokens.forEach((token) => frequencies.set(token, (frequencies.get(token) ?? 0) + 1));
    const score = queryTerms.reduce((total, term) => {
      const frequency = frequencies.get(term) ?? 0;
      if (!frequency) return total;
      const df = documentFrequency.get(term) ?? 0;
      const idf = Math.log(1 + (documents.length - df + 0.5) / (df + 0.5));
      const normalization = frequency + 1.2 * (1 - 0.75 + 0.75 * document.tokens.length / averageLength);
      return total + idf * (frequency * 2.2) / normalization;
    }, 0);
    return { documentId: document.documentId, score };
  }).filter((candidate) => candidate.score > 0)
    .sort((left, right) => right.score - left.score || left.documentId.localeCompare(right.documentId, "en", { numeric: true }));
  return new Map(scored.map((candidate, index) => [candidate.documentId, index + 1]));
}

function searchTokens(value: string): string[] {
  return (value.toLowerCase().match(/[a-z0-9][a-z0-9+._-]*/g) ?? [])
    .filter((token) => token.length > 1);
}

export function entityFocusedPubMedQuery(query: string): string {
  const generic = new Set([
    "a", "an", "and", "are", "as", "at", "be", "been", "by", "can", "could", "describe", "did",
    "do", "does", "explain", "for", "from", "function", "has", "have", "how", "identify", "identification",
    "in", "is", "it", "of", "on", "or", "role", "that", "the", "their", "these", "this", "to", "was",
    "were", "what", "when", "where", "whether", "which", "who", "why", "with", "would"
  ]);
  const tokens = query.match(/[A-Za-z0-9][A-Za-z0-9+._-]*/g) ?? [];
  const focused = tokens.filter((token) => !generic.has(token.toLowerCase()));
  return focused.join(" ") || query;
}

function normalizeBiomedicalProviders(input?: BioAsqBiomedicalProvider[]): BioAsqBiomedicalProvider[] {
  const providers = input ?? ["pubmed"];
  if (!providers.length || providers.some((provider) => provider !== "pubmed" && provider !== "europepmc")) {
    throw new Error("BioASQ providers must contain PubMed and/or Europe PMC.");
  }
  if (new Set(providers).size !== providers.length) throw new Error("BioASQ providers must not contain duplicates.");
  return [...providers];
}

function biomedicalProviderQuery(provider: BioAsqBiomedicalProvider, query: string, publicationDateEnd: string | null): string {
  if (!publicationDateEnd) return query;
  return provider === "pubmed"
    ? `(${query}) AND ("1000/01/01"[Date - Publication] : "${publicationDateEnd}"[Date - Publication])`
    : `(${query}) AND FIRST_PDATE:[1000-01-01 TO ${publicationDateEnd.replaceAll("/", "-")}]`;
}

function resultPmid(result: AcademicDiscoveryReport["results"][number]): string | null {
  try {
    return normalizePubMedDocument(result.pmid ? `pmid:${result.pmid}` : result.uri ?? "");
  } catch {
    return null;
  }
}

function hasTransientProviderFailure(diagnostics: AcademicDiscoveryReport["diagnostics"]): boolean {
  return diagnostics.providers.some((provider) => provider.status === "failed" || provider.status === "rate_limited");
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function normalizeDataset(input: BioAsqDataset): BioAsqDataset {
  if (!input || !Array.isArray(input.questions) || input.questions.length === 0 || input.questions.length > 100_000) {
    throw new Error("BioASQ dataset requires 1 to 100000 questions.");
  }
  const ids = new Set<string>();
  return {
    questions: input.questions.map((question) => {
      required(question.id, "question id");
      required(question.body, `question ${question.id} body`);
      if (ids.has(question.id)) throw new Error(`Duplicate BioASQ question id ${question.id}.`);
      ids.add(question.id);
      return { id: question.id, body: question.body.trim(), documents: normalizeDocuments(question.documents, `gold documents for ${question.id}`) };
    })
  };
}

function normalizeDocuments(values: string[], label: string): string[] {
  if (!Array.isArray(values) || values.length > 50_000) throw new Error(`${label} must be a bounded array.`);
  const normalized = values.map(normalizePubMedDocument);
  if (new Set(normalized).size !== normalized.length) throw new Error(`${label} must not contain duplicate PMIDs.`);
  return normalized;
}

function normalizePubMedDocument(value: string): string {
  required(value, "PubMed document identifier");
  const trimmed = value.trim();
  const direct = trimmed.match(/^(?:pmid:)?(\d+)$/i);
  if (direct) return `pmid:${direct[1]}`;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    const current = host === "pubmed.ncbi.nlm.nih.gov" ? url.pathname.match(/^\/(\d+)\/?$/) : null;
    const legacy = host === "www.ncbi.nlm.nih.gov" || host === "ncbi.nlm.nih.gov"
      ? url.pathname.match(/^\/pubmed\/(\d+)\/?$/)
      : null;
    const pmid = current?.[1] ?? legacy?.[1];
    if (pmid) return `pmid:${pmid}`;
  } catch {
    // Fall through to the bounded validation error.
  }
  throw new Error(`Unsupported BioASQ PubMed document identifier: ${trimmed}`);
}

function absoluteLocator(value: string): void {
  required(value, "run provenanceLocator");
  if (/\s/.test(value) || !/^[a-z][a-z0-9+.-]*:/i.test(value)) throw new Error("run provenanceLocator must be an absolute URI or URN.");
}

function required(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`${label} is required.`);
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function digest(value: unknown): string {
  return `sha256:${createHash("sha256").update(stableJson(value)).digest("hex")}`;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

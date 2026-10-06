import { getDb, json, nowIso, parseJson } from "../db/index";
import {
  GroundingReport,
  RetrievalAuditRecord,
  RetrievalConfig,
  SearchResult,
  ChatStyle,
  ResponseLength,
  Passage,
  TrustLabel
} from "../../shared/types";
import { id, Row, rowPassage } from "./common";
import { chatSourcesSchema, explainSelectionSchema, hybridSearchSchema } from "../../shared/contracts";
import { depthInstructionForMode } from "./pedagogy";
import { callGemini } from "./providers";
import { embeddingRegistry } from "./embeddingRegistry";
import { vectorSearchPassages } from "./embeddings";
import { enqueueJob } from "./jobs";
import { validateGrounding, verifyGroundingEntailment } from "../grounding";
import { getProject } from "./projects";
import {
  approximateBytesForPrompt,
  canUseProviderEgress,
  makeEgressDecision,
  prepareTextForEgress,
  providerEgressDenialReason,
  resolveEgressControl
} from "./egress";

/** Drop question filler so "Tell me about X" can match passages about X. */
const LEXICAL_STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "else", "when", "where", "what",
  "which", "who", "whom", "whose", "why", "how", "is", "are", "was", "were", "be", "been",
  "being", "have", "has", "had", "do", "does", "did", "will", "would", "could", "should",
  "may", "might", "must", "shall", "can", "need", "dare", "ought", "used", "to", "of",
  "in", "on", "at", "by", "for", "with", "about", "against", "between", "into", "through",
  "during", "before", "after", "above", "below", "from", "up", "down", "out", "off", "over",
  "under", "again", "further", "once", "here", "there", "all", "each", "few", "more",
  "most", "other", "some", "such", "no", "nor", "not", "only", "own", "same", "so",
  "than", "too", "very", "just", "also", "me", "my", "myself", "we", "our", "ours", "you",
  "your", "yours", "he", "him", "his", "she", "her", "hers", "it", "its", "they", "them",
  "their", "this", "that", "these", "those", "am", "i", "tell", "show", "please", "explain"
]);

function mergeSearchResults(lexical: SearchResult[], vector: SearchResult[], config: RetrievalConfig, limit: number): SearchResult[] {
  const combined = new Map<string, SearchResult>();
  const lexicalWeight = config.lexicalWeight ?? 0.4;
  const vectorWeight = config.vectorWeight ?? 0.6;

  for (const result of lexical) {
    combined.set(result.passageId, {
      ...result,
      score: result.score * lexicalWeight,
      reason: "lexical"
    });
  }

  for (const result of vector) {
    const existing = combined.get(result.passageId);
    if (existing) {
      existing.score += result.score * vectorWeight;
      existing.reason = "hybrid";
    } else {
      combined.set(result.passageId, {
        ...result,
        score: result.score * vectorWeight,
        reason: "vector"
      });
    }
  }

  return Array.from(combined.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

interface StoredSourceQuality {
  trustLabel: TrustLabel;
  publicationStage: string;
  evidenceClass: string;
  studyDesign: string;
  retractionStatus: string;
  riskOfBias: string;
  usability: string;
  retrievalWeight: number;
  warnings: string[];
}

function retrievalWeight(
  trustLabel: TrustLabel,
  appraisal: Record<string, unknown>
): number {
  const trustWeights: Record<TrustLabel, number> = {
    primary_source: 1,
    user_note: 0.95,
    web_secondary: 0.85,
    derived_summary: 0.7,
    model_inference: 0.55,
    unverified_claim: 0.6
  };
  const usability = String(appraisal.usability || "review_required");
  const usabilityWeight = usability === "usable_with_caveats" ? 1 : usability === "exclude_by_default" ? 0.15 : 0.75;
  const retraction = String(appraisal.retractionStatus || "not_checked");
  const retractionWeight = retraction === "retracted" ? 0.1 : retraction === "expression_of_concern" ? 0.4 : 1;
  const risk = String(appraisal.riskOfBias || "not_assessed");
  const riskWeight = risk === "high" ? 0.6 : risk === "some_concerns" ? 0.85 : 1;
  const publicationWeight = String(appraisal.publicationStage || "unknown") === "preprint" ? 0.85 : 1;
  return trustWeights[trustLabel] * usabilityWeight * retractionWeight * riskWeight * publicationWeight;
}

function applySourceQualityPolicy(
  projectId: string,
  results: SearchResult[],
  options: { includeExcludedSources: boolean; trustFilter?: string[]; qualityWeight: number }
): SearchResult[] {
  if (results.length === 0) return results;
  const sourceIds = [...new Set(results.map((result) => result.sourceId))];
  const placeholders = sourceIds.map(() => "?").join(", ");
  const rows = getDb().prepare(
    `select id, trust_label, metadata_json from sources where project_id = ? and id in (${placeholders})`
  ).all(projectId, ...sourceIds) as Array<{ id: string; trust_label: TrustLabel; metadata_json: string }>;
  const qualityBySource = new Map<string, StoredSourceQuality>();
  for (const row of rows) {
    const metadata = parseJson<Record<string, unknown>>(row.metadata_json, {});
    const appraisal = metadata.sourceAppraisal && typeof metadata.sourceAppraisal === "object"
      ? metadata.sourceAppraisal as Record<string, unknown>
      : {};
    qualityBySource.set(row.id, {
      trustLabel: row.trust_label,
      publicationStage: String(appraisal.publicationStage || "unknown"),
      evidenceClass: String(appraisal.evidenceClass || "unknown"),
      studyDesign: String(appraisal.studyDesign || "unknown"),
      retractionStatus: String(appraisal.retractionStatus || "not_checked"),
      riskOfBias: String(appraisal.riskOfBias || "not_assessed"),
      usability: String(appraisal.usability || "review_required"),
      retrievalWeight: retrievalWeight(row.trust_label, appraisal),
      warnings: Array.isArray(appraisal.warnings) ? appraisal.warnings.filter((warning): warning is string => typeof warning === "string") : []
    });
  }
  const trustFilter = new Set((options.trustFilter ?? []).map((label) => label.trim()).filter(Boolean));
  const blend = Math.max(0.25, Math.min(1, options.qualityWeight));
  return results
    .filter((result) => {
      const quality = qualityBySource.get(result.sourceId);
      if (!quality) return false;
      if (trustFilter.size > 0 && !trustFilter.has(quality.trustLabel)) return false;
      return options.includeExcludedSources || quality.usability !== "exclude_by_default";
    })
    .map((result) => {
      const sourceQuality = qualityBySource.get(result.sourceId)!;
      return {
        ...result,
        score: result.score * ((1 - blend) + blend * sourceQuality.retrievalWeight),
        sourceQuality
      };
    })
    .sort((left, right) => right.score - left.score || left.passageId.localeCompare(right.passageId));
}

async function lexicalSearch(
  projectId: string,
  query: string,
  limit: number,
  sourceIds?: string[]
): Promise<SearchResult[]> {
  const db = getDb();
  const scopeFilter = sourceIds && sourceIds.length > 0;
  const scopeClause = scopeFilter
    ? ` and source_id in (${sourceIds.map(() => "?").join(",")})`
    : "";
  const scopeParams = scopeFilter ? sourceIds : [];

  if (!query) {
    const rows = db.prepare(
      `select * from passages where project_id = ?${scopeClause} order by ordinal asc limit ?`
    ).all(projectId, ...scopeParams, limit) as Row[];
    return rows.map((row): SearchResult => {
      const r = row as Record<string, unknown>;
      return {
        passageId: String(r.id),
        documentId: String(r.document_id),
        sourceId: String(r.source_id),
        title: "Broad scan",
        content: String(r.content),
        score: 1.0,
        reason: "lexical"
      };
    });
  }

  const ftsTokens = query
    .split(/\s+/)
    .map((t) => t.replace(/[^\w'-]/gi, "").toLowerCase())
    .filter((t) => t.length > 1 && !LEXICAL_STOP_WORDS.has(t));
  const matchTokens = ftsTokens.length > 0 ? ftsTokens : query.split(/\s+/).filter((t) => t.length > 0);
  const ftsQuery = matchTokens.map((t) => `"${t.replace(/"/g, "")}"`).join(" OR ");
  if (!ftsQuery.trim()) {
    return [];
  }
  const rows = db.prepare(`
    select 
      fts.passage_id,
      fts.document_id,
      fts.source_id,
      fts.title,
      fts.content,
      rank as fts_rank
    from passage_fts fts
    where fts.project_id = ? and passage_fts match ?${scopeFilter ? ` and fts.source_id in (${sourceIds!.map(() => "?").join(",")})` : ""}
    order by rank
    limit ?
  `).all(projectId, ftsQuery, ...scopeParams, limit) as Row[];

  return rows.map((row): SearchResult => {
    const r = row as Record<string, unknown>;
    return {
      passageId: String(r.passage_id),
      documentId: String(r.document_id),
      sourceId: String(r.source_id),
      title: String(r.title),
      content: String(r.content),
      score: 1.0 / (1.0 + Math.abs(Number(r.fts_rank))),
      reason: "lexical"
    };
  });
}

export async function hybridSearch(input: unknown): Promise<SearchResult[]> {
  const parsed = hybridSearchSchema.parse(input);
  const db = getDb();
  const config = getRetrievalConfig(parsed.projectId);
  const query = parsed.query.trim();
  const scopedIds = [
    ...new Set([
      ...(config.sourceScope?.sourceIds ?? []),
      ...(parsed.sourceIds ?? [])
    ])
  ];
  const effectiveLimit = Math.min(parsed.limit, config.maxPassages);
  const lexicalResults = await lexicalSearch(
    parsed.projectId,
    query,
    effectiveLimit,
    scopedIds.length ? scopedIds : undefined
  );

  let results = lexicalResults;
  if (query) {
    const embeddedCount = db.prepare(`
      select count(*) as count from passages
      where project_id = ? and embedding_json is not null and embedding_json != '[]'
    `).get(parsed.projectId) as { count: number };

    if (Number(embeddedCount.count) === 0) {
      enqueueJob(parsed.projectId, "embed_project", { limit: 50 });
    }

    const vectorHits = await vectorSearchPassages(
      parsed.projectId,
      query,
      effectiveLimit,
      config.embeddingProvider || embeddingRegistry.activeProvider.id
    );

    const scopedVectorHits = scopedIds.length
      ? vectorHits.filter((hit) => scopedIds.includes(hit.sourceId))
      : vectorHits;

    if (scopedVectorHits.length > 0) {
      const vectorResults: SearchResult[] = scopedVectorHits.map((hit) => ({
        passageId: hit.passageId,
        documentId: hit.documentId,
        sourceId: hit.sourceId,
        title: hit.title,
        content: hit.content,
        score: hit.score,
        reason: "vector"
      }));
      results = mergeSearchResults(lexicalResults, vectorResults, config, effectiveLimit);
    }
  }

  if (config.minScore > 0) {
    results = results.filter((result) => result.score >= config.minScore);
  }
  results = applySourceQualityPolicy(parsed.projectId, results, {
    includeExcludedSources: parsed.includeExcludedSources,
    trustFilter: parsed.trustFilter,
    qualityWeight: config.qualityWeight
  }).slice(0, effectiveLimit);

  const auditId = id("raudit");
  const timestamp = nowIso();
  db.prepare(`
    insert into retrieval_audits (id, project_id, query, source_scope_json, retrieval_config_json, retrieved_passages_json, provider_json, reason, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    auditId,
    parsed.projectId,
    query || "(broad)",
    json({ sourceIds: scopedIds }),
    json(config),
    json(results.map((r) => ({ passageId: r.passageId, score: r.score, reason: r.reason }))),
    json({ provider: embeddingRegistry.activeProvider.id, mode: "hybrid_search" }),
    "hybrid_search",
    timestamp
  );

  return results;
}

export async function passagesForSources(projectId: string, sourceIds: string[]): Promise<Passage[]> {
  const db = getDb();
  if (sourceIds.length === 0) {
    return db.prepare("select * from passages where project_id = ?").all(projectId).map((r) => rowPassage(r as Row));
  }
  const placeholders = sourceIds.map(() => "?").join(",");
  return db.prepare(`select * from passages where project_id = ? and source_id in (${placeholders})`).all(projectId, ...sourceIds).map((r) => rowPassage(r as Row));
}

export async function chatSources(input: unknown) {
  const parsed = chatSourcesSchema.parse(input);
  const style = (parsed.chatStyle || "default") as ChatStyle;
  const length = (parsed.responseLength || "default") as ResponseLength;
  const config = getRetrievalConfig(parsed.projectId);
  const question = parsed.question?.trim() || parsed.customInstruction?.trim() || "Summarize the key points";

  let searchResults: SearchResult[] = [];
  if (parsed.sourceIds?.length) {
    const scopedPassages = await passagesForSources(parsed.projectId, parsed.sourceIds);
    searchResults = scopedPassages.map((passage, index) => ({
      passageId: passage.id,
      documentId: passage.documentId,
      sourceId: passage.sourceId,
      title: passage.heading || `Source passage ${index + 1}`,
      content: passage.content,
      score: 1,
      reason: "hybrid" as const
    }));
    searchResults = applySourceQualityPolicy(parsed.projectId, searchResults, {
      includeExcludedSources: parsed.includeExcludedSources,
      qualityWeight: config.qualityWeight
    });
  } else {
    searchResults = await hybridSearch({
      projectId: parsed.projectId,
      query: question,
      limit: config.maxPassages,
      includeExcludedSources: parsed.includeExcludedSources
    });
  }

  if (searchResults.length === 0) {
    const grounding: GroundingReport = {
      isGrounded: false,
      totalCitations: 0,
      invalidCitations: [],
      unsupportedClaims: [],
      score: 0,
      warnings: ["answer_no_evidence"]
    };
    return {
      answer: "**No evidence found** in your project sources for this question. Add sources via Search or Quick Add URL, then try again.",
      grounding,
      messageId: id("msg"),
      related: [] as SearchResult[]
    };
  }

  const sourceRefs = searchResults.map((result, index) => {
    const quality = result.sourceQuality;
    const qualityLine = quality
      ? `Source appraisal: ${quality.usability}; stage ${quality.publicationStage}; retraction ${quality.retractionStatus}; risk of bias ${quality.riskOfBias}.`
      : "Source appraisal: unavailable; treat as unverified.";
    return `[S${index + 1}] ${result.title}\n${qualityLine}\n${result.content.slice(0, 900)}`;
  }).join("\n\n");
  const depthInstruction = depthInstructionForMode(parsed.depthMode);
  const prompt = `You are a careful research assistant. Answer using ONLY the numbered passages below.
Cite evidence inline as [S1], [S2], etc. Be ${style} and ${length}. Adapt explanation depth: ${depthInstruction}.
If the passages do not contain enough evidence, say so explicitly.
Question: ${question}

Passages:
${sourceRefs}

Return markdown with inline citations.`;

  const control = resolveEgressControl(parsed.egress);
  const decision = makeEgressDecision(
    getProject(parsed.projectId),
    "gemini",
    "generation.gemini.source_chat.v1",
    "generativelanguage.googleapis.com",
    [...new Set(searchResults.map((result) => result.sourceId))],
    searchResults.map((result) => result.passageId),
    approximateBytesForPrompt([prompt])
  );
  const providerAllowed = canUseProviderEgress(decision, control);
  const generatedAnswer = providerAllowed
    ? await callGemini(
        prepareTextForEgress(prompt, control),
        { temperature: 0.2, maxOutputTokens: 1200 },
        { allowed: true }
      )
    : null;
  const answer = generatedAnswer || buildFallbackAnswer(question, searchResults);

  const groundingHeuristic = validateGrounding(answer, searchResults);
  const semanticGrounding = providerAllowed
    ? await verifyGroundingEntailment(answer, searchResults, {
        llmVerify: async (verificationPrompt) => callGemini(
          prepareTextForEgress(verificationPrompt, control),
          { temperature: 0, maxOutputTokens: 12 },
          { allowed: true }
        ),
        maximumClaims: 12
      })
    : null;
  const groundingReport = semanticGrounding
    ? {
        ...semanticGrounding,
        warnings: [...(semanticGrounding.warnings ?? []), "semantic_verification_same_provider_not_independent"]
      }
    : {
        ...groundingHeuristic,
        isGrounded: false,
        warnings: [...(groundingHeuristic.warnings ?? []), "semantic_verification_not_run"]
      };
  const missingCitations = config.requireCitations !== false && groundingReport.totalCitations === 0;
  const grounding: GroundingReport = {
    ...groundingReport,
    isGrounded: missingCitations ? false : groundingReport.isGrounded,
    warnings: [
      ...(groundingReport.score < 0.5 ? ["low_grounding"] : []),
      ...(!providerAllowed ? ["provider_egress_blocked"] : []),
      ...(missingCitations ? ["citations_required"] : []),
      ...(groundingReport.warnings ?? []),
      ...(!groundingReport.isGrounded && groundingReport.unsupportedClaims.length
        ? ["unsupported_claims"]
        : [])
    ]
  };

  let finalAnswer = answer;
  if (missingCitations && !generatedAnswer) {
    finalAnswer = `${answer}\n\n_Note: Citations are required for this project; claims above are labeled with [S#] where support exists._`;
  }
  if (!grounding.isGrounded && grounding.unsupportedClaims.length > 0 && config.requireCitations !== false) {
    finalAnswer = [
      finalAnswer,
      "",
      "**Grounding warning:** Some claims lack sufficient overlap with retrieved passages. Treat unsupported sentences as unverified."
    ].join("\n");
  }

  const db = getDb();
  const auditId = id("raudit");
  const timestamp = nowIso();
  db.prepare(`
    insert into retrieval_audits (id, project_id, query, source_scope_json, retrieval_config_json, retrieved_passages_json, provider_json, reason, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    auditId,
    parsed.projectId,
    question,
    json({ sourceIds: parsed.sourceIds ?? [] }),
    json(config),
    json(searchResults.map((r) => ({ passageId: r.passageId, score: r.score, reason: r.reason }))),
    json({
      mode: "chat_sources",
      groundingScore: grounding.score,
      requestedProvider: "gemini",
      actualProvider: generatedAnswer ? "gemini" : "local-fallback",
      egressBlocked: !providerAllowed,
      egressReason: providerEgressDenialReason(decision, control)
    }),
    "chat_sources",
    timestamp
  );

  return {
    answer: finalAnswer,
    grounding,
    messageId: id("msg"),
    related: searchResults
  };
}

function buildFallbackAnswer(question: string, passages: SearchResult[]) {
  const bullets = passages.slice(0, 5).map((passage, index) => `- [S${index + 1}] ${passage.content.slice(0, 220)}…`);
  return `## Grounded summary (local fallback)\n\n**Question:** ${question}\n\n${bullets.join("\n")}\n\n_Set GEMINI_API_KEY for full synthesis._`;
}

export async function explainSelection(input: unknown) {
  const parsed = explainSelectionSchema.parse(input);
  const level = (parsed as { level?: string }).level || parsed.depthMode || "student";
  const depthInstruction = depthInstructionForMode(level);

  const text = (parsed as { selectedText?: string }).selectedText || parsed.text || "";
  const context = (parsed as { context?: string }).context || "";

  const prompt = `Explain the following selection at ${depthInstruction} depth.
Focus on accurate, grounded explanation. Use analogies where they help understanding.
If context or passages are provided, ground the explanation in them and cite.
Selection: ${text}
${context ? `Context: ${context}` : ""}

Return clear markdown explanation. For deeper levels include limitations or open questions.`;

  const control = resolveEgressControl(parsed.egress);
  const decision = makeEgressDecision(
    getProject(parsed.projectId),
    "gemini",
    "generation.gemini.selection_explain.v1",
    "generativelanguage.googleapis.com",
    [],
    [],
    approximateBytesForPrompt([prompt])
  );
  const allowed = canUseProviderEgress(decision, control);
  const explanation = (allowed
    ? await callGemini(
        prepareTextForEgress(prompt, control),
        { temperature: 0.3, maxOutputTokens: 800 },
        { allowed: true }
      )
    : null) || `## Local explanation\n\n${text}\n\nExternal synthesis was not used${providerEgressDenialReason(decision, control) ? `: ${providerEgressDenialReason(decision, control)}` : "."}`;

  return { explanation, provider: allowed ? "gemini_or_local_fallback" : "local-fallback" };
}

export async function defineTerm(input: { text?: string; context?: string }) {
  const text = input.text || "";
  const prompt = `Provide a precise, helpful definition of the term or phrase below. Include etymology or related concepts only if they aid understanding. Keep it concise but complete.
Term: ${text}
${input.context ? `In context: ${input.context}` : ""}`;
  const definition = await callGemini?.(prompt, { temperature: 0.2, maxOutputTokens: 400 }) || "LLM unavailable.";
  return { definition };
}

export async function humanizeText(input: { text?: string }) {
  const text = input.text || "";
  const prompt = `Rewrite the following text to sound natural, clear, and human — like a thoughtful expert explaining to a colleague. Improve flow, remove awkward phrasing, keep meaning and any technical accuracy intact.
Text: ${text}`;
  const rewrittenText = await callGemini?.(prompt, { temperature: 0.4, maxOutputTokens: 600 }) || text;
  return { rewrittenText };
}

export async function detectAiText(input: { text?: string }) {
  const text = input.text || "";
  const prompt = `Analyze the following text and estimate the probability it was generated by AI (0.0 to 1.0). Provide 1-3 short reasons for your assessment. Be conservative and evidence-based.
Text: ${text.slice(0, 3000)}`;
  const raw = await callGemini?.(prompt, { temperature: 0.1, maxOutputTokens: 300 }) || "Probability: 0.5\nReasons: Analysis unavailable (no LLM key).";
  const probMatch = raw.match(/(\d+\.?\d*)/);
  const probability = probMatch ? Math.min(1, Math.max(0, parseFloat(probMatch[1]))) : 0.5;
  return { probability, reasons: raw };
}

export function getRetrievalConfig(projectId: string): RetrievalConfig {
  const db = getDb();
  const row = db.prepare("select config_json from retrieval_configs where project_id = ?").get(projectId) as { config_json: string } | undefined;
  const defaultConfig: RetrievalConfig = {
    maxPassages: 12,
    lexicalWeight: 0.4,
    vectorWeight: 0.6,
    recencyWeight: 0,
    qualityWeight: 0,
    minScore: 0,
    sourceScope: {},
    requireCitations: true,
    embeddingModel: embeddingRegistry.activeProvider.id,
    embeddingProvider: embeddingRegistry.activeProvider.id
  };
  if (!row) return defaultConfig;
  return { ...defaultConfig, ...parseJson(row.config_json, defaultConfig) };
}

export function updateRetrievalConfig(projectId: string, config: Partial<RetrievalConfig>) {
  const current = getRetrievalConfig(projectId);
  const updated = { ...current, ...config };
  if (updated.embeddingProvider) {
    try {
      embeddingRegistry.setActiveProvider(updated.embeddingProvider);
    } catch {
      // keep current provider if invalid
    }
  }
  getDb().prepare("insert into retrieval_configs (project_id, config_json, updated_at, created_at) values (?, ?, ?, ?) on conflict(project_id) do update set config_json = ?, updated_at = ?")
    .run(projectId, json(updated), nowIso(), nowIso(), json(updated), nowIso());
  return updated;
}

export function listRetrievalAudits(projectId: string): RetrievalAuditRecord[] {
  return getDb().prepare("select * from retrieval_audits where project_id = ? order by created_at desc limit 100").all(projectId).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      id: String(r.id),
      projectId: String(r.project_id),
      query: String(r.query),
      reason: String(r.reason),
      retrievalConfig: parseJson(String(r.retrieval_config_json), getRetrievalConfig(projectId)),
      retrievedPassages: parseJson(String(r.retrieved_passages_json), []),
      provider: parseJson(String(r.provider_json), {}),
      sourceScope: parseJson(String(r.source_scope_json), {}),
      createdAt: String(r.created_at)
    };
  });
}

import { getDb, json, nowIso, parseJson } from "../db/index";
import { SearchResult } from "../../shared/types";
import { id, Row } from "./common";
import { hybridSearch, passagesForSources } from "./retrieval";
import { cosineSimilarity } from "./embeddings";
import { callGemini } from "./providers";
import { callCognition, cognitionRegistry } from "./cognition";
import { validateGrounding, verifyGroundingEntailment } from "../grounding";
import { recordActivity } from "./activity";
import { getResearchCards } from "../researchCards";
import { resolveFrameworkDirectives, listSynthesisFrameworks } from "./synthesisFrameworks";
import { insightSynthesisSchema } from "../../shared/contracts";
import { depthInstructionForMode } from "./pedagogy";
import { persistInsightReport } from "./insightPersistence";
import { getProject } from "./projects";
import {
  approximateBytesForPrompt,
  canUseProviderEgress,
  makeEgressDecision,
  prepareTextForEgress,
  resolveEgressControl
} from "./egress";

export type InsightMode = "standard" | "serendipity" | "breakthrough";

export interface InsightConnection {
  fromRef: string;
  toRef: string;
  bridge: string;
  novelty: "incremental" | "surprising" | "breakthrough";
}

export interface InsightHypothesis {
  statement: string;
  supportingRefs: string[];
  contraryRefs: string[];
  falsificationTest?: string;
  novelty: "incremental" | "surprising" | "breakthrough";
}

export interface InsightReport {
  id: string;
  projectId: string;
  prompt: string;
  mode: InsightMode;
  frameworks: string[];
  connections: InsightConnection[];
  tensions: Array<{ claimA: string; claimB: string; refs: string[]; resolution?: string }>;
  hypotheses: InsightHypothesis[];
  synthesisMarkdown: string;
  groundingScore: number;
  groundingWarnings: string[];
  groundingDetails: {
    totalCitations: number;
    invalidCitations: number[];
    unsupportedClaims: Array<{ claim: string; citationIndex: number }>;
  };
  passages: SearchResult[];
  /** Server-observed identity of the completion that produced synthesisMarkdown. */
  generationIdentity?: {
    executionBoundaryId: string;
    providerId: string;
    modelId: string;
    mode: "cognition" | "deterministic_fallback";
  };
  createdAt: string;
}

export { listSynthesisFrameworks };

function parseEmbedding(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number) : [];
  } catch {
    return [];
  }
}

function passageToSearchResult(row: Row, title: string, score: number, reason: SearchResult["reason"]): SearchResult {
  const r = row as Record<string, unknown>;
  return {
    passageId: String(r.id),
    documentId: String(r.document_id),
    sourceId: String(r.source_id),
    title: String(r.heading || title || "Passage"),
    content: String(r.content),
    score,
    reason
  };
}

export async function selectDiversePassages(
  projectId: string,
  query: string,
  limit: number,
  mode: InsightMode,
  sourceIds?: string[]
): Promise<SearchResult[]> {
  const db = getDb();
  const perSourceCap = mode === "breakthrough" ? 2 : 3;

  let pool: SearchResult[] = [];
  if (sourceIds?.length) {
    const passages = await passagesForSources(projectId, sourceIds);
    pool = passages.map((passage, index) => ({
      passageId: passage.id,
      documentId: passage.documentId,
      sourceId: passage.sourceId,
      title: passage.heading || `Passage ${index + 1}`,
      content: passage.content,
      score: 1,
      reason: "hybrid"
    }));
  } else if (query.trim()) {
    pool = await hybridSearch({ projectId, query: query.trim().slice(0, 500), limit: Math.min(Math.max(limit * 3, 24), 50) });
  } else {
    const rows = db.prepare("select p.*, d.title as doc_title from passages p left join documents d on d.id = p.document_id where p.project_id = ? order by p.ordinal asc limit ?")
      .all(projectId, Math.max(limit * 3, 30)) as Row[];
    pool = rows.map((row, index) => passageToSearchResult(row, String((row as Record<string, unknown>).doc_title || ""), 1 - index * 0.01, "lexical"));
  }

  const bySource = new Map<string, SearchResult[]>();
  for (const item of pool) {
    const list = bySource.get(item.sourceId) || [];
    if (list.length < perSourceCap) list.push(item);
    bySource.set(item.sourceId, list);
  }

  const diverse: SearchResult[] = [];
  const sources = [...bySource.keys()];
  let round = 0;
  while (diverse.length < limit && sources.length > 0) {
    for (const sourceId of sources) {
      const list = bySource.get(sourceId) || [];
      const pick = list[round];
      if (pick && !diverse.some((item) => item.passageId === pick.passageId)) {
        diverse.push(pick);
      }
      if (diverse.length >= limit) break;
    }
    round += 1;
    if (round > perSourceCap) break;
  }

  if (mode === "standard" || diverse.length >= limit) {
    return diverse.slice(0, limit);
  }

  const rows = db.prepare(`
    select p.*, d.title as doc_title, p.embedding_json
    from passages p
    left join documents d on d.id = p.document_id
    where p.project_id = ?
    order by p.ordinal asc
    limit 120
  `).all(projectId) as Row[];

  const embedded = rows
    .map((row) => ({
      row,
      embedding: parseEmbedding(String((row as Record<string, unknown>).embedding_json || ""))
    }))
    .filter((item) => item.embedding.length > 0);

  const anchor = diverse[0] || (embedded[0] ? passageToSearchResult(embedded[0].row, "", 1, "vector") : null);
  const anchorEmbed = embedded.find((item) => String((item.row as Record<string, unknown>).id) === anchor?.passageId)?.embedding || embedded[0]?.embedding;

  if (anchorEmbed?.length) {
    const distant = embedded
      .map((item) => ({
        row: item.row,
        similarity: cosineSimilarity(anchorEmbed, item.embedding)
      }))
      .filter((item) => String((item.row as Record<string, unknown>).id) !== anchor?.passageId)
      .sort((a, b) => a.similarity - b.similarity);

    const distantPick = mode === "breakthrough" ? 0.35 : 0.5;
    for (const item of distant.slice(0, Math.ceil(limit * distantPick))) {
      const result = passageToSearchResult(
        item.row,
        String((item.row as Record<string, unknown>).doc_title || ""),
        1 - item.similarity,
        "vector"
      );
      if (!diverse.some((existing) => existing.passageId === result.passageId)) {
        diverse.push(result);
      }
    }
  }

  return diverse.slice(0, limit);
}

export async function selectDiversePassagesAcrossProjects(
  primaryProjectId: string,
  additionalProjectIds: string[],
  query: string,
  limit: number,
  mode: InsightMode,
  sourceIds?: string[]
): Promise<SearchResult[]> {
  const projectIds = [primaryProjectId, ...additionalProjectIds.filter((id) => id !== primaryProjectId)];
  const perProject = Math.max(2, Math.ceil(limit / projectIds.length));
  const merged: SearchResult[] = [];
  const seen = new Set<string>();

  for (const projectId of projectIds) {
    const chunk = await selectDiversePassages(
      projectId,
      query,
      perProject,
      mode,
      projectId === primaryProjectId ? sourceIds : undefined
    );
    for (const passage of chunk) {
      if (seen.has(passage.passageId)) continue;
      seen.add(passage.passageId);
      merged.push(passage);
    }
  }

  return merged.slice(0, limit);
}

function buildInsightPrompt(
  prompt: string,
  mode: InsightMode,
  frameworks: ReturnType<typeof resolveFrameworkDirectives>,
  passages: SearchResult[],
  depthMode?: string
): string {
  const sourceBlock = passages.map((passage, index) => `[S${index + 1}] (${passage.title})\n${passage.content.slice(0, 900)}`).join("\n\n");
  const frameworkBlock = frameworks.map((framework) => `### ${framework.name}\n${framework.promptDirective}\nSections: ${framework.outputSections.join(", ")}`).join("\n\n");

  const modeDirective = {
    standard: "Produce rigorous, well-cited synthesis. Prioritize clarity and completeness.",
    serendipity: "Prioritize NON-OBVIOUS connections between distant ideas. Surprise the reader with bridges they would not have searched for — but every bridge must cite [S#].",
    breakthrough: "Your north star is BREAKTHROUGH INSIGHT: hypotheses that could change how a field thinks, built from combining distant sources. Rank ideas by novelty × evidence strength. Label speculation. Include falsification tests."
  }[mode];

  return [
    "You are an elite research synthesis engine — part librarian, part logician, part creative theorist.",
    "RULES: Use ONLY the numbered passages below. Cite inline as [S1], [S2], etc.",
    "Never fabricate sources. Mark uncertainty. Separate evidence from inference.",
    "",
    `USER PROMPT: ${prompt}`,
    `MODE: ${mode.toUpperCase()} — ${modeDirective}`,
    depthMode ? `AUDIENCE DEPTH: ${depthInstructionForMode(depthMode)}` : "",
    "",
    "THINKING FRAMEWORKS TO APPLY:",
    frameworkBlock,
    "",
    "OUTPUT FORMAT (Markdown):",
    "1. Executive Insight Brief (3-5 sentences — the single most important takeaway)",
    "2. Framework Traces (one subsection per framework with its required sections)",
    "3. Cross-Domain Bridges (bullet list: connection, why it matters, [S#] refs)",
    "4. Tensions & Contradictions (pairs of claims, evidence on each side)",
    "5. Breakthrough Hypotheses (numbered; each with evidence web, falsification test, novelty tag: incremental|surprising|breakthrough)",
    "6. What Would Change If True (field-level implications)",
    "7. Evidence Gaps (what is missing to confirm or kill the best hypotheses)",
    "",
    "PASSAGES:",
    sourceBlock
  ].join("\n");
}

export function extractHypotheses(markdown: string): InsightHypothesis[] {
  const byHeading = markdown.split(/#{1,3}\s*(?:5\.?\s*)?Breakthrough Hypotheses/i);
  const byNumber = markdown.split(/(?:^|\n)\s*5\.?\s*Breakthrough Hypotheses\s*(?:\n|$)/i);
  const raw = (byHeading.length > 1 ? byHeading[1] : byNumber.length > 1 ? byNumber[1] : "") || "";
  const section = raw.split(/#{1,3}\s*(?:6\.|Evidence Gaps)/i)[0] || "";
  const blocks = section.split(/\n(?=\d+\.|\-)/).filter((block) => block.trim().length > 20);
  return blocks.slice(0, 6).map((block) => {
    const refs = [...block.matchAll(/\[S(\d+)\]/g)].map((match) => `S${match[1]}`);
    const novelty = /breakthrough/i.test(block) ? "breakthrough" as const : /surprising/i.test(block) ? "surprising" as const : "incremental" as const;
    const falsMatch = block.match(/falsif[^:]*:\s*(.+)/i);
    return {
      statement: block.replace(/\[S\d+\]/g, "").trim().slice(0, 400),
      supportingRefs: refs,
      contraryRefs: [],
      falsificationTest: falsMatch?.[1]?.trim(),
      novelty
    };
  });
}

function extractConnections(markdown: string): InsightConnection[] {
  const section = markdown.split(/#{1,3}\s*3\.?\s*Cross-Domain Bridges/i)[1]?.split(/#{1,3}\s*4\./i)[0] || "";
  const lines = section.split("\n").filter((line) => line.trim().startsWith("-") || line.trim().startsWith("*"));
  return lines.slice(0, 8).map((line) => {
    const refs = [...line.matchAll(/\[S(\d+)\]/g)].map((match) => `S${match[1]}`);
    const novelty = /breakthrough/i.test(line) ? "breakthrough" as const : /surprising/i.test(line) ? "surprising" as const : "incremental" as const;
    return {
      fromRef: refs[0] || "S1",
      toRef: refs[1] || refs[0] || "S2",
      bridge: line.replace(/^[-*]\s*/, "").trim(),
      novelty
    };
  });
}

function extractTensions(markdown: string): InsightReport["tensions"] {
  const section = markdown.split(/#{1,3}\s*4\.?\s*Tensions/i)[1]?.split(/#{1,3}\s*5\./i)[0] || "";
  const lines = section.split("\n").filter((line) => line.trim().length > 10);
  return lines.slice(0, 6).map((line) => {
    const refs = [...line.matchAll(/\[S(\d+)\]/g)].map((match) => `S${match[1]}`);
    const parts = line.split(/vs\.?|versus|—/i);
    return {
      claimA: (parts[0] || line).replace(/^[-*]\s*/, "").trim().slice(0, 200),
      claimB: (parts[1] || "").trim().slice(0, 200),
      refs
    };
  });
}

function buildFallbackInsight(prompt: string, mode: InsightMode, frameworks: string[], passages: SearchResult[]): string {
  const bridges = passages.slice(0, 4).map((passage, index) =>
    `- Bridge ${index + 1}: [S${index + 1}] "${passage.title}" connects to the research question via: ${passage.content.slice(0, 120)}…`
  ).join("\n");
  return [
    "## Executive Insight Brief",
    `Local synthesis (${mode}) for: **${prompt}** across ${passages.length} diverse passages using frameworks: ${frameworks.join(", ")}.`,
    "",
    "## Cross-Domain Bridges",
    bridges,
    "",
    "## Breakthrough Hypotheses",
    "1. **Hypothesis (surprising):** Combining distant passages [S1] and [S2] may reveal a shared structural pattern — verify with additional primary sources. Falsification: find a passage in the same domain that breaks the pattern.",
    "",
    "## Evidence Gaps",
    "_Set GEMINI_API_KEY for full breakthrough-grade synthesis._"
  ].join("\n");
}

export async function runInsightSynthesis(input: unknown): Promise<InsightReport> {
  const parsed = insightSynthesisSchema.parse(input);
  const mode = (parsed.mode || "breakthrough") as InsightMode;
  const frameworks = resolveFrameworkDirectives(parsed.frameworkIds || []);
  const limit = parsed.maxPassages || (mode === "breakthrough" ? 18 : 14);
  const crossProjectIds = parsed.crossProjectIds ?? [];

  const passages = crossProjectIds.length > 0
    ? await selectDiversePassagesAcrossProjects(
        parsed.projectId,
        crossProjectIds,
        parsed.prompt,
        limit,
        mode,
        parsed.sourceIds
      )
    : await selectDiversePassages(
        parsed.projectId,
        parsed.prompt,
        limit,
        mode,
        parsed.sourceIds
      );

  if (passages.length === 0) {
    throw new Error("No evidence in project sources. Ingest diverse sources across domains before running insight synthesis.");
  }

  const cards = getResearchCards(parsed.projectId);
  const prompt = buildInsightPrompt(parsed.prompt, mode, frameworks, passages, parsed.depthMode);
  const control = resolveEgressControl(parsed.egress);
  const decision = makeEgressDecision(
    getProject(parsed.projectId),
    "gemini",
    "generation.gemini.artifact_builder.v1",
    "generativelanguage.googleapis.com",
    [...new Set(passages.map((passage) => passage.sourceId))],
    passages.map((passage) => passage.passageId),
    approximateBytesForPrompt([prompt]),
    control
  );
  const allowed = canUseProviderEgress(decision, control);
  const reportId = id("ins");
  const generation = allowed
    ? await callCognition(
        prepareTextForEgress(prompt, control),
        { temperature: mode === "breakthrough" ? 0.45 : 0.32, maxOutputTokens: 2800 },
        { allowed: true, remoteAllowed: decision.externalAllowed, externalRedaction: control.redaction }
      )
    : null;
  const markdown = generation?.text
    || buildFallbackInsight(parsed.prompt, mode, frameworks.map((framework) => framework.id), passages);

  const groundingHeuristic = validateGrounding(markdown, passages);
  const semanticGrounding = allowed
    ? await verifyGroundingEntailment(markdown, passages, {
      llmVerify: async (verificationPrompt) => callGemini(
          prepareTextForEgress(verificationPrompt, control),
          { temperature: 0, maxOutputTokens: 12 },
          { allowed: true, remoteAllowed: false, externalRedaction: control.redaction }
        ),
      maximumClaims: 16
    })
    : null;
  const grounding = semanticGrounding
    ? {
      ...semanticGrounding,
      warnings: [...(semanticGrounding.warnings ?? []), "semantic_verification_same_provider_not_independent"]
    }
    : {
      ...groundingHeuristic,
      isGrounded: false,
      warnings: [...(groundingHeuristic.warnings ?? []), "semantic_verification_not_run"]
    };
  const timestamp = nowIso();

  const report: InsightReport = {
    id: reportId,
    projectId: parsed.projectId,
    prompt: parsed.prompt,
    mode,
    frameworks: frameworks.map((framework) => framework.id),
    connections: extractConnections(markdown),
    tensions: extractTensions(markdown),
    hypotheses: extractHypotheses(markdown),
    synthesisMarkdown: markdown,
    groundingScore: grounding.score,
    groundingWarnings: [
      ...(grounding.score < 0.5 ? ["low_grounding"] : []),
      ...(grounding.totalCitations === 0 ? ["no_citations"] : []),
      ...grounding.unsupportedClaims.slice(0, 3).map((claim) => `unsupported: ${claim.claim.slice(0, 80)}`),
      ...(grounding.warnings ?? [])
    ],
    groundingDetails: {
      totalCitations: grounding.totalCitations,
      invalidCitations: grounding.invalidCitations,
      unsupportedClaims: grounding.unsupportedClaims
    },
    passages,
    generationIdentity: generation
      ? {
        executionBoundaryId: `insight:${reportId}`,
        providerId: generation.provider,
        modelId: generation.model,
        mode: "cognition"
      }
      : {
        executionBoundaryId: `insight:${reportId}`,
        providerId: "scholar-local",
        modelId: "deterministic-insight-fallback@1.0.0",
        mode: "deterministic_fallback"
      },
    createdAt: timestamp
  };

  recordActivity(
    parsed.projectId,
    "insight_synthesis",
    `Insight synthesis (${mode}): ${parsed.prompt.slice(0, 120)}`,
    "insight",
    reportId
  );

  getDb().prepare(`
    insert into retrieval_audits (id, project_id, query, source_scope_json, retrieval_config_json, retrieved_passages_json, provider_json, reason, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id("raudit"),
    parsed.projectId,
    parsed.prompt,
    json({ mode, frameworks: report.frameworks, sourceIds: parsed.sourceIds ?? [] }),
    json({ insight: true }),
    json(passages.map((passage) => ({ passageId: passage.passageId, score: passage.score, sourceId: passage.sourceId }))),
    json({
      reportId,
      groundingScore: report.groundingScore,
      cardSetVersion: cards.cardSetVersion,
      generationIdentity: report.generationIdentity,
      requestedProviderId: cognitionRegistry.activeProvider.id
    }),
    `insight_${mode}`,
    timestamp
  );

  persistInsightReport(report, crossProjectIds);

  return report;
}

export function listInsightHistory(projectId: string, limit = 20) {
  const db = getDb();
  const rows = db.prepare(`
    select id, prompt, mode, frameworks_json, grounding_score, created_at
    from insight_reports
    where project_id = ?
    order by created_at desc
    limit ?
  `).all(projectId, limit) as Row[];

  if (rows.length > 0) {
    return rows.map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id),
        prompt: String(r.prompt),
        mode: String(r.mode),
        frameworks: parseJson(String(r.frameworks_json), []) as string[],
        groundingScore: Number(r.grounding_score || 0),
        createdAt: String(r.created_at)
      };
    });
  }

  const auditRows = db.prepare(`
    select id, query, reason, provider_json, created_at
    from retrieval_audits
    where project_id = ? and reason like 'insight_%'
    order by created_at desc
    limit ?
  `).all(projectId, limit) as Row[];

  return auditRows.map((row) => {
    const r = row as Record<string, unknown>;
    const provider = parseJson(String(r.provider_json), {}) as Record<string, unknown>;
    return {
      id: String(provider.reportId || r.id),
      prompt: String(r.query),
      mode: String(r.reason).replace("insight_", ""),
      frameworks: [] as string[],
      groundingScore: Number(provider.groundingScore || 0),
      createdAt: String(r.created_at)
    };
  });
}

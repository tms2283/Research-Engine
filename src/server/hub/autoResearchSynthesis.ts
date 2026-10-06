import type { AutoResearchOutlineNode } from "../../shared/types";
import type { CoverageLedgerSnapshot, QueryFamilyState } from "./coverageLedger";
import { callGemini } from "./providers";

export interface AutoResearchNodeResult {
  nodeId?: string;
  label?: string;
  action?: string;
  coverageScore?: number;
  summary?: string;
  findings?: string;
  linkedHits?: Array<Record<string, unknown>>;
  sourcesUsed?: string[];
  externalCandidateFindings?: Array<Record<string, unknown>>;
  newlyIngestedHits?: Array<Record<string, unknown>>;
  externalAcquisitionAttempts?: Array<Record<string, unknown>>;
  coverageLedger?: CoverageLedgerSnapshot;
  citationSnowballLimitations?: string[];
}

function confidenceLabel(score: number | undefined, action: string): string {
  if (action === "skip" && (score ?? 0) >= 0.7) return "High (library coverage)";
  if (action === "link" && (score ?? 0) >= 0.5) return "Medium (linked passages)";
  if (action === "gap_fill") return (score ?? 0) >= 0.4 ? "Medium (partial retrieval)" : "Low (sparse evidence)";
  return "Unknown";
}

function formatExcerptBlock(title: string, content: string, index: number, prefix: string): string {
  const excerpt = content.replace(/\s+/g, " ").trim().slice(0, 420);
  return `**[${prefix}${index}] ${title}**\n> ${excerpt}${content.length > 420 ? "…" : ""}`;
}

export function formatNodeFindingsDeterministic(result: AutoResearchNodeResult): string {
  const action = String(result.action || "gap_fill");
  const hits = Array.isArray(result.linkedHits) ? result.linkedHits : [];
  const lines: string[] = [];

  if (result.summary) lines.push(result.summary);
  lines.push(`*Confidence: ${confidenceLabel(result.coverageScore, action)}*`);

  if (hits.length > 0) {
    lines.push("");
    lines.push("**Evidence excerpts**");
    hits.slice(0, 5).forEach((hit, index) => {
      const title = String(hit.title || "Passage");
      const content = String(hit.content || hit.snippet || "");
      if (content) {
        lines.push(formatExcerptBlock(title, content, index + 1, action === "gap_fill" ? "G" : "L"));
      } else {
        lines.push(`- [${index + 1}] ${title}`);
      }
    });
  } else if (result.findings && !String(result.findings).includes("[G") && !String(result.findings).includes("[L")) {
    lines.push("");
    lines.push(String(result.findings));
  }

  const candidates = Array.isArray(result.externalCandidateFindings) ? result.externalCandidateFindings : [];
  const acquiredHits = Array.isArray(result.newlyIngestedHits) ? result.newlyIngestedHits : [];
  if (acquiredHits.length) {
    lines.push("", "**Newly acquired and ingested evidence excerpts**");
    acquiredHits.slice(0, 5).forEach((hit, index) => {
      const title = String(hit.title || "Acquired passage");
      const content = String(hit.content || "");
      if (content) lines.push(formatExcerptBlock(title, content, index + 1, "A"));
    });
  }
  if (candidates.length) {
    const hasAcquiredCandidate = candidates.some((candidate) => candidate.acquisitionStatus === "ingested");
    lines.push("", hasAcquiredCandidate
      ? "**External discovery candidate metadata (not evidence; see acquisition ledger)**"
      : "**External discovery candidates (not ingested; no passages were created)**");
    candidates.slice(0, 5).forEach((candidate) => {
      const uri = typeof candidate.uri === "string" && candidate.uri ? ` â€” ${candidate.uri}` : "";
      lines.push(`- ${String(candidate.title || "Untitled candidate")} Â· provider ${String(candidate.sourceProvider || "unknown")}${uri}`);
    });
  }

  if (action === "skip") {
    lines.push("");
    lines.push("_Existing library material met the coverage threshold — no new retrieval required._");
  }

  return lines.join("\n");
}

export async function synthesizeExecutiveSummary(
  topic: string,
  nodeResults: AutoResearchNodeResult[]
): Promise<string | null> {
  const digest = nodeResults.map((result) => {
    const action = String(result.action || "?");
    const label = String(result.label || result.nodeId || "Branch");
    const summary = String(result.summary || "").slice(0, 280);
    return `- ${label} (${action}): ${summary}`;
  }).join("\n");

  const prompt = `You are a senior research analyst. Write an executive summary (250-450 words) for an auto-research report on "${topic}".

Rules:
- Ground every claim in the branch digest below — no invented facts.
- Structure: (1) scope, (2) 3-5 key themes, (3) evidence strength assessment, (4) gaps and next steps.
- Use clear prose, not bullet spam. Cite branches inline like (stakeholders branch).
- If evidence is thin, say so explicitly.

Branch digest:
${digest.slice(0, 9000)}

Return markdown only (no code fences).`;

  return callGemini(prompt, { temperature: 0.35, maxOutputTokens: 900 });
}

export async function buildGoatAutoResearchReport(params: {
  topic: string;
  runId: string;
  timestamp: string;
  outline: AutoResearchOutlineNode[];
  nodeResults: AutoResearchNodeResult[];
}): Promise<{ content: string; provider: string; sourceCount: number }> {
  const { topic, runId, timestamp, outline, nodeResults } = params;
  const sourceIds = new Set<string>();

  const enrichedResults = nodeResults.map((result) => {
    const sources = Array.isArray(result.sourcesUsed)
      ? result.sourcesUsed.filter((item): item is string => typeof item === "string")
      : [];
    sources.forEach((id) => sourceIds.add(id));
    const findings = formatNodeFindingsDeterministic(result);
    return { ...result, findings };
  });

  const gaps = enrichedResults.filter((r) =>
    r.action === "gap_fill"
    && (!r.linkedHits || r.linkedHits.length === 0)
    && (!r.newlyIngestedHits || r.newlyIngestedHits.length === 0)
  );
  const skipped = enrichedResults.filter((r) => r.action === "skip");
  const linked = enrichedResults.filter((r) => r.action === "link");

  const executiveSummary = await synthesizeExecutiveSummary(topic, enrichedResults);
  const coverageLedger = enrichedResults.find((result) => result.coverageLedger)?.coverageLedger;
  const citationSnowballLimitations = enrichedResults.find((result) => result.citationSnowballLimitations)?.citationSnowballLimitations;
  const externalAcquisitionAttempts = enrichedResults.find((result) => result.externalAcquisitionAttempts)?.externalAcquisitionAttempts;

  const sections = enrichedResults.map((result) => [
    `### ${String(result.label || result.nodeId || "Branch")}`,
    `- **Action:** ${String(result.action || "gap_fill")}`,
    `- **Coverage:** ${typeof result.coverageScore === "number" ? `${Math.round(Number(result.coverageScore) * 100)}%` : "n/a"}`,
    `- **Confidence:** ${confidenceLabel(result.coverageScore, String(result.action || ""))}`,
    "",
    String(result.findings || "No findings recorded."),
    ""
  ].join("\n"));

  const manifest = enrichedResults.flatMap((result) => {
    const hits = [
      ...(Array.isArray(result.linkedHits) ? result.linkedHits : []),
      ...(Array.isArray(result.newlyIngestedHits) ? result.newlyIngestedHits : [])
    ];
    return hits.map((hit) => {
      const h = hit as Record<string, unknown>;
      return `- **${String(h.title || "Passage")}** · project \`${String(h.projectId || "")}\` · source \`${String(h.sourceId || "")}\``;
    });
  });

  const deterministicSummary = [
    `This report synthesizes **${enrichedResults.length}** research branches on **${topic}**.`,
    skipped.length ? `${skipped.length} branch(es) were covered by existing library material.` : "",
    linked.length ? `${linked.length} branch(es) linked cross-project passages.` : "",
    gaps.length ? `${gaps.length} branch(es) flagged evidence gaps — consider ingesting sources on those angles.` : ""
  ].filter(Boolean).join(" ");

  const content = [
    `# Auto Research Report: ${topic}`,
    "",
    `> Generated ${timestamp} · Run \`${runId}\` · ${sourceIds.size} source(s) referenced`,
    "",
    "## Executive Summary",
    executiveSummary || deterministicSummary,
    "",
    "## Research Coverage at a Glance",
    `- **Branches executed:** ${enrichedResults.length}`,
    `- **Library-satisfied (skip):** ${skipped.length}`,
    `- **Passage-linked:** ${linked.length}`,
    `- **Gap-fill searches:** ${enrichedResults.filter((r) => r.action === "gap_fill").length}`,
    `- **Evidence gaps:** ${gaps.length}`,
    "",
    "## Coverage Honesty",
    ...buildCoverageHonestySection({
      localHits: sourceIds.size,
      linkedBranches: linked.length,
      skippedBranches: skipped.length,
      gapBranches: gaps.length,
      gapFillBranches: enrichedResults.filter((r) => r.action === "gap_fill").length,
      coverageLedger,
      citationSnowballLimitations,
      externalAcquisitionAttempts
    }),
    "",
    "## Outline",
    ...outline.map((node, index) => `${index + 1}. **${node.label}** _(${node.category})_${node.note ? ` — ${node.note}` : ""}`),
    "",
    "## Findings by Branch",
    ...sections,
    "## Source Manifest",
    manifest.length ? manifest.join("\n") : "_No linked passages recorded._",
    "",
    "## Recommended Next Steps",
    gaps.length
      ? gaps.map((g) => `- Ingest or search for sources on: **${String(g.label || g.nodeId)}**`).join("\n")
      : "- Review linked passages in Reader and promote key claims to Evidence.",
    "- Run Insight Lab on distant passage pairs for breakthrough hypotheses.",
    "- Export bundle from Outputs when ready to publish.",
    ""
  ].join("\n");

  return {
    content,
    provider: executiveSummary ? "gemini+local" : "local-deterministic",
    sourceCount: sourceIds.size
  };
}

/** Tier A4 — honest search-process provenance for Auto Research reports. */
export function buildCoverageHonestySection(input: {
  localHits: number;
  linkedBranches: number;
  skippedBranches: number;
  gapBranches: number;
  gapFillBranches: number;
  coverageLedger?: CoverageLedgerSnapshot;
  citationSnowballLimitations?: string[];
  externalAcquisitionAttempts?: Array<Record<string, unknown>>;
}): string[] {
  const localSearched = input.localHits > 0 || input.skippedBranches > 0 || input.linkedBranches > 0 || input.gapFillBranches > 0;
  const lines = [
    "| Tier | Status | Detail |",
    "|---|---|---|",
    `| local | ${localSearched ? "searched" : "not attempted"} | ${input.localHits} source(s) referenced · ${input.skippedBranches} skip · ${input.linkedBranches} linked · ${input.gapFillBranches} gap-fill |`,
    "| academic | not attempted | Run locator / Auto Research with academic providers enabled to search this tier |",
    "| web | not attempted | Web discovery runs only when locator providers are configured and egress allows |",
    "| omnidl | not attempted | Hard-target capture via Acquisition Broker is opt-in from Search / Concierge |",
    "",
    `_Honesty note: ${input.gapBranches} branch(es) still lack evidence. This report does not claim complete internet coverage._`
  ];
  if (!input.coverageLedger) return lines;

  const stateLabel = (state: QueryFamilyState): string => state === "covered" ? "searched" : state;
  const ledger = input.coverageLedger;
  const reasons = ledger.assessment.decision.reasons.join(", ");
  const maximumAttempts = ledger.definition.maximumAttempts;
  const atomicBatchOverrunCount = maximumAttempts === undefined ? 0 : Math.max(0, ledger.attempts.length - maximumAttempts);
  lines.push(
    "",
    "**Coverage Ledger (external discovery process, not ingestion)**",
    "| Query family | State | Attempts |",
    "|---|---|---|",
    ...ledger.assessment.queryFamilies.map((family) =>
      `| ${family.label || family.queryFamilyId} | ${stateLabel(family.state)} | ${family.attemptCount} |`
    ),
    "",
    "| Provider attempt | Status | Query family | Result count |",
    "|---|---|---|---:|",
    ...ledger.attempts.map((attempt) =>
      `| ${attempt.provider} | ${attempt.status === "succeeded" ? "searched" : attempt.status} | ${attempt.queryFamilyId || "unassigned"} | ${attempt.resultCount} |`
    ),
    `- Provider attempts: ${ledger.attempts.length}; failed: ${ledger.assessment.gaps.failedAttemptIds.length}; inaccessible: ${ledger.assessment.gaps.inaccessibleAttemptIds.length}; unsearched query families: ${ledger.assessment.gaps.unsearchedQueryFamilyIds.length}.`,
    `- Provider-attempt budget: ${maximumAttempts ?? "not declared"}; atomic batch overrun: ${atomicBatchOverrunCount}. Each provider diagnostic is one ledger attempt.`,
    `- Citation snowball: ${ledger.assessment.citationSnowball.attemptCount} attempt(s), ${ledger.assessment.citationSnowball.successfulAttemptCount} successful, depth ${ledger.assessment.citationSnowball.maximumDepth}; missing directions: ${ledger.assessment.citationSnowball.missingDirections.join(", ") || "none"}.`,
    ...(input.citationSnowballLimitations?.map((limitation) => `- Citation snowball limitation: ${limitation}`) ?? []),
    `- Stopping reason: ${reasons}.`,
    "- Discovery results remain candidate metadata until a listed acquisition is ingested and re-retrieved as a local passage; candidate snippets and abstracts are never evidence excerpts.",
    "- No external universe is declared finite here, so this ledger makes no completeness or recall claim."
  );
  if (input.externalAcquisitionAttempts) {
    lines.push(
      "",
      "**External acquisition ledger**",
      "| Candidate | Provider | Status | Source | Document |",
      "|---|---|---|---|---|",
      ...input.externalAcquisitionAttempts.map((attempt) =>
        `| ${String(attempt.title || attempt.uri || "candidate")} | ${String(attempt.sourceProvider || "unknown")} | ${String(attempt.status || "unknown")} | ${String(attempt.sourceId || "none")} | ${String(attempt.documentId || "none")} |`
      ),
      `- Acquisition attempts: ${input.externalAcquisitionAttempts.length}; ingested: ${input.externalAcquisitionAttempts.filter((attempt) => attempt.status === "ingested").length}; failed/inaccessible/manual review: ${input.externalAcquisitionAttempts.filter((attempt) => attempt.status !== "ingested").length}.`,
      "- Only ingested, passage-backed retrieval results appear as evidence or in the source manifest; failed, inaccessible, and manual-review candidates remain non-citeable metadata."
    );
  }
  return lines;
}

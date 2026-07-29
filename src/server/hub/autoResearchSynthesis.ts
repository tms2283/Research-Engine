import type { AutoResearchOutlineNode } from "../../shared/types";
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

  const gaps = enrichedResults.filter((r) => r.action === "gap_fill" && (!r.linkedHits || r.linkedHits.length === 0));
  const skipped = enrichedResults.filter((r) => r.action === "skip");
  const linked = enrichedResults.filter((r) => r.action === "link");

  const executiveSummary = await synthesizeExecutiveSummary(topic, enrichedResults);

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
    const hits = Array.isArray(result.linkedHits) ? result.linkedHits : [];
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
      gapFillBranches: enrichedResults.filter((r) => r.action === "gap_fill").length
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
}): string[] {
  const localSearched = input.localHits > 0 || input.skippedBranches > 0 || input.linkedBranches > 0 || input.gapFillBranches > 0;
  return [
    "| Tier | Status | Detail |",
    "|---|---|---|",
    `| local | ${localSearched ? "searched" : "not attempted"} | ${input.localHits} source(s) referenced · ${input.skippedBranches} skip · ${input.linkedBranches} linked · ${input.gapFillBranches} gap-fill |`,
    "| academic | not attempted | Run locator / Auto Research with academic providers enabled to search this tier |",
    "| web | not attempted | Web discovery runs only when locator providers are configured and egress allows |",
    "| omnidl | not attempted | Hard-target capture via Acquisition Broker is opt-in from Search / Concierge |",
    "",
    `_Honesty note: ${input.gapBranches} branch(es) still lack evidence. This report does not claim complete internet coverage._`
  ];
}

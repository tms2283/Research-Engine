/**
 * Multi-pass protocol helpers for Thinking Methods Substrate.
 * Protocols compose prompt methods via insight synthesis; they do not invent a second LLM stack.
 */
import { runInsightSynthesis, type InsightReport } from "../insightEngine";
import { ADVERSARIAL_PACK_STEPS, BREAKTHROUGH_PROMPT_PACK, getMethodDescriptor } from "./methodRegistry";
import type { TopologyTargets } from "./topologyRunner";
import type { SearchResult } from "../../../shared/types";

export interface ProtocolPassResult {
  methodId: string;
  methodName: string;
  report: InsightReport;
}

function frameworkIdsForSteps(steps: readonly string[]): string[] {
  return steps.filter((stepId) => getMethodDescriptor(stepId)?.kind === "prompt");
}

export async function runPromptPack(input: {
  projectId: string;
  prompt: string;
  frameworkIds: string[];
  mode?: "standard" | "serendipity" | "breakthrough";
  sourceIds?: string[];
  crossProjectIds?: string[];
  maxPassages?: number;
  egress?: unknown;
}): Promise<InsightReport> {
  return runInsightSynthesis({
    projectId: input.projectId,
    prompt: input.prompt,
    mode: input.mode ?? "breakthrough",
    frameworkIds: input.frameworkIds,
    sourceIds: input.sourceIds,
    crossProjectIds: input.crossProjectIds,
    maxPassages: input.maxPassages,
    egress: input.egress
  });
}

/**
 * Creative breakthrough pack: serendipity → analogical bridge → breakthrough lens (single grounded synthesis).
 */
export async function runBreakthroughPromptPack(input: {
  projectId: string;
  prompt: string;
  topology: TopologyTargets;
  sourceIds?: string[];
  crossProjectIds?: string[];
  maxPassages?: number;
  egress?: unknown;
}): Promise<ProtocolPassResult> {
  const targetBlock =
    input.topology.structuralTargets.length > 0
      ? input.topology.structuralTargets
          .map(
            (target, index) =>
              `${index + 1}. Gap: "${target.labelA}" ↔ "${target.labelB}" (communities ${target.communityA}/${target.communityB}, bridgeScore=${target.bridgeScore.toFixed(3)}). ${target.rationale}`
          )
          .join("\n")
      : "No structural gaps detected — still hunt non-obvious bridges across distant passages.";

  const augmentedPrompt = [
    input.prompt.trim(),
    "",
    "## Structural targets (deterministic graph scan — prioritize bridging these)",
    targetBlock,
    "",
    "Follow the stacked frameworks. Every hypothesis must cite [S#] passages and include a falsification test."
  ].join("\n");

  const report = await runPromptPack({
    projectId: input.projectId,
    prompt: augmentedPrompt,
    frameworkIds: [...BREAKTHROUGH_PROMPT_PACK],
    mode: "breakthrough",
    sourceIds: input.sourceIds,
    crossProjectIds: input.crossProjectIds,
    maxPassages: input.maxPassages ?? 18,
    egress: input.egress
  });

  return {
    methodId: "breakthrough_prompt_pack",
    methodName: "Serendipity → Analogical Bridge → Breakthrough Lens",
    report
  };
}

/**
 * Adversarial pack: red_team then steel_man, focused on the top hypothesis from a prior report.
 */
export async function runAdversarialPack(input: {
  projectId: string;
  priorReport: InsightReport;
  sourceIds?: string[];
  crossProjectIds?: string[];
  maxPassages?: number;
  egress?: unknown;
}): Promise<ProtocolPassResult> {
  const top = input.priorReport.hypotheses[0];
  const focus = top
    ? `Primary hypothesis to attack then steel-man:\n"${top.statement}"\nFalsification hint: ${top.falsificationTest || "propose one"}\nSupporting refs: ${(top.supportingRefs || []).join(", ") || "none listed"}`
    : `No structured hypothesis was extracted. Red-team the dominant claims in:\n${input.priorReport.synthesisMarkdown.slice(0, 1200)}`;

  const adversarialPrompt = [
    "Adversarial protocol on the breakthrough synthesis below.",
    focus,
    "",
    "First act as red team (hostile, evidence-grounded). Then steel-man the strongest opposing view. Conclude with surviving claims only.",
    "",
    "## Prior synthesis (context)",
    input.priorReport.synthesisMarkdown.slice(0, 3500)
  ].join("\n");

  const report = await runPromptPack({
    projectId: input.projectId,
    prompt: adversarialPrompt,
    frameworkIds: frameworkIdsForSteps(ADVERSARIAL_PACK_STEPS),
    mode: "standard",
    sourceIds: input.sourceIds,
    crossProjectIds: input.crossProjectIds,
    maxPassages: input.maxPassages ?? 16,
    egress: input.egress
  });

  return {
    methodId: "adversarial_pack",
    methodName: "Red Team → Steel Man",
    report
  };
}

export function mergePassageEvidence(...reports: InsightReport[]): SearchResult[] {
  const byId = new Map<string, SearchResult>();
  for (const report of reports) {
    for (const passage of report.passages) {
      if (!byId.has(passage.passageId)) byId.set(passage.passageId, passage);
    }
  }
  return [...byId.values()];
}

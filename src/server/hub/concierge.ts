import { conciergeRequestSchema } from "../../shared/contracts";
import {
  ConciergeIntent,
  ConciergeStep,
  ConciergeTurn,
  CoverageReport,
  GroundingReport
} from "../../shared/types";
import { id } from "./common";
import { nowIso, getDb, json } from "../db/index";
import { chatSources } from "./retrieval";
import { generateAutoResearchOutline } from "./autoResearch";
import { runInsightSynthesis } from "./insightEngine";
import { cognitionRegistry } from "./cognition";
import { probeAcquisitionBroker } from "./acquisitionBroker";
import { attachConciergeTurnToLine } from "./researchLines";
import { getEpistemicObject } from "./epistemicObjects";

const NAVIGATE_VERB = /^(show me|show|open|go to|take me to|navigate to|bring up)\b/i;
const RESEARCH_VERB = /^(research|find everything|find all|go deep|deep dive|investigate|dig into|gather everything|collect everything)\b/i;
const COMPARE_SIGNAL = /\b(compare|compares? (to|with)|versus|vs\.?|difference between|contrast|better than|worse than)\b/i;

const SURFACE_KEYWORDS: Array<{ pattern: RegExp; surface: string; label: string }> = [
  { pattern: /\b(graph|network|constellation|map of)\b/i, surface: "graph", label: "Graph" },
  { pattern: /\b(auto.?research)\b/i, surface: "auto-research", label: "Auto Research" },
  { pattern: /\b(notes?|notebook)\b/i, surface: "notebook", label: "Notebook" },
  { pattern: /\b(read(er)?|document)\b/i, surface: "reader", label: "Reader" },
  { pattern: /\b(evidence|claims?)\b/i, surface: "evidence", label: "Evidence" },
  { pattern: /\b(insights?|synthesis|hypotheses)\b/i, surface: "insights", label: "Insights" },
  { pattern: /\b(outputs?|artifacts?|reports?)\b/i, surface: "outputs", label: "Outputs" },
  { pattern: /\b(learn(ing)?|flashcards?|study)\b/i, surface: "learning", label: "Learning" },
  { pattern: /\b(canvas)\b/i, surface: "canvas", label: "Canvas" },
  { pattern: /\b(settings?|providers?|keys?)\b/i, surface: "settings", label: "Settings" },
  { pattern: /\b(search|sources?|discover)\b/i, surface: "search", label: "Search" },
  { pattern: /\b(agents?)\b/i, surface: "agents", label: "Agents" }
];

export interface ConciergeClassification {
  intent: ConciergeIntent;
  /** Resolved for navigate intent only. */
  surface?: { surface: string; label: string };
  /** Topic with the leading imperative stripped, for research intent. */
  topic?: string;
}

export function classifyConciergeIntent(rawInput: string): ConciergeClassification {
  const input = rawInput.trim();

  if (NAVIGATE_VERB.test(input)) {
    const target = SURFACE_KEYWORDS.find((entry) => entry.pattern.test(input));
    // Navigation requires a resolvable surface noun; "Show me how X compares
    // to Y" has none and falls through to compare/explain below.
    if (target && !COMPARE_SIGNAL.test(input)) {
      return { intent: "navigate", surface: { surface: target.surface, label: target.label } };
    }
  }

  if (COMPARE_SIGNAL.test(input)) return { intent: "compare" };

  if (RESEARCH_VERB.test(input)) {
    const topic = input
      .replace(RESEARCH_VERB, "")
      .replace(/^\s*(on|about|into|regarding)\b/i, "")
      .trim();
    return { intent: "research", topic: topic || input };
  }

  return { intent: "explain" };
}

function baseCoverage(): CoverageReport {
  return {
    tiers: [
      { name: "local", searched: false, hits: 0 },
      { name: "academic", searched: false, hits: 0, note: "Run Auto Research to search academic tiers" },
      { name: "web", searched: false, hits: 0, note: "Run Auto Research or Search to query web providers" },
      { name: "omnidl", searched: false, hits: 0, note: "Not attempted — capture broker pending" }
    ],
    notAttempted: ["academic", "web", "omnidl"]
  };
}

function markTier(coverage: CoverageReport, name: "local" | "academic" | "web" | "omnidl", hits: number, note?: string) {
  const tier = coverage.tiers.find((t) => t.name === name);
  if (!tier) return;
  tier.searched = true;
  tier.hits = hits;
  if (note) tier.note = note;
  coverage.notAttempted = coverage.notAttempted.filter((n) => n !== name);
}

function activeCognitionProviderId(): string {
  return cognitionRegistry.activeProvider.id;
}

function descendChip(surface: string, label: string, scope?: Record<string, unknown>) {
  return { surface, label, scope };
}

const THIN_COVERAGE_THRESHOLD = 3;

export async function orchestrateConcierge(input: unknown): Promise<ConciergeTurn> {
  const parsed = conciergeRequestSchema.parse(input);
  let researchLineId = parsed.researchLineId;
  let epistemicObjectId = parsed.epistemicObjectId;

  if (epistemicObjectId) {
    const eo = getEpistemicObject(epistemicObjectId);
    if (eo.projectId !== parsed.projectId) {
      throw new Error("Epistemic object (Claim) does not belong to this project");
    }
    if (!researchLineId && eo.researchLineId) {
      researchLineId = eo.researchLineId;
    }
  }

  const turn = await runConciergeOrchestration(parsed);

  let lineDelta = turn.lineDelta;
  if (researchLineId) {
    try {
      lineDelta = attachConciergeTurnToLine(researchLineId, turn, {
        pinRelated: parsed.pinRelated !== false
      });
    } catch {
      // Line attach must not fail the grounded turn.
    }
  }

  if (epistemicObjectId) {
    try {
      getDb().prepare(`
        insert into epistemic_object_events (id, epistemic_object_id, kind, message, payload_json, created_at)
        values (?, ?, ?, ?, ?, ?)
      `).run(
        id("eoev"),
        epistemicObjectId,
        "concierge_turn",
        `Concierge ${turn.intent}: ${parsed.input.slice(0, 120)}`,
        json({
          turnId: turn.id,
          intent: turn.intent,
          researchLineId: researchLineId ?? null
        }),
        nowIso()
      );
    } catch {
      // Timeline attach is best-effort.
    }
  }

  return {
    ...turn,
    researchLineId,
    epistemicObjectId,
    lineDelta
  };
}

async function runConciergeOrchestration(
  parsed: ReturnType<typeof conciergeRequestSchema.parse>
): Promise<ConciergeTurn> {
  const text = parsed.input.trim();
  const classification = parsed.intentOverride
    ? ({ intent: parsed.intentOverride, ...(parsed.intentOverride === "research" ? { topic: classifyConciergeIntent(text).topic ?? text } : {}) } as ConciergeClassification)
    : classifyConciergeIntent(text);

  const steps: ConciergeStep[] = [
    {
      kind: "classify",
      label: `Classified as ${classification.intent.toUpperCase()}${parsed.intentOverride ? " (user override)" : ""}`,
      status: "ok"
    }
  ];
  const coverage = baseCoverage();
  const turnBase = {
    id: id("cturn"),
    input: text,
    createdAt: nowIso(),
    provider: activeCognitionProviderId()
  };

  if (classification.intent === "navigate") {
    const target = classification.surface ?? { surface: "notebook", label: "Notebook" };
    steps.push({ kind: "navigate", label: `Route to ${target.label}`, status: "ok" });
    return {
      ...turnBase,
      intent: "navigate",
      answerMarkdown: null,
      grounding: null,
      steps,
      coverage,
      descend: [descendChip(target.surface, `Open ${target.label}`)]
    };
  }

  if (classification.intent === "research") {
    const topic = classification.topic ?? text;
    try {
      const generated = await generateAutoResearchOutline({
        projectId: parsed.projectId,
        topic,
        preset: "medium"
      });
      steps.push({
        kind: "research",
        label: `Drafted research outline — ${generated.outline.nodes.length} sections`,
        status: "ok"
      });
      const covered = Object.values(generated.coverage).filter((score) => score > 0).length;
      markTier(coverage, "local", covered, `${covered}/${generated.outline.nodes.length} outline sections already have local coverage`);
      // Probe OmniDL availability for honesty — do not claim capture was searched.
      await annotateOmnidlCoverage(coverage);
      // Deterministic plan text assembled from the outline — labeled as a
      // plan, asserts no facts (boundary rule).
      const planMarkdown = [
        `**Research plan for “${topic}”** _(plan only — no factual claims until sources are gathered)_`,
        "",
        ...generated.outline.nodes.map((node, index) => `${index + 1}. ${node.label}`),
        "",
        "Start the run from Auto Research to gather and ground sources for each section."
      ].join("\n");
      return {
        ...turnBase,
        intent: "research",
        answerMarkdown: planMarkdown,
        grounding: null,
        steps,
        coverage,
        outline: generated.outline,
        outlineCoverage: generated.coverage,
        descend: [
          descendChip("auto-research", "Start this research run", { topic, preset: "medium" }),
          descendChip("search", "Search sources manually", { query: topic })
        ]
      };
    } catch (error) {
      steps.push({ kind: "research", label: "Outline generation failed", status: "failed", detail: errorMessage(error) });
      return refusalTurn(turnBase, "research", steps, coverage, `Could not draft a research outline: ${errorMessage(error)}`, [
        "Retry, or open Auto Research and start a run manually."
      ]);
    }
  }

  if (classification.intent === "compare") {
    try {
      const report = await runInsightSynthesis({
        projectId: parsed.projectId,
        prompt: text,
        mode: "standard",
        frameworkIds: [parsed.frameworkId || "dialectical"],
        depthMode: parsed.depthMode,
        egress: parsed.egress
      });
      steps.push({ kind: "retrieve", label: `Retrieved ${report.passages.length} passages`, status: "ok" });
      steps.push({
        kind: "synthesize",
        label: `Synthesized with ${parsed.frameworkId || "dialectical"} framework`,
        status: "ok",
        detail: `grounding ${Math.round(report.groundingScore * 100)}%`
      });
      markTier(coverage, "local", report.passages.length);
      if (report.passages.length === 0) {
        return refusalTurn(turnBase, "compare", steps, coverage, "No project evidence found for this comparison.", [
          "Run deeper research on both topics first.",
          "Add sources via Search or Quick Add URL."
        ]);
      }
      const grounding: GroundingReport = {
        isGrounded: report.groundingScore >= 0.5,
        totalCitations: report.groundingDetails.totalCitations,
        invalidCitations: report.groundingDetails.invalidCitations,
        unsupportedClaims: report.groundingDetails.unsupportedClaims,
        score: report.groundingScore,
        warnings: report.groundingWarnings
      };
      return {
        ...turnBase,
        intent: "compare",
        answerMarkdown: report.synthesisMarkdown,
        grounding,
        steps,
        coverage,
        related: report.passages,
        insightReportId: report.id,
        descend: [
          descendChip("insights", "Open in Insight Lab", { insightReportId: report.id }),
          descendChip("evidence", "Inspect evidence"),
          descendChip("graph", "See the graph")
        ]
      };
    } catch (error) {
      steps.push({ kind: "synthesize", label: "Synthesis failed", status: "failed", detail: errorMessage(error) });
      return refusalTurn(turnBase, "compare", steps, coverage, `Comparison failed: ${errorMessage(error)}`, [
        "Retry, or run the comparison from the Insights surface."
      ]);
    }
  }

  // EXPLAIN (default): grounded ask over the current project.
  try {
    const result = await chatSources({
      projectId: parsed.projectId,
      question: text,
      depthMode: parsed.depthMode,
      egress: parsed.egress
    });
    const related = result.related ?? [];
    const noEvidence = result.grounding?.warnings?.includes("answer_no_evidence");
    steps.push({
      kind: "retrieve",
      label: noEvidence ? "Searched local passages — no evidence found" : `Retrieved ${related.length} passages`,
      status: noEvidence ? "failed" : "ok"
    });
    markTier(coverage, "local", related.length);

    if (noEvidence) {
      return {
        ...refusalTurn(
          turnBase,
          "explain",
          steps,
          coverage,
          "I couldn't ground an answer in your project sources.",
          [
            "Run deeper research on this topic.",
            "Broaden the question.",
            "Ingest sources via Search or Quick Add URL."
          ]
        ),
        escalation: { prompt: "Run deeper research on this topic?", topic: text }
      };
    }

    steps.push({
      kind: "synthesize",
      label: result.grounding?.warnings?.includes("provider_egress_blocked")
        ? "Synthesized with local fallback (egress blocked)"
        : `Synthesized grounded answer`,
      status: "ok",
      detail: `grounding ${Math.round((result.grounding?.score ?? 0) * 100)}%`
    });

    const thin = related.length < THIN_COVERAGE_THRESHOLD;
    return {
      ...turnBase,
      intent: "explain",
      answerMarkdown: result.answer,
      grounding: result.grounding,
      steps,
      coverage,
      related,
      escalation: thin
        ? { prompt: `I only found ${related.length} passage${related.length === 1 ? "" : "s"} — run deeper research?`, topic: text }
        : undefined,
      descend: [
        descendChip("reader", "Read the sources"),
        descendChip("evidence", "Inspect evidence"),
        descendChip("graph", "See the graph"),
        descendChip("auto-research", "Go deeper", { topic: text })
      ]
    };
  } catch (error) {
    steps.push({ kind: "retrieve", label: "Grounded ask failed", status: "failed", detail: errorMessage(error) });
    return refusalTurn(turnBase, "explain", steps, coverage, `Grounded ask failed: ${errorMessage(error)}`, [
      "Retry the question.",
      "Check provider status in Settings."
    ]);
  }
}

function refusalTurn(
  turnBase: { id: string; input: string; createdAt: string; provider: string },
  intent: ConciergeIntent,
  steps: ConciergeStep[],
  coverage: CoverageReport,
  reason: string,
  suggestions: string[]
): ConciergeTurn {
  // Refusal is a hard stop: no fallback text generator runs here (guardrail).
  return {
    ...turnBase,
    intent,
    answerMarkdown: null,
    refusal: { reason, suggestions },
    grounding: null,
    steps,
    coverage,
    descend: [
      descendChip("auto-research", "Run deeper research", { topic: turnBase.input }),
      descendChip("search", "Find sources", { query: turnBase.input })
    ]
  };
}

async function annotateOmnidlCoverage(coverage: CoverageReport): Promise<void> {
  const tier = coverage.tiers.find((item) => item.name === "omnidl");
  if (!tier) return;
  const health = await probeAcquisitionBroker();
  // Health probe only — never mark searched=true unless a capture ran.
  tier.searched = false;
  tier.hits = 0;
  tier.note = health.reachable
    ? `OmniDL reachable (${health.latencyMs ?? "?"} ms) — capture not attempted this turn`
    : `OmniDL offline — ${health.message}`;
  coverage.notAttempted = coverage.notAttempted.filter((name) => name !== "omnidl");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

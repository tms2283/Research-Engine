/**
 * Thinking panel — closed catalog of angles.
 * A panel member is one method with its own artifact. Depth is presentation, applied after the panel.
 */
import { createHash } from "node:crypto";
import { getMethodDescriptor, type MethodDescriptor } from "./methodRegistry";

export const QUESTION_SHAPES = [
  "support_check",
  "coverage_gap",
  "breakthrough",
  "neglected_view",
  "causation",
  "literature"
] as const;

export type QuestionShape = (typeof QUESTION_SHAPES)[number];

export interface PanelPlan {
  shape: QuestionShape;
  execute: MethodDescriptor[];
  structuredOnly: MethodDescriptor[];
  delegated: MethodDescriptor[];
  note: string;
}

const SHAPE_NOTES: Record<QuestionShape, string> = {
  support_check: "Verification uses attack, definition, and reconstruction. It does not hunt a field-changing idea.",
  coverage_gap: "Gaps are reported before a new thesis is proposed.",
  breakthrough: "Breakthrough is the fixed pathway. This panel does not restack it.",
  neglected_view: "Steel-man and inversion run before any synthesis is allowed to pick a winner.",
  causation: "A causal-chain reading does not revise a DAG or an effect receipt.",
  literature: "Prompt lenses may interpret a literature stack. They do not replace a pooled effect."
};

const SHAPE_EXECUTE: Record<QuestionShape, string[]> = {
  support_check: ["red_team", "socratic", "first_principles"],
  coverage_gap: ["structural_gap_scan", "serendipity_scan", "socratic"],
  breakthrough: ["breakthrough_mode"],
  neglected_view: ["steel_man", "inversion"],
  causation: ["causal_chain"],
  literature: ["temporal_layers", "dialectical"]
};

const SHAPE_STRUCTURED: Record<QuestionShape, string[]> = {
  support_check: ["formal_argument_analysis", "evidence_certainty"],
  coverage_gap: [],
  breakthrough: [],
  neglected_view: [],
  causation: ["causal_dag_analysis", "causal_effect_estimation"],
  literature: [
    "systematic_review_screening",
    "study_identity_resolution",
    "risk_of_bias",
    "meta_analysis",
    "meta_sensitivity",
    "evidence_certainty"
  ]
};

export function assertKnownMethods(ids: string[]): void {
  const unknown = ids.filter((methodId) => !getMethodDescriptor(methodId));
  if (unknown.length > 0) {
    throw new Error(`Unknown thinking method: ${unknown.join(", ")}`);
  }
}

export function classifyQuestion(question: string): QuestionShape {
  const text = question.toLowerCase();
  if (/breakthrough|field-changing|change the field|novel hypothesis/.test(text)) return "breakthrough";
  if (/whose view|flattened|unpopular|minority|steel|neglected|opposite view|inversion/.test(text)) return "neglected_view";
  if (/cause|causal|mechanism|why does/.test(text)) return "causation";
  if (/literature|systematic review|meta-analysis|papers collectively|what do the papers/.test(text)) return "literature";
  if (/not saying|blind spot|uncovered|what is missing|gap/.test(text)) return "coverage_gap";
  if (/supported|is this true|does the evidence|verify|valid/.test(text)) return "support_check";
  return "support_check";
}

function requireMethod(methodId: string): MethodDescriptor {
  const method = getMethodDescriptor(methodId);
  if (!method) throw new Error(`Unknown thinking method: ${methodId}`);
  return method;
}

function partition(ids: string[]): Pick<PanelPlan, "execute" | "structuredOnly" | "delegated"> {
  const execute: MethodDescriptor[] = [];
  const structuredOnly: MethodDescriptor[] = [];
  const delegated: MethodDescriptor[] = [];
  const seen = new Set<string>();
  for (const methodId of ids) {
    if (seen.has(methodId)) continue;
    seen.add(methodId);
    const method = requireMethod(methodId);
    if (method.kind === "native") {
      structuredOnly.push(method);
    } else if (method.kind === "protocol") {
      delegated.push(method);
    } else {
      execute.push(method);
    }
  }
  return { execute, structuredOnly, delegated };
}

export function selectPanel(input: {
  shape?: QuestionShape;
  question?: string;
  methodIds?: string[];
}): PanelPlan {
  const shape = input.shape ?? classifyQuestion(input.question || "");
  if (!QUESTION_SHAPES.includes(shape)) {
    throw new Error(`Unknown question shape: ${String(shape)}`);
  }
  if (input.methodIds && input.methodIds.length > 0) {
    assertKnownMethods(input.methodIds);
    const partitioned = partition(input.methodIds);
    return { shape, ...partitioned, note: SHAPE_NOTES[shape] };
  }
  const partitioned = partition([...SHAPE_EXECUTE[shape], ...SHAPE_STRUCTURED[shape]]);
  return { shape, ...partitioned, note: SHAPE_NOTES[shape] };
}

function headingTexts(markdown: string): string[] {
  return markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^#{1,6}\s+/.test(line))
    .map((line) => line.replace(/^#{1,6}\s+/, "").trim().toLowerCase());
}

/** A required section counts only as its own heading. Mentioning the name inside a prompt is not the section. */
export function missingOutputSections(markdown: string, sections: string[]): string[] {
  const headings = headingTexts(markdown);
  return sections.filter((section) => {
    const wanted = section.toLowerCase();
    return !headings.some((heading) => heading === wanted || heading.startsWith(`${wanted} `) || heading.startsWith(`${wanted}:`));
  });
}

export function normalizePanelText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

export function textFingerprint(text: string): string {
  return createHash("sha256").update(normalizePanelText(text)).digest("hex");
}

/** A member matters when its text is not already contained in the other members. */
export function memberMatters(memberText: string, otherTexts: string[]): boolean {
  const body = normalizePanelText(memberText);
  if (body.length < 20) return false;
  return !normalizePanelText(otherTexts.join("\n")).includes(body);
}

export interface PanelMemberView {
  methodId: string;
  complete: boolean;
  missingSections: string[];
  markdown: string;
  fingerprint: string;
}

export interface PanelAdjudication {
  status: "unresolved";
  verification: "not_run";
  follows: string[];
  overrules: string[];
  dissent: boolean;
  incompleteMethodIds: string[];
  statement: string;
}

export function adjudicatePanel(members: PanelMemberView[]): PanelAdjudication {
  const complete = members.filter((member) => member.complete && member.markdown.trim().length > 0);
  const fingerprints = new Set(complete.map((member) => member.fingerprint));
  const dissent = complete.length >= 2 && fingerprints.size > 1;
  const incompleteMethodIds = members.filter((member) => !member.complete).map((member) => member.methodId);
  return {
    status: "unresolved",
    verification: "not_run",
    follows: [],
    overrules: [],
    dissent,
    incompleteMethodIds,
    statement: members
      .map((member) => `${member.methodId}: ${member.complete ? "completed" : "incomplete"}`)
      .join("; ")
  };
}

export interface ParsedModelAdjudication {
  complete: boolean;
  follows: string[];
  overrules: string[];
  verification: "not_run";
}

function idsInSection(section: string, allowed: Set<string>): string[] {
  const found = new Set<string>();
  for (const match of section.matchAll(/\b[a-z][a-z0-9_]*\b/g)) {
    const token = match[0];
    if (allowed.has(token)) found.add(token);
  }
  return [...found];
}

/**
 * A model may name which member it follows and which it overrules.
 * It cannot mark the claim verified, and a parse that names no member is incomplete.
 */
export function parseModelAdjudication(markdown: string, memberIds: string[]): ParsedModelAdjudication {
  const allowed = new Set(memberIds);
  const followsBlock = markdown.match(/##\s*Follows([\s\S]*?)(?=\n##\s|$)/i)?.[1] || "";
  const overrulesBlock = markdown.match(/##\s*Overrules([\s\S]*?)(?=\n##\s|$)/i)?.[1] || "";
  const follows = idsInSection(followsBlock, allowed);
  const overrules = idsInSection(overrulesBlock, allowed);
  const hasSections = /##\s*Follows/i.test(markdown) && /##\s*Overrules/i.test(markdown);
  return {
    complete: hasSections && (follows.length > 0 || overrules.length > 0),
    follows,
    overrules,
    verification: "not_run"
  };
}

export function buildSingleLensPrompt(input: {
  question: string;
  method: MethodDescriptor;
  passageBlock: string;
}): string {
  return [
    "Apply one thinking method. Do not apply any other framework.",
    `METHOD: ${input.method.name} (${input.method.id})`,
    input.method.promptDirective || input.method.description,
    `Required sections: ${input.method.outputSections.join(", ")}`,
    "Cite passages as [S#]. A missing required section means this method did not run.",
    "Do not declare the claim verified.",
    `QUESTION: ${input.question}`,
    "",
    "PASSAGES:",
    input.passageBlock
  ].join("\n");
}

export function buildAdjudicatorPrompt(members: Array<{ methodId: string; markdown: string }>): string {
  const blocks = members.map((member) => `### ${member.methodId}\n${member.markdown}`).join("\n\n");
  return [
    "You are adjudicating a panel. Each member already spoke. Quote them. Do not average them into a smoother voice.",
    "Name method ids under ## Follows and ## Overrules. Those ids must be members of this panel.",
    "Disagreement stays in the record. Do not declare the claim verified.",
    "",
    blocks
  ].join("\n");
}

export function renderAdjudicationForDepth<T extends PanelAdjudication>(
  adjudication: T,
  depthMode?: string
): { presentation: string; adjudication: T } {
  const presentation = depthMode
    ? `Presentation only (${depthMode}). This rendering does not change follows, overrules, or verification.\n\n${adjudication.statement}`
    : adjudication.statement;
  return { presentation, adjudication };
}

export const DIALECTIC_PHASES = [
  {
    id: "dialectic_thesis",
    required: ["Thesis"],
    instruction: "Write only the Thesis section. State the strongest thesis the passages support. Cite [S#]."
  },
  {
    id: "dialectic_antithesis",
    required: ["Antithesis"],
    instruction: "Write only the Antithesis section. State the strongest opposing claim from the same passages. Do not treat the thesis as the winner."
  },
  {
    id: "dialectic_synthesis",
    required: ["Synthesis", "Residual Uncertainty"],
    instruction: "Quote the thesis pass and the antithesis pass. Write Synthesis and Residual Uncertainty. Residual Uncertainty must name what the two passes still do not settle. Do not declare the claim verified."
  }
] as const;

export function buildDialecticPhasePrompt(input: {
  question: string;
  phaseId: (typeof DIALECTIC_PHASES)[number]["id"];
  passageBlock: string;
  priorMarkdown?: string[];
}): string {
  const phase = DIALECTIC_PHASES.find((item) => item.id === input.phaseId);
  if (!phase) throw new Error(`Unknown dialectic phase: ${input.phaseId}`);
  return [
    "Dialectic protocol. One phase only.",
    `PHASE: ${phase.id}`,
    phase.instruction,
    `Required sections: ${phase.required.join(", ")}`,
    `QUESTION: ${input.question}`,
    input.priorMarkdown && input.priorMarkdown.length > 0
      ? `PRIOR PHASES:\n${input.priorMarkdown.join("\n\n")}`
      : "",
    "",
    "PASSAGES:",
    input.passageBlock
  ].filter(Boolean).join("\n");
}

export function formatTopologyMarkdown(input: {
  structuralTargets: Array<{ labelA: string; labelB: string; rationale: string }>;
  bridges: Array<{ label: string }>;
  communityCount: number;
  sections?: string[];
}): string {
  const gaps = input.structuralTargets.length > 0
    ? input.structuralTargets.map((target, index) =>
      `${index + 1}. ${target.labelA} ↔ ${target.labelB}. ${target.rationale}`
    ).join("\n")
    : "No structural gap was computed.";
  const bridges = input.bridges.length > 0
    ? input.bridges.map((bridge) => `- ${bridge.label}`).join("\n")
    : "No bridge was computed.";
  const blocks: Array<[string, string]> = [
    ["Structural Gaps", gaps],
    ["Top Bridges", bridges],
    ["Communities", `Community count: ${input.communityCount}.`]
  ];
  const wanted = input.sections?.map((section) => section.toLowerCase());
  const chosen = wanted
    ? blocks.filter(([title]) => wanted.includes(title.toLowerCase()))
    : blocks;
  return chosen.map(([title, body]) => `## ${title}\n${body}`).join("\n\n");
}

export type RoleProcedure =
  | { kind: "framework"; frameworkId: "red_team" | "first_principles" }
  | { kind: "presentation" }
  | { kind: "topology" }
  | { kind: "retrieval" }
  | { kind: "panel" }
  | { kind: "legacy" };

export function roleProcedure(role: string): RoleProcedure {
  switch (role) {
    case "skeptic":
      return { kind: "framework", frameworkId: "red_team" };
    case "structurer":
      return { kind: "framework", frameworkId: "first_principles" };
    case "explainer":
      return { kind: "presentation" };
    case "visualizer":
      return { kind: "topology" };
    case "scout":
      return { kind: "retrieval" };
    case "synthesizer":
      return { kind: "panel" };
    default:
      return { kind: "legacy" };
  }
}

export function buildPresentationPrompt(goal: string, depthMode: string, passageBlock: string): string {
  return [
    "PRESENTATION ONLY.",
    `AUDIENCE DEPTH: ${depthMode}`,
    "Rewrite for this audience. Do not change claims, rungs, posteriors, surviving claims, or verification.",
    "Do not apply a reasoning framework. A question tone is not the Socratic Depth method, and an analogy tone is not the Analogical Bridge method.",
    `GOAL: ${goal}`,
    "",
    "SOURCES:",
    passageBlock
  ].join("\n");
}

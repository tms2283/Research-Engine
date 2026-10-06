/**
 * Runs a thinking panel as separate method artifacts, then records an unresolved adjudication.
 * Protocols in the catalog are delegated. Native scientific methods are not executed here.
 */
import type { SearchResult } from "../../../shared/types";
import { dialecticProtocolSchema, thinkingPanelSchema } from "../../../shared/contracts";
import { runInsightSynthesis, selectDiversePassages } from "../insightEngine";
import { persistMethodRun } from "./methodRunLedger";
import {
  DIALECTIC_PHASES,
  adjudicatePanel,
  buildAdjudicatorPrompt,
  buildDialecticPhasePrompt,
  buildSingleLensPrompt,
  formatTopologyMarkdown,
  missingOutputSections,
  renderAdjudicationForDepth,
  selectPanel,
  textFingerprint,
  memberMatters,
  type PanelAdjudication,
  type QuestionShape
} from "./panelPlan";
import { getMethodDescriptor } from "./methodRegistry";
import { runTopologyScan } from "./topologyRunner";

export interface LensSynthesizerInput {
  projectId: string;
  prompt: string;
  frameworkIds: string[];
  mode: "standard" | "serendipity" | "breakthrough";
  sourceIds?: string[];
  maxPassages?: number;
  egress?: unknown;
}

export interface LensSynthesizerResult {
  id: string;
  markdown: string;
  passageIds: string[];
}

export interface PanelMemberArtifact {
  methodId: string;
  name: string;
  kind: string;
  status: "completed" | "incomplete" | "needs_structured_input" | "delegated";
  missingSections: string[];
  markdown: string;
  fingerprint: string;
  insightReportId: string | null;
  passageIds: string[];
  matters: boolean;
}

export interface ThinkingPanelResult {
  shape: QuestionShape;
  status: "panel" | "delegate";
  delegateMethodId: string | null;
  note: string;
  members: PanelMemberArtifact[];
  adjudication: PanelAdjudication;
  presentation: string;
  adjudicatorPrompt: string;
  methodRunId: string | null;
  passageIds: string[];
}

export interface DialecticPhaseArtifact {
  id: string;
  complete: boolean;
  missingSections: string[];
  markdown: string;
  insightReportId: string | null;
}

export interface DialecticProtocolResult {
  methodRunId: string | null;
  phases: DialecticPhaseArtifact[];
  verification: "not_run";
  passageIds: string[];
}

export interface PanelRunnerDeps {
  synthesize?: (input: LensSynthesizerInput) => Promise<LensSynthesizerResult>;
  passages?: SearchResult[];
  persist?: boolean;
}

function passageBlock(passages: SearchResult[]): string {
  if (passages.length === 0) return "No passages are in scope.";
  return passages
    .map((passage, index) => `[S${index + 1}] (${passage.title})\n${passage.content.slice(0, 900)}`)
    .join("\n\n");
}

function lensMode(methodId: string): LensSynthesizerInput["mode"] {
  if (methodId === "serendipity_scan") return "serendipity";
  if (methodId === "breakthrough_lens") return "breakthrough";
  return "standard";
}

async function defaultSynthesize(input: LensSynthesizerInput): Promise<LensSynthesizerResult> {
  const report = await runInsightSynthesis({
    projectId: input.projectId,
    prompt: input.prompt,
    mode: input.mode,
    frameworkIds: input.frameworkIds,
    sourceIds: input.sourceIds,
    maxPassages: input.maxPassages,
    egress: input.egress
  });
  return {
    id: report.id,
    markdown: report.synthesisMarkdown,
    passageIds: report.passages.map((passage) => passage.passageId)
  };
}

function emptyAdjudication(): PanelAdjudication {
  return {
    status: "unresolved",
    verification: "not_run",
    follows: [],
    overrules: [],
    dissent: false,
    incompleteMethodIds: [],
    statement: ""
  };
}

export function formatPanelFindings(result: ThinkingPanelResult): string {
  if (result.status === "delegate") {
    return `Delegated to ${result.delegateMethodId}. ${result.note}`;
  }
  const memberBlocks = result.members.map((member) =>
    `## ${member.methodId} (${member.status})\n${member.markdown}`
  );
  return [
    result.note,
    "",
    ...memberBlocks,
    "",
    "## Adjudication",
    result.adjudication.statement,
    `Verification: ${result.adjudication.verification}.`,
    result.adjudication.dissent ? "Dissent is recorded." : "No dissent was recorded.",
    "",
    result.presentation
  ].join("\n");
}

export async function runThinkingPanel(input: unknown, deps: PanelRunnerDeps = {}): Promise<ThinkingPanelResult> {
  const parsed = thinkingPanelSchema.parse(input);
  const plan = selectPanel({
    shape: parsed.shape,
    question: parsed.prompt,
    methodIds: parsed.methodIds
  });
  const persist = deps.persist !== false;
  const soleDelegate = plan.delegated.length === 1 && plan.execute.length === 0 && plan.structuredOnly.length === 0
    ? plan.delegated[0]
    : null;

  if (soleDelegate) {
    return {
      shape: plan.shape,
      status: "delegate",
      delegateMethodId: soleDelegate.id,
      note: `${soleDelegate.name} stays on its own pathway. ${plan.note}`,
      members: [],
      adjudication: emptyAdjudication(),
      presentation: "",
      adjudicatorPrompt: "",
      methodRunId: null,
      passageIds: []
    };
  }

  const synthesize = deps.synthesize ?? defaultSynthesize;
  const passages = deps.passages
    ?? await selectDiversePassages(
      parsed.projectId,
      parsed.prompt,
      parsed.maxPassages ?? 12,
      "standard",
      parsed.sourceIds
    );
  const block = passageBlock(passages);
  const sourceIds = [...new Set(passages.map((passage) => passage.sourceId))];
  const members: PanelMemberArtifact[] = [];

  for (const method of plan.delegated) {
    members.push({
      methodId: method.id,
      name: method.name,
      kind: method.kind,
      status: "delegated",
      missingSections: [],
      markdown: `${method.name} is a protocol. Run it on its own pathway.`,
      fingerprint: textFingerprint(method.id),
      insightReportId: null,
      passageIds: [],
      matters: false
    });
  }

  for (const method of plan.structuredOnly) {
    members.push({
      methodId: method.id,
      name: method.name,
      kind: method.kind,
      status: "needs_structured_input",
      missingSections: [],
      markdown: `${method.name} needs structured input. The panel did not execute it and did not ask a model to imitate it.`,
      fingerprint: textFingerprint(method.id),
      insightReportId: null,
      passageIds: [],
      matters: false
    });
  }

  if (plan.execute.some((method) => method.kind === "topology")) {
    const topology = runTopologyScan(parsed.projectId);
    for (const topologyMethod of plan.execute.filter((item) => item.kind === "topology")) {
      const markdown = formatTopologyMarkdown({
        structuralTargets: topology.structuralTargets,
        bridges: topology.bridges.map((bridge) => ({ label: bridge.label })),
        communityCount: topology.metrics.communityCount,
        sections: topologyMethod.outputSections
      });
      const missingSections = missingOutputSections(markdown, topologyMethod.outputSections);
      members.push({
        methodId: topologyMethod.id,
        name: topologyMethod.name,
        kind: topologyMethod.kind,
        status: missingSections.length === 0 ? "completed" : "incomplete",
        missingSections,
        markdown,
        fingerprint: textFingerprint(markdown),
        insightReportId: null,
        passageIds: [],
        matters: false
      });
    }
  }

  for (const method of plan.execute.filter((item) => item.kind === "prompt")) {
    if (passages.length === 0) {
      const missingSections = missingOutputSections("", method.outputSections);
      members.push({
        methodId: method.id,
        name: method.name,
        kind: method.kind,
        status: "incomplete",
        missingSections,
        markdown: "No evidence in project sources. This method did not run.",
        fingerprint: textFingerprint(method.id),
        insightReportId: null,
        passageIds: [],
        matters: false
      });
      continue;
    }
    const prompt = buildSingleLensPrompt({ question: parsed.prompt, method, passageBlock: block });
    const report = await synthesize({
      projectId: parsed.projectId,
      prompt,
      frameworkIds: [method.id],
      mode: lensMode(method.id),
      sourceIds,
      maxPassages: parsed.maxPassages,
      egress: parsed.egress
    });
    const missingSections = missingOutputSections(report.markdown, method.outputSections);
    members.push({
      methodId: method.id,
      name: method.name,
      kind: method.kind,
      status: missingSections.length === 0 ? "completed" : "incomplete",
      missingSections,
      markdown: report.markdown,
      fingerprint: textFingerprint(report.markdown),
      insightReportId: report.id,
      passageIds: report.passageIds,
      matters: false
    });
  }

  for (const member of members) {
    if (member.status !== "completed" && member.status !== "incomplete") continue;
    const others = members
      .filter((candidate) => candidate.methodId !== member.methodId)
      .map((candidate) => candidate.markdown);
    member.matters = memberMatters(member.markdown, others);
  }

  const adjudication = adjudicatePanel(members.map((member) => ({
    methodId: member.methodId,
    complete: member.status === "completed",
    missingSections: member.missingSections,
    markdown: member.markdown,
    fingerprint: member.fingerprint
  })));
  const adjudicatorPrompt = buildAdjudicatorPrompt(members.map((member) => ({
    methodId: member.methodId,
    markdown: member.markdown
  })));
  const rendered = renderAdjudicationForDepth(adjudication, parsed.depthMode);
  const passageIds = [...new Set(members.flatMap((member) => member.passageIds))];
  let methodRunId: string | null = null;
  if (persist) {
    const run = persistMethodRun({
      projectId: parsed.projectId,
      methods: ["thinking_panel", ...members.map((member) => member.methodId)],
      inputs: {
        shape: plan.shape,
        prompt: parsed.prompt,
        methodIds: parsed.methodIds ?? null,
        depthMode: parsed.depthMode ?? null
      },
      outputs: {
        note: plan.note,
        adjudication: rendered.adjudication,
        presentation: rendered.presentation,
        adjudicatorPrompt,
        members: members.map((member) => ({
          methodId: member.methodId,
          status: member.status,
          missingSections: member.missingSections,
          fingerprint: member.fingerprint,
          matters: member.matters,
          insightReportId: member.insightReportId
        }))
      },
      passageIds,
      insightReportId: members.find((member) => member.insightReportId)?.insightReportId ?? null
    });
    methodRunId = run.id;
  }

  return {
    shape: plan.shape,
    status: "panel",
    delegateMethodId: plan.delegated[0]?.id ?? null,
    note: plan.note,
    members,
    adjudication: rendered.adjudication,
    presentation: rendered.presentation,
    adjudicatorPrompt,
    methodRunId,
    passageIds
  };
}

export async function runDialecticProtocol(input: unknown, deps: PanelRunnerDeps = {}): Promise<DialecticProtocolResult> {
  const parsed = dialecticProtocolSchema.parse(input);
  const synthesize = deps.synthesize ?? defaultSynthesize;
  const passages = deps.passages
    ?? await selectDiversePassages(
      parsed.projectId,
      parsed.prompt,
      parsed.maxPassages ?? 12,
      "standard",
      parsed.sourceIds
    );
  const block = passageBlock(passages);
  const sourceIds = [...new Set(passages.map((passage) => passage.sourceId))];
  const phases: DialecticPhaseArtifact[] = [];
  const prior: string[] = [];

  for (const phase of DIALECTIC_PHASES) {
    if (passages.length === 0) {
      phases.push({
        id: phase.id,
        complete: false,
        missingSections: [...phase.required],
        markdown: "No evidence in project sources. This phase did not run.",
        insightReportId: null
      });
      continue;
    }
    const prompt = buildDialecticPhasePrompt({
      question: parsed.prompt,
      phaseId: phase.id,
      passageBlock: block,
      priorMarkdown: prior
    });
    const report = await synthesize({
      projectId: parsed.projectId,
      prompt,
      frameworkIds: ["dialectical"],
      mode: "standard",
      sourceIds,
      maxPassages: parsed.maxPassages,
      egress: parsed.egress
    });
    const missingSections = missingOutputSections(report.markdown, [...phase.required]);
    phases.push({
      id: phase.id,
      complete: missingSections.length === 0,
      missingSections,
      markdown: report.markdown,
      insightReportId: report.id
    });
    prior.push(report.markdown);
  }

  const passageIds = [...new Set(passages.map((passage) => passage.passageId))];
  let methodRunId: string | null = null;
  if (deps.persist !== false) {
    const descriptor = getMethodDescriptor("dialectic_protocol");
    const run = persistMethodRun({
      projectId: parsed.projectId,
      methods: ["dialectic_protocol", ...(descriptor?.steps ?? DIALECTIC_PHASES.map((phase) => phase.id))],
      inputs: { prompt: parsed.prompt },
      outputs: {
        verification: "not_run",
        phases: phases.map((phase) => ({
          id: phase.id,
          complete: phase.complete,
          missingSections: phase.missingSections,
          insightReportId: phase.insightReportId
        }))
      },
      passageIds,
      insightReportId: phases.find((phase) => phase.insightReportId)?.insightReportId ?? null
    });
    methodRunId = run.id;
  }

  return {
    methodRunId,
    phases,
    verification: "not_run",
    passageIds
  };
}

/**
 * Breakthrough Mode composer — topology → creative pack → adversarial pack → ledger.
 */
import { getDb, json, nowIso } from "../../db/index";
import { breakthroughModeSchema, listThinkingMethodsSchema } from "../../../shared/contracts";
import { recordActivity } from "../activity";
import { getArtifact, getArtifactVersions } from "../artifacts";
import { getArtifactTemplate } from "../artifactTemplates";
import { getInsightReport } from "../insightPersistence";
import { materializeInsightToGraph } from "../graphInsightBridge";
import type { InsightReport } from "../insightEngine";
import { BREAKTHROUGH_PROMPT_PACK, ADVERSARIAL_PACK_STEPS, listMethodDescriptors } from "./methodRegistry";
import { getMethodRun, persistMethodRun, type MethodRunRecord } from "./methodRunLedger";
import { runAdversarialPack, runBreakthroughPromptPack, mergePassageEvidence } from "./protocolRunner";
import { runTopologyScan, type TopologyTargets } from "./topologyRunner";
import { id } from "../common";
import { upsertEpistemicObjectFromBreakthrough } from "../epistemicObjects";

export { breakthroughModeSchema };

export const listMethodsSchema = listThinkingMethodsSchema;

export type VerificationRung = "V0" | "V1" | "V2" | "V3" | "V4";
export type GraphMaterializationStatus = "complete" | "skipped" | "failed";

export interface HypothesisAssessment {
  index: number;
  rung: "V1" | "V4";
  status: "testable" | "interpretive" | "speculative";
  rationale: string;
  evidenceRefs: string[];
  hasFalsificationTest: boolean;
}

export interface BreakthroughEpistemicEnvelope {
  schemaVersion: 1;
  status: "research_candidate";
  primaryRung: "V1" | "V4";
  statusLabel: string;
  rationale: string;
  rungRollup: Record<VerificationRung, number>;
  hypothesisAssessments: HypothesisAssessment[];
  coverage: {
    hypothesisCount: number;
    evidenceLinkedHypotheses: number;
    falsifiableHypotheses: number;
    evidenceCoverage: number;
    falsificationCoverage: number;
  };
  independentReview: {
    status: "not_run";
    note: string;
  };
  executionReceipt: {
    methodRunId: string;
    createdAt: string;
    methodCount: number;
    passageCount: number;
    sourceCount: number;
    structuralTargetCount: number;
    graphMaterialization: GraphMaterializationStatus;
    externalEgress: "approved" | "not_approved";
    redaction: "none" | "mask_sensitive" | "not_applicable";
  };
  verificationDebt: string[];
  confidenceNote: string;
}

export interface BreakthroughReport {
  id: string;
  projectId: string;
  prompt: string;
  methodRunId: string;
  epistemicObjectId?: string;
  methods: string[];
  structuralTargets: TopologyTargets["structuralTargets"];
  topologySummary: {
    nodeCount: number;
    edgeCount: number;
    communityCount: number;
    gapCount: number;
    topicalDiversity: number;
  };
  hypotheses: InsightReport["hypotheses"];
  connections: InsightReport["connections"];
  tensions: InsightReport["tensions"];
  synthesisMarkdown: string;
  adversarialMarkdown: string;
  falsification: string[];
  survivingClaims: string[];
  methodProvenance: Array<{ methodId: string; role: string; insightReportId: string }>;
  groundingScore: number;
  groundingWarnings: string[];
  passages: InsightReport["passages"];
  creativeInsightId: string;
  adversarialInsightId: string;
  epistemicEnvelope: BreakthroughEpistemicEnvelope;
  createdAt: string;
}

function countSources(projectId: string): number {
  const row = getDb()
    .prepare("select count(*) as c from sources where project_id = ?")
    .get(projectId) as { c: number } | undefined;
  return Number(row?.c || 0);
}

function extractSurvivingClaims(markdown: string): string[] {
  const section = markdown.match(/##\s*Surviving Claims([\s\S]*?)(?=\n##\s|$)/i);
  if (!section?.[1]) return [];
  return section[1]
    .split("\n")
    .map((line) => line.replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, "").trim())
    .filter((line) => line.length > 20)
    .slice(0, 8);
}

function citationNumber(reference: string): number | null {
  const match = reference.match(/\bS(\d+)\b/i);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isInteger(value) && value > 0 ? value : null;
}

function remapCitationReference(
  reference: string,
  sourcePassages: InsightReport["passages"],
  mergedPassages: InsightReport["passages"]
): string {
  const sourceIndex = citationNumber(reference);
  const passage = sourceIndex ? sourcePassages[sourceIndex - 1] : undefined;
  if (!passage) return reference;
  const mergedIndex = mergedPassages.findIndex((candidate) => candidate.passageId === passage.passageId);
  return mergedIndex >= 0 ? `[S${mergedIndex + 1}]` : reference;
}

/**
 * Re-index citations from one protocol pass into the combined report corpus.
 * Each pass starts at S1, so concatenating pass markdown without this step can point at the wrong passage.
 */
export function remapPassageCitations(
  markdown: string,
  sourcePassages: InsightReport["passages"],
  mergedPassages: InsightReport["passages"]
): string {
  return markdown.replace(/\[S(\d+)\]/gi, (reference) =>
    remapCitationReference(reference, sourcePassages, mergedPassages)
  );
}

function validEvidenceRefs(refs: string[], passageCount: number): string[] {
  return [...new Set(refs.filter((reference) => {
    const index = citationNumber(reference);
    return index !== null && index <= passageCount;
  }))];
}

export function buildBreakthroughEpistemicEnvelope(input: {
  methodRunId: string;
  createdAt: string;
  methods: string[];
  passages: InsightReport["passages"];
  structuralTargetCount: number;
  hypotheses: InsightReport["hypotheses"];
  graphMaterialization: GraphMaterializationStatus;
  externalEgressApproved: boolean;
  redaction?: "none" | "mask_sensitive";
  /** When 0, citation tokens are not treated as evidence. Omitted keeps the prior rule. */
  groundingScore?: number;
}): BreakthroughEpistemicEnvelope {
  const ungrounded = input.groundingScore === 0;
  const hypothesisAssessments = input.hypotheses.map((hypothesis, index): HypothesisAssessment => {
    const evidenceRefs = validEvidenceRefs(hypothesis.supportingRefs, input.passages.length);
    const hasEvidence = evidenceRefs.length > 0 && !ungrounded;
    const hasFalsificationTest = Boolean(hypothesis.falsificationTest?.trim());

    if (ungrounded && evidenceRefs.length > 0 && hasFalsificationTest) {
      return {
        index,
        rung: "V4",
        status: "speculative",
        rationale: "A citation token and a falsifier were extracted, but the report grounding score is 0, so the citation is not evidence.",
        evidenceRefs: [],
        hasFalsificationTest
      };
    }

    if (hasEvidence && hasFalsificationTest) {
      return {
        index,
        rung: "V1",
        status: "testable",
        rationale: "Evidence-linked and paired with a falsification test; the hypothesis itself is not yet verified.",
        evidenceRefs,
        hasFalsificationTest
      };
    }

    if (hasEvidence) {
      return {
        index,
        rung: "V4",
        status: "interpretive",
        rationale: "Evidence-linked interpretation without an extracted falsification test; do not attach derived confidence.",
        evidenceRefs,
        hasFalsificationTest
      };
    }

    return {
      index,
      rung: "V4",
      status: "speculative",
      rationale: "No valid passage reference was extracted; treat as an opinion until grounded and made testable.",
      evidenceRefs,
      hasFalsificationTest
    };
  });

  const evidenceLinkedHypotheses = hypothesisAssessments.filter((assessment) => assessment.evidenceRefs.length > 0).length;
  const falsifiableHypotheses = hypothesisAssessments.filter((assessment) => assessment.hasFalsificationTest).length;
  const testableHypotheses = hypothesisAssessments.filter((assessment) => assessment.rung === "V1").length;
  const hypothesisCount = hypothesisAssessments.length;
  const primaryRung = testableHypotheses > 0 ? "V1" : "V4";
  const verificationDebt = [
    ...(hypothesisCount === 0 ? ["No structured hypothesis was extracted."] : []),
    ...(evidenceLinkedHypotheses < hypothesisCount
      ? [`${hypothesisCount - evidenceLinkedHypotheses} hypothesis${hypothesisCount - evidenceLinkedHypotheses === 1 ? "" : "es"} lack valid evidence references.`]
      : []),
    ...(falsifiableHypotheses < hypothesisCount
      ? [`${hypothesisCount - falsifiableHypotheses} hypothesis${hypothesisCount - falsifiableHypotheses === 1 ? "" : "es"} lack an extracted falsification test.`]
      : []),
    "Independent replication has not been run; the adversarial pass is part of the same protocol.",
    ...(ungrounded ? ["Report grounding score is 0; citation tokens were not treated as evidence."] : [])
  ];

  return {
    schemaVersion: 1,
    status: "research_candidate",
    primaryRung,
    statusLabel: primaryRung === "V1" ? "Testable research candidate" : "Unverified synthesis",
    rationale: primaryRung === "V1"
      ? "The protocol produced at least one evidence-linked, falsifiable hypothesis. This is a candidate for verification, not a verified breakthrough."
      : "The protocol produced interpretation or speculation, but no hypothesis currently satisfies the evidence-plus-falsifier gate.",
    rungRollup: {
      V0: 2,
      V1: testableHypotheses,
      V2: 0,
      V3: 0,
      V4: hypothesisCount - testableHypotheses + (hypothesisCount === 0 ? 1 : 0)
    },
    hypothesisAssessments,
    coverage: {
      hypothesisCount,
      evidenceLinkedHypotheses,
      falsifiableHypotheses,
      evidenceCoverage: hypothesisCount > 0 ? evidenceLinkedHypotheses / hypothesisCount : 0,
      falsificationCoverage: hypothesisCount > 0 ? falsifiableHypotheses / hypothesisCount : 0
    },
    independentReview: {
      status: "not_run",
      note: "Red-team and steel-man passes stress-test the output, but do not count as independent verification."
    },
    executionReceipt: {
      methodRunId: input.methodRunId,
      createdAt: input.createdAt,
      methodCount: input.methods.length,
      passageCount: input.passages.length,
      sourceCount: new Set(input.passages.map((passage) => passage.sourceId)).size,
      structuralTargetCount: input.structuralTargetCount,
      graphMaterialization: input.graphMaterialization,
      externalEgress: input.externalEgressApproved ? "approved" : "not_approved",
      redaction: input.externalEgressApproved ? (input.redaction ?? "none") : "not_applicable"
    },
    verificationDebt,
    confidenceNote: "Grounding measures citation alignment to retrieved passages. It is not a truth probability, replication result, or proof of novelty."
  };
}

function buildBreakthroughMarkdown(input: {
  prompt: string;
  topology: TopologyTargets;
  creative: InsightReport;
  adversarial: InsightReport;
  methods: string[];
  methodRunId: string;
  epistemicEnvelope: BreakthroughEpistemicEnvelope;
}): string {
  const targets =
    input.topology.structuralTargets.length > 0
      ? input.topology.structuralTargets
          .map(
            (target) =>
              `- **${target.labelA}** ↔ **${target.labelB}** (score ${target.bridgeScore.toFixed(3)}): ${target.rationale}`
          )
          .join("\n")
      : "_No structural gaps detected; creative pack still ran on diverse passages._";

  const falsification = input.creative.hypotheses
    .map((hypothesis, index) => `${index + 1}. ${hypothesis.falsificationTest || "(no falsification extracted)"} — _${hypothesis.statement.slice(0, 120)}_`)
    .join("\n");

  const surviving = extractSurvivingClaims(input.adversarial.synthesisMarkdown);
  const survivingBlock =
    surviving.length > 0
      ? surviving.map((claim) => `- ${claim}`).join("\n")
      : input.adversarial.hypotheses.map((hypothesis) => `- ${hypothesis.statement}`).join("\n") ||
        "_See adversarial section._";

  return [
    `# Breakthrough Mode Report`,
    "",
    `> Question: ${input.prompt}`,
    `> Epistemic status: **${input.epistemicEnvelope.statusLabel} (${input.epistemicEnvelope.primaryRung})**. This report is not a verified discovery.`,
    `> Independent verification: **not run**. The adversarial pass is an internal stress test, not independent replication.`,
    `> MethodRun: \`${input.methodRunId}\` · Methods: ${input.methods.join(" → ")}`,
    `> Topology: ${input.topology.metrics.nodeCount} nodes / ${input.topology.metrics.edgeCount} edges / ${input.topology.metrics.communityCount} communities`,
    "",
    "## Structural Targets",
    targets,
    "",
    "## Hypotheses (creative pack)",
    input.creative.hypotheses.length
      ? input.creative.hypotheses
          .map(
            (hypothesis, index) =>
              `${index + 1}. **(${hypothesis.novelty})** ${hypothesis.statement}${
                hypothesis.falsificationTest ? `\n   - Falsify: ${hypothesis.falsificationTest}` : ""
              }`
          )
          .join("\n")
      : "_No structured hypotheses — see creative synthesis._",
    "",
    "## Evidence Web (creative synthesis)",
    input.creative.synthesisMarkdown,
    "",
    "## Falsification",
    falsification || "_None extracted — adversarial pass should propose tests._",
    "",
    "## Adversarial Dialectic (red team → steel man)",
    input.adversarial.synthesisMarkdown,
    "",
    "## Surviving Claims",
    survivingBlock,
    "",
    "## Method Provenance",
    `- \`structural_gap_scan\` (topology) — deterministic`,
    `- \`${BREAKTHROUGH_PROMPT_PACK.join(" → ")}\` → insight \`${input.creative.id}\``,
    `- \`${ADVERSARIAL_PACK_STEPS.join(" → ")}\` → insight \`${input.adversarial.id}\``,
    `- Ledger MethodRun \`${input.methodRunId}\``,
    "",
    `Grounding (min of passes): creative ${Math.round(input.creative.groundingScore * 100)}% · adversarial ${Math.round(input.adversarial.groundingScore * 100)}%`
  ].join("\n");
}

export async function runBreakthroughMode(input: unknown): Promise<{
  report: BreakthroughReport;
  methodRun: MethodRunRecord;
}> {
  const parsed = breakthroughModeSchema.parse(input);
  const sourceCount = countSources(parsed.projectId);
  if (sourceCount < 2) {
    throw new Error(
      "Breakthrough Mode requires at least 2 sources in the project. Ingest diverse sources across domains first."
    );
  }

  const topology = runTopologyScan(parsed.projectId, { gapLimit: 3, bridgeLimit: 8 });

  const creativePass = await runBreakthroughPromptPack({
    projectId: parsed.projectId,
    prompt: parsed.prompt,
    topology,
    sourceIds: parsed.sourceIds,
    crossProjectIds: parsed.crossProjectIds,
    maxPassages: parsed.maxPassages,
    egress: parsed.egress
  });

  if (creativePass.report.passages.length === 0) {
    throw new Error("No evidence passages available for Breakthrough Mode.");
  }

  const adversarialPass = await runAdversarialPack({
    projectId: parsed.projectId,
    priorReport: creativePass.report,
    sourceIds: parsed.sourceIds,
    crossProjectIds: parsed.crossProjectIds,
    maxPassages: parsed.maxPassages,
    egress: parsed.egress
  });

  const methods = [
    "structural_gap_scan",
    ...BREAKTHROUGH_PROMPT_PACK,
    "adversarial_pack",
    ...ADVERSARIAL_PACK_STEPS
  ];

  const passages = mergePassageEvidence(creativePass.report, adversarialPass.report);
  const adversarialMarkdown = remapPassageCitations(
    adversarialPass.report.synthesisMarkdown,
    adversarialPass.report.passages,
    passages
  );
  const adversarialReport: InsightReport = {
    ...adversarialPass.report,
    synthesisMarkdown: adversarialMarkdown,
    tensions: adversarialPass.report.tensions.map((tension) => ({
      ...tension,
      refs: tension.refs.map((reference) =>
        remapCitationReference(reference, adversarialPass.report.passages, passages)
      )
    }))
  };
  const groundingScore = Math.min(creativePass.report.groundingScore, adversarialPass.report.groundingScore);
  const groundingWarnings = [
    ...new Set([...creativePass.report.groundingWarnings, ...adversarialPass.report.groundingWarnings])
  ];

  const methodRun = persistMethodRun({
    projectId: parsed.projectId,
    methods,
    inputs: {
      prompt: parsed.prompt,
      sourceIds: parsed.sourceIds ?? [],
      crossProjectIds: parsed.crossProjectIds ?? [],
      structuralTargets: topology.structuralTargets
    },
    outputs: {
      creativeInsightId: creativePass.report.id,
      adversarialInsightId: adversarialPass.report.id,
      generationIdentities: [
        creativePass.report.generationIdentity
          ? { insightReportId: creativePass.report.id, role: "creative", ...creativePass.report.generationIdentity }
          : null,
        adversarialPass.report.generationIdentity
          ? { insightReportId: adversarialPass.report.id, role: "adversarial", ...adversarialPass.report.generationIdentity }
          : null
      ].filter(Boolean),
      hypothesisCount: creativePass.report.hypotheses.length,
      gapCount: topology.structuralTargets.length
    },
    passageIds: passages.map((passage) => passage.passageId),
    insightReportId: creativePass.report.id
  });

  let graphMaterialization: GraphMaterializationStatus = parsed.materializeGraph === false ? "skipped" : "failed";
  if (parsed.materializeGraph !== false) {
    try {
      materializeInsightToGraph(creativePass.report.id);
      graphMaterialization = "complete";
    } catch {
      // Graph materialization is best-effort, but the receipt records the failure honestly.
    }
  }

  const epistemicEnvelope = buildBreakthroughEpistemicEnvelope({
    methodRunId: methodRun.id,
    createdAt: methodRun.createdAt,
    methods,
    passages,
    structuralTargetCount: topology.structuralTargets.length,
    hypotheses: creativePass.report.hypotheses,
    graphMaterialization,
    externalEgressApproved: parsed.egress?.approved === true,
    redaction: parsed.egress?.redaction,
    groundingScore
  });

  const falsification = creativePass.report.hypotheses
    .map((hypothesis) => hypothesis.falsificationTest)
    .filter((item): item is string => Boolean(item));

  const thesisSeed =
    creativePass.report.hypotheses[0]?.statement
    || parsed.prompt.slice(0, 500);

  const claimObject = upsertEpistemicObjectFromBreakthrough({
    projectId: parsed.projectId,
    title: `Claim: ${parsed.prompt.slice(0, 72)}${parsed.prompt.length > 72 ? "…" : ""}`,
    thesisText: thesisSeed,
    methodRunId: methodRun.id,
    insightReportId: creativePass.report.id,
    researchLineId: parsed.researchLineId,
    rung: epistemicEnvelope.primaryRung,
    falsifiers: falsification,
    survivingClaims: creativePass.report.hypotheses.map((hypothesis) => hypothesis.statement).slice(0, 8)
  });

  const synthesisMarkdown = buildBreakthroughMarkdown({
    prompt: parsed.prompt,
    topology,
    creative: creativePass.report,
    adversarial: adversarialReport,
    methods,
    methodRunId: methodRun.id,
    epistemicEnvelope
  });

  const survivingClaims =
    extractSurvivingClaims(adversarialMarkdown).length > 0
      ? extractSurvivingClaims(adversarialMarkdown)
      : adversarialReport.hypotheses.map((hypothesis) => hypothesis.statement).slice(0, 8);

  // Refresh thesis from surviving claims when adversarial pack produced them
  if (survivingClaims[0] && survivingClaims[0] !== claimObject.thesisText) {
    upsertEpistemicObjectFromBreakthrough({
      projectId: parsed.projectId,
      title: claimObject.title,
      thesisText: survivingClaims[0],
      methodRunId: methodRun.id,
      insightReportId: creativePass.report.id,
      researchLineId: parsed.researchLineId ?? claimObject.researchLineId,
      rung: epistemicEnvelope.primaryRung,
      falsifiers: falsification,
      survivingClaims
    });
  }

  const report: BreakthroughReport = {
    id: methodRun.id,
    projectId: parsed.projectId,
    prompt: parsed.prompt,
    methodRunId: methodRun.id,
    epistemicObjectId: claimObject.id,
    methods,
    structuralTargets: topology.structuralTargets,
    topologySummary: {
      nodeCount: topology.metrics.nodeCount,
      edgeCount: topology.metrics.edgeCount,
      communityCount: topology.metrics.communityCount,
      gapCount: topology.structuralTargets.length,
      topicalDiversity: topology.metrics.topicalDiversity
    },
    hypotheses: creativePass.report.hypotheses,
    connections: creativePass.report.connections,
    tensions: [
      ...creativePass.report.tensions,
      ...adversarialReport.tensions
    ],
    synthesisMarkdown,
    adversarialMarkdown,
    falsification,
    survivingClaims,
    methodProvenance: [
      { methodId: "structural_gap_scan", role: "topology", insightReportId: "" },
      { methodId: "breakthrough_prompt_pack", role: "creative", insightReportId: creativePass.report.id },
      { methodId: "adversarial_pack", role: "adversarial", insightReportId: adversarialPass.report.id }
    ],
    groundingScore,
    groundingWarnings,
    passages,
    creativeInsightId: creativePass.report.id,
    adversarialInsightId: adversarialPass.report.id,
    epistemicEnvelope,
    createdAt: methodRun.createdAt
  };

  // Enrich ledger outputs with full report summary (same row).
  const enrichedOutputs = {
    ...methodRun.outputs,
    breakthroughReportId: report.id,
    breakthroughMarkdown: report.synthesisMarkdown,
    groundingScore: report.groundingScore,
    graphMaterialization,
    epistemicEnvelope,
    epistemicObjectId: claimObject.id
  };
  getDb()
    .prepare("update method_runs set outputs_json = ? where id = ?")
    .run(
      json(enrichedOutputs),
      methodRun.id
    );
  methodRun.outputs = enrichedOutputs;

  recordActivity(
    parsed.projectId,
    "thinking_breakthrough",
    `Breakthrough Mode: ${parsed.prompt.slice(0, 120)}`,
    "method_run",
    methodRun.id
  );

  return { report, methodRun };
}

/** Export the combined protocol result, not only its creative first pass. */
export function exportBreakthroughRunArtifact(runId: string) {
  const run = getMethodRun(runId);
  const creativeInsightId = typeof run.outputs.creativeInsightId === "string" ? run.outputs.creativeInsightId : null;
  const adversarialInsightId = typeof run.outputs.adversarialInsightId === "string" ? run.outputs.adversarialInsightId : null;
  const breakthroughMarkdown = typeof run.outputs.breakthroughMarkdown === "string" ? run.outputs.breakthroughMarkdown : null;
  if (!creativeInsightId || !adversarialInsightId || !breakthroughMarkdown) {
    throw new Error("Method run does not contain an exportable Breakthrough Mode report");
  }

  const creative = getInsightReport(creativeInsightId);
  const adversarial = getInsightReport(adversarialInsightId);
  const passages = mergePassageEvidence(creative, adversarial);
  const envelope = run.outputs.epistemicEnvelope as BreakthroughEpistemicEnvelope | undefined;
  const template = getArtifactTemplate("breakthrough-report");
  const timestamp = nowIso();
  const artifactId = id("art");
  const title = `Verification dossier: ${creative.prompt.slice(0, 72)}${creative.prompt.length > 72 ? "..." : ""}`;
  const evidenceBlock = passages.length > 0
    ? passages.map((passage, index) => `### [S${index + 1}] ${passage.title}\n${passage.content.slice(0, 700)}${passage.content.length > 700 ? "..." : ""}`).join("\n\n")
    : "_No evidence passages recorded._";
  const content = [
    breakthroughMarkdown,
    "",
    "## Evidence Corpus",
    evidenceBlock,
    "",
    "## Verification Handoff",
    "- Re-run or replicate the falsification tests outside this MethodRun.",
    "- Treat the internal red-team pass as stress testing, not independent verification.",
    `- Preserve MethodRun \`${run.id}\` when reporting any result.`,
    "- Record nulls and contradictions with the same prominence as positive findings."
  ].join("\n");

  const sourceIds = [...new Set(passages.map((passage) => passage.sourceId))];
  const passageIds = passages.map((passage) => passage.passageId);
  const citationRefs = passages.map((passage, index) => ({
    index: index + 1,
    passageId: passage.passageId,
    sourceId: passage.sourceId,
    documentId: passage.documentId
  }));
  const groundingScore = typeof run.outputs.groundingScore === "number"
    ? run.outputs.groundingScore
    : Math.min(creative.groundingScore, adversarial.groundingScore);
  const db = getDb();

  db.prepare(`
    insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    artifactId,
    run.projectId,
    "report",
    title,
    content,
    1,
    json({
      templateId: template?.id ?? "breakthrough-report",
      templateVersion: template?.version ?? "1.0",
      methodRunId: run.id,
      creativeInsightId,
      adversarialInsightId,
      epistemicStatus: envelope?.status ?? "research_candidate",
      verificationRung: envelope?.primaryRung ?? "V4"
    }),
    json({
      provider: "thinking-methods",
      groundingScore,
      methodRunId: run.id,
      verificationRung: envelope?.primaryRung ?? "V4",
      independentVerification: false,
      passed: false,
      warnings: envelope?.verificationDebt ?? ["Independent verification has not been run."]
    }),
    timestamp,
    timestamp
  );

  const versionId = id("arv");
  db.prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    versionId,
    run.projectId,
    artifactId,
    1,
    content,
    json({
      type: "report",
      templateId: template?.id,
      instructions: template?.defaultInstructions,
      methodRunId: run.id,
      insightPrompt: creative.prompt
    }),
    json({
      provider: "thinking-methods",
      methodRunId: run.id,
      creativeInsightId,
      adversarialInsightId,
      externalEgress: envelope?.executionReceipt.externalEgress ?? "not_approved"
    }),
    json({ sourceIds, passageIds, citationRefs }),
    timestamp
  );

  return { artifact: getArtifact(artifactId), version: getArtifactVersions(artifactId)[0] };
}

export function listThinkingMethods(input: unknown = {}) {
  const parsed = listMethodsSchema.parse(input ?? {});
  const methods = listMethodDescriptors({
    kind: parsed.kind,
    category: parsed.category as never
  });
  return {
    methods: methods.map((method) => ({
      id: method.id,
      name: method.name,
      kind: method.kind,
      category: method.category,
      description: method.description,
      outputSections: method.outputSections,
      cost: method.cost,
      falsifiability: method.falsifiability,
      steps: method.steps
    }))
  };
}

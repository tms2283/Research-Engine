import { runScientificMethodSchema, type RunScientificMethodInput } from "../../shared/contracts";
import { getDb } from "../db/index";
import { analyzeCausalDag } from "./causalMethods";
import { bayesianUpdate, runMetaAnalysis, screenSystematicReview } from "./scientificMethods";
import { assessRiskOfBias } from "./riskOfBias";
import { assessEvidenceCertainty, type EvidenceCertaintyInput } from "./evidenceCertainty";
import { runMetaSensitivity } from "./metaSensitivity";
import { resolveStudyIdentities } from "./studyIdentity";
import { analyzeFormal, type FormalAnalysisInput } from "./formalArgument";
import { estimateCausalEffect, type CausalEffectEstimationInput } from "./causalEffectEstimation";
import { persistMethodRun } from "./thinking/methodRunLedger";

export interface ScientificMethodRunResult {
  methodRunId: string;
  method: RunScientificMethodInput["method"];
  output: Record<string, unknown>;
}

function assertPassageProvenance(projectId: string, passageIds: string[]): void {
  if (new Set(passageIds).size !== passageIds.length) throw new Error("passageIds must be unique.");
  if (passageIds.length === 0) return;
  const placeholders = passageIds.map(() => "?").join(", ");
  const rows = getDb().prepare(
    `select id from passages where project_id = ? and id in (${placeholders})`
  ).all(projectId, ...passageIds) as Array<{ id: string }>;
  const found = new Set(rows.map((row) => String(row.id)));
  const missing = passageIds.filter((passageId) => !found.has(passageId));
  if (missing.length > 0) throw new Error(`Passage references do not belong to this project: ${missing.join(", ")}`);
}

function execute(parsed: RunScientificMethodInput): Record<string, unknown> {
  switch (parsed.method) {
    case "systematic_review_screening":
      return screenSystematicReview(parsed.input) as unknown as Record<string, unknown>;
    case "meta_analysis":
      return runMetaAnalysis(parsed.input) as unknown as Record<string, unknown>;
    case "risk_of_bias":
      return assessRiskOfBias(parsed.input) as unknown as Record<string, unknown>;
    case "evidence_certainty":
      return assessEvidenceCertainty(parsed.input as EvidenceCertaintyInput) as unknown as Record<string, unknown>;
    case "bayesian_update":
      return bayesianUpdate(parsed.input) as unknown as Record<string, unknown>;
    case "causal_dag_analysis":
      return analyzeCausalDag(parsed.input) as unknown as Record<string, unknown>;
    case "causal_effect_estimation":
      return estimateCausalEffect(parsed.input as CausalEffectEstimationInput) as unknown as Record<string, unknown>;
    case "meta_sensitivity":
      return runMetaSensitivity(parsed.input) as unknown as Record<string, unknown>;
    case "study_identity_resolution":
      return resolveStudyIdentities(parsed.input.records, parsed.input.options) as unknown as Record<string, unknown>;
    case "formal_argument_analysis":
      return analyzeFormal(parsed.input as FormalAnalysisInput) as unknown as Record<string, unknown>;
  }
}

/** Executes a native method and persists its exact input/output provenance atomically after validation. */
export function runScientificMethod(input: RunScientificMethodInput): ScientificMethodRunResult {
  const parsed = runScientificMethodSchema.parse(input);
  assertPassageProvenance(parsed.projectId, parsed.passageIds);
  if (parsed.method === "risk_of_bias") {
    const source = getDb().prepare("select id from sources where id = ? and project_id = ?")
      .get(parsed.input.sourceId, parsed.projectId);
    if (!source) throw new Error(`Risk-of-bias source does not belong to this project: ${parsed.input.sourceId}`);
  }
  const output = execute(parsed);
  const run = persistMethodRun({
    projectId: parsed.projectId,
    methods: [parsed.method],
    inputs: { method: parsed.method, input: parsed.input },
    outputs: output,
    passageIds: parsed.passageIds
  });
  return { methodRunId: run.id, method: parsed.method, output };
}

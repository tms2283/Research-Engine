import { createHash } from "node:crypto";

/**
 * A bounded, GRADE-inspired certainty structurer.  It is deliberately not a
 * formal GRADE assessment or certification: it only applies the explicit
 * judgments and evidence locators supplied by a reviewer.
 */
export type EvidenceCertainty = "high" | "medium" | "low" | "very_low";

export type EvidenceStudyDesign =
  | "randomized_controlled_trial"
  | "cohort"
  | "case_control"
  | "cross_sectional"
  | "qualitative"
  | "case_report"
  | "modeling"
  | "systematic_review"
  | "meta_analysis"
  | "unknown";

export type DowngradeDomain =
  | "risk_of_bias"
  | "inconsistency"
  | "indirectness"
  | "imprecision"
  | "publication_bias";

export type UpgradeDomain = "large_effect" | "dose_response" | "residual_confounding";

export type DowngradeJudgment = "not_serious" | "serious" | "very_serious" | "not_assessable";
export type UpgradeJudgment = "absent" | "present" | "not_applicable" | "not_assessable";

export interface ReviewerJudgment<TJudgment extends string> {
  judgment: TJudgment;
  rationale: string;
  /** Stable source, page, table, quotation, or extraction-row locators. */
  evidenceLocators: readonly string[];
}

export interface EvidenceBody {
  id: string;
  studyDesign: EvidenceStudyDesign;
  /** Required for synthesis designs; the review itself does not set baseline certainty. */
  underlyingStudyDesign?: Exclude<EvidenceStudyDesign, "systematic_review" | "meta_analysis">;
  description?: string;
}

export interface NegativeEvidenceResult {
  id: string;
  outcome: "no_effect" | "harm" | "null" | "contradictory" | "not_confirmed" | "other";
  rationale: string;
  evidenceLocators: readonly string[];
}

export interface EvidenceCertaintyInput {
  evidenceBody: EvidenceBody;
  reviewerJudgments: {
    downgrades: Record<DowngradeDomain, ReviewerJudgment<DowngradeJudgment>>;
    upgrades: Record<UpgradeDomain, ReviewerJudgment<UpgradeJudgment>>;
  };
  /** Preserved verbatim in the result; negative findings never disappear during scoring. */
  negativeResults?: readonly NegativeEvidenceResult[];
}

export type EvidenceCertaintyDebt =
  | "missing_evidence_body"
  | "missing_evidence_body_id"
  | "unknown_or_unsupported_study_design"
  | "synthesis_missing_underlying_study_design"
  | `missing_reviewer_judgment:${DowngradeDomain | UpgradeDomain}`
  | `ambiguous_reviewer_judgment:${DowngradeDomain | UpgradeDomain}`
  | `unresolved_reviewer_judgment:${DowngradeDomain | UpgradeDomain}`;

export interface AppliedCertaintyAdjustment {
  domain: DowngradeDomain | UpgradeDomain;
  direction: "downgrade" | "upgrade";
  steps: number;
  judgment: DowngradeJudgment | UpgradeJudgment;
  rationale: string;
  evidenceLocators: string[];
  applied: boolean;
  reason: string;
}

export interface EvidenceCertaintyAssessment {
  method: "grade_inspired_explicit_reviewer_judgments";
  formalGradeCertification: false;
  methodVersion: "evidence_certainty/v1";
  status: "complete" | "incomplete";
  certainty: EvidenceCertainty;
  baselineCertainty: EvidenceCertainty;
  evidenceBody: EvidenceBody;
  adjustments: AppliedCertaintyAdjustment[];
  debt: EvidenceCertaintyDebt[];
  limitations: readonly [
    "not_a_formal_grade_certification",
    "does_not_infer_from_prestige_metadata_or_llm_output",
    "does_not_validate_reviewer_rationales_or_evidence_locators",
    "does_not_replace_protocol_specific_evidence_review"
  ];
  retainedNegativeResults: NegativeEvidenceResult[];
  contentDigest: string;
  receipt: string;
}

const DOWNGRADE_DOMAINS: readonly DowngradeDomain[] = [
  "risk_of_bias",
  "inconsistency",
  "indirectness",
  "imprecision",
  "publication_bias"
];
const UPGRADE_DOMAINS: readonly UpgradeDomain[] = ["large_effect", "dose_response", "residual_confounding"];
const LEVELS: readonly EvidenceCertainty[] = ["very_low", "low", "medium", "high"];

/**
 * Applies pre-declared, deterministic rules. Any missing, ambiguous, or
 * explicitly unassessable required judgment fails closed to very-low
 * certainty and records debt instead of guessing from source metadata.
 */
export function assessEvidenceCertainty(input: EvidenceCertaintyInput): EvidenceCertaintyAssessment {
  const raw = asRecord(input);
  const body = normalizeEvidenceBody(raw.evidenceBody);
  const debt: EvidenceCertaintyDebt[] = [...body.debt];
  const downgradeValues = asRecord(asRecord(raw.reviewerJudgments).downgrades);
  const upgradeValues = asRecord(asRecord(raw.reviewerJudgments).upgrades);
  const adjustments: AppliedCertaintyAdjustment[] = [];

  for (const domain of DOWNGRADE_DOMAINS) {
    const judgment = normalizeJudgment(domain, downgradeValues[domain], "downgrade", debt);
    const steps = downgradeSteps(judgment.judgment as DowngradeJudgment);
    adjustments.push({
      ...judgment,
      direction: "downgrade",
      steps,
      applied: steps > 0,
      reason: steps > 0 ? "Explicit reviewer downgrade applied." : "No reviewer downgrade applied."
    });
  }

  const upgradeEligible = isUpgradeEligible(body.value.studyDesign, body.value.underlyingStudyDesign);
  for (const domain of UPGRADE_DOMAINS) {
    const judgment = normalizeJudgment(domain, upgradeValues[domain], "upgrade", debt);
    const steps = upgradeSteps(judgment.judgment as UpgradeJudgment);
    adjustments.push({
      ...judgment,
      direction: "upgrade",
      steps,
      applied: steps > 0 && upgradeEligible,
      reason: steps === 0
        ? "No reviewer upgrade applied."
        : upgradeEligible
          ? "Explicit reviewer upgrade applied to an observational evidence body."
          : "Upgrade retained in the receipt but is ineligible for this study design."
    });
  }

  const baselineCertainty = baselineFor(body.value.studyDesign, body.value.underlyingStudyDesign, debt);
  let level = levelOf(baselineCertainty);
  for (const adjustment of adjustments) if (adjustment.direction === "downgrade" && adjustment.applied) level -= adjustment.steps;
  for (const adjustment of adjustments) if (adjustment.direction === "upgrade" && adjustment.applied) level += adjustment.steps;

  const uniqueDebt = [...new Set(debt)];
  const status: EvidenceCertaintyAssessment["status"] = uniqueDebt.length === 0 ? "complete" : "incomplete";
  const certainty = status === "incomplete" ? "very_low" : certaintyAt(level);
  const retainedNegativeResults = normalizeNegativeResults(raw.negativeResults);
  const contentDigest = digest({ evidenceBody: body.value, reviewerJudgments: raw.reviewerJudgments, negativeResults: retainedNegativeResults });
  const withoutReceipt = {
    method: "grade_inspired_explicit_reviewer_judgments" as const,
    formalGradeCertification: false as const,
    methodVersion: "evidence_certainty/v1" as const,
    status,
    certainty,
    baselineCertainty,
    evidenceBody: body.value,
    adjustments,
    debt: uniqueDebt,
    limitations: [
      "not_a_formal_grade_certification",
      "does_not_infer_from_prestige_metadata_or_llm_output",
      "does_not_validate_reviewer_rationales_or_evidence_locators",
      "does_not_replace_protocol_specific_evidence_review"
    ] as const,
    retainedNegativeResults,
    contentDigest
  };
  return { ...withoutReceipt, receipt: digest(withoutReceipt) };
}

function normalizeEvidenceBody(value: unknown): { value: EvidenceBody; debt: EvidenceCertaintyDebt[] } {
  const body = asRecord(value);
  if (!value || !isRecord(value)) {
    return { value: { id: "", studyDesign: "unknown" }, debt: ["missing_evidence_body"] };
  }
  const studyDesign = isStudyDesign(body.studyDesign) ? body.studyDesign : "unknown";
  const underlyingStudyDesign = isUnderlyingStudyDesign(body.underlyingStudyDesign) ? body.underlyingStudyDesign : undefined;
  const debt: EvidenceCertaintyDebt[] = [];
  if (!nonBlank(body.id)) debt.push("missing_evidence_body_id");
  if (!isStudyDesign(body.studyDesign) || studyDesign === "unknown") debt.push("unknown_or_unsupported_study_design");
  if ((studyDesign === "systematic_review" || studyDesign === "meta_analysis") && !underlyingStudyDesign) {
    debt.push("synthesis_missing_underlying_study_design");
  }
  return {
    value: {
      id: nonBlank(body.id) ? body.id.trim() : "",
      studyDesign,
      ...(underlyingStudyDesign ? { underlyingStudyDesign } : {}),
      ...(nonBlank(body.description) ? { description: body.description.trim() } : {})
    },
    debt
  };
}

function normalizeJudgment(
  domain: DowngradeDomain | UpgradeDomain,
  value: unknown,
  direction: "downgrade" | "upgrade",
  debt: EvidenceCertaintyDebt[]
): Omit<AppliedCertaintyAdjustment, "direction" | "steps" | "applied" | "reason"> {
  if (!isRecord(value)) {
    debt.push(`missing_reviewer_judgment:${domain}`);
    return { domain, judgment: "not_assessable", rationale: "", evidenceLocators: [] };
  }
  const validValue = direction === "downgrade" ? isDowngradeJudgment(value.judgment) : isUpgradeJudgment(value.judgment);
  const rationale = nonBlank(value.rationale) ? value.rationale.trim() : "";
  const evidenceLocators = Array.isArray(value.evidenceLocators) && value.evidenceLocators.every(nonBlank)
    ? value.evidenceLocators.map((locator) => locator.trim())
    : [];
  if (!validValue || !rationale || evidenceLocators.length === 0) {
    debt.push(`ambiguous_reviewer_judgment:${domain}`);
    return { domain, judgment: "not_assessable", rationale, evidenceLocators };
  }
  if (value.judgment === "not_assessable") debt.push(`unresolved_reviewer_judgment:${domain}`);
  return { domain, judgment: value.judgment as DowngradeJudgment | UpgradeJudgment, rationale, evidenceLocators };
}

function baselineFor(
  studyDesign: EvidenceStudyDesign,
  underlyingStudyDesign: EvidenceBody["underlyingStudyDesign"],
  debt: EvidenceCertaintyDebt[]
): EvidenceCertainty {
  const effectiveDesign = studyDesign === "systematic_review" || studyDesign === "meta_analysis" ? underlyingStudyDesign : studyDesign;
  if (effectiveDesign === "randomized_controlled_trial") return "high";
  if (effectiveDesign === "cohort" || effectiveDesign === "case_control") return "low";
  if (effectiveDesign === "cross_sectional" || effectiveDesign === "qualitative" || effectiveDesign === "case_report" || effectiveDesign === "modeling") return "very_low";
  if (!debt.includes("unknown_or_unsupported_study_design")) debt.push("unknown_or_unsupported_study_design");
  return "very_low";
}

function isUpgradeEligible(studyDesign: EvidenceStudyDesign, underlyingStudyDesign: EvidenceBody["underlyingStudyDesign"]): boolean {
  const effectiveDesign = studyDesign === "systematic_review" || studyDesign === "meta_analysis" ? underlyingStudyDesign : studyDesign;
  return effectiveDesign === "cohort" || effectiveDesign === "case_control";
}

function downgradeSteps(judgment: DowngradeJudgment): number {
  return judgment === "serious" ? 1 : judgment === "very_serious" ? 2 : 0;
}

function upgradeSteps(judgment: UpgradeJudgment): number {
  return judgment === "present" ? 1 : 0;
}

function levelOf(certainty: EvidenceCertainty): number {
  return LEVELS.indexOf(certainty);
}

function certaintyAt(level: number): EvidenceCertainty {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, level))];
}

function normalizeNegativeResults(value: unknown): NegativeEvidenceResult[] {
  if (!Array.isArray(value)) return [];
  return value.map((result) => {
    const item = asRecord(result);
    return {
      id: nonBlank(item.id) ? item.id.trim() : "",
      outcome: isNegativeOutcome(item.outcome) ? item.outcome : "other",
      rationale: nonBlank(item.rationale) ? item.rationale.trim() : "",
      evidenceLocators: Array.isArray(item.evidenceLocators) && item.evidenceLocators.every(nonBlank)
        ? item.evidenceLocators.map((locator) => locator.trim())
        : []
    };
  });
}

function digest(value: unknown): string {
  return `sha256:${createHash("sha256").update(stableJson(value), "utf8").digest("hex")}`;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isStudyDesign(value: unknown): value is EvidenceStudyDesign {
  return ["randomized_controlled_trial", "cohort", "case_control", "cross_sectional", "qualitative", "case_report", "modeling", "systematic_review", "meta_analysis", "unknown"].includes(value as string);
}

function isUnderlyingStudyDesign(value: unknown): value is EvidenceBody["underlyingStudyDesign"] {
  return isStudyDesign(value) && value !== "systematic_review" && value !== "meta_analysis";
}

function isDowngradeJudgment(value: unknown): value is DowngradeJudgment {
  return ["not_serious", "serious", "very_serious", "not_assessable"].includes(value as string);
}

function isUpgradeJudgment(value: unknown): value is UpgradeJudgment {
  return ["absent", "present", "not_applicable", "not_assessable"].includes(value as string);
}

function isNegativeOutcome(value: unknown): value is NegativeEvidenceResult["outcome"] {
  return ["no_effect", "harm", "null", "contradictory", "not_confirmed", "other"].includes(value as string);
}

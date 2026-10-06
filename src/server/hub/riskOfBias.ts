import { createHash } from "node:crypto";

export type RiskOfBiasDesign = "randomized_controlled_trial" | "cohort" | "case_control";
export type SignallingAnswer = "yes" | "probably_yes" | "probably_no" | "no" | "no_information" | "not_applicable";
export type RiskOfBiasJudgment = "low" | "some_concerns" | "high" | "no_information";

export interface RiskOfBiasInput {
  sourceId: string;
  design: RiskOfBiasDesign;
  signallingAnswers: Partial<Record<RiskOfBiasDomainId, SignallingAnswer>>;
}

export type RiskOfBiasDomainId =
  | "randomization_process"
  | "deviations_from_intended_interventions"
  | "missing_outcome_data"
  | "measurement_of_outcome"
  | "selection_of_reported_result"
  | "confounding"
  | "selection_of_participants"
  | "classification_of_interventions_or_exposures"
  | "missing_data"
  | "measurement_of_outcomes";

export interface RiskOfBiasDomainAssessment {
  id: RiskOfBiasDomainId;
  label: string;
  signallingQuestion: string;
  signallingAnswer: SignallingAnswer;
  judgment: RiskOfBiasJudgment;
  explanation: string;
}

export interface RiskOfBiasAssessment {
  sourceId: string;
  design: RiskOfBiasDesign;
  domains: RiskOfBiasDomainAssessment[];
  overallJudgment: RiskOfBiasJudgment;
  missingInformationDebt: { count: number; domains: RiskOfBiasDomainId[] };
  method: "deterministic_reviewer_judgment_structurer";
  limitations: readonly ["does_not_infer_from_citation_prestige_or_metadata", "requires_explicit_reviewer_signalling_answers"];
  receipt: string;
}

interface DomainDefinition {
  id: RiskOfBiasDomainId;
  label: string;
  signallingQuestion: string;
}

const RANDOMIZED_TRIAL_DOMAINS: DomainDefinition[] = [
  domain("randomization_process", "Randomization process", "Was the allocation sequence random and concealed until assignment?"),
  domain("deviations_from_intended_interventions", "Deviations from intended interventions", "Were deviations from intended interventions unlikely to affect the outcome?"),
  domain("missing_outcome_data", "Missing outcome data", "Were outcome data available for nearly all participants or missingness unlikely to bias results?"),
  domain("measurement_of_outcome", "Measurement of outcome", "Was outcome measurement appropriate and unlikely to be influenced by knowledge of intervention?"),
  domain("selection_of_reported_result", "Selection of reported result", "Was the reported result selected without evidence of selective reporting?")
];

const OBSERVATIONAL_DOMAINS: DomainDefinition[] = [
  domain("confounding", "Confounding", "Were important baseline and time-varying confounders adequately addressed?"),
  domain("selection_of_participants", "Selection of participants", "Was selection into the study or analysis unlikely to distort the exposure-outcome association?"),
  domain("classification_of_interventions_or_exposures", "Classification of interventions or exposures", "Were interventions or exposures classified accurately enough for the causal question?"),
  domain("deviations_from_intended_interventions", "Deviations from intended interventions", "Were post-baseline deviations handled in a way appropriate to the effect being estimated?"),
  domain("missing_data", "Missing data", "Were missing data unlikely to depend on the true outcome or exposure in a biasing way?"),
  domain("measurement_of_outcomes", "Measurement of outcomes", "Were outcomes measured comparably and without differential ascertainment?"),
  domain("selection_of_reported_result", "Selection of reported result", "Was the reported result selected without evidence of selective reporting?")
];

/**
 * Structures explicit reviewer answers into reproducible risk-of-bias judgments.
 * It deliberately has no title, venue, citation, URL, or prestige inputs.
 */
export function assessRiskOfBias(input: RiskOfBiasInput): RiskOfBiasAssessment {
  const definitions = definitionsFor(input.design);
  const domains = definitions.map((definition) => assessDomain(definition, input.signallingAnswers[definition.id] ?? "no_information"));
  const missingDomains = domains
    .filter((assessment) => assessment.signallingAnswer === "no_information")
    .map((assessment) => assessment.id);
  const assessmentWithoutReceipt = {
    sourceId: input.sourceId,
    design: input.design,
    domains,
    overallJudgment: overallJudgment(domains),
    missingInformationDebt: { count: missingDomains.length, domains: missingDomains },
    method: "deterministic_reviewer_judgment_structurer" as const,
    limitations: [
      "does_not_infer_from_citation_prestige_or_metadata",
      "requires_explicit_reviewer_signalling_answers"
    ] as const
  };

  return { ...assessmentWithoutReceipt, receipt: receiptFor(assessmentWithoutReceipt) };
}

function definitionsFor(design: RiskOfBiasDesign) {
  return design === "randomized_controlled_trial" ? RANDOMIZED_TRIAL_DOMAINS : OBSERVATIONAL_DOMAINS;
}

function assessDomain(definition: DomainDefinition, signallingAnswer: SignallingAnswer): RiskOfBiasDomainAssessment {
  const judgment = judgmentFor(signallingAnswer);
  return {
    ...definition,
    signallingAnswer,
    judgment,
    explanation: explanationFor(signallingAnswer, judgment)
  };
}

function judgmentFor(answer: SignallingAnswer): RiskOfBiasJudgment {
  if (answer === "yes" || answer === "probably_yes") return "low";
  if (answer === "probably_no") return "some_concerns";
  if (answer === "no") return "high";
  return "no_information";
}

function explanationFor(answer: SignallingAnswer, judgment: RiskOfBiasJudgment) {
  if (answer === "not_applicable") return "The reviewer marked this signalling question not applicable; no risk judgment is inferred.";
  if (answer === "no_information") return "The reviewer supplied no information for this signalling question; the domain remains unresolved.";
  return `The reviewer answered ${answer}; the deterministic rule assigns ${judgment}.`;
}

function overallJudgment(domains: RiskOfBiasDomainAssessment[]): RiskOfBiasJudgment {
  const applicable = domains.filter((domain) => domain.signallingAnswer !== "not_applicable");
  if (applicable.some((domain) => domain.judgment === "high")) return "high";
  if (applicable.some((domain) => domain.judgment === "some_concerns")) return "some_concerns";
  if (applicable.some((domain) => domain.judgment === "no_information")) return "no_information";
  return applicable.length ? "low" : "no_information";
}

function receiptFor(value: unknown) {
  return `sha256:${createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex")}`;
}

function domain(id: RiskOfBiasDomainId, label: string, signallingQuestion: string): DomainDefinition {
  return { id, label, signallingQuestion };
}

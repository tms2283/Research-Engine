/**
 * Conservative source appraisal.
 *
 * This module classifies what a source appears to be. It never upgrades a
 * source to "trustworthy" merely because it came from an academic index or a
 * familiar domain. Retraction and risk-of-bias states stay explicitly
 * unresolved until authoritative metadata or a reviewer supplies them.
 */

export type PublicationStage =
  | "preprint"
  | "peer_reviewed"
  | "official_record"
  | "registered_protocol"
  | "published_unverified"
  | "unknown";

export type EvidenceClass =
  | "evidence_synthesis"
  | "primary_empirical"
  | "primary_record"
  | "scholarly_analysis"
  | "unreviewed_research"
  | "secondary"
  | "unknown";

export type StudyDesign =
  | "meta_analysis"
  | "systematic_review"
  | "randomized_controlled_trial"
  | "cohort"
  | "case_control"
  | "cross_sectional"
  | "qualitative"
  | "case_report"
  | "modeling"
  | "registered_protocol"
  | "dataset"
  | "unknown";

export type RetractionStatus = "retracted" | "expression_of_concern" | "not_checked";
export type RiskOfBias = "low" | "some_concerns" | "high" | "not_assessed";
export type SourceUsability = "usable_with_caveats" | "review_required" | "exclude_by_default";

export interface SourceAppraisalInput {
  title: string;
  abstract?: string | null;
  uri?: string | null;
  trustLabel?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface SourceAppraisal {
  publicationStage: PublicationStage;
  evidenceClass: EvidenceClass;
  studyDesign: StudyDesign;
  retractionStatus: RetractionStatus;
  riskOfBias: RiskOfBias;
  usability: SourceUsability;
  requiresHumanReview: boolean;
  signals: string[];
  warnings: string[];
  basis: "metadata_and_text_heuristic";
}

export function appraiseSource(input: SourceAppraisalInput): SourceAppraisal {
  const metadata = input.metadata ?? {};
  const text = searchableText(input, metadata);
  const signals: string[] = [];
  const warnings: string[] = [];

  if (input.trustLabel) signals.push(`inherited_trust_label:${input.trustLabel}`);

  const retractionStatus = detectRetraction(text, metadata, signals, warnings);
  const studyDesign = detectStudyDesign(text, metadata, signals);
  const publicationStage = detectPublicationStage(input.uri, text, metadata, signals);
  const evidenceClass = classifyEvidence(publicationStage, studyDesign, input.trustLabel, text);
  const riskOfBias = detectRiskOfBias(retractionStatus, metadata, warnings);

  if (publicationStage === "preprint") warnings.push("preprint_not_peer_reviewed");
  if (requiresBiasAssessment(evidenceClass) && riskOfBias === "not_assessed") {
    warnings.push("risk_of_bias_not_assessed");
  }

  const usability = determineUsability(retractionStatus, publicationStage, evidenceClass, riskOfBias);

  return {
    publicationStage,
    evidenceClass,
    studyDesign,
    retractionStatus,
    riskOfBias,
    usability,
    requiresHumanReview: usability !== "usable_with_caveats" || riskOfBias === "not_assessed",
    signals: unique(signals),
    warnings: unique(warnings),
    basis: "metadata_and_text_heuristic"
  };
}

function searchableText(input: SourceAppraisalInput, metadata: Record<string, unknown>): string {
  const metadataText = [
    metadata.sourceType,
    metadata.publicationType,
    metadata.studyDesign,
    metadata.venue,
    metadata.journal,
    metadata.publisher,
    metadata.retractionStatus
  ].filter(isScalar).join(" ");
  return `${input.title} ${input.abstract ?? ""} ${input.uri ?? ""} ${metadataText}`.toLowerCase();
}

function detectRetraction(
  text: string,
  metadata: Record<string, unknown>,
  signals: string[],
  warnings: string[]
): RetractionStatus {
  const status = String(metadata.retractionStatus ?? "").toLowerCase();
  if (metadata.retracted === true || status === "retracted" || /\bretracted\b/.test(text)) {
    signals.push("explicit_retraction_signal");
    warnings.push("retracted_source");
    return "retracted";
  }
  if (metadata.expressionOfConcern === true || status.includes("expression_of_concern") || /expression of concern/.test(text)) {
    signals.push("expression_of_concern_signal");
    warnings.push("expression_of_concern");
    return "expression_of_concern";
  }
  warnings.push("retraction_status_not_checked");
  return "not_checked";
}

function detectStudyDesign(text: string, metadata: Record<string, unknown>, signals: string[]): StudyDesign {
  const explicit = normalizeStudyDesign(metadata.studyDesign);
  if (explicit !== "unknown") {
    signals.push(`explicit_study_design:${explicit}`);
    return explicit;
  }

  const patterns: Array<[StudyDesign, RegExp]> = [
    ["meta_analysis", /\bmeta[- ]analys(?:is|es)\b/],
    ["systematic_review", /\bsystematic review\b/],
    ["randomized_controlled_trial", /\b(randomi[sz]ed controlled trial|randomly assigned|placebo[- ]controlled)\b/],
    ["case_control", /\bcase[- ]control(?:led)?\b/],
    ["cross_sectional", /\bcross[- ]sectional\b/],
    ["cohort", /\b(prospective|retrospective|longitudinal)?\s*cohort\b/],
    ["qualitative", /\b(qualitative|thematic analysis|focus groups?|semi[- ]structured interviews?)\b/],
    ["case_report", /\bcase (report|series)\b/],
    ["registered_protocol", /\b(study|review|trial) protocol\b|clinicaltrials\.gov/],
    ["dataset", /\b(dataset|data set|data release|data repository)\b/],
    ["modeling", /\b(simulation|computational model|mathematical model|forecasting model)\b/]
  ];

  const detected = patterns.find(([, pattern]) => pattern.test(text))?.[0] ?? "unknown";
  if (detected !== "unknown") signals.push(`heuristic_study_design:${detected}`);
  return detected;
}

function normalizeStudyDesign(value: unknown): StudyDesign {
  if (typeof value !== "string") return "unknown";
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const aliases: Record<string, StudyDesign> = {
    meta_analysis: "meta_analysis",
    systematic_review: "systematic_review",
    randomized_controlled_trial: "randomized_controlled_trial",
    randomised_controlled_trial: "randomized_controlled_trial",
    rct: "randomized_controlled_trial",
    cohort: "cohort",
    case_control: "case_control",
    cross_sectional: "cross_sectional",
    qualitative: "qualitative",
    case_report: "case_report",
    modeling: "modeling",
    modelling: "modeling",
    protocol: "registered_protocol",
    dataset: "dataset"
  };
  return aliases[normalized] ?? "unknown";
}

function detectPublicationStage(
  uri: string | null | undefined,
  text: string,
  metadata: Record<string, unknown>,
  signals: string[]
): PublicationStage {
  const explicit = String(metadata.publicationStage ?? "").toLowerCase();
  if (explicit === "preprint") return "preprint";
  if (explicit === "peer_reviewed" || explicit === "peer-reviewed") return "peer_reviewed";
  if (explicit === "official_record") return "official_record";
  if (explicit === "registered_protocol") return "registered_protocol";

  if (metadata.peerReviewed === true) {
    signals.push("peer_reviewed_metadata");
    return "peer_reviewed";
  }

  const lowerUri = (uri ?? "").toLowerCase();
  if (/arxiv\.org|biorxiv\.org|medrxiv\.org|ssrn\.com|chemrxiv\.org/.test(lowerUri) || /\bpreprint\b/.test(text)) {
    signals.push("preprint_repository");
    return "preprint";
  }
  if (/clinicaltrials\.gov/.test(lowerUri) || /\bregistered protocol\b/.test(text)) {
    signals.push("registry_record");
    return "registered_protocol";
  }
  if (isOfficialRecord(lowerUri, metadata, text)) {
    signals.push("official_record_metadata");
    return "official_record";
  }
  if (metadata.venue || metadata.journal || metadata.publicationDate) {
    signals.push("publication_metadata_without_review_status");
    return "published_unverified";
  }
  return "unknown";
}

function isOfficialRecord(uri: string, metadata: Record<string, unknown>, text: string): boolean {
  const sourceType = String(metadata.sourceType ?? "").toLowerCase();
  return sourceType === "dataset"
    || sourceType === "government_record"
    || /\b(dataset|official record|regulatory filing)\b/.test(text)
    || /(^|\.)gov(?:\/|$)/.test(uri);
}

function classifyEvidence(
  stage: PublicationStage,
  design: StudyDesign,
  trustLabel: string | null | undefined,
  text: string
): EvidenceClass {
  if (design === "meta_analysis" || design === "systematic_review") return "evidence_synthesis";
  if (["randomized_controlled_trial", "cohort", "case_control", "cross_sectional", "qualitative", "case_report", "modeling"].includes(design)) {
    return stage === "preprint" ? "unreviewed_research" : "primary_empirical";
  }
  if (design === "dataset" || design === "registered_protocol" || stage === "official_record" || stage === "registered_protocol") {
    return "primary_record";
  }
  if (stage === "preprint") return "unreviewed_research";
  if (stage === "peer_reviewed" || stage === "published_unverified") return "scholarly_analysis";
  if (trustLabel === "web_secondary" || /\b(review|commentary|news|encyclopedia)\b/.test(text)) return "secondary";
  return "unknown";
}

function detectRiskOfBias(
  retractionStatus: RetractionStatus,
  metadata: Record<string, unknown>,
  warnings: string[]
): RiskOfBias {
  if (retractionStatus === "retracted") return "high";
  const explicit = String(metadata.riskOfBias ?? "").trim().toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");
  if (explicit === "low") return "low";
  if (explicit === "some_concerns" || explicit === "moderate") return "some_concerns";
  if (explicit === "high") return "high";
  if (retractionStatus === "expression_of_concern") {
    warnings.push("risk_elevated_by_expression_of_concern");
    return "high";
  }
  return "not_assessed";
}

function requiresBiasAssessment(evidenceClass: EvidenceClass): boolean {
  return evidenceClass === "evidence_synthesis"
    || evidenceClass === "primary_empirical"
    || evidenceClass === "unreviewed_research";
}

function determineUsability(
  retractionStatus: RetractionStatus,
  stage: PublicationStage,
  evidenceClass: EvidenceClass,
  riskOfBias: RiskOfBias
): SourceUsability {
  if (retractionStatus === "retracted") return "exclude_by_default";
  if (retractionStatus === "expression_of_concern" || riskOfBias === "high") return "review_required";
  if (stage === "unknown" || stage === "preprint" || evidenceClass === "unknown" || riskOfBias === "not_assessed") {
    return "review_required";
  }
  return "usable_with_caveats";
}

function isScalar(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

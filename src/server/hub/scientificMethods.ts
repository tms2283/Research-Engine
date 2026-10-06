import { createHash } from "node:crypto";

export type ReviewStudyDesign =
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

export interface ReviewRecord {
  id: string;
  title: string;
  abstract?: string | null;
  year?: number | null;
  studyDesign?: ReviewStudyDesign | null;
  peerReviewed?: boolean | null;
  retracted?: boolean | null;
}

export interface ScreeningCriteria {
  requiredTerms?: readonly string[];
  excludedTerms?: readonly string[];
  minYear?: number;
  maxYear?: number;
  allowedStudyDesigns?: readonly ReviewStudyDesign[];
  requirePeerReviewed?: boolean;
  excludeRetracted?: boolean;
}

export interface ScreeningDecision {
  recordId: string;
  title: string;
  decision: "include" | "exclude";
  reasons: string[];
}

export interface SystematicReviewScreeningResult {
  included: ScreeningDecision[];
  excluded: ScreeningDecision[];
  duplicates: Array<{ duplicateRecordId: string; canonicalRecordId: string; normalizedTitle: string }>;
  flow: {
    identified: number;
    duplicatesRemoved: number;
    screened: number;
    excluded: number;
    included: number;
  };
  receipt: {
    method: "deterministic_systematic_review_screening";
    criteriaHash: string;
    criteria: Required<Pick<ScreeningCriteria, "requiredTerms" | "excludedTerms" | "allowedStudyDesigns">> & ScreeningCriteria;
    warning: string;
  };
}

/**
 * Applies declared criteria to metadata records and emits every exclusion
 * reason. This is an auditable first-pass screen, not a substitute for two
 * independent human reviewers or a full risk-of-bias assessment.
 */
export function screenSystematicReview(input: {
  records: readonly ReviewRecord[];
  criteria: ScreeningCriteria;
}): SystematicReviewScreeningResult {
  const criteria = normalizeCriteria(input.criteria);
  const canonicalByTitle = new Map<string, ReviewRecord>();
  const records: ReviewRecord[] = [];
  const duplicates: SystematicReviewScreeningResult["duplicates"] = [];

  for (const record of input.records) {
    validateReviewRecord(record);
    const normalizedTitle = normalizeForMatch(record.title);
    const canonical = canonicalByTitle.get(normalizedTitle);
    if (canonical) {
      duplicates.push({ duplicateRecordId: record.id, canonicalRecordId: canonical.id, normalizedTitle });
      continue;
    }
    canonicalByTitle.set(normalizedTitle, record);
    records.push(record);
  }

  const decisions = records.map((record) => screenRecord(record, criteria));
  const included = decisions.filter((decision) => decision.decision === "include");
  const excluded = decisions.filter((decision) => decision.decision === "exclude");

  return {
    included,
    excluded,
    duplicates,
    flow: {
      identified: input.records.length,
      duplicatesRemoved: duplicates.length,
      screened: records.length,
      excluded: excluded.length,
      included: included.length
    },
    receipt: {
      method: "deterministic_systematic_review_screening",
      criteriaHash: createHash("sha256").update(stableJson(criteria)).digest("hex").slice(0, 16),
      criteria,
      warning: "Screening decisions are deterministic metadata decisions; independent reviewer adjudication and full-text screening remain required."
    }
  };
}

function normalizeCriteria(criteria: ScreeningCriteria) {
  if (criteria.minYear !== undefined && !Number.isInteger(criteria.minYear)) throw new Error("minYear must be an integer");
  if (criteria.maxYear !== undefined && !Number.isInteger(criteria.maxYear)) throw new Error("maxYear must be an integer");
  if (criteria.minYear !== undefined && criteria.maxYear !== undefined && criteria.minYear > criteria.maxYear) {
    throw new Error("minYear must not exceed maxYear");
  }
  return {
    ...criteria,
    requiredTerms: uniqueNormalized(criteria.requiredTerms),
    excludedTerms: uniqueNormalized(criteria.excludedTerms),
    allowedStudyDesigns: [...new Set(criteria.allowedStudyDesigns ?? [])]
  };
}

function validateReviewRecord(record: ReviewRecord): void {
  if (!record.id.trim()) throw new Error("review record id must not be empty");
  if (!record.title.trim()) throw new Error(`review record ${record.id} title must not be empty`);
  if (record.year !== undefined && record.year !== null && !Number.isInteger(record.year)) {
    throw new Error(`review record ${record.id} year must be an integer`);
  }
}

function screenRecord(record: ReviewRecord, criteria: ReturnType<typeof normalizeCriteria>): ScreeningDecision {
  const corpus = normalizeForMatch(`${record.title} ${record.abstract ?? ""}`);
  const reasons: string[] = [];

  for (const term of criteria.requiredTerms) {
    if (!corpus.includes(term)) reasons.push(`missing_required_term:${term}`);
  }
  for (const term of criteria.excludedTerms) {
    if (corpus.includes(term)) reasons.push(`excluded_term:${term}`);
  }
  if (criteria.minYear !== undefined && (record.year === undefined || record.year === null || record.year < criteria.minYear)) {
    reasons.push(record.year === undefined || record.year === null ? "publication_year_missing" : `published_before:${criteria.minYear}`);
  }
  if (criteria.maxYear !== undefined && (record.year === undefined || record.year === null || record.year > criteria.maxYear)) {
    reasons.push(record.year === undefined || record.year === null ? "publication_year_missing" : `published_after:${criteria.maxYear}`);
  }
  if (criteria.allowedStudyDesigns.length > 0 && (!record.studyDesign || !criteria.allowedStudyDesigns.includes(record.studyDesign))) {
    reasons.push(record.studyDesign ? `study_design_not_allowed:${record.studyDesign}` : "study_design_missing");
  }
  if (criteria.requirePeerReviewed && record.peerReviewed !== true) reasons.push("peer_review_status_not_confirmed");
  if (criteria.excludeRetracted && record.retracted === true) reasons.push("retracted");

  return {
    recordId: record.id,
    title: record.title,
    decision: reasons.length === 0 ? "include" : "exclude",
    reasons
  };
}

export interface EffectEstimate {
  id: string;
  effect: number;
  standardError: number;
}

export interface MetaAnalysisResult {
  model: "fixed" | "random";
  pooledEffect: number;
  standardError: number;
  confidenceInterval: { level: number; lower: number; upper: number };
  weights: Array<{ id: string; weight: number; normalizedWeight: number }>;
  heterogeneity: { q: number; degreesOfFreedom: number; iSquared: number; tauSquared: number };
  receipt: {
    formula: "inverse_variance_fixed_effect" | "dersimonian_laird_random_effects";
    studyIds: string[];
    effectScale: "user_supplied_common_scale";
    assumptions: string[];
  };
}

/** Executes inverse-variance fixed effect or DerSimonian-Laird random effects. */
export function runMetaAnalysis(input: {
  estimates: readonly EffectEstimate[];
  model: "fixed" | "random";
  confidenceLevel?: number;
}): MetaAnalysisResult {
  if (input.estimates.length < 2) throw new Error("Meta-analysis requires at least two independent estimates");
  const ids = new Set<string>();
  for (const estimate of input.estimates) {
    if (!estimate.id.trim()) throw new Error("Estimate id must not be empty");
    if (ids.has(estimate.id)) throw new Error("Estimate ids must be unique to avoid double-counting a study");
    ids.add(estimate.id);
    if (!Number.isFinite(estimate.effect)) throw new Error(`effect must be finite for ${estimate.id}`);
    if (!Number.isFinite(estimate.standardError) || estimate.standardError <= 0) {
      throw new Error(`standardError must be finite and greater than zero for ${estimate.id}`);
    }
  }
  const confidenceLevel = input.confidenceLevel ?? 0.95;
  if (!Number.isFinite(confidenceLevel) || confidenceLevel <= 0 || confidenceLevel >= 1) {
    throw new Error("confidenceLevel must be strictly between zero and one");
  }

  const fixedWeights = input.estimates.map((estimate) => 1 / (estimate.standardError ** 2));
  const fixedEffect = weightedMean(input.estimates, fixedWeights);
  const q = input.estimates.reduce((sum, estimate, index) => (
    sum + fixedWeights[index] * ((estimate.effect - fixedEffect) ** 2)
  ), 0);
  const degreesOfFreedom = input.estimates.length - 1;
  const sumWeight = sum(fixedWeights);
  const c = sumWeight - sum(fixedWeights.map((weight) => weight ** 2)) / sumWeight;
  const tauSquared = input.model === "random" && c > 0 ? Math.max(0, (q - degreesOfFreedom) / c) : 0;
  const analysisWeights = input.model === "random"
    ? input.estimates.map((estimate) => 1 / ((estimate.standardError ** 2) + tauSquared))
    : fixedWeights;
  const pooledEffect = weightedMean(input.estimates, analysisWeights);
  const standardError = Math.sqrt(1 / sum(analysisWeights));
  const z = inverseStandardNormal(0.5 + confidenceLevel / 2);

  return {
    model: input.model,
    pooledEffect,
    standardError,
    confidenceInterval: {
      level: confidenceLevel,
      lower: pooledEffect - z * standardError,
      upper: pooledEffect + z * standardError
    },
    weights: input.estimates.map((estimate, index) => ({
      id: estimate.id,
      weight: analysisWeights[index],
      normalizedWeight: analysisWeights[index] / sum(analysisWeights)
    })),
    heterogeneity: {
      q,
      degreesOfFreedom,
      iSquared: q <= 0 ? 0 : Math.max(0, ((q - degreesOfFreedom) / q) * 100),
      tauSquared
    },
    receipt: {
      formula: input.model === "random" ? "dersimonian_laird_random_effects" : "inverse_variance_fixed_effect",
      studyIds: input.estimates.map((estimate) => estimate.id),
      effectScale: "user_supplied_common_scale",
      assumptions: [
        "Each estimate represents an independent study or independent analysis unit.",
        "Effects and standard errors use a common, correctly transformed scale.",
        input.model === "random"
          ? "Between-study variance uses the DerSimonian-Laird moment estimator."
          : "All studies estimate one common underlying effect."
      ]
    }
  };
}

function weightedMean(estimates: readonly EffectEstimate[], weights: readonly number[]): number {
  const totalWeight = sum(weights);
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) throw new Error("Meta-analysis produced an invalid total weight");
  return estimates.reduce((total, estimate, index) => total + estimate.effect * weights[index], 0) / totalWeight;
}

export interface BayesianEvidence {
  id: string;
  likelihoodRatio: number;
}

export interface BayesianUpdateResult {
  priorProbability: number;
  priorOdds: number;
  posteriorOdds: number;
  posteriorProbability: number;
  trajectory: Array<{
    evidenceId: string;
    likelihoodRatio: number;
    priorOdds: number;
    posteriorOdds: number;
    posteriorProbability: number;
  }>;
  receipt: { formula: "odds_times_likelihood_ratio"; evidenceIds: string[]; assumption: string };
}

/** Executes a transparent odds-form Bayesian update with caller-supplied likelihood ratios. */
export function bayesianUpdate(input: {
  priorProbability: number;
  evidence: readonly BayesianEvidence[];
}): BayesianUpdateResult {
  if (!Number.isFinite(input.priorProbability) || input.priorProbability <= 0 || input.priorProbability >= 1) {
    throw new Error("priorProbability must be strictly between zero and one");
  }
  const evidenceIds = new Set<string>();
  for (const evidence of input.evidence) {
    if (!evidence.id.trim()) throw new Error("Bayesian evidence id must not be empty");
    if (evidenceIds.has(evidence.id)) throw new Error("Bayesian evidence ids must be unique");
    evidenceIds.add(evidence.id);
    if (!Number.isFinite(evidence.likelihoodRatio) || evidence.likelihoodRatio <= 0) {
      throw new Error(`likelihoodRatio must be finite and greater than zero for ${evidence.id}`);
    }
  }

  const priorOdds = probabilityToOdds(input.priorProbability);
  let currentOdds = priorOdds;
  const trajectory = input.evidence.map((evidence) => {
    const before = currentOdds;
    currentOdds *= evidence.likelihoodRatio;
    return {
      evidenceId: evidence.id,
      likelihoodRatio: evidence.likelihoodRatio,
      priorOdds: before,
      posteriorOdds: currentOdds,
      posteriorProbability: oddsToProbability(currentOdds)
    };
  });

  return {
    priorProbability: input.priorProbability,
    priorOdds,
    posteriorOdds: currentOdds,
    posteriorProbability: oddsToProbability(currentOdds),
    trajectory,
    receipt: {
      formula: "odds_times_likelihood_ratio",
      evidenceIds: input.evidence.map((evidence) => evidence.id),
      assumption: "Sequential multiplication assumes valid likelihood ratios and conditional independence of the evidence given the hypothesis."
    }
  };
}

export type ResearchQuestionKind = "intervention_effect" | "causal" | "forecast" | "descriptive";
export type MethodExecution = "native" | "guided";

export interface ResearchMethodPlan {
  questionKind: ResearchQuestionKind;
  methods: Array<{
    id: string;
    name: string;
    execution: MethodExecution;
    reason: string;
    prerequisites: string[];
  }>;
  warnings: string[];
}

/** Chooses applicable methods while clearly separating executable code from guidance. */
export function planResearchMethods(input: {
  question: string;
  hasEffectEstimates?: boolean;
  hasLongitudinalOutcome?: boolean;
}): ResearchMethodPlan {
  const question = input.question.trim();
  if (question.length < 2) throw new Error("question must contain at least two characters");
  const lower = question.toLowerCase();
  const intervention = /\b(does|effect|effective|treatment|intervention|placebo|outcome|mortality|risk)\b/.test(lower);
  const causal = /\b(cause|causal|because|lead(?:s)? to|impact)\b/.test(lower);
  const forecast = /\b(predict|forecast|will|probability|chance|by \d{4})\b/.test(lower);
  const questionKind: ResearchQuestionKind = intervention
    ? "intervention_effect"
    : causal
      ? "causal"
      : forecast
        ? "forecast"
        : "descriptive";

  const methods: ResearchMethodPlan["methods"] = [
    {
      id: "systematic_review_screening",
      name: "Systematic review screening",
      execution: "native",
      reason: "A declared, reproducible evidence-selection process reduces cherry-picking.",
      prerequisites: ["candidate records", "explicit inclusion and exclusion criteria"]
    }
  ];

  if (questionKind === "intervention_effect") {
    methods.push({
      id: "risk_of_bias",
      name: "Risk-of-bias assessment",
      execution: "guided",
      reason: "Effect conclusions depend on study validity, not publication count.",
      prerequisites: ["full study reports", "domain-appropriate appraisal instrument", "qualified reviewer"]
    });
    if (input.hasEffectEstimates) {
      methods.push({
        id: "meta_analysis",
        name: "Meta-analysis",
        execution: "native",
        reason: "Compatible effect estimates can be pooled with explicit heterogeneity.",
        prerequisites: ["two or more independent estimates", "common effect scale", "standard errors"]
      });
    }
  } else if (questionKind === "causal") {
    methods.push({
      id: "causal_dag",
      name: "Causal DAG and adjustment-set review",
      execution: "guided",
      reason: "Causal questions require assumptions about confounding and selection to be explicit.",
      prerequisites: ["variables", "temporal ordering", "causal assumptions", "domain review"]
    });
  } else if (questionKind === "forecast") {
    methods.push({
      id: "bayesian_update",
      name: "Bayesian evidence update",
      execution: "native",
      reason: "Forecast confidence can be updated from explicit priors and likelihood ratios.",
      prerequisites: ["prior probability", "defensible likelihood ratios"]
    });
    methods.push({
      id: "forecast_shadow",
      name: "Resolvable forecast shadow",
      execution: "guided",
      reason: "The recommendation needs a dated outcome before calibration can be measured.",
      prerequisites: ["dated resolvable expectation", "resolution source"]
    });
  }

  const warnings = methods.some((method) => method.execution === "guided")
    ? ["Guided methods require a qualified reviewer; Scholar does not claim they were executed."]
    : [];
  if (input.hasLongitudinalOutcome === false && questionKind === "causal") {
    warnings.push("Cross-sectional evidence alone cannot establish temporal causal ordering.");
  }

  return { questionKind, methods, warnings };
}

function probabilityToOdds(probability: number): number {
  return probability / (1 - probability);
}

function oddsToProbability(odds: number): number {
  if (odds === Number.POSITIVE_INFINITY) return 1;
  return odds / (1 + odds);
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function uniqueNormalized(values: readonly string[] | undefined): string[] {
  return [...new Set((values ?? []).map(normalizeForMatch).filter(Boolean))];
}

function normalizeForMatch(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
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

/** Acklam inverse-normal approximation; accurate enough for confidence bounds. */
function inverseStandardNormal(probability: number): number {
  if (probability <= 0 || probability >= 1) throw new Error("normal quantile probability must be strictly between zero and one");
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const low = 0.02425;
  const high = 1 - low;
  if (probability < low) {
    const q = Math.sqrt(-2 * Math.log(probability));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (probability > high) return -inverseStandardNormal(1 - probability);
  const q = probability - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
    / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

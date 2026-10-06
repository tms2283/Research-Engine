import { createHash } from "node:crypto";

/** A study-level estimate already expressed on one compatible effect scale. */
export interface MetaSensitivityEstimate {
  id: string;
  effect: number;
  standardError: number;
}

export interface MetaSensitivityThresholds {
  /** Flag a leave-one-out change at or above this many baseline pooled SEs. */
  pooledEffectShiftStandardErrors?: number;
  /** Flag a random-effects tau-squared change at or above this relative amount. */
  tauSquaredRelativeChange?: number;
  /** Exploratory threshold for the Egger intercept test. */
  eggerAlpha?: number;
}

export interface MetaSensitivityInput {
  estimates: readonly MetaSensitivityEstimate[];
  confidenceLevel?: number;
  thresholds?: MetaSensitivityThresholds;
  /**
   * A complete, caller-declared permutation of study ids. No date, prestige,
   * or model-derived ordering is inferred by this module.
   */
  cumulativeOrder?: readonly string[];
}

export interface PooledMetaEstimate {
  model: "fixed" | "dersimonian_laird_random";
  k: number;
  pooledEffect: number;
  standardError: number;
  confidenceInterval: { level: number; lower: number; upper: number; includesNull: boolean };
  heterogeneity: { q: number; degreesOfFreedom: number; iSquared: number; tauSquared: number };
}

export interface LeaveOneOutResult {
  omittedStudyId: string;
  remainingStudies: number;
  fixed: PooledMetaEstimate;
  random: PooledMetaEstimate;
  diagnostics: {
    fixedPooledEffectShift: number;
    fixedShiftInBaselineStandardErrors: number;
    randomPooledEffectShift: number;
    randomShiftInBaselineStandardErrors: number;
    randomTauSquaredRelativeChange: number | null;
    influentialForFixed: boolean;
    influentialForRandom: boolean;
    flags: string[];
  };
}

export interface MetaSensitivityResult {
  studyCount: number;
  fixed: PooledMetaEstimate;
  random: PooledMetaEstimate;
  leaveOneOut: {
    status: "available" | "unavailable";
    reason?: string;
    thresholds: Required<MetaSensitivityThresholds>;
    analyses: LeaveOneOutResult[];
  };
  predictionInterval: {
    status: "available" | "unavailable";
    level: number;
    degreesOfFreedom: number | null;
    lower?: number;
    upper?: number;
    criticalValue?: number;
    reason?: string;
    limitations: string[];
  };
  funnelAsymmetry: {
    status: "available" | "unavailable";
    method: "egger_linear_regression_intercept";
    exploratory: true;
    causalInterpretation: "not_causal";
    intercept?: number;
    standardError?: number;
    tStatistic?: number;
    degreesOfFreedom?: number;
    pValueTwoSided?: number;
    threshold?: number;
    finding?: "exploratory_asymmetry_signal" | "no_exploratory_asymmetry_signal";
    reason?: string;
    limitations: string[];
  };
  cumulative?: {
    declaredOrder: string[];
    analyses: Array<{
      throughStudyId: string;
      k: number;
      status: "available" | "unavailable";
      reason?: string;
      fixed?: PooledMetaEstimate;
      random?: PooledMetaEstimate;
    }>;
  };
  assumptions: string[];
  debt: string[];
  retainedNegativeOrNullResults: string[];
  receipt: {
    schemaVersion: 1;
    method: "bounded_meta_analytic_sensitivity";
    methodVersion: "1.0.0";
    inputDigest: string;
    outputDigest: string;
    bounds: { minStudies: 2; maxStudies: 1000; eggerMinimumStudies: 10; predictionIntervalMinimumStudies: 3 };
    formulas: {
      fixed: "w_i=1/se_i^2; mu=sum(w_i*y_i)/sum(w_i); se(mu)=sqrt(1/sum(w_i))";
      dersimonianLaird: "Q=sum(w_i*(y_i-mu_fixed)^2); tau^2=max(0,(Q-(k-1))/(sum(w_i)-sum(w_i^2)/sum(w_i))); w_i*=1/(se_i^2+tau^2)";
      predictionInterval: "mu_random +/- t_(k-2,1-(1-level)/2)*sqrt(tau^2+se(mu_random)^2)";
      egger: "SND_i=y_i/se_i=beta_0+beta_1*(1/se_i)+epsilon_i; two-sided t test of beta_0 with df=k-2";
    };
    digest: string;
  };
}

const MAX_STUDIES = 1_000;
const DEFAULT_THRESHOLDS: Required<MetaSensitivityThresholds> = {
  pooledEffectShiftStandardErrors: 1,
  tauSquaredRelativeChange: 0.5,
  eggerAlpha: 0.1
};

/**
 * Deterministic meta-analytic sensitivity analysis. This intentionally uses
 * only supplied effects, standard errors, and an optional declared order.
 * It does not infer study quality, publication status, prestige, or evidence
 * from language-model output.
 */
export function runMetaSensitivity(input: MetaSensitivityInput): MetaSensitivityResult {
  const estimates = normalizeEstimates(input.estimates);
  const confidenceLevel = normalizeProbability(input.confidenceLevel ?? 0.95, "confidenceLevel");
  const thresholds = normalizeThresholds(input.thresholds);
  const cumulativeOrder = input.cumulativeOrder === undefined ? undefined : normalizeCumulativeOrder(input.cumulativeOrder, estimates);

  const fixed = pool(estimates, "fixed", confidenceLevel);
  const random = pool(estimates, "dersimonian_laird_random", confidenceLevel);
  const leaveOneOut = calculateLeaveOneOut(estimates, confidenceLevel, thresholds, fixed, random);
  const predictionInterval = calculatePredictionInterval(random, confidenceLevel);
  const funnelAsymmetry = calculateEgger(estimates, thresholds.eggerAlpha);
  const cumulative = cumulativeOrder === undefined ? undefined : calculateCumulative(cumulativeOrder, estimates, confidenceLevel);
  const assumptions = [
    "Each supplied estimate is an independent analysis unit; correlated, overlapping, or multiply reported samples must be resolved before pooling.",
    "Effects and standard errors are on one correctly transformed, user-supplied common scale.",
    "Fixed-effect pooling assumes one common underlying effect; random-effects pooling uses the DerSimonian-Laird moment estimator.",
    "Normal confidence intervals and the prediction interval are approximations whose adequacy depends on the effect metric and study-level uncertainty estimates.",
    "No LLM judgment, study prestige, journal status, or inferred quality enters any calculation."
  ];
  const debt = [
    "No risk-of-bias, dependence, outcome-reporting, or effect-scale compatibility assessment is performed by this numerical module.",
    "DerSimonian-Laird tau-squared may be imprecise, especially with few studies or substantial heterogeneity.",
    "Trim-and-fill is intentionally not implemented; it can be unreliable and would not establish missing-study mechanisms."
  ];
  const retainedNegativeOrNullResults = retainedResults(fixed, random, leaveOneOut, funnelAsymmetry);
  const withoutReceipt = {
    studyCount: estimates.length,
    fixed,
    random,
    leaveOneOut,
    predictionInterval,
    funnelAsymmetry,
    ...(cumulative ? { cumulative } : {}),
    assumptions,
    debt,
    retainedNegativeOrNullResults
  };
  const inputDigest = digest({
    schemaVersion: 1,
    method: "bounded_meta_analytic_sensitivity",
    methodVersion: "1.0.0",
    estimates,
    confidenceLevel,
    thresholds,
    ...(cumulativeOrder ? { cumulativeOrder } : {})
  });
  const outputDigest = digest(withoutReceipt);
  const receiptBase = {
    schemaVersion: 1 as const,
    method: "bounded_meta_analytic_sensitivity" as const,
    methodVersion: "1.0.0" as const,
    inputDigest,
    outputDigest,
    bounds: { minStudies: 2 as const, maxStudies: 1000 as const, eggerMinimumStudies: 10 as const, predictionIntervalMinimumStudies: 3 as const },
    formulas: {
      fixed: "w_i=1/se_i^2; mu=sum(w_i*y_i)/sum(w_i); se(mu)=sqrt(1/sum(w_i))" as const,
      dersimonianLaird: "Q=sum(w_i*(y_i-mu_fixed)^2); tau^2=max(0,(Q-(k-1))/(sum(w_i)-sum(w_i^2)/sum(w_i))); w_i*=1/(se_i^2+tau^2)" as const,
      predictionInterval: "mu_random +/- t_(k-2,1-(1-level)/2)*sqrt(tau^2+se(mu_random)^2)" as const,
      egger: "SND_i=y_i/se_i=beta_0+beta_1*(1/se_i)+epsilon_i; two-sided t test of beta_0 with df=k-2" as const
    }
  };
  return { ...withoutReceipt, receipt: { ...receiptBase, digest: digest(receiptBase) } };
}

function normalizeEstimates(raw: readonly MetaSensitivityEstimate[]): MetaSensitivityEstimate[] {
  if (!Array.isArray(raw) || raw.length < 2) throw new Error("Meta-analytic sensitivity analysis requires at least two estimates");
  if (raw.length > MAX_STUDIES) throw new Error(`Meta-analytic sensitivity analysis is bounded to ${MAX_STUDIES} estimates`);
  const ids = new Set<string>();
  return raw.map((estimate, index) => {
    if (!estimate || typeof estimate !== "object") throw new Error(`Estimate ${index + 1} must be an object`);
    const id = typeof estimate.id === "string" ? estimate.id.trim() : "";
    if (!id) throw new Error(`Estimate ${index + 1} id must not be empty`);
    if (ids.has(id)) throw new Error(`Duplicate estimate id refused to avoid double-counting: ${id}`);
    ids.add(id);
    if (!Number.isFinite(estimate.effect)) throw new Error(`effect must be finite for ${id}`);
    if (!Number.isFinite(estimate.standardError) || estimate.standardError <= 0) {
      throw new Error(`standardError must be finite and greater than zero for ${id}`);
    }
    const variance = estimate.standardError ** 2;
    if (!Number.isFinite(variance) || variance <= 0) throw new Error(`standardError produces an invalid variance for ${id}`);
    return { id, effect: estimate.effect, standardError: estimate.standardError };
  });
}

function normalizeThresholds(raw: MetaSensitivityThresholds | undefined): Required<MetaSensitivityThresholds> {
  const thresholds = { ...DEFAULT_THRESHOLDS, ...raw };
  if (!Number.isFinite(thresholds.pooledEffectShiftStandardErrors) || thresholds.pooledEffectShiftStandardErrors <= 0) {
    throw new Error("pooledEffectShiftStandardErrors must be finite and greater than zero");
  }
  if (!Number.isFinite(thresholds.tauSquaredRelativeChange) || thresholds.tauSquaredRelativeChange < 0) {
    throw new Error("tauSquaredRelativeChange must be finite and at least zero");
  }
  normalizeProbability(thresholds.eggerAlpha, "eggerAlpha");
  return thresholds;
}

function normalizeProbability(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0 || value >= 1) throw new Error(`${label} must be strictly between zero and one`);
  return value;
}

function normalizeCumulativeOrder(order: readonly string[], estimates: readonly MetaSensitivityEstimate[]): string[] {
  if (!Array.isArray(order) || order.length !== estimates.length) {
    throw new Error("cumulativeOrder must declare every supplied study exactly once");
  }
  const expected = new Set(estimates.map((estimate) => estimate.id));
  const seen = new Set<string>();
  const normalized = order.map((id) => typeof id === "string" ? id.trim() : "");
  for (const id of normalized) {
    if (!id || !expected.has(id) || seen.has(id)) throw new Error("cumulativeOrder must be a duplicate-free permutation of supplied study ids");
    seen.add(id);
  }
  return normalized;
}

function pool(estimates: readonly MetaSensitivityEstimate[], model: PooledMetaEstimate["model"], level: number): PooledMetaEstimate {
  const fixedWeights = estimates.map((estimate) => 1 / (estimate.standardError ** 2));
  const fixedEffect = weightedMean(estimates, fixedWeights);
  const q = estimates.reduce((total, estimate, index) => total + fixedWeights[index] * ((estimate.effect - fixedEffect) ** 2), 0);
  const degreesOfFreedom = estimates.length - 1;
  const sumWeight = sum(fixedWeights);
  const c = sumWeight - sum(fixedWeights.map((weight) => weight ** 2)) / sumWeight;
  const tauSquared = model === "dersimonian_laird_random" && c > 0 ? Math.max(0, (q - degreesOfFreedom) / c) : 0;
  const weights = model === "fixed" ? fixedWeights : estimates.map((estimate) => 1 / ((estimate.standardError ** 2) + tauSquared));
  const pooledEffect = weightedMean(estimates, weights);
  const standardError = Math.sqrt(1 / sum(weights));
  const z = inverseStandardNormal(0.5 + level / 2);
  const lower = pooledEffect - z * standardError;
  const upper = pooledEffect + z * standardError;
  return {
    model,
    k: estimates.length,
    pooledEffect,
    standardError,
    confidenceInterval: { level, lower, upper, includesNull: lower <= 0 && upper >= 0 },
    heterogeneity: {
      q,
      degreesOfFreedom,
      iSquared: q <= 0 ? 0 : Math.max(0, ((q - degreesOfFreedom) / q) * 100),
      tauSquared
    }
  };
}

function calculateLeaveOneOut(
  estimates: readonly MetaSensitivityEstimate[],
  level: number,
  thresholds: Required<MetaSensitivityThresholds>,
  baselineFixed: PooledMetaEstimate,
  baselineRandom: PooledMetaEstimate
): MetaSensitivityResult["leaveOneOut"] {
  if (estimates.length < 3) {
    return {
      status: "unavailable",
      reason: "Leave-one-out pooling requires at least three studies so every reanalysis retains at least two studies.",
      thresholds,
      analyses: []
    };
  }
  const analyses = estimates.map((omitted, index) => {
    const remaining = estimates.filter((_, candidateIndex) => candidateIndex !== index);
    const fixed = pool(remaining, "fixed", level);
    const random = pool(remaining, "dersimonian_laird_random", level);
    const fixedShift = fixed.pooledEffect - baselineFixed.pooledEffect;
    const randomShift = random.pooledEffect - baselineRandom.pooledEffect;
    const fixedSeUnits = Math.abs(fixedShift) / baselineFixed.standardError;
    const randomSeUnits = Math.abs(randomShift) / baselineRandom.standardError;
    const tauRelativeChange = baselineRandom.heterogeneity.tauSquared > 0
      ? Math.abs(random.heterogeneity.tauSquared - baselineRandom.heterogeneity.tauSquared) / baselineRandom.heterogeneity.tauSquared
      : null;
    const fixedInfluential = fixedSeUnits >= thresholds.pooledEffectShiftStandardErrors;
    const randomInfluential = randomSeUnits >= thresholds.pooledEffectShiftStandardErrors
      || (tauRelativeChange !== null && tauRelativeChange >= thresholds.tauSquaredRelativeChange);
    const flags: string[] = [];
    if (fixedInfluential) flags.push("fixed_pooled_effect_shift_threshold_met");
    if (randomSeUnits >= thresholds.pooledEffectShiftStandardErrors) flags.push("random_pooled_effect_shift_threshold_met");
    if (tauRelativeChange !== null && tauRelativeChange >= thresholds.tauSquaredRelativeChange) flags.push("random_tau_squared_change_threshold_met");
    return {
      omittedStudyId: omitted.id,
      remainingStudies: remaining.length,
      fixed,
      random,
      diagnostics: {
        fixedPooledEffectShift: fixedShift,
        fixedShiftInBaselineStandardErrors: fixedSeUnits,
        randomPooledEffectShift: randomShift,
        randomShiftInBaselineStandardErrors: randomSeUnits,
        randomTauSquaredRelativeChange: tauRelativeChange,
        influentialForFixed: fixedInfluential,
        influentialForRandom: randomInfluential,
        flags
      }
    };
  });
  return { status: "available", thresholds, analyses };
}

function calculatePredictionInterval(random: PooledMetaEstimate, level: number): MetaSensitivityResult["predictionInterval"] {
  const limitations = [
    "This is a random-effects prediction interval for a future true study effect, not a confidence interval for the pooled mean.",
    "It uses the DerSimonian-Laird tau-squared estimate and a t critical value with k - 2 degrees of freedom; both are unstable when k is small.",
    "It assumes the future study is exchangeable with the included studies and the selected effect scale is appropriate."
  ];
  if (random.k < 3) {
    return {
      status: "unavailable",
      level,
      degreesOfFreedom: null,
      reason: "Prediction interval is withheld when k < 3 because k - 2 degrees of freedom is not positive.",
      limitations
    };
  }
  const degreesOfFreedom = random.k - 2;
  const criticalValue = studentTQuantile(0.5 + level / 2, degreesOfFreedom);
  const radius = criticalValue * Math.sqrt(random.heterogeneity.tauSquared + random.standardError ** 2);
  return {
    status: "available",
    level,
    degreesOfFreedom,
    criticalValue,
    lower: random.pooledEffect - radius,
    upper: random.pooledEffect + radius,
    limitations
  };
}

function calculateEgger(estimates: readonly MetaSensitivityEstimate[], alpha: number): MetaSensitivityResult["funnelAsymmetry"] {
  const limitations = [
    "Egger regression is exploratory and non-causal: an intercept signal cannot distinguish publication bias from heterogeneity, chance, small-study effects, or design differences.",
    "The test has limited power and can be misleading with sparse studies or non-normal effect estimates."
  ];
  if (estimates.length < 10) {
    return {
      status: "unavailable",
      method: "egger_linear_regression_intercept",
      exploratory: true,
      causalInterpretation: "not_causal",
      reason: "Egger intercept test is withheld unless k >= 10.",
      limitations
    };
  }
  const x = estimates.map((estimate) => 1 / estimate.standardError);
  const y = estimates.map((estimate) => estimate.effect / estimate.standardError);
  const meanX = sum(x) / x.length;
  const meanY = sum(y) / y.length;
  const sxx = sum(x.map((value) => (value - meanX) ** 2));
  if (!Number.isFinite(sxx) || sxx <= Number.EPSILON * Math.max(1, meanX ** 2) * estimates.length) {
    return {
      status: "unavailable",
      method: "egger_linear_regression_intercept",
      exploratory: true,
      causalInterpretation: "not_causal",
      reason: "Egger intercept test is withheld because study precisions have insufficient variation for a valid regression.",
      limitations
    };
  }
  const slope = sum(x.map((value, index) => (value - meanX) * (y[index] - meanY))) / sxx;
  const intercept = meanY - slope * meanX;
  const residualSumSquares = sum(x.map((value, index) => (y[index] - (intercept + slope * value)) ** 2));
  const degreesOfFreedom = estimates.length - 2;
  const residualVariance = residualSumSquares / degreesOfFreedom;
  const standardError = Math.sqrt(residualVariance * (1 / estimates.length + (meanX ** 2) / sxx));
  if (!Number.isFinite(standardError) || standardError <= 0) {
    return {
      status: "unavailable",
      method: "egger_linear_regression_intercept",
      exploratory: true,
      causalInterpretation: "not_causal",
      reason: "Egger intercept test is withheld because its residual standard error is not positive and finite.",
      limitations
    };
  }
  const tStatistic = intercept / standardError;
  const pValueTwoSided = Math.max(0, Math.min(1, 2 * (1 - studentTCdf(Math.abs(tStatistic), degreesOfFreedom))));
  return {
    status: "available",
    method: "egger_linear_regression_intercept",
    exploratory: true,
    causalInterpretation: "not_causal",
    intercept,
    standardError,
    tStatistic,
    degreesOfFreedom,
    pValueTwoSided,
    threshold: alpha,
    finding: pValueTwoSided < alpha ? "exploratory_asymmetry_signal" : "no_exploratory_asymmetry_signal",
    limitations
  };
}

function calculateCumulative(
  order: readonly string[],
  estimates: readonly MetaSensitivityEstimate[],
  level: number
): NonNullable<MetaSensitivityResult["cumulative"]> {
  const byId = new Map(estimates.map((estimate) => [estimate.id, estimate]));
  const ordered = order.map((id) => byId.get(id)!);
  return {
    declaredOrder: [...order],
    analyses: ordered.map((_, index) => {
      const subset = ordered.slice(0, index + 1);
      if (subset.length < 2) {
        return {
          throughStudyId: order[index],
          k: subset.length,
          status: "unavailable" as const,
          reason: "Cumulative pooled estimates require at least two studies."
        };
      }
      return {
        throughStudyId: order[index],
        k: subset.length,
        status: "available" as const,
        fixed: pool(subset, "fixed", level),
        random: pool(subset, "dersimonian_laird_random", level)
      };
    })
  };
}

function retainedResults(
  fixed: PooledMetaEstimate,
  random: PooledMetaEstimate,
  leaveOneOut: MetaSensitivityResult["leaveOneOut"],
  egger: MetaSensitivityResult["funnelAsymmetry"]
): string[] {
  const retained: string[] = [];
  if (fixed.confidenceInterval.includesNull) retained.push("fixed_effect_confidence_interval_includes_null");
  if (random.confidenceInterval.includesNull) retained.push("random_effect_confidence_interval_includes_null");
  if (leaveOneOut.status === "available") {
    for (const analysis of leaveOneOut.analyses) {
      if (!analysis.diagnostics.influentialForFixed && !analysis.diagnostics.influentialForRandom) {
        retained.push(`leave_one_out_no_predeclared_influence_signal:${analysis.omittedStudyId}`);
      }
    }
  }
  if (egger.status === "available" && egger.finding === "no_exploratory_asymmetry_signal") {
    retained.push("egger_no_exploratory_asymmetry_signal_not_evidence_of_no_publication_bias");
  }
  if (egger.status === "unavailable") retained.push("egger_withheld_not_interpretable_as_no_publication_bias");
  return retained;
}

function weightedMean(estimates: readonly MetaSensitivityEstimate[], weights: readonly number[]): number {
  const totalWeight = sum(weights);
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) throw new Error("Meta-analysis produced an invalid total weight");
  const weighted = estimates.reduce((total, estimate, index) => total + estimate.effect * weights[index], 0);
  if (!Number.isFinite(weighted)) throw new Error("Meta-analysis produced a non-finite weighted effect");
  return weighted / totalWeight;
}

function sum(values: readonly number[]): number {
  const total = values.reduce((current, value) => current + value, 0);
  if (!Number.isFinite(total)) throw new Error("Meta-analysis produced a non-finite sum");
  return total;
}

function digest(value: unknown): string {
  return `sha256:${createHash("sha256").update(stableJson(value)).digest("hex")}`;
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

/** Acklam inverse-normal approximation for confidence limits. */
function inverseStandardNormal(probability: number): number {
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const low = 0.02425;
  if (probability < low) {
    const q = Math.sqrt(-2 * Math.log(probability));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (probability > 1 - low) return -inverseStandardNormal(1 - probability);
  const q = probability - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
    / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function studentTQuantile(probability: number, degreesOfFreedom: number): number {
  normalizeProbability(probability, "student t probability");
  if (!Number.isFinite(degreesOfFreedom) || degreesOfFreedom <= 0) throw new Error("student t degrees of freedom must be positive");
  if (probability === 0.5) return 0;
  const sign = probability < 0.5 ? -1 : 1;
  const target = probability < 0.5 ? 1 - probability : probability;
  let low = 0;
  let high = 1;
  while (studentTCdf(high, degreesOfFreedom) < target) {
    high *= 2;
    if (high > 1e12) throw new Error("student t quantile failed to bracket probability");
  }
  for (let iteration = 0; iteration < 100; iteration += 1) {
    const middle = (low + high) / 2;
    if (studentTCdf(middle, degreesOfFreedom) < target) low = middle;
    else high = middle;
  }
  return sign * (low + high) / 2;
}

function studentTCdf(value: number, degreesOfFreedom: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(degreesOfFreedom) || degreesOfFreedom <= 0) {
    throw new Error("student t CDF requires finite value and positive degrees of freedom");
  }
  if (value === 0) return 0.5;
  const x = degreesOfFreedom / (degreesOfFreedom + value * value);
  const tail = 0.5 * regularizedIncompleteBeta(x, degreesOfFreedom / 2, 0.5);
  return value > 0 ? 1 - tail : tail;
}

function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const logFront = a * Math.log(x) + b * Math.log(1 - x) - logBeta(a, b);
  const front = Math.exp(logFront);
  if (x < (a + 1) / (a + b + 2)) return front * betaContinuedFraction(x, a, b) / a;
  return 1 - front * betaContinuedFraction(1 - x, b, a) / b;
}

function betaContinuedFraction(x: number, a: number, b: number): number {
  const maxIterations = 200;
  const epsilon = 3e-14;
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIterations; m += 1) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < epsilon) return h;
  }
  throw new Error("incomplete beta continued fraction did not converge");
}

function logBeta(a: number, b: number): number {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

function logGamma(value: number): number {
  const coefficients = [
    676.5203681218851,
    -1259.1392167224028,
    771.3234287776531,
    -176.6150291621406,
    12.507343278686905,
    -0.13857109526572012,
    9.984369578019572e-6,
    1.5056327351493116e-7
  ];
  if (value < 0.5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * value)) - logGamma(1 - value);
  const z = value - 1;
  let series = 0.9999999999998099;
  for (let index = 0; index < coefficients.length; index += 1) series += coefficients[index] / (z + index + 1);
  const t = z + coefficients.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(series);
}

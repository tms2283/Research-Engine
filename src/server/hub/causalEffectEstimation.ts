import { createHash } from "node:crypto";

/**
 * Deterministic, bounded estimators for caller-supplied observational data.
 * These calculations describe an estimand; they do not validate a causal
 * design or turn an association into a causal conclusion.
 */

const METHOD_VERSION = 1 as const;
const MAX_ROWS = 5_000;
const MAX_COVARIATES = 20;
const MAX_ITERATIONS = 100;
const MIN_GROUP_ROWS = 2;

export type CausalAssumption =
  | "consistency"
  | "no_interference"
  | "no_unmeasured_confounding"
  | "positivity"
  | "correct_propensity_model"
  | "parallel_trends";

type Row = Record<string, unknown>;
type Scalar = string | number | boolean;

export interface ObservationalEffectInput {
  method: "difference_in_means" | "iptw";
  rows: Row[];
  treatmentKey: string;
  outcomeKey: string;
  /** Required for IPTW and must name explicitly supplied numeric columns. */
  covariateKeys?: readonly string[];
  declaredAssumptions?: readonly CausalAssumption[];
  options?: {
    positivityBound?: number;
    maxIterations?: number;
    /** Upper weight quantiles at which to recompute a Hájek estimate. */
    truncationUpperQuantiles?: readonly number[];
  };
}

export interface DifferenceInDifferencesRowsInput {
  kind: "rows";
  rows: Row[];
  groupKey: string;
  timeKey: string;
  outcomeKey: string;
  treatedGroupValue: Scalar;
  postTimeValue: Scalar;
}

export interface DifferenceInDifferencesAggregateCell {
  group: "treated" | "control";
  time: "pre" | "post";
  meanOutcome: number;
  count: number;
  /** Sample variance in the cell. Omit only when analytic uncertainty is unavailable. */
  variance?: number;
}

export interface DifferenceInDifferencesAggregatesInput {
  kind: "aggregates";
  cells: DifferenceInDifferencesAggregateCell[];
}

export interface DifferenceInDifferencesInput {
  method: "difference_in_differences";
  data: DifferenceInDifferencesRowsInput | DifferenceInDifferencesAggregatesInput;
  declaredAssumptions?: readonly CausalAssumption[];
}

export type CausalEffectEstimationInput = ObservationalEffectInput | DifferenceInDifferencesInput;

export class CausalEffectEstimationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly diagnostics: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = "CausalEffectEstimationError";
  }
}

export interface AnalyticUncertainty {
  available: boolean;
  basis: string;
  caveat?: string;
}

export interface CausalInterpretation {
  status: "not_claimed" | "assumption_dependent";
  requiredAssumptions: CausalAssumption[];
  declaredAssumptions: CausalAssumption[];
  missingAssumptions: CausalAssumption[];
  statement: string;
}

export interface EffectEstimate {
  effect: number;
  standardError: number | null;
  confidenceInterval95: { lower: number; upper: number } | null;
  analyticUncertainty: AnalyticUncertainty;
}

export interface CausalEffectReceipt {
  method: CausalEffectEstimationInput["method"];
  methodVersion: typeof METHOD_VERSION;
  digest: string;
}

export interface DifferenceInMeansResult extends EffectEstimate {
  method: "difference_in_means";
  estimand: "treated_minus_control_mean";
  sample: { treated: number; control: number; treatedMean: number; controlMean: number };
  diagnostics: { outcomeVariance: { treated: number; control: number } };
  causalInterpretation: CausalInterpretation;
  receipt: CausalEffectReceipt;
}

export interface IptwResult extends EffectEstimate {
  method: "iptw";
  estimand: "ATE_hajek_IPTW";
  sample: { treated: number; control: number };
  propensityModel: { coefficients: Record<string, number>; iterations: number; converged: true };
  diagnostics: {
    positivityBound: number;
    propensityRange: { overall: [number, number]; treated: [number, number]; control: [number, number] };
    commonSupport: { lower: number; upper: number; rowsInside: number; fractionInside: number };
    effectiveSampleSize: { treated: number; control: number };
    stabilizedWeightRange: { treated: [number, number]; control: [number, number] };
  };
  truncationSensitivity: Array<{
    upperWeightQuantile: number;
    cap: number;
    effect: number;
    standardError: number;
    confidenceInterval95: { lower: number; upper: number };
    effectiveSampleSize: { treated: number; control: number };
  }>;
  causalInterpretation: CausalInterpretation;
  receipt: CausalEffectReceipt;
}

export interface DifferenceInDifferencesResult extends EffectEstimate {
  method: "difference_in_differences";
  estimand: "treated_pre_post_change_minus_control_pre_post_change";
  cells: Record<"treated_pre" | "treated_post" | "control_pre" | "control_post", { meanOutcome: number; count: number; variance: number | null }>;
  diagnostics: {
    parallelTrends: { status: "unverified"; declared: boolean; note: string };
    inputKind: "rows" | "aggregates";
  };
  causalInterpretation: CausalInterpretation;
  receipt: CausalEffectReceipt;
}

export type CausalEffectEstimationResult = DifferenceInMeansResult | IptwResult | DifferenceInDifferencesResult;

interface ObservationalData {
  treatment: number[];
  outcome: number[];
  covariates: number[][];
}

interface CellSummary { meanOutcome: number; count: number; variance: number | null }

function fail(code: string, message: string, diagnostics: Record<string, unknown> = {}): never {
  throw new CausalEffectEstimationError(code, message, diagnostics);
}

function finiteNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail("invalid_data", `${label} must be a finite number.`);
  return value;
}

function nonBlankKey(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) fail("invalid_input", `${label} must be a non-empty column name.`);
  return value;
}

function binaryTreatment(value: unknown, label: string): number {
  if (value === true || value === 1) return 1;
  if (value === false || value === 0) return 0;
  return fail("invalid_treatment", `${label} must be declared binary (true/false or 1/0).`);
}

function mean(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function sampleVariance(values: number[]): number {
  if (values.length < 2) fail("insufficient_group_size", "Analytic uncertainty requires at least two rows in each comparison cell.");
  const average = mean(values);
  return values.reduce((total, value) => total + (value - average) ** 2, 0) / (values.length - 1);
}

function confidenceInterval(effect: number, standardError: number): { lower: number; upper: number } {
  return { lower: effect - 1.96 * standardError, upper: effect + 1.96 * standardError };
}

function sortedAssumptions(input: readonly CausalAssumption[] | undefined): CausalAssumption[] {
  if (!input) return [];
  const valid = new Set<CausalAssumption>([
    "consistency", "no_interference", "no_unmeasured_confounding", "positivity", "correct_propensity_model", "parallel_trends"
  ]);
  for (const assumption of input) if (!valid.has(assumption)) fail("invalid_assumption", `Unknown causal assumption: ${String(assumption)}.`);
  return [...new Set(input)].sort();
}

function interpretation(requiredAssumptions: CausalAssumption[], declaredInput: readonly CausalAssumption[] | undefined): CausalInterpretation {
  const declaredAssumptions = sortedAssumptions(declaredInput);
  const missingAssumptions = requiredAssumptions.filter((assumption) => !declaredAssumptions.includes(assumption));
  return {
    status: missingAssumptions.length === 0 ? "assumption_dependent" : "not_claimed",
    requiredAssumptions,
    declaredAssumptions,
    missingAssumptions,
    statement: missingAssumptions.length === 0
      ? "A causal interpretation remains conditional on the caller-declared assumptions; this estimator does not verify them."
      : "No causal claim is made because required identifying assumptions were not explicitly declared."
  };
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
}

function receipt(method: CausalEffectEstimationInput["method"], payload: unknown): CausalEffectReceipt {
  return {
    method,
    methodVersion: METHOD_VERSION,
    digest: `sha256:${createHash("sha256").update(stableJson({ method, methodVersion: METHOD_VERSION, payload }), "utf8").digest("hex")}`
  };
}

function observationalData(input: ObservationalEffectInput, requireCovariates: boolean): ObservationalData {
  const treatmentKey = nonBlankKey(input.treatmentKey, "treatmentKey");
  const outcomeKey = nonBlankKey(input.outcomeKey, "outcomeKey");
  if (!Array.isArray(input.rows) || input.rows.length > MAX_ROWS || input.rows.length < MIN_GROUP_ROWS * 2) {
    fail("row_limit", `Observational estimation requires ${MIN_GROUP_ROWS * 2} to ${MAX_ROWS} rows.`);
  }
  const covariateKeys = [...(input.covariateKeys ?? [])];
  if (requireCovariates && covariateKeys.length === 0) fail("missing_covariates", "IPTW requires at least one explicitly listed numeric covariate.");
  if (covariateKeys.length > MAX_COVARIATES) fail("feature_limit", `At most ${MAX_COVARIATES} covariates are allowed.`);
  if (new Set(covariateKeys).size !== covariateKeys.length) fail("invalid_covariates", "Covariate names must be unique.");
  for (const key of covariateKeys) nonBlankKey(key, "covariate key");
  if (covariateKeys.includes(treatmentKey) || covariateKeys.includes(outcomeKey)) {
    fail("invalid_covariates", "Treatment and outcome columns cannot be propensity covariates.");
  }

  const treatment: number[] = [];
  const outcome: number[] = [];
  const covariates: number[][] = [];
  input.rows.forEach((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) fail("invalid_data", `Row ${index} must be an object.`);
    treatment.push(binaryTreatment(row[treatmentKey], `rows[${index}].${treatmentKey}`));
    outcome.push(finiteNumber(row[outcomeKey], `rows[${index}].${outcomeKey}`));
    covariates.push(covariateKeys.map((key) => finiteNumber(row[key], `rows[${index}].${key}`)));
  });
  const treated = treatment.filter(Boolean).length;
  const control = treatment.length - treated;
  if (treated < MIN_GROUP_ROWS || control < MIN_GROUP_ROWS) {
    fail("insufficient_group_size", `Both treatment groups require at least ${MIN_GROUP_ROWS} rows.`, { treated, control });
  }
  return { treatment, outcome, covariates };
}

function scalarEqual(left: unknown, right: Scalar): boolean {
  return typeof left === typeof right && left === right;
}

function scalarKey(value: unknown, label: string): string {
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    fail("invalid_did_cells", `${label} must be a string, number, or boolean 2x2 label.`);
  }
  if (typeof value === "number" && !Number.isFinite(value)) fail("invalid_did_cells", `${label} must be finite.`);
  if (typeof value === "string" && !value.trim()) fail("invalid_did_cells", `${label} cannot be blank.`);
  return `${typeof value}:${String(value)}`;
}

function solve(matrix: number[][], vector: number[]): number[] | null {
  const n = vector.length;
  const augmented = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(augmented[row][col]) > Math.abs(augmented[pivot][col])) pivot = row;
    if (Math.abs(augmented[pivot][col]) < 1e-12) return null;
    [augmented[col], augmented[pivot]] = [augmented[pivot], augmented[col]];
    const divisor = augmented[col][col];
    for (let entry = col; entry <= n; entry += 1) augmented[col][entry] /= divisor;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = augmented[row][col];
      for (let entry = col; entry <= n; entry += 1) augmented[row][entry] -= factor * augmented[col][entry];
    }
  }
  return augmented.map((row) => row[n]);
}

function expit(value: number): number {
  if (value >= 0) return 1 / (1 + Math.exp(-value));
  const exponent = Math.exp(value);
  return exponent / (1 + exponent);
}

function logLikelihood(design: number[][], treatment: number[], coefficients: number[]): number {
  return design.reduce((total, row, index) => {
    const p = Math.min(1 - 1e-15, Math.max(1e-15, expit(dot(row, coefficients))));
    return total + treatment[index] * Math.log(p) + (1 - treatment[index]) * Math.log(1 - p);
  }, 0);
}

function dot(left: number[], right: number[]): number {
  return left.reduce((total, value, index) => total + value * right[index], 0);
}

function fitLogistic(covariates: number[][], treatment: number[], covariateKeys: readonly string[], maxIterations: number): { coefficients: number[]; propensity: number[]; iterations: number } {
  const columns = covariateKeys.length;
  const means = Array.from({ length: columns }, (_, column) => mean(covariates.map((row) => row[column])));
  const scales = Array.from({ length: columns }, (_, column) => {
    const variance = covariates.reduce((total, row) => total + (row[column] - means[column]) ** 2, 0) / covariates.length;
    if (variance < 1e-16) fail("singular_propensity_design", `Covariate ${covariateKeys[column]} has no usable variation.`);
    return Math.sqrt(variance);
  });
  const design = covariates.map((row) => [1, ...row.map((value, column) => (value - means[column]) / scales[column])]);
  let coefficients = new Array(columns + 1).fill(0);
  let iterations = 0;
  let converged = false;
  let priorLikelihood = logLikelihood(design, treatment, coefficients);

  for (iterations = 1; iterations <= maxIterations; iterations += 1) {
    const information = Array.from({ length: columns + 1 }, () => new Array(columns + 1).fill(0));
    const gradient = new Array(columns + 1).fill(0);
    for (let row = 0; row < design.length; row += 1) {
      const p = expit(dot(design[row], coefficients));
      const weight = p * (1 - p);
      for (let left = 0; left < coefficients.length; left += 1) {
        gradient[left] += design[row][left] * (treatment[row] - p);
        for (let right = 0; right < coefficients.length; right += 1) information[left][right] += design[row][left] * weight * design[row][right];
      }
    }
    const step = solve(information, gradient);
    if (!step) fail("singular_propensity_design", "The unpenalized logistic propensity design is singular; refusing to regularize silently.");
    let accepted: number[] | null = null;
    let multiplier = 1;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = coefficients.map((value, index) => value + multiplier * step[index]);
      const likelihood = logLikelihood(design, treatment, candidate);
      if (Number.isFinite(likelihood) && likelihood >= priorLikelihood - 1e-12) {
        accepted = candidate;
        priorLikelihood = likelihood;
        break;
      }
      multiplier /= 2;
    }
    if (!accepted) fail("propensity_nonconvergence", "Logistic propensity fitting could not make a stable likelihood-improving step.");
    const maximumChange = Math.max(...accepted.map((value, index) => Math.abs(value - coefficients[index])));
    coefficients = accepted;
    if (maximumChange < 1e-9) {
      converged = true;
      break;
    }
  }
  if (!converged) fail("propensity_nonconvergence", `Logistic propensity fitting did not converge in ${maxIterations} bounded iterations.`, { iterations: maxIterations });
  const standardizedCoefficients = coefficients.slice(1).map((value, index) => value / scales[index]);
  const originalIntercept = coefficients[0] - standardizedCoefficients.reduce((total, value, index) => total + value * means[index], 0);
  return {
    coefficients: [originalIntercept, ...standardizedCoefficients],
    propensity: design.map((row) => expit(dot(row, coefficients))),
    iterations
  };
}

function range(values: number[]): [number, number] {
  return [Math.min(...values), Math.max(...values)];
}

function effectiveSampleSize(weights: number[]): number {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return total ** 2 / weights.reduce((sum, weight) => sum + weight ** 2, 0);
}

function weightedEstimate(treatment: number[], outcome: number[], weights: number[]): EffectEstimate & { effectiveSampleSize: { treated: number; control: number } } {
  const treatedIndexes = treatment.map((value, index) => value ? index : -1).filter((index) => index >= 0);
  const controlIndexes = treatment.map((value, index) => value ? -1 : index).filter((index) => index >= 0);
  const weightedMean = (indexes: number[]) => indexes.reduce((sum, index) => sum + weights[index] * outcome[index], 0) / indexes.reduce((sum, index) => sum + weights[index], 0);
  const treatedMean = weightedMean(treatedIndexes);
  const controlMean = weightedMean(controlIndexes);
  const varianceOfMean = (indexes: number[], weightedMeanValue: number) => indexes.reduce((sum, index) => sum + weights[index] ** 2 * (outcome[index] - weightedMeanValue) ** 2, 0) / indexes.reduce((sum, index) => sum + weights[index], 0) ** 2;
  const standardError = Math.sqrt(varianceOfMean(treatedIndexes, treatedMean) + varianceOfMean(controlIndexes, controlMean));
  const treatedEss = effectiveSampleSize(treatedIndexes.map((index) => weights[index]));
  const controlEss = effectiveSampleSize(controlIndexes.map((index) => weights[index]));
  if (!Number.isFinite(standardError) || treatedEss < MIN_GROUP_ROWS || controlEss < MIN_GROUP_ROWS) {
    fail("insufficient_effective_sample", "IPTW left fewer than two effective observations in a treatment group.", { treatedEss, controlEss });
  }
  const effect = treatedMean - controlMean;
  return {
    effect,
    standardError,
    confidenceInterval95: confidenceInterval(effect, standardError),
    analyticUncertainty: {
      available: true,
      basis: "weighted conditional-on-propensity analytic variance",
      caveat: "Does not include uncertainty from estimating the propensity model; no bootstrap was used."
    },
    effectiveSampleSize: { treated: treatedEss, control: controlEss }
  };
}

function quantile(values: number[], probability: number): number {
  const sorted = [...values].sort((left, right) => left - right);
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function differenceInMeans(input: ObservationalEffectInput): DifferenceInMeansResult {
  const data = observationalData(input, false);
  const treatedOutcome = data.outcome.filter((_, index) => data.treatment[index] === 1);
  const controlOutcome = data.outcome.filter((_, index) => data.treatment[index] === 0);
  const treatedMean = mean(treatedOutcome);
  const controlMean = mean(controlOutcome);
  const treatedVariance = sampleVariance(treatedOutcome);
  const controlVariance = sampleVariance(controlOutcome);
  const standardError = Math.sqrt(treatedVariance / treatedOutcome.length + controlVariance / controlOutcome.length);
  const effect = treatedMean - controlMean;
  return {
    method: "difference_in_means",
    estimand: "treated_minus_control_mean",
    effect,
    standardError,
    confidenceInterval95: confidenceInterval(effect, standardError),
    analyticUncertainty: { available: true, basis: "independent-group sample-variance normal approximation" },
    sample: { treated: treatedOutcome.length, control: controlOutcome.length, treatedMean, controlMean },
    diagnostics: { outcomeVariance: { treated: treatedVariance, control: controlVariance } },
    causalInterpretation: interpretation(["consistency", "no_interference", "no_unmeasured_confounding", "positivity"], input.declaredAssumptions),
    receipt: receipt(input.method, input)
  };
}

function iptw(input: ObservationalEffectInput): IptwResult {
  const data = observationalData(input, true);
  const positivityBound = input.options?.positivityBound ?? 0.025;
  if (!Number.isFinite(positivityBound) || positivityBound < 0.001 || positivityBound >= 0.5) {
    fail("invalid_positivity_bound", "positivityBound must be finite and in [0.001, 0.5).");
  }
  const maxIterations = input.options?.maxIterations ?? MAX_ITERATIONS;
  if (!Number.isInteger(maxIterations) || maxIterations < 1 || maxIterations > MAX_ITERATIONS) {
    fail("iteration_limit", `maxIterations must be an integer from 1 through ${MAX_ITERATIONS}.`);
  }
  const covariateKeys = input.covariateKeys!;
  const fitted = fitLogistic(data.covariates, data.treatment, covariateKeys, maxIterations);
  const treatedPropensity = fitted.propensity.filter((_, index) => data.treatment[index] === 1);
  const controlPropensity = fitted.propensity.filter((_, index) => data.treatment[index] === 0);
  const propensityRange = { overall: range(fitted.propensity), treated: range(treatedPropensity), control: range(controlPropensity) };
  const commonSupportLower = Math.max(propensityRange.treated[0], propensityRange.control[0]);
  const commonSupportUpper = Math.min(propensityRange.treated[1], propensityRange.control[1]);
  const inside = fitted.propensity.filter((value) => value >= commonSupportLower && value <= commonSupportUpper).length;
  if (propensityRange.overall[0] < positivityBound || propensityRange.overall[1] > 1 - positivityBound || commonSupportLower >= commonSupportUpper) {
    fail("positivity_failure", "Estimated propensities violate the declared positivity/overlap bound; no IPTW estimate was fabricated.", {
      positivityBound,
      propensityRange,
      commonSupport: { lower: commonSupportLower, upper: commonSupportUpper, rowsInside: inside }
    });
  }
  const treatedFraction = mean(data.treatment);
  const weights = fitted.propensity.map((propensity, index) => data.treatment[index] ? treatedFraction / propensity : (1 - treatedFraction) / (1 - propensity));
  const estimate = weightedEstimate(data.treatment, data.outcome, weights);
  const truncationQuantiles = input.options?.truncationUpperQuantiles ?? [0.99, 0.95];
  if (!Array.isArray(truncationQuantiles) || truncationQuantiles.length > 3 || truncationQuantiles.some((value) => !Number.isFinite(value) || value < 0.5 || value >= 1)) {
    fail("invalid_truncation", "truncationUpperQuantiles must contain at most three finite values in [0.5, 1).");
  }
  const truncationSensitivity = [...new Set(truncationQuantiles)].sort((left, right) => left - right).map((upperWeightQuantile) => {
    const cap = quantile(weights, upperWeightQuantile);
    const truncated = weightedEstimate(data.treatment, data.outcome, weights.map((weight) => Math.min(weight, cap)));
    return {
      upperWeightQuantile,
      cap,
      effect: truncated.effect,
      standardError: truncated.standardError!,
      confidenceInterval95: truncated.confidenceInterval95!,
      effectiveSampleSize: truncated.effectiveSampleSize
    };
  });
  const treatedWeights = weights.filter((_, index) => data.treatment[index] === 1);
  const controlWeights = weights.filter((_, index) => data.treatment[index] === 0);
  return {
    method: "iptw",
    estimand: "ATE_hajek_IPTW",
    effect: estimate.effect,
    standardError: estimate.standardError,
    confidenceInterval95: estimate.confidenceInterval95,
    analyticUncertainty: estimate.analyticUncertainty,
    sample: { treated: treatedWeights.length, control: controlWeights.length },
    propensityModel: {
      coefficients: Object.fromEntries([["intercept", fitted.coefficients[0]], ...covariateKeys.map((key, index) => [key, fitted.coefficients[index + 1]])]),
      iterations: fitted.iterations,
      converged: true
    },
    diagnostics: {
      positivityBound,
      propensityRange,
      commonSupport: { lower: commonSupportLower, upper: commonSupportUpper, rowsInside: inside, fractionInside: inside / data.treatment.length },
      effectiveSampleSize: estimate.effectiveSampleSize,
      stabilizedWeightRange: { treated: range(treatedWeights), control: range(controlWeights) }
    },
    truncationSensitivity,
    causalInterpretation: interpretation(["consistency", "no_interference", "no_unmeasured_confounding", "positivity", "correct_propensity_model"], input.declaredAssumptions),
    receipt: receipt(input.method, input)
  };
}

function didCells(input: DifferenceInDifferencesInput): { cells: Record<"treated_pre" | "treated_post" | "control_pre" | "control_post", CellSummary>; kind: "rows" | "aggregates" } {
  if (input.data.kind === "aggregates") {
    if (!Array.isArray(input.data.cells) || input.data.cells.length !== 4) fail("invalid_did_cells", "DiD aggregate input must declare exactly four 2x2 cells.");
    const cells: Partial<Record<"treated_pre" | "treated_post" | "control_pre" | "control_post", CellSummary>> = {};
    for (const cell of input.data.cells) {
      if (!cell || !["treated", "control"].includes(cell.group) || !["pre", "post"].includes(cell.time)) fail("invalid_did_cells", "Each aggregate cell must declare treated/control and pre/post.");
      const key = `${cell.group}_${cell.time}` as keyof typeof cells;
      if (cells[key]) fail("invalid_did_cells", `Duplicate DiD cell: ${key}.`);
      if (!Number.isInteger(cell.count) || cell.count < MIN_GROUP_ROWS) fail("insufficient_group_size", `DiD cell ${key} needs at least ${MIN_GROUP_ROWS} observations.`);
      const variance = cell.variance === undefined ? null : finiteNumber(cell.variance, `variance for ${key}`);
      if (variance !== null && variance < 0) fail("invalid_data", `variance for ${key} cannot be negative.`);
      cells[key] = { meanOutcome: finiteNumber(cell.meanOutcome, `meanOutcome for ${key}`), count: cell.count, variance };
    }
    const keys: Array<keyof typeof cells> = ["treated_pre", "treated_post", "control_pre", "control_post"];
    if (keys.some((key) => !cells[key])) fail("invalid_did_cells", "DiD input is missing one or more declared 2x2 cells.");
    return { cells: cells as Record<"treated_pre" | "treated_post" | "control_pre" | "control_post", CellSummary>, kind: "aggregates" };
  }
  const data = input.data;
  if (!Array.isArray(data.rows) || data.rows.length < 8 || data.rows.length > MAX_ROWS) fail("row_limit", `DiD row input requires 8 to ${MAX_ROWS} rows.`);
  const groupKey = nonBlankKey(data.groupKey, "groupKey");
  const timeKey = nonBlankKey(data.timeKey, "timeKey");
  const outcomeKey = nonBlankKey(data.outcomeKey, "outcomeKey");
  scalarKey(data.treatedGroupValue, "treatedGroupValue");
  scalarKey(data.postTimeValue, "postTimeValue");
  if (scalarEqual(data.treatedGroupValue, data.postTimeValue) && groupKey === timeKey) fail("invalid_did_cells", "Group and time declarations cannot use the same column/value.");
  const buckets: Record<"treated_pre" | "treated_post" | "control_pre" | "control_post", number[]> = { treated_pre: [], treated_post: [], control_pre: [], control_post: [] };
  const groupValues = new Set<string>();
  const timeValues = new Set<string>();
  data.rows.forEach((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) fail("invalid_data", `Row ${index} must be an object.`);
    groupValues.add(scalarKey(row[groupKey], `rows[${index}].${groupKey}`));
    timeValues.add(scalarKey(row[timeKey], `rows[${index}].${timeKey}`));
    const treated = scalarEqual(row[groupKey], data.treatedGroupValue);
    const post = scalarEqual(row[timeKey], data.postTimeValue);
    buckets[`${treated ? "treated" : "control"}_${post ? "post" : "pre"}`].push(finiteNumber(row[outcomeKey], `rows[${index}].${outcomeKey}`));
  });
  if (groupValues.size !== 2 || timeValues.size !== 2) {
    fail("invalid_did_cells", "Row-level DiD must contain exactly two declared group values and two declared time values.", { groupValueCount: groupValues.size, timeValueCount: timeValues.size });
  }
  const cells = Object.fromEntries(Object.entries(buckets).map(([key, values]) => {
    if (values.length < MIN_GROUP_ROWS) fail("insufficient_group_size", `DiD cell ${key} needs at least ${MIN_GROUP_ROWS} rows.`);
    return [key, { meanOutcome: mean(values), count: values.length, variance: sampleVariance(values) }];
  })) as Record<"treated_pre" | "treated_post" | "control_pre" | "control_post", CellSummary>;
  return { cells, kind: "rows" };
}

function differenceInDifferences(input: DifferenceInDifferencesInput): DifferenceInDifferencesResult {
  const { cells, kind } = didCells(input);
  const effect = (cells.treated_post.meanOutcome - cells.treated_pre.meanOutcome) - (cells.control_post.meanOutcome - cells.control_pre.meanOutcome);
  const variances = Object.values(cells).map((cell) => cell.variance === null ? null : cell.variance / cell.count);
  const hasAnalyticUncertainty = variances.every((value): value is number => value !== null);
  const standardError = hasAnalyticUncertainty ? Math.sqrt(variances.reduce((total, value) => total + value, 0)) : null;
  return {
    method: "difference_in_differences",
    estimand: "treated_pre_post_change_minus_control_pre_post_change",
    effect,
    standardError,
    confidenceInterval95: standardError === null ? null : confidenceInterval(effect, standardError),
    analyticUncertainty: hasAnalyticUncertainty
      ? { available: true, basis: "sum of independent 2x2 cell mean variances", caveat: "Assumes independent cells; serial correlation and clustering are not modeled." }
      : { available: false, basis: "Aggregate cell variances were not supplied; no uncertainty interval was fabricated." },
    cells,
    diagnostics: {
      parallelTrends: { status: "unverified", declared: sortedAssumptions(input.declaredAssumptions).includes("parallel_trends"), note: "Parallel trends is not testable from a single declared pre-period and remains unverified by this estimator." },
      inputKind: kind
    },
    causalInterpretation: interpretation(["consistency", "no_interference", "no_unmeasured_confounding", "positivity", "parallel_trends"], input.declaredAssumptions),
    receipt: receipt(input.method, input)
  };
}

/** Runs one bounded native estimator. Throws CausalEffectEstimationError on invalid or unsafe inputs. */
export function estimateCausalEffect(input: ObservationalEffectInput & { method: "difference_in_means" }): DifferenceInMeansResult;
export function estimateCausalEffect(input: ObservationalEffectInput & { method: "iptw" }): IptwResult;
export function estimateCausalEffect(input: DifferenceInDifferencesInput): DifferenceInDifferencesResult;
export function estimateCausalEffect(input: CausalEffectEstimationInput): CausalEffectEstimationResult;
export function estimateCausalEffect(input: CausalEffectEstimationInput): CausalEffectEstimationResult {
  if (!input || typeof input !== "object") fail("invalid_input", "Causal effect estimation input must be an object.");
  if (input.method === "difference_in_means") return differenceInMeans(input);
  if (input.method === "iptw") return iptw(input);
  if (input.method === "difference_in_differences") return differenceInDifferences(input);
  return fail("invalid_method", "Supported estimators are difference_in_means, iptw, and difference_in_differences.");
}

/** Alias kept concise for callers that use an imperative analysis vocabulary. */
export const runCausalEffectEstimation = estimateCausalEffect;

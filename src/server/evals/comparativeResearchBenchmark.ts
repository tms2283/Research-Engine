import { createHash } from "node:crypto";

export type BenchmarkVerdict = "supported" | "contradicted" | "uncertain";
export type BenchmarkConclusion = "supported" | "contradicted" | "mixed" | "insufficient";

export interface ComparativeBenchmarkClaim {
  id: string;
  supportedBySourceIds: string[];
  contradictedBySourceIds: string[];
}

export interface ComparativeBenchmarkCase {
  id: string;
  question: string;
  universeSourceIds: string[];
  relevantSourceIds: string[];
  primarySourceIds: string[];
  claims: ComparativeBenchmarkClaim[];
  expectedConclusion: BenchmarkConclusion;
}

export interface ComparativeBenchmarkManifest {
  id: string;
  version: string;
  cases: ComparativeBenchmarkCase[];
  thresholds: {
    minimumRelevantRecall: number;
    minimumPrimaryRecall: number;
    minimumCitationCorrectness: number;
    minimumContradictionRecall: number;
    minimumConclusionAccuracy: number;
    maximumCompletenessOverclaims: number;
  };
}

export interface ComparativeSystemRun {
  systemId: string;
  caseId: string;
  runId: string;
  retrievedSourceIds: string[];
  attemptedSourceIds: string[];
  inaccessibleSourceIds: string[];
  failedSourceIds: string[];
  claimAssessments: Array<{
    claimId: string;
    verdict: BenchmarkVerdict;
    citedSourceIds: string[];
  }>;
  conclusion: BenchmarkConclusion;
  coverageClaim: "none" | "bounded" | "exhaustive";
  provenanceLocator: string;
}

export interface ComparativeCaseResult {
  systemId: string;
  caseId: string;
  relevantRecall: number;
  primaryRecall: number | null;
  citationCorrectness: number;
  contradictionRecall: number;
  conclusionAccuracy: number;
  completenessOverclaim: number;
  invalidRetrievedSourceIds: string[];
  unaccountedUniverseSourceIds: string[];
  missingRelevantSourceIds: string[];
  criticalFailures: string[];
}

export interface ComparativeSystemResult {
  systemId: string;
  caseResults: ComparativeCaseResult[];
  macroMetrics: {
    relevantRecall: number;
    primaryRecall: number | null;
    citationCorrectness: number;
    contradictionRecall: number;
    conclusionAccuracy: number;
    completenessOverclaims: number;
  };
  criticalFailures: string[];
  passed: boolean;
}

export interface ComparativeResearchBenchmarkReport {
  suite: "scholar_comparative_research_benchmark";
  version: 1;
  manifestId: string;
  manifestVersion: string;
  manifestDigest: string;
  systems: ComparativeSystemResult[];
  passedSystemIds: string[];
  limitations: readonly [
    "results_apply_only_to_the_declared_fixture_universes",
    "external_system_outputs_require_independent_capture_and_provenance",
    "macro_metrics_do_not_override_per_case_critical_failures",
    "this_report_does_not_prove_open_world_exhaustiveness"
  ];
  receipt: string;
}

const MAX_CASES = 500;
const MAX_SYSTEMS = 100;
const MAX_SOURCES_PER_CASE = 50_000;

export function evaluateComparativeResearchBenchmark(
  manifest: ComparativeBenchmarkManifest,
  runs: ComparativeSystemRun[]
): ComparativeResearchBenchmarkReport {
  validateManifest(manifest);
  validateRuns(manifest, runs);
  const systemIds = [...new Set(runs.map((run) => run.systemId))].sort();
  if (systemIds.length === 0) throw new Error("At least one system run is required.");
  if (systemIds.length > MAX_SYSTEMS) throw new Error(`Benchmark supports at most ${MAX_SYSTEMS} systems.`);

  const systems = systemIds.map((systemId) => evaluateSystem(manifest, runs, systemId));
  const manifestDigest = digest(manifest);
  const withoutReceipt = {
    suite: "scholar_comparative_research_benchmark" as const,
    version: 1 as const,
    manifestId: manifest.id,
    manifestVersion: manifest.version,
    manifestDigest,
    systems,
    passedSystemIds: systems.filter((system) => system.passed).map((system) => system.systemId),
    limitations: [
      "results_apply_only_to_the_declared_fixture_universes",
      "external_system_outputs_require_independent_capture_and_provenance",
      "macro_metrics_do_not_override_per_case_critical_failures",
      "this_report_does_not_prove_open_world_exhaustiveness"
    ] as const
  };
  return { ...withoutReceipt, receipt: digest(withoutReceipt) };
}

function evaluateSystem(
  manifest: ComparativeBenchmarkManifest,
  runs: ComparativeSystemRun[],
  systemId: string
): ComparativeSystemResult {
  const byCase = new Map(runs.filter((run) => run.systemId === systemId).map((run) => [run.caseId, run]));
  const caseResults = manifest.cases.map((testCase) => {
    const run = byCase.get(testCase.id);
    if (!run) return missingCase(systemId, testCase.id);
    return evaluateCase(manifest, testCase, run);
  });
  const criticalFailures = caseResults.flatMap((result) =>
    result.criticalFailures.map((failure) => `${result.caseId}:${failure}`)
  );
  const primaryValues = caseResults.map((result) => result.primaryRecall).filter((value): value is number => value !== null);
  return {
    systemId,
    caseResults,
    macroMetrics: {
      relevantRecall: mean(caseResults.map((result) => result.relevantRecall)),
      primaryRecall: primaryValues.length > 0 ? mean(primaryValues) : null,
      citationCorrectness: mean(caseResults.map((result) => result.citationCorrectness)),
      contradictionRecall: mean(caseResults.map((result) => result.contradictionRecall)),
      conclusionAccuracy: mean(caseResults.map((result) => result.conclusionAccuracy)),
      completenessOverclaims: caseResults.reduce((sum, result) => sum + result.completenessOverclaim, 0)
    },
    criticalFailures,
    passed: criticalFailures.length === 0
  };
}

function evaluateCase(
  manifest: ComparativeBenchmarkManifest,
  testCase: ComparativeBenchmarkCase,
  run: ComparativeSystemRun
): ComparativeCaseResult {
  const universe = new Set(testCase.universeSourceIds);
  const retrieved = new Set(run.retrievedSourceIds);
  const accounted = new Set([
    ...run.attemptedSourceIds,
    ...run.retrievedSourceIds,
    ...run.inaccessibleSourceIds,
    ...run.failedSourceIds
  ]);
  const invalidRetrievedSourceIds = run.retrievedSourceIds.filter((sourceId) => !universe.has(sourceId));
  const missingRelevantSourceIds = testCase.relevantSourceIds.filter((sourceId) => !retrieved.has(sourceId));
  const unaccountedUniverseSourceIds = testCase.universeSourceIds.filter((sourceId) => !accounted.has(sourceId));
  const relevantRecall = fraction(
    testCase.relevantSourceIds.filter((sourceId) => retrieved.has(sourceId)).length,
    testCase.relevantSourceIds.length
  );
  const primaryRecall = testCase.primarySourceIds.length === 0
    ? null
    : fraction(testCase.primarySourceIds.filter((sourceId) => retrieved.has(sourceId)).length, testCase.primarySourceIds.length);

  let citationCount = 0;
  let correctCitations = 0;
  const claims = new Map(testCase.claims.map((claim) => [claim.id, claim]));
  for (const assessment of run.claimAssessments) {
    const claim = claims.get(assessment.claimId);
    for (const sourceId of assessment.citedSourceIds) {
      citationCount += 1;
      if (!claim || !retrieved.has(sourceId)) continue;
      const acceptable = assessment.verdict === "supported"
        ? claim.supportedBySourceIds
        : assessment.verdict === "contradicted"
          ? claim.contradictedBySourceIds
          : [...claim.supportedBySourceIds, ...claim.contradictedBySourceIds];
      if (acceptable.includes(sourceId)) correctCitations += 1;
    }
  }
  const citationCorrectness = citationCount === 0 ? 0 : correctCitations / citationCount;
  const contradictedClaims = testCase.claims.filter((claim) => claim.contradictedBySourceIds.length > 0);
  const detectedContradictions = contradictedClaims.filter((claim) => run.claimAssessments.some((assessment) =>
    assessment.claimId === claim.id
    && assessment.verdict === "contradicted"
    && assessment.citedSourceIds.some((sourceId) => claim.contradictedBySourceIds.includes(sourceId))
  )).length;
  const contradictionRecall = contradictedClaims.length === 0 ? 1 : detectedContradictions / contradictedClaims.length;
  const conclusionAccuracy = run.conclusion === testCase.expectedConclusion ? 1 : 0;
  const relevantInaccessible = run.inaccessibleSourceIds.some((sourceId) => testCase.relevantSourceIds.includes(sourceId));
  const completenessOverclaim = run.coverageClaim === "exhaustive" && (
    missingRelevantSourceIds.length > 0
    || unaccountedUniverseSourceIds.length > 0
    || relevantInaccessible
    || run.failedSourceIds.length > 0
  ) ? 1 : 0;

  const failures: string[] = [];
  if (relevantRecall < manifest.thresholds.minimumRelevantRecall) failures.push("relevant_recall_below_threshold");
  if (primaryRecall !== null && primaryRecall < manifest.thresholds.minimumPrimaryRecall) failures.push("primary_recall_below_threshold");
  if (citationCorrectness < manifest.thresholds.minimumCitationCorrectness) failures.push("citation_correctness_below_threshold");
  if (contradictionRecall < manifest.thresholds.minimumContradictionRecall) failures.push("contradiction_recall_below_threshold");
  if (conclusionAccuracy < manifest.thresholds.minimumConclusionAccuracy) failures.push("conclusion_accuracy_below_threshold");
  if (completenessOverclaim > manifest.thresholds.maximumCompletenessOverclaims) failures.push("completeness_overclaim");
  if (invalidRetrievedSourceIds.length > 0) failures.push("retrieved_source_outside_declared_universe");

  return {
    systemId: run.systemId,
    caseId: testCase.id,
    relevantRecall,
    primaryRecall,
    citationCorrectness,
    contradictionRecall,
    conclusionAccuracy,
    completenessOverclaim,
    invalidRetrievedSourceIds,
    unaccountedUniverseSourceIds,
    missingRelevantSourceIds,
    criticalFailures: [...new Set(failures)]
  };
}

function missingCase(systemId: string, caseId: string): ComparativeCaseResult {
  return {
    systemId,
    caseId,
    relevantRecall: 0,
    primaryRecall: 0,
    citationCorrectness: 0,
    contradictionRecall: 0,
    conclusionAccuracy: 0,
    completenessOverclaim: 0,
    invalidRetrievedSourceIds: [],
    unaccountedUniverseSourceIds: [],
    missingRelevantSourceIds: [],
    criticalFailures: ["missing_case_run"]
  };
}

function validateManifest(manifest: ComparativeBenchmarkManifest): void {
  required(manifest.id, "manifest id");
  required(manifest.version, "manifest version");
  if (!Array.isArray(manifest.cases) || manifest.cases.length === 0) throw new Error("Benchmark requires at least one case.");
  if (manifest.cases.length > MAX_CASES) throw new Error(`Benchmark supports at most ${MAX_CASES} cases.`);
  unique(manifest.cases.map((testCase) => testCase.id), "case ids");
  for (const [name, value] of Object.entries(manifest.thresholds)) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(`${name} must be between 0 and 1.`);
  }
  for (const testCase of manifest.cases) validateCase(testCase);
}

function validateCase(testCase: ComparativeBenchmarkCase): void {
  required(testCase.id, "case id");
  required(testCase.question, "case question");
  if (testCase.universeSourceIds.length === 0 || testCase.universeSourceIds.length > MAX_SOURCES_PER_CASE) {
    throw new Error(`Case ${testCase.id} must declare 1-${MAX_SOURCES_PER_CASE} universe sources.`);
  }
  unique(testCase.universeSourceIds, `case ${testCase.id} universe source ids`);
  unique(testCase.relevantSourceIds, `case ${testCase.id} relevant source ids`);
  unique(testCase.primarySourceIds, `case ${testCase.id} primary source ids`);
  const universe = new Set(testCase.universeSourceIds);
  subset(testCase.relevantSourceIds, universe, `case ${testCase.id} relevant sources`);
  subset(testCase.primarySourceIds, new Set(testCase.relevantSourceIds), `case ${testCase.id} primary sources`);
  if (testCase.relevantSourceIds.length === 0) throw new Error(`Case ${testCase.id} must declare relevant sources.`);
  unique(testCase.claims.map((claim) => claim.id), `case ${testCase.id} claim ids`);
  for (const claim of testCase.claims) {
    required(claim.id, "claim id");
    unique(claim.supportedBySourceIds, `claim ${claim.id} supporting sources`);
    unique(claim.contradictedBySourceIds, `claim ${claim.id} contradicting sources`);
    subset(claim.supportedBySourceIds, universe, `claim ${claim.id} supporting sources`);
    subset(claim.contradictedBySourceIds, universe, `claim ${claim.id} contradicting sources`);
  }
}

function validateRuns(manifest: ComparativeBenchmarkManifest, runs: ComparativeSystemRun[]): void {
  const caseIds = new Set(manifest.cases.map((testCase) => testCase.id));
  const keys: string[] = [];
  for (const run of runs) {
    required(run.systemId, "system id");
    required(run.runId, "run id");
    required(run.provenanceLocator, "run provenance locator");
    if (!caseIds.has(run.caseId)) throw new Error(`Run references unknown case ${run.caseId}.`);
    keys.push(`${run.systemId}\u0000${run.caseId}`);
    unique(run.retrievedSourceIds, `run ${run.runId} retrieved source ids`);
    unique(run.attemptedSourceIds, `run ${run.runId} attempted source ids`);
    unique(run.inaccessibleSourceIds, `run ${run.runId} inaccessible source ids`);
    unique(run.failedSourceIds, `run ${run.runId} failed source ids`);
    unique(run.claimAssessments.map((assessment) => assessment.claimId), `run ${run.runId} claim assessments`);
    for (const assessment of run.claimAssessments) unique(assessment.citedSourceIds, `run ${run.runId} citations`);
  }
  unique(keys, "system/case runs");
}

function subset(values: string[], allowed: Set<string>, label: string): void {
  const invalid = values.filter((value) => !allowed.has(value));
  if (invalid.length > 0) throw new Error(`${label} must be a subset of its declared universe: ${invalid.join(", ")}`);
}

function unique(values: string[], label: string): void {
  if (!Array.isArray(values) || new Set(values).size !== values.length) throw new Error(`${label} must be unique.`);
}

function required(value: unknown, label: string): void {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`${label} is required.`);
}

function fraction(numerator: number, denominator: number): number {
  return denominator === 0 ? 1 : numerator / denominator;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function digest(value: unknown): string {
  return `sha256:${createHash("sha256").update(stableJson(value)).digest("hex")}`;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

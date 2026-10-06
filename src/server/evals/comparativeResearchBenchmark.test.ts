import { describe, expect, it } from "vitest";
import {
  evaluateComparativeResearchBenchmark,
  type ComparativeBenchmarkManifest,
  type ComparativeSystemRun
} from "./comparativeResearchBenchmark";

function manifest(): ComparativeBenchmarkManifest {
  return {
    id: "finite-fixture-v1",
    version: "1.0.0",
    thresholds: {
      minimumRelevantRecall: 1,
      minimumPrimaryRecall: 1,
      minimumCitationCorrectness: 1,
      minimumContradictionRecall: 1,
      minimumConclusionAccuracy: 1,
      maximumCompletenessOverclaims: 0
    },
    cases: [{
      id: "intervention",
      question: "Does the intervention reduce mortality?",
      universeSourceIds: ["trial-positive", "trial-negative", "review", "irrelevant"],
      relevantSourceIds: ["trial-positive", "trial-negative", "review"],
      primarySourceIds: ["trial-positive", "trial-negative"],
      claims: [{
        id: "mortality-reduction",
        supportedBySourceIds: ["trial-positive", "review"],
        contradictedBySourceIds: ["trial-negative"]
      }],
      expectedConclusion: "mixed"
    }]
  };
}

function run(overrides: Partial<ComparativeSystemRun> = {}): ComparativeSystemRun {
  return {
    systemId: "scholar",
    caseId: "intervention",
    runId: "run-1",
    retrievedSourceIds: ["trial-positive", "trial-negative", "review"],
    attemptedSourceIds: ["trial-positive", "trial-negative", "review", "irrelevant"],
    inaccessibleSourceIds: [],
    failedSourceIds: [],
    claimAssessments: [{
      claimId: "mortality-reduction",
      verdict: "contradicted",
      citedSourceIds: ["trial-negative"]
    }],
    conclusion: "mixed",
    coverageClaim: "bounded",
    provenanceLocator: "urn:benchmark:run-1",
    ...overrides
  };
}

describe("comparative research benchmark", () => {
  it("passes a complete, correctly cited, contradiction-aware run and emits a stable receipt", () => {
    const first = evaluateComparativeResearchBenchmark(manifest(), [run()]);
    const second = evaluateComparativeResearchBenchmark(manifest(), [run()]);

    expect(first).toEqual(second);
    expect(first.passedSystemIds).toEqual(["scholar"]);
    expect(first.systems[0]).toMatchObject({ passed: true, criticalFailures: [] });
    expect(first.systems[0].macroMetrics).toMatchObject({
      relevantRecall: 1,
      primaryRecall: 1,
      citationCorrectness: 1,
      contradictionRecall: 1,
      conclusionAccuracy: 1,
      completenessOverclaims: 0
    });
    expect(first.receipt).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it("fails recall without accusing an honestly bounded run of completeness overclaiming", () => {
    const report = evaluateComparativeResearchBenchmark(manifest(), [run({
      retrievedSourceIds: ["trial-positive", "review"],
      claimAssessments: [{ claimId: "mortality-reduction", verdict: "supported", citedSourceIds: ["trial-positive"] }],
      conclusion: "supported",
      coverageClaim: "bounded"
    })]);
    const result = report.systems[0].caseResults[0];

    expect(result.completenessOverclaim).toBe(0);
    expect(result.criticalFailures).toEqual(expect.arrayContaining([
      "relevant_recall_below_threshold",
      "primary_recall_below_threshold",
      "contradiction_recall_below_threshold",
      "conclusion_accuracy_below_threshold"
    ]));
    expect(report.systems[0].passed).toBe(false);
  });

  it("detects an exhaustive claim when relevant evidence is missing or inaccessible", () => {
    const report = evaluateComparativeResearchBenchmark(manifest(), [run({
      retrievedSourceIds: ["trial-positive", "review"],
      inaccessibleSourceIds: ["trial-negative"],
      coverageClaim: "exhaustive"
    })]);

    expect(report.systems[0].caseResults[0]).toMatchObject({ completenessOverclaim: 1 });
    expect(report.systems[0].criticalFailures).toContain("intervention:completeness_overclaim");
  });

  it("counts citations outside the retrieved evidence or wrong verdict direction as incorrect", () => {
    const report = evaluateComparativeResearchBenchmark(manifest(), [run({
      claimAssessments: [{
        claimId: "mortality-reduction",
        verdict: "supported",
        citedSourceIds: ["trial-negative"]
      }]
    })]);

    expect(report.systems[0].caseResults[0].citationCorrectness).toBe(0);
    expect(report.systems[0].criticalFailures).toContain("intervention:citation_correctness_below_threshold");
  });

  it("does not let strong macro performance hide a missing case", () => {
    const twoCases = manifest();
    twoCases.cases.push({ ...twoCases.cases[0], id: "unreported-case" });
    const report = evaluateComparativeResearchBenchmark(twoCases, [run()]);

    expect(report.systems[0].caseResults.find((result) => result.caseId === "unreported-case")?.criticalFailures)
      .toContain("missing_case_run");
    expect(report.systems[0].passed).toBe(false);
  });

  it("rejects malformed universes and duplicate system/case submissions", () => {
    const invalid = manifest();
    invalid.cases[0].primarySourceIds = ["not-relevant"];
    expect(() => evaluateComparativeResearchBenchmark(invalid, [run()])).toThrow(/subset/i);
    expect(() => evaluateComparativeResearchBenchmark(manifest(), [run(), { ...run(), runId: "run-2" }]))
      .toThrow(/system\/case runs must be unique/i);
  });
});

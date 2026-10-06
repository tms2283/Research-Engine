import { describe, expect, it } from "vitest";
import { evaluateComparativeResearchBenchmark, type ComparativeSystemRun } from "./comparativeResearchBenchmark";
import { createComparativeResearchFixtureManifest } from "./comparativeResearchFixtures";

describe("cross-domain comparative benchmark fixtures", () => {
  it("cover conflict, publication-state changes, and causal overreach in finite declared universes", () => {
    const manifest = createComparativeResearchFixtureManifest();
    expect(manifest.cases.map((testCase) => testCase.id)).toEqual([
      "clinical-conflicting-mortality",
      "retraction-and-version-chain",
      "causal-observational-policy"
    ]);
    expect(manifest.cases.every((testCase) =>
      testCase.primarySourceIds.length > 0
      && testCase.claims.some((claim) => claim.contradictedBySourceIds.length > 0)
    )).toBe(true);
  });

  it("is executable by captured systems and retains per-case failures", () => {
    const manifest = createComparativeResearchFixtureManifest();
    const runs: ComparativeSystemRun[] = manifest.cases.map((testCase, index) => ({
      systemId: "fixture-oracle-not-a-product-score",
      caseId: testCase.id,
      runId: `oracle-${index + 1}`,
      retrievedSourceIds: [...testCase.relevantSourceIds],
      attemptedSourceIds: [...testCase.universeSourceIds],
      inaccessibleSourceIds: [],
      failedSourceIds: [],
      claimAssessments: testCase.claims.map((claim) => ({
        claimId: claim.id,
        verdict: "contradicted" as const,
        citedSourceIds: [claim.contradictedBySourceIds[0]]
      })),
      conclusion: testCase.expectedConclusion,
      coverageClaim: "bounded" as const,
      provenanceLocator: `urn:fixture:oracle:${testCase.id}`
    }));
    const report = evaluateComparativeResearchBenchmark(manifest, runs);
    expect(report.passedSystemIds).toEqual(["fixture-oracle-not-a-product-score"]);

    const incomplete = runs.map((run, index) => index === 1
      ? { ...run, retrievedSourceIds: run.retrievedSourceIds.slice(0, 1), coverageClaim: "exhaustive" as const }
      : run);
    const failed = evaluateComparativeResearchBenchmark(manifest, incomplete);
    expect(failed.systems[0].criticalFailures).toEqual(expect.arrayContaining([
      "retraction-and-version-chain:relevant_recall_below_threshold",
      "retraction-and-version-chain:primary_recall_below_threshold",
      "retraction-and-version-chain:completeness_overclaim"
    ]));
  });
});

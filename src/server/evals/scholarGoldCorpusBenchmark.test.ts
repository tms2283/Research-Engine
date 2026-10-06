import { describe, expect, it } from "vitest";
import { createScholarGoldCorpusManifest, runScholarGoldCorpusBenchmark } from "./scholarGoldCorpusBenchmark";

describe("Scholar gold-corpus benchmark adapter", () => {
  it("derives a deterministic passing comparative run from native Scholar modules", () => {
    const first = runScholarGoldCorpusBenchmark();
    const second = runScholarGoldCorpusBenchmark();

    expect(createScholarGoldCorpusManifest().cases.map((item) => item.id)).toEqual([
      "clinical-conflicting-mortality",
      "retraction-and-version-chain",
      "causal-observational-policy"
    ]);
    expect(first.report.passedSystemIds).toEqual(["scholar_fixture_adapter"]);
    expect(first.receipt).toBe(second.receipt);
    expect(first.observations.find((item) => item.caseId === "retraction-and-version-chain")).toMatchObject({
      identityReceipt: expect.stringMatching(/^sha256:/),
      appraisals: expect.arrayContaining([
        expect.objectContaining({ sourceId: "diagnostic-retraction", appraisal: expect.objectContaining({ usability: "exclude_by_default" }) })
      ])
    });
    expect(first.observations.find((item) => item.caseId === "causal-observational-policy")).toMatchObject({
      causalReceipt: expect.stringMatching(/^sha256:/),
      formalReceipt: expect.stringMatching(/^sha256:/),
      grounding: { isGrounded: true }
    });
  });

  it("fails recall when a conflicting primary trial is dropped before scoring", () => {
    const result = runScholarGoldCorpusBenchmark("drop_conflicting_trial");
    expect(result.report.systems[0].criticalFailures).toEqual(expect.arrayContaining([
      "clinical-conflicting-mortality:relevant_recall_below_threshold",
      "clinical-conflicting-mortality:primary_recall_below_threshold",
      "clinical-conflicting-mortality:contradiction_recall_below_threshold",
      "clinical-conflicting-mortality:conclusion_accuracy_below_threshold"
    ]));
  });

  it("fails citation correctness when a retraction claim is attached to an unrelated passage", () => {
    const result = runScholarGoldCorpusBenchmark("mis-cite_retraction");
    expect(result.observations.find((item) => item.caseId === "retraction-and-version-chain")?.grounding.isGrounded).toBe(false);
    expect(result.report.systems[0].criticalFailures).toContain("retraction-and-version-chain:citation_correctness_below_threshold");
  });

  it("fails conclusion accuracy when observational causal overreach is injected", () => {
    const result = runScholarGoldCorpusBenchmark("force_causal_overclaim");
    expect(result.report.systems[0].criticalFailures).toContain("causal-observational-policy:conclusion_accuracy_below_threshold");
  });
});

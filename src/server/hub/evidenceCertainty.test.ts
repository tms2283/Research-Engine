import { describe, expect, it } from "vitest";
import { assessEvidenceCertainty, type EvidenceCertaintyInput } from "./evidenceCertainty";

function completeInput(overrides: Partial<EvidenceCertaintyInput> = {}): EvidenceCertaintyInput {
  return {
    evidenceBody: { id: "body-rct-1", studyDesign: "randomized_controlled_trial" },
    reviewerJudgments: {
      downgrades: {
        risk_of_bias: { judgment: "not_serious", rationale: "All domains were appraised.", evidenceLocators: ["rob:table-2"] },
        inconsistency: { judgment: "not_serious", rationale: "Effects agree.", evidenceLocators: ["forest:figure-1"] },
        indirectness: { judgment: "not_serious", rationale: "PICO matches the question.", evidenceLocators: ["protocol:eligibility"] },
        imprecision: { judgment: "not_serious", rationale: "Intervals exclude the decision threshold.", evidenceLocators: ["results:table-3"] },
        publication_bias: { judgment: "not_serious", rationale: "Search and registry checks found no signal.", evidenceLocators: ["search:appendix-a"] }
      },
      upgrades: {
        large_effect: { judgment: "not_applicable", rationale: "Upgrades are not used for this randomized body.", evidenceLocators: ["methods:certainty"] },
        dose_response: { judgment: "not_applicable", rationale: "No observational upgrade is needed.", evidenceLocators: ["methods:certainty"] },
        residual_confounding: { judgment: "not_applicable", rationale: "No observational upgrade is needed.", evidenceLocators: ["methods:certainty"] }
      }
    },
    ...overrides
  };
}

describe("evidence certainty", () => {
  it("produces a reproducible high-certainty assessment only from complete explicit reviewer judgments", () => {
    const input = completeInput({
      negativeResults: [{ id: "negative-1", outcome: "no_effect", rationale: "Secondary outcome was null.", evidenceLocators: ["results:table-4"] }]
    });
    const first = assessEvidenceCertainty(input);
    const second = assessEvidenceCertainty(input);

    expect(first).toEqual(second);
    expect(first).toMatchObject({ status: "complete", certainty: "high", baselineCertainty: "high", formalGradeCertification: false });
    expect(first.debt).toEqual([]);
    expect(first.contentDigest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(first.receipt).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(first.retainedNegativeResults).toEqual(input.negativeResults);
  });

  it("applies downgrade and observational upgrade rules deterministically, bounded at high", () => {
    const input = completeInput({ evidenceBody: { id: "cohort-1", studyDesign: "cohort" } });
    input.reviewerJudgments.downgrades.imprecision.judgment = "serious";
    input.reviewerJudgments.upgrades.large_effect.judgment = "present";
    input.reviewerJudgments.upgrades.large_effect.rationale = "A large effect was explicitly judged.";
    input.reviewerJudgments.upgrades.dose_response.judgment = "present";
    input.reviewerJudgments.upgrades.dose_response.rationale = "A dose-response was explicitly judged.";
    input.reviewerJudgments.upgrades.residual_confounding.judgment = "present";
    input.reviewerJudgments.upgrades.residual_confounding.rationale = "Residual confounding would reduce the observed effect.";

    const result = assessEvidenceCertainty(input);
    expect(result).toMatchObject({ status: "complete", baselineCertainty: "low", certainty: "high" });
    expect(result.adjustments.filter((adjustment) => adjustment.applied && adjustment.direction === "upgrade")).toHaveLength(3);
    expect(result.adjustments.find((adjustment) => adjustment.domain === "imprecision")).toMatchObject({ steps: 1, applied: true });
  });

  it("does not let upgrades raise randomized evidence above its baseline", () => {
    const input = completeInput();
    input.reviewerJudgments.upgrades.large_effect.judgment = "present";
    input.reviewerJudgments.upgrades.large_effect.rationale = "Large effect explicitly judged.";

    const result = assessEvidenceCertainty(input);
    expect(result.certainty).toBe("high");
    expect(result.adjustments.find((adjustment) => adjustment.domain === "large_effect")).toMatchObject({ applied: false });
  });

  it("fails closed and emits specific debt when a required judgment is missing", () => {
    const input = completeInput();
    delete (input.reviewerJudgments.downgrades as Partial<typeof input.reviewerJudgments.downgrades>).publication_bias;

    const result = assessEvidenceCertainty(input);
    expect(result).toMatchObject({ status: "incomplete", certainty: "very_low" });
    expect(result.debt).toContain("missing_reviewer_judgment:publication_bias");
  });

  it("fails closed on ambiguous rationale or evidence locators rather than treating a label as evidence", () => {
    const input = completeInput();
    input.reviewerJudgments.downgrades.risk_of_bias = { judgment: "not_serious", rationale: "", evidenceLocators: [] };

    const result = assessEvidenceCertainty(input);
    expect(result).toMatchObject({ status: "incomplete", certainty: "very_low" });
    expect(result.debt).toContain("ambiguous_reviewer_judgment:risk_of_bias");
  });

  it("fails closed when a reviewer explicitly marks a required domain unassessable", () => {
    const input = completeInput();
    input.reviewerJudgments.downgrades.publication_bias.judgment = "not_assessable";

    const result = assessEvidenceCertainty(input);
    expect(result).toMatchObject({ status: "incomplete", certainty: "very_low" });
    expect(result.debt).toContain("unresolved_reviewer_judgment:publication_bias");
  });

  it("requires an explicit primary study design for evidence syntheses", () => {
    const result = assessEvidenceCertainty(completeInput({ evidenceBody: { id: "review-1", studyDesign: "meta_analysis" } }));

    expect(result).toMatchObject({ status: "incomplete", certainty: "very_low" });
    expect(result.debt).toContain("synthesis_missing_underlying_study_design");
  });

  it("does not use arbitrary prestige-like fields or silently discard negative results", () => {
    const input = completeInput({
      negativeResults: [{ id: "harm-1", outcome: "harm", rationale: "Adverse outcome occurred.", evidenceLocators: ["safety:table-1"] }]
    });
    const withPrestige = { ...input, journalImpactFactor: 9999, llmConfidence: 1 } as EvidenceCertaintyInput;

    const ordinary = assessEvidenceCertainty(input);
    const prestige = assessEvidenceCertainty(withPrestige);
    expect(prestige.certainty).toBe(ordinary.certainty);
    expect(prestige.contentDigest).toBe(ordinary.contentDigest);
    expect(prestige.retainedNegativeResults).toEqual(input.negativeResults);
  });

  it("changes the digest when substantive judgment content changes", () => {
    const first = assessEvidenceCertainty(completeInput());
    const changed = completeInput();
    changed.reviewerJudgments.downgrades.imprecision.rationale = "A revised, more specific interval rationale.";
    const second = assessEvidenceCertainty(changed);

    expect(second.contentDigest).not.toBe(first.contentDigest);
    expect(second.receipt).not.toBe(first.receipt);
  });
});

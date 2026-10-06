import { describe, expect, it } from "vitest";
import { appraiseSource } from "./sourceAppraisal";

describe("source appraisal", () => {
  it("keeps preprints distinct from peer-reviewed primary evidence", () => {
    const appraisal = appraiseSource({
      title: "A new intervention for sleep",
      uri: "https://arxiv.org/abs/2608.01234",
      metadata: { venue: "arXiv" }
    });

    expect(appraisal.publicationStage).toBe("preprint");
    expect(appraisal.evidenceClass).toBe("unreviewed_research");
    expect(appraisal.retractionStatus).toBe("not_checked");
    expect(appraisal.warnings).toContain("preprint_not_peer_reviewed");
    expect(appraisal.requiresHumanReview).toBe(true);
  });

  it("recognizes systematic reviews without claiming a completed risk-of-bias assessment", () => {
    const appraisal = appraiseSource({
      title: "A systematic review and meta-analysis of sleep interventions",
      abstract: "We performed a systematic review and meta-analysis of randomized trials.",
      metadata: { peerReviewed: true }
    });

    expect(appraisal.publicationStage).toBe("peer_reviewed");
    expect(appraisal.evidenceClass).toBe("evidence_synthesis");
    expect(appraisal.studyDesign).toBe("meta_analysis");
    expect(appraisal.riskOfBias).toBe("not_assessed");
    expect(appraisal.warnings).toContain("risk_of_bias_not_assessed");
  });

  it("fails closed on explicit retraction signals", () => {
    const appraisal = appraiseSource({
      title: "RETRACTED: Effects of compound X",
      metadata: { retracted: true, peerReviewed: true }
    });

    expect(appraisal.retractionStatus).toBe("retracted");
    expect(appraisal.usability).toBe("exclude_by_default");
    expect(appraisal.riskOfBias).toBe("high");
    expect(appraisal.warnings).toContain("retracted_source");
  });

  it("treats official datasets as records rather than automatically validated conclusions", () => {
    const appraisal = appraiseSource({
      title: "National labor force dataset",
      uri: "https://data.bls.gov/example",
      metadata: { sourceType: "dataset", publisher: "Bureau of Labor Statistics" }
    });

    expect(appraisal.publicationStage).toBe("official_record");
    expect(appraisal.evidenceClass).toBe("primary_record");
    expect(appraisal.studyDesign).toBe("dataset");
    expect(appraisal.riskOfBias).toBe("not_assessed");
  });

  it("recognizes randomized trials but preserves appraisal debt", () => {
    const appraisal = appraiseSource({
      title: "Randomized controlled trial of intervention Y",
      abstract: "Participants were randomly assigned to intervention and placebo groups.",
      metadata: { peerReviewed: true }
    });

    expect(appraisal.evidenceClass).toBe("primary_empirical");
    expect(appraisal.studyDesign).toBe("randomized_controlled_trial");
    expect(appraisal.riskOfBias).toBe("not_assessed");
    expect(appraisal.requiresHumanReview).toBe(true);
  });

  it("does not invent quality for an unknown metadata stub", () => {
    const appraisal = appraiseSource({ title: "Interesting result" });

    expect(appraisal.publicationStage).toBe("unknown");
    expect(appraisal.evidenceClass).toBe("unknown");
    expect(appraisal.studyDesign).toBe("unknown");
    expect(appraisal.retractionStatus).toBe("not_checked");
    expect(appraisal.usability).toBe("review_required");
  });

  it("does not let an inherited trust label override contradictory metadata", () => {
    const appraisal = appraiseSource({
      title: "Retracted clinical report",
      trustLabel: "primary_source",
      metadata: { retractionStatus: "retracted" }
    });

    expect(appraisal.retractionStatus).toBe("retracted");
    expect(appraisal.usability).toBe("exclude_by_default");
    expect(appraisal.signals).toContain("inherited_trust_label:primary_source");
  });
});

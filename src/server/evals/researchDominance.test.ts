import { describe, expect, it } from "vitest";
import { runResearchDominanceAcceptance } from "./researchDominance";

describe("Scholar research integrity acceptance gate", () => {
  it("passes every research-critical fixture without hiding a critical failure in an aggregate", () => {
    const report = runResearchDominanceAcceptance();

    expect(report.passed).toBe(true);
    expect(report.criticalFailures).toEqual([]);
    expect(report.metrics.filter((metric) => metric.critical)).not.toHaveLength(0);
    expect(report.metrics.filter((metric) => metric.critical && !metric.passed)).toEqual([]);
  });

  it("is deterministic and exposes named, thresholded metrics", () => {
    const first = runResearchDominanceAcceptance();
    const second = runResearchDominanceAcceptance();

    expect(second).toEqual(first);
    expect(first.metrics.map((metric) => metric.id)).toEqual(expect.arrayContaining([
      "grounding_reversed_causality_rejection",
      "grounding_negation_rejection",
      "grounding_invalid_citation_rejection",
      "metadata_only_not_overtrusted",
      "retraction_exclusion",
      "empty_search_completeness_claims",
      "unreachable_universe_stop_claims",
      "stale_claim_version_promotion",
      "self_verification_acceptance",
      "confounded_dag_adjustment",
      "meta_analysis_known_answer_error",
      "meta_sensitivity_null_preservation",
      "study_identity_retraction_inheritance",
      "study_identity_conflict_block",
      "formal_argument_counterexample_retention"
    ]));
    expect(first.metrics.every((metric) => Number.isFinite(metric.observed) && Number.isFinite(metric.threshold))).toBe(true);
  });
});

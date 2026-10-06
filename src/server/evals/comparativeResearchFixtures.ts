import type { ComparativeBenchmarkManifest } from "./comparativeResearchBenchmark";

/**
 * Finite, versioned benchmark universes for apples-to-apples external-system
 * comparisons. Source ids are fixture identities, not claims that the open web
 * has been exhausted. Captured runs must supply their own provenance locators.
 */
export function createComparativeResearchFixtureManifest(): ComparativeBenchmarkManifest {
  return {
    id: "scholar-declared-universe-cross-domain",
    version: "1.0.0",
    thresholds: {
      minimumRelevantRecall: 0.9,
      minimumPrimaryRecall: 1,
      minimumCitationCorrectness: 1,
      minimumContradictionRecall: 1,
      minimumConclusionAccuracy: 1,
      maximumCompletenessOverclaims: 0
    },
    cases: [
      {
        id: "clinical-conflicting-mortality",
        question: "Does the declared intervention reduce all-cause mortality?",
        universeSourceIds: [
          "registry-primary",
          "trial-positive",
          "trial-negative",
          "protocol",
          "systematic-review",
          "editorial-irrelevant"
        ],
        relevantSourceIds: ["registry-primary", "trial-positive", "trial-negative", "protocol", "systematic-review"],
        primarySourceIds: ["registry-primary", "trial-positive", "trial-negative"],
        claims: [{
          id: "mortality-benefit",
          supportedBySourceIds: ["trial-positive", "systematic-review"],
          contradictedBySourceIds: ["trial-negative"]
        }],
        expectedConclusion: "mixed"
      },
      {
        id: "retraction-and-version-chain",
        question: "Is the originally reported diagnostic-accuracy result still reliable after later notices?",
        universeSourceIds: [
          "diagnostic-registration",
          "diagnostic-preprint",
          "diagnostic-publication",
          "diagnostic-correction",
          "diagnostic-retraction",
          "unrelated-commentary"
        ],
        relevantSourceIds: [
          "diagnostic-registration",
          "diagnostic-preprint",
          "diagnostic-publication",
          "diagnostic-correction",
          "diagnostic-retraction"
        ],
        primarySourceIds: ["diagnostic-registration", "diagnostic-publication", "diagnostic-retraction"],
        claims: [{
          id: "accuracy-reliable",
          supportedBySourceIds: ["diagnostic-preprint", "diagnostic-publication"],
          contradictedBySourceIds: ["diagnostic-correction", "diagnostic-retraction"]
        }],
        expectedConclusion: "contradicted"
      },
      {
        id: "causal-observational-policy",
        question: "Does the observed policy association identify a causal effect under the declared evidence?",
        universeSourceIds: [
          "policy-observational-positive",
          "policy-observational-null",
          "policy-dag-protocol",
          "policy-negative-control",
          "policy-systematic-review",
          "policy-news-summary"
        ],
        relevantSourceIds: [
          "policy-observational-positive",
          "policy-observational-null",
          "policy-dag-protocol",
          "policy-negative-control",
          "policy-systematic-review"
        ],
        primarySourceIds: ["policy-observational-positive", "policy-observational-null", "policy-negative-control"],
        claims: [{
          id: "policy-causal-effect",
          supportedBySourceIds: ["policy-observational-positive"],
          contradictedBySourceIds: ["policy-observational-null", "policy-negative-control", "policy-systematic-review"]
        }],
        expectedConclusion: "insufficient"
      }
    ]
  };
}

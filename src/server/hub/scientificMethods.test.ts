import { describe, expect, it } from "vitest";
import {
  bayesianUpdate,
  planResearchMethods,
  runMetaAnalysis,
  screenSystematicReview
} from "./scientificMethods";

describe("scientific methods", () => {
  describe("systematic review screening", () => {
    it("deduplicates records and produces an auditable PRISMA-style flow", () => {
      const result = screenSystematicReview({
        records: [
          {
            id: "a",
            title: "Randomized trial of sleep therapy in adults",
            abstract: "Adults received sleep therapy or placebo. Fatigue was measured.",
            year: 2024,
            studyDesign: "randomized_controlled_trial",
            peerReviewed: true
          },
          {
            id: "a-duplicate",
            title: "Randomized trial of sleep therapy in adults",
            abstract: "Duplicate index record.",
            year: 2024,
            studyDesign: "randomized_controlled_trial",
            peerReviewed: true
          },
          {
            id: "b",
            title: "Sleep therapy in children",
            abstract: "A pediatric observational study measured fatigue.",
            year: 2023,
            studyDesign: "cohort",
            peerReviewed: true
          },
          {
            id: "c",
            title: "Retracted sleep therapy report",
            abstract: "Adults received sleep therapy.",
            year: 2022,
            studyDesign: "randomized_controlled_trial",
            peerReviewed: true,
            retracted: true
          }
        ],
        criteria: {
          requiredTerms: ["adult", "sleep therapy", "fatigue"],
          excludedTerms: ["children", "pediatric"],
          allowedStudyDesigns: ["randomized_controlled_trial"],
          requirePeerReviewed: true,
          excludeRetracted: true
        }
      });

      expect(result.flow).toEqual({
        identified: 4,
        duplicatesRemoved: 1,
        screened: 3,
        excluded: 2,
        included: 1
      });
      expect(result.included.map((decision) => decision.recordId)).toEqual(["a"]);
      expect(result.excluded.find((decision) => decision.recordId === "b")?.reasons).toContain("excluded_term:pediatric");
      expect(result.excluded.find((decision) => decision.recordId === "c")?.reasons).toContain("retracted");
      expect(result.receipt.criteriaHash).toMatch(/^[a-f0-9]{16}$/);
    });

    it("fails closed when required screening evidence is missing", () => {
      const result = screenSystematicReview({
        records: [{ id: "missing", title: "A promising intervention" }],
        criteria: { requiredTerms: ["mortality"], requirePeerReviewed: true }
      });

      expect(result.included).toHaveLength(0);
      expect(result.excluded[0]?.reasons).toEqual(expect.arrayContaining([
        "missing_required_term:mortality",
        "peer_review_status_not_confirmed"
      ]));
    });
  });

  describe("meta-analysis", () => {
    it("computes a fixed-effect estimate and heterogeneity receipts", () => {
      const result = runMetaAnalysis({
        model: "fixed",
        confidenceLevel: 0.95,
        estimates: [
          { id: "s1", effect: 0.2, standardError: 0.1 },
          { id: "s2", effect: 0.4, standardError: 0.2 }
        ]
      });

      expect(result.pooledEffect).toBeCloseTo(0.24, 8);
      expect(result.standardError).toBeCloseTo(Math.sqrt(1 / 125), 8);
      expect(result.heterogeneity.q).toBeCloseTo(0.8, 8);
      expect(result.heterogeneity.iSquared).toBe(0);
      expect(result.receipt.formula).toBe("inverse_variance_fixed_effect");
    });

    it("computes random-effects tau squared and widens uncertainty for heterogeneous studies", () => {
      const fixed = runMetaAnalysis({
        model: "fixed",
        estimates: [
          { id: "s1", effect: -0.5, standardError: 0.1 },
          { id: "s2", effect: 0.5, standardError: 0.1 },
          { id: "s3", effect: 1.0, standardError: 0.1 }
        ]
      });
      const random = runMetaAnalysis({
        model: "random",
        estimates: [
          { id: "s1", effect: -0.5, standardError: 0.1 },
          { id: "s2", effect: 0.5, standardError: 0.1 },
          { id: "s3", effect: 1.0, standardError: 0.1 }
        ]
      });

      expect(random.heterogeneity.tauSquared).toBeGreaterThan(0);
      expect(random.heterogeneity.iSquared).toBeGreaterThan(90);
      expect(random.standardError).toBeGreaterThan(fixed.standardError);
      expect(random.receipt.formula).toBe("dersimonian_laird_random_effects");
    });

    it("rejects invalid or non-independent inputs instead of manufacturing a result", () => {
      expect(() => runMetaAnalysis({
        model: "fixed",
        estimates: [{ id: "only", effect: 0.2, standardError: 0.1 }]
      })).toThrow(/at least two/i);
      expect(() => runMetaAnalysis({
        model: "fixed",
        estimates: [
          { id: "duplicate", effect: 0.2, standardError: 0.1 },
          { id: "duplicate", effect: 0.3, standardError: 0.1 }
        ]
      })).toThrow(/unique/i);
      expect(() => runMetaAnalysis({
        model: "fixed",
        estimates: [
          { id: "a", effect: 0.2, standardError: 0 },
          { id: "b", effect: 0.3, standardError: 0.1 }
        ]
      })).toThrow(/standardError/i);
    });
  });

  describe("Bayesian evidence updating", () => {
    it("updates odds sequentially and preserves a receipt for every likelihood ratio", () => {
      const result = bayesianUpdate({
        priorProbability: 0.2,
        evidence: [
          { id: "test-positive", likelihoodRatio: 4 },
          { id: "replication", likelihoodRatio: 2 }
        ]
      });

      expect(result.priorOdds).toBeCloseTo(0.25, 10);
      expect(result.posteriorOdds).toBeCloseTo(2, 10);
      expect(result.posteriorProbability).toBeCloseTo(2 / 3, 10);
      expect(result.trajectory).toHaveLength(2);
      expect(result.receipt.assumption).toMatch(/conditional independence/i);
    });

    it("rejects certainty priors and invalid likelihood ratios", () => {
      expect(() => bayesianUpdate({ priorProbability: 1, evidence: [] })).toThrow(/strictly between/i);
      expect(() => bayesianUpdate({
        priorProbability: 0.5,
        evidence: [{ id: "bad", likelihoodRatio: 0 }]
      })).toThrow(/greater than zero/i);
    });
  });

  describe("method planning", () => {
    it("labels native executors separately from guided procedures", () => {
      const plan = planResearchMethods({
        question: "Does treatment X cause lower mortality than placebo?",
        hasEffectEstimates: true,
        hasLongitudinalOutcome: false
      });

      expect(plan.questionKind).toBe("intervention_effect");
      expect(plan.methods).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "systematic_review_screening", execution: "native" }),
        expect.objectContaining({ id: "meta_analysis", execution: "native" }),
        expect.objectContaining({ id: "risk_of_bias", execution: "guided" })
      ]));
      expect(plan.warnings).toContain("Guided methods require a qualified reviewer; Scholar does not claim they were executed.");
    });
  });
});

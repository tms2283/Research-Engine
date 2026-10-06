import { describe, expect, it } from "vitest";
import { CausalEffectEstimationError, estimateCausalEffect } from "./causalEffectEstimation";

describe("native causal effect estimation", () => {
  it("computes a known unadjusted difference in means and does not imply causality without declarations", () => {
    const result = estimateCausalEffect({
      method: "difference_in_means",
      treatmentKey: "treated",
      outcomeKey: "outcome",
      rows: [
        { treated: 1, outcome: 5 }, { treated: 1, outcome: 7 }, { treated: 1, outcome: 9 },
        { treated: 0, outcome: 1 }, { treated: 0, outcome: 3 }, { treated: 0, outcome: 5 }
      ]
    });

    expect(result.effect).toBe(4);
    expect(result.standardError).toBeCloseTo(Math.sqrt(8 / 3), 12);
    expect(result.causalInterpretation.status).toBe("not_claimed");
    expect(result.receipt.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it("fits deterministic stabilized IPTW, reports diagnostics, and preserves a null-free known effect", () => {
    const input = {
      method: "iptw" as const,
      treatmentKey: "treated",
      outcomeKey: "outcome",
      covariateKeys: ["x"],
      declaredAssumptions: ["consistency", "no_interference", "no_unmeasured_confounding", "positivity", "correct_propensity_model"] as const,
      rows: [
        { x: -3, treated: 0, outcome: 0 }, { x: -2, treated: 1, outcome: 2 },
        { x: -1, treated: 0, outcome: 0 }, { x: 0, treated: 1, outcome: 2 },
        { x: 1, treated: 0, outcome: 0 }, { x: 2, treated: 1, outcome: 2 },
        { x: 3, treated: 0, outcome: 0 }, { x: 4, treated: 1, outcome: 2 }
      ]
    };
    const first = estimateCausalEffect(input);
    const second = estimateCausalEffect(input);

    expect(first.method).toBe("iptw");
    expect(first.effect).toBeCloseTo(2, 12);
    expect(first.diagnostics.effectiveSampleSize.treated).toBeGreaterThanOrEqual(2);
    expect(first.truncationSensitivity).toHaveLength(2);
    expect(first.causalInterpretation.status).toBe("assumption_dependent");
    expect(first.receipt).toEqual(second.receipt);
    expect(first.propensityModel).toEqual(second.propensityModel);
  });

  it("computes known row-level DiD while explicitly retaining unverified parallel trends", () => {
    const result = estimateCausalEffect({
      method: "difference_in_differences",
      declaredAssumptions: ["consistency", "no_interference", "no_unmeasured_confounding", "positivity", "parallel_trends"],
      data: {
        kind: "rows",
        groupKey: "group",
        timeKey: "period",
        outcomeKey: "outcome",
        treatedGroupValue: "T",
        postTimeValue: "post",
        rows: [
          { group: "T", period: "pre", outcome: 2 }, { group: "T", period: "pre", outcome: 4 },
          { group: "T", period: "post", outcome: 7 }, { group: "T", period: "post", outcome: 9 },
          { group: "C", period: "pre", outcome: 1 }, { group: "C", period: "pre", outcome: 3 },
          { group: "C", period: "post", outcome: 3 }, { group: "C", period: "post", outcome: 5 }
        ]
      }
    });

    expect(result.effect).toBe(3);
    expect(result.standardError).toBeCloseTo(2, 12);
    expect(result.diagnostics.parallelTrends).toMatchObject({ status: "unverified", declared: true });
  });

  it("accepts declared aggregate DiD cells but refuses to invent uncertainty when variance is absent", () => {
    const result = estimateCausalEffect({
      method: "difference_in_differences",
      data: {
        kind: "aggregates",
        cells: [
          { group: "treated", time: "pre", meanOutcome: 4, count: 10 },
          { group: "treated", time: "post", meanOutcome: 10, count: 10 },
          { group: "control", time: "pre", meanOutcome: 2, count: 10 },
          { group: "control", time: "post", meanOutcome: 5, count: 10 }
        ]
      }
    });

    expect(result.effect).toBe(3);
    expect(result.standardError).toBeNull();
    expect(result.analyticUncertainty.available).toBe(false);
  });

  it("fails closed on invalid treatment values, separated IPTW, incomplete DiD, and bounded row overflow", () => {
    expect(() => estimateCausalEffect({
      method: "difference_in_means", treatmentKey: "t", outcomeKey: "y",
      rows: [{ t: "yes", y: 1 }, { t: 1, y: 2 }, { t: 0, y: 3 }, { t: 0, y: 4 }]
    })).toThrow(CausalEffectEstimationError);

    expect(() => estimateCausalEffect({
      method: "iptw", treatmentKey: "t", outcomeKey: "y", covariateKeys: ["x"],
      rows: [
        { x: -2, t: 0, y: 1 }, { x: -1, t: 0, y: 2 },
        { x: 1, t: 1, y: 3 }, { x: 2, t: 1, y: 4 }
      ]
    })).toThrow(/positivity|converg|singular/i);

    expect(() => estimateCausalEffect({
      method: "difference_in_differences",
      data: { kind: "aggregates", cells: [
        { group: "treated", time: "pre", meanOutcome: 1, count: 2 },
        { group: "treated", time: "post", meanOutcome: 2, count: 2 },
        { group: "control", time: "pre", meanOutcome: 1, count: 2 }
      ] }
    })).toThrow(/four|missing/i);

    expect(() => estimateCausalEffect({
      method: "difference_in_means", treatmentKey: "t", outcomeKey: "y",
      rows: Array.from({ length: 5_001 }, (_, index) => ({ t: index % 2, y: index }))
    })).toThrow(/5000/i);
  });
});

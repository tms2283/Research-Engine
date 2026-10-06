import { describe, expect, it } from "vitest";
import { runMetaSensitivity } from "./metaSensitivity";

const heterogeneous = [
  { id: "a", effect: -0.5, standardError: 0.1 },
  { id: "b", effect: 0.5, standardError: 0.1 },
  { id: "c", effect: 1, standardError: 0.1 }
];

describe("meta-analytic sensitivity", () => {
  it("deterministically calculates fixed and DerSimonian-Laird leave-one-out estimates with declared thresholds", () => {
    const input = {
      estimates: heterogeneous,
      thresholds: { pooledEffectShiftStandardErrors: 0.5, tauSquaredRelativeChange: 0.25 },
      cumulativeOrder: ["b", "a", "c"]
    };
    const first = runMetaSensitivity(input);
    const second = runMetaSensitivity(input);

    expect(first.fixed.pooledEffect).toBeCloseTo(1 / 3, 12);
    expect(first.random.heterogeneity.tauSquared).toBeGreaterThan(0);
    expect(first.leaveOneOut).toMatchObject({ status: "available", thresholds: input.thresholds });
    expect(first.leaveOneOut.analyses).toHaveLength(3);
    expect(first.leaveOneOut.analyses[0].fixed.k).toBe(2);
    expect(first.leaveOneOut.analyses[0].random.model).toBe("dersimonian_laird_random");
    expect(first.cumulative?.declaredOrder).toEqual(["b", "a", "c"]);
    expect(first.cumulative?.analyses[0]).toMatchObject({ status: "unavailable", k: 1 });
    expect(first.cumulative?.analyses[2]).toMatchObject({ status: "available", k: 3 });
    expect(first.receipt).toEqual(second.receipt);
    expect(first.receipt.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it("reports the random-effects prediction interval with k - 2 degrees of freedom", () => {
    const result = runMetaSensitivity({ estimates: heterogeneous });

    expect(result.predictionInterval).toMatchObject({ status: "available", degreesOfFreedom: 1 });
    expect(result.predictionInterval.lower).toBeLessThan(result.random.pooledEffect);
    expect(result.predictionInterval.upper).toBeGreaterThan(result.random.pooledEffect);
    expect(result.predictionInterval.limitations.join(" ")).toMatch(/k - 2/i);
  });

  it("fails closed for Egger regression when k or precision variation is inadequate", () => {
    const small = runMetaSensitivity({ estimates: heterogeneous });
    expect(small.funnelAsymmetry).toMatchObject({
      status: "unavailable",
      exploratory: true,
      causalInterpretation: "not_causal"
    });
    expect(small.retainedNegativeOrNullResults).toContain("egger_withheld_not_interpretable_as_no_publication_bias");

    const samePrecision = runMetaSensitivity({
      estimates: Array.from({ length: 10 }, (_, index) => ({ id: `s${index}`, effect: index / 10, standardError: 0.2 }))
    });
    expect(samePrecision.funnelAsymmetry).toMatchObject({ status: "unavailable", reason: expect.stringMatching(/precision/i) });
  });

  it("runs an exploratory, explicitly non-causal Egger intercept test only for valid k >= 10 inputs", () => {
    const result = runMetaSensitivity({
      estimates: Array.from({ length: 10 }, (_, index) => ({
        id: `s${index}`,
        effect: 0.1 + index * 0.01 + (index % 2 === 0 ? 0.015 : -0.01),
        standardError: 0.1 + index * 0.01
      }))
    });

    expect(result.funnelAsymmetry).toMatchObject({
      status: "available",
      method: "egger_linear_regression_intercept",
      exploratory: true,
      causalInterpretation: "not_causal",
      degreesOfFreedom: 8
    });
    expect(result.funnelAsymmetry.pValueTwoSided).toBeGreaterThanOrEqual(0);
    expect(result.funnelAsymmetry.pValueTwoSided).toBeLessThanOrEqual(1);
  });

  it("refuses invalid, duplicate, oversized, and undeclared cumulative inputs", () => {
    expect(() => runMetaSensitivity({
      estimates: [{ id: "a", effect: 0, standardError: 0.1 }, { id: " a ", effect: 0.1, standardError: 0.1 }]
    })).toThrow(/duplicate/i);
    expect(() => runMetaSensitivity({ estimates: [{ id: "a", effect: 0, standardError: Number.POSITIVE_INFINITY }, { id: "b", effect: 0, standardError: 0.1 }] })).toThrow(/standardError/i);
    expect(() => runMetaSensitivity({ estimates: heterogeneous, cumulativeOrder: ["a", "b", "b"] })).toThrow(/cumulativeOrder/i);
    expect(() => runMetaSensitivity({
      estimates: Array.from({ length: 1001 }, (_, index) => ({ id: String(index), effect: 0, standardError: 0.1 }))
    })).toThrow(/bounded/i);
  });

  it("withholds leave-one-out and prediction intervals that do not retain enough studies", () => {
    const result = runMetaSensitivity({
      estimates: [{ id: "a", effect: 0.1, standardError: 0.2 }, { id: "b", effect: 0.2, standardError: 0.2 }]
    });

    expect(result.leaveOneOut).toMatchObject({ status: "unavailable" });
    expect(result.predictionInterval).toMatchObject({ status: "unavailable", degreesOfFreedom: null });
  });
});

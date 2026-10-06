import { describe, expect, it } from "vitest";
import { analyzeCausalDag } from "./causalMethods";

describe("causal DAG analysis", () => {
  it("finds a minimal sufficient adjustment set for an observed common cause", () => {
    const result = analyzeCausalDag({
      nodes: [
        { id: "Z", label: "Baseline severity", observed: true, temporalOrder: 0 },
        { id: "X", label: "Treatment", observed: true, temporalOrder: 1 },
        { id: "Y", label: "Outcome", observed: true, temporalOrder: 2 }
      ],
      edges: [
        { from: "Z", to: "X" },
        { from: "Z", to: "Y" },
        { from: "X", to: "Y" }
      ],
      exposureId: "X",
      outcomeId: "Y"
    });

    expect(result.validDag).toBe(true);
    expect(result.identification).toMatchObject({
      criterion: "backdoor",
      identifiable: true,
      minimalAdjustmentSets: [["Z"]]
    });
    expect(result.directedCausalPaths).toEqual([["X", "Y"]]);
    expect(result.candidateConfounders).toContain("Z");
  });

  it("never recommends adjusting for a mediator", () => {
    const result = analyzeCausalDag({
      nodes: [
        { id: "Z", label: "Common cause", observed: true },
        { id: "X", label: "Exposure", observed: true },
        { id: "M", label: "Mediator", observed: true },
        { id: "Y", label: "Outcome", observed: true }
      ],
      edges: [
        { from: "Z", to: "X" },
        { from: "Z", to: "Y" },
        { from: "X", to: "M" },
        { from: "M", to: "Y" }
      ],
      exposureId: "X",
      outcomeId: "Y"
    });

    expect(result.mediators).toEqual(["M"]);
    expect(result.forbiddenAdjustmentNodes).toEqual(expect.arrayContaining(["M", "Y"]));
    expect(result.identification.minimalAdjustmentSets).toEqual([["Z"]]);
  });

  it("leaves a collider closed and accepts the empty adjustment set", () => {
    const result = analyzeCausalDag({
      nodes: [
        { id: "X", label: "Exposure", observed: true },
        { id: "Y", label: "Outcome", observed: true },
        { id: "C", label: "Collider", observed: true }
      ],
      edges: [
        { from: "X", to: "C" },
        { from: "Y", to: "C" }
      ],
      exposureId: "X",
      outcomeId: "Y"
    });

    expect(result.colliders).toContain("C");
    expect(result.identification).toMatchObject({ identifiable: true, minimalAdjustmentSets: [[]] });
  });

  it("reports non-identifiability through an unobserved common cause", () => {
    const result = analyzeCausalDag({
      nodes: [
        { id: "U", label: "Unmeasured severity", observed: false },
        { id: "X", label: "Exposure", observed: true },
        { id: "Y", label: "Outcome", observed: true }
      ],
      edges: [
        { from: "U", to: "X" },
        { from: "U", to: "Y" },
        { from: "X", to: "Y" }
      ],
      exposureId: "X",
      outcomeId: "Y"
    });

    expect(result.identification.identifiable).toBe(false);
    expect(result.identification.minimalAdjustmentSets).toEqual([]);
    expect(result.identification.unobservedBlockers).toContain("U");
    expect(result.warnings.join(" ")).toMatch(/unobserved/i);
  });

  it("finds only inclusion-minimal sets when multiple controls can block a chain", () => {
    const result = analyzeCausalDag({
      nodes: [
        { id: "A", label: "Upstream cause", observed: true },
        { id: "B", label: "Downstream proxy", observed: true },
        { id: "X", label: "Exposure", observed: true },
        { id: "Y", label: "Outcome", observed: true }
      ],
      edges: [
        { from: "A", to: "B" },
        { from: "B", to: "X" },
        { from: "A", to: "Y" },
        { from: "X", to: "Y" }
      ],
      exposureId: "X",
      outcomeId: "Y"
    });

    expect(result.identification.minimalAdjustmentSets).toEqual(expect.arrayContaining([["A"], ["B"]]));
    expect(result.identification.minimalAdjustmentSets).not.toContainEqual(["A", "B"]);
  });

  it("rejects cycles, unknown endpoints, duplicate edges, and temporal reversals", () => {
    expect(() => analyzeCausalDag({
      nodes: [
        { id: "X", label: "X", observed: true },
        { id: "Y", label: "Y", observed: true }
      ],
      edges: [{ from: "X", to: "Y" }, { from: "Y", to: "X" }],
      exposureId: "X",
      outcomeId: "Y"
    })).toThrow(/acyclic/i);

    expect(() => analyzeCausalDag({
      nodes: [
        { id: "X", label: "X", observed: true },
        { id: "Y", label: "Y", observed: true }
      ],
      edges: [{ from: "X", to: "missing" }],
      exposureId: "X",
      outcomeId: "Y"
    })).toThrow(/unknown node/i);

    expect(() => analyzeCausalDag({
      nodes: [
        { id: "X", label: "X", observed: true },
        { id: "Y", label: "Y", observed: true }
      ],
      edges: [{ from: "X", to: "Y" }, { from: "X", to: "Y" }],
      exposureId: "X",
      outcomeId: "Y"
    })).toThrow(/duplicate edge/i);

    expect(() => analyzeCausalDag({
      nodes: [
        { id: "X", label: "Later", observed: true, temporalOrder: 2 },
        { id: "Y", label: "Earlier", observed: true, temporalOrder: 1 }
      ],
      edges: [{ from: "X", to: "Y" }],
      exposureId: "X",
      outcomeId: "Y"
    })).toThrow(/temporal order/i);
  });

  it("bounds combinatorial adjustment search instead of silently truncating it", () => {
    const controls = Array.from({ length: 17 }, (_, index) => ({
      id: `Z${index}`,
      label: `Control ${index}`,
      observed: true
    }));
    expect(() => analyzeCausalDag({
      nodes: [...controls, { id: "X", label: "X", observed: true }, { id: "Y", label: "Y", observed: true }],
      edges: [
        ...controls.flatMap((control) => [{ from: control.id, to: "X" }, { from: control.id, to: "Y" }]),
        { from: "X", to: "Y" }
      ],
      exposureId: "X",
      outcomeId: "Y"
    })).toThrow(/search limit/i);
  });

  it("produces a deterministic receipt and labels its causal assumptions", () => {
    const dag = {
      nodes: [
        { id: "X", label: "Exposure", observed: true },
        { id: "Y", label: "Outcome", observed: true }
      ],
      edges: [{ from: "X", to: "Y" }],
      exposureId: "X",
      outcomeId: "Y"
    };
    const first = analyzeCausalDag(dag);
    const second = analyzeCausalDag({ ...dag, nodes: [...dag.nodes].reverse() });

    expect(first.receipt.digest).toBe(second.receipt.digest);
    expect(first.receipt.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(first.assumptions.join(" ")).toMatch(/causal/i);
    expect(first.estimand).toMatch(/total causal effect/i);
  });
});

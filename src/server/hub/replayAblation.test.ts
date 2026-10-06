import { describe, expect, it, vi } from "vitest";
import {
  canonicalContentDigest,
  createMethodRunReceipt,
  replayMethodRun,
  runDeclaredAblation,
  type ReplayExecutor
} from "./replayAblation";

const method = { id: "inverse-variance-meta-analysis", version: "2.1.0" };

function executor(
  execute: ReplayExecutor["execute"] = ({ inputs }) => ({
    estimate: Number((inputs as { effect: number }).effect) * 2
  })
): ReplayExecutor {
  return { id: "scientific-method-runtime", version: "3.0.0", execute };
}

const evidence = [
  { id: "study-a", content: { effect: 0.2, standardError: 0.1 } },
  { id: "study-b", content: { effect: 0.4, standardError: 0.2 } }
];

describe("MethodRun replay", () => {
  it("canonicalizes object keys while retaining exact array and evidence content", () => {
    expect(canonicalContentDigest({ b: 2, a: [1, 3] }))
      .toBe(canonicalContentDigest({ a: [1, 3], b: 2 }));
    expect(canonicalContentDigest({ a: [3, 1], b: 2 }))
      .not.toBe(canonicalContentDigest({ a: [1, 3], b: 2 }));
  });

  it("re-executes an unchanged receipt and matches the normalized output digest", async () => {
    const runtime = executor();
    const receipt = createMethodRunReceipt({
      runId: "run-1",
      method,
      executor: runtime,
      inputs: { effect: 0.5, options: { randomEffects: true } },
      evidence,
      output: { estimate: 1 }
    });

    const result = await replayMethodRun({ receipt, executor: runtime, evidence });

    expect(result.status).toBe("matched");
    expect(result.debt).toEqual([]);
    expect(result.nondeterminismDetected).toBe(false);
    expect(result.execution?.outputDigest).toBe(receipt.digests.output);
    expect(result.receiptIntegrity).toBe(true);
  });

  it("surfaces output drift under the same declared runtime as nondeterminism or undeclared drift", async () => {
    const original = executor();
    const receipt = createMethodRunReceipt({
      runId: "run-drift",
      method,
      executor: original,
      inputs: { effect: 0.5 },
      evidence,
      output: { estimate: 1 }
    });
    const changed = executor(() => ({ estimate: 1.25 }));

    const result = await replayMethodRun({ receipt, executor: changed, evidence });

    expect(result.status).toBe("drifted");
    expect(result.nondeterminismDetected).toBe(true);
    expect(result.debt).toContain("output_digest_mismatch");
    expect(result.execution?.outputDigest).not.toBe(receipt.digests.output);
  });

  it("fails closed with explicit debt for a missing receipt, executor, or evidence", async () => {
    const noReceipt = await replayMethodRun({ evidence, executor: executor() });
    expect(noReceipt).toMatchObject({ status: "blocked", debt: ["missing_receipt"] });

    const runtime = executor();
    const receipt = createMethodRunReceipt({
      runId: "run-missing",
      method,
      executor: runtime,
      inputs: { effect: 0.5 },
      evidence,
      output: { estimate: 1 }
    });

    const noExecutor = await replayMethodRun({ receipt, evidence });
    expect(noExecutor.status).toBe("blocked");
    expect(noExecutor.debt).toContain("missing_executor");

    const missingEvidence = await replayMethodRun({
      receipt,
      executor: runtime,
      evidence: evidence.slice(0, 1)
    });
    expect(missingEvidence.status).toBe("blocked");
    expect(missingEvidence.debt).toContain("missing_evidence");
  });
});

describe("declared replay ablation", () => {
  const components = [
    { id: "prior-correction", kind: "component" as const, version: "1" },
    { id: "outlier-filter", kind: "method" as const, version: "4" }
  ];

  it("actually re-executes each declared removal and reports transparent bounded metric deltas", async () => {
    const calls: string[][] = [];
    const runtime = executor(({ activeComponents }) => {
      calls.push(activeComponents.map((component) => component.id));
      return {
        score: activeComponents.some((component) => component.id === "prior-correction") ? 80 : 60
      };
    });

    const result = await runDeclaredAblation({
      runId: "run-ablate",
      method,
      executor: runtime,
      inputs: { cohort: "locked" },
      evidence,
      components,
      variants: [{ id: "without-prior-correction", removedComponentId: "prior-correction" }],
      metrics: [{ id: "decision-score", path: ["score"], min: 0, max: 100, direction: "higher_is_better" }],
      budget: { maxExecutions: 2 }
    });

    expect(calls).toEqual([
      ["outlier-filter", "prior-correction"],
      ["outlier-filter"]
    ]);
    expect(result.baseline.status).toBe("succeeded");
    expect(result.baseline.receipt.outputDigest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(result.variants[0]).toMatchObject({ status: "succeeded", removedComponentId: "prior-correction" });
    expect(result.variants[0].receipt.executionDigest)
      .not.toBe(result.baseline.receipt.executionDigest);
    expect(result.variants[0].metrics).toEqual([{
      metricId: "decision-score",
      baseline: 80,
      variant: 60,
      rawDelta: -20,
      contributionScore: 0.2,
      formula: "(baseline - variant) / (max - min)"
    }]);
    expect(result.negativeResults).toEqual([]);
  });

  it("retains a failed variant as a negative result and continues remaining executions", async () => {
    const runtime = executor(({ removedComponentId }) => {
      if (removedComponentId === "prior-correction") throw new Error("solver did not converge");
      return { score: removedComponentId === "outlier-filter" ? 75 : 80 };
    });

    const result = await runDeclaredAblation({
      runId: "run-failure",
      method,
      executor: runtime,
      inputs: {},
      evidence,
      components,
      variants: [
        { id: "without-prior", removedComponentId: "prior-correction" },
        { id: "without-filter", removedComponentId: "outlier-filter" }
      ],
      metrics: [{ id: "score", path: ["score"], min: 0, max: 100, direction: "higher_is_better" }],
      budget: { maxExecutions: 3 }
    });

    expect(result.variants.map((variant) => variant.status)).toEqual(["failed", "succeeded"]);
    expect(result.negativeResults).toEqual([expect.objectContaining({
      variantId: "without-prior",
      removedComponentId: "prior-correction",
      error: "solver did not converge"
    })]);
  });

  it("refuses heuristic causal attribution without an explicit randomized interventional design", async () => {
    const runtime = executor(({ activeComponents }) => ({ score: activeComponents.length }));
    const baseInput = {
      runId: "run-noncausal",
      method,
      executor: runtime,
      inputs: {},
      evidence,
      components,
      variants: [{ id: "without-prior", removedComponentId: "prior-correction" }],
      metrics: [{ id: "score", path: ["score"], min: 0, max: 2, direction: "higher_is_better" as const }],
      budget: { maxExecutions: 2 }
    };

    const observational = await runDeclaredAblation(baseInput);
    expect(observational.causalInterpretation).toEqual(expect.objectContaining({
      status: "unsupported",
      reason: expect.stringMatching(/randomized interventional/i)
    }));

    const randomized = await runDeclaredAblation({
      ...baseInput,
      design: {
        kind: "randomized_interventional",
        declarationId: "trial-42",
        intervention: "disable one declared component",
        assignmentMechanism: "seeded uniform random assignment",
        experimentalUnits: "independent benchmark cases"
      }
    });
    expect(randomized.causalInterpretation.status).toBe("design_declared");
  });

  it("rejects empty, duplicate, undeclared, and over-budget variants before executing", async () => {
    const runtime = executor(vi.fn(() => ({ score: 1 })));
    const base = {
      runId: "run-invalid",
      method,
      executor: runtime,
      inputs: {},
      evidence,
      components,
      metrics: [{ id: "score", path: ["score"], min: 0, max: 2, direction: "higher_is_better" as const }]
    };

    await expect(runDeclaredAblation({ ...base, variants: [], budget: { maxExecutions: 1 } }))
      .rejects.toThrow(/at least one/i);
    await expect(runDeclaredAblation({
      ...base,
      variants: [
        { id: "one", removedComponentId: "prior-correction" },
        { id: "two", removedComponentId: "prior-correction" }
      ],
      budget: { maxExecutions: 3 }
    })).rejects.toThrow(/duplicate removal/i);
    await expect(runDeclaredAblation({
      ...base,
      variants: [{ id: "unknown", removedComponentId: "invented-method" }],
      budget: { maxExecutions: 2 }
    })).rejects.toThrow(/declared component/i);
    await expect(runDeclaredAblation({
      ...base,
      variants: [{ id: "one", removedComponentId: "prior-correction" }],
      budget: { maxExecutions: 1 }
    })).rejects.toThrow(/budget/i);

    expect(runtime.execute).not.toHaveBeenCalled();
  });
});

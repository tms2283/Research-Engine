import { describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { replayMethodRun } from "./methodRunReplay";
import { runScientificMethod } from "./scientificMethodRunner";
import { getMethodRun } from "./thinking/methodRunLedger";
import { listMethodDescriptors } from "./thinking/methodRegistry";

describe("causal effect estimation integration", () => {
  it("validates, persists, exposes, and deterministically replays a native estimate", async () => {
    const handle = setupTestDb();
    try {
      const result = runScientificMethod({
        projectId: handle.projectId,
        method: "causal_effect_estimation",
        passageIds: [],
        input: {
          method: "difference_in_differences",
          declaredAssumptions: ["parallel_trends"],
          data: {
            kind: "aggregates",
            cells: [
              { group: "treated", time: "pre", meanOutcome: 4, count: 10, variance: 2 },
              { group: "treated", time: "post", meanOutcome: 10, count: 10, variance: 2 },
              { group: "control", time: "pre", meanOutcome: 2, count: 10, variance: 2 },
              { group: "control", time: "post", meanOutcome: 5, count: 10, variance: 2 }
            ]
          }
        }
      });

      expect(result.output).toMatchObject({
        method: "difference_in_differences",
        effect: 3,
        diagnostics: { parallelTrends: { status: "unverified", declared: true } },
        causalInterpretation: { status: "not_claimed" }
      });
      expect(getMethodRun(result.methodRunId)).toMatchObject({
        methods: ["causal_effect_estimation"],
        outputs: { receipt: { digest: expect.stringMatching(/^sha256:/) } }
      });
      expect(listMethodDescriptors({ kind: "native" }).map((item) => item.id))
        .toContain("causal_effect_estimation");

      const replay = await replayMethodRun(result.methodRunId);
      expect(replay).toMatchObject({
        sourceMethodRunId: result.methodRunId,
        status: "matched",
        debt: [],
        replay: { status: "matched", nondeterminismDetected: false }
      });
    } finally {
      handle.cleanup();
    }
  });
});

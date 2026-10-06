import { describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { ingestSource } from "./ingestion";
import {
  ablateMethodRun,
  NATIVE_REPLAY_RECEIPT_OUTPUT_KEY,
  replayMethodRun
} from "./methodRunReplay";
import { runScientificMethod } from "./scientificMethodRunner";
import { getMethodRun, persistMethodRun } from "./thinking/methodRunLedger";

async function persistedMetaAnalysis() {
  const handle = setupTestDb();
  const source = await ingestSource({
    projectId: handle.projectId,
    kind: "text",
    title: "Replayable estimates",
    content: "Study A estimate and uncertainty. Study B estimate and uncertainty."
  });
  const passageId = String((handle.db.prepare(
    "select id from passages where source_id = ? order by ordinal limit 1"
  ).get(source.source.id) as { id: string }).id);
  const original = runScientificMethod({
    projectId: handle.projectId,
    method: "meta_analysis",
    passageIds: [passageId],
    input: {
      model: "fixed",
      estimates: [
        { id: "study-a", effect: 0.2, standardError: 0.1 },
        { id: "study-b", effect: 0.4, standardError: 0.2 }
      ]
    }
  });
  return { handle, passageId, original };
}

describe("durable MethodRun replay", () => {
  it("automatically stores a canonical receipt and durably records an unchanged native replay", async () => {
    const { handle, passageId, original } = await persistedMetaAnalysis();
    try {
      const stored = getMethodRun(original.methodRunId);
      expect(stored.outputs).toMatchObject({ model: "fixed", pooledEffect: expect.any(Number) });
      expect(stored.outputs[NATIVE_REPLAY_RECEIPT_OUTPUT_KEY]).toMatchObject({
        runId: original.methodRunId,
        method: { id: "meta_analysis", version: expect.any(String) },
        executor: { id: "scholar-native-scientific-runtime", version: expect.any(String) },
        inputs: { provenance: { projectId: handle.projectId, passageIds: [passageId] } },
        evidence: [{ id: passageId, digest: expect.stringMatching(/^sha256:/) }]
      });

      const replay = await replayMethodRun(original.methodRunId);

      expect(replay).toMatchObject({
        sourceMethodRunId: original.methodRunId,
        projectId: handle.projectId,
        status: "matched",
        debt: [],
        replay: { status: "matched", nondeterminismDetected: false },
        auditMethodRunId: expect.stringMatching(/^mrun_/)
      });
      expect(getMethodRun(replay.auditMethodRunId).methods).toEqual(["method_run_replay"]);
      expect(getMethodRun(replay.auditMethodRunId).passageIds).toEqual([passageId]);
    } finally {
      handle.cleanup();
    }
  });

  it("returns and persists explicit non-replayable debt for legacy prompt MethodRuns", async () => {
    const handle = setupTestDb();
    try {
      const legacy = persistMethodRun({
        projectId: handle.projectId,
        methods: ["breakthrough_lens"],
        inputs: { prompt: "Generate an analogy" },
        outputs: { prose: "A model-generated response" },
        passageIds: []
      });

      const replay = await replayMethodRun(legacy.id);

      expect(replay.status).toBe("non_replayable");
      expect(replay.debt).toEqual(expect.arrayContaining(["non_replayable_method", "missing_receipt"]));
      expect(replay.replay).toBeNull();
      expect(getMethodRun(replay.auditMethodRunId).outputs).toMatchObject({
        status: "non_replayable",
        debt: expect.arrayContaining(["missing_receipt"])
      });
    } finally {
      handle.cleanup();
    }
  });

  it("fails closed and retains a durable audit when recorded passage evidence is unavailable", async () => {
    const { handle, passageId, original } = await persistedMetaAnalysis();
    try {
      handle.db.prepare("delete from passages where id = ?").run(passageId);

      const replay = await replayMethodRun(original.methodRunId);

      expect(replay.status).toBe("blocked");
      expect(replay.debt).toContain("missing_evidence");
      expect(replay.replay?.execution).toBeNull();
      expect(getMethodRun(replay.auditMethodRunId).outputs).toMatchObject({
        status: "blocked",
        debt: expect.arrayContaining(["missing_evidence"])
      });
    } finally {
      handle.cleanup();
    }
  });

  it("runs declared native-component ablation, retaining the real removal failure instead of inventing a heuristic delta", async () => {
    const { handle, passageId, original } = await persistedMetaAnalysis();
    try {
      const result = await ablateMethodRun(original.methodRunId, ["meta_analysis"], [{
        id: "pooled-effect",
        path: ["pooledEffect"],
        min: -10,
        max: 10,
        direction: "higher_is_better"
      }]);

      expect(result.status).toBe("completed_with_failures");
      expect(result.preflight.status).toBe("matched");
      expect(result.ablation?.baseline.status).toBe("succeeded");
      expect(result.ablation?.variants).toEqual([expect.objectContaining({
        removedComponentId: "meta_analysis",
        status: "failed",
        metrics: []
      })]);
      expect(result.ablation?.negativeResults).toEqual([expect.objectContaining({
        target: "variant",
        removedComponentId: "meta_analysis",
        error: expect.stringMatching(/removed/i)
      })]);
      const audit = getMethodRun(result.auditMethodRunId);
      expect(audit.methods).toEqual(["method_run_ablation"]);
      expect(audit.passageIds).toEqual([passageId]);
      expect(audit.outputs).toMatchObject({
        status: "completed_with_failures",
        ablation: { negativeResults: [expect.objectContaining({ target: "variant" })] }
      });
    } finally {
      handle.cleanup();
    }
  });
});

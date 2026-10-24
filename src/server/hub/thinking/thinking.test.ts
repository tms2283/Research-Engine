import { describe, expect, it } from "vitest";
import { setupTestDb } from "../../db/test-harness";
import { ingestSource } from "../ingestion";
import { ensureGraphNode, ensureGraphEdge } from "../graph";
import type { SearchResult } from "../../../shared/types";
import { listMethodDescriptors, getMethodDescriptor, BREAKTHROUGH_PROMPT_PACK } from "./methodRegistry";
import { runTopologyScan } from "./topologyRunner";
import { persistMethodRun, getMethodRun, listMethodRuns } from "./methodRunLedger";
import {
  buildBreakthroughEpistemicEnvelope,
  exportBreakthroughRunArtifact,
  listThinkingMethods,
  remapPassageCitations,
  runBreakthroughMode
} from "./breakthroughComposer";

function result(passageId: string, sourceId: string): SearchResult {
  return {
    passageId,
    sourceId,
    documentId: `doc_${passageId}`,
    title: passageId,
    content: `Evidence ${passageId}`,
    score: 1,
    reason: "hybrid"
  };
}

describe("thinking methodRegistry", () => {
  it("lifts prompt frameworks and includes topology + protocol methods", () => {
    const methods = listMethodDescriptors();
    expect(methods.some((method) => method.id === "breakthrough_lens" && method.kind === "prompt")).toBe(true);
    expect(methods.some((method) => method.id === "structural_gap_scan" && method.kind === "topology")).toBe(true);
    expect(methods.some((method) => method.id === "breakthrough_mode" && method.kind === "protocol")).toBe(true);
    expect(getMethodDescriptor("adversarial_pack")?.steps).toEqual(["red_team", "steel_man"]);
    expect(getMethodDescriptor("dialectic_protocol")?.steps).toEqual([
      "dialectic_thesis",
      "dialectic_antithesis",
      "dialectic_synthesis"
    ]);
    expect(getMethodDescriptor("causal_dag_analysis")).toMatchObject({ kind: "native", category: "scientific" });
    expect(BREAKTHROUGH_PROMPT_PACK).toContain("serendipity_scan");
  });

  it("listThinkingMethods filters by kind", () => {
    const topology = listThinkingMethods({ kind: "topology" });
    expect(topology.methods.every((method) => method.kind === "topology")).toBe(true);
    expect(topology.methods.length).toBeGreaterThanOrEqual(2);
  });
});

describe("thinking topologyRunner", () => {
  it("returns structural targets from a two-community project graph", () => {
    const handle = setupTestDb();
    try {
      const a1 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Alpha Core" });
      const a2 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Alpha Edge" });
      const a3 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Alpha Rim" });
      const b1 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Beta Core" });
      const b2 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Beta Edge" });
      const b3 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Beta Rim" });
      ensureGraphEdge(handle.projectId, a1.id, a2.id, "related", 0.9);
      ensureGraphEdge(handle.projectId, a2.id, a3.id, "related", 0.9);
      ensureGraphEdge(handle.projectId, a3.id, a1.id, "related", 0.9);
      ensureGraphEdge(handle.projectId, b1.id, b2.id, "related", 0.9);
      ensureGraphEdge(handle.projectId, b2.id, b3.id, "related", 0.9);
      ensureGraphEdge(handle.projectId, b3.id, b1.id, "related", 0.9);

      const topology = runTopologyScan(handle.projectId, { gapLimit: 5 });
      expect(topology.metrics.communityCount).toBeGreaterThanOrEqual(2);
      expect(topology.structuralTargets.length + topology.bridges.length).toBeGreaterThan(0);
    } finally {
      handle.cleanup();
    }
  });
});

describe("breakthrough epistemic provenance", () => {
  it("remaps citations from an internal pass to the merged evidence corpus", () => {
    const creative = [result("p1", "s1"), result("p2", "s2")];
    const adversarial = [result("p2", "s2"), result("p3", "s3")];
    const merged = [...creative, adversarial[1]];

    expect(remapPassageCitations("Attack [S1], preserve [S2].", adversarial, merged))
      .toBe("Attack [S2], preserve [S3].");
  });

  it("lists executable scientific methods separately from prompt protocols", () => {
    const native = listThinkingMethods({ kind: "native" });
    expect(native.methods.map((method) => method.id)).toEqual(expect.arrayContaining([
      "systematic_review_screening",
      "risk_of_bias",
      "meta_analysis",
      "bayesian_update",
      "causal_dag_analysis"
    ]));
  });

  it("labels evidence-linked falsifiable hypotheses as V1 without claiming independent verification", () => {
    const envelope = buildBreakthroughEpistemicEnvelope({
      methodRunId: "mrun_test",
      createdAt: "2026-08-13T12:00:00.000Z",
      methods: ["structural_gap_scan", "red_team"],
      passages: [result("p1", "s1"), result("p2", "s2")],
      structuralTargetCount: 1,
      hypotheses: [{
        statement: "A testable bridge",
        supportingRefs: ["[S1]", "[S2]"],
        contraryRefs: [],
        falsificationTest: "The bridge fails on a held-out corpus.",
        novelty: "surprising"
      }],
      graphMaterialization: "complete",
      externalEgressApproved: false
    });

    expect(envelope.primaryRung).toBe("V1");
    expect(envelope.coverage.falsificationCoverage).toBe(1);
    expect(envelope.independentReview.status).toBe("not_run");
    expect(envelope.confidenceNote).toMatch(/not a truth probability/i);
  });

  it("does not treat citation tokens as V1 evidence when the grounding score is 0", () => {
    const envelope = buildBreakthroughEpistemicEnvelope({
      methodRunId: "mrun_test",
      createdAt: "2026-08-13T12:00:00.000Z",
      methods: ["structural_gap_scan", "red_team"],
      passages: [result("p1", "s1"), result("p2", "s2")],
      structuralTargetCount: 1,
      hypotheses: [{
        statement: "A testable bridge",
        supportingRefs: ["[S1]", "[S2]"],
        contraryRefs: [],
        falsificationTest: "The bridge fails on a held-out corpus.",
        novelty: "surprising"
      }],
      graphMaterialization: "skipped",
      externalEgressApproved: false,
      groundingScore: 0
    });

    expect(envelope.primaryRung).toBe("V4");
    expect(envelope.hypothesisAssessments[0]?.status).toBe("speculative");
    expect(envelope.hypothesisAssessments[0]?.evidenceRefs).toEqual([]);
    expect(envelope.verificationDebt.join(" ")).toMatch(/grounding score is 0/i);
  });
});

describe("thinking methodRunLedger", () => {
  it("persists and reloads MethodRun rows", () => {
    const handle = setupTestDb();
    try {
      const run = persistMethodRun({
        projectId: handle.projectId,
        methods: ["structural_gap_scan", "breakthrough_lens"],
        inputs: { prompt: "test" },
        outputs: { ok: true },
        passageIds: ["pas_1", "pas_2"],
        insightReportId: null
      });
      const loaded = getMethodRun(run.id);
      expect(loaded.methods).toEqual(["structural_gap_scan", "breakthrough_lens"]);
      expect(loaded.passageIds).toEqual(["pas_1", "pas_2"]);
      expect(listMethodRuns(handle.projectId)[0]?.id).toBe(run.id);
    } finally {
      handle.cleanup();
    }
  });
});

describe("thinking breakthroughComposer", () => {
  it("refuses when fewer than 2 sources", async () => {
    const handle = setupTestDb();
    try {
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Only One",
        content: "Single source cannot unlock Breakthrough Mode."
      });
      await expect(
        runBreakthroughMode({
          projectId: handle.projectId,
          prompt: "Find a breakthrough across domains"
        })
      ).rejects.toThrow(/at least 2 sources/i);
    } finally {
      handle.cleanup();
    }
  });

  it("runs Breakthrough Mode end-to-end and writes MethodRun provenance", async () => {
    const handle = setupTestDb();
    try {
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Domain A",
        content: "Quantum coherence in biological microtubules remains controversial. [S1] cites thermal noise limits."
      });
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Domain B",
        content: "Urban heat island mitigation through reflective roofing materials reduces night-time temperatures."
      });

      const a1 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Quantum biology" });
      const a2 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Microtubules" });
      const b1 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Urban heat" });
      const b2 = ensureGraphNode(handle.projectId, { kind: "concept", label: "Reflective roofs" });
      ensureGraphEdge(handle.projectId, a1.id, a2.id, "related", 0.8);
      ensureGraphEdge(handle.projectId, b1.id, b2.id, "related", 0.8);

      const { report, methodRun } = await runBreakthroughMode({
        projectId: handle.projectId,
        prompt: "What non-obvious bridge might connect these domains?",
        materializeGraph: false
      });

      expect(methodRun.id).toBe(report.methodRunId);
      expect(report.methods).toContain("structural_gap_scan");
      expect(report.methods).toContain("serendipity_scan");
      expect(report.methods).toContain("adversarial_pack");
      expect(report.synthesisMarkdown).toMatch(/Method Provenance/i);
      expect(report.passages.length).toBeGreaterThan(0);
      expect(report.creativeInsightId).toBeTruthy();
      expect(report.adversarialInsightId).toBeTruthy();
      expect(report.epistemicEnvelope.independentReview.status).toBe("not_run");
      const persisted = getMethodRun(methodRun.id);
      expect(persisted.passageIds.length).toBeGreaterThan(0);
      expect(persisted.outputs.breakthroughMarkdown).toContain("Breakthrough Mode Report");
      const exported = exportBreakthroughRunArtifact(methodRun.id);
      expect(exported.artifact.content).toContain("Verification Handoff");
      expect(exported.artifact.trustSummaryJson.independentVerification).toBe(false);
    } finally {
      handle.cleanup();
    }
  }, 60_000);
});

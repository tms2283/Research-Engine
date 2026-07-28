import { describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { ingestSource } from "./ingestion";
import { syncProjectGraph } from "./graphSync";
import { queryProjectGraph } from "./graph";

describe("graph sync and views", () => {
  it("materializes source and passage nodes from ingested content", async () => {
    const handle = setupTestDb();
    try {
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Graph Source A",
        content: "Quantum biology explores coherence in microtubules and neural processes."
      });
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Graph Source B",
        content: "Urban ecology examines heat islands, biodiversity, and policy interventions."
      });
      const synced = syncProjectGraph(handle.projectId);
      expect(synced.nodeCount).toBeGreaterThanOrEqual(4);
      expect(synced.edgeCount).toBeGreaterThanOrEqual(3);

      const provenance = queryProjectGraph(handle.projectId, { viewMode: "provenance_chain", sync: false });
      expect(provenance.nodes.some((node) => node.kind === "source")).toBe(true);
      expect(provenance.nodes.some((node) => node.kind === "passage")).toBe(true);

      const concepts = queryProjectGraph(handle.projectId, { viewMode: "concept_map", sync: false });
      expect(concepts.stats.viewMode).toBe("concept_map");
    } finally {
      handle.cleanup();
    }
  });
});

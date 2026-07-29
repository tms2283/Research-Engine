import { describe, expect, it } from "vitest";
import {
  betweennessCentrality,
  computeGraphNetworkMetrics,
  labelPropagationCommunities
} from "./graphMetrics";

describe("graphMetrics", () => {
  it("gives higher betweenness to bridge nodes than peripherals", () => {
    // Two triangles connected by a single bridge node C:
    // A-B-C-D-E with triangles A-B-C and C-D-E
    const adj = new Map<string, Set<string>>([
      ["A", new Set(["B", "C"])],
      ["B", new Set(["A", "C"])],
      ["C", new Set(["A", "B", "D", "E"])],
      ["D", new Set(["C", "E"])],
      ["E", new Set(["C", "D"])]
    ]);
    const scores = betweennessCentrality(adj);
    expect(scores.get("C")!).toBeGreaterThan(scores.get("A")!);
    expect(scores.get("C")!).toBeGreaterThan(scores.get("D")!);
  });

  it("detects two communities and a structural gap across them", () => {
    const nodes = [
      { id: "a1", label: "Alpha-1", kind: "concept" },
      { id: "a2", label: "Alpha-2", kind: "concept" },
      { id: "a3", label: "Alpha-3", kind: "concept" },
      { id: "b1", label: "Beta-1", kind: "concept" },
      { id: "b2", label: "Beta-2", kind: "concept" },
      { id: "b3", label: "Beta-3", kind: "concept" }
    ];
    // Dense within clusters; only weak cross link via a1-b1 later removed for gap
    const edges = [
      { id: "e1", sourceId: "a1", targetId: "a2" },
      { id: "e2", sourceId: "a2", targetId: "a3" },
      { id: "e3", sourceId: "a3", targetId: "a1" },
      { id: "e4", sourceId: "b1", targetId: "b2" },
      { id: "e5", sourceId: "b2", targetId: "b3" },
      { id: "e6", sourceId: "b3", targetId: "b1" }
    ];

    const metrics = computeGraphNetworkMetrics(nodes, edges);
    expect(metrics.communityCount).toBeGreaterThanOrEqual(2);
    expect(metrics.structuralGaps.length).toBeGreaterThan(0);
    expect(metrics.topicalDiversity).toBeGreaterThan(0);
    const gap = metrics.structuralGaps[0]!;
    expect(gap.communityA).not.toBe(gap.communityB);
  });

  it("assigns every node a community id", () => {
    const adj = new Map<string, Set<string>>([
      ["x", new Set(["y"])],
      ["y", new Set(["x", "z"])],
      ["z", new Set(["y"])]
    ]);
    const communities = labelPropagationCommunities(adj);
    expect(communities.size).toBe(3);
    for (const id of ["x", "y", "z"]) expect(communities.has(id)).toBe(true);
  });

  it("handles empty graphs without throwing", () => {
    const metrics = computeGraphNetworkMetrics([], []);
    expect(metrics.nodeCount).toBe(0);
    expect(metrics.structuralGaps).toEqual([]);
    expect(metrics.modularityApprox).toBe(0);
  });
});

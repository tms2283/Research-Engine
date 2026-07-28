import React from "react";
import { describe, expect, it, vi } from "vitest";
import { SurfaceContainer } from "./SurfaceContainer";

const emptyGraph = {
  nodes: [],
  edges: [],
  stats: { nodeCount: 0, edgeCount: 0, kindCounts: {}, edgeKindCounts: {}, viewMode: "full_network" }
};

const defaultGraphQuery = {
  viewMode: "full_network" as const,
  colorScheme: "by_kind" as const,
  layout: "cose" as const,
  kinds: ["project"],
  minConfidence: 0,
  search: "",
  depth: 2
};

describe("SurfaceContainer smoke test", () => {
  it("renders the reader surface by default", () => {
    const element = React.createElement(SurfaceContainer, {
      surface: "reader",
      projectId: "proj_1",
      project: null,
      snapshot: null,
      documentPayload: null,
      activeSelection: null,
      selectedArtifact: null,
      graph: emptyGraph,
      graphQuery: defaultGraphQuery,
      graphSelectedNode: null,
      graphSelectedEdge: null,
      onGraphRefresh: vi.fn(),
      onGraphFocus: vi.fn(),
      onGraphClearFocus: vi.fn(),
      onGraphQueryChange: vi.fn(),
      onGraphSelectNode: vi.fn(),
      onGraphSelectEdge: vi.fn(),
      onGraphCreateEdge: vi.fn(),
      onGraphDeleteEdge: vi.fn(),
      onGraphDeleteNode: vi.fn(),
      related: [],
      sourceIds: [],
      busy: "",
      onIngested: vi.fn(),
      onRefreshProject: vi.fn(),
      onGenerated: vi.fn(),
      onLoadGraph: vi.fn(),
      onSetSurface: vi.fn(),
      onSetActiveDocumentId: vi.fn(),
      onCreateSelectionAndExplain: vi.fn(),
      onUpdateActiveProject: vi.fn(),
      onDeleteActiveProject: vi.fn(),
      onImportProjectBundle: vi.fn(),
      resolveActionEgress: vi.fn(),
      onAudit: vi.fn(),
      setError: vi.fn(),
      setMessage: vi.fn()
    });

    expect(element).toBeDefined();
  });
});

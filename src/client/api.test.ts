import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import type { ProjectBundle } from "../shared/types";

describe("client api", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requests the source coverage visual spec for a project", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        specVersion: 1,
        visualType: "source_coverage_map",
        renderer: "rcc.sourceCoverageMap.v1",
        title: "Source Coverage Map",
        sourceRefs: [],
        passageRefs: [],
        nodes: [],
        edges: [],
        annotations: [],
        data: {
          sourceCount: 0,
          readySourceCount: 0,
          passageCount: 0,
          tokenEstimate: 0,
          kindDistribution: {},
          trustDistribution: {}
        }
      })
    } as Response);

    const result = await api.getSourceCoverageVisualSpec("proj_visual");

    expect(result.visualType).toBe("source_coverage_map");
    expect(fetchMock).toHaveBeenCalledWith("/api/projects/proj_visual/visual-specs/source-coverage", expect.objectContaining({
      headers: expect.objectContaining({
        "content-type": "application/json"
      })
    }));
  });

  it("reads structured API error messages", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: [{ path: "name", message: "Too small" }],
          retryable: false
        }
      })
    } as Response);

    await expect(api.createProject({ name: "x", description: null })).rejects.toThrow("Request validation failed");
  });

  it("updates and deletes projects through the project endpoints", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          project: {
            id: "proj_settings",
            workspaceId: "ws_1",
            name: "Updated Project",
            description: null,
            defaultDepth: "expert",
            autonomyLevel: "guided",
            egressMode: "allow_configured_providers",
            createdAt: "2026-05-07T00:00:00.000Z",
            updatedAt: "2026-05-07T01:00:00.000Z"
          }
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ projectId: "proj_settings", deleted: true })
      } as Response);

    const updated = await api.updateProject("proj_settings", { name: "Updated Project", defaultDepth: "expert" });
    const deleted = await api.deleteProject("proj_settings");

    expect(updated.project.name).toBe("Updated Project");
    expect(deleted.deleted).toBe(true);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/projects/proj_settings", expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ name: "Updated Project", defaultDepth: "expert" })
    }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/projects/proj_settings", expect.objectContaining({
      method: "DELETE"
    }));
  });

  it("imports a project bundle through the import endpoint", async () => {
    const bundle: ProjectBundle = {
      bundleVersion: 1,
      appVersion: "0.1.0",
      schemaVersion: 1,
      project: {
        id: "proj_old",
        workspaceId: "ws_old",
        name: "Portable Project",
        description: null,
        defaultDepth: "student",
        autonomyLevel: "guided",
        egressMode: "allow_configured_providers",
        archivedAt: null,
        createdAt: "2026-05-07T00:00:00.000Z",
        updatedAt: "2026-05-07T00:00:00.000Z"
      },
      sources: [],
      documents: [],
      passages: [],
      selections: [],
      artifacts: [],
      artifactVersions: [],
      claims: [],
      citations: [],
      notes: [],
      markups: [],
      tasks: [],
      agentRuns: [],
      pluginInstalls: [],
      activity: [],
      chatMessages: [],
      providerSettings: [],
      graph: { nodes: [], edges: [] }
    };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        project: { ...bundle.project, id: "proj_new", name: "Portable Project (imported)" },
        importSummary: {
          bundleVersion: 1,
          sourceCount: 0,
          documentCount: 0,
          passageCount: 0,
          artifactCount: 0,
          noteCount: 0,
          taskCount: 0,
          agentRunCount: 0,
          pluginInstallCount: 0,
          graphNodeCount: 0,
          graphEdgeCount: 0
        }
      })
    } as Response);

    const result = await api.importProject(bundle);

    expect(result.project.id).toBe("proj_new");
    expect(fetchMock).toHaveBeenCalledWith("/api/projects/import", expect.objectContaining({
      method: "POST",
      body: JSON.stringify(bundle)
    }));
  });

  it("updates and deletes sources through source endpoints", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          source: {
            id: "src_settings",
            projectId: "proj_1",
            kind: "text",
            title: "Renamed Source",
            uri: null,
            hash: "h1",
            trustLabel: "primary_source",
            status: "ready",
            summary: "Updated summary",
            metadata: {},
            createdAt: "2026-05-07T00:00:00.000Z",
            updatedAt: "2026-05-07T01:00:00.000Z"
          }
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ sourceId: "src_settings", projectId: "proj_1", deleted: true })
      } as Response);

    const updated = await api.updateSource("src_settings", { title: "Renamed Source", trustLabel: "primary_source" });
    const deleted = await api.deleteSource("proj_1", "src_settings");

    expect(updated.source.title).toBe("Renamed Source");
    expect(deleted.deleted).toBe(true);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/sources/src_settings", expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ title: "Renamed Source", trustLabel: "primary_source" })
    }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/projects/proj_1/sources/src_settings", expect.objectContaining({
      method: "DELETE"
    }));
  });

  it("requests visual spec definitions and the concept map visual spec", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          registryVersion: 1,
          visualSpecs: [{ visualType: "concept_map", renderer: "rcc.conceptMap.v1", intents: ["explain_topic"] }]
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          specVersion: 1,
          visualType: "concept_map",
          renderer: "rcc.conceptMap.v1",
          title: "Concept Map",
          sourceRefs: ["src_1"],
          passageRefs: ["pas_1"],
          nodes: [],
          edges: [],
          annotations: [],
          data: { topConcepts: [], sourceCount: 1, conceptCount: 0 }
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          specVersion: 1,
          visualType: "claim_evidence_matrix",
          renderer: "rcc.claimEvidenceMatrix.v1",
          title: "Claim Evidence Matrix",
          claimRefs: ["clm_1"],
          sourceRefs: ["src_1"],
          passageRefs: ["pas_1"],
          nodes: [],
          edges: [],
          annotations: [],
          data: { statusColumns: [], rows: [] }
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          specVersion: 1,
          visualType: "learning_path",
          renderer: "rcc.learningPath.v1",
          title: "Learning Path",
          sourceRefs: ["src_1"],
          passageRefs: ["pas_1"],
          nodes: [],
          edges: [],
          annotations: [],
          data: { steps: [] }
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          specVersion: 1,
          visualType: "source_comparison_table",
          renderer: "rcc.sourceComparisonTable.v1",
          title: "Source Comparison Table",
          sourceRefs: ["src_1"],
          passageRefs: ["pas_1"],
          nodes: [],
          edges: [],
          annotations: [],
          data: { columns: [], rows: [] }
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          specVersion: 1,
          visualType: "source_timeline",
          renderer: "rcc.sourceTimeline.v1",
          title: "Source Timeline",
          sourceRefs: ["src_1"],
          passageRefs: ["pas_1"],
          nodes: [],
          edges: [],
          annotations: [],
          data: { events: [] }
        })
      } as Response);

    const definitions = await api.getVisualSpecDefinitions();
    const conceptMap = await api.getConceptMapVisualSpec("proj_concepts");
    const matrix = await api.getClaimEvidenceMatrixVisualSpec("proj_concepts");
    const learningPath = await api.getLearningPathVisualSpec("proj_concepts");
    const comparison = await api.getSourceComparisonVisualSpec("proj_concepts");
    const timeline = await api.getSourceTimelineVisualSpec("proj_concepts");

    expect(definitions.visualSpecs[0].visualType).toBe("concept_map");
    expect(conceptMap.visualType).toBe("concept_map");
    expect(matrix.visualType).toBe("claim_evidence_matrix");
    expect(learningPath.visualType).toBe("learning_path");
    expect(comparison.visualType).toBe("source_comparison_table");
    expect(timeline.visualType).toBe("source_timeline");
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/visual-specs/definitions", expect.any(Object));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/projects/proj_concepts/visual-specs/concept-map", expect.any(Object));
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/projects/proj_concepts/visual-specs/claim-evidence-matrix", expect.any(Object));
    expect(fetchMock).toHaveBeenNthCalledWith(4, "/api/projects/proj_concepts/visual-specs/learning-path", expect.any(Object));
    expect(fetchMock).toHaveBeenNthCalledWith(5, "/api/projects/proj_concepts/visual-specs/source-comparison", expect.any(Object));
    expect(fetchMock).toHaveBeenNthCalledWith(6, "/api/projects/proj_concepts/visual-specs/source-timeline", expect.any(Object));
  });

  it("requests the Obsidian vault export for a project", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        vaultVersion: 1,
        projectId: "proj_vault",
        files: [{ path: "README.md", kind: "index", content: "# Project" }],
        manifest: {
          fileCount: 1,
          sourceCount: 0,
          noteCount: 0,
          artifactCount: 0,
          backlinkCount: 0
        }
      })
    } as Response);

    const result = await api.exportObsidianVault("proj_vault");

    expect(result.files[0].path).toBe("README.md");
    expect(fetchMock).toHaveBeenCalledWith("/api/projects/proj_vault/export/obsidian", expect.objectContaining({
      headers: expect.objectContaining({
        "content-type": "application/json"
      })
    }));
  });
});

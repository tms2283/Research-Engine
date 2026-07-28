import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { generateAutoResearchOutline, startAutoResearchRun, streamAutoResearchOutline } from "./hub/autoResearch";
import { getAgentRun } from "./hub/agents";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { embeddingRegistry } from "./hub/embeddingRegistry";
import { getDb } from "./db/index";

describe("Auto Research Phase B", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
    vi.spyOn(embeddingRegistry, "embed").mockResolvedValue({
      embedding: new Array(32).fill(0),
      model: "test-model",
      provider: "test-provider"
    });
  });

  afterEach(() => {
    handle.cleanup();
    vi.restoreAllMocks();
  });

  it("returns workspace-aware coverage details for outline nodes", async () => {
    const result = await generateAutoResearchOutline({
      projectId: handle.projectId,
      topic: "brown sugar oreos",
      preset: "quick",
      smartMode: true
    });

    expect(result.outline.nodes.length).toBeGreaterThan(3);
    expect(Object.keys(result.coverageDetails).length).toBe(result.outline.nodes.length);
    for (const node of result.outline.nodes) {
      expect(result.coverage[node.id]).toBeGreaterThanOrEqual(0);
      expect(result.coverageDetails[node.id].workspaceProjects).toBeGreaterThanOrEqual(1);
    }
  });

  it("runs auto_research nodes and creates a report artifact", async () => {
    const started = await startAutoResearchRun({
      projectId: handle.projectId,
      topic: "test topic coverage",
      preset: "quick",
      smartMode: true,
      autonomyLevel: "full",
      includeNodeIds: [],
      excludeNodeIds: [],
      customNodes: [],
      nodeOrder: [],
      nodeNotes: { core_scope: "Primary framing branch" },
      advanced: { depth: 1, breadth: 2, coverageThreshold: 0.99 }
    });

    expect(started.run.run.id).toBeTruthy();
    expect(started.selectionSummary.selectedCount).toBeGreaterThan(0);

    let tries = 0;
    while (tries < 60) {
      const state = getAgentRun(started.run.run.id);
      if (state.run.status === "completed") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
      tries++;
    }

    const finalState = getAgentRun(started.run.run.id);
    expect(finalState.run.status).toBe("completed");
    expect(finalState.steps.some((step) => step.role.startsWith("auto_node:"))).toBe(true);

    const artifact = getDb().prepare(`
      select id, title, metadata_json from artifacts
      where project_id = ? and title like 'Auto Research:%'
      order by created_at desc limit 1
    `).get(handle.projectId) as { id: string; title: string; metadata_json: string } | undefined;

    expect(artifact?.id).toBeTruthy();
    expect(artifact?.title).toContain("test topic coverage");
  });

  it("streams outline events sequentially", async () => {
    const events: string[] = [];
    const result = await streamAutoResearchOutline({
      projectId: handle.projectId,
      topic: "streaming topic test",
      preset: "quick",
      smartMode: true
    }, (event) => events.push(event));

    expect(events[0]).toBe("outline_start");
    expect(events.filter((event) => event === "outline_node").length).toBe(result.outline.nodes.length);
    expect(events[events.length - 1]).toBe("outline_complete");
  });
});

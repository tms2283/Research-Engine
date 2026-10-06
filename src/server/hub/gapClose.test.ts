import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { nowIso } from "../db/index";
import { closeStructuralGap } from "./gapClose";

describe("gapClose", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("returns no_gap when the graph is empty", async () => {
    const result = await closeStructuralGap({ projectId: handle.projectId });
    expect(result.status).toBe("no_gap");
  });

  it("plans a research outline for a user-specified gap pair", async () => {
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into graph_nodes (id, project_id, kind, label, ref_id, confidence, metadata_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("n1", handle.projectId, "concept", "Cryptobiosis", null, 0.8, "{}", timestamp);
    handle.db.prepare(`
      insert into graph_nodes (id, project_id, kind, label, ref_id, confidence, metadata_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("n2", handle.projectId, "concept", "Radiation tolerance", null, 0.8, "{}", timestamp);

    const result = await closeStructuralGap({
      projectId: handle.projectId,
      labelA: "Cryptobiosis",
      labelB: "Radiation tolerance",
      clientOpId: "gap-test-1"
    });
    expect(result.status).toBe("planned");
    expect(result.topic).toMatch(/Cryptobiosis/i);
    expect(result.outline).toBeTruthy();
    expect(result.researchLineId).toBeTruthy();
    expect(result.delta.nodesAdded).toBeGreaterThan(0);
  });
});

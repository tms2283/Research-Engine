import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { suggestConstellationProjects } from "./graphConstellation";
import { syncProjectGraph } from "./graphSync";

describe("graphConstellation", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
    syncProjectGraph(handle.projectId);
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("returns fallback suggestions when no bridges exist yet", async () => {
    const result = await suggestConstellationProjects(handle.projectId);
    expect(Array.isArray(result.suggestions)).toBe(true);
  });
});

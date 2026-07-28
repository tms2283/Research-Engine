import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { embeddingRegistry } from "./embeddingRegistry";
import { createDemoProject, DEMO_PROJECT_NAME, findLatestDemoProject } from "./demoProject";

describe("createDemoProject", () => {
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

  it("creates a demo project with sample sources on first call", async () => {
    const first = await createDemoProject();
    expect(first.reused).toBe(false);
    expect(first.project.name).toBe(DEMO_PROJECT_NAME);
    expect(first.sourceCount).toBe(2);
  });

  it("reuses the latest demo project instead of creating duplicates", async () => {
    const first = await createDemoProject();
    const second = await createDemoProject();
    expect(second.reused).toBe(true);
    expect(second.project.id).toBe(first.project.id);
    expect(findLatestDemoProject()?.id).toBe(first.project.id);
  });
});

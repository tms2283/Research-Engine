import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { createResearchLine, addResearchLineNode } from "./researchLines";
import { exportMemoryLogShaped } from "./memoryExport";
import { recordActivity } from "./activity";

describe("memoryExport", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("exports activity and research-line events in MemoryLog-shaped records", () => {
    recordActivity(handle.projectId, "test.event", "Something happened");
    const line = createResearchLine({ projectId: handle.projectId, title: "Export line", goal: "coherence" });
    addResearchLineNode(line.line.id, { kind: "todo", content: "Check export", status: "open" });

    const payload = exportMemoryLogShaped(handle.projectId, 50);
    expect(payload.contract).toBe("memorylog.shaped.v1");
    expect(payload.count).toBeGreaterThan(0);
    expect(payload.entries.some((entry) => entry.source === "activity_log")).toBe(true);
    expect(payload.entries.some((entry) => entry.source === "research_line_events")).toBe(true);
  });
});

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { createAgentRunReportArtifact } from "./agentRunReport";
import type { AgentStep } from "../../shared/types";

describe("agentRunReport", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("creates a pipeline report artifact from agent steps", async () => {
    const steps: AgentStep[] = [
      {
        id: "step_1",
        runId: "run_test",
        role: "scout",
        status: "completed",
        inputJson: {},
        outputJson: { summary: "Scouted sources", findings: "Found 3 passages.", sourcesUsed: [] },
        createdAt: new Date().toISOString(),
        completedAt: new Date().toISOString()
      },
      {
        id: "step_2",
        runId: "run_test",
        role: "synthesizer",
        status: "completed",
        inputJson: {},
        outputJson: { summary: "Synthesized", findings: "## Insight\nGrounded summary [S1].", insightReportId: "ins_test" },
        createdAt: new Date().toISOString(),
        completedAt: new Date().toISOString()
      }
    ];

    const result = await createAgentRunReportArtifact(handle.projectId, "run_test", "Test agent goal", steps);
    expect(result.artifactId).toMatch(/^art_/);
    expect(result.insightReportId).toBe("ins_test");
  });
});

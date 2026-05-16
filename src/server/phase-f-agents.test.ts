import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { 
  createAgentRun, 
  getAgentRun,
  approveAgentStep,
  updateAgentRun
} from "./services/agents";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { embeddingRegistry } from "./services/embeddingRegistry";

describe("Phase F Agentic Intelligence", () => {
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

  it("should create an agent run and start background execution", async () => {
    const run = await createAgentRun({
      projectId: handle.projectId,
      goal: "Investigate agent loop integrity",
      autonomyLevel: "full"
    });

    expect(run.run.status).toBe("running");

    // Wait for the background loop to complete at least one step
    let tries = 0;
    while (tries < 40) {
      const updated = getAgentRun(run.run.id);
      if (updated.steps.some((s: any) => s.status === "completed" || s.status === "running")) break;
      await new Promise(resolve => setTimeout(resolve, 100));
      tries++;
    }
    
    const finalState = getAgentRun(run.run.id);
    expect(finalState.steps.length).toBeGreaterThan(0);
  });

  it("should pause execution when a step requires approval in guided mode", async () => {
    const run = await createAgentRun({
      projectId: handle.projectId,
      goal: "Test guided autonomy",
      autonomyLevel: "guided"
    });

    // Wait for scout step to transition to waiting_approval
    let tries = 0;
    while (tries < 40) {
       const state = getAgentRun(run.run.id);
       if (state.run.status === "paused" && state.steps.some((s: any) => s.status === "waiting_approval")) break;
       await new Promise(resolve => setTimeout(resolve, 150));
       tries++;
    }

    const state = getAgentRun(run.run.id);
    expect(state.run.status).toBe("paused");
    const waitingStep = state.steps.find((s: any) => s.status === "waiting_approval");
    expect(waitingStep).toBeDefined();
    expect(waitingStep?.role).toBe("scout");
  });

  it("should resume execution after manual step approval", async () => {
    const run = await createAgentRun({
      projectId: handle.projectId,
      goal: "Test approval resume",
      autonomyLevel: "guided"
    });

    // Wait for pause
    let tries = 0;
    let paused = null;
    while (tries < 40) {
       paused = getAgentRun(run.run.id);
       if (paused.run.status === "paused") break;
       await new Promise(resolve => setTimeout(resolve, 150));
       tries++;
    }

    const stepToApprove = paused!.steps.find((s: any) => s.status === "waiting_approval")!;
    expect(stepToApprove).toBeDefined();
    
    await approveAgentStep(stepToApprove.id);
    
    const resumed = getAgentRun(run.run.id);
    expect(resumed.steps.find((s: any) => s.id === stepToApprove.id)?.status).toBe("completed");
    
    // Wait for next steps to start
    await new Promise(resolve => setTimeout(resolve, 200));
    const progressed = getAgentRun(run.run.id);
    expect(progressed.steps.length).toBeGreaterThan(1);
  });
});

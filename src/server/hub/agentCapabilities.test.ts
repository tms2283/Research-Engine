import { describe, expect, it, vi, afterEach } from "vitest";
import * as acquisitionBroker from "./acquisitionBroker";
import { getAgentCapabilities, getAgentToolSchemas, listAgentTools } from "./agentCapabilities";

describe("agentCapabilities", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists tools with schemas and discovery fields", () => {
    const tools = listAgentTools();
    expect(tools.length).toBeGreaterThanOrEqual(8);
    expect(tools.some((tool) => tool.name === "verify_draft" && tool.refusesUngrounded)).toBe(true);
    expect(tools.some((tool) => tool.name === "pin_evidence")).toBe(true);
    expect(tools.some((tool) => tool.name === "epistemic_object_propose" && tool.refusesUngrounded)).toBe(true);
    expect(tools.some((tool) => tool.name === "run_scientific_method" && tool.refusesUngrounded)).toBe(true);
    expect(tools.some((tool) => tool.name === "run_thinking_panel" && tool.refusesUngrounded)).toBe(true);
    expect(tools.some((tool) => tool.name === "run_dialectic_protocol" && tool.refusesUngrounded)).toBe(true);
    expect(tools.some((tool) => tool.name === "submit_independent_verification" && tool.refusesUngrounded)).toBe(true);
    expect(tools.some((tool) => tool.name === "create_forecast_shadow" && tool.refusesUngrounded)).toBe(true);
    expect(tools.some((tool) => tool.name === "resolve_forecast_shadow" && tool.refusesUngrounded)).toBe(true);
    expect(tools.some((tool) => tool.name === "replay_method_run" && tool.refusesUngrounded)).toBe(true);
    const schemas = getAgentToolSchemas();
    const first = schemas.tools[0];
    expect(first?.inputSchema).toBeTruthy();
    expect(first?.inputSchema.type || first?.inputSchema.$schema).toBeTruthy();
  });

  it("returns capabilities with operating contract and acquisition probe", async () => {
    vi.spyOn(acquisitionBroker, "probeAcquisitionBroker").mockResolvedValue({
      contractVersion: 1,
      reachable: false,
      baseUrl: "http://localhost:7777",
      latencyMs: null,
      message: "offline for test"
    });
    const caps = await getAgentCapabilities();
    expect(caps.operatingContract).toMatch(/ground/i);
    expect(caps.acquisition.ok).toBe(false);
    expect(caps.toolCount).toBeGreaterThan(5);
  });
});

import { describe, expect, it } from "vitest";
import { CognitionRegistry, CognitionProvider } from "./cognition";

function stubProvider(overrides: Partial<CognitionProvider> = {}): CognitionProvider {
  return {
    id: "stub",
    name: "Stub Provider",
    egress: false,
    configured: () => true,
    complete: async (prompt) => ({ text: `echo: ${prompt}`, provider: "stub", model: "stub-1" }),
    ...overrides
  };
}

describe("CognitionRegistry", () => {
  it("routes completions through the active provider", async () => {
    const registry = new CognitionRegistry();
    registry.register(stubProvider());
    registry.setActiveProvider("stub");

    const result = await registry.complete("hello");
    expect(result).toEqual({ text: "echo: hello", provider: "stub", model: "stub-1" });
  });

  it("fails closed: egress providers are never called without authorization", async () => {
    let called = false;
    const registry = new CognitionRegistry();
    registry.register(stubProvider({
      id: "cloud",
      egress: true,
      complete: async () => {
        called = true;
        return { text: "leaked", provider: "cloud", model: "m" };
      }
    }));
    registry.setActiveProvider("cloud");

    expect(await registry.complete("secret prompt")).toBeNull();
    expect(called).toBe(false);

    const authorized = await registry.complete("secret prompt", undefined, { allowed: true });
    expect(authorized?.text).toBe("leaked");
    expect(called).toBe(true);
  });

  it("does not require authorization for non-egress (local) providers", async () => {
    const registry = new CognitionRegistry();
    registry.register(stubProvider({ id: "local" }));
    registry.setActiveProvider("local");

    const result = await registry.complete("hello");
    expect(result?.text).toBe("echo: hello");
  });

  it("returns null when the active provider is not configured", async () => {
    const registry = new CognitionRegistry();
    registry.register(stubProvider({ configured: () => false }));
    registry.setActiveProvider("stub");

    expect(await registry.complete("hello")).toBeNull();
  });

  it("marks a failing provider degraded and returns null instead of throwing", async () => {
    const registry = new CognitionRegistry();
    registry.register(stubProvider({
      complete: async () => {
        throw new Error("model exploded");
      }
    }));
    registry.setActiveProvider("stub");

    expect(await registry.complete("hello")).toBeNull();

    const state = registry.listProviders().find((p) => p.id === "stub");
    expect(state?.status).toBe("degraded");
    expect(state?.consecutiveFailures).toBe(1);
    expect(state?.lastError).toContain("model exploded");
  });

  it("recovers provider state after a successful call", async () => {
    let failNext = true;
    const registry = new CognitionRegistry();
    registry.register(stubProvider({
      complete: async () => {
        if (failNext) throw new Error("transient");
        return { text: "ok", provider: "stub", model: "stub-1" };
      }
    }));
    registry.setActiveProvider("stub");

    await registry.complete("hello");
    failNext = false;
    await registry.complete("hello");

    const state = registry.listProviders().find((p) => p.id === "stub");
    expect(state?.status).toBe("operational");
    expect(state?.consecutiveFailures).toBe(0);
  });

  it("treats empty text as a deterministic-fallback signal", async () => {
    const registry = new CognitionRegistry();
    registry.register(stubProvider({
      complete: async () => ({ text: "   ", provider: "stub", model: "stub-1" })
    }));
    registry.setActiveProvider("stub");

    expect(await registry.complete("hello")).toBeNull();
  });

  it("rejects activating an unknown provider", () => {
    const registry = new CognitionRegistry();
    expect(() => registry.setActiveProvider("ghost")).toThrow(/not found/);
  });
});

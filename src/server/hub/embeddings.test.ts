import { describe, expect, it } from "vitest";
import { cosineSimilarity } from "./embeddings";
import { EmbeddingRegistry } from "./embeddingRegistry";

describe("embeddings", () => {
  it("computes cosine similarity for matching vectors", () => {
    const vector = [0.2, 0.4, 0.6, 0.8];
    expect(cosineSimilarity(vector, vector)).toBeCloseTo(1, 5);
  });

  it("returns zero for mismatched dimensions", () => {
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toBe(0);
  });

  it("opens the provider circuit and reports the actual fallback provider", async () => {
    const registry = new EmbeddingRegistry();
    let remoteCalls = 0;
    registry.register({
      id: "heuristic",
      name: "Fallback",
      dimensions: 2,
      embed: async () => ({ embedding: [1, 0], model: "fallback", provider: "heuristic" })
    });
    registry.register({
      id: "remote",
      name: "Remote",
      dimensions: 2,
      embed: async () => {
        remoteCalls += 1;
        throw new Error("remote unavailable");
      }
    });
    registry.setActiveProvider("remote");

    const first = await registry.embed("first");
    const second = await registry.embed("second");

    expect(first.provider).toBe("heuristic");
    expect(second.provider).toBe("heuristic");
    expect(registry.activeProvider.id).toBe("heuristic");
    expect(remoteCalls).toBe(1);
    expect(registry.listProviders().find((provider) => provider.id === "remote")).toMatchObject({
      active: false,
      status: "degraded",
      operational: false,
      consecutiveFailures: 1,
      lastError: "remote unavailable"
    });
  });
});

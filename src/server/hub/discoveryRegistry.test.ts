import { describe, expect, it } from "vitest";
import { DiscoveryRegistry } from "./discoveryRegistry";
import { normalizedAcademicCandidateScore } from "./discoveryProviders";
import type { DiscoveryOptions, DiscoveryProvider } from "./discoveryTypes";

function provider(id: string, calls: Array<{ id: string; options: DiscoveryOptions | undefined }>): DiscoveryProvider {
  return {
    id,
    name: id,
    discover: async (_query, _limit, options) => {
      calls.push({ id, options });
      return [{
        title: `${id} result`,
        uri: `https://example.test/${id}`,
        description: id,
        content: id,
        kind: "web",
        trustLabel: "web_secondary",
        sourceId: id,
        dedupeKey: `url:https://example.test/${id}`,
        score: 0.8
      }];
    }
  };
}

describe("discovery registry orchestration", () => {
  it("uses the aggregate academic adapter once and forwards exact index/depth scope", async () => {
    const calls: Array<{ id: string; options: DiscoveryOptions | undefined }> = [];
    const registry = new DiscoveryRegistry();
    ["academic", "pubmed", "semanticscholar", "unpaywall", "web-index"]
      .forEach((id) => registry.register(provider(id, calls)));

    const result = await registry.discover("academic", "bounded evidence", 5, {
      sourceIds: ["pubmed", "europepmc"],
      perProviderLimit: 20
    });

    expect(calls.map((call) => call.id)).toEqual(["academic", "unpaywall"]);
    expect(calls.every((call) => call.options?.sourceIds?.join(",") === "pubmed,europepmc")).toBe(true);
    expect(calls.every((call) => call.options?.perProviderLimit === 20)).toBe(true);
    expect(result.diagnostics.selectedProviderCount).toBe(2);
  });

  it("keeps web and mixed modes free of duplicated PubMed/Semantic Scholar calls", async () => {
    const calls: Array<{ id: string; options: DiscoveryOptions | undefined }> = [];
    const registry = new DiscoveryRegistry();
    ["academic", "pubmed", "semanticscholar", "unpaywall", "web-index"]
      .forEach((id) => registry.register(provider(id, calls)));

    await registry.discover("web", "topic", 5);
    expect(calls.map((call) => call.id)).toEqual(["web-index"]);
    calls.length = 0;

    await registry.discover("all", "topic", 5);
    expect(calls.map((call) => call.id)).toEqual(["academic", "unpaywall", "web-index"]);
  });

  it("maps academic rank and trust metadata into the shared score range", () => {
    expect(normalizedAcademicCandidateScore(90, 0)).toBeCloseTo(0.909, 4);
    expect(normalizedAcademicCandidateScore(90, 1)).toBeLessThan(normalizedAcademicCandidateScore(70, 0));
    expect(normalizedAcademicCandidateScore(10_000, 0)).toBeLessThanOrEqual(1);
    expect(normalizedAcademicCandidateScore(-1, 200)).toBeGreaterThanOrEqual(0.7);
  });
});

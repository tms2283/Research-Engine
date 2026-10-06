import { describe, expect, it, vi } from "vitest";
import { snowballCitations } from "./citationSnowball";

const jsonResponse = (data: unknown) => ({ ok: true, status: 200, json: async () => data });

describe("citationSnowball", () => {
  it("expands forward and backward from DOI seeds with depth, result, and cycle bounds", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("references")) return jsonResponse({ data: [{ citedPaper: { paperId: "A", title: "A" } }, { citedPaper: { paperId: "B", title: "B" } }] });
      return jsonResponse({ data: [{ citingPaper: { paperId: "B", title: "B duplicate" } }, { citingPaper: { paperId: "C", title: "C" } }] });
    });
    const result = await snowballCitations({
      seeds: [{ sourceId: "seed", sourceProvider: "semanticscholar", title: "Seed", uri: "https://doi.org/10.1000/test" }],
      maximumDepth: 2, maximumResults: 3, maximumFetches: 8, perExpansionLimit: 3, fetcher
    });
    expect(result.candidates.map((candidate) => candidate.sourceId)).toEqual(["s2:A", "s2:B", "s2:C"]);
    expect(new Set(result.candidates.map((candidate) => candidate.sourceId)).size).toBe(3);
    expect(result.attempts.map((attempt) => attempt.direction)).toContain("backward");
    expect(result.attempts.map((attempt) => attempt.direction)).toContain("forward");
    expect(fetcher.mock.calls.length).toBeLessThanOrEqual(8);
    expect(result.candidates.length).toBeLessThanOrEqual(3);
    expect(result.candidates.every((candidate) => candidate.depth <= 2)).toBe(true);
    expect(result.candidates.every((candidate) => candidate.status === "candidate_not_ingested")).toBe(true);
  });

  it("preserves inaccessible failures without inventing candidates", async () => {
    const result = await snowballCitations({
      seeds: [{ sourceId: "seed", sourceProvider: "semanticscholar", title: "Seed", uri: "https://doi.org/10.1000/test" }],
      maximumDepth: 1, maximumResults: 4, maximumFetches: 2,
      fetcher: async () => ({ ok: false, status: 403, json: async () => ({}) })
    });
    expect(result.candidates).toEqual([]);
    expect(result.attempts).toHaveLength(2);
    expect(result.attempts.every((attempt) => attempt.status === "inaccessible")).toBe(true);
  });

  it("records thrown fetches as failed rather than inferring citation evidence", async () => {
    const result = await snowballCitations({
      seeds: [{ sourceId: "seed", sourceProvider: "semanticscholar", title: "Seed", uri: "https://doi.org/10.1000/test" }],
      maximumDepth: 1, maximumResults: 4, maximumFetches: 1,
      fetcher: async () => { throw new Error("network unavailable"); }
    });
    expect(result.candidates).toEqual([]);
    expect(result.attempts).toMatchObject([{ status: "failed", error: "network unavailable" }]);
  });
});

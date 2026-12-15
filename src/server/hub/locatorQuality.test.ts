import { describe, expect, it } from "vitest";
import { extractDoi, relevanceScore, queryStems, isLowRelevance, LOW_RELEVANCE_THRESHOLD } from "./locatorQuality";

describe("extractDoi", () => {
  it("finds DOIs in resolver URLs, publisher URLs and plain text", () => {
    expect(extractDoi("https://doi.org/10.1038/s43586-026-00478-3")).toBe("10.1038/s43586-026-00478-3");
    expect(extractDoi("https://www.nature.com/articles/s41576-018-0059-1", "see 10.1038/S41576-018-0059-1.")).toBe("10.1038/s41576-018-0059-1");
    expect(extractDoi("https://dx.doi.org/10.1126%2Fscience.1258096?x=1")).toBe("10.1126/science.1258096");
  });
  it("returns null when there is none", () => {
    expect(extractDoi("https://example.com/post/10.5", null, undefined)).toBeNull();
  });
});

describe("relevanceScore", () => {
  it("stems tokens and ignores stopwords", () => {
    expect(queryStems("the latest CRISPR base editing")).toEqual(["cris", "base", "edit"]);
  });
  it("scores on-topic results high and off-topic results below the threshold", () => {
    const query = "CRISPR base editing";
    expect(relevanceScore(query, "Precision genome editing with DNA base editors", "")).toBeGreaterThanOrEqual(LOW_RELEVANCE_THRESHOLD);
    expect(relevanceScore(query, "Quarterly earnings of a retail chain", "stocks rose")).toBeLessThan(LOW_RELEVANCE_THRESHOLD);
  });
  it("treats stopword-only queries as relevant", () => {
    expect(relevanceScore("the and", "anything")).toBe(1);
  });
});

describe("isLowRelevance", () => {
  const q = "CRISPR base editing therapy";
  it("flags clearly unrelated results", () => {
    expect(isLowRelevance(q, "Quarterly earnings of a retail chain", "stocks rose")).toBe(true);
  });
  it("keeps on-topic and borderline results rather than suppressing them", () => {
    expect(isLowRelevance(q, "VERVE-101, a CRISPR base-editing therapy", "")).toBe(false);
    expect(isLowRelevance(q, "Translating base editors: a decade of progress", "")).toBe(false);
  });
});
import { describe, expect, it, vi } from "vitest";
import { refineGroundingReport, validateGrounding } from "./grounding";
import type { SearchResult } from "../shared/types";

function passage(partial: Partial<SearchResult> & Pick<SearchResult, "passageId" | "content">): SearchResult {
  return {
    sourceId: "s1",
    documentId: "d1",
    title: "Source One",
    score: 0.9,
    reason: "hybrid",
    ...partial
  };
}

const quantum = passage({
  passageId: "p1",
  content: "Quantum entanglement enables non-local correlations between particle pairs."
});

const climate = passage({
  passageId: "p2",
  sourceId: "s2",
  documentId: "d2",
  title: "Source Two",
  content: "Atmospheric carbon dioxide concentrations rose steadily through the industrial era."
});

describe("grounding", () => {
  it("flags unsupported claims via heuristic overlap", () => {
    const text = "The lunar surface consists primarily of cheese minerals [S1].";
    const report = validateGrounding(text, [quantum]);
    expect(report.totalCitations).toBe(1);
    expect(report.unsupportedClaims.length).toBe(1);
    expect(report.isGrounded).toBe(false);
  });

  it("accepts exact-support claims with strong lexical overlap", () => {
    const text = "Quantum entanglement enables non-local correlations between particle pairs [S1].";
    const report = validateGrounding(text, [quantum]);
    expect(report.invalidCitations).toEqual([]);
    expect(report.unsupportedClaims).toEqual([]);
    expect(report.isGrounded).toBe(true);
    expect(report.score).toBe(1);
  });

  it("supports multi-passage citations when each claim overlaps its passage", () => {
    const text = [
      "Quantum entanglement enables non-local correlations between particle pairs [S1].",
      "Atmospheric carbon dioxide concentrations rose steadily through the industrial era [S2]."
    ].join(" ");
    const report = validateGrounding(text, [quantum, climate]);
    expect(report.totalCitations).toBe(2);
    expect(report.unsupportedClaims).toEqual([]);
    expect(report.isGrounded).toBe(true);
  });

  it("flags citation index mismatch against available passages", () => {
    const text = "Quantum entanglement enables non-local correlations between particle pairs [S3].";
    const report = validateGrounding(text, [quantum]);
    expect(report.invalidCitations).toEqual([3]);
    expect(report.isGrounded).toBe(false);
  });

  it("returns ungrounded score zero when there are no citations", () => {
    const text = "Quantum entanglement enables non-local correlations between particle pairs.";
    const report = validateGrounding(text, [quantum]);
    expect(report.totalCitations).toBe(0);
    expect(report.score).toBe(0);
    expect(report.isGrounded).toBe(false);
  });

  it("treats citations without passages as invalid (no-source fixture)", () => {
    const text = "Quantum entanglement enables non-local correlations between particle pairs [S1].";
    const report = validateGrounding(text, []);
    expect(report.invalidCitations).toEqual([1]);
    expect(report.isGrounded).toBe(false);
  });

  it("skips heuristic overlap for very short cited sentences", () => {
    const text = "It correlates [S1].";
    const report = validateGrounding(text, [quantum]);
    expect(report.unsupportedClaims).toEqual([]);
    expect(report.invalidCitations).toEqual([]);
  });

  it("keeps scoped citations when the wrong passage is cited for a claim", () => {
    const text = "Atmospheric carbon dioxide concentrations rose steadily through the industrial era [S1].";
    const report = validateGrounding(text, [quantum, climate]);
    expect(report.unsupportedClaims.length).toBe(1);
    expect(report.unsupportedClaims[0]?.citationIndex).toBe(1);
  });

  it("marks mixed responses partially grounded when some citations fail", () => {
    const text = [
      "Quantum entanglement enables non-local correlations between particle pairs [S1].",
      "The lunar surface consists primarily of cheese minerals [S2]."
    ].join(" ");
    const report = validateGrounding(text, [quantum, climate]);
    expect(report.totalCitations).toBe(2);
    expect(report.unsupportedClaims.length).toBe(1);
    expect(report.score).toBe(0.5);
    expect(report.isGrounded).toBe(false);
  });

  it("labels low-overlap paraphrases as unsupported under the local-only heuristic", () => {
    const text = "Distant particles somehow share mysterious instantaneous vibes across empty space forever [S1].";
    const report = validateGrounding(text, [quantum]);
    expect(report.unsupportedClaims.length).toBe(1);
    expect(report.isGrounded).toBe(false);
  });

  it("refines unsupported claims when LLM confirms support", async () => {
    const heuristic = {
      isGrounded: false,
      totalCitations: 1,
      invalidCitations: [],
      unsupportedClaims: [{ claim: "Non-local linkage binds distant particles [S1].", citationIndex: 1 }],
      score: 0
    };
    const llmVerify = vi.fn().mockResolvedValue("YES");
    const refined = await refineGroundingReport(heuristic, [quantum], { llmVerify });
    expect(refined.unsupportedClaims).toHaveLength(0);
    expect(refined.score).toBe(1);
    expect(llmVerify).toHaveBeenCalledOnce();
  });

  it("keeps unsupported claims when LLM rejects support", async () => {
    const heuristic = {
      isGrounded: false,
      totalCitations: 1,
      invalidCitations: [],
      unsupportedClaims: [{ claim: "The moon is made of cheese [S1].", citationIndex: 1 }],
      score: 0
    };
    const llmVerify = vi.fn().mockResolvedValue("NO");
    const refined = await refineGroundingReport(heuristic, [quantum], { llmVerify });
    expect(refined.unsupportedClaims).toHaveLength(1);
  });
});

import { describe, expect, it, vi } from "vitest";
import { refineGroundingReport, validateGrounding, verifyGroundingEntailment } from "./grounding";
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

  it("fails closed when a citation points outside the supplied evidence", () => {
    const report = validateGrounding("A valid-looking claim cites a missing source [S99].", [quantum]);
    expect(report.invalidCitations).toEqual([99]);
    expect(report.score).toBe(0);
    expect(report.warnings).toContain("Citation [S99] does not reference a provided passage.");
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

  it("rejects an opposite directional claim even when lexical overlap is high", () => {
    const evidence = passage({
      passageId: "p3",
      content: "The treatment increases patient survival rates over six months."
    });
    const report = validateGrounding("The treatment decreases patient survival rates over six months [S1].", [evidence]);

    expect(report.isGrounded).toBe(false);
    expect(report.score).toBe(0);
    expect(report.unsupportedClaims).toEqual([
      expect.objectContaining({ citationIndex: 1, reason: "contradiction" })
    ]);
    expect(report.warnings?.[0]).toContain("rejected before overlap scoring");
  });

  it("rejects negation reversals before lexical overlap can accept them", () => {
    const evidence = passage({
      passageId: "p4",
      content: "The treatment improves patient survival rates."
    });
    const report = validateGrounding("The treatment does not improve patient survival rates [S1].", [evidence]);

    expect(report.isGrounded).toBe(false);
    expect(report.unsupportedClaims).toEqual([
      expect.objectContaining({ citationIndex: 1, reason: "contradiction" })
    ]);
    expect(report.warnings?.[0]).toContain('reverse the negation of "improve"');
  });

  it("preserves genuine directional support", () => {
    const evidence = passage({
      passageId: "p5",
      content: "The treatment increases patient survival rates over six months."
    });
    const report = validateGrounding("The treatment increases patient survival rates over six months [S1].", [evidence]);

    expect(report.isGrounded).toBe(true);
    expect(report.score).toBe(1);
    expect(report.unsupportedClaims).toEqual([]);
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

  it("keeps claims unsupported when LLM review is ambiguous", async () => {
    const heuristic = {
      isGrounded: false,
      totalCitations: 1,
      invalidCitations: [],
      unsupportedClaims: [{ claim: "Non-local linkage binds distant particles [S1].", citationIndex: 1 }],
      score: 0
    };
    const refined = await refineGroundingReport(heuristic, [quantum], {
      llmVerify: vi.fn().mockResolvedValue("YES, probably")
    });

    expect(refined.unsupportedClaims).toHaveLength(1);
    expect(refined.warnings?.[0]).toContain("did not unambiguously confirm");
  });

  it("keeps claims beyond the LLM review limit unsupported", async () => {
    const heuristic = {
      isGrounded: false,
      totalCitations: 6,
      invalidCitations: [],
      unsupportedClaims: Array.from({ length: 6 }, (_, index) => ({
        claim: `Claim ${index + 1} [S1].`,
        citationIndex: 1
      })),
      score: 0
    };
    const llmVerify = vi.fn().mockResolvedValue("YES");
    const refined = await refineGroundingReport(heuristic, [quantum], { llmVerify });

    expect(llmVerify).toHaveBeenCalledTimes(5);
    expect(refined.unsupportedClaims).toHaveLength(1);
    expect(refined.warnings?.[0]).toContain("exceeded the LLM review limit");
  });

  it("does not allow optional LLM review to override a deterministic contradiction", async () => {
    const heuristic = {
      isGrounded: false,
      totalCitations: 1,
      invalidCitations: [],
      unsupportedClaims: [{ claim: "The treatment decreases survival [S1].", citationIndex: 1, reason: "contradiction" as const }],
      score: 0
    };
    const llmVerify = vi.fn().mockResolvedValue("YES");
    const refined = await refineGroundingReport(heuristic, [quantum], { llmVerify });

    expect(refined.unsupportedClaims).toHaveLength(1);
    expect(llmVerify).not.toHaveBeenCalled();
  });

  it("semantically reviews lexical matches instead of presuming they entail the claim", async () => {
    const llmVerify = vi.fn().mockResolvedValue("INSUFFICIENT");
    const report = await verifyGroundingEntailment(
      "The trial proves durable benefit for every patient [S1].",
      [passage({ passageId: "p-semantic", content: "The trial explored possible patient benefit over seven days." })],
      { llmVerify }
    );
    expect(report.isGrounded).toBe(false);
    expect(report.unsupportedClaims[0]?.reason).toBe("semantic-insufficient");
    expect(llmVerify).toHaveBeenCalledOnce();
  });

  it("accepts only the exact SUPPORTED semantic-verifier token", async () => {
    const ambiguous = await verifyGroundingEntailment(
      "Quantum theory describes non-local linkage [S1].",
      [quantum],
      { llmVerify: vi.fn().mockResolvedValue("SUPPORTED with caveats") }
    );
    const exact = await verifyGroundingEntailment(
      "Quantum theory describes non-local linkage [S1].",
      [quantum],
      { llmVerify: vi.fn().mockResolvedValue("SUPPORTED") }
    );
    expect(ambiguous.unsupportedClaims[0]?.reason).toBe("verifier-unavailable");
    expect(exact).toMatchObject({ isGrounded: true, unsupportedClaims: [] });
  });

  it("retains semantic contradictions and unreviewed over-budget claims", async () => {
    const text = "First supported claim [S1]. Second unsupported claim [S1].";
    const llmVerify = vi.fn().mockResolvedValueOnce("CONTRADICTED");
    const report = await verifyGroundingEntailment(text, [quantum], { llmVerify, maximumClaims: 1 });
    expect(report.unsupportedClaims.map((item) => item.reason)).toEqual([
      "semantic-contradiction",
      "verifier-unavailable"
    ]);
    expect(report.warnings?.join(" ")).toMatch(/exceeded/i);
  });
});

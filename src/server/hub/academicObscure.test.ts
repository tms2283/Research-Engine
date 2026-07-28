import { describe, expect, it } from "vitest";
import { computeObscureScoreForTest, listObscureAcademicTiers } from "./academicObscure";

describe("academic obscure discovery", () => {
  it("lists obscure academic tiers", () => {
    const tiers = listObscureAcademicTiers();
    expect(tiers.length).toBeGreaterThanOrEqual(4);
    expect(tiers.some((tier) => tier.id === "preprint")).toBe(true);
  });

  it("scores niche signals higher", () => {
    const niche = computeObscureScoreForTest({
      title: "An obscure underexplored niche theory in forgotten domains",
      description: "dissertation preprint",
      providerScore: 70,
      redundancyCount: 1,
      sourceId: "arxiv"
    }, "preprint");
    const plain = computeObscureScoreForTest({
      title: "Popular survey",
      description: "review article",
      providerScore: 95,
      redundancyCount: 3,
      sourceId: "crossref"
    }, "general_obscure");
    expect(niche).toBeGreaterThan(plain);
  });
});

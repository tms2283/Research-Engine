import { describe, expect, it } from "vitest";
import { buildCitationIndex, extractCitationContext } from "./citationIndex";

describe("buildCitationIndex", () => {
  it("prefers citationRefs when present", () => {
    const map = buildCitationIndex({
      citationRefs: [
        { index: 1, passageId: "pas_a", sourceId: "src_a", documentId: "doc_a" },
        { index: 2, passageId: "pas_b", sourceId: "src_b", documentId: "doc_b" }
      ]
    });
    expect(map.get(1)?.documentId).toBe("doc_a");
    expect(map.get(2)?.passageId).toBe("pas_b");
  });

  it("falls back to passageIds order", () => {
    const map = buildCitationIndex({ passageIds: ["pas_1", "pas_2"] });
    expect(map.get(1)?.passageId).toBe("pas_1");
    expect(map.get(2)?.passageId).toBe("pas_2");
  });
});

describe("extractCitationContext", () => {
  it("returns nearby sentence text for hybrid search", () => {
    const content = "Alpha claim about lunar regolith [S2] and follow-on detail.";
    expect(extractCitationContext(content, 2)).toContain("lunar regolith");
  });
});

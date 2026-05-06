import { describe, expect, it } from "vitest";
import { discoverSourcesSchema } from "./contracts";

describe("shared API contracts", () => {
  it("accepts selected discovery source ids for source-quality controls", () => {
    const parsed = discoverSourcesSchema.parse({
      projectId: "prj_test",
      query: "retrieval augmented generation",
      sourceMode: "academic",
      maxResults: 8,
      sourceIds: ["crossref", "arxiv"]
    });

    expect(parsed.sourceIds).toEqual(["crossref", "arxiv"]);
  });
});

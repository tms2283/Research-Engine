import { describe, expect, it } from "vitest";
import {
  discoverSourcesSchema,
  generateAutoResearchOutlineSchema,
  graphQuerySchema,
  startAutoResearchRunSchema
} from "./contracts";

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

  it("accepts auto research outline and selective coverage payload", () => {
    const outline = generateAutoResearchOutlineSchema.parse({
      projectId: "prj_test",
      topic: "brown sugar flavored oreos",
      preset: "full",
      smartMode: true
    });
    expect(outline.preset).toBe("full");

    const run = startAutoResearchRunSchema.parse({
      projectId: "prj_test",
      topic: "brown sugar flavored oreos",
      includeNodeIds: ["core_scope", "market_sales"],
      excludeNodeIds: ["core_background"],
      customNodes: ["regional flavor variants", "ad campaign timeline"],
      advanced: {
        depth: 4,
        breadth: 8,
        sourceMode: "mixed",
        mediaTypes: ["images", "videos", "documents"]
      }
    });
    expect(run.customNodes.length).toBe(2);
    expect(run.advanced.depth).toBe(4);
  });

  it("coerces graph query string params from HTTP query objects", () => {
    const parsed = graphQuerySchema.parse({
      viewMode: "full_network",
      minConfidence: "0",
      depth: "2",
      sync: "true",
      limit: "240",
      kinds: "project,source,document,passage"
    });

    expect(parsed.minConfidence).toBe(0);
    expect(parsed.depth).toBe(2);
    expect(parsed.sync).toBe(true);
    expect(parsed.limit).toBe(240);
    expect(parsed.kinds).toEqual(["project", "source", "document", "passage"]);
  });

  it("accepts constellation view with partner project ids from query strings", () => {
    const parsed = graphQuerySchema.parse({
      viewMode: "constellation",
      constellationProjectIds: "prj_partner_a,prj_partner_b",
      sync: "false",
      limit: "240"
    });

    expect(parsed.viewMode).toBe("constellation");
    expect(parsed.constellationProjectIds).toEqual(["prj_partner_a", "prj_partner_b"]);
    expect(parsed.sync).toBe(false);
  });
});

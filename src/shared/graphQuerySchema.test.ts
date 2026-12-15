import { describe, expect, it } from "vitest";
import { graphQuerySchema } from "./contracts";

describe("graphQuerySchema", () => {
  it("accepts a bare query (GET /projects/:id/graph with no parameters) and defaults sync on", () => {
    const parsed = graphQuerySchema.parse({});
    expect(parsed.sync).toBe(true);
    expect(parsed.limit).toBe(200);
    expect(parsed.viewMode).toBe("full_network");
  });

  it("still honours explicit sync values from the query string", () => {
    expect(graphQuerySchema.parse({ sync: "false" }).sync).toBe(false);
    expect(graphQuerySchema.parse({ sync: "1" }).sync).toBe(true);
  });

  it("accepts the shape the service layer builds when no refId or kinds are given", () => {
    expect(graphQuerySchema.safeParse({ kinds: undefined, centerNodeId: undefined, refId: undefined }).success).toBe(true);
  });
});

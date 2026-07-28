import { describe, expect, it } from "vitest";
import { parseSurfaceFromHash } from "../../client/utils/surfaceNav";

describe("surfaceNav", () => {
  it("parses valid surface hashes", () => {
    expect(parseSurfaceFromHash("#notebook")).toBe("notebook");
    expect(parseSurfaceFromHash("search")).toBe("search");
    expect(parseSurfaceFromHash("#insights")).toBe("insights");
  });

  it("rejects unknown hashes", () => {
    expect(parseSurfaceFromHash("#unknown-surface")).toBeNull();
    expect(parseSurfaceFromHash("")).toBeNull();
  });
});

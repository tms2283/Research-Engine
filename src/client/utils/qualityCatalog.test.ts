import { describe, expect, it } from "vitest";
import { QualitySourceCatalogEntry } from "../../shared/types";

export const MOCK_QUALITY_SOURCES: QualitySourceCatalogEntry[] = [
  {
    id: "qs1",
    name: "Source One",
    url: "https://example1.com",
    category: "General",
    accessType: "web_search",
    notes: "First mock source",
    queryStatus: "active",
    queryStrategy: "default",
    source: "built_in",
    enabled: true,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z"
  },
  {
    id: "qs2",
    name: "Source Two",
    url: "https://example2.com",
    category: "Academic",
    accessType: "api",
    notes: "Second mock source",
    queryStatus: "inactive",
    queryStrategy: "none",
    source: "user",
    enabled: false,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z"
  }
];

describe("quality catalog fixtures", () => {
  it("exposes mock catalog entries for UI tests", () => {
    expect(MOCK_QUALITY_SOURCES).toHaveLength(2);
    expect(MOCK_QUALITY_SOURCES[0].id).toBe("qs1");
  });
});

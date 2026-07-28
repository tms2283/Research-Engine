import { describe, expect, it } from "vitest";
import type { Source } from "../../shared/types";
import { sourceNeedsRefetchForTextQuality } from "./sourceQuality";

const baseSource: Source = {
  id: "src_1",
  projectId: "proj_1",
  kind: "web",
  title: "Sample Source",
  uri: "https://example.com/source",
  hash: "hash_123",
  trustLabel: "web_secondary",

  status: "ready",
  summary: null,
  metadata: {},
  canonicalUrl: null,
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z"
};

describe("source quality helpers", () => {
  it("flags URL-backed sources that still contain replacement-character warnings", () => {
    expect(sourceNeedsRefetchForTextQuality({
      ...baseSource,
      metadata: {
        textQualityWarnings: ["contains_replacement_characters"]
      }
    })).toBe(true);
  });

  it("does not flag non-URL or non-warning sources", () => {
    expect(sourceNeedsRefetchForTextQuality({
      ...baseSource,
      uri: null
    })).toBe(false);
    expect(sourceNeedsRefetchForTextQuality({
      ...baseSource,
      metadata: {
        textQualityWarnings: ["repaired_latin1_utf8_mojibake"]
      }
    })).toBe(false);
  });
});

import { describe, it, expect } from "vitest";
import { DiscoveryResult, Source } from "../../shared/types";
import { interleaveDiscoveries, reconcileDiscoveries } from "./discovery";

const mockDiscoveries: DiscoveryResult[] = [
  {
    title: "Primary Paper",
    uri: "https://example.com/paper1",
    description: "Important research findings.",
    kind: "web",
    trustLabel: "primary_source",
    sourceId: "exa",
    content: "Full content here",
    dedupeKey: "url:https://example.com/paper1",
    score: 0.9
  },
  {
    title: "Secondary Summary",
    uri: null,
    description: "Brief overview of the topic.",
    kind: "text",
    trustLabel: "web_secondary",
    sourceId: "crossref",
    content: "Summary content here",
    dedupeKey: "title:secondary summary",
    score: 0.7
  },
  {
    title: "Another Exa Result",
    uri: "https://example.com/paper2",
    description: "Related work.",
    kind: "web",
    trustLabel: "web_secondary",
    sourceId: "exa",
    content: "Related content here",
    dedupeKey: "url:https://example.com/paper2",
    score: 0.8
  }
];

describe("Discovery Utilities", () => {
  it("interleaves results from different providers", () => {
    const interleaved = interleaveDiscoveries(mockDiscoveries);
    // Exa 0.9 -> Exa 0.8 -> Crossref 0.7
    expect(interleaved[0].sourceId).toBe("exa");
    expect(interleaved[1].sourceId).toBe("exa");
    expect(interleaved[2].sourceId).toBe("crossref");
  });

  it("reconciles discoveries against imported sources", () => {
    const importedSources: Source[] = [{
      id: "src_1",
      projectId: "proj_1",
      kind: "web",
      title: "Imported Source",
      uri: "https://example.com/imported",
      canonicalUrl: null,
      hash: "hash",
      trustLabel: "primary_source",
      status: "ready",
      summary: null,
      metadata: { canonicalUri: "https://example.com/paper1" },
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z"
    }];

    const reconciled = reconcileDiscoveries(mockDiscoveries, importedSources);
    expect(reconciled.find((r) => r.title === "Primary Paper")?.isImported).toBe(true);
    expect(reconciled.find((r) => r.title === "Secondary Summary")?.isImported).toBe(false);
  });
});

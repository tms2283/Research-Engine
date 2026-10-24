import { afterEach, describe, expect, it, vi } from "vitest";
import { discoveryRegistry } from "./discoveryRegistry";
import { discoverQuestionSources } from "./questionResearch";

describe("discoverQuestionSources", () => {
  afterEach(() => vi.restoreAllMocks());

  it("submits a sanitized question only to public web and academic providers", async () => {
    const discover = vi.spyOn(discoveryRegistry, "discover").mockResolvedValue({
      results: [],
      diagnostics: {
        providers: [{ sourceId: "brave", sourceName: "Brave Search", status: "empty", resultCount: 0 }],
        coverageGaps: [],
        redundantRecordCount: 0,
        uniqueProviderCount: 0,
        selectedProviderCount: 1
      }
    });

    const result = await discoverQuestionSources({
      query: "What is current? alice@example.test API_KEY=sk-testcredential123456789012345678 C:\\Users\\Alice\\private.pdf ```ts const privateValue = 'secret'; ```"
    });

    expect(result.evidenceStatus).toBe("no_online_sources");
    expect(discover).toHaveBeenCalledTimes(1);
    const [mode, submittedQuery, , options] = discover.mock.calls[0];
    expect(mode).toBe("all");
    expect(submittedQuery).toContain("What is current?");
    expect(submittedQuery).not.toContain("alice@example.test");
    expect(submittedQuery).not.toContain("sk-testcredential");
    expect(submittedQuery).not.toContain("private.pdf");
    expect(submittedQuery).not.toContain("secret");
    expect(options?.providerIds).toEqual(expect.arrayContaining(["brave", "academic"]));
    expect(options?.providerIds).not.toContain("local");
    expect(options).not.toHaveProperty("projectId");
  });
});

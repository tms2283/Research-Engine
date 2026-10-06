import { afterEach, describe, expect, it, vi } from "vitest";
import { runPublicApiAdapterClass } from "./hub/locator/publicApiAdapters";
import { LocatorQueryVariant } from "../shared/types";
import { setupTestDb } from "./db/test-harness";
import { providerEnv } from "./config";
import { discoveryRegistry } from "./hub/discoveryRegistry";

describe("locator public API adapters", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes Wayback CDX metadata rows", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ([
        ["timestamp", "original", "statuscode", "mimetype"],
        ["20240101112233", "https://example.com/a", "200", "text/html"]
      ])
    } as Response);

    const variant: LocatorQueryVariant = {
      strategyId: "historical_archive",
      providerClass: "archive_catalog",
      query: "example.com historical archive",
      reason: "test"
    };
    const run = await runPublicApiAdapterClass("archive_catalog", [variant], {
      projectId: "proj_1",
      maxResults: 5
    });
    expect(run?.attempted).toBe(true);
    expect(run?.variantResults.length).toBe(1);
    expect(run?.variantResults[0]?.result.sourceId).toBe("wayback");
  });

  it("normalizes crt.sh metadata rows", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify([
        {
          id: 123,
          common_name: "example.com",
          name_value: "example.com",
          issuer_name: "Example CA"
        }
      ])
    } as Response);

    const variant: LocatorQueryVariant = {
      strategyId: "certificate_metadata",
      providerClass: "certificate_catalog",
      query: "example.com certificate transparency",
      reason: "test"
    };
    const run = await runPublicApiAdapterClass("certificate_catalog", [variant], {
      projectId: "proj_1",
      maxResults: 5
    });
    expect(run?.attempted).toBe(true);
    expect(run?.variantResults.length).toBe(1);
    expect(run?.variantResults[0]?.result.sourceId).toBe("crtsh");
  });

  it("runs the real aggregate academic lane and retains provider diagnostics", async () => {
    vi.spyOn(discoveryRegistry, "discover").mockResolvedValue({
      results: [{
        title: "Biomedical causal evidence",
        uri: "https://pubmed.ncbi.nlm.nih.gov/123/",
        description: "Academic metadata",
        content: "Academic metadata",
        kind: "text",
        trustLabel: "unverified_claim",
        sourceId: "pubmed",
        pmid: "123",
        score: 0.91
      }],
      diagnostics: {
        providers: [{ sourceId: "pubmed", sourceName: "PubMed", status: "succeeded", resultCount: 1 }],
        coverageGaps: [],
        redundantRecordCount: 0,
        uniqueProviderCount: 1,
        selectedProviderCount: 1
      }
    });
    const variant: LocatorQueryVariant = {
      strategyId: "std.academic_metadata.v1",
      providerClass: "academic_metadata",
      query: "biomedical causal evidence",
      reason: "test"
    };

    const run = await runPublicApiAdapterClass("academic_metadata", [variant], {
      projectId: "proj_1",
      maxResults: 12
    });

    expect(discoveryRegistry.discover).toHaveBeenCalledWith("academic", "biomedical causal evidence", 12, { perProviderLimit: 10 });
    expect(run?.variantResults[0]).toMatchObject({ result: { sourceId: "pubmed", pmid: "123" } });
    expect(run?.diagnostics[0]?.providers[0]).toMatchObject({ providerId: "pubmed", ok: true, resultCount: 1 });
  });

  it("does not query low-visibility providers while they are disabled by default", async () => {
    const handle = setupTestDb();
    const previousKey = providerEnv.onionengineApiKey;
    providerEnv.onionengineApiKey = "";
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const variant: LocatorQueryVariant = {
        strategyId: "low_visibility_metadata",
        providerClass: "low_visibility_index",
        query: "example onion listing",
        reason: "test"
      };
      const run = await runPublicApiAdapterClass("low_visibility_index", [variant], {
        projectId: handle.projectId,
        maxResults: 5
      });
      expect(run?.attempted).toBe(false);
      expect(run?.reason).toBe("policy_disabled");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      providerEnv.onionengineApiKey = previousKey;
      handle.cleanup();
    }
  });

  it("returns Ahmia metadata for low-visibility class when enabled", async () => {
    const handle = setupTestDb();
    try {
      handle.db.prepare(`
        insert into provider_settings (id, project_id, provider, capability, enabled, settings_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        "pst_ahmia_enable",
        handle.projectId,
        "ahmia",
        "discovery.ahmia.low_visibility_index.v1",
        1,
        "{}",
        "2026-01-01T00:00:00.000Z",
        "2026-01-01T00:00:00.000Z"
      );

      vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        text: async () => `
          <html><body>
            <ul>
              <li class="result">
                <a href="http://examplehiddenservice1234567890.onion">Sample Onion Listing</a>
                <p>Indexed metadata sample</p>
              </li>
            </ul>
          </body></html>
        `
      } as Response);

      const variant: LocatorQueryVariant = {
        strategyId: "low_visibility_metadata",
        providerClass: "low_visibility_index",
        query: "example onion listing",
        reason: "test"
      };
      const run = await runPublicApiAdapterClass("low_visibility_index", [variant], {
        projectId: handle.projectId,
        maxResults: 5
      });
      expect(run?.attempted).toBe(true);
      expect(run?.variantResults.length).toBe(1);
      expect(run?.variantResults[0]?.result.sourceId).toBe("ahmia");
      expect(run?.variantResults[0]?.result.uri).toContain(".onion");
    } finally {
      handle.cleanup();
    }
  });

  it("uses OnionEngine API for low-visibility metadata when key/config are present", async () => {
    const handle = setupTestDb();
    const previousKey = providerEnv.onionengineApiKey;
    providerEnv.onionengineApiKey = "test_onionengine_key";
    try {
      handle.db.prepare(`
        insert into provider_settings (id, project_id, provider, capability, enabled, settings_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        "pst_onion_enable",
        handle.projectId,
        "onionengine",
        "discovery.onionengine.low_visibility_index.v1",
        1,
        "{}",
        "2026-01-01T00:00:00.000Z",
        "2026-01-01T00:00:00.000Z"
      );

      vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: async () => ({
          status: "success",
          results: [
            {
              title: "Credential leak listing",
              url: "http://exampleleakservice12345.onion",
              context: "Indexed mention for test target"
            }
          ]
        })
      } as Response);

      const variant: LocatorQueryVariant = {
        strategyId: "low_visibility_metadata",
        providerClass: "low_visibility_index",
        query: "test target",
        reason: "test"
      };
      const run = await runPublicApiAdapterClass("low_visibility_index", [variant], {
        projectId: handle.projectId,
        maxResults: 5
      });
      expect(run?.attempted).toBe(true);
      expect(run?.variantResults.length).toBe(1);
      expect(run?.variantResults[0]?.result.sourceId).toBe("onionengine");
      expect(run?.variantResults[0]?.result.uri).toContain(".onion");
    } finally {
      providerEnv.onionengineApiKey = previousKey;
      handle.cleanup();
    }
  });

  it("prefers Exa for web_search when configured", async () => {
    const handle = setupTestDb();
    const previousKey = providerEnv.exaApiKey;
    providerEnv.exaApiKey = "test-exa-key";
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ title: "Exa result", url: "https://example.com/paper", score: 0.91, text: "Semantic hit" }]
      })
    } as Response);

    try {
      const variant = {
        strategyId: "web_search.v1",
        providerClass: "web_search" as const,
        query: "urban heat policy",
        reason: "test"
      };
      const run = await runPublicApiAdapterClass("web_search", [variant], {
        projectId: handle.projectId,
        maxResults: 5
      });
      expect(run?.attempted).toBe(true);
      expect(run?.variantResults[0]?.result.sourceId).toBe("exa");
      expect(run?.variantResults[0]?.result.uri).toBe("https://example.com/paper");
    } finally {
      providerEnv.exaApiKey = previousKey;
      handle.cleanup();
    }
  });
});

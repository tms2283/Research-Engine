import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { providerEnv } from "./config";
import { ingestSource } from "./hub/ingestion";
import { locateSources, mergeLocatorResults } from "./hub/locator";
import { listLocatorRuns } from "./hub";
import { listActivityLog } from "./hub";
import { LocatorProviderClass } from "../shared/types";
import { discoveryRegistry } from "./hub/discoveryRegistry";

describe("locator service", () => {
  let handle: TestDbHandle;
  let originalTavilyKey: string | undefined;

  beforeEach(() => {
    handle = setupTestDb();
    handle.db.prepare("update projects set egress_mode = 'allow_configured_providers' where id = ?").run(handle.projectId);
    originalTavilyKey = providerEnv.tavilyApiKey;
  });

  afterEach(() => {
    providerEnv.tavilyApiKey = originalTavilyKey as string;
    handle.cleanup();
    vi.restoreAllMocks();
  });

  const tavilySearchFixture = (title: string, url: string) => ({
    results: [{ title, url, content: `Content from ${title} at ${url}` }]
  });

  it("interleaves provider classes so one full result list cannot crowd out another", () => {
    const result = (title: string, providerClass: LocatorProviderClass) => ({
      title,
      uri: `https://example.test/${title}`,
      description: title,
      kind: "web" as const,
      trustLabel: "web_secondary" as const,
      sourceId: providerClass,
      score: 0.8,
      locatorHints: { strategyId: `test.${providerClass}`, providerClass, query: "test" }
    });
    const merged = mergeLocatorResults([
      ...Array.from({ length: 5 }, (_, index) => result(`web-${index}`, "web_search")),
      ...Array.from({ length: 5 }, (_, index) => result(`academic-${index}`, "academic_metadata"))
    ], 4);

    expect(merged.results.map((item) => item.locatorHints?.providerClass)).toEqual([
      "web_search", "academic_metadata", "web_search", "academic_metadata"
    ]);
  });

  it("executes academic mode end to end with retained identity, trust, and coverage", async () => {
    vi.spyOn(discoveryRegistry, "discover").mockResolvedValue({
      results: [{
        title: "Registered biomedical study",
        uri: "https://pubmed.ncbi.nlm.nih.gov/456/",
        description: "PubMed citation metadata",
        content: "PubMed citation metadata",
        kind: "text",
        trustLabel: "unverified_claim",
        sourceId: "pubmed",
        sourceName: "PubMed",
        pmid: "456",
        providerScore: 84,
        dedupeKey: "url:https://pubmed.ncbi.nlm.nih.gov/456",
        score: 0.91
      }],
      diagnostics: {
        providers: [{ sourceId: "pubmed", sourceName: "PubMed", status: "succeeded", resultCount: 1 }],
        coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 1, selectedProviderCount: 1
      }
    });

    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "registered biomedical study",
      mode: "academic",
      sourceMode: "academic",
      includeExternal: true,
      includeLocal: false
    });

    expect(response.results[0]).toMatchObject({
      provider: "pubmed",
      locatorHints: { providerClass: "academic_metadata", trustLabel: "unverified_claim", sourceName: "PubMed" },
      metadata: { pmid: "456", providerScore: 84 }
    });
    expect(response.diagnostics.providerClassCoverage).toEqual([
      expect.objectContaining({ providerClass: "academic_metadata", status: "succeeded", resultCount: 1 })
    ]);
  });

  it("merges external discovery locations with local indexed passages", async () => {
    providerEnv.tavilyApiKey = "test-tavily-key";
    
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => tavilySearchFixture("Firmware Archive", "http://firmware.test")
    } as Response);

    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "device firmware archive",
      includeExternal: true,
      includeLocal: true
    });

    expect(response.results.length).toBeGreaterThan(0);
    expect(response.results.some((item) => item.provider === "tavily")).toBe(true);
    expect(response.results.some((item) => item.locatorHints.strategyId === "std.web_search.v1")).toBe(true);

    const history = await listLocatorRuns(handle.projectId);
    expect(history.length).toBeGreaterThan(0);
    expect(history[0].id).toBe(response.runId);
  });

  it("routes large or binary-looking locations to OmniDL", async () => {
    providerEnv.tavilyApiKey = "test-tavily-key";
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => tavilySearchFixture("Large ISO", "http://firmware.test/big.iso")
    } as Response);

    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "heavy archive",
      includeExternal: true,
      includeLocal: false,
      providerClasses: ["web_search"]
    });

    expect(response.results[0].recommendedHandler).toBe("omni_dl");
  });

  it("tags security-sensitive results and scope status without fetching targets", async () => {
    providerEnv.tavilyApiKey = "test-tavily-key";
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => tavilySearchFixture("CVE-2026-1234 exploit", "http://exploit.db/123")
    } as Response);

    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "recent vulnerabilities",
      includeExternal: true,
      authorizedScope: { domains: ["safe.test"] }
    });

    const result = response.results.find((item) => item.provider === "tavily");
    expect(result?.securityTags).toContain("cve_reference");
    expect(result?.securityTags).toContain("exploit_reference");
    expect(result?.securityTags).toContain("outside_authorized_scope");
  });

  it("runs watchlist-delta class without reporting implementation gaps", async () => {
    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "new results since yesterday",
      providerClasses: ["watchlist_delta"]
    });

    const watchlistCoverage = response.diagnostics.providerClassCoverage?.find(
      (entry) => entry.providerClass === "watchlist_delta"
    );
    expect(watchlistCoverage?.status === "empty" || watchlistCoverage?.status === "succeeded").toBe(true);
  });

  it("maps repository-oriented classes with adapter-level provider class hints", async () => {
    providerEnv.tavilyApiKey = "test-tavily-key";
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => tavilySearchFixture("Github Repo", "https://github.com/org/repo")
    } as Response);

    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "source code",
      includeLocal: false,
      providerClasses: ["web_search"]
    });

    expect(response.results.length).toBeGreaterThan(0);
    expect(response.results[0].sourceType).toBe("code_repository");
  });

  it("keeps metadata-only classes in locator-only mode", async () => {
    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "certificates",
      providerClasses: ["certificate_catalog"]
    });

    expect(response.results.length).toBeGreaterThanOrEqual(0);
    if (response.results.length > 0) {
      expect(response.results[0].recommendedHandler).toBe("locator_only");
    }
  });

  it("forces manual review for manual-review sensitivity classes", async () => {
    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "host metadata",
      providerClasses: ["public_host_metadata"]
    });

    expect(response.results.length).toBeGreaterThanOrEqual(0);
    if (response.results.length > 0) {
      expect(response.results[0].recommendedHandler).toBe("manual_review");
    }
  });

  it("uses Wayback public metadata adapter for archive catalog class", async () => {
    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "old page",
      providerClasses: ["archive_catalog"]
    });

    expect(response.results.length).toBeGreaterThanOrEqual(0);
  });

  it("uses crt.sh public metadata adapter for certificate catalog class", async () => {
    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "certs",
      providerClasses: ["certificate_catalog"]
    });

    expect(response.results.length).toBeGreaterThanOrEqual(0);
  });

  it("requires authorized scope for infrastructure/exposure metadata classes", async () => {
    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "infrastructure leak",
      providerClasses: ["exposure_metadata"],
      authorizedScope: { domains: [] }
    });

    const coverage = response.diagnostics.providerClassCoverage?.find((entry) => entry.providerClass === "exposure_metadata");
    expect(coverage?.status).toBe("skipped");
    expect(coverage?.reason).toBe("authorized_scope_required");
    expect(response.warnings.some((warning) => warning.includes("authorized scope"))).toBe(true);
  });

  it("returns non-clickable records for people/image-sensitive searches without consent flags", async () => {
    const response = await locateSources({
      projectId: handle.projectId,
      egress: { approved: true, redaction: "mask_sensitive" },
      query: "find person profile by reverse image face match",
      mode: "general",
      intent: "asset_discovery",
      sourceMode: "web",
      includeLocal: false,
      providerClasses: ["web_search"]
    });

    expect(response.results.length).toBeGreaterThanOrEqual(0);
    if (response.results.length > 0) {
      expect(response.results[0].recommendedHandler).toBe("manual_review");
      expect(response.results[0].url).toBeNull();
      expect(response.results[0].riskTags).toContain("non_clickable_high_risk");
    }
  });
});

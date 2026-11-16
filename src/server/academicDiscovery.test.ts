import { describe, expect, it, vi } from "vitest";
import {
  ACADEMIC_DISCOVERY_SOURCES,
  EXCLUDED_ACADEMIC_SOURCES,
  OPTIONAL_ACADEMIC_DISCOVERY_SOURCES,
  QUALITY_SOURCE_CATALOG,
  buildAcademicDiscoveryDiagnostics,
  discoverAcademicIndexReport,
  fetchOpenAlexMetadata,
  resolveAcademicProviderSelection,
  interleaveAcademicResultGroups,
  mergeAcademicResults,
  normalizeArxivFeed,
  normalizeClinicalTrials,
  normalizeCrossrefItems,
  normalizeDoajResults,
  normalizeEuropePmcResults,
  normalizeInternetArchiveDocs,
  normalizeNasaNtrsResults,
  normalizeOpenAlexWorks,
  normalizeOpenLibraryDocs,
  normalizePubMedSummaries,
  normalizePubMedSearchQuery,
  normalizeQualitySourceInput,
  normalizePlosDocs,
  type AcademicDiscoveryProvider
} from "./academicDiscovery";

describe("academic discovery catalog", () => {
  it("only activates sources that do not require manual setup", () => {
    expect(ACADEMIC_DISCOVERY_SOURCES.map((source) => source.id)).toEqual([
      "crossref",
      "arxiv",
      "europepmc",
      "pubmed",
      "clinicaltrials",
      "plos",
      "semanticscholar",
      "doaj",
      "nasa-ntrs",
      "internet-archive",
      "open-library"
    ]);
    expect(ACADEMIC_DISCOVERY_SOURCES.every((source) => source.requiresManualSetup === false)).toBe(true);
    expect(EXCLUDED_ACADEMIC_SOURCES.map((source) => source.id)).toContain("openalex");
    expect(OPTIONAL_ACADEMIC_DISCOVERY_SOURCES).toEqual([expect.objectContaining({
      id: "openalex",
      requiresManualSetup: true
    })]);
    expect(EXCLUDED_ACADEMIC_SOURCES.map((source) => source.id)).toContain("core");
  });

  it("keeps the broader no-setup quality source catalog separate from active connectors", () => {
    const catalogIds = QUALITY_SOURCE_CATALOG.map((source) => source.id);

    expect(catalogIds).toContain("pew-research");
    expect(catalogIds).toContain("nasa-ntrs");
    expect(catalogIds).toContain("world-bank-data");
    expect(catalogIds).toContain("gao-reports");
    expect(catalogIds).toContain("gutenberg");
    expect(catalogIds).toContain("dash-harvard");
    expect(catalogIds).not.toContain("core");
    expect(catalogIds).not.toContain("ieee");
    expect(QUALITY_SOURCE_CATALOG.every((source) => source.requiresManualSetup === false)).toBe(true);
  });

  it("labels catalog entries with the adapter needed to make them queryable", () => {
    const ntrs = QUALITY_SOURCE_CATALOG.find((source) => source.id === "nasa-ntrs");
    const brookings = QUALITY_SOURCE_CATALOG.find((source) => source.id === "brookings");

    expect(ntrs).toMatchObject({
      queryStatus: "active_connector",
      queryStrategy: "rest_json"
    });
    expect(brookings).toMatchObject({
      queryStatus: "site_search",
      queryStrategy: "site_search"
    });
  });
});

describe("academic discovery normalization", () => {
  it("normalizes Crossref metadata into importable source cards", () => {
    const results = normalizeCrossrefItems([
      {
        DOI: "10.1000/example",
        title: ["Evidence Standards for Local Research"],
        author: [{ given: "Ada", family: "Lovelace" }],
        URL: "https://doi.org/10.1000/example",
        "container-title": ["Journal of Useful Tests"],
        "published-online": { "date-parts": [[2026]] },
        abstract: "&lt;jats:p&gt;Structured evidence improves source discovery.&lt;/jats:p&gt;"
      }
    ]);

    expect(results[0]).toMatchObject({
      title: "Evidence Standards for Local Research",
      uri: "https://doi.org/10.1000/example",
      kind: "text",
      trustLabel: "unverified_claim"
    });
    expect(results[0].description).toContain("Crossref");
    expect(results[0].description).toContain("Appraisal signals:");
    expect(results[0].content).toContain("Structured evidence");
    expect(results[0].content).not.toContain("jats");
    expect(results[0].dedupeKey).toBe("doi:10.1000/example");
  });

  it("normalizes arXiv Atom feeds", () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <id>http://arxiv.org/abs/2601.00001v1</id>
        <title>Open Source Discovery</title>
        <summary>Academic discovery can be tested locally.</summary>
        <published>2026-01-02T00:00:00Z</published>
        <author><name>Grace Hopper</name></author>
        <link href="http://arxiv.org/abs/2601.00001v1" rel="alternate" />
      </entry>
    </feed>`;

    const results = normalizeArxivFeed(xml);

    expect(results[0].title).toBe("Open Source Discovery");
    expect(results[0].uri).toBe("https://arxiv.org/abs/2601.00001v1");
    expect(results[0].description).toContain("arXiv");
    expect(results[0].trustLabel).toBe("unverified_claim");
    expect(results[0].description).toContain("preprint_not_peer_reviewed");
    expect(results[0].dedupeKey).toBe("url:https://arxiv.org/abs/2601.00001v1");
  });

  it("normalizes Europe PMC and PLOS result payloads", () => {
    const europePmc = normalizeEuropePmcResults([
      {
        title: "Biomedical Evidence Graphs",
        authorString: "Curie M",
        journalTitle: "Europe PMC Journal",
        pubYear: "2025",
        pmid: "40123456",
        doi: "10.5555/epmc",
        abstractText: "Open biomedical metadata."
      }
    ]);
    const plos = normalizePlosDocs([
      {
        id: "10.1371/journal.pone.0000001",
        title: ["Open Article Search"],
        author: ["Franklin R"],
        journal: "PLOS ONE",
        publication_date: "2024-03-01T00:00:00Z",
        abstract: ["Open PLOS metadata."]
      }
    ]);

    expect(europePmc[0].dedupeKey).toBe("doi:10.5555/epmc");
    expect(europePmc[0].pmid).toBe("40123456");
    expect(plos[0].uri).toBe("https://doi.org/10.1371/journal.pone.0000001");
    expect(plos[0].description).toContain("PLOS");
  });

  it("normalizes additional public adapter payloads", () => {
    const doaj = normalizeDoajResults([{
      id: "doaj-1",
      bibjson: {
        title: "Open Journal Metadata",
        year: "2025",
        abstract: "A peer-reviewed open article.",
        identifier: [{ type: "doi", id: "10.1234/doaj" }],
        journal: { title: "Directory Journal" },
        author: [{ name: "Ada Lovelace" }],
        link: [{ type: "fulltext", url: "https://example.test/article" }]
      }
    }]);
    const ntrs = normalizeNasaNtrsResults([{
      id: "20260000001",
      title: "NASA Technical Evidence",
      modified: "2026-01-03T00:00:00Z",
      publications: [{ publicationName: "NASA STI", doi: "10.5678/nasa" }],
      authorAffiliations: [{ meta: { author: { name: "Katherine Johnson" } } }],
      abstract: "Technical report metadata."
    }]);
    const archive = normalizeInternetArchiveDocs([{
      identifier: "open_source_report",
      title: "Archived Primary Source",
      creator: ["Public Archive"],
      date: "1924",
      description: "Preserved public domain item."
    }]);
    const openLibrary = normalizeOpenLibraryDocs([{
      key: "/works/OL123W",
      title: "Open Library Work",
      author_name: ["Octavia Butler"],
      first_publish_year: 1979,
      ia: ["openlibrarywork00"],
      has_fulltext: true
    }]);

    expect(doaj[0].dedupeKey).toBe("doi:10.1234/doaj");
    expect(ntrs[0].uri).toBe("https://doi.org/10.5678/nasa");
    expect(ntrs[0].description).toContain("Katherine Johnson");
    expect(archive[0].uri).toBe("https://archive.org/details/open_source_report");
    expect(openLibrary[0].uri).toBe("https://openlibrary.org/works/OL123W");
    expect(openLibrary[0].description).toContain("Full-text availability");
  });

  it("normalizes OpenAlex bibliographic metadata without following landing or full-text URLs", () => {
    const [result] = normalizeOpenAlexWorks([{
      id: "http://openalex.org/W123",
      doi: "doi:10.1000/OPENALEX",
      title: "OpenAlex Metadata Candidate",
      publication_year: 2026,
      cited_by_count: 99,
      authorships: [{ author: { display_name: "Ada Lovelace" } }],
      primary_location: {
        landing_page_url: "http://publisher.example/paid-article",
        source: { display_name: "Metadata Journal" }
      },
      abstract_inverted_index: { Metadata: [0], only: [1], abstract: [2] }
    }]);

    expect(result).toMatchObject({
      title: "OpenAlex Metadata Candidate",
      uri: "https://doi.org/10.1000/OPENALEX",
      sourceId: "openalex",
      dedupeKey: "doi:10.1000/openalex"
    });
    expect(result.content).toContain("Metadata only abstract");
    expect(result.uri).not.toContain("publisher.example");
  });

  it("retains PubMed identity when a DOI is preferred as the navigation URI", () => {
    const [result] = normalizePubMedSummaries({
      uids: ["23590816"],
      "23590816": {
        title: "Qsymia evidence",
        articleids: [{ idtype: "doi", value: "10.1000/example.262" }]
      }
    });
    expect(result).toMatchObject({
      uri: "https://doi.org/10.1000/example.262",
      pmid: "23590816"
    });
  });

  it("removes natural-question grammar that PubMed misparses while preserving advanced syntax", () => {
    expect(normalizePubMedSearchQuery("What is the function of lncRNA?")).toBe("function lncRNA");
    expect(normalizePubMedSearchQuery('"long noncoding RNA" AND function[Title]')).toBe('"long noncoding RNA" AND function[Title]');
  });

  it("follows bounded OpenAlex cursors with an injected fetch, dedupes candidates, and records provenance", async () => {
    const requests: URL[] = [];
    const pages = [
      {
        results: [
          { id: "https://openalex.org/W2", title: "Lower cited", cited_by_count: 2 },
          { id: "https://openalex.org/W1", doi: "https://doi.org/10.1/A", title: "DOI candidate", cited_by_count: 100 }
        ],
        meta: { next_cursor: "cursor-two" }
      },
      {
        results: [
          { id: "https://openalex.org/W9", doi: "10.1/A", title: "Duplicate DOI candidate", cited_by_count: 1 },
          { id: "https://openalex.org/W3", title: "Second page unique", cited_by_count: 20 }
        ],
        meta: { next_cursor: "cursor-three" }
      }
    ];
    const request = async (input: URL) => {
      requests.push(new URL(input));
      return new Response(JSON.stringify(pages[requests.length - 1]), { status: 200 });
    };

    const results = await fetchOpenAlexMetadata("testing cursors", {
      apiKey: "test-key",
      maxPages: 2,
      maxResults: 3
    }, request);

    expect(requests.map((url) => url.searchParams.get("cursor"))).toEqual(["*", "cursor-two"]);
    expect(requests.every((url) => url.searchParams.get("per-page") === "3")).toBe(true);
    expect(results.map((result) => result.title)).toEqual(["DOI candidate", "Second page unique", "Lower cited"]);
    expect(results).toHaveLength(3);
    expect(results[0].queryProvenance).toEqual({
      providerId: "openalex",
      endpoint: "https://api.openalex.org/works",
      query: "testing cursors",
      pageCount: 2,
      cursorsVisited: ["*", "cursor-two"],
      resultBudget: 3,
      metadataOnly: true
    });
  });

  it("reports OpenAlex rate limits as a visible coverage gap", async () => {
    await expect(fetchOpenAlexMetadata("rate test", { apiKey: "test-key" }, async () => (
      new Response("slow down", { status: 429 })
    ))).rejects.toThrow(/HTTP 429/);

    const provider = {
      id: "openalex",
      source: OPTIONAL_ACADEMIC_DISCOVERY_SOURCES[0],
      fetch: async () => fetchOpenAlexMetadata("rate test", { apiKey: "test-key" }, async () => new Response("", { status: 429 }))
    };
    const report = await discoverAcademicIndexReport("rate test", 3, { providers: [provider] });
    expect(report.diagnostics.providers[0]).toMatchObject({ status: "rate_limited", resultCount: 0 });
    expect(report.diagnostics.coverageGaps.map((gap) => gap.kind)).toContain("provider_rate_limited");
  });

  it("does not label a systematic-review metadata stub as primary empirical evidence", () => {
    const results = normalizeCrossrefItems([{
      DOI: "10.1000/review",
      title: ["Systematic review of local research workflows"],
      URL: "https://doi.org/10.1000/review",
      "container-title": ["Evidence Journal"],
      abstract: "A systematic review and meta-analysis of research workflows."
    }]);

    expect(results[0]).toMatchObject({
      trustLabel: "web_secondary"
    });
    expect(results[0].description).toContain("evidence_synthesis");
  });

  it("labels official registry records as primary while keeping ordinary metadata stubs unverified", () => {
    const [registryRecord] = normalizeClinicalTrials([{
      protocolSection: {
        identificationModule: { nctId: "NCT01234567", briefTitle: "Registry-backed trial" },
        statusModule: { startDateStruct: { date: "2025-02-01" }, overallStatus: "RECRUITING" },
        sponsorCollaboratorsModule: { leadSponsor: { name: "National Institutes of Health" } },
        descriptionModule: { briefSummary: "A registered trial protocol." }
      }
    }]);
    const [ordinaryCitation] = normalizeCrossrefItems([{
      DOI: "10.1000/ordinary",
      title: ["An ordinary journal citation"],
      URL: "https://doi.org/10.1000/ordinary",
      "container-title": ["Journal of Metadata"]
    }]);

    expect(registryRecord.trustLabel).toBe("primary_source");
    expect(registryRecord.description).toContain("registered_protocol");
    expect(ordinaryCitation.trustLabel).toBe("unverified_claim");
  });

  it("deduplicates across indexes by DOI and then fills to the requested limit", () => {
    const merged = mergeAcademicResults([
      {
        title: "Duplicate DOI",
        uri: "https://doi.org/10.1000/dupe",
        description: "first",
        content: "first",
        kind: "text",
        trustLabel: "primary_source",
        sourceId: "crossref",
        dedupeKey: "doi:10.1000/dupe",
        score: 90,
        pmid: "12345678"
      },
      {
        title: "Duplicate DOI From Another Index",
        uri: "https://example.test/dupe",
        description: "second",
        content: "second",
        kind: "text",
        trustLabel: "primary_source",
        sourceId: "europepmc",
        dedupeKey: "doi:10.1000/dupe",
        score: 95
      },
      {
        title: "Unique Article",
        uri: "https://example.test/unique",
        description: "unique",
        content: "unique",
        kind: "text",
        trustLabel: "primary_source",
        sourceId: "arxiv",
        dedupeKey: "url:https://example.test/unique",
        score: 70
      }
    ], 4);

    expect(merged).toHaveLength(2);
    expect(merged[0].title).toBe("Duplicate DOI From Another Index");
    expect(merged[0].redundancyCount).toBe(2);
    expect(merged[0].pmid).toBe("12345678");
    expect(merged[0].supportingRepeats).toEqual([
      {
        title: "Duplicate DOI",
        uri: "https://doi.org/10.1000/dupe",
        sourceId: "crossref",
        score: 90,
        dedupeKey: "doi:10.1000/dupe"
      }
    ]);
    expect(merged[1].title).toBe("Unique Article");
  });

  it("collapses near-duplicate academic titles into the best representative", () => {
    const merged = mergeAcademicResults([
      {
        title: "Evidence maps for local research workflows",
        uri: "https://doi.org/10.1000/evidence-map-a",
        description: "lower scored duplicate",
        content: "lower scored duplicate",
        kind: "text",
        trustLabel: "primary_source",
        sourceId: "crossref",
        dedupeKey: "doi:10.1000/evidence-map-a",
        score: 80
      },
      {
        title: "Evidence mapping for local research workflow",
        uri: "https://example.test/evidence-map-b",
        description: "higher scored duplicate",
        content: "higher scored duplicate",
        kind: "text",
        trustLabel: "primary_source",
        sourceId: "europepmc",
        dedupeKey: "url:https://example.test/evidence-map-b",
        score: 92
      },
      {
        title: "A genuinely different source about topic models",
        uri: "https://example.test/topic-models",
        description: "unique",
        content: "unique",
        kind: "text",
        trustLabel: "primary_source",
        sourceId: "arxiv",
        dedupeKey: "url:https://example.test/topic-models",
        score: 70
      }
    ], 5);

    expect(merged).toHaveLength(2);
    expect(merged[0].title).toBe("Evidence mapping for local research workflow");
    expect(merged[0].redundancyCount).toBe(2);
    expect(merged[0].supportingRepeats).toEqual([
      expect.objectContaining({
        title: "Evidence maps for local research workflows",
        sourceId: "crossref",
        redundancyReason: "near_title",
        similarity: 1
      })
    ]);
    expect(merged[1].title).toBe("A genuinely different source about topic models");
  });

  it("uses abstract, venue, and year metadata to collapse redundant academic records", () => {
    const merged = mergeAcademicResults([
      {
        title: "Local evidence atlas systems",
        uri: "https://doi.org/10.1000/metadata-a",
        description: [
          "Index: Crossref",
          "Year: 2026",
          "Venue: Journal of Research Workflows",
          "A deterministic source coverage map links sources, claims, concepts, and warnings for visual research review."
        ].join("\n"),
        content: "metadata duplicate",
        kind: "text",
        trustLabel: "primary_source",
        sourceId: "crossref",
        dedupeKey: "doi:10.1000/metadata-a",
        score: 82
      },
      {
        title: "Research source maps for workflow review",
        uri: "https://example.test/metadata-b",
        description: [
          "Index: Europe PMC",
          "Year: 2026",
          "Venue: Journal of Research Workflows",
          "A deterministic source coverage map links sources, claims, concepts, and warnings for visual research review."
        ].join("\n"),
        content: "metadata duplicate",
        kind: "text",
        trustLabel: "primary_source",
        sourceId: "europepmc",
        dedupeKey: "url:https://example.test/metadata-b",
        score: 91
      }
    ], 5);

    expect(merged).toHaveLength(1);
    expect(merged[0].title).toBe("Research source maps for workflow review");
    expect(merged[0].supportingRepeats).toEqual([
      expect.objectContaining({
        title: "Local evidence atlas systems",
        redundancyReason: "near_metadata"
      })
    ]);
  });

  it("resolves selected academic provider ids and rejects unknown providers before network calls", () => {
    expect(resolveAcademicProviderSelection(["crossref", "arxiv"]).map((provider) => provider.id)).toEqual(["crossref", "arxiv"]);
    expect(resolveAcademicProviderSelection(["openalex"]).map((provider) => provider.source.requiresManualSetup)).toEqual([true]);
    expect(resolveAcademicProviderSelection(undefined).map((provider) => provider.id)).toEqual(ACADEMIC_DISCOVERY_SOURCES.map((source) => source.id));
    // Unknown ids are skipped with a warning so one bad id cannot take down the whole academic index.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(resolveAcademicProviderSelection(["crossref", "not-real"]).map((provider) => provider.id)).toEqual(["crossref"]);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/Skipping unknown academic source id: not-real/));
    // When nothing valid is left, failing loudly is still correct.
    expect(() => resolveAcademicProviderSelection(["not-real"])).toThrow(/Unknown academic source id: not-real/);
    warn.mockRestore();
  });

  it("builds diagnostics for provider failures, low diversity, and redundant records", () => {
    const providers = resolveAcademicProviderSelection(["crossref", "arxiv"]);
    const redundantRepresentative = {
      title: "Best duplicate",
      uri: "https://doi.org/10.1000/dupe",
      description: "best",
      content: "best",
      kind: "text" as const,
      trustLabel: "primary_source" as const,
      sourceId: "crossref",
      dedupeKey: "doi:10.1000/dupe",
      score: 95,
      redundancyCount: 2,
      supportingRepeats: [{
        title: "Repeat duplicate",
        uri: "https://example.test/repeat",
        sourceId: "arxiv",
        score: 70,
        dedupeKey: "doi:10.1000/dupe"
      }]
    };

    const diagnostics = buildAcademicDiscoveryDiagnostics(providers, [
      { status: "fulfilled", value: [redundantRepresentative] },
      { status: "rejected", reason: new Error("timeout") }
    ], [redundantRepresentative]);

    expect(diagnostics.providers).toEqual([
      { sourceId: "crossref", sourceName: "Crossref REST API", status: "succeeded", resultCount: 1 },
      { sourceId: "arxiv", sourceName: "arXiv API", status: "failed", resultCount: 0, error: "timeout" }
    ]);
    expect(diagnostics.redundantRecordCount).toBe(1);
    expect(diagnostics.coverageGaps.map((gap) => gap.kind)).toEqual(["provider_failed", "low_provider_diversity"]);
  });

  it("keeps inaccessible configured-provider attempts explicit instead of implying complete coverage", async () => {
    const report = await discoverAcademicIndexReport("access test", 3, {
      providers: [{
        id: "openalex",
        source: OPTIONAL_ACADEMIC_DISCOVERY_SOURCES[0],
        fetch: async () => { throw new Error("HTTP 403 authorization required"); }
      }]
    });

    expect(report.diagnostics.providers[0]).toMatchObject({ status: "inaccessible", resultCount: 0 });
    expect(report.diagnostics.coverageGaps.map((gap) => gap.kind)).toEqual(expect.arrayContaining([
      "no_results",
      "provider_inaccessible"
    ]));
  });

  it("returns diagnostics beside public results from an injected provider report", async () => {
    const providers = [{
      id: "crossref",
      source: ACADEMIC_DISCOVERY_SOURCES.find((source) => source.id === "crossref")!,
      fetch: async () => [{
        title: "Injected Result",
        uri: "https://doi.org/10.1000/injected",
        description: "Injected description",
        content: "Injected content",
        kind: "text" as const,
        trustLabel: "primary_source" as const,
        sourceId: "crossref",
        dedupeKey: "doi:10.1000/injected",
        score: 88
      }]
    }];

    const report = await discoverAcademicIndexReport("injected", 5, { providers });

    expect(report.results[0]).toMatchObject({
      title: "Injected Result",
      sourceId: "crossref",
      providerScore: 88
    });
    expect(report.diagnostics.providers).toEqual([
      { sourceId: "crossref", sourceName: "Crossref REST API", status: "succeeded", resultCount: 1 }
    ]);
  });

  it("interleaves provider groups before applying the final limit", () => {
    const result = (title: string, sourceId: string) => ({
      title,
      uri: `https://example.test/${title}`,
      description: title,
      content: title,
      kind: "text" as const,
      trustLabel: "primary_source" as const,
      sourceId,
      dedupeKey: `url:https://example.test/${title}`,
      score: 1
    });

    expect(interleaveAcademicResultGroups([
      [result("crossref-1", "crossref"), result("crossref-2", "crossref")],
      [result("arxiv-1", "arxiv")],
      [result("europepmc-1", "europepmc")]
    ], 3).map((item) => item.title)).toEqual(["crossref-1", "arxiv-1", "europepmc-1"]);
  });

  it("honors an explicit bounded per-provider depth without changing the default shallow search", async () => {
    const observedLimits: number[] = [];
    const provider: AcademicDiscoveryProvider = {
      id: "europepmc",
      source: ACADEMIC_DISCOVERY_SOURCES.find((source) => source.id === "europepmc")!,
      fetch: async (_query, limit) => {
        observedLimits.push(limit);
        return [];
      }
    };

    await discoverAcademicIndexReport("bounded", 50, { providers: [provider] });
    await discoverAcademicIndexReport("deep bounded", 50, { providers: [provider], perProviderLimit: 40 });

    expect(observedLimits).toEqual([5, 40]);
  });
});

describe("quality source catalog input", () => {
  it("normalizes user-added catalog entries only when no manual setup is required", () => {
    const entry = normalizeQualitySourceInput({
      name: "NASA Technical Reports",
      url: "http://ntrs.nasa.gov",
      category: "Science & Engineering",
      accessType: "public_api",
      notes: "Open technical reports",
      noManualSetupConfirmed: true
    });

    expect(entry).toMatchObject({
      name: "NASA Technical Reports",
      url: "https://ntrs.nasa.gov/",
      category: "Science & Engineering",
      accessType: "public_api",
      notes: "Open technical reports"
    });
  });

  it("rejects user-added catalog entries that may require setup", () => {
    expect(() => normalizeQualitySourceInput({
      name: "Private Index",
      url: "https://example.test",
      category: "General",
      accessType: "public_api",
      noManualSetupConfirmed: false
    })).toThrow(/manual setup/i);
  });
});

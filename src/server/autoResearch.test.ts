import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { generateAutoResearchOutline, startAutoResearchRun, streamAutoResearchOutline } from "./hub/autoResearch";
import { acquireAutoResearchEvidence, discoverAutoResearchCandidates, getAgentRun } from "./hub/agents";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { embeddingRegistry } from "./hub/embeddingRegistry";
import { getDb } from "./db/index";
import * as sourceDiscovery from "./hub/sourceDiscovery";
import { buildCoverageHonestySection } from "./hub/autoResearchSynthesis";
import * as citationSnowball from "./hub/citationSnowball";
import { createCoverageLedger } from "./hub/coverageLedger";
import { remoteNetworkPolicy } from "./hub/remoteFetch";

describe("Auto Research Phase B", { timeout: 30000 }, () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
    vi.spyOn(embeddingRegistry, "embed").mockResolvedValue({
      embedding: new Array(32).fill(0),
      model: "test-model",
      provider: "test-provider"
    });
  });

  afterEach(() => {
    handle.cleanup();
    vi.restoreAllMocks();
  });

  it("returns workspace-aware coverage details for outline nodes", async () => {
    const result = await generateAutoResearchOutline({
      projectId: handle.projectId,
      topic: "brown sugar oreos",
      preset: "quick",
      smartMode: true
    });

    expect(result.outline.nodes.length).toBeGreaterThan(3);
    expect(Object.keys(result.coverageDetails).length).toBe(result.outline.nodes.length);
    for (const node of result.outline.nodes) {
      expect(result.coverage[node.id]).toBeGreaterThanOrEqual(0);
      expect(result.coverageDetails[node.id].workspaceProjects).toBeGreaterThanOrEqual(1);
    }
  });

  it("runs auto_research nodes and creates a report artifact", async () => {
    const started = await startAutoResearchRun({
      projectId: handle.projectId,
      topic: "test topic coverage",
      preset: "quick",
      smartMode: true,
      autonomyLevel: "full",
      includeNodeIds: [],
      excludeNodeIds: [],
      customNodes: [],
      nodeOrder: [],
      nodeNotes: { core_scope: "Primary framing branch" },
      advanced: { depth: 1, breadth: 2, coverageThreshold: 0.99 }
    });

    expect(started.run.run.id).toBeTruthy();
    expect(started.selectionSummary.selectedCount).toBeGreaterThan(0);

    let tries = 0;
    while (tries < 60) {
      const state = getAgentRun(started.run.run.id);
      if (state.run.status === "completed") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
      tries++;
    }

    const finalState = getAgentRun(started.run.run.id);
    expect(finalState.run.status).toBe("completed");
    expect(finalState.steps.some((step) => step.role.startsWith("auto_node:"))).toBe(true);

    const artifact = getDb().prepare(`
      select id, title, metadata_json from artifacts
      where project_id = ? and title like 'Auto Research:%'
      order by created_at desc limit 1
    `).get(handle.projectId) as { id: string; title: string; metadata_json: string } | undefined;

    expect(artifact?.id).toBeTruthy();
    expect(artifact?.title).toContain("test topic coverage");
  });

  it("streams outline events sequentially", async () => {
    const events: string[] = [];
    const result = await streamAutoResearchOutline({
      projectId: handle.projectId,
      topic: "streaming topic test",
      preset: "quick",
      smartMode: true
    }, (event) => events.push(event));

    expect(events[0]).toBe("outline_start");
    expect(events.filter((event) => event === "outline_node").length).toBe(result.outline.nodes.length);
    expect(events[events.length - 1]).toBe("outline_complete");
  });

  it("uses bounded external discovery for full autonomy and records candidates without ingesting them", async () => {
    const snowball = vi.spyOn(citationSnowball, "snowballCitations").mockResolvedValue({
      candidates: [{ sourceId: "s2:linked", sourceProvider: "semanticscholar", title: "Linked candidate", uri: "https://example.test/linked", direction: "backward", depth: 1, seedSourceId: "candidate:one", status: "candidate_not_ingested" }],
      attempts: [{ provider: "semanticscholar", seedSourceId: "candidate:one", direction: "backward", depth: 1, query: "backward citations", status: "succeeded", resultSourceIds: ["s2:linked"] }],
      limitations: ["Bounded fixture limitation."]
    });
    const discover = vi.spyOn(sourceDiscovery, "discoverSources").mockImplementation(async (input: any) => input.sourceMode === "web" ? {
      results: [{
        title: "External candidate",
        uri: "https://doi.org/10.1000/test",
        description: "Discovery metadata only",
        kind: "web",
        trustLabel: "web_secondary",
        sourceId: "semanticscholar",
        score: 0.9,
        dedupeKey: "candidate:one"
      }],
      diagnostics: {
        providers: [{ sourceId: "semanticscholar", sourceName: "Semantic Scholar", status: "succeeded", resultCount: 1 }],
        coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 1, selectedProviderCount: 1
      }
    } : {
      results: [],
      diagnostics: {
        providers: [{ sourceId: "fake-academic", sourceName: "Fake Academic", status: "failed", resultCount: 0, error: "HTTP 503" }],
        coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 0, selectedProviderCount: 1
      }
    });

    const started = await startAutoResearchRun({
      projectId: handle.projectId,
      topic: "external discovery topic",
      preset: "quick",
      smartMode: true,
      autonomyLevel: "full",
      includeNodeIds: ["core_scope"], excludeNodeIds: [], customNodes: [], nodeOrder: [],
      advanced: { depth: 1, breadth: 2, coverageThreshold: 0.99, sourceMode: "mixed" }
    });

    for (let tries = 0; tries < 60 && getAgentRun(started.run.run.id).run.status !== "completed"; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    const finalState = getAgentRun(started.run.run.id);
    const budget = finalState.run.budgetJson as Record<string, any>;
    expect(finalState.run.status).toBe("completed");
    expect(discover).toHaveBeenCalledTimes(3);
    expect(discover.mock.calls.map((call) => (call[0] as { sourceMode: string }).sourceMode)).toEqual(["web", "academic", "academic"]);
    expect((discover.mock.calls[2][0] as { query: string }).query).toMatch(/evidence gaps primary sources alternative terminology/);
    expect(budget.coverageLedger.attempts).toHaveLength(4);
    expect(snowball).toHaveBeenCalledTimes(1);
    expect(budget.coverageLedger.attempts.map((attempt: any) => attempt.status)).toEqual(["succeeded", "failed", "failed", "succeeded"]);
    expect(budget.externalDiscoveryCandidates[0]).toMatchObject({
      uri: "https://doi.org/10.1000/test",
      sourceProvider: "semanticscholar",
      sourceId: "candidate:one",
      status: "candidate_not_ingested"
    });
    expect(getDb().prepare("select count(*) as c from sources where project_id = ?").get(handle.projectId)).toMatchObject({ c: 0 });
    const report = getDb().prepare("select content from artifacts where project_id = ? and title like 'Auto Research:%' order by created_at desc limit 1").get(handle.projectId) as { content: string };
    expect(report.content).toMatch(/External discovery candidates \(not ingested/);
    expect(report.content).toMatch(/semanticscholar \| searched/);
    expect(report.content).toMatch(/Citation snowball limitation: Bounded fixture limitation/);
    expect(report.content).not.toMatch(/source `candidate:one`/);
  });

  it("acquires real remote content, ingests it, and re-retrieves passage-backed findings", async () => {
    handle.db.prepare("update projects set egress_mode = 'allow_configured_providers' where id = ?").run(handle.projectId);
    vi.spyOn(citationSnowball, "snowballCitations").mockResolvedValue({ candidates: [], attempts: [], limitations: [] });
    vi.spyOn(sourceDiscovery, "discoverSources").mockImplementation(async (input: any) => input.sourceMode === "web" ? {
      results: [{ title: "Fetched evidence article", uri: "https://evidence.example/article", description: "ABSTRACT_SNIPPET_MUST_NOT_BE_INGESTED", kind: "web", trustLabel: "web_secondary", sourceId: "web-index", score: 0.9, dedupeKey: "candidate:fetched" }],
      diagnostics: { providers: [{ sourceId: "web-index", sourceName: "Web Index", status: "succeeded", resultCount: 1 }], coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 1, selectedProviderCount: 1 }
    } : {
      results: [], diagnostics: { providers: [{ sourceId: "academic-index", sourceName: "Academic Index", status: "empty", resultCount: 0 }], coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 0, selectedProviderCount: 1 }
    });
    vi.spyOn(remoteNetworkPolicy, "lookup").mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const fullText = Array.from({ length: 120 }, (_, index) =>
      `Acquired zephyrium evidence core concepts finding ${index} reports measured outcomes from the full study text.`
    ).join(" ");
    vi.spyOn(remoteNetworkPolicy, "fetch").mockImplementation(async (url) =>
      url.endsWith("/robots.txt")
        ? new Response("User-agent: *\nDisallow:", { status: 200, headers: { "content-type": "text/plain" } })
        : new Response(`<html><head><title>Fetched evidence article</title></head><body><main>${fullText}</main></body></html>`, { status: 200, headers: { "content-type": "text/html" } })
    );

    const started = await startAutoResearchRun({
      projectId: handle.projectId,
      topic: "acquired zephyrium evidence",
      preset: "quick",
      smartMode: true,
      autonomyLevel: "full",
      includeNodeIds: ["core_scope"], excludeNodeIds: [], customNodes: [], nodeOrder: [],
      advanced: { depth: 1, breadth: 1, coverageThreshold: 0.99, sourceMode: "mixed" }
    });
    for (let tries = 0; tries < 80 && getAgentRun(started.run.run.id).run.status !== "completed"; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    const finalState = getAgentRun(started.run.run.id);
    const budget = finalState.run.budgetJson as Record<string, any>;
    expect(finalState.run.status).toBe("completed");
    expect(budget.externalAcquisitionAttempts).toMatchObject([{
      status: "ingested",
      sourceProvider: "web-index",
      sourceId: expect.stringMatching(/^src_/),
      documentId: expect.stringMatching(/^doc_/),
      evidenceNormalization: expect.objectContaining({ contentState: "full_text" })
    }]);
    const passageText = handle.db.prepare("select group_concat(content, ' ') as text from passages where project_id = ?").get(handle.projectId) as { text: string };
    expect(passageText.text).toContain("Acquired zephyrium evidence core concepts");
    expect(passageText.text).not.toContain("ABSTRACT_SNIPPET_MUST_NOT_BE_INGESTED");
    const report = handle.db.prepare("select content from artifacts where project_id = ? and title like 'Auto Research:%' order by created_at desc limit 1").get(handle.projectId) as { content: string };
    expect(report.content).toMatch(/Newly acquired and ingested evidence excerpts/);
    expect(report.content).toMatch(/Fetched evidence article/);
    expect(report.content).not.toMatch(/ABSTRACT_SNIPPET_MUST_NOT_BE_INGESTED/);
  });

  it("keeps acquisition failures as candidate-only metadata and continues durably", async () => {
    const retrieve = vi.fn();
    const result = await acquireAutoResearchEvidence({
      projectId: handle.projectId,
      gaps: [{ nodeId: "gap", label: "Gap" }],
      candidates: [{ queryFamilyId: "gap", sourceId: "candidate:failed", sourceProvider: "provider-a", title: "Candidate", uri: "https://example.test/fail", status: "candidate_not_ingested" }],
      maximumAttempts: 1,
      ingest: async () => { throw new Error("Remote source returned HTTP 503"); },
      retrieve,
      onProgress: () => undefined
    });
    expect(result.attempts).toMatchObject([{ status: "failed", sourceId: null, documentId: null }]);
    expect(result.evidenceByFamily).toEqual({});
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("excludes retracted acquisitions from evidence and marks them for manual review", async () => {
    const retrieve = vi.fn();
    const result = await acquireAutoResearchEvidence({
      projectId: handle.projectId,
      gaps: [{ nodeId: "gap", label: "Gap" }],
      candidates: [{ queryFamilyId: "gap", sourceId: "candidate:retracted", sourceProvider: "provider-a", title: "Retracted candidate", uri: "https://example.test/retracted", status: "candidate_not_ingested" }],
      maximumAttempts: 1,
      ingest: async () => ({
        document: { id: "doc_retracted", projectId: handle.projectId, sourceId: "src_retracted", title: "Retracted", kind: "web", extractionMethod: "html", wordCount: 900, qualityScore: 1, rawPath: null, createdAt: new Date().toISOString() },
        source: { id: "src_retracted", projectId: handle.projectId, kind: "web", title: "Retracted", uri: "https://example.test/retracted", canonicalUrl: "https://example.test/retracted", hash: "hash", trustLabel: "unverified_claim", status: "ready", summary: null, metadata: { sourceAppraisal: { retractionStatus: "retracted", usability: "exclude_by_default" }, evidenceNormalization: { contentState: "full_text", units: [] } }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
      }),
      retrieve,
      onProgress: () => undefined
    });
    expect(result.attempts).toMatchObject([{ status: "manual_review", sourceId: "src_retracted", appraisal: { retractionStatus: "retracted", usability: "exclude_by_default" } }]);
    expect(result.evidenceByFamily).toEqual({});
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("bounds acquisition attempts while preferring source diversity across gap families", async () => {
    const attemptedProviders: string[] = [];
    const result = await acquireAutoResearchEvidence({
      projectId: handle.projectId,
      gaps: [{ nodeId: "a", label: "A" }, { nodeId: "b", label: "B" }, { nodeId: "c", label: "C" }],
      candidates: [
        { queryFamilyId: "a", sourceId: "a1", sourceProvider: "provider-a", title: "A1", uri: "https://example.test/a1" },
        { queryFamilyId: "b", sourceId: "b1", sourceProvider: "provider-a", title: "B1", uri: "https://example.test/b1" },
        { queryFamilyId: "b", sourceId: "b2", sourceProvider: "provider-b", title: "B2", uri: "https://example.test/b2" },
        { queryFamilyId: "c", sourceId: "c1", sourceProvider: "provider-c", title: "C1", uri: "https://example.test/c1" }
      ],
      maximumAttempts: 2,
      ingest: async (input: any) => {
        attemptedProviders.push(String(input.metadata.candidateSourceProvider));
        const suffix = attemptedProviders.length;
        return {
          document: { id: `doc_${suffix}`, projectId: handle.projectId, sourceId: `src_${suffix}`, title: "Full", kind: "web", extractionMethod: "html", wordCount: 700, qualityScore: 1, rawPath: null, createdAt: new Date().toISOString() },
          source: { id: `src_${suffix}`, projectId: handle.projectId, kind: "web", title: "Full", uri: input.uri, canonicalUrl: input.uri, hash: `hash_${suffix}`, trustLabel: "web_secondary", status: "ready", summary: null, metadata: { sourceAppraisal: { retractionStatus: "not_checked", usability: "review_required" }, evidenceNormalization: { contentState: "full_text", units: [{}] } }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
        };
      },
      retrieve: async () => [],
      onProgress: () => undefined
    });
    expect(result.attempts).toHaveLength(2);
    expect(attemptedProviders).toEqual(["provider-a", "provider-b"]);
  });

  it("spends a small provider-attempt budget on distinct gap families and leaves the rest unsearched", async () => {
    const discover = vi.spyOn(sourceDiscovery, "discoverSources").mockResolvedValue({
      results: [],
      diagnostics: { providers: [{ sourceId: "empty-web", sourceName: "Empty Web", status: "empty", resultCount: 0 }], coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 0, selectedProviderCount: 1 }
    });
    const ledger = createCoverageLedger({
      declaredSourceUniverses: [],
      queryFamilies: ["a", "b", "c"].map((id) => ({ id, label: id.toUpperCase() })),
      maximumAttempts: 2
    });
    const result = await discoverAutoResearchCandidates({
      projectId: handle.projectId,
      topic: "budgeted topic",
      gaps: ["a", "b", "c"].map((nodeId) => ({ nodeId, label: `Gap ${nodeId}` })),
      breadth: 3,
      maxProviderCalls: 2,
      ledger,
      onProgress: () => undefined
    });
    expect(discover).toHaveBeenCalledTimes(2);
    expect(discover.mock.calls.map((call) => (call[0] as { query: string }).query)).toEqual([
      "budgeted topic Gap a", "budgeted topic Gap b"
    ]);
    expect(result.ledger.assessment.gaps.unsearchedQueryFamilyIds).toEqual(["c"]);
    expect(result.ledger.assessment.decision).toEqual({ action: "stop", reasons: ["budget_exhausted"] });
    expect(result.ledger.assessment.saturation).toMatchObject({ applicable: false, saturated: false });
  });

  it("covers every affordable gap with web and academic classes before refining", async () => {
    const discover = vi.spyOn(sourceDiscovery, "discoverSources").mockImplementation(async (input: any) => ({
      results: [{ title: `${input.sourceMode}:${input.query}`, uri: `https://example.test/${input.sourceMode}/${encodeURIComponent(input.query)}`, description: "candidate", kind: "web", trustLabel: "web_secondary", sourceId: `${input.sourceMode}-provider`, score: 0.8 }],
      diagnostics: { providers: [{ sourceId: `${input.sourceMode}-provider`, sourceName: input.sourceMode, status: "succeeded", resultCount: 1 }], coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 1, selectedProviderCount: 1 }
    }));
    const ledger = createCoverageLedger({
      declaredSourceUniverses: [],
      queryFamilies: ["a", "b"].map((id) => ({ id, label: id.toUpperCase() })),
      maximumAttempts: 4
    });
    const result = await discoverAutoResearchCandidates({
      projectId: handle.projectId,
      topic: "two-class topic",
      gaps: ["a", "b"].map((nodeId) => ({ nodeId, label: `Gap ${nodeId}` })),
      breadth: 2,
      maxProviderCalls: 4,
      ledger,
      onProgress: () => undefined
    });
    expect(discover).toHaveBeenCalledTimes(4);
    expect(discover.mock.calls.map((call) => (call[0] as { sourceMode: string }).sourceMode)).toEqual(["web", "web", "academic", "academic"]);
    expect(discover.mock.calls.slice(2).map((call) => (call[0] as { perProviderLimit?: number }).perProviderLimit)).toEqual([10, 10]);
    expect(result.ledger.assessment.queryFamilies.every((family) => family.attemptCount === 2)).toBe(true);
    expect(result.candidates.every((candidate) => candidate.status === "candidate_not_ingested")).toBe(true);
  });

  it("records an atomic provider batch overrun and schedules no later query", async () => {
    const discover = vi.spyOn(sourceDiscovery, "discoverSources").mockResolvedValue({
      results: [],
      diagnostics: {
        providers: ["one", "two", "three"].map((sourceId) => ({ sourceId, sourceName: sourceId, status: "empty" as const, resultCount: 0 })),
        coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 0, selectedProviderCount: 3
      }
    });
    const ledger = createCoverageLedger({ declaredSourceUniverses: [], queryFamilies: [{ id: "a" }, { id: "b" }], maximumAttempts: 2 });
    const result = await discoverAutoResearchCandidates({
      projectId: handle.projectId,
      topic: "atomic budget",
      gaps: [{ nodeId: "a", label: "A" }, { nodeId: "b", label: "B" }],
      breadth: 2,
      maxProviderCalls: 2,
      ledger,
      onProgress: () => undefined
    });
    expect(discover).toHaveBeenCalledTimes(1);
    expect(result.ledger.attempts).toHaveLength(3);
    expect(result.atomicBatchOverrunCount).toBe(1);
    expect(result.ledger.assessment.gaps.unsearchedQueryFamilyIds).toEqual(["b"]);
    const honesty = buildCoverageHonestySection({ localHits: 0, linkedBranches: 0, skippedBranches: 0, gapBranches: 2, gapFillBranches: 2, coverageLedger: result.ledger }).join("\n");
    expect(honesty).toMatch(/Provider-attempt budget: 2; atomic batch overrun: 1/);
  });

  it("does not call external discovery before approval for non-full autonomy", async () => {
    const snowball = vi.spyOn(citationSnowball, "snowballCitations");
    const discover = vi.spyOn(sourceDiscovery, "discoverSources").mockResolvedValue({ results: [], diagnostics: { providers: [], coverageGaps: [], redundantRecordCount: 0, uniqueProviderCount: 0, selectedProviderCount: 0 } });
    const started = await startAutoResearchRun({
      projectId: handle.projectId,
      topic: "approval-gated discovery",
      preset: "quick",
      smartMode: true,
      autonomyLevel: "guided",
      includeNodeIds: [], excludeNodeIds: [], customNodes: [], nodeOrder: [],
      advanced: { depth: 1, breadth: 2, coverageThreshold: 0.99, sourceMode: "mixed" }
    });

    for (let tries = 0; tries < 40 && getAgentRun(started.run.run.id).run.status === "running"; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    const finalState = getAgentRun(started.run.run.id);
    const budget = finalState.run.budgetJson as Record<string, any>;
    expect(finalState.run.status).toBe("paused");
    expect(discover).not.toHaveBeenCalled();
    expect(snowball).not.toHaveBeenCalled();
    expect(budget.externalDiscoveryPlan.status).toBe("proposed_not_attempted");
    expect(budget.externalDiscoveryPlan.budgetUnit).toBe("provider_attempt");
    expect(budget.coverageLedger.assessment.gaps.unsearchedQueryFamilyIds.length).toBeGreaterThan(0);
  });

  it("renders failed and inaccessible external attempts without claiming completeness", () => {
    const lines = buildCoverageHonestySection({
      localHits: 0, linkedBranches: 0, skippedBranches: 0, gapBranches: 1, gapFillBranches: 1,
      coverageLedger: {
        version: 1,
        definition: { declaredSourceUniverses: [], queryFamilies: [{ id: "gap", label: "Gap branch" }] },
        attempts: [],
        assessment: {
          sourceUniverses: [],
          queryFamilies: [{ queryFamilyId: "gap", label: "Gap branch", state: "mixed", attemptCount: 2, successfulAttemptCount: 0, failedAttemptCount: 1, inaccessibleAttemptCount: 1, lastAttemptAt: null }],
          citationSnowball: { required: false, attemptCount: 0, successfulAttemptCount: 0, backwardAttemptCount: 0, forwardAttemptCount: 0, maximumDepth: 0, expandedCitationCount: 0, missingDirections: ["backward", "forward"] },
          gaps: { unsearchedSourceIds: [], failedSourceIds: [], inaccessibleSourceIds: [], failedAttemptIds: ["failed"], inaccessibleAttemptIds: ["blocked"], unsearchedQueryFamilyIds: ["other"], failedQueryFamilyIds: ["gap"], inaccessibleQueryFamilyIds: ["gap"] },
          saturation: { applicable: false, saturated: false, recentAttemptIds: [], recentNewUniqueResultCount: 0, observedResultCount: 0 },
          estimatedRecall: null,
          estimatedRecallBasis: null,
          decision: { action: "continue", reasons: ["continue"] }
        }
      }
    });
    const report = lines.join("\n");
    expect(report).toMatch(/failed: 1; inaccessible: 1; unsearched query families: 1/);
    expect(report).toMatch(/Stopping reason: continue/);
    expect(report).toMatch(/no completeness or recall claim/);
  });
});

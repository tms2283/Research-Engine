import { describe, expect, it } from "vitest";
import { bioAsqDatasetDigest, entityFocusedPubMedQuery, evaluateBioAsqRetrieval, fuseBioAsqCandidateLists, runScholarBioAsqRetrievalSample, type BioAsqDataset } from "./bioAsqRetrievalBenchmark";

const dataset: BioAsqDataset = {
  questions: [
    { id: "q1", body: "Which documents matter?", documents: ["http://www.ncbi.nlm.nih.gov/pubmed/11", "https://pubmed.ncbi.nlm.nih.gov/22/"] },
    { id: "q2", body: "Is the second result relevant?", documents: ["pmid:33"] }
  ]
};

describe("BioASQ retrieval benchmark", () => {
  it("computes deterministic Recall@10 and official-style AP@10 from captured runs", () => {
    const datasetDigest = bioAsqDatasetDigest(dataset);
    const report = evaluateBioAsqRetrieval(dataset, [
      { questionId: "q1", retrievedDocuments: ["11", "99", "22"], systemId: "scholar", runId: "r1", provenanceLocator: "urn:test:r1", datasetDigest },
      { questionId: "q2", retrievedDocuments: ["99", "33"], systemId: "scholar", runId: "r2", provenanceLocator: "urn:test:r2", datasetDigest }
    ]);
    expect(report).toMatchObject({
      systemId: "scholar",
      macroRecallAt10: 1,
      missingRuns: 0,
      debt: []
    });
    expect(report.meanAveragePrecisionAt10).toBeCloseTo((5 / 6 + 1 / 2) / 2, 14);
    expect(report.receipt).toMatch(/^sha256:/);
  });

  it("retains missing runs as zero performance rather than silently dropping them", () => {
    const report = evaluateBioAsqRetrieval(dataset, [{
      questionId: "q1", retrievedDocuments: ["11"], systemId: "scholar", runId: "r1",
      provenanceLocator: "urn:test:r1", datasetDigest: bioAsqDatasetDigest(dataset)
    }]);
    expect(report.missingRuns).toBe(1);
    expect(report.macroRecallAt10).toBe(0.25);
    expect(report.debt).toContain("missing_question_runs");
  });

  it("rejects dataset substitution, duplicate records, excess results, and mixed systems", () => {
    const base = { questionId: "q1", retrievedDocuments: ["11"], systemId: "scholar", runId: "r1", provenanceLocator: "urn:test:r1", datasetDigest: bioAsqDatasetDigest(dataset) };
    expect(() => evaluateBioAsqRetrieval(dataset, [{ ...base, datasetDigest: "sha256:wrong" }])).toThrow(/dataset digest/i);
    expect(() => evaluateBioAsqRetrieval(dataset, [base, { ...base, runId: "r2" }])).toThrow(/duplicate run/i);
    expect(() => evaluateBioAsqRetrieval(dataset, [{ ...base, retrievedDocuments: Array.from({ length: 11 }, (_, i) => String(100 + i)) }])).toThrow(/at most 10/i);
    expect(() => evaluateBioAsqRetrieval(dataset, [base, { ...base, questionId: "q2", systemId: "other", runId: "r2" }])).toThrow(/one systemId/i);
  });

  it("fuses independent provider ranks deterministically without inspecting gold answers", () => {
    const fused = fuseBioAsqCandidateLists([
      {
        provider: "pubmed",
        queryVariantIndex: 0,
        results: ["11", "22", "33"].map((pmid) => ({ pmid })) as never
      },
      {
        provider: "europepmc",
        queryVariantIndex: 0,
        results: ["33", "44", "11"].map((pmid) => ({ pmid })) as never
      }
    ], 3);

    expect(fused.map((candidate) => candidate.documentId)).toEqual(["pmid:11", "pmid:33", "pmid:22"]);
    expect(fused[0]).toMatchObject({ providers: ["europepmc", "pubmed"], appearances: 2 });
    expect(fused[0].reciprocalRankScore).toBeGreaterThan(fused[2].reciprocalRankScore);
  });

  it("adds a transparent BM25 ranking channel over the provider candidate pool", () => {
    const fused = fuseBioAsqCandidateLists([{
      provider: "pubmed",
      queryVariantIndex: 0,
      results: [
        { pmid: "11", title: "General biomedical overview", description: "Broad clinical metadata" },
        { pmid: "22", title: "Another general result", description: "Broad clinical metadata" },
        { pmid: "33", title: "Qsymia phentermine topiramate therapy", description: "Qsymia medication evidence" }
      ] as never
    }], 3, "Qsymia medications");

    expect(fused[0]).toMatchObject({ documentId: "pmid:33", lexicalRank: 1 });
    expect(fused[1].lexicalRank).toBeNull();
  });

  it("adapts Scholar's bounded biomedical discovery contract without oracle leakage", async () => {
    const calls: Array<{ query: string; limit: number; sourceIds: string[] | undefined; perProviderLimit: number | undefined }> = [];
    const discovery = async (query: string, limit: number, options?: { sourceIds?: string[]; perProviderLimit?: number }) => {
      calls.push({ query, limit, sourceIds: options?.sourceIds, perProviderLimit: options?.perProviderLimit });
      const provider = options?.sourceIds?.[0];
      return {
        results: query.includes("documents matter") || query.includes("Which documents matter")
          ? provider === "europepmc"
            ? [{ pmid: "22" }, { pmid: "11" }]
            : [{ pmid: "11" }, { uri: "https://example.org/not-pubmed" }]
          : [{ pmid: "33" }],
        diagnostics: {
        providers: [{ sourceId: provider ?? "unknown", sourceName: provider ?? "Unknown", status: "succeeded" as const, resultCount: 1 }],
        coverageGaps: [],
        uniqueProviderCount: 1,
        redundantRecordCount: 0,
        selectedProviderCount: 1
        }
      };
    };
    const sample = await runScholarBioAsqRetrievalSample(dataset, {
      maxQuestions: 2,
      capturedAt: "2026-08-13T12:00:00.000Z",
      providers: ["pubmed", "europepmc"],
      candidateLimitPerAttempt: 50,
      discovery: discovery as never
    });
    expect(calls).toHaveLength(4);
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceIds: ["pubmed"], limit: 50, perProviderLimit: 50 }),
      expect.objectContaining({ sourceIds: ["europepmc"], limit: 50, perProviderLimit: 50 })
    ]));
    expect(sample.runs.map((run) => run.retrievedDocuments)).toEqual([["pmid:11", "pmid:22"], ["pmid:33"]]);
    expect(sample.report).toMatchObject({ systemId: "scholar_biomedical_fusion_v1", macroRecallAt10: 1 });
    expect(sample.providerDiagnostics).toHaveLength(2);
    expect(entityFocusedPubMedQuery("function lncRNA")).toBe("lncRNA");
    expect(entityFocusedPubMedQuery("Which 2 medications are included in the Qsymia pill?")).toContain("Qsymia");
    expect(entityFocusedPubMedQuery("Which 2 medications are included in the Qsymia pill?")).toContain("pill");
    expect(sample.searchProtocol).toMatchObject({
      providers: ["pubmed", "europepmc"],
      candidateLimitPerAttempt: 50,
      fusion: {
        method: "hybrid_bm25_rrf",
        reciprocalRankConstant: 60,
        queryVariantAggregation: "best_rank_per_provider"
      }
    });
  });

  it("retries one transient provider failure and retains both attempts in diagnostics", async () => {
    let callCount = 0;
    const discovery = async () => {
      callCount += 1;
      const succeeded = callCount === 2;
      return {
        results: succeeded ? [{ pmid: "11", title: "Recovered result", description: "Recovered" }] : [],
        diagnostics: {
          providers: [{
            sourceId: "pubmed",
            sourceName: "PubMed",
            status: (succeeded ? "succeeded" : "rate_limited") as "succeeded" | "rate_limited",
            resultCount: succeeded ? 1 : 0
          }],
          coverageGaps: succeeded ? [] : [{ kind: "provider_rate_limited", label: "Rate limited", detail: "Retry." }],
          uniqueProviderCount: succeeded ? 1 : 0,
          redundantRecordCount: 0,
          selectedProviderCount: 1
        }
      };
    };

    const sample = await runScholarBioAsqRetrievalSample({ questions: [dataset.questions[0]] }, {
      maxQuestions: 1,
      providers: ["pubmed"],
      candidateLimitPerAttempt: 10,
      retryDelayMs: 0,
      capturedAt: "2026-08-13T12:00:00.000Z",
      discovery: discovery as never
    });

    expect(callCount).toBe(2);
    expect(sample.runs[0].retrievedDocuments).toEqual(["pmid:11"]);
    expect(sample.providerDiagnostics[0].attempts.map((attempt) => ({ retryIndex: attempt.retryIndex, status: attempt.diagnostics.providers[0].status }))).toEqual([
      { retryIndex: 0, status: "rate_limited" },
      { retryIndex: 1, status: "succeeded" }
    ]);
    expect(sample.searchProtocol.maxTransientRetries).toBe(1);
  });
});

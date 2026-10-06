import { describe, expect, it } from "vitest";
import { resolveStudyIdentities, type StudyRecord } from "./studyIdentity";

const trial = (overrides: Partial<StudyRecord>): StudyRecord => ({
  id: "record",
  kind: "publication",
  title: "A randomized trial of sleep therapy",
  authors: ["Jane Smith", "Alex Doe"],
  year: 2024,
  sampleSize: 120,
  intervention: "Cognitive behavioral sleep therapy",
  ...overrides
});

describe("study-level identity resolution", () => {
  it("normalizes exact DOI, PMID, arXiv, registry, and dataset identifiers into deterministic high-precision links", () => {
    const records = [
      trial({ id: "publication", identifiers: { doi: "https://doi.org/10.1000/ABC.1", pmid: "PMID: 12345" } }),
      trial({ id: "index-copy", identifiers: { doi: "doi:10.1000/abc.1", pmid: "12345" } }),
      trial({ id: "preprint", kind: "preprint", title: "Preprint-only intervention", identifiers: { arxiv: "https://arxiv.org/abs/2608.01234v2" } }),
      trial({ id: "arxiv-copy", kind: "conference_abstract", title: "Preprint-only intervention", identifiers: { arxiv: "arXiv:2608.01234" } }),
      trial({ id: "registry", kind: "trial_registration", title: "Registry-only intervention", identifiers: { registryAccession: "nct01234567" } }),
      trial({ id: "registry-copy", kind: "protocol", title: "Registry-only intervention", identifiers: { registryAccession: "NCT01234567" } }),
      trial({ id: "data", kind: "dataset", title: "Dataset-only intervention", identifiers: { datasetId: "Zenodo:1234" } }),
      trial({ id: "data-copy", kind: "dataset", title: "Dataset-only intervention", identifiers: { datasetId: "zenodo:1234" } })
    ];

    const first = resolveStudyIdentities(records);
    const second = resolveStudyIdentities([...records].reverse());

    expect(first).toEqual(second);
    expect(first.clusters).toHaveLength(4);
    expect(first.edges.filter((edge) => edge.method === "exact_identifier").every((edge) => edge.decision === "merged" && edge.score === 1)).toBe(true);
    expect(first.receipt.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it("does not collapse similar titles or the same authors' distinct trials", () => {
    const result = resolveStudyIdentities([
      trial({ id: "a", title: "Sleep therapy for adults with insomnia", sampleSize: 120, intervention: "CBT-I" }),
      trial({ id: "b", title: "Sleep therapy for adolescents with insomnia", sampleSize: 55, intervention: "Melatonin" }),
      trial({ id: "c", title: "A randomized trial of sleep therapy", year: 2023, sampleSize: 40, intervention: "Light therapy" }),
      trial({ id: "d", title: "A randomized trial of sleep therapy", year: 2024, sampleSize: 120, intervention: "Cognitive behavioral sleep therapy" })
    ]);

    expect(result.clusters).toHaveLength(4);
    expect(result.edges.some((edge) => edge.decision === "unresolved" && edge.method === "scored_metadata")).toBe(true);
    expect(result.unresolved.some((debt) => debt.code === "unresolved_candidate")).toBe(true);
  });

  it("conservatively joins a preprint and journal publication only with high corroborated metadata", () => {
    const result = resolveStudyIdentities([
      trial({ id: "preprint", kind: "preprint", identifiers: { arxiv: "2608.01234" } }),
      trial({ id: "journal", kind: "publication", identifiers: { doi: "10.1000/sleep.1" } })
    ]);

    expect(result.clusters).toHaveLength(1);
    const link = result.edges.find((edge) => edge.method === "scored_metadata");
    expect(link).toMatchObject({ decision: "merged" });
    expect(link?.score).toBeGreaterThanOrEqual(0.9);
  });

  it("joins a protocol and primary report through a registry even when their publication DOIs differ", () => {
    const result = resolveStudyIdentities([
      trial({ id: "protocol", kind: "protocol", identifiers: { registryAccession: "NCT01234567", doi: "10.1000/protocol" } }),
      trial({ id: "primary", kind: "publication", identifiers: { registryAccession: "nct01234567", doi: "10.1000/primary" } })
    ]);

    expect(result.clusters).toHaveLength(1);
    expect(result.clusters[0].identifiers.doi).toEqual(["10.1000/primary", "10.1000/protocol"]);
  });

  it("propagates correction and retraction status only through a traceable linked study", () => {
    const result = resolveStudyIdentities([
      trial({ id: "primary", identifiers: { doi: "10.1000/main" } }),
      trial({ id: "retraction", kind: "retraction", title: "Retraction: sleep therapy", relatedIdentifiers: { doi: "10.1000/main" }, identifiers: { doi: "10.1000/retraction" } }),
      trial({ id: "correction", kind: "correction", title: "Correction: sleep therapy", relatedRecordIds: ["primary"], identifiers: { doi: "10.1000/correction" } })
    ]);

    expect(result.clusters).toHaveLength(1);
    expect(result.clusters[0].status).toEqual({ retracted: true, correctionRecordIds: ["correction"], retractionRecordIds: ["retraction"] });
    expect(result.clusters[0].inheritance).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromRecordId: "retraction", toRecordId: "primary", kind: "retraction" }),
      expect.objectContaining({ fromRecordId: "correction", toRecordId: "primary", kind: "correction" })
    ]));
  });

  it("blocks a would-be union with conflicting registry accessions and records structured debt", () => {
    const result = resolveStudyIdentities([
      trial({ id: "nct-a", identifiers: { registryAccession: "NCT00000001" } }),
      trial({ id: "nct-b", identifiers: { registryAccession: "NCT00000002" } })
    ]);

    expect(result.clusters).toHaveLength(2);
    expect(result.edges).toContainEqual(expect.objectContaining({ decision: "blocked", method: "scored_metadata" }));
    expect(result.unresolved).toContainEqual(expect.objectContaining({ code: "identifier_conflict", recordIds: ["nct-a", "nct-b"] }));
  });

  it("retains missing metadata and duplicate/cycle inputs as machine-readable debt without looping", () => {
    const result = resolveStudyIdentities([
      { id: "a", kind: "publication", relatedRecordIds: ["b"] },
      { id: "b", kind: "follow_up", relatedRecordIds: ["a"] },
      { id: "a", kind: "publication", title: "duplicate should be ignored" }
    ]);

    expect(result.clusters).toHaveLength(1);
    expect(result.clusters[0].recordIds).toEqual(["a", "b"]);
    expect(result.unresolved.map((debt) => debt.code)).toEqual(expect.arrayContaining(["duplicate_record_id", "missing_title", "missing_authors", "missing_year", "missing_identifiers"]));
  });

  it("bounds pair comparisons and rejects batches over 5,000 records", () => {
    const small = resolveStudyIdentities([
      trial({ id: "1" }), trial({ id: "2" }), trial({ id: "3" })
    ], { maxPairComparisons: 1 });
    expect(small.receipt.comparedPairCount).toBe(1);
    expect(small.unresolved).toContainEqual(expect.objectContaining({ code: "pair_comparison_cap_reached" }));
    expect(() => resolveStudyIdentities(Array.from({ length: 5001 }, (_, index) => trial({ id: String(index) })))).toThrow(/at most 5000/i);
  });
});

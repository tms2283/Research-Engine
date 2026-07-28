import { describe, expect, it } from "vitest";
import type { ClaimRecord, CitationRecord, DocumentRecord, Passage, Source } from "../shared/types";
import { buildClaimCards, buildConceptCards, buildCoverageCard, buildPassageCards, buildSourceCard } from "./researchCards";

function source(overrides: Partial<Source> = {}): Source {
  return {
    id: "src_1",
    projectId: "prj_1",
    kind: "text",
    title: "Evidence Standards for Research",
    uri: "https://doi.org/10.1000/evidence",
    canonicalUrl: null,
    hash: "h1",
    trustLabel: "primary_source",
    status: "ready",
    summary: "A source about evidence standards.",
    metadata: { dedupeKey: "doi:10.1000/evidence", discoverySourceName: "Crossref" },
    createdAt: "2026-05-05T00:00:00.000Z",
    updatedAt: "2026-05-05T00:00:00.000Z",
    ...overrides
  };
}

function document(overrides: Partial<DocumentRecord> = {}): DocumentRecord {
  return {
    id: "doc_1",
    projectId: "prj_1",
    sourceId: "src_1",
    title: "Evidence Standards for Research",
    kind: "text",
    extractionMethod: "provided_text",
    wordCount: 120,
    qualityScore: 0.9,
    rawPath: null,
    createdAt: "2026-05-05T00:00:00.000Z",
    ...overrides
  };
}

function passage(overrides: Partial<Passage> = {}): Passage {
  return {
    id: "pas_1",
    projectId: "prj_1",
    sourceId: "src_1",
    documentId: "doc_1",
    sectionId: null,
    ordinal: 0,
    heading: "Overview",
    content: "Evidence standards require relevant citations, source diversity, and clear uncertainty.",
    charStart: 0,
    charEnd: 82,
    tokenEstimate: 18,
    ...overrides
  };
}

function claim(overrides: Partial<ClaimRecord> = {}): ClaimRecord {
  return {
    id: "clm_1",
    projectId: "prj_1",
    artifactId: "art_1",
    sourceId: "src_1",
    claimText: "Evidence standards require source diversity.",
    supportStatus: "supported",
    trustLabel: "model_inference",
    confidence: 0.82,
    metadataJson: {},
    createdAt: "2026-05-05T00:00:00.000Z",
    updatedAt: "2026-05-05T00:00:00.000Z",
    ...overrides
  };
}

function citation(overrides: Partial<CitationRecord> = {}): CitationRecord {
  return {
    id: "cit_1",
    projectId: "prj_1",
    claimId: "clm_1",
    sourceId: "src_1",
    passageId: "pas_1",
    selectionId: null,
    artifactId: "art_1",
    citationText: "Evidence standards require relevant citations.",
    metadataJson: {},
    createdAt: "2026-05-05T00:00:00.000Z",
    ...overrides
  };
}

describe("research cards", () => {
  it("builds a compact source card with identifiers, keywords, and citation handles", () => {
    const card = buildSourceCard(source(), [document()], [passage()]);

    expect(card).toMatchObject({
      sourceId: "src_1",
      title: "Evidence Standards for Research",
      kind: "text",
      trustLabel: "primary_source",
      wordCount: 120,
      passageCount: 1,
      tokenEstimate: 18,
      citationHandle: "S-src_1"
    });
    expect(card.identifiers).toEqual({ doi: "10.1000/evidence" });
    expect(card.keywords).toContain("evidence");
    expect(card.keywords).toContain("standards");
    expect(card.warnings).toEqual([]);
  });

  it("marks metadata-only or empty sources so generation does not treat them as fetched content", () => {
    const card = buildSourceCard(source({ status: "ready" }), [document({ wordCount: 0 })], []);

    expect(card.wordCount).toBe(0);
    expect(card.passageCount).toBe(0);
    expect(card.warnings).toContain("metadata_only");
  });

  it("carries text-quality ingestion warnings into source cards", () => {
    const card = buildSourceCard(source({
      metadata: {
        textQualityWarnings: ["contains_replacement_characters"],
        textRepairApplied: false
      }
    }), [document()], [passage()]);

    expect(card.warnings).toContain("text_quality_issue");
    expect(card.providerProvenance).toMatchObject({
      textQualityWarnings: ["contains_replacement_characters"],
      textRepairApplied: false
    });
  });

  it("builds a project coverage card with distributions and gaps", () => {
    const primary = buildSourceCard(source(), [document()], [passage()]);
    const weak = buildSourceCard(source({
      id: "src_2",
      kind: "web",
      title: "Short Web Summary",
      uri: "https://example.test/summary",
      trustLabel: "web_secondary"
    }), [document({ id: "doc_2", projectId: "prj_1", sourceId: "src_2", kind: "web", extractionMethod: "standard", wordCount: 40, qualityScore: 0.8, rawPath: null, createdAt: "2026-05-05T00:00:00.000Z" })], [passage({
      id: "pas_2",
      sourceId: "src_2",
      documentId: "doc_2",
      content: "A short summary repeats the same claim.",
      tokenEstimate: 9
    })]);

    const coverage = buildCoverageCard("prj_1", [primary, weak]);

    expect(coverage).toMatchObject({
      projectId: "prj_1",
      sourceCount: 2,
      readySourceCount: 2,
      passageCount: 2,
      tokenEstimate: 27
    });
    expect(coverage.kindDistribution).toEqual({ text: 1, web: 1 });
    expect(coverage.trustDistribution).toEqual({ primary_source: 1, web_secondary: 1 });
    expect(coverage.coverageGaps.map((gap) => gap.kind)).toEqual(["low_source_count"]);
  });

  it("builds compact passage cards with citation handles and source refs", () => {
    const cards = buildPassageCards([passage()], [source()]);

    expect(cards).toEqual([
      expect.objectContaining({
        cardVersion: 1,
        passageId: "pas_1",
        sourceId: "src_1",
        citationHandle: "S-src_1:P1",
        tokenEstimate: 18,
        keywords: expect.arrayContaining(["evidence", "standards"])
      })
    ]);
  });

  it("builds claim cards that preserve support status and cited evidence refs", () => {
    const cards = buildClaimCards([claim()], [citation()]);

    expect(cards).toEqual([
      expect.objectContaining({
        cardVersion: 1,
        claimId: "clm_1",
        supportStatus: "supported",
        confidence: 0.82,
        sourceRefs: ["src_1"],
        passageRefs: ["pas_1"],
        citationRefs: ["cit_1"]
      })
    ]);
  });

  it("builds concept cards from repeated source and passage keywords", () => {
    const sourceCards = [
      buildSourceCard(source(), [document()], [passage()]),
      buildSourceCard(source({ id: "src_2", title: "Citation Graphs" }), [document({ id: "doc_2", projectId: "prj_1", sourceId: "src_2", title: "Citation Graphs", kind: "text", extractionMethod: "standard", wordCount: 100, qualityScore: 0.9, rawPath: null, createdAt: "2026-05-05T00:00:00.000Z" })], [passage({
        id: "pas_2",
        sourceId: "src_2",
        documentId: "doc_2",
        content: "Citation graphs connect evidence standards to source diversity.",
        tokenEstimate: 12
      })])
    ];
    const passageCards = buildPassageCards([passage(), passage({
      id: "pas_2",
      projectId: "prj_1",
      sourceId: "src_2",
      documentId: "doc_2",
      content: "Citation graphs connect evidence standards to source diversity.",
      tokenEstimate: 12
    })], [source(), source({ id: "src_2", title: "Citation Graphs" })]);

    const concepts = buildConceptCards(sourceCards, passageCards);

    expect(concepts[0]).toMatchObject({
      cardVersion: 1,
      label: "evidence",
      sourceRefs: expect.arrayContaining(["src_1", "src_2"]),
      passageRefs: expect.arrayContaining(["pas_1", "pas_2"])
    });
    expect(concepts.map((concept) => concept.label)).toContain("citation");
  });
});

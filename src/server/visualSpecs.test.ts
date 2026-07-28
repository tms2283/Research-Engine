import { describe, expect, it } from "vitest";
import type { ClaimCard, ConceptCard, CoverageCard, SourceCard } from "./researchCards";
import { buildClaimEvidenceMatrixVisualSpec, buildConceptMapVisualSpec, buildLearningPathVisualSpec, buildSourceComparisonVisualSpec, buildSourceCoverageVisualSpec, buildSourceTimelineVisualSpec, listVisualSpecDefinitions } from "./visualSpecs";

function sourceCard(overrides: Partial<SourceCard> = {}): SourceCard {
  return {
    cardVersion: 1,
    sourceId: "src_1",
    title: "Evidence Standards",
    kind: "text",
    uri: "https://doi.org/10.1000/evidence",
    trustLabel: "primary_source",
    status: "ready",
    citationHandle: "S-src_1",
    wordCount: 120,
    passageCount: 2,
    tokenEstimate: 40,
    keywords: ["evidence", "standards"],
    identifiers: { doi: "10.1000/evidence" },
    providerProvenance: { discoverySourceName: "Crossref" },
    passageIds: ["pas_1", "pas_2"],
    warnings: [],
    updatedAt: "2026-05-05T00:00:00.000Z",
    ...overrides
  };
}

function coverageCard(overrides: Partial<CoverageCard> = {}): CoverageCard {
  return {
    cardVersion: 1,
    projectId: "prj_1",
    sourceCount: 2,
    readySourceCount: 1,
    passageCount: 2,
    tokenEstimate: 40,
    kindDistribution: { text: 1, web: 1 },
    trustDistribution: { primary_source: 1, web_secondary: 1 },
    coverageGaps: [{ kind: "low_source_count", label: "Low source count", detail: "Add more sources." }],
    ...overrides
  };
}

describe("visual specs", () => {
  it("lists deterministic visual spec definitions for explanation planning", () => {
    const definitions = listVisualSpecDefinitions();

    expect(definitions.map((definition) => definition.visualType)).toEqual([
      "source_coverage_map",
      "concept_map",
      "claim_evidence_matrix",
      "learning_path",
      "source_comparison_table",
      "source_timeline",
      "serendipity_graph"
    ]);
    expect(definitions[0]).toMatchObject({
      renderer: "rcc.sourceCoverageMap.v1",
      intents: ["coverage_audit", "source_quality", "research_briefing"]
    });
    expect(definitions[1]).toMatchObject({
      renderer: "rcc.conceptMap.v1",
      intents: ["explain_topic", "visual_analogy", "learning_path"]
    });
    expect(definitions[2].requiredCards).toEqual(["claimCards", "sourceCards"]);
    expect(definitions[3].renderer).toBe("rcc.learningPath.v1");
    expect(definitions[4].intents).toContain("compare_sources");
    expect(definitions[5].intents).toContain("timeline");
  });

  it("builds a source coverage map with source refs, passage refs, and caveats", () => {
    const spec = buildSourceCoverageVisualSpec(coverageCard(), [
      sourceCard(),
      sourceCard({
        sourceId: "src_2",
        title: "Short Web Summary",
        kind: "web",
        uri: "https://example.test/summary",
        trustLabel: "web_secondary",
        citationHandle: "S-src_2",
        wordCount: 0,
        passageCount: 0,
        tokenEstimate: 0,
        keywords: ["summary"],
        identifiers: {},
        providerProvenance: {},
        passageIds: [],
        warnings: ["metadata_only"]
      })
    ]);

    expect(spec).toMatchObject({
      specVersion: 1,
      visualType: "source_coverage_map",
      renderer: "rcc.sourceCoverageMap.v1",
      title: "Source Coverage Map",
      sourceRefs: ["src_1", "src_2"],
      passageRefs: ["pas_1", "pas_2"]
    });
    expect(spec.nodes.map((node) => node.id)).toEqual(["coverage", "src_1", "src_2"]);
    expect(spec.edges).toContainEqual({ source: "coverage", target: "src_1", kind: "represents", weight: 1 });
    expect(spec.annotations.map((annotation) => annotation.kind)).toEqual(["coverage_gap", "source_warning"]);
  });

  it("builds a concept map from repeated source-card keywords", () => {
    const spec = buildConceptMapVisualSpec([
      sourceCard({
        sourceId: "src_a",
        title: "Evidence Graphs",
        keywords: ["evidence", "graph", "citation"],
        passageIds: ["pas_a"]
      }),
      sourceCard({
        sourceId: "src_b",
        title: "Graph Learning",
        citationHandle: "S-src_b",
        keywords: ["graph", "learning", "citation"],
        passageIds: ["pas_b"]
      }),
      sourceCard({
        sourceId: "src_c",
        title: "Visual Explanation",
        citationHandle: "S-src_c",
        keywords: ["visual", "learning", "analogy"],
        passageIds: ["pas_c"]
      })
    ]);

    expect(spec).toMatchObject({
      specVersion: 1,
      visualType: "concept_map",
      renderer: "rcc.conceptMap.v1",
      title: "Concept Map"
    });
    expect(spec.nodes.map((node) => node.id)).toContain("concept:graph");
    expect(spec.nodes.find((node) => node.id === "concept:graph")).toMatchObject({
      kind: "concept",
      weight: 2,
      metadata: { sourceCount: 2 }
    });
    expect(spec.edges).toContainEqual({
      source: "concept:graph",
      target: "source:src_a",
      kind: "appears_in",
      weight: 1
    });
    expect(spec.data.topConcepts.map((concept) => concept.label)).toEqual(["graph", "citation", "learning", "evidence", "visual", "analogy"]);
    expect(spec.sourceRefs).toEqual(["src_a", "src_b", "src_c"]);
    expect(spec.passageRefs).toEqual(["pas_a", "pas_b", "pas_c"]);
  });

  it("builds a claim-evidence matrix grouped by support status and cited sources", () => {
    const claimCards: ClaimCard[] = [
      {
        cardVersion: 1,
        claimId: "clm_supported",
        claimText: "Graph evidence is cited.",
        supportStatus: "supported",
        trustLabel: "model_inference",
        confidence: 0.82,
        sourceRefs: ["src_1"],
        passageRefs: ["pas_1"],
        citationRefs: ["cit_1"]
      },
      {
        cardVersion: 1,
        claimId: "clm_gap",
        claimText: "The topic is settled.",
        supportStatus: "needs_verification",
        trustLabel: "model_inference",
        confidence: 0.45,
        sourceRefs: [],
        passageRefs: [],
        citationRefs: []
      }
    ];

    const spec = buildClaimEvidenceMatrixVisualSpec(claimCards, [sourceCard()]);

    expect(spec.visualType).toBe("claim_evidence_matrix");
    expect(spec.claimRefs).toEqual(["clm_supported", "clm_gap"]);
    expect(spec.sourceRefs).toEqual(["src_1"]);
    expect(spec.data.statusColumns.map((column) => column.status)).toEqual(["supported", "needs_verification"]);
    expect(spec.data.rows[0]).toMatchObject({
      claimRef: "clm_supported",
      supportStatus: "supported",
      sourceRefs: ["src_1"],
      evidenceCount: 1
    });
    expect(spec.annotations.map((annotation) => annotation.kind)).toContain("coverage_gap");
  });

  it("builds a learning path from concept cards ordered by evidence weight", () => {
    const concepts: ConceptCard[] = [
      { cardVersion: 1, conceptId: "concept:graph", label: "graph", weight: 6, sourceRefs: ["src_1", "src_2"], passageRefs: ["pas_1", "pas_2"] },
      { cardVersion: 1, conceptId: "concept:evidence", label: "evidence", weight: 5, sourceRefs: ["src_1"], passageRefs: ["pas_1"] },
      { cardVersion: 1, conceptId: "concept:analogy", label: "analogy", weight: 2, sourceRefs: ["src_3"], passageRefs: ["pas_3"] }
    ];

    const spec = buildLearningPathVisualSpec(concepts);

    expect(spec.visualType).toBe("learning_path");
    expect(spec.data.steps.map((step) => step.conceptRef)).toEqual(["concept:graph", "concept:evidence", "concept:analogy"]);
    expect(spec.edges).toContainEqual({
      source: "concept:graph",
      target: "concept:evidence",
      kind: "prerequisite",
      weight: 0.8
    });
    expect(spec.passageRefs).toEqual(["pas_1", "pas_2", "pas_3"]);
  });

  it("builds a source comparison table from source cards", () => {
    const spec = buildSourceComparisonVisualSpec([
      sourceCard(),
      sourceCard({
        sourceId: "src_2",
        title: "Secondary Summary",
        kind: "web",
        trustLabel: "web_secondary",
        status: "ready",
        passageCount: 0,
        warnings: ["metadata_only"],
        keywords: ["summary"]
      })
    ]);

    expect(spec.visualType).toBe("source_comparison_table");
    expect(spec.sourceRefs).toEqual(["src_1", "src_2"]);
    expect(spec.data.columns).toEqual(["source", "kind", "trust", "status", "passages", "warnings", "keywords"]);
    expect(spec.data.rows[1]).toMatchObject({
      sourceRef: "src_2",
      trust: "web_secondary",
      warnings: ["metadata_only"]
    });
  });

  it("builds a source timeline from source-card update times", () => {
    const spec = buildSourceTimelineVisualSpec([
      sourceCard({ sourceId: "src_new", title: "New Source", updatedAt: "2026-05-06T00:00:00.000Z" }),
      sourceCard({ sourceId: "src_old", title: "Old Source", updatedAt: "2026-05-01T00:00:00.000Z" })
    ]);

    expect(spec.visualType).toBe("source_timeline");
    expect(spec.sourceRefs).toEqual(["src_old", "src_new"]);
    expect(spec.data.events.map((event) => event.sourceRef)).toEqual(["src_old", "src_new"]);
  });
});

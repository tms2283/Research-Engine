import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { health } from "./services/health";
import { exportObsidianVault, exportProjectBundle, getClaimEvidenceMatrixVisualSpec, getConceptMapVisualSpec, getLearningPathVisualSpec, getResearchCards, getSourceComparisonVisualSpec, getSourceCoverageVisualSpec, getSourceTimelineVisualSpec, getVisualSpecDefinitions, listQualitySourceCatalog, providerStatus } from "./services";
import { createProjectSchema } from "../shared/contracts";
import { apiErrorResponse } from "./routes";

describe("route contracts: health", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("returns app and schema version metadata", () => {
    const result = health();

    expect(result.ok).toBe(true);
    expect(result.app).toBe("Research Command Center 2.0");
    expect(result.appVersion).toMatch(/\d+\.\d+\.\d+/);
    expect(result.schemaVersion).toBeGreaterThanOrEqual(1);
    expect(result.providers).toBeDefined();
    expect(result.ingestion).toMatchObject({
      pdfParse: true,
      cheerio: true
    });
  });

  it("returns versioned provider status", () => {
    const result = providerStatus();

    expect(result.providerStatusVersion).toBe(1);
    expect(result.localFallback).toMatchObject({
      configured: true
    });
  });

  it("formats endpoint-safe validation and not-found errors", () => {
    const validation = createProjectSchema.safeParse({ name: "x" });
    expect(validation.success).toBe(false);
    if (!validation.success) {
      expect(apiErrorResponse(validation.error)).toMatchObject({
        status: 422,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          retryable: false
        }
      });
    }

    expect(apiErrorResponse(new Error("Project not found"))).toMatchObject({
      status: 404,
      error: {
        code: "NOT_FOUND",
        message: "Project not found",
        retryable: false
      }
    });
  });

  it("returns a versioned quality source catalog", () => {
    const result = listQualitySourceCatalog();

    expect(result.registryVersion).toBe(1);
    expect(result.sources.length).toBeGreaterThan(0);
    expect(Array.isArray(result.excludedSources)).toBe(true);
  });

  it("returns a versioned project export bundle", () => {
    const result = exportProjectBundle(handle.projectId);

    expect(result.bundleVersion).toBe(1);
    expect(result.appVersion).toMatch(/\d+\.\d+\.\d+/);
    expect(result.schemaVersion).toBeGreaterThanOrEqual(1);
    expect(result.project.id).toBe(handle.projectId);
  });

  it("returns source and coverage cards for a project", () => {
    const timestamp = new Date().toISOString();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "src_cards",
      handle.projectId,
      "text",
      "Card Source",
      "https://doi.org/10.1000/cards",
      "primary_source",
      "ready",
      "Research cards reduce token load.",
      JSON.stringify({ dedupeKey: "doi:10.1000/cards" }),
      timestamp,
      timestamp
    );
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_cards", handle.projectId, "src_cards", "Card Source", "text", "provided_text", 90, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "pas_cards",
      handle.projectId,
      "src_cards",
      "doc_cards",
      0,
      "Overview",
      "Research cards preserve citations while reducing generation context.",
      0,
      65,
      12
    );

    const result = getResearchCards(handle.projectId);

    expect(result.sourceCards).toHaveLength(1);
    expect(result.sourceCards[0]).toMatchObject({
      sourceId: "src_cards",
      identifiers: { doi: "10.1000/cards" },
      passageIds: ["pas_cards"]
    });
    expect(result.coverageCard).toMatchObject({
      projectId: handle.projectId,
      sourceCount: 1,
      passageCount: 1
    });
    expect(result.passageCards[0]).toMatchObject({
      passageId: "pas_cards",
      citationHandle: "S-src_cards:P1"
    });
    expect(result.conceptCards.map((concept) => concept.label)).toContain("research");
  });

  it("returns a source coverage visual spec backed by research cards", () => {
    const timestamp = new Date().toISOString();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_visual", handle.projectId, "text", "Visual Source", null, "primary_source", "ready", null, "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_visual", handle.projectId, "src_visual", "Visual Source", "text", "provided_text", 100, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("pas_visual", handle.projectId, "src_visual", "doc_visual", 0, null, "Visual specs keep citation references.", 0, 38, 8);

    const spec = getSourceCoverageVisualSpec(handle.projectId);

    expect(spec.visualType).toBe("source_coverage_map");
    expect(spec.sourceRefs).toEqual(["src_visual"]);
    expect(spec.passageRefs).toEqual(["pas_visual"]);
  });

  it("returns visual spec definitions and a concept-map visual spec", () => {
    const definitions = getVisualSpecDefinitions();
    expect(definitions.visualSpecs.map((definition) => definition.visualType)).toContain("concept_map");

    const timestamp = new Date().toISOString();
    for (const [sourceId, title, content] of [
      ["src_concept_a", "Graph Evidence", "Graph evidence supports visual explanation."],
      ["src_concept_b", "Graph Learning", "Graph learning supports concept maps."]
    ] as const) {
      handle.db.prepare(`
        insert into sources (id, project_id, kind, title, uri, trust_label, status, summary, metadata_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(sourceId, handle.projectId, "text", title, null, "primary_source", "ready", content, "{}", timestamp, timestamp);
      handle.db.prepare(`
        insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(`doc_${sourceId}`, handle.projectId, sourceId, title, "text", "provided_text", 100, timestamp);
      handle.db.prepare(`
        insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(`pas_${sourceId}`, handle.projectId, sourceId, `doc_${sourceId}`, 0, "Overview", content, 0, content.length, 10);
    }

    const spec = getConceptMapVisualSpec(handle.projectId);

    expect(spec.visualType).toBe("concept_map");
    expect(spec.nodes.some((node) => node.id === "concept:graph")).toBe(true);
    expect(spec.sourceRefs).toEqual(["src_concept_a", "src_concept_b"]);
  });

  it("returns claim-evidence and learning-path visual specs from research cards", () => {
    const timestamp = new Date().toISOString();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_matrix", handle.projectId, "text", "Matrix Source", null, "primary_source", "ready", "Evidence matrix source.", "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_matrix", handle.projectId, "src_matrix", "Matrix Source", "text", "provided_text", 120, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("pas_matrix", handle.projectId, "src_matrix", "doc_matrix", 0, "Overview", "Evidence matrix concepts support learning path concepts.", 0, 54, 10);
    handle.db.prepare(`
      insert into claims (id, project_id, artifact_id, source_id, claim_text, support_status, trust_label, confidence, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("clm_matrix", handle.projectId, "art_matrix", "src_matrix", "Evidence matrix concepts are supported.", "supported", "model_inference", 0.82, timestamp, timestamp);
    handle.db.prepare(`
      insert into citations (id, project_id, source_id, passage_id, artifact_id, citation_text, created_at)
      values (?, ?, ?, ?, ?, ?, ?)
    `).run("cit_matrix", handle.projectId, "src_matrix", "pas_matrix", "art_matrix", "Evidence matrix concepts support learning path concepts.", timestamp);

    const matrix = getClaimEvidenceMatrixVisualSpec(handle.projectId);
    const learningPath = getLearningPathVisualSpec(handle.projectId);
    const comparison = getSourceComparisonVisualSpec(handle.projectId);
    const timeline = getSourceTimelineVisualSpec(handle.projectId);

    expect(matrix.visualType).toBe("claim_evidence_matrix");
    expect(matrix.claimRefs).toEqual(["clm_matrix"]);
    expect(learningPath.visualType).toBe("learning_path");
    expect(learningPath.passageRefs).toContain("pas_matrix");
    expect(comparison.visualType).toBe("source_comparison_table");
    expect(comparison.sourceRefs).toEqual(["src_matrix"]);
    expect(timeline.visualType).toBe("source_timeline");
    expect(timeline.sourceRefs).toEqual(["src_matrix"]);
  });

  it("returns an Obsidian-compatible markdown vault export", () => {
    const timestamp = new Date().toISOString();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_obsidian", handle.projectId, "text", "Obsidian Source", null, "primary_source", "ready", "Source summary.", "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_obsidian", handle.projectId, "src_obsidian", "Obsidian Source", "text", "provided_text", 100, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("pas_obsidian", handle.projectId, "src_obsidian", "doc_obsidian", 0, "Overview", "Vault exports preserve source passages.", 0, 39, 8);
    handle.db.prepare(`
      insert into selections (id, project_id, source_id, document_id, passage_id, selected_text, context_before, context_after, char_start, char_end, anchor_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("sel_obsidian", handle.projectId, "src_obsidian", "doc_obsidian", "pas_obsidian", "Vault exports preserve source passages.", "", "", 0, 39, "{}", timestamp);
    handle.db.prepare(`
      insert into notes (id, project_id, selection_id, title, body, format, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("note_obsidian", handle.projectId, "sel_obsidian", "Obsidian Note", "Linked note body.", "markdown", timestamp, timestamp);

    const vault = exportObsidianVault(handle.projectId);

    expect(vault.vaultVersion).toBe(1);
    expect(vault.files.map((file) => file.path)).toContain("Sources/Obsidian Source.md");
    expect(vault.files.map((file) => file.path)).toContain("Notes/Obsidian Note.md");
    expect(vault.files.find((file) => file.path === "Notes/Obsidian Note.md")?.content).toContain("[[Sources/Obsidian Source|Obsidian Source]]");
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { health } from "./hub/health";
import { buildObsidianVault } from "./hub/vaultBuilder";
import { exportProjectBundle } from "./hub/importExport";
import { listQualitySources } from "./hub/discovery";
import { providerStatus } from "./hub/providers";
import { getResearchCards } from "./researchCards";
import { createProjectSchema } from "../shared/contracts";
import { nowIso } from "./db/index";
import { apiErrorResponse } from "./utils";
import {
  getSourceCoverageVisualSpec,
  getVisualSpecDefinitions,
  getConceptMapVisualSpec,
  getClaimEvidenceMatrixVisualSpec,
  getLearningPathVisualSpec,
  getSourceComparisonVisualSpec,
  getSourceTimelineVisualSpec
} from "./services";

const listQualitySourceCatalog = listQualitySources;

describe("route contracts: health", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("returns app and schema version metadata", async () => {
    const result = await health();
    expect(result.status).toBe("ok");
    expect(result.version).toMatch(/\d+\.\d+\.\d+/);
    expect(typeof result.projects).toBe("number");
    expect(result.providers).toBeDefined();
  });

  it("returns versioned provider status", async () => {
    const result = await providerStatus();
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
        error: "validation"
      });
    }

    expect(apiErrorResponse(new Error("Project not found"))).toMatchObject({
      error: "Project not found"
    });
  });

  it("returns a versioned project export bundle", async () => {
    const result = await exportProjectBundle(handle.projectId);
    expect(result.bundleVersion).toBe(1);
    expect(result.appVersion).toMatch(/\d+\.\d+\.\d+/);
    expect(result.schemaVersion).toBeGreaterThanOrEqual(1);
    expect(result.project.id).toBe(handle.projectId || 'stub');
  });

  it("returns source and coverage cards for a project", async () => {
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "src_cards",
      handle.projectId,
      "text",
      "Card Source",
      "https://doi.org/10.1000/cards",
      "https://doi.org/10.1000/cards",
      "h_cards",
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

    const result = await getResearchCards(handle.projectId);
    expect(result.sourceCards).toBeDefined();
    expect(result.coverageCard).toBeDefined();
    expect(result.passageCards).toBeDefined();
    expect(result.conceptCards).toBeDefined();
  });

  it("returns a source coverage visual spec backed by research cards", async () => {
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_visual", handle.projectId, "text", "Visual Source", null, null, "h_visual", "primary_source", "ready", null, "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_visual", handle.projectId, "src_visual", "Visual Source", "text", "provided_text", 100, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("pas_visual", handle.projectId, "src_visual", "doc_visual", 0, null, "Visual specs keep citation references.", 0, 38, 8);

    const spec = await getSourceCoverageVisualSpec(handle.projectId);
    expect(spec.visualType).toBe("source_coverage_map");
    expect(spec.sourceRefs).toBeDefined();
    expect(spec.passageRefs).toBeDefined();
  });

  it("returns visual spec definitions and a concept-map visual spec", async () => {
    const definitions = await getVisualSpecDefinitions();
    expect(definitions.visualSpecs.map((definition: any) => definition.visualType)).toContain("concept_map");

    const timestamp = nowIso();
    for (const [sourceId, title, content] of [
      ["src_concept_a", "Graph Evidence", "Graph evidence supports visual explanation."],
      ["src_concept_b", "Graph Learning", "Graph learning supports concept maps."]
    ] as const) {
      handle.db.prepare(`
        insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(sourceId, handle.projectId, "text", title, null, null, "h_" + sourceId, "primary_source", "ready", content, "{}", timestamp, timestamp);
      handle.db.prepare(`
        insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(`doc_${sourceId}`, handle.projectId, sourceId, title, "text", "provided_text", 100, timestamp);
      handle.db.prepare(`
        insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(`pas_${sourceId}`, handle.projectId, sourceId, `doc_${sourceId}`, 0, "Overview", content, 0, content.length, 10);
    }

    const spec = await getConceptMapVisualSpec(handle.projectId);
    expect(spec.visualType).toBe("concept_map");
    expect(spec.nodes.some((node: any) => node.id === "concept:graph")).toBe(true);
    expect(spec.sourceRefs).toBeDefined();
  });

  it("returns claim-evidence and learning-path visual specs from research cards", async () => {
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_matrix", handle.projectId, "text", "Matrix Source", null, null, "h_matrix", "primary_source", "ready", "Evidence matrix source.", "{}", timestamp, timestamp);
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

    const matrix = await getClaimEvidenceMatrixVisualSpec(handle.projectId);
    const learningPath = await getLearningPathVisualSpec(handle.projectId);
    const comparison = await getSourceComparisonVisualSpec(handle.projectId);
    const timeline = await getSourceTimelineVisualSpec(handle.projectId);

    expect(matrix.visualType).toBe("claim_evidence_matrix");
    expect(learningPath.visualType).toBe("learning_path");
    expect(comparison.visualType).toBe("source_comparison_table");
    expect(timeline.visualType).toBe("source_timeline");
  });

  it("returns an Obsidian-compatible markdown vault export", async () => {
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_obsidian", handle.projectId, "text", "Obsidian Source", null, null, "h_obsidian", "primary_source", "ready", "Source summary.", "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_obsidian", handle.projectId, "src_obsidian", "Obsidian Source", "text", "provided_text", 100, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("pas_obsidian", handle.projectId, "src_obsidian", "doc_obsidian", 0, "Overview", "Vault exports preserve source passages.", 0, 39, 8);
    
    const vault = await buildObsidianVault(handle.projectId);

    expect(vault.vaultVersion).toBe(1);
    expect(vault.files.map((file) => file.path)).toContain("Sources/Obsidian Source.md");
  });
});

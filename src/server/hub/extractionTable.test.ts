import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { buildExtractionTable } from "./extractionTable";
import { embeddingRegistry } from "./embeddingRegistry";
import { nowIso } from "../db/index";

describe("extractionTable", () => {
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

  function seedPassage(content: string) {
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_ext", handle.projectId, "text", "RCT Methods Paper", null, null, "h_ext", "primary_source", "ready", null, "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_ext", handle.projectId, "src_ext", "RCT Methods Paper", "text", "provided_text", 200, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("pas_ext", handle.projectId, "src_ext", "doc_ext", 0, null, content, 0, content.length, 30);
    handle.db.prepare(`
      insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
      values (?, ?, ?, ?, ?, ?)
    `).run("pas_ext", handle.projectId, "doc_ext", "src_ext", "RCT Methods Paper", content);
  }

  it("extracts method and sample size with citation indices", async () => {
    seedPassage(
      "This randomized controlled trial enrolled n = 128 participants. Results showed improved outcomes. A limitation was the short follow-up period."
    );

    const result = await buildExtractionTable({
      projectId: handle.projectId,
      query: "randomized controlled trial participants",
      columns: [
        { id: "method", label: "Method" },
        { id: "sample_size", label: "Sample size" },
        { id: "limitation", label: "Limitation" }
      ]
    });

    expect(result.rows.length).toBeGreaterThan(0);
    const row = result.rows[0]!;
    const method = row.cells.find((cell) => cell.columnId === "method");
    const sample = row.cells.find((cell) => cell.columnId === "sample_size");
    expect(method?.value.toLowerCase()).toContain("randomized");
    expect(sample?.value).toBe("128");
    expect(sample?.citationIndex).toBeGreaterThan(0);
  });

  it("returns an honest coverage note when nothing is extractable", async () => {
    const result = await buildExtractionTable({
      projectId: handle.projectId,
      query: "quantum error correction",
      columns: [{ id: "method", label: "Method" }]
    });
    expect(result.rows).toEqual([]);
    expect(result.coverageNote).toMatch(/No extractable fields/i);
  });
});

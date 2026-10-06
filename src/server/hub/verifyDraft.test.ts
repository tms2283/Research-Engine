import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { nowIso } from "../db/index";
import { embeddingRegistry } from "./embeddingRegistry";
import { verifyDraft } from "./verifyDraft";

describe("verifyDraft", () => {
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
    `).run("src_vd", handle.projectId, "text", "Evidence Source", null, null, "h_vd", "primary_source", "ready", null, "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_vd", handle.projectId, "src_vd", "Evidence Source", "text", "provided_text", 100, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("pas_vd", handle.projectId, "src_vd", "doc_vd", 0, null, content, 0, content.length, 20);
    handle.db.prepare(`
      insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
      values (?, ?, ?, ?, ?, ?)
    `).run("pas_vd", handle.projectId, "doc_vd", "src_vd", "Evidence Source", content);
  }

  it("refuses when the library is empty", async () => {
    const result = await verifyDraft({
      projectId: handle.projectId,
      draft: "Tardigrades survive spaceflight without any protection [S1]."
    });
    expect(result.verdict).toBe("refuse");
  });

  it("ships a grounded cited draft and is idempotent", async () => {
    seedPassage("Tardigrades survive desiccation via cryptobiosis and tolerate radiation.");
    const draft = "Tardigrades survive desiccation via cryptobiosis [S1].";
    const first = await verifyDraft({
      projectId: handle.projectId,
      draft,
      query: "cryptobiosis tardigrades",
      clientOpId: "verify-1"
    });
    expect(["ship", "revise"]).toContain(first.verdict);
    expect(first.passageHandles.length).toBeGreaterThan(0);

    const second = await verifyDraft({
      projectId: handle.projectId,
      draft: "totally different ungrounded draft",
      clientOpId: "verify-1"
    });
    expect(second.verdict).toBe(first.verdict);
  });
});

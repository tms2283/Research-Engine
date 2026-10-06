import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { buildUnderstandingMeter } from "./understandingMeter";
import { importFlashcards } from "./learningReview";
import { embeddingRegistry } from "./embeddingRegistry";
import { nowIso } from "../db/index";

describe("understandingMeter", () => {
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

  function seedSourceAndPassage(title: string, content: string, suffix = "") {
    const id = `src_um${suffix}`;
    const docId = `doc_um${suffix}`;
    const pasId = `pas_um${suffix}`;
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, handle.projectId, "text", title, null, null, `h_um${suffix}`, "primary_source", "ready", null, "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(docId, handle.projectId, id, title, "text", "provided_text", 120, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(pasId, handle.projectId, id, docId, 0, null, content, 0, content.length, 20);
    handle.db.prepare(`
      insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
      values (?, ?, ?, ?, ?, ?)
    `).run(pasId, handle.projectId, docId, id, title, content);
  }

  it("reports study recommendation when library coverage exceeds mastery", async () => {
    const passage = "Tardigrades survive desiccation via cryptobiosis. The study found n = 42 participants in related stress experiments.";
    for (let index = 0; index < 6; index += 1) {
      seedSourceAndPassage(`Tardigrade cryptobiosis review ${index + 1}`, passage, String(index));
    }
    importFlashcards(handle.projectId, [
      { front: "What is cryptobiosis?", back: "A dormant state in tardigrades." }
    ]);

    const report = await buildUnderstandingMeter(handle.projectId);
    expect(report.topics.length).toBeGreaterThan(0);
    const topic = report.topics.find((item) => /tardigrade/i.test(item.topic));
    expect(topic).toBeTruthy();
    expect(topic!.libraryScore).toBeGreaterThan(0.5);
    expect(topic!.masteryScore).toBeLessThan(0.55);
    expect(topic!.recommendation).toBe("study");
  });

  it("handles empty projects without throwing", async () => {
    const report = await buildUnderstandingMeter(handle.projectId);
    expect(report.summary.totalPassages).toBe(0);
    expect(report.topics).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { setupTestDb } from "./db/test-harness";
import { hybridSearch, chatSources } from "./hub/retrieval";
import { retrievalFixtures } from "./test-fixtures/retrievalFixtures";
import { getDb } from "./db/index";

describe("retrieval evaluation fixtures", () => {
  it("evaluates answerable and unanswerable retrieval cases", async () => {
    const handle = await setupTestDb();
    const db = getDb();

    for (const fixture of retrievalFixtures) {
      // Insert source and document
      db.prepare(`insert or ignore into sources (id, project_id, title, kind, trust_label, hash, updated_at, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)`).run("src1", handle.projectId, "Test Source", "web", "web_secondary", "hash1", new Date().toISOString(), new Date().toISOString());
      db.prepare(`insert or ignore into sources (id, project_id, title, kind, trust_label, hash, updated_at, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)`).run("s1", handle.projectId, "Test Source S1", "web", "web_secondary", "hash2", new Date().toISOString(), new Date().toISOString());
      db.prepare(`insert or ignore into sources (id, project_id, title, kind, trust_label, hash, updated_at, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)`).run("s2", handle.projectId, "Test Source S2", "web", "web_secondary", "hash3", new Date().toISOString(), new Date().toISOString());
      
      db.prepare(`insert or ignore into documents (id, project_id, source_id, title, kind, extraction_method, created_at) values (?, ?, ?, ?, ?, ?, ?)`).run("doc1", handle.projectId, "src1", "Test Doc", "text", "manual", new Date().toISOString());
      db.prepare(`insert or ignore into documents (id, project_id, source_id, title, kind, extraction_method, created_at) values (?, ?, ?, ?, ?, ?, ?)`).run("doc_s1", handle.projectId, "s1", "Test Doc S1", "text", "manual", new Date().toISOString());
      db.prepare(`insert or ignore into documents (id, project_id, source_id, title, kind, extraction_method, created_at) values (?, ?, ?, ?, ?, ?, ?)`).run("doc_s2", handle.projectId, "s2", "Test Doc S2", "text", "manual", new Date().toISOString());

      // Insert passages
      for (const p of fixture.passages) {
        const sourceId = (p as any).sourceId || "src1";
        const docId = sourceId === "s1" ? "doc_s1" : sourceId === "s2" ? "doc_s2" : "doc1";
        db.prepare(`
          insert into passages (id, project_id, document_id, source_id, ordinal, content)
          values (?, ?, ?, ?, ?, ?)
        `).run(p.id, handle.projectId, docId, sourceId, 0, p.content);
        
        db.prepare(`
          insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
          values (?, ?, ?, ?, ?, ?)
        `).run(p.id, handle.projectId, docId, sourceId, "Title", p.content);
      }

      const results = await hybridSearch({
        projectId: handle.projectId,
        query: fixture.query,
        limit: 5
      });

      if (fixture.expectedPassageId) {
        expect(results.length).toBeGreaterThan(0);
        // The expected passage should be in the top results
        const found = results.some(r => r.passageId === fixture.expectedPassageId);
        expect(found, `Fixture '${fixture.name}' failed to retrieve expected passage ${fixture.expectedPassageId}`).toBe(true);
      } else if (fixture.passages.length === 0) {
        expect(results.length).toBe(0);
      }

      // Cleanup for next fixture
      db.prepare("delete from passages where project_id = ?").run(handle.projectId);
      db.prepare("delete from passage_fts where project_id = ?").run(handle.projectId);
    }
  });
});

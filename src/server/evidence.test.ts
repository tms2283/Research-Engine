import { describe, expect, it } from "vitest";
import { setupTestDb } from "./db/test-harness";
import { nowIso } from "./db/index";
import { createSelection } from "./hub/interaction";
import { createClaimFromSelection, listClaims, listCitations } from "./hub/evidence";

describe("evidence claim promotion", () => {
  it("creates a claim and citation from a reader selection", async () => {
    const handle = setupTestDb();
    const db = handle.db;
    const timestamp = nowIso();

    const sourceId = "src_test_1";
    const documentId = "doc_test_1";
    const passageId = "psg_test_1";

    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, 'web', 'Test Source', 'https://example.com', 'https://example.com', 'hash_test', 'web_secondary', 'ready', '', '{}', ?, ?)
    `).run(sourceId, handle.projectId, timestamp, timestamp);

    db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, 'Doc', 'text', 'provided_text', 12, ?)
    `).run(documentId, handle.projectId, sourceId, timestamp);

    db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, 0, 'Intro', 'Urban heat islands increase mortality during heat waves.', 0, 64, 12)
    `).run(passageId, handle.projectId, sourceId, documentId);

    const { selection } = await createSelection({
      projectId: handle.projectId,
      documentId,
      passageId,
      selectedText: "Urban heat islands increase mortality during heat waves."
    });

    const result = createClaimFromSelection(selection.id, {});
    expect(result.claim.claimText).toContain("Urban heat islands");
    expect(result.claim.supportStatus).toBe("needs_verification");
    expect(result.citation.selectionId).toBe(selection.id);
    expect(result.citation.passageId).toBe(passageId);

    const claims = listClaims(handle.projectId);
    const citations = listCitations(handle.projectId);
    expect(claims.some((claim) => claim.id === result.claim.id)).toBe(true);
    expect(citations.some((citation) => citation.claimId === result.claim.id)).toBe(true);

    handle.cleanup();
  });

  it("rejects selections without a linked source", async () => {
    const handle = setupTestDb();
    const db = handle.db;
    const timestamp = nowIso();

    const sourceId = "src_orphan";
    const documentId = "doc_orphan";
    const passageId = "psg_orphan";

    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, 'web', 'Source', 'https://example.com/x', 'https://example.com/x', 'hash_orphan', 'web_secondary', 'ready', '', '{}', ?, ?)
    `).run(sourceId, handle.projectId, timestamp, timestamp);

    db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, 'Doc', 'text', 'provided_text', 8, ?)
    `).run(documentId, handle.projectId, sourceId, timestamp);

    db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, 0, 'Body', 'Orphan passage text.', 0, 20, 4)
    `).run(passageId, handle.projectId, sourceId, documentId);

    const { selection } = await createSelection({
      projectId: handle.projectId,
      documentId,
      passageId,
      selectedText: "Orphan selection without source linkage."
    });

    db.prepare("update selections set source_id = null where id = ?").run(selection.id);

    expect(() => createClaimFromSelection(selection.id, {})).toThrow(/linked to a source/i);
    handle.cleanup();
  });
});

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { nowIso } from "../db/index";
import {
  createResearchLine,
  pinToResearchLine,
  addResearchLineNode,
  getResearchLine
} from "./researchLines";

describe("researchLines", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  function seedPassage() {
    const timestamp = nowIso();
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_rl", handle.projectId, "text", "Cryptobiosis Paper", null, null, "h_rl", "primary_source", "ready", null, "{}", timestamp, timestamp);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_rl", handle.projectId, "src_rl", "Cryptobiosis Paper", "text", "provided_text", 80, timestamp);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("pas_rl", handle.projectId, "src_rl", "doc_rl", 0, null, "Tardigrades enter cryptobiosis under drought.", 0, 48, 10);
  }

  it("creates a line, pins evidence idempotently, and projects compact/todo views", async () => {
    seedPassage();
    const created = createResearchLine({
      projectId: handle.projectId,
      title: "Tardigrade line",
      goal: "Understand cryptobiosis"
    });
    expect(created.line.title).toBe("Tardigrade line");

    const first = pinToResearchLine(created.line.id, {
      refKind: "passage",
      refId: "pas_rl",
      clientOpId: "op-pin-1",
      pinnedBy: "agent"
    });
    expect(first.created).toBe(true);
    expect(first.pin.anchorHealth).toBe("bound");

    const retry = pinToResearchLine(created.line.id, {
      refKind: "passage",
      refId: "pas_rl",
      clientOpId: "op-pin-1",
      pinnedBy: "agent"
    });
    expect(retry.created).toBe(false);
    expect(retry.pin.id).toBe(first.pin.id);

    addResearchLineNode(created.line.id, {
      kind: "todo",
      content: "Collect radiation tolerance evidence",
      status: "open",
      clientOpId: "op-todo-1"
    });
    addResearchLineNode(created.line.id, {
      kind: "gap",
      content: "Missing molecular pathway sources",
      clientOpId: "op-gap-1"
    });

    const compact = getResearchLine(created.line.id, "compact") as {
      pins: Array<{ refId: string }>;
      todos: Array<{ content: string }>;
      gaps: Array<{ content: string }>;
    };
    expect(compact.pins).toHaveLength(1);
    expect(compact.todos[0]?.content).toMatch(/radiation/i);
    expect(compact.gaps).toHaveLength(1);

    const missing = pinToResearchLine(created.line.id, {
      refKind: "passage",
      refId: "pas_does_not_exist",
      clientOpId: "op-pin-missing"
    });
    expect(missing.pin.anchorHealth).toBe("missing");
  });
});

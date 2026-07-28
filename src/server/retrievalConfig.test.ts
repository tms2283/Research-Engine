import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { ingestSource } from "./hub/ingestion";
import { getRetrievalConfig, hybridSearch, listRetrievalAudits, updateRetrievalConfig } from "./hub/retrieval";

describe("retrieval config and audits", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("stores per-project retrieval config patches", () => {
    const defaults = getRetrievalConfig(handle.projectId);
    const updated = updateRetrievalConfig(handle.projectId, {
      lexicalWeight: 0.7,
      vectorWeight: 0.2,
      maxPassages: 6
    });

    expect(defaults.requireCitations).toBe(true);
    expect(updated.lexicalWeight).toBe(0.7);
    expect(getRetrievalConfig(handle.projectId).maxPassages).toBe(6);
  });

  it("records retrieval audits for hybrid search", async () => {
    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Retrieval Audit Source",
      content: "Retrieval audits should record the query, selected passages, reasons, scores, and configuration."
    });

    const results = await hybridSearch({
      projectId: handle.projectId,
      query: "record selected passages",
      limit: 5
    });
    const audits = listRetrievalAudits(handle.projectId);

    expect(results.length).toBeGreaterThan(0);
    expect(audits[0]).toMatchObject({
      query: "record selected passages",
      reason: "hybrid_search"
    });
    expect(audits[0].retrievedPassages[0].passageId).toBe(results[0].passageId);
  });
});

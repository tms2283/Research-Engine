import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { ingestSource } from "./hub/ingestion";
import { chatSources, getRetrievalConfig, hybridSearch, updateRetrievalConfig } from "./hub/retrieval";

describe("retrieval config golden set", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  async function seedTwoSources() {
    const alpha = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Alpha Source",
      content:
        "Alpha documents describe quantum entanglement enabling non-local correlations between particle pairs in laboratory experiments."
    });
    const beta = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Beta Source",
      content:
        "Beta documents describe atmospheric carbon dioxide concentrations rising steadily through the industrial era and climate policy."
    });
    return { alpha, beta };
  }

  it("defaults include minScore, sourceScope, and requireCitations", () => {
    const defaults = getRetrievalConfig(handle.projectId);
    expect(defaults.minScore).toBe(0);
    expect(defaults.sourceScope).toEqual({});
    expect(defaults.requireCitations).toBe(true);
    expect(defaults.maxPassages).toBe(12);
  });

  it("honors maxPassages as an upper bound on hybrid results", async () => {
    await seedTwoSources();
    updateRetrievalConfig(handle.projectId, { maxPassages: 1 });
    const results = await hybridSearch({
      projectId: handle.projectId,
      query: "quantum entanglement carbon dioxide",
      limit: 20
    });
    expect(results.length).toBeLessThanOrEqual(1);
  });

  it("filters hybrid results below minScore", async () => {
    await seedTwoSources();
    updateRetrievalConfig(handle.projectId, { minScore: 0.999 });
    const results = await hybridSearch({
      projectId: handle.projectId,
      query: "completely unrelated xylophone zebra",
      limit: 10
    });
    expect(results.every((result) => result.score >= 0.999)).toBe(true);
  });

  it("scopes hybrid search to configured sourceIds", async () => {
    const { alpha, beta } = await seedTwoSources();
    updateRetrievalConfig(handle.projectId, {
      sourceScope: { sourceIds: [alpha.source.id] }
    });

    const results = await hybridSearch({
      projectId: handle.projectId,
      query: "quantum entanglement",
      limit: 10
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results.every((result) => result.sourceId === alpha.source.id)).toBe(true);
    expect(results.some((result) => result.sourceId === beta.source.id)).toBe(false);
  });

  it("returns no-evidence refusal when nothing retrieves", async () => {
    const response = await chatSources({
      projectId: handle.projectId,
      question: "What is the capital of Atlantis according to these sources?"
    });
    expect(response.grounding.isGrounded).toBe(false);
    expect(response.grounding.warnings).toContain("answer_no_evidence");
    expect(response.answer.toLowerCase()).toContain("no evidence");
  });

  it("flags citation requirement when local fallback has citations (grounded path)", async () => {
    await seedTwoSources();
    updateRetrievalConfig(handle.projectId, { requireCitations: true });
    const response = await chatSources({
      projectId: handle.projectId,
      question: "What do the sources say about quantum entanglement?"
    });
    expect(response.answer).toMatch(/\[S\d+\]/);
    expect(response.grounding.totalCitations).toBeGreaterThan(0);
  });

  it("records source scope on retrieval audits for scoped hybrid search", async () => {
    const { alpha } = await seedTwoSources();
    updateRetrievalConfig(handle.projectId, {
      sourceScope: { sourceIds: [alpha.source.id] },
      maxPassages: 3
    });
    await hybridSearch({
      projectId: handle.projectId,
      query: "quantum",
      limit: 5
    });
    const { listRetrievalAudits } = await import("./hub/retrieval");
    const audits = listRetrievalAudits(handle.projectId);
    expect(audits[0]?.sourceScope).toMatchObject({ sourceIds: [alpha.source.id] });
    expect(audits[0]?.retrievalConfig.maxPassages).toBe(3);
  });
});

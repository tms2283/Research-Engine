import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { ingestSource } from "./hub/ingestion";
import { hybridSearch } from "./hub/retrieval";

describe("retrieval source-quality policy", () => {
  let handle: TestDbHandle;

  beforeEach(() => { handle = setupTestDb(); });
  afterEach(() => handle.cleanup());

  it("excludes explicitly retracted sources by default but permits an explicit audit search", async () => {
    const retracted = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Retracted intervention report",
      content: "The zephyrium intervention improves survival. This article is retracted.",
      metadata: { retracted: true, studyDesign: "randomized_controlled_trial" }
    });
    const current = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Current intervention report",
      content: "The zephyrium intervention has uncertain survival effects in a current cohort.",
      metadata: { peerReviewed: true, studyDesign: "cohort" }
    });

    const normal = await hybridSearch({ projectId: handle.projectId, query: "zephyrium survival", limit: 10 });
    expect(normal.map((result) => result.sourceId)).toContain(current.source.id);
    expect(normal.map((result) => result.sourceId)).not.toContain(retracted.source.id);

    const audit = await hybridSearch({
      projectId: handle.projectId,
      query: "zephyrium survival",
      limit: 10,
      includeExcludedSources: true
    });
    const retractedResult = audit.find((result) => result.sourceId === retracted.source.id);
    expect(retractedResult?.sourceQuality).toMatchObject({
      retractionStatus: "retracted",
      usability: "exclude_by_default"
    });
    expect(retractedResult!.sourceQuality!.retrievalWeight).toBeLessThan(0.3);
  });

  it("applies the declared trust filter and returns machine-readable appraisal context", async () => {
    const note = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Owner observation",
      content: "Luminex retention was observed in the owner notebook.",
      trustLabel: "user_note"
    });
    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Unverified page",
      content: "Luminex retention was repeated by an unverified web page.",
      trustLabel: "unverified_claim"
    });

    const results = await hybridSearch({
      projectId: handle.projectId,
      query: "Luminex retention",
      limit: 10,
      trustFilter: ["user_note"]
    });
    expect(results.map((result) => result.sourceId)).toEqual([note.source.id]);
    expect(results[0].sourceQuality).toMatchObject({ trustLabel: "user_note" });
  });

  it("downweights review-required and high-risk sources without hiding their caveats", async () => {
    const preprint = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Novera preprint cohort",
      uri: "https://medrxiv.org/content/10.1/example",
      content: "The Novera cohort reports a preliminary association.",
      metadata: { studyDesign: "cohort", riskOfBias: "high" }
    });
    const results = await hybridSearch({ projectId: handle.projectId, query: "Novera cohort association", limit: 5 });
    const result = results.find((item) => item.sourceId === preprint.source.id);
    expect(result?.sourceQuality).toMatchObject({ publicationStage: "preprint", riskOfBias: "high" });
    expect(result!.sourceQuality!.retrievalWeight).toBeLessThan(0.7);
    expect(result!.sourceQuality!.warnings).toEqual(expect.arrayContaining(["preprint_not_peer_reviewed"]));
  });
});

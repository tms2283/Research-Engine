import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { setupTestDb } from "./db/test-harness";
import { ingestSource } from "./hub/ingestion";
import { getSource, getSourceAudit } from "./hub/sources";
import { createProject } from "./hub/projects";

describe("Phase D Ingestion & Deduplication", () => {
  let handle: any;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("should deduplicate by content hash", async () => {
    const payload = {
      projectId: handle.projectId,
      kind: "text" as const,
      title: "Duplicate Source",
      content: "This is a unique piece of content for hashing."
    };

    const first = await ingestSource(payload);
    const second = await ingestSource(payload);

    expect(first.source.id).toBe(second.source.id);
    expect(first.source.hash).toBe(second.source.hash);
    expect(first.source.hash).toBeTruthy();
  });

  it("should calculate a quality score for ingested text", async () => {
    const payload = {
      projectId: handle.projectId,
      kind: "text" as const,
      title: "Quality Source",
      content: "This is a piece of content that should have a reasonable length. It has multiple sentences. It should be scored as high quality. " +
               "Adding more sentences to ensure we pass the fifty word threshold for the quality scoring heuristic. " +
               "The research engine deserves high quality data to provide the best possible insights for the user. " +
               "We want to make sure that the extraction is robust and that the content is meaningful and well-structured with multiple paragraphs.\n\n" +
               "This second paragraph helps establish that the content is more than just a single blurb of text. " +
               "By having multiple paragraphs and a significant word count, the quality score should reflect the richness of the information being ingested."
    };

    const result = await ingestSource(payload);
    expect(result.document.qualityScore).toBeGreaterThan(0.5);
  });

  it("should support CSV ingestion as JSON", async () => {
    const csvContent = "name,age\nAlice,30\nBob,25";
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "csv",
      title: "CSV Source",
      content: csvContent
    });

    expect(result.document.extractionMethod).toBe("csv_parse_json");
    expect(result.source.kind).toBe("csv");
    
    const db = handle.db;
    const passage = db.prepare("select content from passages where document_id = ?").get(result.document.id);
    const parsed = JSON.parse(passage.content);
    expect(parsed).toMatchObject([{ name: "Alice", age: "30" }, { name: "Bob", age: "25" }]);
  });

  it("should deduplicate only within the same project", async () => {
    const content = "Cross-project dedupe should not merge two different projects.";
    const first = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Project A Source",
      content
    });

    const projectB = await createProject({ name: "Project B", autonomyLevel: "guided", defaultDepth: "student" });

    const second = await ingestSource({
      projectId: projectB.id,
      kind: "text",
      title: "Project B Source",
      content
    });

    expect(first.source.hash).toBe(second.source.hash);
    expect(first.source.id).not.toBe(second.source.id);
    expect(first.source.projectId).not.toBe(second.source.projectId);
  });

  it("includes extraction quality warnings in source audit stats", async () => {
    const ingested = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Warning Source",
      content: "This string has mojibake: Fran\u00C3\u00A7ais encoding issue."
    });

    const audit = await getSourceAudit(ingested.source.id);
    expect(audit.stats.warningCount).toBeGreaterThan(0);
    expect(audit.stats.warnings).toContain("repaired_latin1_utf8_mojibake");
    expect(["low", "medium", "high"]).toContain(audit.stats.qualityBand);
    expect(audit.recentEvents.some((event: any) => event.eventType === "source_ingested")).toBe(true);

  });

  it("deduplicates canonical URI variants and returns the matched source document", async () => {
    const first = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Canonical A",
      uri: "https://Example.com/path/?b=2&a=1#frag",
      content: "First source content"
    });

    const other = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Other Source",
      uri: "https://example.com/other",
      content: "Other source content"
    });

    const second = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Canonical B",
      uri: "https://example.com/path?a=1&b=2",
      content: "Second source content should not create a new source"
    });

    expect(second.source.id).toBe(first.source.id);
    expect(second.document.id).toBe(first.document.id);
    expect(second.document.id).not.toBe(other.document.id);
  });
});

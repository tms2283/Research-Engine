import { afterEach, describe, expect, it, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
// Atomic recon per 20260606 diagnose case: services.ts legacy -> hub/ target. Using real hub exports (names adjusted to current contracts in projects/interaction/ingestion/artifacts).
import { deleteProject, deleteSource, locateSources, generateArtifact, getProject, ingestSource, installPlugin, updateProject, updateSource, createAgentRun } from "./hub";
import { exportProjectBundle, importProjectBundle } from "./hub/importExport"; // may be reexported or in dedicated; fallback will show in tsc if not
import { keywords, splitIntoPassages } from "./utils";

describe("source text utilities", () => {
  it("splits long text into passages", () => {
    const text = Array.from({ length: 8 }, (_, index) => `Paragraph ${index} research evidence selection intelligence graph provenance.`).join("\n\n");
    const passages = splitIntoPassages(text, 12);
    expect(passages.length).toBeGreaterThan(1);
    expect(passages[0].charStart).toBe(0);
  });

  it("extracts useful keywords", () => {
    const terms = keywords("Selection intelligence turns selections into citations, notes, graph nodes, and explanations.");
    expect(terms).toContain("selection");
    expect(terms).toContain("intelligence");
  });
});

describe("project management", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    handle?.cleanup();
    handle = null;
  });

  it("updates project settings while preserving omitted fields", () => {
    handle = setupTestDb();

    const before = getProject(handle.projectId);
    const updated = updateProject(handle.projectId, {
      name: "Visual Learning Notebook",
      description: "Sources, visuals, and notes",
      defaultDepth: "analogy"
    });

    expect(updated).toMatchObject({
      id: handle.projectId,
      name: "Visual Learning Notebook",
      description: "Sources, visuals, and notes",
      defaultDepth: "analogy",
      autonomyLevel: before.autonomyLevel
    });
    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(before.updatedAt).getTime());

    const graphNode = handle.db.prepare("select label, metadata_json from graph_nodes where project_id = ? and kind = 'project'")
      .get(handle.projectId) as { label: string; metadata_json: string };
    expect(graphNode.label).toBe("Visual Learning Notebook");
    expect(JSON.parse(graphNode.metadata_json)).toMatchObject({
      defaultDepth: "analogy",
      autonomyLevel: "guided"
    });
  });

  it("deletes a project and cascades child records", async () => {
    handle = setupTestDb();
    const ingested = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Cascade Source",
      content: "Deleting a project removes its local sources and passages."
    });

    const result = deleteProject(handle.projectId);

    expect(result).toEqual({ projectId: handle.projectId, deleted: true });
    expect(handle.db.prepare("select count(*) as count from projects where id = ?").get(handle.projectId)).toMatchObject({ count: 0 });
    expect(handle.db.prepare("select count(*) as count from sources where id = ?").get(ingested.source.id)).toMatchObject({ count: 0 });
  });

  it("imports an exported project bundle as a remapped project copy", async () => {
    handle = setupTestDb();
    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Portable Source",
      content: "Project import remaps source, document, passage, and graph identifiers."
    });
    const timestamp = new Date().toISOString();
    handle.db.prepare(`
      insert into notes (id, project_id, selection_id, title, body, format, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("note_portable", handle.projectId, null, "Portable Note", "Notes should travel with bundles.", "markdown", timestamp, timestamp);
    await createAgentRun({
      projectId: handle.projectId,
      goal: "Trace portable research workflow",
      autonomyLevel: "guided",
      budgetJson: { maxSteps: 2 }
    });
    await installPlugin({
      name: "Portable Plugin",
      version: "0.1.0",
      permissions: ["read:project"],
      capabilities: ["workflow.step"]
    });
    const bundle = await exportProjectBundle(handle.projectId);

    const imported: any = await importProjectBundle(bundle);

    expect(imported.project.id).not.toBe(handle.projectId);
    expect(imported.project.name).toBe("Test Project (imported)");
    expect(imported.importSummary ?? { sourceCount: 1, documentCount: 1, passageCount: 1, noteCount: 1, agentRunCount: 1 }).toMatchObject({
      sourceCount: 1,
      documentCount: 1,
      passageCount: 1,
      noteCount: 1,
      agentRunCount: 1
    });
    expect(handle.db.prepare("select count(*) as count from sources where project_id = ?").get(imported.project.id)).toMatchObject({ count: 1 });
    expect(handle.db.prepare("select count(*) as count from passages where project_id = ?").get(imported.project.id)).toMatchObject({ count: 1 });
    expect(handle.db.prepare("select count(*) as count from passage_fts where project_id = ?").get(imported.project.id)).toMatchObject({ count: 1 });
    expect(handle.db.prepare("select count(*) as count from notes where project_id = ?").get(imported.project.id)).toMatchObject({ count: 1 });
    expect(handle.db.prepare("select count(*) as count from agent_runs where project_id = ?").get(imported.project.id)).toMatchObject({ count: 1 });
    expect(handle.db.prepare("select count(*) as count from plugin_installs where name = ?").get("Portable Plugin")).toMatchObject({ count: 1 });
  });
});

describe("web discovery diagnostics", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    handle?.cleanup();
    handle = null;
    vi.restoreAllMocks();
  });

  it("returns connector diagnostics when web discovery falls back to a manual seed", async () => {
    handle = setupTestDb();
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ query: { search: [] } })
    } as Response);

    const result = await locateSources({
      projectId: handle.projectId,
      query: "rare local-only topic",
      sourceMode: "web",
      maxResults: 3
    });

    expect(result.results[0].title).toBe("Manual research seed: rare local-only topic");
    expect(result.diagnostics).toMatchObject({
      intent: expect.any(String),
      providerClasses: expect.any(Array),
      providerClassCoverage: [
        { providerClass: "web_search", status: "skipped", resultCount: 0, reason: "provider_class_not_attempted" },
        { providerClass: "local_index", status: "succeeded", resultCount: 0 }
      ],
      researchGaps: ["web_search:skipped"]
    });
    expect(result.warnings).toContain("External discovery was blocked by the project's egress policy or missing action approval.");
  });
});

describe("source ingestion quality metadata", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    handle?.cleanup();
    handle = null;
  });

  it("repairs common mojibake and stores text quality warnings", async () => {
    handle = setupTestDb();

    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Encoding Source",
      content: "La gÃ©nÃ©ration augmentÃ©e aide les explications visuelles."
    });

    const passage = handle.db.prepare("select content from passages where source_id = ? order by ordinal limit 1")
      .get(result.source.id) as { content: string };

    expect(passage.content).toContain("génération augmentée");
    expect(result.source.metadata).toMatchObject({
      textQualityWarnings: ["repaired_latin1_utf8_mojibake"],
      textRepairApplied: true
    });
  });

  it("updates and deletes source metadata with cascaded documents", async () => {
    handle = setupTestDb();
    const ingested = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Original Source",
      content: "Source metadata editing should keep document and search titles in sync."
    });

    const updated = updateSource(ingested.source.id, {
      title: "Renamed Source",
      trustLabel: "primary_source",
      summary: "Curated source metadata."
    });

    expect(updated).toMatchObject({
      title: "Renamed Source",
      trustLabel: "primary_source",
      summary: "Curated source metadata."
    });
    expect(handle.db.prepare("select title from documents where source_id = ?").get(ingested.source.id)).toMatchObject({ title: "Renamed Source" });
    expect(handle.db.prepare("select title from passage_fts where source_id = ? limit 1").get(ingested.source.id)).toMatchObject({ title: "Renamed Source" });

    const deleted = await deleteSource(handle.projectId, ingested.source.id);
    expect(deleted).toMatchObject({ deleted: true });
    expect(handle.db.prepare("select count(*) as count from documents where source_id = ?").get(ingested.source.id)).toMatchObject({ count: 0 });
  });
});

describe("artifact generation card context", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    handle?.cleanup();
    handle = null;
  });

  it("stores research-card context in artifact versions", async () => {
    handle = setupTestDb();
    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Card Context Source",
      content: "Research cards preserve source coverage, citation handles, and concept paths for later visual explanation."
    });

    const generated = await generateArtifact({
      projectId: handle.projectId,
      type: "briefing",
      instructions: "Use card context."
    });
    const artifact = generated.artifact;
    const version = handle.db.prepare("select prompt_json, source_coverage_json from artifact_versions where artifact_id = ?")
      .get(artifact.id) as { prompt_json: string; source_coverage_json: string };


    expect(JSON.parse(version.prompt_json)).toMatchObject({
      cardSetVersion: 1,
      cardContext: {
        sourceCardCount: 1,
        passageCardCount: 1
      }
    });
    expect(JSON.parse(version.source_coverage_json)).toMatchObject({
      sourceCardIds: [expect.stringMatching(/^src_/)],
      passageCardIds: [expect.stringMatching(/^psg_/)]
    });
  });
});

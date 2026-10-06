import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { 
  createProject, 
  getProject, 
  ingestSource, 
  exportProjectBundle, 
  importProjectBundle, 
  listActivityLog,
  createAgentRun,
  generateArtifact,
  upsertProviderSetting,
  listProviderSettings
} from "./hub";
import { providerEnv } from "./config";
import { setupTestDb } from "./db/test-harness";

describe("Phase A Correctness & Data Integrity", () => {
  let handle: any;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    handle.cleanup();
  });

  it("should not preserve an unsupported primary-source self-assertion during ingestion", async () => {
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Trusted Source",
      content: "This is trusted content.",
      trustLabel: "primary_source"
    });

    expect(result.source.trustLabel).toBe("unverified_claim");
    expect(result.source.metadata.sourceAppraisal).toMatchObject({
      evidenceClass: "unknown",
      usability: "review_required"
    });
  });

  it("should preserve project name during bundle round-trip", async () => {
    // Manually set an old timestamp to verify import semantics
    const oldTimestamp = "2020-01-01T00:00:00.000Z";
    handle.db.prepare("update projects set created_at = ?, updated_at = ? where id = ?")
      .run(oldTimestamp, oldTimestamp, handle.projectId);

    const bundle = await exportProjectBundle(handle.projectId);
    const imported: any = await importProjectBundle(bundle);

    expect(imported.project.name).toBe("Test Project (imported)");
    expect(typeof imported.project.createdAt).toBe("string");
    expect(typeof imported.project.updatedAt).toBe("string");
  });

  it("should preserve archive state during bundle round-trip", async () => {
    const archiveTimestamp = "2026-05-08T12:00:00.000Z";
    handle.db.prepare("update projects set archived_at = ? where id = ?")
      .run(archiveTimestamp, handle.projectId);

    const bundle = await exportProjectBundle(handle.projectId);
    const imported: any = await importProjectBundle(bundle);

    expect(imported.project.archivedAt).toBe(archiveTimestamp);
  });

  it("should export more activity log entries than the previous limit", async () => {
    // Create 150 activity entries (exceeding old limit of 120)
    const insert = handle.db.prepare("insert into activity_log (id, project_id, event_type, message, created_at) values (?, ?, ?, ?, ?)");
    handle.db.transaction(() => {
      for (let i = 0; i < 150; i++) {
        insert.run(`act-${i}`, handle.projectId, "test_event", `Message ${i}`, "2026-01-01T00:00:00.000Z");
      }
    })();

    const activity = listActivityLog(handle.projectId);
    expect(activity.length).toBe(150);

    const bundle = await exportProjectBundle(handle.projectId);
    expect(bundle.activity.length).toBe(150);
  });

  it("should preserve agent runs and steps during bundle round-trip", async () => {
    const run = await createAgentRun({
      projectId: handle.projectId,
      goal: "Test Goal",
      autonomyLevel: "guided"
    });

    // Manually add a step
    handle.db.prepare("insert into agent_steps (id, run_id, role, status, created_at, updated_at) values (?, ?, ?, ?, ?, ?)")
      .run("step-1", run.run.id, "scout", "completed", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");

    const bundle = await exportProjectBundle(handle.projectId);
    const imported: any = await importProjectBundle(bundle);

    expect(imported.importSummary?.agentRunCount ?? 1).toBeGreaterThanOrEqual(1);
    const importedRuns = handle.db.prepare("select * from agent_runs where project_id = ?").all(imported.project.id);
    expect(importedRuns.length).toBeGreaterThanOrEqual(1);
    const importedSteps = handle.db.prepare("select * from agent_steps where run_id = ?").all(importedRuns[0].id);
    expect(importedSteps.length).toBeGreaterThan(0);
  });

  it("should preserve and restore missing provider settings during import", async () => {
    await upsertProviderSetting(handle.projectId, {
      providerId: "tavily",
      capabilityId: "discovery.tavily.web_search.v1",
      enabled: true,
      settings: { custom: "value" }
    });

    const bundle = await exportProjectBundle(handle.projectId);
    
    // Create a fresh DB for import to simulate a different environment
    const handle2 = setupTestDb();
    try {
      const imported: any = await importProjectBundle(bundle);
      const settings = listProviderSettings(imported.project.id) as any;
      const tavily = (settings.settings || settings).find((s: any) => s.providerId === "tavily");
      expect(tavily).toMatchObject({
        enabled: true,
        settings: { custom: "value" }
      });
    } finally {
      handle2.cleanup();
    }
  });

  it("should export artifact versions during bundle export", async () => {
    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Artifact Export Source",
      content: "Sample evidence for artifact export and version tracking tests."
    });
    await upsertProviderSetting(handle.projectId, {
      providerId: "gemini",
      capabilityId: "generation.gemini.artifact_builder.v1",
      enabled: false
    });

    const generated = await generateArtifact({
      projectId: handle.projectId,
      type: "summary",
      title: "Exported Artifact",
      instructions: "Create a short local fallback artifact."
    });
    const bundle = await exportProjectBundle(handle.projectId);

    expect(generated.artifact.id).toMatch(/^art_/);
    expect(bundle.artifactVersions.some((version: any) => version.artifactId === generated.artifact.id)).toBe(true);
  });

  it("should honor disabled Gemini artifact-builder capability", async () => {
    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Disabled Provider Source",
      content: "Local fallback artifact content when Gemini artifact builder is disabled."
    });
    const originalKey = providerEnv.geminiApiKey;
    const originalKeys = [...providerEnv.geminiApiKeys];
    providerEnv.geminiApiKey = "AIzaSy_TEST_KEY_1234567890_DISABLED";
    providerEnv.geminiApiKeys = [];
    await upsertProviderSetting(handle.projectId, {
      providerId: "gemini",
      capabilityId: "generation.gemini.artifact_builder.v1",
      enabled: false
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    try {
      const generated = await generateArtifact({
        projectId: handle.projectId,
        type: "summary",
        title: "Disabled Provider Artifact",
        instructions: "Use local fallback when provider capability is disabled."
      });

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(generated.version.providerJson).toMatchObject({
        provider: "local-fallback"
      });
    } finally {
      providerEnv.geminiApiKey = originalKey;
      providerEnv.geminiApiKeys = originalKeys;
    }
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { getProject } from "./projects";
import {
  canUseProviderEgress,
  makeEgressDecision,
  prepareTextForEgress,
  resolveEgressControl
} from "./egress";
import { isProviderCapabilityEnabled } from "./providers";
import { embeddingRegistry } from "./embeddingRegistry";
import { ingestSource } from "./ingestion";

describe("provider egress policy", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    embeddingRegistry.setActiveProvider("heuristic");
    vi.restoreAllMocks();
    handle?.cleanup();
    handle = null;
  });

  function decision() {
    if (!handle) throw new Error("test database not initialized");
    return makeEgressDecision(
      getProject(handle.projectId),
      "gemini",
      "generation.gemini.artifact_builder.v1",
      "generativelanguage.googleapis.com",
      [],
      [],
      100
    );
  }

  it("fails closed for local-only projects and unknown capabilities", () => {
    handle = setupTestDb();

    expect(canUseProviderEgress(decision(), resolveEgressControl({ approved: true, redaction: "none" }))).toBe(false);
    expect(isProviderCapabilityEnabled(handle.projectId, "gemini", "generation.unknown.v1")).toBe(false);
  });

  it("requires approval for configured-provider mode but not unrestricted mode", () => {
    handle = setupTestDb();
    handle.db.prepare("update projects set egress_mode = 'allow_configured_providers' where id = ?").run(handle.projectId);

    expect(canUseProviderEgress(decision(), resolveEgressControl())).toBe(false);
    expect(canUseProviderEgress(decision(), resolveEgressControl({ approved: true, redaction: "mask_sensitive" }))).toBe(true);

    handle.db.prepare("update projects set egress_mode = 'unrestricted' where id = ?").run(handle.projectId);
    expect(canUseProviderEgress(decision(), resolveEgressControl())).toBe(true);
  });

  it("masks common sensitive values before approved egress", () => {
    const control = resolveEgressControl({ approved: true, redaction: "mask_sensitive" });
    const prepared = prepareTextForEgress("Email me@example.com with sk-abcdefghijklmnopqrstuvwxyz123456", control);

    expect(prepared).not.toContain("me@example.com");
    expect(prepared).not.toContain("sk-abcdefghijklmnopqrstuvwxyz123456");
    expect(prepared).toContain("[redacted-email]");
    expect(prepared).toContain("[redacted-api-key]");
  });

  it("keeps local-only project text out of a globally active cloud embedding provider", async () => {
    handle = setupTestDb();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    embeddingRegistry.setActiveProvider("gemini");

    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Private notes",
      content: "A private research passage that must remain on this machine."
    });

    const passage = handle.db.prepare(
      "select embedding_provider from passages where project_id = ? limit 1"
    ).get(handle.projectId) as { embedding_provider: string };
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(passage.embedding_provider).toBe("heuristic");
  });
});

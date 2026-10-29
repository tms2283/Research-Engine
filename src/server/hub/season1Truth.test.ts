import { createHash } from "node:crypto";
import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createProjectSchema, egressModeSchema, updateProjectSchema } from "../../shared/contracts";
import { deriveInstrumentReading } from "../../shared/instrument";
import { createApp } from "../app";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { simpleHash } from "../utils";
import { embeddingRegistry } from "./embeddingRegistry";
import {
  canUseProjectExternalEgress,
  canUseProviderEgress,
  makeEgressDecision,
  resolveEgressControl
} from "./egress";
import { ingestSource } from "./ingestion";
import { createProject, getProject, updateProject } from "./projects";
import { getPublicConfig } from "./publicConfig";
import { hybridSearch, listRetrievalAudits } from "./retrieval";

describe("season 1 truth", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    embeddingRegistry.setActiveProvider("heuristic");
    handle?.cleanup();
    handle = null;
  });

  it("rejects unrestricted in the product enum and the project settings path", () => {
    handle = setupTestDb();
    expect(egressModeSchema.safeParse("unrestricted").success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "Closed", egressMode: "unrestricted" }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ egressMode: "unrestricted" }).success).toBe(false);
    expect(() => createProject({ name: "Closed project", egressMode: "unrestricted" })).toThrow();
    const projectId = handle.projectId;
    expect(() => updateProject(projectId, { egressMode: "unrestricted" })).toThrow();
    expect(getProject(handle.projectId).egressMode).toBe("local_only");
  });

  it("records allow and deny for configured-provider calls and does not authorize a stored unrestricted value", () => {
    handle = setupTestDb();
    handle.db.prepare("update projects set egress_mode = 'allow_configured_providers' where id = ?").run(handle.projectId);
    const project = getProject(handle.projectId);
    const denied = makeEgressDecision(
      project,
      "gemini",
      "generation.gemini.artifact_builder.v1",
      "generativelanguage.googleapis.com",
      [],
      [],
      64,
      resolveEgressControl()
    );
    expect(canUseProviderEgress(denied, resolveEgressControl())).toBe(false);
    const allowed = makeEgressDecision(
      project,
      "gemini",
      "generation.gemini.artifact_builder.v1",
      "generativelanguage.googleapis.com",
      [],
      [],
      240,
      resolveEgressControl({ approved: true, redaction: "mask_sensitive" })
    );
    expect(canUseProviderEgress(allowed, resolveEgressControl({ approved: true, redaction: "mask_sensitive" }))).toBe(true);
    const rows = handle.db.prepare(
      "select provider_id, destination_host, byte_count, decision from egress_decisions order by byte_count"
    ).all() as Array<{ provider_id: string; destination_host: string; byte_count: number; decision: string }>;
    expect(rows).toEqual([
      { provider_id: "auto", destination_host: "model-router", byte_count: 64, decision: "deny" },
      { provider_id: "auto", destination_host: "model-router", byte_count: 240, decision: "allow" }
    ]);

    handle.db.prepare("update projects set egress_mode = 'unrestricted' where id = ?").run(handle.projectId);
    const stored = handle.db.prepare("select egress_mode from projects where id = ?").get(handle.projectId) as { egress_mode: string };
    expect(stored.egress_mode).toBe("unrestricted");
    const mapped = getProject(handle.projectId);
    expect(mapped.egressMode).toBe("local_only");
    expect(canUseProjectExternalEgress(mapped, resolveEgressControl({ approved: true, redaction: "none" }))).toBe(false);
    const legacy = { ...mapped };
    Object.assign(legacy, { egressMode: "unrestricted" });
    const legacyDecision = makeEgressDecision(
      legacy,
      "gemini",
      "generation.gemini.artifact_builder.v1",
      "generativelanguage.googleapis.com",
      [],
      [],
      96,
      resolveEgressControl({ approved: true, redaction: "none" })
    );
    expect(legacyDecision.allowed).toBe(true);
    expect(legacyDecision.externalAllowed).toBe(false);
    expect(canUseProviderEgress(legacyDecision, resolveEgressControl({ approved: true, redaction: "none" }))).toBe(false);
  });

  it("stores sha256 beside the legacy hash, labels the heuristic fingerprint, and still reads an old row by that hash", async () => {
    handle = setupTestDb();
    embeddingRegistry.setActiveProvider("gemini");
    const fresh = `${"A new ingested passage about zephyriumcontenttoken. ".repeat(12)}Measured outcomes stay on this machine.`;
    const ingested = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Fresh source",
      content: fresh
    });
    const expectedSha = `sha256:${createHash("sha256").update(Buffer.from(fresh, "utf8")).digest("hex")}`;
    expect(ingested.document.contentSha256).toBe(expectedSha);
    expect(ingested.source.hash).toBe(simpleHash(fresh));
    expect(ingested.source.metadata.legacyFingerprint).toBe("heuristic");
    expect(ingested.source.metadata.contentSha256).toBe(expectedSha);
    const passage = handle.db.prepare(
      "select embedding_provider, embedding_model from passages where project_id = ? limit 1"
    ).get(handle.projectId) as { embedding_provider: string; embedding_model: string };
    expect(passage.embedding_provider).toBe("heuristic");
    expect(passage.embedding_model).toBe("heuristic");

    const legacyText = `${"Legacy row remains readable through its rolling fingerprint legacyrowtoken. ".repeat(8)}End.`;
    const legacyHash = simpleHash(legacyText);
    const now = new Date().toISOString();
    const sourceId = "src_legacy_row";
    const documentId = "doc_legacy_row";
    const passageId = "psg_legacy_row";
    handle.db.prepare(`
      insert into sources (id, project_id, kind, title, hash, trust_label, status, metadata_json, created_at, updated_at)
      values (?, ?, 'text', 'Old source', ?, 'primary_source', 'ready', '{}', ?, ?)
    `).run(sourceId, handle.projectId, legacyHash, now, now);
    handle.db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, quality_score, created_at)
      values (?, ?, ?, 'Old source', 'text', 'pasted_text', 40, 1, ?)
    `).run(documentId, handle.projectId, sourceId, now);
    handle.db.prepare(`
      insert into passages (id, project_id, source_id, document_id, ordinal, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, 0, ?, 0, ?, 40)
    `).run(passageId, handle.projectId, sourceId, documentId, legacyText, legacyText.length);
    handle.db.prepare(`
      insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
      values (?, ?, ?, ?, 'Old source', ?)
    `).run(passageId, handle.projectId, documentId, sourceId, legacyText);

    const found = await hybridSearch({ projectId: handle.projectId, query: "legacyrowtoken", limit: 5 });
    expect(found.some((result) => result.content.includes("legacyrowtoken"))).toBe(true);
    const again = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Old source again",
      content: legacyText
    });
    expect(again.source.id).toBe(sourceId);
    const oldDocument = handle.db.prepare("select content_sha256 from documents where id = ?").get(documentId) as { content_sha256: string | null };
    expect(oldDocument.content_sha256).toBeNull();

    const audits = listRetrievalAudits(handle.projectId);
    expect(audits.length).toBeGreaterThan(0);
    for (const audit of audits) {
      expect(audit.provider).toMatchObject({ provider: "heuristic", model: "heuristic" });
      expect(JSON.stringify(audit.provider)).not.toContain("gemini");
      expect(JSON.stringify(audit.retrievalConfig)).not.toContain("gemini");
    }
  });

  it("does not return another project's passage after a project switch", async () => {
    handle = setupTestDb();
    const token = "zephyriumisolationtoken";
    const content = `${`Project alpha keeps ${token} inside its own library. `.repeat(10)}No other project may retrieve it.`;
    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Alpha only",
      content
    });
    const other = createProject({ name: "Project Beta" });
    const home = await hybridSearch({ projectId: handle.projectId, query: token, limit: 5 });
    const away = await hybridSearch({ projectId: other.id, query: token, limit: 5 });
    expect(home.some((result) => result.content.includes(token))).toBe(true);
    expect(away.some((result) => result.content.includes(token))).toBe(false);
    expect(away.map((result) => result.content).join("\n")).not.toContain(token);
  });

  it("fails closed on unsafe egress and does not mark the search complete", () => {
    const reading = deriveInstrumentReading({
      projectId: "prj_legacy",
      egressMode: "unrestricted",
      autonomyLevel: "full",
      sourceCount: 4,
      passageCount: 12,
      openClaimCount: 0,
      activeLineCount: 0,
      structuralGapCount: 0,
      graphStatus: "ok",
      dueCardCount: 0,
      refutedClaimCount: 0,
      focus: null
    });
    expect(reading.move.id).toBe("reconcile_egress");
    expect(reading.custody.agentMayFetch).toBe(false);
    expect(reading.custody.agentMayEgress).toBe(false);
    expect(reading.library.searchComplete).toBe(false);
    expect(reading.custody.brake).toMatch(/not a decision/);
  });

  it("does not mount a detector route or advertise unrestricted", async () => {
    handle = setupTestDb();
    const server = await listen();
    try {
      const detect = await request(server.baseUrl, "POST", "/api/detect", { text: "sample passage" });
      const aisDetect = await request(server.baseUrl, "POST", "/api/ais/detect", { text: "sample passage" });
      const humanize = await request(server.baseUrl, "POST", "/api/humanize", { text: "sample passage" });
      const config = await request(server.baseUrl, "GET", "/api/config/public");
      const created = await request(server.baseUrl, "POST", "/api/projects", {
        name: "No open egress",
        egressMode: "unrestricted"
      });
      for (const response of [detect, aisDetect, humanize]) {
        expect(response.status).toBe(404);
        expect(response.text.toLowerCase()).not.toContain("probability");
      }
      expect(config.status).toBe(200);
      expect(config.text).not.toContain("unrestricted");
      expect(config.text).not.toContain("/detect");
      expect(config.text).not.toContain("humanize");
      expect(created.status).toBe(400);
      const advertised = getPublicConfig("127.0.0.1:8787");
      expect(Object.keys(advertised.extensionEndpoints)).not.toContain("detect");
      expect(Object.keys(advertised.extensionEndpoints)).not.toContain("humanize");
      expect(advertised.extensionEndpoints.colleagueRegister).toContain("/colleague-register");
    } finally {
      await server.close();
    }
  });
});

function listen(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = createApp().listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not resolve the test server address."));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done, fail) => server.close((error) => (error ? fail(error) : done())))
      });
    });
    server.on("error", reject);
  });
}

function request(baseUrl: string, method: string, pathname: string, payload?: unknown): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const url = new URL(pathname, baseUrl);
    const req = http.request({
      method,
      hostname: url.hostname,
      port: Number(url.port),
      path: url.pathname,
      headers: {
        "content-type": "application/json",
        "content-length": body ? Buffer.byteLength(body).toString() : "0"
      }
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

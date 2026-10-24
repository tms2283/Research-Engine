import http from "node:http";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LegalDisclaimer } from "../../client/components/LegalDisclaimer";
import { FIRST_RUN_CONTRACT, GUIDED_CONTRACT } from "../../shared/deskContract";
import { sourceCardFacts } from "../../shared/sourceCard";
import { createApp } from "../app";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { createAgentRun, getAgentRun } from "./agents";
import { GEMINI_EMBEDDING_CAPABILITY, embedAndStorePassage } from "./embeddings";
import { embeddingRegistry } from "./embeddingRegistry";
import { ingestSource } from "./ingestion";
import { buildInstrumentReading } from "./instrument";
import { createProject } from "./projects";
import { buildResearchPacket } from "./researchPacket";
import { chatSources, listRetrievalAudits, passagesAnswerQuestion } from "./retrieval";
import { discoveryRegistry } from "./discoveryRegistry";

describe("utilization hour", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    vi.restoreAllMocks();
    embeddingRegistry.setActiveProvider("heuristic");
    handle?.cleanup();
    handle = null;
  });

  it("states the disclaimer and the source card", () => {
    const html = renderToStaticMarkup(createElement(LegalDisclaimer));
    expect(html.toLowerCase()).toContain("not legal, medical, or financial advice");
    expect(html.toLowerCase()).toContain("citation trail can be incomplete");
    expect(sourceCardFacts({ kind: "text", title: "Lab notes", uri: null, metadata: { warnings: ["short_text"] } })).toEqual({
      orientation: "text: Lab notes",
      accessClass: "local_file",
      warnings: ["short_text"]
    });
    expect(sourceCardFacts({ kind: "web", title: "Paper", uri: "https://example.test/paper" }).accessClass).toBe("remote_link");
  });

  it("cites an answer the file contains and refuses one it does not", async () => {
    handle = setupTestDb();
    const token = "zephyriumcontenttoken";
    await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Lab notes",
      content: `Laboratory notes record that ${token} binds under cold pressure in the sealed chamber.`
    });

    const reading = buildInstrumentReading(handle.projectId);
    expect(reading.library.searchComplete).toBe(false);
    expect(reading.custody.agentMayEgress).toBe(false);

    const answered = await chatSources({
      projectId: handle.projectId,
      question: `What do the sources say about ${token}?`
    });
    expect(answered.answer).toMatch(/\[S\d+\]/);
    expect(answered.answer.toLowerCase()).toContain("named model did not run");
    expect(answered.answer).not.toContain("GEMINI_API_KEY");
    expect(answered.auditId).toBeTruthy();
    const answeredAudit = listRetrievalAudits(handle.projectId).find((audit) => audit.id === answered.auditId);
    expect(answeredAudit?.provider).toMatchObject({ requestedProvider: "gemini", actualProvider: "local-fallback" });

    const refused = await chatSources({
      projectId: handle.projectId,
      question: "What is the capital of Atlantis according to these sources?"
    });
    expect(refused.grounding.warnings).toContain("not_in_sources");
    expect(refused.related).toEqual([]);
    expect(refused.answer.toLowerCase()).toContain("not in the sources");
    expect(refused.answer).not.toContain(token);

    const other = createProject({ name: "Second desk" });
    const leaked = await chatSources({
      projectId: other.id,
      question: `What do the sources say about ${token}?`
    });
    expect(leaked.answer.toLowerCase()).toContain("no evidence");
    expect(leaked.answer).not.toContain(token);
    expect(leaked.related).toEqual([]);

    const packet = buildResearchPacket({
      projectId: handle.projectId,
      question: `What do the sources say about ${token}?`,
      answer: answered.answer,
      auditId: answered.auditId
    });
    expect(packet.markdown).toContain("No provider was called");
    expect(packet.markdown).toContain("heuristic");
    expect(packet.markdown).not.toContain("GEMINI_API_KEY");
  });

  it("denies an unapproved embedder and names a model only when that embedder returns it", async () => {
    handle = setupTestDb();
    const ingested = await ingestSource({
      projectId: handle.projectId,
      kind: "text",
      title: "Embed notes",
      content: "A short local passage about cold pressure binding in the chamber."
    });
    const passage = handle.db.prepare("select id from passages where source_id = ?").get(ingested.source.id) as { id: string };
    embeddingRegistry.setActiveProvider("gemini");
    const calls: string[] = [];
    const embed = async (providerId: string, value: string) => {
      calls.push(providerId);
      if (providerId !== "heuristic") throw new Error(`unexpected live embed of ${value.slice(0, 12)}`);
      return { embedding: new Array(32).fill(0), model: "heuristic", provider: "heuristic" };
    };
    const denied = await embedAndStorePassage(passage.id, "cold pressure binding", { approved: false, embed });
    expect(denied.model).toBe("heuristic");
    expect(denied.provider).toBe("heuristic");
    expect(calls).toEqual(["heuristic"]);
    const denyRows = handle.db.prepare(
      "select decision, provider_id from egress_decisions where project_id = ?"
    ).all(handle.projectId) as Array<{ decision: string; provider_id: string }>;
    expect(denyRows.some((row) => row.decision === "allow")).toBe(false);
    expect(denyRows.some((row) => row.decision === "deny" && ["gemini", "auto"].includes(row.provider_id))).toBe(true);

    const stamp = new Date().toISOString();
    handle.db.prepare("update projects set egress_mode = 'allow_configured_providers' where id = ?").run(handle.projectId);
    handle.db.prepare(`
      insert into provider_settings (id, project_id, provider, capability, enabled, settings_json, created_at, updated_at)
      values ('pvset_embed_test', ?, 'gemini', ?, 1, '{}', ?, ?)
    `).run(handle.projectId, GEMINI_EMBEDDING_CAPABILITY, stamp, stamp);
    const approved = await embedAndStorePassage(passage.id, "cold pressure binding", {
      approved: true,
      embed: async (providerId) => {
        if (providerId === "heuristic") return { embedding: new Array(32).fill(0), model: "heuristic", provider: "heuristic" };
        return { embedding: new Array(32).fill(0.2), model: "text-embedding-004", provider: "gemini" };
      }
    });
    expect(approved.model).toBe("text-embedding-004");
    expect(approved.provider).toBe("gemini");
    const allowRows = handle.db.prepare(
      "select decision from egress_decisions where project_id = ? and decision = 'allow'"
    ).all(handle.projectId) as Array<{ decision: string }>;
    expect(allowRows.length).toBe(1);

    const missed = await embedAndStorePassage(passage.id, "cold pressure binding", {
      approved: true,
      embed: async () => ({ embedding: new Array(32).fill(0), model: "heuristic", provider: "heuristic" })
    });
    expect(missed.model).toBe("heuristic");
    const stored = handle.db.prepare("select embedding_model, embedding_provider from passages where id = ?").get(passage.id) as {
      embedding_model: string;
      embedding_provider: string;
    };
    expect(stored.embedding_model).toBe("heuristic");
    expect(stored.embedding_provider).toBe("heuristic");
  });

  it("keeps the in-app pipeline a script that reads the instrument before scout", async () => {
    handle = setupTestDb();
    const run = await createAgentRun({
      projectId: handle.projectId,
      goal: "Summarize the local notes",
      autonomyLevel: "guided"
    });
    const scout = run.steps[0];
    expect(scout?.role).toBe("scout");
    expect(scout?.inputJson).toMatchObject({
      pipeline: "fixed_script",
      catalog: "http_tools",
      contract: FIRST_RUN_CONTRACT,
      guided: GUIDED_CONTRACT,
      instrument: { searchComplete: false, agentMayEgress: false }
    });

    let paused = getAgentRun(run.run.id);
    for (let attempt = 0; attempt < 40 && paused.run.status !== "paused"; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      paused = getAgentRun(run.run.id);
    }
    const waiting = paused.steps.find((step) => step.status === "waiting_approval");
    expect(waiting?.role).toBe("scout");
    const findings = String(waiting?.outputJson["findings"] || "");
    expect(findings).toContain("Denied");
    expect(findings).toContain(FIRST_RUN_CONTRACT);
    expect(waiting?.outputJson["egressDenied"]).toBe(true);
  });

  it("runs an external session from the instrument and stops before an unapproved answer", async () => {
    handle = setupTestDb();
    vi.spyOn(discoveryRegistry, "discover").mockResolvedValue({
      results: [],
      diagnostics: {
        providers: [],
        coverageGaps: [],
        redundantRecordCount: 0,
        uniqueProviderCount: 0,
        selectedProviderCount: 0
      }
    });
    const server = await listen();
    try {
      const tools = await request(server.baseUrl, "GET", "/api/agent/tools");
      expect(tools.status).toBe(200);
      expect(tools.text).toContain("get_instrument");
      expect(tools.text).toContain(`/api/projects/:id/instrument`);

      const instrument = await request(server.baseUrl, "GET", `/api/projects/${handle.projectId}/instrument`);
      expect(instrument.status).toBe(200);
      expect(instrument.text).toContain("\"searchComplete\":false");
      expect(instrument.text).toContain("\"agentMayEgress\":false");

      const ingested = await request(server.baseUrl, "POST", `/api/projects/${handle.projectId}/sources`, {
        kind: "text",
        title: "Local note",
        content: "The sealed chamber records cold pressure binding and nothing about distant capitals."
      });
      expect(ingested.status).toBe(200);

      const found = await request(server.baseUrl, "POST", `/api/projects/${handle.projectId}/search`, {
        query: "cold pressure binding",
        limit: 5
      });
      expect(found.status).toBe(200);
      expect(found.text).toContain("cold pressure");

      const panel = await request(server.baseUrl, "POST", `/api/projects/${handle.projectId}/thinking/panel`, {
        prompt: "What would change the field if this survived?",
        shape: "breakthrough"
      });
      expect(panel.status).toBe(200);
      expect(panel.text).toContain("\"status\":\"delegate\"");

      const refused = await request(server.baseUrl, "POST", `/api/projects/${handle.projectId}/ask`, {
        question: "What is the capital of Atlantis according to these sources?",
        egress: { approved: true, redaction: "none" }
      });
      expect(refused.status).toBe(200);
      expect(refused.text).toContain("not_in_sources");
      expect(refused.text).not.toContain("text-embedding-004");
      expect(passagesAnswerQuestion("capital of Atlantis", [{ content: "cold pressure binding" }])).toBe(false);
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
      path: `${url.pathname}${url.search}`,
      headers: {
        "content-type": "application/json",
        ...(body ? { "content-length": Buffer.byteLength(body) } : {})
      }
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      res.on("end", () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

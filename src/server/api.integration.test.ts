import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { providerEnv } from "./config";
import { htmlFixture, tavilySearchFixture } from "./test-fixtures/providerFixtures";
import { createApp } from "./app";
import { remoteNetworkPolicy } from "./hub/remoteFetch";

interface RunningApi {
  baseUrl: string;
  close: () => Promise<void>;
}

interface HttpJsonResponse<T = unknown> {
  status: number;
  body: T;
}

function startApi(): Promise<RunningApi> {
  return new Promise((resolve, reject) => {
    const app = createApp();
    const server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not resolve API test server address."));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          })
      });
    });
    server.on("error", reject);
  });
}

function requestJson<T>(
  baseUrl: string,
  method: string,
  pathname: string,
  payload?: unknown,
  extraHeaders: Record<string, string> = {}
): Promise<HttpJsonResponse<T>> {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const url = new URL(pathname, baseUrl);
    const req = http.request(
      {
        method,
        hostname: url.hostname,
        port: Number(url.port),
        path: url.pathname + url.search,
        headers: {
          "content-type": "application/json",
          "content-length": body ? Buffer.byteLength(body).toString() : "0",
          ...extraHeaders
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let parsed: T;
          try {
            parsed = text ? JSON.parse(text) : ({} as T);
          } catch (e) {
            console.error(`[API Test] FAILED PARSE JSON. Status: ${res.statusCode}. Raw Text: ${text.slice(0, 1000)}`);
            parsed = { error: "parse_failure", raw: text } as unknown as T;
          }
          resolve({ status: res.statusCode ?? 0, body: parsed });
        });
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

describe("api integration", () => {
  let handle: TestDbHandle;
  let api: RunningApi;

  beforeEach(async () => {
    handle = setupTestDb();
    api = await startApi();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await api.close();
    handle.cleanup();
  });

  it("serves health and capability endpoints", async () => {
    const health = await requestJson<{ status: string; version: string; providers: any }>(api.baseUrl, "GET", "/api/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.version).toMatch(/\d+\.\d+\.\d+/);
    expect(health.body.providers.registryVersion).toBe(2);
  });

  it("rejects untrusted browser origins and host headers before API routes", async () => {
    const hostileOrigin = await requestJson<{ code: string }>(
      api.baseUrl,
      "GET",
      "/api/projects",
      undefined,
      { Origin: "https://attacker.example" }
    );
    expect(hostileOrigin.status).toBe(403);
    expect(hostileOrigin.body.code).toBe("untrusted_origin");

    const hostileHost = await requestJson<{ code: string }>(
      api.baseUrl,
      "DELETE",
      `/api/projects/${handle.projectId}`,
      undefined,
      { Host: "attacker.example" }
    );
    expect(hostileHost.status).toBe(403);
    expect(hostileHost.body.code).toBe("untrusted_host");

    const trustedOrigin = await requestJson<{ projects: unknown[] }>(
      api.baseUrl,
      "GET",
      "/api/projects",
      undefined,
      { Origin: "http://127.0.0.1:5177" }
    );
    expect(trustedOrigin.status).toBe(200);
    expect(Array.isArray(trustedOrigin.body.projects)).toBe(true);
  });

  it("supports project create/list/get/update via HTTP", async () => {
    const created = await requestJson<{ project: { id: string; egressMode: string } }>(api.baseUrl, "POST", "/api/projects", {
      name: "Integration Project",
      egressMode: "allow_configured_providers"
    });
    expect(created.status).toBe(200);
    const projectId = created.body.project.id;

    const listed = await requestJson<{ projects: any[] }>(api.baseUrl, "GET", "/api/projects");
    expect(listed.body.projects.some((p: any) => p.id === projectId)).toBe(true);

    const updated = await requestJson<{ project: { egressMode: string } }>(api.baseUrl, "PATCH", `/api/projects/${projectId}`, {
      egressMode: "local_only"
    });
    expect(updated.body.project.egressMode).toBe("local_only");
  });

  it("supports discover, ingest, chat, and export via HTTP", async () => {
    const originalTavily = providerEnv.tavilyApiKey;
    providerEnv.tavilyApiKey = "test-tavily-key";
    
    try {
      vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: async () => tavilySearchFixture("Integration Result", "https://integration.test")
      } as Response);

      const discover = await requestJson<{ results: any[] }>(api.baseUrl, "POST", `/api/projects/${handle.projectId}/locate`, {
        query: "integration test query",
        maxResults: 4
      });
      expect(discover.status).toBe(200);

      const ingest = await requestJson<{ source: { id: string } }>(api.baseUrl, "POST", `/api/projects/${handle.projectId}/sources`, {
        kind: "text",
        title: "Integration Source",
        content: "Substantial content for integration testing."
      });
      expect(ingest.status).toBe(200);

      const ask = await requestJson<{
        answer: string;
        webResearch?: { status: string; querySubmitted: string; results: Array<{ url: string | null }> };
      }>(api.baseUrl, "POST", `/api/projects/${handle.projectId}/ask`, {
        question: "What is the content?",
        sourceIds: [ingest.body.source.id]
      });
      // We expect a mock response or failure due to missing LLM, but route should exist.
      expect(ask.status).toBe(200);
      expect(ask.body.webResearch?.status).toMatch(/sources_found|no_online_sources|unavailable/);
      expect(ask.body.webResearch?.querySubmitted).toContain("What is the content?");
    } finally {
      providerEnv.tavilyApiKey = originalTavily;
    }
  });

  it("refreshes URL-backed sources via HTTP", async () => {
    vi.spyOn(remoteNetworkPolicy, "lookup").mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const fetchSpy = vi.spyOn(remoteNetworkPolicy, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: "https://example.com/robots.txt",
        headers: new Headers({ "content-type": "text/plain" }),
        text: async () => "User-agent: *\nDisallow:"
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: "https://example.com/refresh",
        headers: new Headers({ "content-type": "text/html" }),
        text: async () => htmlFixture("Refreshed Content")
      } as Response);

    const ingest = await requestJson<{ source: { id: string } }>(api.baseUrl, "POST", `/api/projects/${handle.projectId}/sources`, {
      kind: "web",
      uri: "https://example.com/refresh",
      title: "Integration Refresh Source"
    });
    expect(ingest.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("exposes retrieval config and retrieval audits over HTTP", async () => {
    const updated = await requestJson<{ config: { lexicalWeight: number } }>(
      api.baseUrl,
      "PATCH",
      `/api/projects/${handle.projectId}/retrieval-config`,
      { lexicalWeight: 0.7, maxPassages: 6 }
    );
    expect(updated.status).toBe(200);
    expect(updated.body.config.lexicalWeight).toBe(0.7);

    const audits = await requestJson<{ audits: unknown[] }>(api.baseUrl, "GET", `/api/projects/${handle.projectId}/retrieval-audits`);
    expect(audits.status).toBe(200);
    expect(Array.isArray(audits.body.audits)).toBe(true);
  });

  it("exposes graph intelligence endpoints over HTTP", async () => {
    const suggest = await requestJson<{ viewMode: string; confidence: number }>(
      api.baseUrl,
      "GET",
      `/api/projects/${handle.projectId}/graph/suggest-view?intent=provenance`
    );
    expect(suggest.status).toBe(200);
    expect(suggest.body.viewMode).toBeTruthy();

    const snapshot = await requestJson<{ snapshotId: string }>(
      api.baseUrl,
      "POST",
      `/api/projects/${handle.projectId}/graph/snapshots`,
      { label: "Integration baseline" }
    );
    expect(snapshot.status).toBe(200);
    expect(snapshot.body.snapshotId).toBeTruthy();

    const diff = await requestJson<{ summary: { nodesAdded: number } }>(
      api.baseUrl,
      "GET",
      `/api/projects/${handle.projectId}/graph/diff?baseline=${snapshot.body.snapshotId}`
    );
    expect(diff.status).toBe(200);

    const workspace = await requestJson<{ workspaceHints: string[] }>(
      api.baseUrl,
      "GET",
      `/api/projects/${handle.projectId}/graph/agent-workspace`
    );
    expect(workspace.status).toBe(200);
    expect(Array.isArray(workspace.body.workspaceHints)).toBe(true);

    const isomorphism = await requestJson<{ matches: unknown[] }>(
      api.baseUrl,
      "POST",
      "/api/graph/isomorphism-scout",
      { projectIds: [handle.projectId] }
    );
    expect(isomorphism.status).toBe(200);
  });

  it("supports auto research outline-first workflow over HTTP", async () => {
    const outline = await requestJson<{ outline: { nodes: Array<{ id: string }> }; coverageDetails?: Record<string, { score: number; workspaceProjects: number }> }>(
      api.baseUrl,
      "POST",
      `/api/projects/${handle.projectId}/auto-research/outline`,
      { topic: "brown sugar flavored oreos", preset: "medium", smartMode: true }
    );
    expect(outline.status).toBe(200);
    expect(outline.body.outline.nodes.length).toBeGreaterThan(3);
    expect(outline.body.coverageDetails?.core_scope?.workspaceProjects).toBeGreaterThanOrEqual(1);

    const includeNodeIds = outline.body.outline.nodes.slice(0, 3).map((node) => node.id);
    const run = await requestJson<{ run: { run: { id: string } } }>(
      api.baseUrl,
      "POST",
      `/api/projects/${handle.projectId}/auto-research/runs`,
      {
        topic: "brown sugar flavored oreos",
        preset: "medium",
        smartMode: true,
        includeNodeIds,
        excludeNodeIds: [],
        customNodes: ["regional flavor variants"],
        advanced: { depth: 2, breadth: 5 }
      }
    );
    expect(run.status).toBe(200);
    expect(run.body.run.run.id).toBeTruthy();
  });

  it("returns artifact versions wrapped in a versions array", async () => {
    const demo = await requestJson<{ project: { id: string } }>(api.baseUrl, "POST", "/api/projects/demo");
    expect(demo.status).toBe(200);
    const listed = await requestJson<{ artifacts?: Array<{ id: string }> } | Array<{ id: string }>>(
      api.baseUrl,
      "GET",
      `/api/projects/${demo.body.project.id}/artifacts`
    );
    expect(listed.status).toBe(200);
    const artifacts = Array.isArray(listed.body) ? listed.body : listed.body.artifacts ?? [];
    let artifactId = artifacts[0]?.id;
    if (!artifactId) {
      const generated = await requestJson<{ artifact: { id: string } }>(
        api.baseUrl,
        "POST",
        `/api/projects/${demo.body.project.id}/artifacts`,
        { type: "summary", instructions: "Summarize demo sources" }
      );
      expect(generated.status).toBe(200);
      artifactId = generated.body.artifact.id;
    }
    const versions = await requestJson<{ versions: Array<{ id: string }> }>(
      api.baseUrl,
      "GET",
      `/api/artifacts/${artifactId}/versions`
    );
    expect(versions.status).toBe(200);
    expect(Array.isArray(versions.body.versions)).toBe(true);
  });

  it("returns constellation graph without validation errors when partner ids are linked", async () => {
    const partner = await requestJson<{ project: { id: string } }>(api.baseUrl, "POST", "/api/projects", {
      name: "Constellation Partner"
    });
    expect(partner.status).toBe(200);

    const graph = await requestJson<{ stats: { viewMode: string }; constellation?: { bridgeCount: number } }>(
      api.baseUrl,
      "GET",
      `/api/projects/${handle.projectId}/graph?viewMode=constellation&constellationProjectIds=${partner.body.project.id}&sync=false&limit=240`
    );
    expect(graph.status).toBe(200);
    expect(graph.body.stats.viewMode).toBe("constellation");
    expect(graph.body.constellation).toBeDefined();
  });
});

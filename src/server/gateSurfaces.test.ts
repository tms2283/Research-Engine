import http from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";

interface RunningApi {
  baseUrl: string;
  port: number;
  close: () => Promise<void>;
}

function startApi(): Promise<RunningApi> {
  return new Promise((resolve, reject) => {
    const server = createApp().listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not resolve API test server address."));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        port: address.port,
        close: () => new Promise((done, fail) => {
          server.close((error) => (error ? fail(error) : done()));
        })
      });
    });
    server.on("error", reject);
  });
}

function request(
  port: number,
  method: string,
  pathname: string,
  payload?: unknown,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const req = http.request(
      {
        method,
        hostname: "127.0.0.1",
        port,
        path: pathname,
        headers: {
          host: headers.host ?? `127.0.0.1:${port}`,
          "content-type": "application/json",
          "content-length": body ? Buffer.byteLength(body).toString() : "0",
          ...headers
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let parsed: Record<string, unknown> = {};
          try {
            parsed = text ? JSON.parse(text) as Record<string, unknown> : {};
          } catch {
            parsed = { raw: text };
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

describe("versioned local API surfaces", () => {
  let handle: TestDbHandle;
  let api: RunningApi;

  beforeEach(async () => {
    handle = setupTestDb();
    api = await startApi();
  });

  afterEach(async () => {
    await api.close();
    handle.cleanup();
  });

  it("serves a versioned /api health route on loopback", async () => {
    const health = await request(api.port, "GET", "/api/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("mounts /api/ais and /api/pop on the versioned contract", async () => {
    const define = await request(api.port, "POST", "/api/ais/define", {});
    const pop = await request(api.port, "POST", "/api/pop/capture", {});
    expect(define.status).toBe(200);
    expect(typeof define.body.definition).toBe("string");
    expect(pop.status).not.toBe(404);
    expect(pop.status).toBeGreaterThanOrEqual(400);
  });

  it("refuses an untrusted host before any route runs", async () => {
    const refused = await request(api.port, "GET", "/api/health", undefined, {
      host: "evil.example"
    });
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("untrusted_host");
  });
});

#!/usr/bin/env node
/**
 * Thin MCP-style stdio bridge over Scholar's agent tool catalog.
 * Not a full MCP SDK server — speaks a minimal JSON-RPC subset:
 *   initialize, tools/list, tools/call
 *
 * Configure:
 *   SCHOLAR_API_URL=http://127.0.0.1:8787/api
 *   SCHOLAR_PROJECT_ID=<optional default project>
 *
 * Cursor/Claude can wrap this as a custom stdio MCP server once the host
 * accepts the subset, or agents can call the HTTP APIs directly via /agent/tools.
 */

import readline from "node:readline";

const baseUrl = (process.env.SCHOLAR_API_URL || "http://127.0.0.1:8787/api").replace(/\/$/, "");
const defaultProjectId = process.env.SCHOLAR_PROJECT_ID || "";

function respond(id, result) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
}

function respondError(id, code, message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } })}\n`);
}

async function fetchJson(path, init) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers || {})
    }
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  if (!response.ok) {
    throw new Error(body?.error || body?.message || `${response.status} ${path}`);
  }
  return body;
}

function fillPath(template, args = {}) {
  return template.replace(/:([A-Za-z]+)|\{([A-Za-z]+)\}/g, (_, a, b) => {
    const key = a || b;
    const value = args[key] ?? (key === "id" || key === "projectId" ? args.projectId || defaultProjectId : undefined);
    if (value == null || value === "") throw new Error(`Missing path param ${key}`);
    return encodeURIComponent(String(value));
  });
}

async function listTools() {
  const catalog = await fetchJson("/agent/tools");
  return (catalog.tools || []).map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema || { type: "object", additionalProperties: true },
    _meta: { path: tool.path, method: tool.method }
  }));
}

async function callTool(name, args = {}) {
  const catalog = await fetchJson("/agent/tools");
  const tool = (catalog.tools || []).find((entry) => entry.name === name);
  if (!tool) throw new Error(`Unknown tool: ${name}`);
  const projectId = args.projectId || defaultProjectId;
  const pathArgs = { ...args, projectId, id: args.id || args.lineId || projectId };
  let path = fillPath(tool.path.replace(/^\/api/, ""), pathArgs);
  if (tool.method === "GET" && name === "get_research_line" && args.view) {
    path += `${path.includes("?") ? "&" : "?"}view=${encodeURIComponent(args.view)}`;
  }
  if (tool.method === "GET") {
    return fetchJson(path);
  }
  return fetchJson(path, { method: tool.method || "POST", body: JSON.stringify({ ...args, projectId }) });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", async (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = message;
  try {
    if (method === "initialize") {
      respond(id, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "scholar-agent-substrate", version: "1.0.0" }
      });
      return;
    }
    if (method === "notifications/initialized") return;
    if (method === "tools/list") {
      const tools = await listTools();
      respond(id, { tools: tools.map(({ _meta, ...rest }) => rest) });
      return;
    }
    if (method === "tools/call") {
      const result = await callTool(params?.name, params?.arguments || {});
      respond(id, {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        structuredContent: result
      });
      return;
    }
    respondError(id, -32601, `Method not found: ${method}`);
  } catch (error) {
    respondError(id, -32000, error instanceof Error ? error.message : String(error));
  }
});

process.stderr.write(`scholar-mcp: bridging ${baseUrl}\n`);

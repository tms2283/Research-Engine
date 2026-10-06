import { listAgentTools } from "./agentCapabilities";

/** Minimal OpenAPI 3.1 document generated from the agent tool catalog. */
export function buildAgentOpenApi() {
  const tools = listAgentTools();
  const paths: Record<string, unknown> = {};

  for (const tool of tools) {
    const pathKey = tool.path.replace(/:([A-Za-z]+)/g, "{$1}");
    const method = tool.method.toLowerCase();
    const existing = (paths[pathKey] as Record<string, unknown>) || {};
    existing[method] = {
      operationId: tool.name,
      summary: tool.description,
      tags: ["agent"],
      "x-scholar": {
        kind: tool.kind,
        requiresEgress: tool.requiresEgress,
        refusesUngrounded: tool.refusesUngrounded
      },
      requestBody: method === "get"
        ? undefined
        : {
            required: true,
            content: {
              "application/json": {
                schema: tool.inputSchema
              }
            }
          },
      responses: {
        "200": {
          description: "Success",
          content: {
            "application/json": {
              schema: { type: "object", additionalProperties: true }
            }
          }
        }
      }
    };
    paths[pathKey] = existing;
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Scholar Agent Substrate",
      version: "1.0.0",
      description:
        "Track A agent API. Operating contract: claim only what Scholar can ground; persist only with provenance."
    },
    servers: [{ url: "http://127.0.0.1:8787" }],
    paths
  };
}

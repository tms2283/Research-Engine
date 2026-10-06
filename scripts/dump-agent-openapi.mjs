/**
 * Dump Scholar agent OpenAPI to docs/generated/agent-openapi.json
 * Requires API server OR imports via tsx through a tiny bootstrap.
 * Prefer live API when running: SCHOLAR_API_URL=http://127.0.0.1:8787/api node scripts/dump-agent-openapi.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const baseUrl = (process.env.SCHOLAR_API_URL || "http://127.0.0.1:8787/api").replace(/\/$/, "");
const outPath = path.resolve("docs/generated/agent-openapi.json");

const response = await fetch(`${baseUrl}/agent/openapi.json`);
if (!response.ok) {
  console.error(`Failed to fetch OpenAPI from ${baseUrl}/agent/openapi.json (${response.status})`);
  console.error("Start the API (`npm run dev:api`) then retry.");
  process.exit(1);
}
const doc = await response.json();
await mkdir(path.dirname(outPath), { recursive: true });
await writeFile(outPath, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
console.log(`Wrote ${outPath} (${Object.keys(doc.paths || {}).length} paths)`);

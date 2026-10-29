import {
  classifyRoutedTask,
  completeLocal,
  completeWithClaude,
  completeWithGrok,
  type CognitionResult
} from "./cognition";

/** Fields that must never ride along on a source-free model request. */
export const PRIVATE_FIELDS = [
  "passage",
  "passages",
  "book",
  "continuity",
  "continuityBook",
  "tool",
  "tools",
  "toolAccess",
  "workspace",
  "workspaceAccess"
] as const;

export const SOURCE_FREE_ROUTES = ["claude", "grok", "local"] as const;
export type SourceFreeRouteName = (typeof SOURCE_FREE_ROUTES)[number];

const ALLOWED_KEYS = new Set(["prompt", "publicSnippets", "routes"]);
const PRIVATE = new Set(PRIVATE_FIELDS.map((name) => name.toLowerCase()));

export class SourceFreeRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceFreeRejected";
  }
}

export interface SourceFreeRunners {
  claude: (prompt: string) => Promise<CognitionResult | null>;
  grok: (prompt: string) => Promise<CognitionResult | null>;
  local: (prompt: string) => Promise<CognitionResult | null>;
}

export function assertSourceFreeBody(body: unknown): { prompt: string; publicSnippets: string[] } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new SourceFreeRejected("source-free request must be an object");
  }
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (PRIVATE.has(key.toLowerCase()) || !ALLOWED_KEYS.has(key)) {
      throw new SourceFreeRejected(`private or unexpected field refused: ${key}`);
    }
  }
  const nested = findPrivate(record);
  if (nested) throw new SourceFreeRejected(`private field refused: ${nested}`);
  const prompt = record.prompt;
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 8_000) {
    throw new SourceFreeRejected("prompt must be 1 to 8,000 characters");
  }
  const snippets = record.publicSnippets;
  if (!Array.isArray(snippets) || snippets.some((item) => typeof item !== "string")) {
    throw new SourceFreeRejected("publicSnippets must be an array of strings");
  }
  const routes = record.routes;
  if (!Array.isArray(routes) || routes.length !== SOURCE_FREE_ROUTES.length
    || SOURCE_FREE_ROUTES.some((name, index) => routes[index] !== name)) {
    throw new SourceFreeRejected("routes must name claude, grok, and local");
  }
  return {
    prompt: prompt.trim(),
    publicSnippets: snippets.map((item) => item.trim()).filter(Boolean).slice(0, 8)
  };
}

export function localRouteText(prompt: string): string {
  return `Local route. Working from the question only: ${prompt.trim().slice(0, 1_000)}`;
}

export function routeOrder(prompt: string): SourceFreeRouteName[] {
  const task = classifyRoutedTask(prompt);
  if (task === "coding") return ["claude", "grok", "local"];
  if (task === "routine") return ["local"];
  return ["grok", "claude", "local"];
}

export async function routeSourceFree(
  body: unknown,
  runners: SourceFreeRunners = defaultRunners
): Promise<{ route: SourceFreeRouteName; text: string; bridge: "available" }> {
  const request = assertSourceFreeBody(body);
  const prompt = request.publicSnippets.length
    ? `${request.prompt}\n\nPublic snippets:\n${request.publicSnippets.join("\n")}`
    : request.prompt;
  for (const route of routeOrder(request.prompt)) {
    const result = await runQuiet(runners[route], prompt);
    if (result?.text.trim()) return { route, text: result.text.trim(), bridge: "available" };
  }
  return { route: "local", text: localRouteText(request.prompt), bridge: "available" };
}

const defaultRunners: SourceFreeRunners = {
  claude: (prompt) => completeWithClaude(prompt),
  grok: (prompt) => completeWithGrok(prompt),
  local: (prompt) => completeLocal(prompt)
};

async function runQuiet(
  run: (prompt: string) => Promise<CognitionResult | null>,
  prompt: string
): Promise<CognitionResult | null> {
  try {
    return await run(prompt);
  } catch {
    return null;
  }
}

function findPrivate(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findPrivate(item);
      if (found) return found;
    }
    return null;
  }
  if (!value || typeof value !== "object") return null;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (PRIVATE.has(key.toLowerCase())) return key;
    const found = findPrivate(child);
    if (found) return found;
  }
  return null;
}

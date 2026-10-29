import { providerEnv } from "../config";
import { clampText } from "./common";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * CognitionProvider — the model-agnostic text-generation seam (Tier A1).
 *
 * Every LLM call in the hub routes through this registry instead of a
 * hard-coded Gemini call. Swapping Gemini for a local model (LM Studio today;
 * CECA/OWM/WEAVER/Hybrid adapters later) is a config change
 * (RCC_COGNITION_PROVIDER), not a rewrite.
 *
 * Invariants (Scholar laws):
 * - Fail closed on egress: providers with `egress: true` are never invoked
 *   without an explicit ProviderCallAuthorization.
 * - Honest degradation: failures are recorded per provider and surfaced via
 *   listCognitionProviders(); a null result means "use the deterministic
 *   fallback", never a fabricated answer.
 */

export interface CognitionOptions {
  temperature?: number;
  maxOutputTokens?: number;
  model?: string;
}

export interface CognitionResult {
  text: string;
  provider: string;
  model: string;
}

export interface CognitionAuthorization {
  allowed: true;
  /** Cloud-capable routes may use this only after project egress approval. */
  remoteAllowed?: boolean;
  externalRedaction?: "none" | "mask_sensitive";
}

export interface CognitionProvider {
  id: string;
  name: string;
  /** True when calling this provider sends data off this machine. */
  egress: boolean;
  configured: () => boolean;
  complete: (prompt: string, options?: CognitionOptions, authorization?: CognitionAuthorization) => Promise<CognitionResult | null>;
}

interface CognitionProviderState {
  status: "unknown" | "operational" | "degraded";
  consecutiveFailures: number;
  lastError?: string;
  lastFailureAt?: string;
  lastSuccessAt?: string;
  warningEmitted: boolean;
}

export class CognitionRegistry {
  private providers = new Map<string, CognitionProvider>();
  private states = new Map<string, CognitionProviderState>();
  private activeProviderId = "auto";

  register(provider: CognitionProvider) {
    this.providers.set(provider.id, provider);
    this.states.set(provider.id, {
      status: provider.id === "none" ? "operational" : "unknown",
      consecutiveFailures: 0,
      warningEmitted: false
    });
  }

  setActiveProvider(id: string) {
    if (!this.providers.has(id)) throw new Error(`Cognition provider ${id} not found`);
    this.activeProviderId = id;
  }

  get activeProvider(): CognitionProvider {
    const provider = this.providers.get(this.activeProviderId);
    if (!provider) throw new Error(`Cognition provider ${this.activeProviderId} not found`);
    return provider;
  }

  /**
   * Route a completion through the active provider.
   * Returns null (deterministic-fallback signal) when the provider is not
   * configured, not authorized for egress, or fails. Never throws.
   */
  async complete(
    prompt: string,
    options?: CognitionOptions,
    authorization?: CognitionAuthorization
  ): Promise<CognitionResult | null> {
    const provider = this.activeProvider;
    if (provider.id === "none") return null;
    if (provider.egress && !authorization?.allowed) return null;
    if (!provider.configured()) return null;
    try {
      const result = await provider.complete(prompt, options, authorization);
      if (result && result.text.trim()) {
        this.markSuccess(provider.id);
        return result;
      }
      return null;
    } catch (error) {
      this.markFailure(provider.id, error);
      const state = this.states.get(provider.id);
      if (state && !state.warningEmitted) {
        state.warningEmitted = true;
        console.warn(
          `Cognition provider ${provider.id} degraded; deterministic fallback in effect: ${errorMessage(error)}`
        );
      }
      return null;
    }
  }

  /** Run the registered loopback provider directly, regardless of the active route. */
  async completeLocal(prompt: string, options?: CognitionOptions): Promise<CognitionResult | null> {
    const provider = this.providers.get("local");
    if (!provider || !provider.configured()) return null;
    try {
      const result = await provider.complete(prompt, options, { allowed: true, remoteAllowed: false });
      if (result && result.text.trim()) {
        this.markSuccess(provider.id);
        return result;
      }
      return null;
    } catch (error) {
      this.markFailure(provider.id, error);
      return null;
    }
  }

  listProviders() {
    return Array.from(this.providers.values()).map((p) => ({
      id: p.id,
      name: p.name,
      egress: p.egress,
      configured: p.configured(),
      active: p.id === this.activeProviderId,
      status: this.states.get(p.id)?.status ?? "unknown",
      consecutiveFailures: this.states.get(p.id)?.consecutiveFailures ?? 0,
      lastError: this.states.get(p.id)?.lastError,
      lastFailureAt: this.states.get(p.id)?.lastFailureAt,
      lastSuccessAt: this.states.get(p.id)?.lastSuccessAt
    }));
  }

  private markSuccess(id: string) {
    const state = this.states.get(id);
    if (!state) return;
    state.status = "operational";
    state.consecutiveFailures = 0;
    state.lastError = undefined;
    state.lastSuccessAt = new Date().toISOString();
    state.warningEmitted = false;
  }

  private markFailure(id: string, error: unknown) {
    const state = this.states.get(id);
    if (!state) return;
    state.status = "degraded";
    state.consecutiveFailures += 1;
    state.lastError = errorMessage(error);
    state.lastFailureAt = new Date().toISOString();
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function geminiApiKeys(): string[] {
  if (!providerEnv.geminiApiKey) return [];
  return providerEnv.geminiApiKey.split(",").map((k) => k.trim()).filter(Boolean);
}

type RoutedTask = "routine" | "coding" | "reasoning" | "creative";

export function classifyRoutedTask(prompt: string): RoutedTask {
  const taskText = prompt.split(/\n(?:Passages|Sources):/i, 1)[0] ?? prompt;
  const head = taskText.slice(0, 1800).toLowerCase();
  if (/\b(refactor|implement|debug|fix the bug|write code|coding task|repository|codebase|typescript|python|compile|migration|api endpoint|architecture review|ship this feature|change the code)\b/.test(head)
    || /\b(create|write|edit|update|modify)\b.{0,100}\b(code|file|function|test|module|script|api|repo|component)\b/.test(head)) return "coding";
  if (/\b(prove|theorem|formal reasoning|multi-step|derive|causal inference|tradeoffs|compare|contrast|counterexample|falsif|deep reasoning|hard problem|high-stakes|medical|legal|financial|not sure how|unclear requirements|ambiguous|evaluate|analyze|synthesize|recommend|strategy|architecture|design)\b/.test(head)) return "reasoning";
  if (/\b(brainstorm|invent|original concept|creative direction|story|fiction|poem|imaginative|novel approach|cross-domain synthesis|design a world|generate ideas|dialogue|narration|creative script)\b/.test(head)) return "creative";
  if (head.length > 900 && (head.match(/[.!?]/g)?.length ?? 0) > 5) return "reasoning";
  return "routine";
}

let ollamaCatalogCache: { expiresAt: number; models: Array<{ name: string; size?: number }> } | undefined;

async function installedLocalModels(): Promise<Array<{ name: string; size?: number }>> {
  if (ollamaCatalogCache && ollamaCatalogCache.expiresAt > Date.now()) return ollamaCatalogCache.models;
  try {
    const endpoint = new URL(providerEnv.localLlmBaseUrl);
    if (!isLoopbackHost(endpoint.hostname)) return [];
    endpoint.pathname = "/api/tags";
    endpoint.search = "";
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return [];
    const data = await response.json() as { models?: Array<{ name?: string; size?: number }> };
    const models = (data.models ?? []).filter((model): model is { name: string; size?: number } => typeof model.name === "string");
    ollamaCatalogCache = { expiresAt: Date.now() + 60_000, models };
    return models;
  } catch {
    return [];
  }
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "::1" || /^127(?:\.\d{1,3}){3}$/.test(host);
}

function chooseLocalModel(task: RoutedTask, models: Array<{ name: string; size?: number }>): string {
  if (!models.length) return providerEnv.localLlmModel;
  const candidates = models.map((model) => ({ ...model, lower: model.name.toLowerCase() }));
  const choose = (pattern: RegExp, preferSmall = false) => {
    const matches = candidates.filter((model) => pattern.test(model.lower));
    matches.sort((a, b) => preferSmall
      ? (a.size ?? Number.MAX_SAFE_INTEGER) - (b.size ?? Number.MAX_SAFE_INTEGER)
      : (b.size ?? 0) - (a.size ?? 0));
    return matches[0]?.name;
  };
  if (task === "coding") return choose(/coder|codestral|devstral/) ?? choose(/deepseek-r1|qwen|gemma/);
  if (task === "reasoning") return choose(/deepseek-r1|qwq|reason/) ?? choose(/phi4|qwen3\.5|gemma4/);
  if (task === "creative") return choose(/gemma4|qwen3\.5|llama3\.3|mistral/) ?? choose(/qwen|llama/);
  return choose(/gemma3:4b|phi3|qwen2\.5:3b|llama3\.2:3b/, true) ?? choose(/qwen3\.5|gemma4|llama3\.1/, true);
}

function findClaudeExecutable(): string | null {
  const extensions = process.platform === "win32" ? [".exe", ".cmd", ".bat"] : [""];
  for (const directory of (process.env.PATH ?? "").split(path.delimiter)) {
    for (const extension of extensions) {
      const candidate = path.join(directory.replace(/^"|"$/g, ""), `claude${extension}`);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch { /* try the next PATH entry */ }
    }
  }
  return null;
}

export async function completeWithClaude(prompt: string): Promise<CognitionResult | null> {
  const executable = findClaudeExecutable();
  if (!executable) return null;
  // The CLI is used as a text model only: no tools, no persisted session,
  // bounded to one turn, and never given a project working directory.
  const run = (model: "opus" | "sonnet") => new Promise<CognitionResult | null>((resolve, reject) => {
    const args = ["-p", "--output-format", "json", "--model", model, "--max-turns", "1", "--tools", "", "--no-session-persistence"];
    if (model === "opus") args.push("--effort", "max");
    // npm installs Claude Code as a .cmd shim on Windows, which requires the
    // platform command processor. All arguments are fixed here; user content
    // is sent over stdin, never interpolated into a command string.
    const child = spawn(executable, args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      shell: process.platform === "win32"
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (result: CognitionResult | null, error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error); else resolve(result);
    };
    const timeout = setTimeout(() => {
      child.kill();
      finish(null, new Error("Claude CLI request timed out"));
    }, 120_000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > 1_000_000) {
        child.kill();
        finish(null, new Error("Claude CLI response exceeded the output limit"));
      }
    });
    child.stderr.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4_000); });
    child.on("error", (error) => finish(null, error));
    child.on("close", (code) => {
      if (code !== 0) return finish(null, new Error(stderr.trim() || `Claude CLI exited with code ${code}`));
      try {
        const data = JSON.parse(stdout) as { result?: string; is_error?: boolean; model?: string };
        const text = data.is_error ? "" : data.result?.trim();
        finish(text ? { text, provider: "claude-cli", model: data.model || model } : null);
      } catch {
        finish(null, new Error("Claude CLI returned an unreadable response"));
      }
    });
    child.stdin.end(prompt);
  });
  try {
    return await run("opus").then((result) => result ?? run("sonnet"));
  } catch {
    try { return await run("sonnet"); } catch { return null; }
  }
}

function findOpenClawRuntime(): { node: string; entrypoint: string } | null {
  const npmRoot = process.platform === "win32" && process.env.APPDATA
    ? path.join(process.env.APPDATA, "npm")
    : process.env.NPM_CONFIG_PREFIX || "";
  const entrypoint = path.join(npmRoot, "node_modules", "openclaw", "openclaw.mjs");
  const node = process.platform === "win32" ? path.join(npmRoot, "node.exe") : process.execPath;
  try {
    if (fs.statSync(entrypoint).isFile() && fs.statSync(node).isFile()) return { node, entrypoint };
  } catch { /* OpenClaw subscription routing is optional; use local fallback if unavailable. */ }
  return null;
}

export async function completeWithGrok(prompt: string): Promise<CognitionResult | null> {
  const runtime = findOpenClawRuntime();
  if (!runtime) return null;
  // OpenClaw's model-run capability creates a one-shot, prompt-only request.
  // It uses the saved xAI subscription auth without exposing the agent's tools,
  // workspace, transcript, or bundled MCP servers to Scholar.
  const args = [runtime.entrypoint, "infer", "model", "run", "--gateway", "--agent", "main", "--model", "xai/grok-4.7", "--prompt", prompt, "--json"];
  return new Promise((resolve) => {
    const child = spawn(runtime.node, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, shell: false });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (result: CognitionResult | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };
    const timeout = setTimeout(() => {
      child.kill();
      finish(null);
    }, 150_000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > 1_000_000) {
        child.kill();
        finish(null);
      }
    });
    child.stderr.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4_000); });
    child.on("error", () => finish(null));
    child.on("close", (code) => {
      if (code !== 0) {
        if (stderr.trim()) console.warn(`Grok subscription route unavailable: ${stderr.trim().slice(-500)}`);
        return finish(null);
      }
      try {
        const data = JSON.parse(stdout) as {
          outputs?: Array<{ text?: string }>;
          provider?: string;
          model?: string;
          error?: string;
        };
        const text = data.outputs?.map((output) => output.text || "").join("\n").trim();
        finish(text ? { text, provider: data.provider || "xai-oauth", model: data.model || "grok-4.7" } : null);
      } catch {
        finish(null);
      }
    });
  });
}

function redactForExternalModel(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[redacted-email]")
    .replace(/AIza[0-9A-Za-z-_]{16,}/g, "[redacted-api-key]")
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{20,}\b/g, "[redacted-api-key]");
}

function isLoopbackLocalEndpoint(): boolean {
  try {
    const hostname = new URL(providerEnv.localLlmBaseUrl).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return hostname === "localhost" || hostname === "::1" || /^127(?:\.\d{1,3}){3}$/.test(hostname);
  } catch {
    return false;
  }
}

export const cognitionRegistry = new CognitionRegistry();

// 1. Gemini (cloud) — preserves the exact retry/quota semantics of the
// previous hard-coded callGemini implementation.
cognitionRegistry.register({
  id: "gemini",
  name: "Google Gemini (Cloud)",
  egress: true,
  configured: () => geminiApiKeys().length > 0,
  complete: async (prompt, options) => {
    const keys = geminiApiKeys();
    const promptAttempts = [prompt, clampText(prompt, 14000)];
    for (const key of keys) {
      for (let attempt = 0; attempt < promptAttempts.length; attempt += 1) {
        const promptText = promptAttempts[attempt] ?? prompt;
        try {
          const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: promptText }] }],
              generationConfig: {
                temperature: options?.temperature ?? 0.3,
                maxOutputTokens: attempt === 0 ? (options?.maxOutputTokens ?? 1200) : Math.max(280, Math.floor((options?.maxOutputTokens ?? 1200) * 0.7))
              }
            }),
            signal: AbortSignal.timeout(30000)
          });
          const data = await response.json() as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            error?: { message?: string; status?: string };
          };
          const output = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n").trim();
          if (response.ok && output) {
            return { text: output, provider: "gemini", model: "gemini-2.5-flash" };
          }
          const message = (data.error?.message || "").toLowerCase();
          const quotaBlocked = response.status === 429 || response.status === 403 || message.includes("quota") || message.includes("rate");
          if (quotaBlocked) break;
        } catch {
          break;
        }
      }
    }
    return null;
  }
});

// 2. Local OpenAI-compatible endpoint (LM Studio, Ollama with the OpenAI
// shim, or a future CECA/OWM/Hybrid HTTP adapter). No cloud egress.
export async function completeLocal(prompt: string, options?: CognitionOptions): Promise<CognitionResult | null> {
  if (!isLoopbackLocalEndpoint()) {
    throw new Error("Local LLM endpoint must use localhost or a loopback IP address");
  }
  const model = options?.model || chooseLocalModel(classifyRoutedTask(prompt), await installedLocalModels());
  const response = await fetch(`${providerEnv.localLlmBaseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${providerEnv.localLlmApiKey}`
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      temperature: options?.temperature ?? 0.3,
      max_tokens: options?.maxOutputTokens ?? 1200
    }),
    signal: AbortSignal.timeout(120000)
  });
  if (!response.ok) throw new Error(`Local LLM error: HTTP ${response.status}`);
  const data = await response.json() as {
    choices?: Array<{ message?: { content?: string } }>;
    model?: string;
  };
  const output = data.choices?.[0]?.message?.content?.trim();
  if (!output) return null;
  return { text: output, provider: "ollama", model: data.model || model };
}

cognitionRegistry.register({
  id: "local",
  name: "Local LLM (OpenAI-compatible)",
  egress: false,
  configured: isLoopbackLocalEndpoint,
  complete: completeLocal
});

// 3. None — forces the deterministic local fallback everywhere.
cognitionRegistry.register({
  id: "none",
  name: "Deterministic Fallback Only",
  egress: false,
  configured: () => true,
  complete: async () => null
});

// Auto keeps routine work local. Coding favors Claude Code; open-ended reasoning
// and creative work favor Grok. Both frontier routes require explicit egress
// authorization and degrade to the local task-matched model when unavailable.
cognitionRegistry.register({
  id: "auto",
  name: "Automatic Model Orchestrator",
  egress: false,
  configured: isLoopbackLocalEndpoint,
  complete: async (prompt, options, authorization) => {
    const task = classifyRoutedTask(prompt);
    if (task !== "routine" && authorization?.remoteAllowed) {
      const externalPrompt = authorization.externalRedaction === "mask_sensitive" ? redactForExternalModel(prompt) : prompt;
      const frontier = task === "coding"
        ? await completeWithClaude(externalPrompt) ?? await completeWithGrok(externalPrompt)
        : await completeWithGrok(externalPrompt) ?? await completeWithClaude(externalPrompt);
      if (frontier) return frontier;
    }
    return completeLocal(prompt, options);
  }
});

const requestedProvider = providerEnv.cognitionProvider;
if (["auto", "gemini", "local", "none"].includes(requestedProvider)) {
  cognitionRegistry.setActiveProvider(requestedProvider);
} else {
  console.warn(`Unknown RCC_COGNITION_PROVIDER "${requestedProvider}"; using automatic orchestration.`);
}

export const listCognitionProviders = () => cognitionRegistry.listProviders();
export const setActiveCognitionProvider = (id: string) => cognitionRegistry.setActiveProvider(id);
export const activeCognitionProviderId = () => cognitionRegistry.activeProvider.id;

export async function callCognition(
  prompt: string,
  options?: CognitionOptions,
  authorization?: CognitionAuthorization
): Promise<CognitionResult | null> {
  return cognitionRegistry.complete(prompt, options, authorization);
}

export async function callLocalCognition(
  prompt: string,
  options?: CognitionOptions
): Promise<CognitionResult | null> {
  return cognitionRegistry.completeLocal(prompt, options);
}

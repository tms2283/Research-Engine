import { providerEnv } from "../config";
import { clampText } from "./common";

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
}

export interface CognitionResult {
  text: string;
  provider: string;
  model: string;
}

export interface CognitionAuthorization {
  allowed: true;
}

export interface CognitionProvider {
  id: string;
  name: string;
  /** True when calling this provider sends data off this machine. */
  egress: boolean;
  configured: () => boolean;
  complete: (prompt: string, options?: CognitionOptions) => Promise<CognitionResult | null>;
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
  private activeProviderId = "gemini";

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
      const result = await provider.complete(prompt, options);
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
cognitionRegistry.register({
  id: "local",
  name: "Local LLM (OpenAI-compatible)",
  egress: false,
  configured: () => true,
  complete: async (prompt, options) => {
    const response = await fetch(`${providerEnv.localLlmBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${providerEnv.localLlmApiKey}`
      },
      body: JSON.stringify({
        model: providerEnv.localLlmModel,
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
    return { text: output, provider: "local", model: data.model || providerEnv.localLlmModel };
  }
});

// 3. None — forces the deterministic local fallback everywhere.
cognitionRegistry.register({
  id: "none",
  name: "Deterministic Fallback Only",
  egress: false,
  configured: () => true,
  complete: async () => null
});

const requestedProvider = providerEnv.cognitionProvider;
if (["gemini", "local", "none"].includes(requestedProvider)) {
  cognitionRegistry.setActiveProvider(requestedProvider);
} else {
  console.warn(`Unknown RCC_COGNITION_PROVIDER "${requestedProvider}"; using gemini.`);
}

export const listCognitionProviders = () => cognitionRegistry.listProviders();
export const setActiveCognitionProvider = (id: string) => cognitionRegistry.setActiveProvider(id);

export async function callCognition(
  prompt: string,
  options?: CognitionOptions,
  authorization?: CognitionAuthorization
): Promise<CognitionResult | null> {
  return cognitionRegistry.complete(prompt, options, authorization);
}

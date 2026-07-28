import { providerEnv } from "../config";
import { simpleEmbedding } from "../utils";

export interface EmbeddingResult {
  embedding: number[];
  model: string;
  provider: string;
}

export interface EmbeddingProvider {
  id: string;
  name: string;
  dimensions: number;
  configured?: () => boolean;
  embed: (text: string) => Promise<EmbeddingResult>;
}

interface EmbeddingProviderState {
  status: "unknown" | "operational" | "degraded";
  consecutiveFailures: number;
  lastError?: string;
  lastFailureAt?: string;
  lastSuccessAt?: string;
  warningEmitted: boolean;
}

export class EmbeddingRegistry {
  private providers = new Map<string, EmbeddingProvider>();
  private activeProviderId: string = "heuristic";
  private states = new Map<string, EmbeddingProviderState>();

  register(provider: EmbeddingProvider) {
    this.providers.set(provider.id, provider);
    this.states.set(provider.id, {
      status: provider.id === "heuristic" ? "operational" : "unknown",
      consecutiveFailures: 0,
      warningEmitted: false
    });
  }

  setActiveProvider(id: string) {
    if (!this.providers.has(id)) throw new Error(`Embedding provider ${id} not found`);
    this.activeProviderId = id;
  }

  get activeProvider() {
    const provider = this.providers.get(this.activeProviderId);
    if (!provider) throw new Error(`Embedding provider ${this.activeProviderId} not found`);
    return provider;
  }

  async probe(id: string, text = "provider health probe"): Promise<EmbeddingResult> {
    const provider = this.providers.get(id);
    if (!provider) throw new Error(`Embedding provider ${id} not found`);
    if (provider.configured && !provider.configured()) {
      const error = new Error(`Embedding provider ${id} is not configured`);
      this.markFailure(id, error);
      throw error;
    }
    try {
      const result = await provider.embed(text);
      if (!Array.isArray(result.embedding) || result.embedding.length === 0) {
        throw new Error(`Embedding provider ${id} returned an empty vector`);
      }
      this.markSuccess(id);
      return result;
    } catch (error) {
      this.markFailure(id, error);
      throw error;
    }
  }

  async activateAndProbe(id: string, text = "provider activation probe"): Promise<EmbeddingResult> {
    if (id === "heuristic") {
      this.setActiveProvider(id);
      return this.probe(id, text);
    }
    const result = await this.probe(id, text);
    this.setActiveProvider(id);
    return result;
  }

  async embedWithProvider(id: string, text: string): Promise<EmbeddingResult> {
    try {
      return await this.probe(id, text);
    } catch (error) {
      if (id === "heuristic") throw error;
      if (this.activeProviderId === id) this.activeProviderId = "heuristic";
      const state = this.states.get(id);
      if (state && !state.warningEmitted) {
        state.warningEmitted = true;
        console.warn(
          `Embedding provider ${id} degraded; using heuristic fallback: ${this.errorMessage(error)}`
        );
      }
      return this.probe("heuristic", text);
    }
  }

  async embed(text: string): Promise<EmbeddingResult> {
    return this.embedWithProvider(this.activeProviderId, text);
  }

  listProviders() {
    return Array.from(this.providers.values()).map((p) => ({
      id: p.id,
      name: p.name,
      dimensions: p.dimensions,
      configured: p.configured ? p.configured() : true,
      active: p.id === this.activeProviderId,
      status: this.states.get(p.id)?.status ?? "unknown",
      operational: this.states.get(p.id)?.status === "operational",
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
    state.lastError = this.errorMessage(error);
    state.lastFailureAt = new Date().toISOString();
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}

export const embeddingRegistry = new EmbeddingRegistry();

export const listProviders = () => embeddingRegistry.listProviders();
export const setActiveProvider = (id: string) => embeddingRegistry.setActiveProvider(id);
export const activateAndProbeProvider = (id: string) => embeddingRegistry.activateAndProbe(id);

// 1. Heuristic Provider (Current Fallback)
embeddingRegistry.register({
  id: "heuristic",
  name: "Local Heuristic (Fast)",
  dimensions: 32,
  embed: async (text) => ({
    embedding: simpleEmbedding(text),
    model: "char-code-32d",
    provider: "heuristic"
  })
});

// 2. LM Studio Provider (Local OpenAI-compatible)
embeddingRegistry.register({
  id: "lm-studio",
  name: "LM Studio (Local Server)",
  dimensions: 768, // Standard for nomic-embed-text-v1.5
  configured: () => true,
  embed: async (text) => {
    const response = await fetch("http://localhost:1234/v1/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: text,
        model: "nomic-ai/nomic-embed-text-v1.5-GGUF" // Fallback name, server usually handles active model
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`LM Studio error: ${response.status}`);
    const data = await response.json() as { data: Array<{ embedding: number[] }>, model: string };
    return {
      embedding: data.data[0].embedding,
      model: data.model,
      provider: "lm-studio"
    };
  }
});

// 3. Gemini Provider (Cloud)
embeddingRegistry.register({
  id: "gemini",
  name: "Google Gemini (Cloud)",
  dimensions: 768,
  configured: () => Boolean(providerEnv.geminiApiKey),
  embed: async (text) => {
    const apiKey = providerEnv.geminiApiKey;
    if (!apiKey) throw new Error("GEMINI_API_KEY not configured");
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: { parts: [{ text }] }
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`Gemini error: ${response.status}`);
    const data = await response.json() as { embedding: { values: number[] } };
    return {
      embedding: data.embedding.values,
      model: "text-embedding-004",
      provider: "gemini"
    };
  }
});

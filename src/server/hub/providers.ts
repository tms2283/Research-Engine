import { providerEnv } from "../config";
import { EngineCapabilityRegistry, ProviderCapabilitySetting } from "../../shared/types";
import { getDb, nowIso, parseJson, json } from "../db/index";
import { id, rowProviderSetting, clampText } from "./common";
import { providerTestSchema } from "../../shared/contracts";
import { callCognition, listCognitionProviders } from "./cognition";
import fs from "node:fs/promises";
import path from "node:path";
import { FILES_DIR } from "../config";

export function listProviderSettings(projectId: string): ProviderCapabilitySetting[] {
  const db = getDb();
  const stored = db.prepare("select * from provider_settings where project_id = ?").all(projectId).map((row) => rowProviderSetting(row as any));
  const byCapability = new Map(stored.map((setting) => [setting.capabilityId, setting]));
  const merged = DEFAULT_PROVIDER_SETTINGS.map((preset) => {
    const override = byCapability.get(preset.capabilityId);
    return override ?? {
      id: `preset_${preset.providerId}_${preset.capabilityId}`,
      providerId: preset.providerId,
      capabilityId: preset.capabilityId,
      enabled: preset.enabled,
      settings: { ...preset.settings },
      createdAt: "",
      updatedAt: ""
    };
  });
  for (const setting of stored) {
    if (DEFAULT_PROVIDER_CAPABILITIES.has(setting.capabilityId)) continue;
    merged.push(setting);
  }
  return merged;
}

export function upsertProviderSetting(projectId: string, input: any) {
  const db = getDb();
  const timestamp = nowIso();
  const existing = db.prepare("select id from provider_settings where project_id = ? and provider = ? and capability = ?")
    .get(projectId, input.providerId, input.capabilityId) as { id: string } | undefined;

  if (existing) {
    const existingSettings = parseJson((existing as any).settings_json || "{}", {});
    const mergedSettings = { ...existingSettings, ...(input.settings || {}) };
    db.prepare("update provider_settings set enabled = ?, settings_json = ?, updated_at = ? where id = ?")
      .run(input.enabled ? 1 : 0, JSON.stringify(mergedSettings), timestamp, existing.id);
    return { id: existing.id };
  } else {
    const settingId = id("pvset");
    db.prepare(`
      insert into provider_settings (id, project_id, provider, capability, enabled, settings_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      settingId,
      projectId,
      input.providerId,
      input.capabilityId,
      input.enabled ? 1 : 0,
      JSON.stringify(input.settings || {}),
      timestamp,
      timestamp
    );
    return { id: settingId };
  }
}

export function isProviderCapabilityEnabled(projectId: string, providerId: string, capabilityId: string): boolean {
  const db = getDb();
  const setting = db.prepare("select enabled from provider_settings where project_id = ? and provider = ? and capability = ?").get(projectId, providerId, capabilityId) as { enabled: number } | undefined;
  if (setting) return Boolean(setting.enabled);
  const preset = DEFAULT_PROVIDER_SETTINGS.find((item) => item.providerId === providerId && item.capabilityId === capabilityId);
  if (preset) return preset.enabled;
  return false;
}

function geminiApiKeys(): string[] {
  if (!providerEnv.geminiApiKey) return [];
  return providerEnv.geminiApiKey.split(",").map((k) => k.trim()).filter(Boolean);
}

async function responseErrorSnippet(res: any) {
  try {
    const text = await res.text();
    return text.substring(0, 200);
  } catch {
    return res.statusText || "Unknown error";
  }
}

export function providerStatus() {
  const cognitionProviders = listCognitionProviders();
  return {
    providerStatusVersion: 1,
    cognition: {
      activeProviderId: cognitionProviders.find((p) => p.active)?.id ?? "auto",
      providers: cognitionProviders
    },
    gemini: {
      configured: Boolean(providerEnv.geminiApiKey),
      capabilities: ["selection_explain", "source_chat", "artifact_generation", "audio_script"]
    },
    elevenLabs: {
      configured: Boolean(providerEnv.elevenLabsApiKey),
      capabilities: ["audio_overview_mp3"],
      model: providerEnv.elevenLabsModel,
      voicesConfigured: Boolean(providerEnv.elevenLabsVoiceA && providerEnv.elevenLabsVoiceB)
    },
    tavily: {
      configured: Boolean(providerEnv.tavilyApiKey),
      capabilities: ["web_discovery"]
    },
    exa: {
      configured: Boolean(providerEnv.exaApiKey),
      capabilities: ["semantic_web_discovery"]
    },
    localFallback: {
      configured: true,
      capabilities: ["offline_ingest", "deterministic_explain", "deterministic_artifacts", "script_only_audio"]
    }
  };
}

export function engineCapabilities(): EngineCapabilityRegistry {
  return {
    registryVersion: 2,
    locatorModes: ["omni_locator", "academic", "web", "code", "security_research"],
    capabilities: [
      {
        id: "discovery.exa.web_search.v1",
        kind: "discovery",
        providerId: "exa",
        displayName: "Exa semantic web discovery",
        configured: Boolean(providerEnv.exaApiKey),
        localOnly: false,
        sendsSourceText: false,
        destinationHost: "api.exa.ai",
        inputKinds: ["query"],
        outputKinds: ["candidate_sources"],
        policyRequired: false
      },
      {
        id: "generation.gemini.selection_explain.v1",
        kind: "generation",
        providerId: "gemini",
        displayName: "Selection explanation",
        configured: Boolean(providerEnv.geminiApiKey),
        localOnly: false,
        sendsSourceText: true,
        destinationHost: "generativelanguage.googleapis.com",
        inputKinds: ["selection_text", "passages"],
        outputKinds: ["markdown_explanation"],
        policyRequired: true
      },
      {
        id: "generation.gemini.source_chat.v1",
        kind: "generation",
        providerId: "gemini",
        displayName: "Source-grounded chat",
        configured: Boolean(providerEnv.geminiApiKey),
        localOnly: false,
        sendsSourceText: true,
        destinationHost: "generativelanguage.googleapis.com",
        inputKinds: ["question", "passages"],
        outputKinds: ["answer_markdown"],
        policyRequired: true
      },
      {
        id: "verification.gemini.independent.v1",
        kind: "generation",
        providerId: "gemini",
        displayName: "Isolated Claim verification",
        configured: Boolean(providerEnv.geminiApiKey),
        localOnly: false,
        sendsSourceText: true,
        destinationHost: "generativelanguage.googleapis.com",
        inputKinds: ["exact_claim", "locked_passages"],
        outputKinds: ["verification_decision"],
        policyRequired: true
      }
    ]
  };
}

export interface ProviderCallAuthorization {
  allowed: true;
  remoteAllowed?: boolean;
  externalRedaction?: "none" | "mask_sensitive";
}

/**
 * Model-agnostic completion entry point. The name is historical — every
 * generation call site routes through the CognitionRegistry, so the actual
 * model (automatic routing, local LLM, or deterministic-only) is selected by
 * the cognition registry without a provider choice in the UI. See cognition.ts.
 */
export async function callGemini(
  prompt: string,
  options?: { temperature?: number; maxOutputTokens?: number },
  authorization?: ProviderCallAuthorization
): Promise<string | null> {
  const result = await callCognition(prompt, options, authorization);
  return result?.text ?? null;
}

export async function maybeGenerateElevenLabsDialogue(
  script: string,
  title: string,
  authorization?: ProviderCallAuthorization
) {
  if (!authorization?.allowed) {
    return {
      path: null,
      provider: { provider: "script_only", status: "blocked", reason: "Provider egress was not approved." }
    };
  }
  if (!providerEnv.elevenLabsApiKey) {
    return {
      path: null,
      provider: {
        provider: "script_only",
        reason: "Set ELEVENLABS_API_KEY plus optional ELEVENLABS_VOICE_A and ELEVENLABS_VOICE_B to generate audio."
      }
    };
  }
  const inputs = scriptToDialogueInputs(script).slice(0, 12);
  const response = await fetch("https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "xi-api-key": providerEnv.elevenLabsApiKey
    },
    body: JSON.stringify({
      inputs,
      model_id: providerEnv.elevenLabsModel
    }),
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    return {
      path: null,
      provider: { provider: "elevenlabs", status: "failed", statusCode: response.status, error: clampText(errorText, 300) }
    };
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  await fs.mkdir(FILES_DIR, { recursive: true });
  const filename = `${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "audio-overview"}-${Date.now()}.mp3`;
  const outputPath = path.join(FILES_DIR, filename);
  await fs.writeFile(outputPath, bytes);
  return {
    path: outputPath,
    provider: { provider: "elevenlabs", status: "generated", model: providerEnv.elevenLabsModel, bytes: bytes.byteLength }
  };
}

function scriptToDialogueInputs(script: string) {
  return script
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^Host [AB]:/.test(line))
    .map((line) => {
      const speakerA = line.startsWith("Host A:");
      return {
        text: clampText(line.replace(/^Host [AB]:\s*/, ""), 450),
        voice_id: speakerA ? providerEnv.elevenLabsVoiceA : providerEnv.elevenLabsVoiceB
      };
    })
    .filter((input) => input.text);
}

export async function testProvider(input: unknown) {
  const parsed = providerTestSchema.parse(input);
  const provider = parsed.provider;

  if (provider === "localFallback") {
    return { provider, ok: true, message: "Deterministic local fallback is available.", details: { liveProbe: true, local: true } };
  }

  if (provider === "gemini") {
    const key = geminiApiKeys()[0];
    if (!key) return notConfigured(provider, "GEMINI_API_KEY");
    return probeHttpProvider(provider, `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
  }

  if (provider === "elevenLabs") {
    if (!providerEnv.elevenLabsApiKey) return notConfigured(provider, "ELEVENLABS_API_KEY");
    return probeHttpProvider(provider, "https://api.elevenlabs.io/v1/user", {
      headers: { "xi-api-key": providerEnv.elevenLabsApiKey }
    });
  }

  if (provider === "tavily") {
    if (!providerEnv.tavilyApiKey) return notConfigured(provider, "TAVILY_API_KEY");
    return probeHttpProvider(provider, "https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: providerEnv.tavilyApiKey, query: "Research Workbench connection test", max_results: 1 })
    });
  }

  if (provider === "exa") {
    if (!providerEnv.exaApiKey) return notConfigured(provider, "EXA_API_KEY");
    return probeHttpProvider(provider, "https://api.exa.ai/search", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": providerEnv.exaApiKey },
      body: JSON.stringify({ query: "Research Workbench connection test", numResults: 1 })
    });
  }

  return {
    provider,
    ok: false,
    message: `No live connection test is implemented for provider ${provider}.`,
    details: { liveProbe: false, reason: "unsupported_provider" }
  };
}

function notConfigured(provider: string, variable: string) {
  return {
    provider,
    ok: false,
    message: `${provider} is not configured. Set ${variable} before testing.`,
    details: { liveProbe: false, reason: "not_configured" }
  };
}

async function probeHttpProvider(provider: string, url: string, init: RequestInit = {}) {
  const startedAt = Date.now();
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
    const latencyMs = Date.now() - startedAt;
    if (!response.ok) {
      const detail = await responseErrorSnippet(response);
      return {
        provider,
        ok: false,
        message: `${provider} responded with HTTP ${response.status}.`,
        details: { liveProbe: true, status: response.status, latencyMs, response: detail }
      };
    }
    return {
      provider,
      ok: true,
      message: `${provider} responded successfully in ${latencyMs} ms.`,
      details: { liveProbe: true, status: response.status, latencyMs }
    };
  } catch (error) {
    return {
      provider,
      ok: false,
      message: `${provider} connection failed: ${error instanceof Error ? error.message : String(error)}`,
      details: { liveProbe: true, latencyMs: Date.now() - startedAt, reason: "network_error" }
    };
  }
}

const DEFAULT_PROVIDER_SETTINGS: Array<{
  providerId: string;
  capabilityId: string;
  enabled: boolean;
  settings: Record<string, unknown>;
}> = [
  { providerId: "exa", capabilityId: "discovery.exa.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "brave", capabilityId: "discovery.brave.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "firecrawl", capabilityId: "discovery.firecrawl.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "you", capabilityId: "discovery.you.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "tavily", capabilityId: "discovery.tavily.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "commoncrawl", capabilityId: "discovery.commoncrawl.archive_catalog.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "semanticscholar", capabilityId: "discovery.semanticscholar.academic_metadata.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "pubmed", capabilityId: "discovery.pubmed.academic_metadata.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "unpaywall", capabilityId: "discovery.unpaywall.academic_metadata.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "sec_edgar", capabilityId: "discovery.sec_edgar.public_records.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "usaspending", capabilityId: "discovery.usaspending.public_records.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "opencorporates", capabilityId: "discovery.opencorporates.public_records.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "etherscan", capabilityId: "discovery.etherscan.blockchain_metadata.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "blockcypher", capabilityId: "discovery.blockcypher.blockchain_metadata.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "serper", capabilityId: "discovery.serper.web_search.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "serpapi", capabilityId: "discovery.serpapi.web_search.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "dataforseo", capabilityId: "discovery.dataforseo.web_search.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "shodan", capabilityId: "discovery.shodan.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "censys", capabilityId: "discovery.censys.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "zoomeye", capabilityId: "discovery.zoomeye.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "fofa", capabilityId: "discovery.fofa.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "binaryedge", capabilityId: "discovery.binaryedge.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "netlas", capabilityId: "discovery.netlas.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "securitytrails", capabilityId: "discovery.securitytrails.infrastructure_history.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "ipinfo", capabilityId: "discovery.ipinfo.infrastructure_history.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "maxmind", capabilityId: "discovery.maxmind.infrastructure_history.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "greynoise", capabilityId: "discovery.greynoise.reputation_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "hibp", capabilityId: "discovery.hibp.exposure_metadata.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "githubgists", capabilityId: "discovery.github_gists.public_snippet_index.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "darkowl", capabilityId: "discovery.darkowl.low_visibility_index.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "onionengine", capabilityId: "discovery.onionengine.low_visibility_index.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "datastreamer", capabilityId: "discovery.datastreamer.low_visibility_index.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "webz", capabilityId: "discovery.webz.low_visibility_index.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "ahmia", capabilityId: "discovery.ahmia.low_visibility_index.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "courtlistener", capabilityId: "discovery.courtlistener.public_records.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "blockchaincom", capabilityId: "discovery.blockchaincom.blockchain_metadata.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "chainalysis", capabilityId: "discovery.chainalysis.blockchain_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "arkham", capabilityId: "discovery.arkham.blockchain_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "lenso", capabilityId: "discovery.lenso.image_locator.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "profacefinder", capabilityId: "discovery.profacefinder.image_locator.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "wayback", capabilityId: "discovery.wayback.archive_catalog.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "crtsh", capabilityId: "discovery.crtsh.certificate_catalog.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "spiderfoot", capabilityId: "discovery.locator_external.spiderfoot.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "crawl4ai", capabilityId: "discovery.locator_external.crawl4ai.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "theharvester", capabilityId: "discovery.locator_external.theharvester.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "sherlock", capabilityId: "discovery.locator_external.sherlock.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "reconng", capabilityId: "discovery.locator_external.reconng.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "pastepwn", capabilityId: "discovery.locator_external.pastepwn.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "torbot", capabilityId: "discovery.locator_external.torbot.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "cryptoTracer", capabilityId: "discovery.locator_external.crypto_tracer.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "gemini", capabilityId: "generation.gemini.selection_explain.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "gemini", capabilityId: "generation.gemini.source_chat.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "gemini", capabilityId: "verification.gemini.independent.v1", enabled: true, settings: { riskLabel: "high" } },
  { providerId: "gemini", capabilityId: "generation.gemini.artifact_builder.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "gemini", capabilityId: "generation.gemini.audio_script.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "auto", capabilityId: "generation.auto.source_chat.v1", enabled: true, settings: { riskLabel: "high" } },
  { providerId: "auto", capabilityId: "generation.auto.selection_explain.v1", enabled: true, settings: { riskLabel: "high" } },
  { providerId: "auto", capabilityId: "generation.auto.artifact_builder.v1", enabled: true, settings: { riskLabel: "high" } },
  { providerId: "auto", capabilityId: "generation.auto.audio_script.v1", enabled: true, settings: { riskLabel: "high" } },
  { providerId: "auto", capabilityId: "verification.auto.independent.v1", enabled: true, settings: { riskLabel: "high" } },
  { providerId: "auto", capabilityId: "verification.auto.draft.v1", enabled: true, settings: { riskLabel: "high" } },
  { providerId: "elevenlabs", capabilityId: "tts.elevenlabs.audio_overview_mp3.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "localFallback", capabilityId: "generation.local.deterministic_explain.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "localFallback", capabilityId: "generation.local.deterministic_artifact.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "localFallback", capabilityId: "tts.local.script_only.v1", enabled: true, settings: { riskLabel: "low" } }
];

const DEFAULT_PROVIDER_CAPABILITIES = new Set(DEFAULT_PROVIDER_SETTINGS.map((item) => item.capabilityId));

import fs from "node:fs";
import path from "node:path";

export const PORT = Number(process.env.PORT || 8787);
export const DATA_DIR = path.resolve(process.cwd(), process.env.RCC_DATA_DIR || ".rcc-data");
export const FILES_DIR = path.join(DATA_DIR, "files");
export const RAW_INPUT_RETENTION_DAYS = Math.max(1, Number(process.env.RAW_INPUT_RETENTION_DAYS || 30));
export const API_ALLOWED_ORIGINS = new Set([
  `http://127.0.0.1:${PORT}`,
  `http://localhost:${PORT}`,
  `http://[::1]:${PORT}`,
  "http://127.0.0.1:5177",
  "http://localhost:5177",
  "http://[::1]:5177",
  ...splitCsv(process.env.RCC_ALLOWED_ORIGINS)
]);
export const API_ALLOWED_HOSTS = new Set([
  "127.0.0.1",
  "localhost",
  "::1",
  ...splitCsv(process.env.RCC_ALLOWED_HOSTS).map((host) => host.toLowerCase())
]);

export function ensureDataDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(FILES_DIR, { recursive: true });
}

export const providerEnv = {
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiApiKeys: (process.env.GEMINI_API_KEYS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
  openaiApiKey: process.env.OPENAI_API_KEY || "",
  openaiBaseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
  openaiModel: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  // Cognition (text generation) provider selection. Default "gemini" preserves
  // prior behavior. "local" routes to an OpenAI-compatible endpoint (e.g. LM Studio,
  // or a future CECA/OWM/Hybrid adapter) with no cloud egress. "none" forces the
  // deterministic local fallback everywhere.
  cognitionProvider: (process.env.RCC_COGNITION_PROVIDER || "gemini").trim().toLowerCase(),
  localLlmBaseUrl: (process.env.RCC_LOCAL_LLM_URL || "http://localhost:1234/v1").replace(/\/$/, ""),
  localLlmModel: process.env.RCC_LOCAL_LLM_MODEL || "local-model",
  localLlmApiKey: process.env.RCC_LOCAL_LLM_API_KEY || "not-needed",
  exaApiKey: process.env.EXA_API_KEY || "",
  braveApiKey: process.env.BRAVE_API_KEY || "",
  firecrawlApiKey: process.env.FIRECRAWL_API_KEY || "",
  youApiKey: process.env.YOU_API_KEY || process.env.YOU_COM_API_KEY || "",
  tavilyApiKey: process.env.TAVILY_API_KEY || "",
  serperApiKey: process.env.SERPER_API_KEY || "",
  serpapiApiKey: process.env.SERPAPI_API_KEY || "",
  dataforseoApiLogin: process.env.DATAFORSEO_LOGIN || "",
  dataforseoApiPassword: process.env.DATAFORSEO_PASSWORD || "",
  shodanApiKey: process.env.SHODAN_API_KEY || "",
  censysApiId: process.env.CENSYS_API_ID || "",
  censysApiSecret: process.env.CENSYS_API_SECRET || "",
  zoomeyeApiKey: process.env.ZOOMEYE_API_KEY || "",
  fofaEmail: process.env.FOFA_EMAIL || "",
  fofaApiKey: process.env.FOFA_API_KEY || "",
  binaryedgeApiKey: process.env.BINARYEDGE_API_KEY || "",
  netlasApiKey: process.env.NETLAS_API_KEY || "",
  securityTrailsApiKey: process.env.SECURITYTRAILS_API_KEY || "",
  ipinfoToken: process.env.IPINFO_TOKEN || "",
  maxmindLicenseKey: process.env.MAXMIND_LICENSE_KEY || "",
  greynoiseApiKey: process.env.GREYNOISE_API_KEY || "",
  hibpApiKey: process.env.HIBP_API_KEY || "",
  onionengineApiKey: process.env.ONIONENGINE_API_KEY || "",
  etherscanApiKey: process.env.ETHERSCAN_API_KEY || "",
  chainalysisApiKey: process.env.CHAINALYSIS_API_KEY || "",
  arkhamApiKey: process.env.ARKHAM_API_KEY || "",
  unpaywallEmail: process.env.UNPAYWALL_EMAIL || "",
  // OpenAlex requires an API key for search. Keep this opt-in so an
  // unconfigured installation never sends a query to the service.
  openAlexApiKey: process.env.OPENALEX_API_KEY || "",
  elevenLabsApiKey: process.env.ELEVENLABS_API_KEY || "",
  elevenLabsVoiceA: process.env.ELEVENLABS_VOICE_A || "JBFqnCBsd6RMkjVDRZzb",
  elevenLabsVoiceB: process.env.ELEVENLABS_VOICE_B || "Aw4FAjKCGjjNkVhN1Xmq",
  elevenLabsModel: process.env.ELEVENLABS_MODEL || "eleven_v3",
  locatorExternalToolsEnabled: envBool(process.env.LOCATOR_EXTERNAL_TOOLS_ENABLED),
  locatorExternalToolTimeoutMs: clampInt(process.env.LOCATOR_EXTERNAL_TOOL_TIMEOUT_MS, 15_000, 1_000, 120_000),
  locatorExternalToolMaxStdoutBytes: clampInt(process.env.LOCATOR_EXTERNAL_TOOL_MAX_STDOUT_BYTES, 200_000, 8_000, 2_000_000),
  locatorSpiderfootCmd: (process.env.LOCATOR_SPIDERFOOT_CMD || "").trim(),
  locatorSpiderfootArgs: splitArgs(process.env.LOCATOR_SPIDERFOOT_ARGS || ""),
  locatorCrawl4aiCmd: (process.env.LOCATOR_CRAWL4AI_CMD || "").trim(),
  locatorCrawl4aiArgs: splitArgs(process.env.LOCATOR_CRAWL4AI_ARGS || ""),
  locatorTheharvesterCmd: (process.env.LOCATOR_THEHARVESTER_CMD || "").trim(),
  locatorTheharvesterArgs: splitArgs(process.env.LOCATOR_THEHARVESTER_ARGS || ""),
  locatorSherlockCmd: (process.env.LOCATOR_SHERLOCK_CMD || "").trim(),
  locatorSherlockArgs: splitArgs(process.env.LOCATOR_SHERLOCK_ARGS || ""),
  locatorReconngCmd: (process.env.LOCATOR_RECONNG_CMD || "").trim(),
  locatorReconngArgs: splitArgs(process.env.LOCATOR_RECONNG_ARGS || ""),
  locatorPastepwnCmd: (process.env.LOCATOR_PASTEPWN_CMD || "").trim(),
  locatorPastepwnArgs: splitArgs(process.env.LOCATOR_PASTEPWN_ARGS || ""),
  locatorTorbotCmd: (process.env.LOCATOR_TORBOT_CMD || "").trim(),
  locatorTorbotArgs: splitArgs(process.env.LOCATOR_TORBOT_ARGS || ""),
  locatorCryptoTracerCmd: (process.env.LOCATOR_CRYPTO_TRACER_CMD || "").trim(),
  locatorCryptoTracerArgs: splitArgs(process.env.LOCATOR_CRYPTO_TRACER_ARGS || "")
};

function envBool(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function clampInt(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

function splitArgs(value: string): string[] {
  return value
    .match(/(?:[^\s"']+|['"][^'"]*['"])+/g)
    ?.map((item) => item.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean) || [];
}

function splitCsv(value: string | undefined): string[] {
  return (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

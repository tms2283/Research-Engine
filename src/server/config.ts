import fs from "node:fs";
import path from "node:path";

export const PORT = Number(process.env.PORT || 8787);
export const DATA_DIR = path.resolve(process.cwd(), process.env.RCC_DATA_DIR || ".rcc-data");
export const FILES_DIR = path.join(DATA_DIR, "files");

export function ensureDataDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(FILES_DIR, { recursive: true });
}

export const providerEnv = {
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  openaiApiKey: process.env.OPENAI_API_KEY || "",
  openaiBaseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
  openaiModel: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  tavilyApiKey: process.env.TAVILY_API_KEY || "",
  elevenLabsApiKey: process.env.ELEVENLABS_API_KEY || "",
  elevenLabsVoiceA: process.env.ELEVENLABS_VOICE_A || "JBFqnCBsd6RMkjVDRZzb",
  elevenLabsVoiceB: process.env.ELEVENLABS_VOICE_B || "Aw4FAjKCGjjNkVhN1Xmq",
  elevenLabsModel: process.env.ELEVENLABS_MODEL || "eleven_v3"
};

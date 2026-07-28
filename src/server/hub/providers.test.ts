import { afterEach, describe, expect, it, vi } from "vitest";
import { providerEnv } from "../config";
import { testProvider } from "./providers";

describe("provider connection truth", () => {
  const originalGeminiKey = providerEnv.geminiApiKey;

  afterEach(() => {
    providerEnv.geminiApiKey = originalGeminiKey;
    vi.restoreAllMocks();
  });

  it("does not report skipped or unknown checks as healthy", async () => {
    providerEnv.geminiApiKey = "";
    await expect(testProvider({ provider: "gemini" })).resolves.toMatchObject({
      ok: false,
      details: { liveProbe: false, reason: "not_configured" }
    });
    await expect(testProvider({ provider: "unknown-provider" })).resolves.toMatchObject({
      ok: false,
      details: { liveProbe: false, reason: "unsupported_provider" }
    });
  });

  it("reports healthy only after a successful live response", async () => {
    providerEnv.geminiApiKey = "test-key";
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200 } as Response);

    await expect(testProvider({ provider: "gemini" })).resolves.toMatchObject({
      provider: "gemini",
      ok: true,
      details: { liveProbe: true, status: 200 }
    });
  });
});

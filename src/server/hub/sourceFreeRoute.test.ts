import { describe, expect, it } from "vitest";
import {
  assertSourceFreeBody,
  localRouteText,
  routeSourceFree,
  SourceFreeRejected,
  type SourceFreeRunners
} from "./sourceFreeRoute";

function runners(overrides: Partial<SourceFreeRunners> = {}): SourceFreeRunners {
  return {
    claude: async () => null,
    grok: async () => null,
    local: async () => ({ text: "local model text", provider: "ollama", model: "fixture" }),
    ...overrides
  };
}

const body = {
  prompt: "Design a strategy for comparing two public sorts.",
  publicSnippets: ["A public snippet only."],
  routes: ["claude", "grok", "local"]
};

describe("source-free router", () => {
  it("accepts only the prompt, public snippets, and the three route names", () => {
    expect(assertSourceFreeBody(body)).toEqual({
      prompt: body.prompt,
      publicSnippets: ["A public snippet only."]
    });
  });

  it("refuses a private passage, book, tool, or workspace field", () => {
    for (const field of ["passages", "continuityBook", "toolAccess", "workspace"]) {
      expect(() => assertSourceFreeBody({ ...body, [field]: "private" })).toThrow(SourceFreeRejected);
    }
  });

  it("chooses Claude for a coding ask when that route can run", async () => {
    const result = await routeSourceFree(
      { ...body, prompt: "Implement the sort function in the public example." },
      runners({ claude: async () => ({ text: "claude text", provider: "claude-cli", model: "opus" }) })
    );
    expect(result.route).toBe("claude");
    expect(result.text).toBe("claude text");
  });

  it("chooses Grok for a reasoning ask when that route can run", async () => {
    const result = await routeSourceFree(body, runners({
      grok: async () => ({ text: "grok text", provider: "xai-oauth", model: "grok" })
    }));
    expect(result.route).toBe("grok");
    expect(result.text).toBe("grok text");
  });

  it("uses the local route when a subscription route cannot run", async () => {
    const result = await routeSourceFree(body, runners());
    expect(result.route).toBe("local");
    expect(result.text).toBe("local model text");
    expect(result.bridge).toBe("available");
  });

  it("still answers locally when every configured model is down", async () => {
    const result = await routeSourceFree(body, runners({ local: async () => null }));
    expect(result).toEqual({
      route: "local",
      text: localRouteText(body.prompt),
      bridge: "available"
    });
  });
});

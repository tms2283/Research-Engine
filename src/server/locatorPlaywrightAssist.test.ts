import { describe, expect, it } from "vitest";
import { enrichWithInteractivePlaywrightAssist } from "./hub/locator/playwrightAssist";
import { LocateResult } from "../shared/types";

function baseResult(url: string): LocateResult {
  return {
    uri: url,
    snippet: "Login required page",
    metadata: {},
    title: "Portal Login",
    url,
    canonicalUrl: url,
    description: "Login required page",
    sourceType: "web_page",
    provider: "tavily",
    confidence: 0.9,
    recommendedHandler: "manual_review",
    locatorHints: {
      redundancyCount: 0,
      supportingRepeats: [],
      canUseWorkbenchIngest: true,
      providerClass: "web_search",
      policyReason: "allowed",
      plannedStrategy: "direct"
    },

    securityTags: [],
    riskTags: ["requires_authorization"],
    fetchCandidate: false,
    accessPerformed: false
  };
}

describe("locator Playwright interactive assist", () => {
  it("adds interactive handoff plans in plan mode", async () => {
    const response = await enrichWithInteractivePlaywrightAssist({
      query: "customer portal invoice",
      interactive: {
        enabled: true,
        mode: "plan",
        approvedDomains: ["example.com"]
      },
      results: [baseResult("https://portal.example.com/login")]
    });

    const hint = response.results[0]?.locatorHints.playwright as Record<string, unknown> | undefined;
    expect(hint?.enabled).toBe(true);
    expect(hint?.planned).toBe(true);
    expect(hint?.executed).toBe(false);
    expect(response.warnings.length).toBe(0);
  });

  it("runs live inspection in live/both mode using injected inspector", async () => {
    const response = await enrichWithInteractivePlaywrightAssist({
      query: "account dashboard",
      interactive: {
        enabled: true,
        mode: "both",
        approvedDomains: ["example.com"]
      },
      results: [baseResult("https://app.example.com/signin")],
      inspector: async () => ({
        ok: true,
        finalUrl: "https://app.example.com/dashboard",
        title: "Example Dashboard",
        forms: [{
          action: "/signin",
          method: "post",
          fieldNames: ["email", "password"],
          fieldTypes: ["email", "password"],
          hasPassword: true,
          submitLabels: ["Sign in"]
        }]
      })
    });

    const hint = response.results[0]?.locatorHints.playwright as Record<string, unknown> | undefined;
    expect(hint?.executed).toBe(true);
    const inspection = hint?.inspection as Record<string, unknown> | undefined;
    expect(inspection?.ok).toBe(true);
    expect(inspection?.finalUrl).toBe("https://app.example.com/dashboard");
  });

  it("skips out-of-scope targets and returns warning", async () => {
    const response = await enrichWithInteractivePlaywrightAssist({
      query: "vendor portal login",
      interactive: {
        enabled: true,
        mode: "plan",
        approvedDomains: ["example.org"]
      },
      results: [baseResult("https://portal.example.com/login")]
    });

    expect(response.warnings.length).toBe(1);
    expect(response.results[0]?.riskTags).toContain("interactive_scope_required");
    const hint = response.results[0]?.locatorHints.playwright as Record<string, unknown> | undefined;
    expect(hint?.reason).toBe("outside_approved_domains");
  });
});

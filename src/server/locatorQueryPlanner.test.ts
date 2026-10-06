import { describe, expect, it } from "vitest";
import { buildLocatorQueryPlan, selectedProviderClasses } from "./hub/locator/queryPlanner";

describe("locator query planner", () => {
  it("builds deterministic variants for web and scope-aware search", () => {
    const plan = buildLocatorQueryPlan({
      projectId: "test-prj",
      query: "Example Product vulnerability bulletin",
      mode: "security_research",
      intent: "vulnerability_research",
      sourceMode: "web",
      includeExternal: true,
      includeLocal: true,
      providerClasses: ["web_search", "local_index", "archive_catalog", "watchlist_delta"],
      authorizedScope: {
        domains: ["example.com"],
        organizations: ["Example Corp"]
      }
    });

    expect(plan.variants.some((variant) => variant.strategyId === "general_web")).toBe(true);
    expect(plan.variants.some((variant) => variant.strategyId === "domain_scope")).toBe(true);
    expect(plan.variants.some((variant) => variant.strategyId === "known_issue")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "local_index")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "archive_catalog")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "watchlist_delta")).toBe(true);
  });

  it("respects includeExternal false when selecting provider classes", () => {
    const classes = selectedProviderClasses({
      projectId: "test-prj",
      query: "test",
      mode: "omni_locator",
      intent: "general",
      sourceMode: "all",
      includeExternal: false,
      includeLocal: true
    });

    expect(classes).toEqual(["local_index"]);
  });

  it("makes all, academic, and web modes select materially different provider classes", () => {
    const base = {
      projectId: "test-prj",
      query: "causal treatment evidence",
      intent: "general" as const,
      includeExternal: true,
      includeLocal: true
    };
    const all = selectedProviderClasses({ ...base, mode: "omni_locator", sourceMode: "all" });
    const academic = selectedProviderClasses({ ...base, mode: "academic", sourceMode: "all" });
    const web = selectedProviderClasses({ ...base, mode: "web", sourceMode: "all" });

    expect(all).toEqual(expect.arrayContaining(["web_search", "academic_metadata", "local_index"]));
    expect(academic).toEqual(["academic_metadata", "local_index"]);
    expect(web).toEqual(["web_search", "local_index"]);
  });

  it("builds specialized low-visibility metadata variants with expected sensitivities", () => {
    const plan = buildLocatorQueryPlan({
      projectId: "test-prj",
      query: "example metadata lookup",
      mode: "omni_locator",
      intent: "asset_discovery",
      sourceMode: "web",
      includeExternal: true,
      includeLocal: false,
      providerClasses: [
        "low_visibility_index",
        "exposure_metadata",
        "reputation_metadata",
        "infrastructure_history",
        "public_snippet_index",
        "archive_shadow",
        "watchlist_delta"
      ]
    });

    expect(plan.variants.some((variant) => variant.providerClass === "low_visibility_index" && variant.sensitivity === "manual_review")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "exposure_metadata" && variant.sensitivity === "manual_review")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "reputation_metadata" && variant.sensitivity === "manual_review")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "infrastructure_history" && variant.sensitivity === "metadata_only")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "public_snippet_index" && variant.sensitivity === "manual_review")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "archive_shadow" && variant.sensitivity === "metadata_only")).toBe(true);
    expect(plan.variants.some((variant) => variant.providerClass === "watchlist_delta" && variant.sensitivity === "metadata_only")).toBe(true);
  });
});

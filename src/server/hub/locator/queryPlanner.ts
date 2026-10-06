import { LocateAuthorizedScope, LocateIntent, LocateMode, LocateSourceType, LocatorProviderClass, LocatorQueryPlan, LocatorQueryVariant, LocatorPlannerInput } from "../../../shared/types";
import { defaultLocatorProviderClasses, isLocatorProviderClassImplemented, listLocatorCapabilities } from "./capabilities";

export function buildLocatorQueryPlan(input: LocatorPlannerInput): LocatorQueryPlan {
  const providerClasses = sanitizedProviderClasses(input);
  const variants: LocatorQueryVariant[] = [];
  const omittedProviderClasses: Array<{ providerClass: LocatorProviderClass; reason: string }> = [];

  for (const pc of providerClasses) {
    if (isLocatorProviderClassImplemented(pc)) {
      variants.push(...strategyVariantsForClass(pc, input));
    } else {
      omittedProviderClasses.push({ providerClass: pc, reason: "Provider class not yet implemented in modular hub." });
    }
  }

  if (input.mode === "security_research" || input.intent === "vulnerability_research") {
    variants.push({
      strategyId: "known_issue",
      providerClass: "known_issue_catalog",
      query: input.query.trim(),
      reason: "Known issue / vulnerability catalog lookup",
      expectedSourceTypes: ["advisory"],
      sensitivity: "normal"
    });
  }

  return {
    originalQuery: input.query,
    variants: dedupedVariants(variants),
    omittedProviderClasses
  };
}

function sensitivityForClass(providerClass: LocatorProviderClass): "normal" | "metadata_only" | "manual_review" {
  const cap = listLocatorCapabilities().find((item) => item.providerClass === providerClass);
  return cap?.defaultResultSensitivity ?? "normal";
}

function strategyVariantsForClass(providerClass: LocatorProviderClass, input: LocatorPlannerInput): LocatorQueryVariant[] {
  const cleanQuery = input.query.trim().replace(/\s+/g, " ");
  const sensitivity = sensitivityForClass(providerClass);
  const results: LocatorQueryVariant[] = [{
    strategyId: `std.${providerClass}.v1`,
    providerClass,
    query: cleanQuery,
    reason: `Primary ${providerClass} strategy`,
    expectedSourceTypes: ["web_page", "pdf", "documentation"],
    sensitivity,
    scope: input.authorizedScope
  }];

  if (providerClass === "web_search") {
    results.push({
      strategyId: "general_web",
      providerClass,
      query: cleanQuery,
      reason: "General web search",
      expectedSourceTypes: ["web_page"],
      sensitivity: "normal"
    });
    if (input.authorizedScope?.domains?.length) {
      results.push({
        strategyId: "domain_scope",
        providerClass,
        query: `site:${input.authorizedScope.domains[0]} ${cleanQuery}`,
        reason: "Scoped domain search",
        expectedSourceTypes: ["web_page"],
        sensitivity: "normal"
      });
    }
  }

  if (providerClass === "known_issue_catalog") {
    results.push({
      strategyId: "known_issue",
      providerClass,
      query: cleanQuery,
      reason: "Known issue search",
      expectedSourceTypes: ["advisory"],
      sensitivity: "normal"
    });
  }

  if (providerClass === "low_visibility_index") {
    results.push({
      strategyId: "low_visibility_metadata",
      providerClass,
      query: cleanQuery,
      reason: "Low visibility search",
      expectedSourceTypes: ["web_page"],
      sensitivity: "manual_review"
    });
  }

  if (providerClass === "exposure_metadata" || providerClass === "reputation_metadata" || providerClass === "public_snippet_index") {
    results.push({
      strategyId: `${providerClass}_review`,
      providerClass,
      query: cleanQuery,
      reason: `${providerClass} manual review lane`,
      expectedSourceTypes: ["web_page"],
      sensitivity: "manual_review"
    });
  }

  if (providerClass === "infrastructure_history" || providerClass === "archive_shadow" || providerClass === "watchlist_delta") {
    results.push({
      strategyId: `${providerClass}_metadata`,
      providerClass,
      query: cleanQuery,
      reason: `${providerClass} metadata lane`,
      expectedSourceTypes: ["web_page"],
      sensitivity: "metadata_only"
    });
  }

  return results;
}

function dedupedVariants(variants: LocatorQueryVariant[]): LocatorQueryVariant[] {
  const seen = new Set<string>();
  return variants.filter((v) => {
    const key = `${v.strategyId}:${v.providerClass}:${v.query}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sanitizedProviderClasses(input: LocatorPlannerInput): LocatorProviderClass[] {
  const explicit = Boolean(input.providerClasses && input.providerClasses.length > 0);
  let base = explicit ? input.providerClasses! : defaultLocatorProviderClasses();
  if (!explicit && (input.sourceMode === "academic" || input.mode === "academic")) {
    base = base.filter((providerClass) => providerClass === "academic_metadata" || providerClass === "local_index");
  } else if (!explicit && (input.sourceMode === "web" || input.mode === "web")) {
    base = base.filter((providerClass) => providerClass === "web_search" || providerClass === "local_index");
  }
  if (!input.includeExternal) {
    return base.filter((pc) => pc === "local_index");
  }
  if (!input.includeLocal) {
    return base.filter((pc) => pc !== "local_index");
  }
  return base;
}

export { sanitizedProviderClasses as selectedProviderClasses };

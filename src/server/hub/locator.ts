import { locateSourcesSchema } from "../../shared/contracts";
import { extractDoi, relevanceScore, isLowRelevance } from "./locatorQuality";
import {
  DiscoveryResult,
  LocatorQueryVariant,
  LocateResponse,
  LocateResult,
  LocateSourceType,
  LocatorProviderClass,
  LocateRequest,
  LocateRecommendedHandler,
  LocateIntent
} from "../../shared/types";
import { getDb, json, nowIso, parseJson } from "../db/index";
import { id, Row } from "./common";
import { buildLocatorQueryPlan } from "./locator/queryPlanner";
import {
  clampConfidence,
  recommendedHandlerFor,
  riskTagsForUrl,
  scopeTagsFor,
  securityTagsFor,
  sourceTypeForUrl
} from "./locator/policy";
import { runExternalLocatorAdapters } from "./locator/providerAdapters";
import { hybridSearch } from "./retrieval";
import { getProject } from "./projects";
import { canUseProjectExternalEgress, resolveEgressControl } from "./egress";

export async function locateSources(input: unknown): Promise<LocateResponse> {
  const parsed = locateSourcesSchema.parse(input);
  const db = getDb();

  const queryPlan = buildLocatorQueryPlan({
    query: parsed.query,
    projectId: parsed.projectId,
    mode: parsed.mode,
    intent: parsed.intent || "general",
    sourceMode: parsed.sourceMode,
    includeExternal: parsed.includeExternal !== false,
    includeLocal: parsed.includeLocal !== false,
    providerClasses: parsed.providerClasses,
    authorizedScope: parsed.authorizedScope
  });

  const warnings = new Set<string>();
  const policyNotes = new Set<string>();
  const guardrail = computeGuardrailState(parsed.query, parsed.intent || "general", parsed.privacy);

  const externalApproved = canUseProjectExternalEgress(
    getProject(parsed.projectId),
    resolveEgressControl(parsed.egress)
  );
  const providerContext = {
    projectId: parsed.projectId,
    maxResults: parsed.maxResults || 10,
    includeExternal: parsed.includeExternal !== false && externalApproved,
    includeLocal: parsed.includeLocal !== false,
    providerClasses: parsed.providerClasses,
    authorizedScope: parsed.authorizedScope
  };

  const localResults: DiscoveryResult[] = providerContext.includeLocal
    ? (await hybridSearch({
        projectId: parsed.projectId,
        query: parsed.query,
        limit: providerContext.maxResults
      })).map((res) => ({
        title: res.title,
        uri: res.sourceId,
        description: res.content.substring(0, 200),
        content: res.content,
        kind: "text" as const,
        trustLabel: "primary_source" as const,
        sourceId: res.sourceId,
        score: res.score,
        locatorHints: { providerClass: "local_index" as const, strategyId: "local_hybrid", query: parsed.query }
      }))
    : [];

  const externalResultsRaw = providerContext.includeExternal
    ? await runExternalLocatorAdapters(queryPlan, providerContext)
    : [];
  if (parsed.includeExternal !== false && !externalApproved) {
    warnings.add("External discovery was blocked by the project's egress policy or missing action approval.");
    policyNotes.add("provider_egress_blocked");
  }

  const externalDiagnosticSummaries = externalResultsRaw.map((run) => run.diagnostics).flat().filter(Boolean);
  const externalProviderDiagnostics = externalDiagnosticSummaries.flatMap((diagnostic) => diagnostic?.providers ?? []);

  const externalResults: DiscoveryResult[] = externalResultsRaw
    .map((run) => run.variantResults.map((vr) => ({
      ...vr.result,
      locatorHints: {
        strategyId: vr.variant.strategyId,
        providerClass: vr.variant.providerClass,
        query: vr.variant.query
      }
    })))
    .flat();

  const merged = mergeLocatorResults([...localResults, ...externalResults], providerContext.maxResults);

  // Fallback: manual seed if zero results found
  if (merged.results.length === 0 && parsed.query.length > 3) {
    merged.results.push({
      title: `Manual research seed: ${parsed.query}`,
      uri: null,
      description: "No matches in your local library or external indexes. Save this seed as a starting note, or try Local library only / a URL.",
      content: "",
      kind: "text",
      sourceId: "manual_seed",
      trustLabel: "unverified_claim",
      score: 0.1,
      locatorHints: { strategyId: "manual_seed", providerClass: "web_search", query: parsed.query }
    });
  }

  const providerClassStatus = new Map<LocatorProviderClass, "succeeded" | "empty" | "skipped" | "failed">();
  const providerClassReason = new Map<LocatorProviderClass, string>();
  for (const providerClass of new Set(queryPlan.variants.map((variant) => variant.providerClass))) {
    if (providerClass === "local_index") {
      providerClassStatus.set(providerClass, providerContext.includeLocal ? "succeeded" : "skipped");
      continue;
    }
    if ((providerClass === "exposure_metadata" || providerClass === "infrastructure_history") && (!providerContext.authorizedScope?.domains?.length)) {
      providerClassStatus.set(providerClass, "skipped");
      providerClassReason.set(providerClass, "authorized_scope_required");
      warnings.add(`Provider class ${providerClass} requires an authorized scope.`);
      continue;
    }
    const classRun = externalResultsRaw.find((run) => run.providerClass === providerClass);
    if (!classRun?.attempted) {
      providerClassStatus.set(providerClass, providerClass === "watchlist_delta" ? "empty" : "skipped");
      if (providerClass !== "watchlist_delta") providerClassReason.set(providerClass, "provider_class_not_attempted");
      continue;
    }
    const failed = classRun.diagnostics
      .flatMap((diagnostic) => diagnostic?.providers ?? [])
      .some((provider) => provider.ok === false);
    providerClassStatus.set(providerClass, failed && classRun.variantResults.length === 0 ? "failed" : "succeeded");
    if (failed && classRun.variantResults.length === 0) warnings.add(`Provider class ${providerClass} failed to return usable results.`);
  }
  const providerClassCoverage = [...new Map(queryPlan.variants.map((variant) => [variant.providerClass, {
    providerClass: variant.providerClass,
    status: providerClassStatus.get(variant.providerClass) || "skipped",
    resultCount: variant.providerClass === "local_index"
      ? localResults.length
      : externalResults.filter((result) => result.locatorHints?.providerClass === variant.providerClass).length,
    reason: providerClassReason.get(variant.providerClass)
  }])).values()];

  const response: LocateResponse = {
    runId: id("loc"),
    results: merged.results.map(r => mapDiscoveryToLocateResult(r, queryPlan.variants[0], policyNotes, guardrail, parsed.intent || "general", providerContext.authorizedScope?.domains || [], parsed.query)),
    warnings: Array.from(warnings),
    diagnostics: {
      intent: parsed.intent || "general",
      privacy: parsed.projectId,
      providerClasses: queryPlan.variants.map((v) => v.providerClass),
      queryPlan,
      providerClassCoverage,
      policyNotes: Array.from(policyNotes),
      researchGaps: providerClassCoverage
        .filter((coverage) => coverage.status !== "succeeded")
        .map((coverage) => `${coverage.providerClass}:${coverage.status}`),
      external: {
        providerCount: externalProviderDiagnostics.length,
        successCount: externalProviderDiagnostics.filter((diagnostic) => diagnostic.ok).length,
        failureCount: externalProviderDiagnostics.filter((diagnostic) => !diagnostic.ok).length,
        providers: externalProviderDiagnostics
      }
    }
  };

  await saveLocatorRun(parsed, response);
  return response;
}

function mapDiscoveryToLocateResult(
  result: DiscoveryResult,
  variant: LocatorQueryVariant,
  policyNotes: Set<string>,
  guardrail: GuardrailState,
  intent: LocateIntent,
  authorizedDomains: string[],
  originalQuery = ""
): LocateResult {
  const doi = extractDoi(result.uri, result.title, result.description);
  // Only external discovery is judged for relevance; the user's own library is trusted as-is.
  const isExternal = ((result as any).locatorHints?.providerClass || variant.providerClass) !== "local_index";
  const relevance = originalQuery ? relevanceScore(originalQuery, result.title, result.description, result.uri) : 1;
  const lowRelevance = isExternal && result.sourceId !== "manual_seed" && Boolean(originalQuery) && isLowRelevance(originalQuery, result.title, result.description, result.uri);
  const securityTags = [...new Set([
    ...securityTagsFor(result.title),
    ...(result.uri ? securityTagsFor(result.uri) : []),
    ...(result.description ? securityTagsFor(result.description) : [])
  ])];
  const scopeTags = scopeTagsFor(result.uri || null, authorizedDomains);
  const allSecurityTags = [...securityTags, ...scopeTags];
  const riskTags = riskTagsForUrl(result.uri || null, securityTags);
  const sourceType = sourceTypeForUrl(result.uri || null, result.kind);
  const providerClass = (result as any).locatorHints?.providerClass || variant.providerClass;
  
  const routing = recommendedHandlerFor(result.uri || null, sourceType, securityTags, riskTags, intent, providerClass);
  if (routing.reason) policyNotes.add(routing.reason);
  const gateReason = consentGateForResult(guardrail, providerClass, result);

  const originalHints = result.locatorHints;
  const baseResult: LocateResult = {
    title: result.title,
    uri: result.uri || null,
    url: result.uri || null,
    canonicalUrl: result.uri || null,
    snippet: result.description || result.content || "",
    sourceType,
    provider: result.sourceId,
    confidence: clampConfidence((result.score || 0.5) * (lowRelevance ? 0.5 : 1)),
    recommendedHandler: routing.handler,
    recommendedHandlerReason: routing.reason,
    locatorHints: {
      ...originalHints,
      doi,
      relevance: Math.round(relevance * 100) / 100,
      ...(lowRelevance ? { lowRelevance: true } : {}),
      sourceName: result.sourceName,
      dedupeKey: result.dedupeKey,
      trustLabel: result.trustLabel,
      kind: result.kind,
      redundancyCount: result.redundancyCount ?? 1,
      supportingRepeats: result.supportingRepeats ?? [],
      canUseWorkbenchIngest: routing.handler === "local_ingest",
      providerClass,
      policyReason: routing.reason,
      plannedStrategy: originalHints?.strategyId ?? variant.strategyId,
      fetchCandidate: false,
      accessPerformed: false,
      securityGateReason: gateReason
    },
    securityTags: allSecurityTags,
    riskTags,
    accessPerformed: false,
    localRefs: {},
    metadata: {
      ...(result.pmid ? { pmid: result.pmid } : {}),
      ...(result.providerScore === undefined ? {} : { providerScore: result.providerScore }),
      ...(result.queryProvenance === undefined ? {} : { queryProvenance: result.queryProvenance })
    }
  };

  return applyGuardrail(baseResult, gateReason);
}

function applyGuardrail(result: LocateResult, gateReason: string | null): LocateResult {
  if (!gateReason) return result;
  return {
    ...result,
    uri: null,
    url: null,
    canonicalUrl: null,
    recommendedHandler: "manual_review",
    recommendedHandlerReason: gateReason,
    riskTags: [...result.riskTags, "non_clickable_high_risk"]
  };
}

function computeGuardrailState(
  query: string,
  intent: LocateIntent,
  privacy: any
): GuardrailState {
  const lower = query.toLowerCase();
  return {
    peopleSensitive: /\b(person|people|individual|identity|dox|face)\b/.test(lower),
    imageFaceSensitive: /\b(face|facial|reverse image|lenso)\b/.test(lower),
    socialProfileSensitive: /\b(social|profile|linkedin|instagram|twitter|x\.com)\b/.test(lower),
    allowPeopleSearch: Boolean(privacy?.allowPeopleSearch),
    allowImageFaceSearch: Boolean(privacy?.allowImageFaceSearch),
    allowSocialProfileSearch: Boolean(privacy?.allowSocialProfileSearch)
  };
}

interface GuardrailState {
  peopleSensitive: boolean;
  imageFaceSensitive: boolean;
  socialProfileSensitive: boolean;
  allowPeopleSearch: boolean;
  allowImageFaceSearch: boolean;
  allowSocialProfileSearch: boolean;
}

function consentGateForResult(
  guardrail: GuardrailState,
  providerClass: LocatorProviderClass,
  result: DiscoveryResult
): string | null {
  if (guardrail.peopleSensitive && !guardrail.allowPeopleSearch) return "People-sensitive query requires explicit consent.";
  if (guardrail.imageFaceSensitive && !guardrail.allowImageFaceSearch) return "Image/Face-sensitive query requires explicit consent.";
  if (providerClass === "exposure_metadata" || providerClass === "reputation_metadata") return "High-risk provider class requires manual review.";
  return null;
}

export function mergeLocatorResults(results: DiscoveryResult[], maxResults: number) {
  const unique = new Map<string, DiscoveryResult>();
  for (const r of results) {
    const key = r.uri || `${r.sourceId}:${r.title}`;
    if (!unique.has(key)) unique.set(key, r);
  }
  const groups = new Map<string, DiscoveryResult[]>();
  for (const result of unique.values()) {
    const providerClass = result.locatorHints?.providerClass ?? "unclassified";
    groups.set(providerClass, [...(groups.get(providerClass) ?? []), result]);
  }
  const interleaved: DiscoveryResult[] = [];
  const maximumGroupLength = Math.max(0, ...[...groups.values()].map((group) => group.length));
  for (let rank = 0; rank < maximumGroupLength && interleaved.length < maxResults; rank += 1) {
    for (const group of groups.values()) {
      const result = group[rank];
      if (result) interleaved.push(result);
      if (interleaved.length >= maxResults) break;
    }
  }
  return { results: interleaved };
}

async function saveLocatorRun(
  request: { projectId: string; query: string; mode?: string; intent?: string },
  response: LocateResponse
) {
  const db = getDb();
  const runId = response.runId;

  db.prepare(`
    insert into locator_runs (id, project_id, query, mode, intent, status, result_count, request_json, diagnostics_json, warnings_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    runId,
    request.projectId,
    request.query,
    request.mode ?? "omni_locator",
    request.intent ?? "general",
    "completed",
    response.results.length,
    json(request),
    json(response.diagnostics),
    json(response.warnings),
    nowIso()
  );

  const insertResult = db.prepare(`
    insert into locator_results (
      id, run_id, ordinal, title, uri, url, canonical_url, snippet, source_type, provider,
      confidence, recommended_handler, locator_hints_json, security_tags_json, risk_tags_json,
      fetch_candidate, access_performed, local_refs_json, created_at
    )
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  response.results.forEach((result, index) => {
    insertResult.run(
      id("locres"),
      runId,
      index,
      result.title,
      result.uri,
      result.url,
      result.canonicalUrl,
      result.snippet ?? "",
      result.sourceType ?? "web",
      result.provider,
      result.confidence ?? 0,
      result.recommendedHandler,
      json(result.locatorHints ?? {}),
      json(result.securityTags ?? []),
      json(result.riskTags ?? []),
      result.fetchCandidate ? 1 : 0,
      result.accessPerformed ? 1 : 0,
      json(result.localRefs ?? {}),
      nowIso()
    );
  });
}

export function listLocatorRuns(projectId: string) {
  const db = getDb();
  const rows = db.prepare(`
    select id, project_id, query, status, result_count, created_at
    from locator_runs
    where project_id = ?
    order by created_at desc
    limit 100
  `).all(projectId) as Row[];

  return rows.map((row) => ({
    id: String(row.id),
    projectId: String(row.project_id),
    query: String(row.query),
    status: String(row.status),
    resultCount: Number(row.result_count),
    createdAt: String(row.created_at)
  }));
}

function canonicalizeUri(uri: string): string {
  return uri.toLowerCase().replace(/\/$/, "");
}

import { locateSourcesSchema } from "../../shared/contracts";
import {
  DiscoveryProviderDiagnostic,
  DiscoveryResult,
  LocatorQueryVariant,
  LocatorRunRecord,
  LocateResponse,
  LocateResult,
  LocateSourceType,
  LocatorProviderClass
} from "../../shared/types";
import { canonicalizeUri } from "../utils";
import { getDb, json, nowIso, parseJson } from "../db/index";
import { hybridSearch } from "./retrieval";
import { id, Row } from "./common";
import { buildLocatorQueryPlan, selectedProviderClasses } from "./locator/queryPlanner";
import {
  clampConfidence,
  recommendedHandlerFor,
  riskTagsForUrl,
  scopeTagsFor,
  securityTagsFor,
  sourceTypeForUrl
} from "./locator/policy";
import { mergeLocatorResults } from "./locator/ranking";
import {
  isLocatorProviderClassImplemented,
  getLocatorCapability
} from "./locator/capabilities";
import { runExternalLocatorAdapters } from "./locator/providerAdapters";
import { enrichWithInteractivePlaywrightAssist } from "./locator/playwrightAssist";

type LocateRequest = ReturnType<typeof locateSourcesSchema.parse>;

export async function locateSources(input: unknown): Promise<LocateResponse> {
  const parsed = locateSourcesSchema.parse(input);
  const warnings: string[] = [];
  const externalResults: LocateResult[] = [];
  let externalDiagnostics: LocateResponse["diagnostics"]["external"] | undefined;
  const policyNotes = new Set<string>();
  const guardrail = computeGuardrailState(parsed.query, parsed.intent, parsed.privacy);
  const classStatuses = new Map<LocatorProviderClass, {
    providerClass: LocatorProviderClass;
    status: "planned" | "attempted" | "succeeded" | "empty" | "failed" | "skipped";
    resultCount: number;
    reason?: string;
  }>();

  const queryPlan = buildLocatorQueryPlan({
    query: parsed.query,
    mode: parsed.mode,
    intent: parsed.intent,
    sourceMode: parsed.sourceMode,
    includeExternal: parsed.includeExternal,
    includeLocal: parsed.includeLocal,
    providerClasses: parsed.providerClasses,
    authorizedScope: parsed.authorizedScope
  });

  for (const providerClass of selectedProviderClasses({
    query: parsed.query,
    mode: parsed.mode,
    intent: parsed.intent,
    sourceMode: parsed.sourceMode,
    includeExternal: parsed.includeExternal,
    includeLocal: parsed.includeLocal,
    providerClasses: parsed.providerClasses,
    authorizedScope: parsed.authorizedScope
  })) {
    if (!isLocatorProviderClassImplemented(providerClass)) {
      classStatuses.set(providerClass, {
        providerClass,
        status: "skipped",
        resultCount: 0,
        reason: "provider_class_not_implemented"
      });
      continue;
    }
    if (providerClassRequiresAuthorizedScope(providerClass) && !hasAuthorizedScope(parsed.authorizedScope)) {
      classStatuses.set(providerClass, {
        providerClass,
        status: "skipped",
        resultCount: 0,
        reason: "authorized_scope_required"
      });
      policyNotes.add(`Authorized scope is required for ${providerClass} discovery.`);
      warnings.push(`Skipped ${providerClass}: add authorized scope (domain/org/product/package/repo owner).`);
      continue;
    }
    classStatuses.set(providerClass, {
      providerClass,
      status: "planned",
      resultCount: 0
    });
  }

  if (parsed.includeExternal) {
    const providerClasses = selectedProviderClasses({
      query: parsed.query,
      mode: parsed.mode,
      intent: parsed.intent,
      sourceMode: parsed.sourceMode,
      includeExternal: parsed.includeExternal,
      includeLocal: parsed.includeLocal,
      providerClasses: parsed.providerClasses,
      authorizedScope: parsed.authorizedScope
    });
    const implementedClasses = providerClasses.filter((providerClass) => classStatuses.get(providerClass)?.status !== "skipped");
    const classRuns = await runExternalLocatorAdapters(implementedClasses, queryPlan.variants, {
      projectId: parsed.projectId,
      sourceMode: parsed.sourceMode,
      maxResults: parsed.maxResults,
      sourceIds: parsed.sourceIds,
      authorizedScope: parsed.authorizedScope
    });

    externalDiagnostics = mergeExternalDiagnostics(classRuns.flatMap((run) => run.diagnostics));

    for (const classRun of classRuns) {
      if (!classRun.attempted) {
        classStatuses.set(classRun.providerClass, {
          providerClass: classRun.providerClass,
          status: "skipped",
          resultCount: 0,
          reason: classRun.reason ?? "not_attempted"
        });
        continue;
      }

      const classStatus = statusFromExternalDiagnostics(classRun.diagnostics.flatMap((item) => item?.providers ?? []));
      const status = classRun.variantResults.length > 0
        ? "succeeded"
        : classStatus.status === "failed"
          ? "failed"
          : "empty";

      classStatuses.set(classRun.providerClass, {
        providerClass: classRun.providerClass,
        status,
        resultCount: classRun.variantResults.length,
        reason: classStatus.reason
      });

      for (const entry of classRun.variantResults) {
        externalResults.push(resultToLocator(entry.result, parsed, policyNotes, entry.variant, guardrail));
      }
    }
  } else if (classStatuses.has("web_search")) {
    classStatuses.set("web_search", {
      providerClass: "web_search",
      status: "skipped",
      resultCount: 0,
      reason: "includeExternal=false"
    });
  }

  if (parsed.includeLocal && !parsed.projectId) {
    warnings.push("Local search was requested but no projectId was supplied.");
    if (classStatuses.has("local_index")) {
      classStatuses.set("local_index", {
        providerClass: "local_index",
        status: "skipped",
        resultCount: 0,
        reason: "missing_project_id"
      });
    }
  }

  const localResults = parsed.includeLocal && parsed.projectId
    ? await localLocatorResults(parsed.projectId, parsed.query, parsed.maxResults, policyNotes)
    : [];

  if (classStatuses.has("local_index")) {
    classStatuses.set("local_index", {
      providerClass: "local_index",
      status: localResults.length ? "succeeded" : "empty",
      resultCount: localResults.length
    });
  }

  const merged = mergeLocatorResults([...localResults, ...externalResults], parsed.maxResults);
  const gated = merged.results.map((result) => applyNonClickableGuardrail(result, guardrail, policyNotes));
  const interactive = await enrichWithInteractivePlaywrightAssist({
    query: parsed.query,
    results: gated,
    interactive: parsed.interactive,
    authorizedScope: parsed.authorizedScope
  });
  for (const note of interactive.notes) policyNotes.add(note);
  warnings.push(...interactive.warnings);
  for (const result of merged.results) {
    const note = typeof result.locatorHints.policyReason === "string" ? result.locatorHints.policyReason : null;
    if (note) policyNotes.add(note);
  }

  const response: LocateResponse = {
    query: parsed.query,
    mode: parsed.mode,
    intent: parsed.intent,
    results: interactive.results,
    diagnostics: {
      external: externalDiagnostics,
      localResultCount: localResults.length,
      dedupedResultCount: merged.dedupedCount,
      searchedExternal: Array.from(classStatuses.values()).some((entry) => entry.providerClass !== "local_index" && entry.status !== "skipped"),
      searchedLocal: Boolean(parsed.includeLocal && parsed.projectId && classStatuses.has("local_index")),
      queryPlan,
      providerClassCoverage: Array.from(classStatuses.values()),
      policyNotes: [...policyNotes],
      researchGaps: researchGapsFor(classStatuses)
    },
    warnings
  };

  response.runId = saveLocatorRun(parsed, response);
  return response;
}

export function listLocatorRuns(projectId: string, limit = 50): LocatorRunRecord[] {
  const db = getDb();
  const runs = db.prepare(`
    select * from locator_runs
    where project_id = ?
    order by created_at desc
    limit ?
  `).all(projectId, clampLimit(limit, 50, 200)) as Row[];

  if (runs.length === 0) return [];

  const runIds = runs.map((r) => String(r.id));
  const placeholders = runIds.map(() => "?").join(",");
  const allResults = db.prepare(`
    select * from locator_results
    where run_id in (${placeholders})
    order by run_id, ordinal asc
  `).all(...runIds) as Row[];

  const resultsByRunId = new Map<string, Row[]>();
  for (const res of allResults) {
    const rid = String(res.run_id);
    if (!resultsByRunId.has(rid)) resultsByRunId.set(rid, []);
    resultsByRunId.get(rid)!.push(res);
  }

  return runs.map((row) => rowLocatorRunFromRows(row, resultsByRunId.get(String(row.id)) || []));
}

function rowLocatorRunFromRows(row: Row, resultRows: Row[]): LocatorRunRecord {
  return {
    id: String(row.id),
    projectId: row.project_id ? String(row.project_id) : null,
    query: String(row.query),
    mode: String(row.mode) as LocatorRunRecord["mode"],
    intent: String(row.intent) as LocatorRunRecord["intent"],
    request: parseJson<Record<string, unknown>>(row.request_json, {}),
    diagnostics: parseJson<LocatorRunRecord["diagnostics"]>(row.diagnostics_json, {
      localResultCount: 0,
      dedupedResultCount: 0,
      searchedExternal: false,
      searchedLocal: false
    }),
    warnings: parseJson<string[]>(row.warnings_json, []),
    results: resultRows.map(rowLocatorResult),
    createdAt: String(row.created_at)
  };
}

async function localLocatorResults(
  projectId: string,
  query: string,
  limit: number,
  policyNotes: Set<string>
): Promise<LocateResult[]> {
  const db = getDb();
  const passages = await hybridSearch({ projectId, query, limit });
  return passages.map((passage) => {
    const source = db.prepare("select uri, kind, metadata_json from sources where id = ?").get(passage.sourceId) as Row | undefined;
    const uri = typeof source?.uri === "string" ? source.uri : null;
    const canonicalUrl = uri ? canonicalizeUri(uri) : null;
    const sourceType = sourceTypeForUrl(uri, String(source?.kind || "web"));
    const policy = {
      handler: "locator_only" as const,
      reason: "Source is already indexed locally; no external retrieval required."
    };
    policyNotes.add(policy.reason);
    return {
      title: passage.title,
      url: uri,
      canonicalUrl,
      description: passage.content,
      sourceType: uri ? sourceType : "local_passage",
      provider: "local_index",
      confidence: passage.score,
      recommendedHandler: policy.handler,
      locatorHints: {
        alreadyIndexed: true,
        reason: passage.reason,
        contentPreview: passage.content.slice(0, 500),
        policyReason: policy.reason
      },
      securityTags: securityTagsFor(`${passage.title} ${passage.content} ${uri ?? ""}`),
      riskTags: uri ? riskTagsForUrl(uri, []) : ["local_only"],
      fetchCandidate: false,
      accessPerformed: false as const,
      localRefs: {
        projectId,
        sourceId: passage.sourceId,
        documentId: passage.documentId,
        passageId: passage.passageId
      }
    };
  });
}

function resultToLocator(
  result: DiscoveryResult,
  parsed: LocateRequest,
  policyNotes: Set<string>,
  variant: LocatorQueryVariant,
  guardrail: GuardrailState
): LocateResult {
  const canonicalUrl = result.uri ? canonicalizeUri(result.uri) : null;
  const sourceType = sourceTypeForUrl(result.uri, result.kind);
  const securityTags = securityTagsFor(`${result.title} ${result.description} ${result.content} ${result.uri ?? ""}`);
  const riskTags = riskTagsForUrl(result.uri, securityTags);
  const scopeTags = scopeTagsFor(result.uri, parsed.authorizedScope?.domains ?? []);
  const policy = recommendedHandlerFor(result.uri, sourceType, securityTags, riskTags, parsed.intent);
  const providerClass = variant.providerClass;
  const capability = getLocatorCapability(providerClass);
  const sensitivity = variant.sensitivity ?? capability?.defaultResultSensitivity ?? "normal";

  let handler = policy.handler;
  let reason = policy.reason;

  if (sensitivity === "manual_review" && handler !== "manual_review") {
    handler = "manual_review";
    reason = `Manual-review class policy (${providerClass}) requires downstream review.`;
  } else if (sensitivity === "metadata_only" && handler === "local_ingest") {
    handler = "locator_only";
    reason = `Metadata-only class policy (${providerClass}) keeps this as a locator pointer.`;
  }

  const consentGate = consentGateForResult(guardrail, variant, result);
  if (consentGate) {
    handler = "manual_review";
    reason = consentGate;
  }

  policyNotes.add(reason);

  return {
    title: result.title,
    url: result.uri,
    canonicalUrl,
    description: result.description || result.content || "",
    sourceType,
    provider: result.sourceId,
    confidence: clampConfidence(result.score),
    recommendedHandler: handler,
    locatorHints: {
      sourceName: result.sourceName,
      dedupeKey: result.dedupeKey,
      trustLabel: result.trustLabel,
      kind: result.kind,
      redundancyCount: result.redundancyCount ?? 1,
      supportingRepeats: result.supportingRepeats ?? [],
      canUseWorkbenchIngest: handler === "local_ingest",
      providerClass,
      policyReason: reason,
      plannedStrategy: variant.strategyId
    },
    securityTags: [...new Set([...securityTags, ...scopeTags])],
    riskTags,
    fetchCandidate: handler === "local_ingest",
    accessPerformed: false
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

function computeGuardrailState(
  query: string,
  intent: LocateRequest["intent"],
  privacy: LocateRequest["privacy"] | undefined
): GuardrailState {
  const lower = query.toLowerCase();
  const peopleSensitive = /\b(person|people|individual|identity|dox|doxx|face|facial|headshot|portrait)\b/.test(lower);
  const imageFaceSensitive = /\b(face|facial|reverse image|image search|image match|photo match|lenso|profacefinder)\b/.test(lower);
  const socialProfileSensitive = /\b(username|handle|social|profile lookup|linkedin|instagram|facebook|x\.com|twitter|tiktok|reddit)\b/.test(lower);
  const intentSensitive = intent === "asset_discovery" && /\b(person|identity|profile)\b/.test(lower);
  return {
    peopleSensitive: peopleSensitive || intentSensitive,
    imageFaceSensitive,
    socialProfileSensitive,
    allowPeopleSearch: Boolean(privacy?.allowPeopleSearch),
    allowImageFaceSearch: Boolean(privacy?.allowImageFaceSearch),
    allowSocialProfileSearch: Boolean(privacy?.allowSocialProfileSearch)
  };
}

function consentGateForResult(
  guardrail: GuardrailState,
  variant: LocatorQueryVariant,
  result: DiscoveryResult
): string | null {
  const text = `${result.title} ${result.description} ${result.content} ${result.uri ?? ""}`.toLowerCase();
  const providerLooksImageFace = /lenso|proface|face/.test(result.sourceId) || /reverse image|facial|face match/.test(text);
  const providerLooksSocial = /social|profile|username|handle|linkedin|instagram|facebook|x\.com|twitter|tiktok|reddit/.test(text);

  if ((guardrail.imageFaceSensitive || providerLooksImageFace) && !guardrail.allowImageFaceSearch) {
    return "Image/face-search consent flag is required before opening or exporting this result.";
  }
  if ((guardrail.socialProfileSensitive || providerLooksSocial) && !guardrail.allowSocialProfileSearch) {
    return "Social-profile consent flag is required before opening or exporting this result.";
  }
  if (guardrail.peopleSensitive && !guardrail.allowPeopleSearch) {
    return "People-search consent flag is required before opening or exporting this result.";
  }
  if (variant.providerClass === "low_visibility_index") {
    return "Low-visibility index results require manual review before downstream actions.";
  }
  return null;
}

function applyNonClickableGuardrail(
  result: LocateResult,
  guardrail: GuardrailState,
  policyNotes: Set<string>
): LocateResult {
  const providerClass = typeof result.locatorHints.providerClass === "string"
    ? result.locatorHints.providerClass
    : "";
  const shouldHideLink = providerClass === "low_visibility_index" || (
    result.recommendedHandler === "manual_review" &&
    (guardrail.peopleSensitive || guardrail.imageFaceSensitive || guardrail.socialProfileSensitive)
  );
  if (!shouldHideLink || !result.url) return result;

  policyNotes.add("High-risk locator results are returned as non-clickable records for manual review.");
  return {
    ...result,
    url: null,
    canonicalUrl: result.canonicalUrl ?? null,
    riskTags: Array.from(new Set([...result.riskTags, "non_clickable_high_risk"])),
    fetchCandidate: false,
    locatorHints: {
      ...result.locatorHints,
      nonClickable: true,
      hiddenUrl: result.url
    }
  };
}

function providerClassRequiresAuthorizedScope(providerClass: LocatorProviderClass): boolean {
  return providerClass === "exposure_metadata" || providerClass === "infrastructure_history";
}

function hasAuthorizedScope(scope: LocateRequest["authorizedScope"] | undefined): boolean {
  if (!scope) return false;
  return [scope.domains, scope.organizations, scope.products, scope.repoOwners, scope.packageNames]
    .some((items) => (items ?? []).some((value) => value.trim().length > 0));
}

function saveLocatorRun(parsed: LocateRequest, response: LocateResponse) {
  const db = getDb();
  const timestamp = nowIso();
  const runId = id("loc");
  const tx = db.transaction(() => {
    db.prepare(`
      insert into locator_runs (id, project_id, query, mode, intent, request_json, diagnostics_json, warnings_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      runId,
      parsed.projectId ?? null,
      parsed.query,
      parsed.mode,
      parsed.intent,
      json(parsed),
      json(response.diagnostics),
      json(response.warnings),
      timestamp
    );

    const insertResult = db.prepare(`
      insert into locator_results (
        id, run_id, ordinal, title, url, canonical_url, source_type, provider, confidence, recommended_handler,
        locator_hints_json, security_tags_json, risk_tags_json, fetch_candidate, access_performed, local_refs_json, created_at
      )
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    response.results.forEach((result, index) => {
      insertResult.run(
        id("lrs"),
        runId,
        index,
        result.title,
        result.url,
        result.canonicalUrl,
        result.sourceType,
        result.provider,
        result.confidence,
        result.recommendedHandler,
        json(result.locatorHints),
        json(result.securityTags),
        json(result.riskTags),
        result.fetchCandidate ? 1 : 0,
        result.accessPerformed ? 1 : 0,
        json(result.localRefs ?? {}),
        timestamp
      );
    });
  });
  tx();
  return runId;
}

function rowLocatorRun(row: Row): LocatorRunRecord {
  const runId = String(row.id);
  const resultRows = getDb().prepare(`
    select * from locator_results
    where run_id = ?
    order by ordinal asc
  `).all(runId) as Row[];
  return {
    id: runId,
    projectId: row.project_id ? String(row.project_id) : null,
    query: String(row.query),
    mode: String(row.mode) as LocatorRunRecord["mode"],
    intent: String(row.intent) as LocatorRunRecord["intent"],
    request: parseJson<Record<string, unknown>>(row.request_json, {}),
    diagnostics: parseJson<LocatorRunRecord["diagnostics"]>(row.diagnostics_json, {
      localResultCount: 0,
      dedupedResultCount: 0,
      searchedExternal: false,
      searchedLocal: false
    }),
    warnings: parseJson<string[]>(row.warnings_json, []),
    results: resultRows.map(rowLocatorResult),
    createdAt: String(row.created_at)
  };
}

function rowLocatorResult(row: Row): LocateResult {
  const localRefs = parseJson<LocateResult["localRefs"] | Record<string, never>>(row.local_refs_json, {});
  return {
    title: String(row.title),
    url: row.url ? String(row.url) : null,
    canonicalUrl: row.canonical_url ? String(row.canonical_url) : null,
    description: "",
    sourceType: String(row.source_type) as LocateSourceType,
    provider: String(row.provider),
    confidence: Number(row.confidence || 0),
    recommendedHandler: String(row.recommended_handler) as LocateResult["recommendedHandler"],
    locatorHints: parseJson<Record<string, unknown>>(row.locator_hints_json, {}),
    securityTags: parseJson<string[]>(row.security_tags_json, []),
    riskTags: parseJson<string[]>(row.risk_tags_json, []),
    fetchCandidate: Boolean(row.fetch_candidate),
    accessPerformed: false,
    localRefs: Object.keys(localRefs ?? {}).length ? localRefs as LocateResult["localRefs"] : undefined
  };
}

function statusFromExternalDiagnostics(
  diagnostics: DiscoveryProviderDiagnostic[]
): { status: "succeeded" | "empty" | "failed"; resultCount: number; reason?: string } {
  const resultCount = diagnostics.reduce((sum, item) => sum + item.resultCount, 0);
  if (diagnostics.some((item) => item.status === "succeeded")) {
    return { status: "succeeded", resultCount };
  }
  if (diagnostics.some((item) => item.status === "failed")) {
    const firstError = diagnostics.find((item) => item.error)?.error;
    return { status: "failed", resultCount, reason: firstError };
  }
  return { status: "empty", resultCount };
}

function mergeExternalDiagnostics(
  diagnostics: Array<LocateResponse["diagnostics"]["external"] | undefined>
): LocateResponse["diagnostics"]["external"] | undefined {
  const present = diagnostics.filter(Boolean) as NonNullable<LocateResponse["diagnostics"]["external"]>[];
  if (!present.length) return undefined;

  const providerRows = new Map<string, DiscoveryProviderDiagnostic>();
  const coverageGapKey = new Set<string>();
  const coverageGaps: NonNullable<LocateResponse["diagnostics"]["external"]>["coverageGaps"] = [];
  let redundantRecordCount = 0;
  let uniqueProviderCount = 0;
  let selectedProviderCount = 0;

  for (const diagnostic of present) {
    redundantRecordCount += diagnostic.redundantRecordCount;
    uniqueProviderCount = Math.max(uniqueProviderCount, diagnostic.uniqueProviderCount);
    selectedProviderCount = Math.max(selectedProviderCount, diagnostic.selectedProviderCount);
    for (const gap of diagnostic.coverageGaps) {
      const key = `${gap.kind}:${gap.label}:${gap.detail}`;
      if (coverageGapKey.has(key)) continue;
      coverageGapKey.add(key);
      coverageGaps.push(gap);
    }
    for (const provider of diagnostic.providers) {
      const existing = providerRows.get(provider.sourceId);
      if (!existing) {
        providerRows.set(provider.sourceId, { ...provider });
        continue;
      }
      existing.resultCount += provider.resultCount;
      if (provider.status === "succeeded") {
        existing.status = "succeeded";
      } else if (provider.status === "failed" && existing.status !== "succeeded") {
        existing.status = "failed";
        existing.error = provider.error ?? existing.error;
      } else if (existing.status !== "succeeded" && existing.status !== "failed" && provider.status === "empty") {
        existing.status = "empty";
      }
    }
  }

  return {
    providers: Array.from(providerRows.values()),
    coverageGaps,
    redundantRecordCount,
    uniqueProviderCount,
    selectedProviderCount
  };
}

function researchGapsFor(
  classStatuses: Map<LocatorProviderClass, {
    providerClass: LocatorProviderClass;
    status: "planned" | "attempted" | "succeeded" | "empty" | "failed" | "skipped";
    resultCount: number;
    reason?: string;
  }>
): string[] {
  const gaps: string[] = [];
  for (const entry of classStatuses.values()) {
    if (entry.status === "skipped" && entry.reason === "provider_class_not_implemented") {
      gaps.push(`${entry.providerClass}: not implemented`);
    }
  }
  return gaps;
}

function clampLimit(value: unknown, fallback: number, max: number): number {
  const parsed = typeof value === "number" || typeof value === "string" ? Number(value) : fallback;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.min(max, Math.floor(parsed)));
}

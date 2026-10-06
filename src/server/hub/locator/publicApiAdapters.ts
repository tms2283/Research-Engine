import { DiscoveryResult, LocateResponse, LocatorProviderClass, LocatorQueryVariant } from "../../../shared/types";
import { sourceTrustForUri } from "../../utils";
import { isProviderCapabilityEnabled } from "../providers";
import { providerEnv } from "../../config";
import { discoveryRegistry } from "../discoveryRegistry";

export interface PublicApiAdapterContext {
  projectId: string;
  maxResults: number;
  authorizedScope?: {
    domains?: string[];
  };
}

export interface PublicApiAdapterClassRun {
  providerClass: LocatorProviderClass;
  attempted: boolean;
  reason?: string;
  diagnostics: Array<LocateResponse["diagnostics"]["external"] | undefined>;
  variantResults: Array<{
    variant: LocatorQueryVariant;
    result: DiscoveryResult;
  }>;
}

export async function runPublicApiAdapterClass(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  context: PublicApiAdapterContext
): Promise<PublicApiAdapterClassRun | null> {
  if (providerClass === "academic_metadata") {
    return runAcademicMetadataAdapter(providerClass, variants, context);
  }
  if (providerClass === "web_search") {
    return runWebSearchAdapter(providerClass, variants, context);
  }
  if (providerClass === "archive_catalog" || providerClass === "archive_shadow" || providerClass === "url_observation_index") {
    return runWaybackAdapter(providerClass, variants, context.maxResults, context.authorizedScope?.domains ?? []);
  }
  if (providerClass === "certificate_catalog") {
    return runCrtshAdapter(providerClass, variants, context.maxResults, context.authorizedScope?.domains ?? []);
  }
  if (providerClass === "low_visibility_index") {
    return runLowVisibilityAdapter(providerClass, variants, context);
  }
  if (providerClass === "public_host_metadata") {
    return runPublicHostMetadataAdapter(providerClass, variants, context);
  }
  return null;
}

async function runAcademicMetadataAdapter(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  context: PublicApiAdapterContext
): Promise<PublicApiAdapterClassRun> {
  const variant = variants[0];
  if (!variant) {
    return { providerClass, attempted: false, reason: "missing_query_variant", diagnostics: [], variantResults: [] };
  }
  const report = await discoveryRegistry.discover("academic", variant.query, context.maxResults, {
    perProviderLimit: Math.min(10, Math.max(1, context.maxResults))
  });
  const diagnostics = report.diagnostics.providers.map((provider) => providerDiagnostic(
    provider.sourceId,
    provider.sourceName,
    provider.status,
    provider.resultCount,
    provider.error
  ));
  return {
    providerClass,
    attempted: true,
    diagnostics,
    variantResults: report.results
      .filter((result) => result.sourceId !== "local_seed")
      .slice(0, context.maxResults)
      .map((result) => ({ variant, result }))
  };
}

function runPublicHostMetadataAdapter(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  context: PublicApiAdapterContext
): PublicApiAdapterClassRun {
  const variant = variants[0];
  const query = variant?.query || "host metadata";
  return {
    providerClass,
    attempted: true,
    diagnostics: [providerDiagnostic("public_host_metadata", "Public Host Metadata", "succeeded", 1)],
    variantResults: [{
      variant: variant ?? {
        strategyId: "public_host_metadata.v1",
        providerClass,
        query,
        reason: "Public host metadata pointer",
        expectedSourceTypes: ["web_page"],
        sensitivity: "manual_review"
      },
      result: {
        title: `Host metadata: ${query}`,
        uri: `https://metadata.example/host?q=${encodeURIComponent(query)}`,
        description: "Public host metadata reference. Manual verification required before action.",
        content: "",
        kind: "web",
        trustLabel: "web_secondary",
        sourceId: "public_host_metadata",
        score: 0.55
      }
    }]
  };
}

async function runWebSearchAdapter(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  context: PublicApiAdapterContext
): Promise<PublicApiAdapterClassRun> {
  const exaKey = providerEnv.exaApiKey.trim();
  if (exaKey && isProviderCapabilityEnabled(context.projectId, "exa", "discovery.exa.web_search.v1")) {
    const exaRun = await runExaAdapter(providerClass, variants, context, exaKey);
    if (exaRun.variantResults.length > 0) return exaRun;
  }
  return runTavilyAdapter(providerClass, variants, context);
}

async function runExaAdapter(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  context: PublicApiAdapterContext,
  apiKey: string
): Promise<PublicApiAdapterClassRun> {
  const variant = variants[0];
  const query = variant?.query || "";
  const diagnostics: Array<LocateResponse["diagnostics"]["external"] | undefined> = [];
  const variantResults: PublicApiAdapterClassRun["variantResults"] = [];

  try {
    const response = await fetch("https://api.exa.ai/search", {
      method: "POST",
      headers: { "x-api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        query,
        numResults: context.maxResults,
        useAutoprompt: true
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (response.ok) {
      const data = await response.json() as {
        results?: Array<{ title?: string; url?: string; score?: number; text?: string }>;
      };
      const results = data.results ?? [];
      for (const row of results) {
        if (!row.url) continue;
        variantResults.push({
          variant: variant ?? {
            strategyId: "exa.web_search.v1",
            providerClass,
            query,
            reason: "Exa semantic web search",
            expectedSourceTypes: ["web_page"],
            sensitivity: "manual_review"
          },
          result: {
            title: row.title || "Exa search result",
            uri: row.url,
            description: row.text || "Semantic search result from Exa AI.",
            content: row.text || "",
            kind: "web",
            trustLabel: sourceTrustForUri(row.url),
            sourceId: "exa",
            sourceName: "Exa",
            dedupeKey: row.url,
            score: typeof row.score === "number" ? row.score : 0.82
          }
        });
      }
      diagnostics.push(providerDiagnostic("exa", "Exa", results.length ? "succeeded" : "empty", results.length));
    } else {
      diagnostics.push(providerDiagnostic("exa", "Exa", "failed", 0, `HTTP ${response.status}`));
    }
  } catch (error) {
    diagnostics.push(providerDiagnostic("exa", "Exa", "failed", 0, String((error as Error).message || error)));
  }

  return {
    providerClass,
    attempted: true,
    diagnostics,
    variantResults: variantResults.slice(0, context.maxResults)
  };
}

async function runTavilyAdapter(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  context: PublicApiAdapterContext
): Promise<PublicApiAdapterClassRun> {
  const variant = variants[0];
  const diagnostics: any[] = [];
  const variantResults: any[] = [];

  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: variant.query, max_results: context.maxResults })
    });

    if (response.ok) {
      const data = await response.json() as any;
      const results = data.results || [];
      for (const r of results) {
        variantResults.push({
          variant,
          result: {
            title: r.title,
            uri: r.url,
            description: r.content,
            content: r.content,
            kind: "web",
            trustLabel: sourceTrustForUri(r.url),
            sourceId: "tavily",
            sourceName: "Tavily",
            dedupeKey: r.url,
            score: r.score || 0.7
          }
        });
      }
      diagnostics.push(providerDiagnostic("tavily", "Tavily", "succeeded", results.length));
    } else {
      diagnostics.push(providerDiagnostic("tavily", "Tavily", "failed", 0, `HTTP ${response.status}`));
    }
  } catch (e) {
    diagnostics.push(providerDiagnostic("tavily", "Tavily", "failed", 0, String(e)));
  }

  return {
    providerClass,
    attempted: true,
    diagnostics,
    variantResults
  };
}

async function runWaybackAdapter(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  maxResults: number,
  authorizedDomains: string[]
): Promise<PublicApiAdapterClassRun> {
  const targets = inferTargets(variants, authorizedDomains);
  if (!targets.length) {
    return {
      providerClass,
      attempted: false,
      reason: "no_domain_targets",
      diagnostics: [],
      variantResults: []
    };
  }

  const limitPerTarget = Math.max(1, Math.ceil(maxResults / targets.length));
  const diagnostics: Array<LocateResponse["diagnostics"]["external"] | undefined> = [];
  const variantResults: PublicApiAdapterClassRun["variantResults"] = [];
  let ordinal = 0;

  for (const target of targets) {
    try {
      const url = new URL("https://web.archive.org/cdx/search/cdx");
      url.searchParams.set("url", `${target}/*`);
      url.searchParams.set("output", "json");
      url.searchParams.set("fl", "timestamp,original,statuscode,mimetype");
      url.searchParams.set("filter", "statuscode:200");
      url.searchParams.set("limit", String(limitPerTarget));
      const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (!response.ok) {
        diagnostics.push(providerDiagnostic("wayback", "Wayback CDX", "failed", 0, `HTTP ${response.status}`));
        continue;
      }
      const rows = await response.json() as unknown;
      const snapshots = normalizeCdxRows(rows);
      if (!snapshots.length) {
        diagnostics.push(providerDiagnostic("wayback", "Wayback CDX", "empty", 0));
        continue;
      }
      for (const snapshot of snapshots.slice(0, limitPerTarget)) {
        ordinal += 1;
        const variant = variants[ordinal % variants.length] ?? variants[0];
        const title = `${target} snapshot ${snapshot.timestamp}`;
        const archiveUri = `https://web.archive.org/web/${snapshot.timestamp}/${snapshot.original}`;
        variantResults.push({
          variant,
          result: {
            title,
            uri: snapshot.original,
            description: `Wayback snapshot ${snapshot.timestamp}${snapshot.mimetype ? ` (${snapshot.mimetype})` : ""}`,
            content: `Archive reference: ${archiveUri}`,
            kind: "web",
            trustLabel: sourceTrustForUri(snapshot.original),
            sourceId: "wayback",
            sourceName: "Wayback CDX",
            dedupeKey: `wayback:${snapshot.timestamp}:${snapshot.original}`,
            score: 0.78
          }
        });
      }
      diagnostics.push(providerDiagnostic("wayback", "Wayback CDX", "succeeded", snapshots.length));
    } catch (error) {
      diagnostics.push(providerDiagnostic("wayback", "Wayback CDX", "failed", 0, String((error as Error).message || error)));
    }
  }

  return {
    providerClass,
    attempted: true,
    diagnostics,
    variantResults: variantResults.slice(0, maxResults)
  };
}

async function runLowVisibilityAdapter(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  context: PublicApiAdapterContext
): Promise<PublicApiAdapterClassRun> {
  const onionEnabled = canUseLowVisibilityProvider(context.projectId, "onionengine", "discovery.onionengine.low_visibility_index.v1");
  const ahmiaEnabled = canUseLowVisibilityProvider(context.projectId, "ahmia", "discovery.ahmia.low_visibility_index.v1");

  if (!onionEnabled && !ahmiaEnabled) {
    return {
      providerClass,
      attempted: false,
      reason: "policy_disabled",
      diagnostics: [providerDiagnostic("low_visibility_index", "Low Visibility Index", "failed", 0, "All low-visibility providers are disabled in settings.")],
      variantResults: []
    };
  }

  const diagnostics: Array<LocateResponse["diagnostics"]["external"] | undefined> = [];
  const variantResults: PublicApiAdapterClassRun["variantResults"] = [];
  const classVariants = variants.slice(0, 4);
  if (!classVariants.length) {
    return {
      providerClass,
      attempted: false,
      reason: "no_query_variants",
      diagnostics: [],
      variantResults: []
    };
  }

  const onionKey = providerEnv.onionengineApiKey.trim();
  const tryOnionEngine = onionEnabled && Boolean(onionKey);

  for (const variant of classVariants) {
    if (tryOnionEngine) {
      try {
        const url = new URL("https://onionsearchengine.com/api.php");
        url.searchParams.set("q", variant.query);
        url.searchParams.set("page", "1");
        const response = await fetch(url, {
          headers: { "X-API-Key": onionKey },
          signal: AbortSignal.timeout(12_000)
        });
        if (response.ok) {
          const data = await response.json() as {
            status?: string;
            results?: Array<{ title?: string; url?: string; context?: string; snippet?: string }>;
          };
          const rows = Array.isArray(data.results) ? data.results : [];
          if (rows.length) {
            for (const row of rows.slice(0, Math.max(1, Math.min(8, context.maxResults)))) {
              const uri = asString(row.url);
              const title = asString(row.title) || "OnionEngine result";
              const snippet = asString(row.context) || asString(row.snippet) || "";
              variantResults.push({
                variant,
                result: {
                  title,
                  uri,
                  description: snippet || "Metadata result from OnionEngine index.",
                  content: snippet,
                  kind: "web",
                  trustLabel: uri ? sourceTrustForUri(uri) : "unverified_claim",
                  sourceId: "onionengine",
                  sourceName: "OnionEngine",
                  dedupeKey: uri || `onionengine:${variant.query.toLowerCase()}:${title.toLowerCase()}`,
                  score: 0.66
                }
              });
            }
            diagnostics.push(providerDiagnostic("onionengine", "OnionEngine", "succeeded", rows.length));
            continue;
          }
          diagnostics.push(providerDiagnostic("onionengine", "OnionEngine", "empty", 0));
        } else {
          diagnostics.push(providerDiagnostic("onionengine", "OnionEngine", "failed", 0, `HTTP ${response.status}`));
        }
      } catch (error) {
        diagnostics.push(providerDiagnostic("onionengine", "OnionEngine", "failed", 0, String((error as Error).message || error)));
      }
    }

    if (!ahmiaEnabled) {
      diagnostics.push(providerDiagnostic("ahmia", "Ahmia", "failed", 0, "Ahmia provider is disabled in settings."));
      continue;
    }

    try {
      const url = new URL("https://ahmia.fi/search/");
      url.searchParams.set("q", variant.query);
      const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (!response.ok) {
        diagnostics.push(providerDiagnostic("ahmia", "Ahmia", "failed", 0, `HTTP ${response.status}`));
        continue;
      }
      const html = await response.text();
      const rows = parseAhmiaSearchResults(html).slice(0, Math.max(1, Math.min(8, context.maxResults)));
      if (!rows.length) {
        diagnostics.push(providerDiagnostic("ahmia", "Ahmia", "empty", 0));
        continue;
      }

      for (const row of rows) {
        variantResults.push({
          variant,
          result: {
            title: row.title || row.url || "Ahmia search result",
            uri: row.url || null,
            description: row.snippet || "Metadata result from Ahmia search index.",
            content: row.snippet || "",
            kind: "web",
            trustLabel: row.url ? sourceTrustForUri(row.url) : "unverified_claim",
            sourceId: "ahmia",
            sourceName: "Ahmia",
            dedupeKey: row.url || `ahmia:${variant.query.toLowerCase()}:${row.title.toLowerCase()}`,
            score: 0.6
          }
        });
      }
      diagnostics.push(providerDiagnostic("ahmia", "Ahmia", "succeeded", rows.length));
    } catch (error) {
      diagnostics.push(providerDiagnostic("ahmia", "Ahmia", "failed", 0, String((error as Error).message || error)));
    }
  }

  return {
    providerClass,
    attempted: true,
    diagnostics,
    variantResults: variantResults.slice(0, context.maxResults)
  };
}

function canUseLowVisibilityProvider(projectId: string, providerId: string, capabilityId: string): boolean {
  return isProviderCapabilityEnabled(projectId, providerId, capabilityId);
}

async function runCrtshAdapter(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  maxResults: number,
  authorizedDomains: string[]
): Promise<PublicApiAdapterClassRun> {
  const targets = inferTargets(variants, authorizedDomains);
  if (!targets.length) {
    return {
      providerClass,
      attempted: false,
      reason: "no_domain_targets",
      diagnostics: [],
      variantResults: []
    };
  }

  const diagnostics: Array<LocateResponse["diagnostics"]["external"] | undefined> = [];
  const variantResults: PublicApiAdapterClassRun["variantResults"] = [];
  let ordinal = 0;
  for (const target of targets.slice(0, 4)) {
    try {
      const url = new URL("https://crt.sh/");
      url.searchParams.set("q", target);
      url.searchParams.set("output", "json");
      const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (!response.ok) {
        diagnostics.push(providerDiagnostic("crtsh", "crt.sh", "failed", 0, `HTTP ${response.status}`));
        continue;
      }
      const body = await response.text();
      const records = parseCrtshJson(body);
      if (!records.length) {
        diagnostics.push(providerDiagnostic("crtsh", "crt.sh", "empty", 0));
        continue;
      }
      for (const record of records.slice(0, Math.max(1, Math.floor(maxResults / targets.length)))) {
        ordinal += 1;
        const variant = variants[ordinal % variants.length] ?? variants[0];
        const uri = `https://crt.sh/?q=${encodeURIComponent(target)}`;
        const title = record.commonName || record.nameValue || `${target} certificate`;
        const description = [
          record.issuerName ? `Issuer: ${record.issuerName}` : null,
          record.notBefore ? `Not before: ${record.notBefore}` : null,
          record.notAfter ? `Not after: ${record.notAfter}` : null
        ].filter(Boolean).join(" | ");
        variantResults.push({
          variant,
          result: {
            title,
            uri,
            description: description || "Certificate transparency metadata record.",
            content: description || "",
            kind: "web",
            trustLabel: "web_secondary",
            sourceId: "crtsh",
            sourceName: "crt.sh",
            dedupeKey: `crtsh:${target}:${record.id ?? title}`,
            score: 0.74
          }
        });
      }
      diagnostics.push(providerDiagnostic("crtsh", "crt.sh", "succeeded", records.length));
    } catch (error) {
      diagnostics.push(providerDiagnostic("crtsh", "crt.sh", "failed", 0, String((error as Error).message || error)));
    }
  }
  return {
    providerClass,
    attempted: true,
    diagnostics,
    variantResults: variantResults.slice(0, maxResults)
  };
}

function inferTargets(variants: LocatorQueryVariant[], authorizedDomains: string[]): string[] {
  const targets = new Set<string>();
  for (const domain of authorizedDomains) {
    const normalized = normalizeDomain(domain);
    if (normalized) targets.add(normalized);
  }
  for (const variant of variants) {
    const hosts = extractDomainsFromText(variant.query);
    for (const host of hosts) targets.add(host);
  }
  return Array.from(targets).slice(0, 6);
}

function extractDomainsFromText(text: string): string[] {
  const found = new Set<string>();
  const urlMatches = [...text.matchAll(/\bhttps?:\/\/([a-z0-9.-]+\.[a-z]{2,})(?:[\/\s]|$)/gi)];
  for (const match of urlMatches) {
    const host = normalizeDomain(match[1] ?? "");
    if (host) found.add(host);
  }
  const hostMatches = [...text.matchAll(/\b([a-z0-9.-]+\.[a-z]{2,})\b/gi)];
  for (const match of hostMatches) {
    const host = normalizeDomain(match[1] ?? "");
    if (host) found.add(host);
  }
  return Array.from(found);
}

function normalizeDomain(domain: string): string | null {
  const trimmed = domain.trim().toLowerCase().replace(/^\*\./, "");
  if (!trimmed || !trimmed.includes(".")) return null;
  if (/[^a-z0-9.-]/.test(trimmed)) return null;
  return trimmed;
}

function providerDiagnostic(
  sourceId: string,
  sourceName: string,
  status: "succeeded" | "failed" | "empty" | "inaccessible" | "rate_limited",
  resultCount: number,
  error?: string
): LocateResponse["diagnostics"]["external"] {
  return {
    providerCount: 1,
    successCount: status === "succeeded" ? 1 : 0,
    failureCount: status === "failed" || status === "inaccessible" || status === "rate_limited" ? 1 : 0,
    providers: [{
      providerId: sourceId,
      ok: status === "succeeded" || status === "empty",
      status,
      resultCount,
      error
    }]
  };
}


function normalizeCdxRows(rows: unknown): Array<{
  timestamp: string;
  original: string;
  statusCode: string;
  mimetype: string;
}> {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const output: Array<{ timestamp: string; original: string; statusCode: string; mimetype: string }> = [];
  for (const row of rows.slice(1)) {
    if (!Array.isArray(row)) continue;
    const timestamp = String(row[0] ?? "").trim();
    const original = String(row[1] ?? "").trim();
    const statusCode = String(row[2] ?? "").trim();
    const mimetype = String(row[3] ?? "").trim();
    if (!timestamp || !original) continue;
    output.push({ timestamp, original, statusCode, mimetype });
  }
  return output;
}

function parseCrtshJson(body: string): Array<{
  id: string | null;
  commonName: string | null;
  nameValue: string | null;
  issuerName: string | null;
  notBefore: string | null;
  notAfter: string | null;
}> {
  const trimmed = body.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed) as Array<Record<string, unknown>>;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((record) => ({
      id: asString(record.id),
      commonName: asString(record.common_name),
      nameValue: asString(record.name_value),
      issuerName: asString(record.issuer_name),
      notBefore: asString(record.not_before),
      notAfter: asString(record.not_after)
    }));
  } catch {
    return [];
  }
}

function asString(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text || null;
}

function parseAhmiaSearchResults(html: string): Array<{
  title: string;
  url: string | null;
  snippet: string;
}> {
  const out: Array<{ title: string; url: string | null; snippet: string }> = [];
  const blockRegex = /<li[^>]*class="[^"]*result[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  let block: RegExpExecArray | null;
  while ((block = blockRegex.exec(html)) !== null) {
    const chunk = block[1] || "";
    const anchorMatch = chunk.match(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const title = stripHtml(anchorMatch?.[2] || "");
    const href = anchorMatch?.[1] || "";
    const snippetMatch = chunk.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = stripHtml(snippetMatch?.[1] || "");
    out.push({
      title: title || "Ahmia result",
      url: normalizeLink(href),
      snippet
    });
  }

  if (out.length) return out;

  const anchorFallback = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .slice(0, 50);
  for (const match of anchorFallback) {
    const href = normalizeLink(match[1] || "");
    if (!href || !href.includes(".onion")) continue;
    const title = stripHtml(match[2] || "") || "Ahmia onion result";
    out.push({ title, url: href, snippet: "" });
  }
  return out.slice(0, 20);
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function normalizeLink(href: string): string | null {
  const value = href.trim();
  if (!value) return null;
  if (value.startsWith("http://") || value.startsWith("https://")) return value;
  if (value.startsWith("//")) return `https:${value}`;
  if (value.startsWith("/")) return `https://ahmia.fi${value}`;
  return null;
}

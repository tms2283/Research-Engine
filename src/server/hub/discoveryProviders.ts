import { DiscoveryProvider, } from "./discoveryTypes";
import { providerEnv } from "../config";
import { sourceTrustForUri } from "../utils";
import { TrustLabel } from "../../shared/types";
import { discoverAcademicIndexReport } from "../academicDiscovery";

export function createDiscoveryProviders(): DiscoveryProvider[] {
  return [
    {
      id: "tavily",
      name: "Tavily Search",
      discover: async (query, limit) => {
        const apiKey = providerEnv.tavilyApiKey;
        if (!apiKey) return [];
        const response = await fetch("https://api.tavily.com/search", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ api_key: apiKey, query, max_results: limit, search_depth: "advanced" }),
          signal: AbortSignal.timeout(18000)
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json() as { results?: Array<{ title?: string; url?: string; content?: string }> };
        return (data.results ?? []).filter((r) => r.title && r.url).map((r) => ({
          title: r.title!,
          uri: r.url!,
          description: r.content || "",
          content: r.content || "",
          kind: "web" as const,
          trustLabel: sourceTrustForUri(r.url),
          sourceId: "tavily",
          dedupeKey: `url:${r.url}`,
          score: 0.9
        }));
      }
    },
    {
      id: "wikipedia",
      name: "Wikipedia",
      discover: async (query, limit) => {
        const url = new URL("https://en.wikipedia.org/w/api.php");
        url.searchParams.set("action", "query");
        url.searchParams.set("list", "search");
        url.searchParams.set("srsearch", query);
        url.searchParams.set("format", "json");
        url.searchParams.set("srlimit", String(limit));
        const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) return [];
        const data = await response.json() as { query?: { search?: Array<{ title: string; snippet: string }> } };
        return (data.query?.search ?? []).map((item) => ({
          title: item.title,
          uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
          description: item.snippet.replace(/<[^>]+>/g, ""),
          content: item.snippet.replace(/<[^>]+>/g, ""),
          kind: "web" as const,
          trustLabel: "web_secondary" as const,
          sourceId: "wikipedia",
          dedupeKey: `wiki:${item.title}`,
          score: 0.8
        }));
      }
    },
    {
      id: "brave",
      name: "Brave Search",
      discover: async (query, limit) => {
        const apiKey = providerEnv.braveApiKey;
        if (!apiKey) return [];
        const response = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`, {
          headers: { "X-Subscription-Token": apiKey, "Accept": "application/json" },
          signal: AbortSignal.timeout(12000)
        });
        if (!response.ok) return [];
        const data = await response.json() as { web?: { results?: Array<{ title: string; url: string; description: string }> } };
        return (data.web?.results ?? []).map((r) => ({
          title: r.title,
          uri: r.url,
          description: r.description,
          content: r.description,
          kind: "web" as const,
          trustLabel: sourceTrustForUri(r.url),
          sourceId: "brave",
          dedupeKey: `url:${r.url}`,
          score: 0.85
        }));
      }
    },
    {
      id: "exa",
      name: "Exa AI",
      discover: async (query, limit) => {
        const apiKey = providerEnv.exaApiKey;
        if (!apiKey) return [];
        const response = await fetch("https://api.exa.ai/search", {
          method: "POST",
          headers: { "x-api-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({ query, numResults: limit, useAutoprompt: true }),
          signal: AbortSignal.timeout(15000)
        });
        if (!response.ok) return [];
        const data = await response.json() as { results?: Array<{ title: string; url: string; score: number }> };
        return (data.results ?? []).map((r) => ({
          title: r.title || "Untitled Exa Result",
          uri: r.url,
          description: "Semantic search result from Exa AI.",
          content: "",
          kind: "web" as const,
          trustLabel: sourceTrustForUri(r.url),
          sourceId: "exa",
          dedupeKey: `url:${r.url}`,
          score: r.score
        }));
      }
    },
    {
      id: "firecrawl",
      name: "Firecrawl",
      discover: async (query, limit) => {
        const apiKey = providerEnv.firecrawlApiKey;
        if (!apiKey) return [];
        const response = await fetch("https://api.firecrawl.dev/v1/search", {
          method: "POST",
          headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ query, limit, lang: "en" }),
          signal: AbortSignal.timeout(15000)
        });
        if (!response.ok) return [];
        const data = await response.json() as { data?: Array<{ title: string; url: string; markdown?: string; description?: string }> };
        return (data.data ?? []).map((r) => ({
          title: r.title,
          uri: r.url,
          description: r.description || "Firecrawl web result.",
          content: r.markdown || r.description || "",
          kind: "web" as const,
          trustLabel: sourceTrustForUri(r.url),
          sourceId: "firecrawl",
          dedupeKey: `url:${r.url}`,
          score: 0.88
        }));
      }
    },
    {
      id: "wayback",
      name: "Wayback CDX",
      discover: async (query, limit) => {
        const domains = extractDomainsFromQuery(query);
        if (!domains.length) return [];
        const target = domains[0];
        const url = new URL("https://web.archive.org/cdx/search/cdx");
        url.searchParams.set("url", `${target}/*`);
        url.searchParams.set("output", "json");
        url.searchParams.set("fl", "timestamp,original,statuscode,mimetype");
        url.searchParams.set("filter", "statuscode:200");
        url.searchParams.set("limit", String(Math.max(1, limit)));
        const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) return [];
        const rows = await response.json() as unknown;
        const entries = normalizeCdx(rows).slice(0, limit);
        return entries.map((entry) => ({
          title: `${target} snapshot ${entry.timestamp}`,
          uri: entry.original,
          description: `Historical snapshot from Wayback CDX (${entry.timestamp}).`,
          content: `Archive reference: https://web.archive.org/web/${entry.timestamp}/${entry.original}`,
          kind: "web" as const,
          trustLabel: sourceTrustForUri(entry.original),
          sourceId: "wayback",
          dedupeKey: `wayback:${entry.timestamp}:${entry.original}`,
          score: 0.76
        }));
      }
    },
    {
      id: "commoncrawl",
      name: "Common Crawl",
      discover: async (query, limit) => {
        const domains = extractDomainsFromQuery(query);
        if (!domains.length) return [];
        const target = domains[0];
        const infoResponse = await fetch("https://index.commoncrawl.org/collinfo.json", {
          signal: AbortSignal.timeout(12000)
        });
        if (!infoResponse.ok) return [];
        const collections = await infoResponse.json() as Array<Record<string, unknown>>;
        const latestApi = toOptionalString(collections[0]?.api);
        if (!latestApi) return [];

        const indexUrl = new URL(latestApi);
        indexUrl.searchParams.set("url", `${target}/*`);
        indexUrl.searchParams.set("output", "json");
        indexUrl.searchParams.set("limit", String(Math.max(1, Math.min(25, limit))));
        const response = await fetch(indexUrl, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) return [];
        const rows = parseCommonCrawlRows(await response.text()).slice(0, limit);
        return rows.map((row, index) => ({
          title: row.url ? `${target} crawl record` : `Common Crawl record ${index + 1}`,
          uri: row.url,
          description: `Common Crawl index metadata${row.timestamp ? ` (${row.timestamp})` : ""}.`,
          content: row.filename ? `WARC reference: ${row.filename}` : "Common Crawl URL index record.",
          kind: "web" as const,
          trustLabel: row.url ? sourceTrustForUri(row.url) : "web_secondary" as const,
          sourceId: "commoncrawl",
          dedupeKey: `commoncrawl:${row.timestamp || "na"}:${row.url || index}`,
          score: 0.71
        }));
      }
    },
    {
      id: "crtsh",
      name: "crt.sh",
      discover: async (query, limit) => {
        const domains = extractDomainsFromQuery(query);
        if (!domains.length) return [];
        const target = domains[0];
        const url = new URL("https://crt.sh/");
        url.searchParams.set("q", target);
        url.searchParams.set("output", "json");
        const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) return [];
        const text = await response.text();
        const parsed = parseCrtshResponse(text).slice(0, limit);
        return parsed.map((entry, index) => ({
          title: entry.commonName || entry.nameValue || `${target} certificate`,
          uri: `https://crt.sh/?q=${encodeURIComponent(target)}`,
          description: entry.issuerName ? `Certificate metadata from ${entry.issuerName}.` : "Certificate transparency metadata record.",
          content: `Certificate metadata for ${target}${entry.notAfter ? `, expires ${entry.notAfter}` : ""}.`,
          kind: "web" as const,
          trustLabel: "web_secondary" as const,
          sourceId: "crtsh",
          dedupeKey: `crtsh:${target}:${entry.id ?? entry.commonName ?? entry.nameValue ?? String(index)}`,
          score: 0.73
        }));
      }
    },
    {
      id: "semanticscholar",
      name: "Semantic Scholar",
      discover: async (query, limit, options) => {
        const academic = await discoverAcademicIndexReport(query, limit, {
          sourceIds: ["semanticscholar"],
          perProviderLimit: options?.perProviderLimit
        });
        return {
          results: academic.results
            .filter((result) => result.sourceId === "semanticscholar")
            .map((r, index) => ({
              ...r,
              content: r.content || r.description,
              trustLabel: r.trustLabel as TrustLabel,
              score: normalizedAcademicCandidateScore(r.providerScore, index)
            })),
          diagnostics: academic.diagnostics.providers
        };
      }
    },
    {
      id: "pubmed",
      name: "PubMed",
      discover: async (query, limit, options) => {
        const academic = await discoverAcademicIndexReport(query, limit, {
          sourceIds: ["pubmed"],
          perProviderLimit: options?.perProviderLimit
        });
        return {
          results: academic.results
            .filter((result) => result.sourceId === "pubmed")
            .map((r, index) => ({
              ...r,
              content: r.content || r.description,
              trustLabel: r.trustLabel as TrustLabel,
              score: normalizedAcademicCandidateScore(r.providerScore, index)
            })),
          diagnostics: academic.diagnostics.providers
        };
      }
    },
    {
      id: "unpaywall",
      name: "Unpaywall",
      discover: async (query) => {
        const email = providerEnv.unpaywallEmail;
        if (!email) return [];
        const doi = extractDoi(query);
        if (!doi) return [];
        const response = await fetch(`https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(email)}`, {
          signal: AbortSignal.timeout(12000)
        });
        if (!response.ok) return [];
        const data = await response.json() as Record<string, unknown>;
        const landing = toOptionalString(data.best_oa_location && typeof data.best_oa_location === "object" ? (data.best_oa_location as Record<string, unknown>).url : data.doi_url);
        return [{
          title: toOptionalString(data.title) || `Unpaywall metadata for ${doi}`,
          uri: landing || `https://doi.org/${doi}`,
          description: `Open-access metadata record for DOI ${doi}.`,
          content: "",
          kind: "web" as const,
          trustLabel: "web_secondary" as const,
          sourceId: "unpaywall",
          dedupeKey: `unpaywall:${doi}`,
          score: 0.72
        }];
      }
    },
    {
      id: "sec_edgar",
      name: "SEC EDGAR",
      discover: async (query) => {
        const cik = extractCik(query);
        if (!cik) return [];
        const response = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
          headers: { "User-Agent": "ResearchWorkbench/0.1 (local metadata locator)" },
          signal: AbortSignal.timeout(12000)
        });
        if (!response.ok) return [];
        const data = await response.json() as Record<string, unknown>;
        const name = toOptionalString(data.name) || `CIK ${cik}`;
        const tickers = Array.isArray(data.tickers) ? data.tickers.map((item) => toOptionalString(item)).filter(Boolean).join(", ") : "";
        return [{
          title: `${name} (${cik})`,
          uri: `https://www.sec.gov/edgar/browse/?CIK=${cik}`,
          description: tickers ? `SEC filer profile. Tickers: ${tickers}.` : "SEC filer profile metadata.",
          content: "",
          kind: "web" as const,
          trustLabel: "web_secondary" as const,
          sourceId: "sec_edgar",
          dedupeKey: `sec:${cik}`,
          score: 0.73
        }];
      }
    },
    {
      id: "usaspending",
      name: "USAspending",
      discover: async (query, limit) => {
        const response = await fetch("https://api.usaspending.gov/api/v2/autocomplete/recipient/", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ search_text: query.slice(0, 120), limit: Math.max(1, Math.min(10, limit)) }),
          signal: AbortSignal.timeout(12000)
        });
        if (!response.ok) return [];
        const data = await response.json() as { results?: Array<Record<string, unknown>> };
        return (data.results ?? []).map((row, index) => {
          const recipient = toOptionalString(row.recipient_name) || "Unknown recipient";
          return {
            title: recipient,
            uri: "https://www.usaspending.gov/",
            description: "USAspending recipient metadata match.",
            content: "",
            kind: "web" as const,
            trustLabel: "web_secondary" as const,
            sourceId: "usaspending",
            dedupeKey: `usaspending:${recipient}:${index}`,
            score: 0.68
          };
        });
      }
    },
    {
      id: "opencorporates",
      name: "OpenCorporates",
      discover: async (query, limit) => {
        const url = new URL("https://api.opencorporates.com/v0.4/companies/search");
        url.searchParams.set("q", query);
        url.searchParams.set("per_page", String(Math.max(1, Math.min(20, limit))));
        const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) return [];
        const data = await response.json() as { results?: { companies?: Array<{ company?: Record<string, unknown> }> } };
        const companies = data.results?.companies ?? [];
        return companies.map((entry, index) => {
          const company = entry.company ?? {};
          const name = toOptionalString(company.name) || "OpenCorporates company";
          const companyNumber = toOptionalString(company.company_number) || String(index);
          const jurisdiction = toOptionalString(company.jurisdiction_code) || "global";
          return {
            title: name,
            uri: toOptionalString(company.opencorporates_url) || "https://opencorporates.com/",
            description: `Company registry metadata (${jurisdiction} / ${companyNumber}).`,
            content: "",
            kind: "web" as const,
            trustLabel: "web_secondary" as const,
            sourceId: "opencorporates",
            dedupeKey: `opencorporates:${jurisdiction}:${companyNumber}`,
            score: 0.7
          };
        });
      }
    },
    {
      id: "etherscan",
      name: "Etherscan",
      discover: async (query, limit) => {
        if (!providerEnv.etherscanApiKey) return [];
        const address = extractEthAddress(query);
        if (!address) return [];
        const url = new URL("https://api.etherscan.io/v2/api");
        url.searchParams.set("chainid", "1");
        url.searchParams.set("module", "account");
        url.searchParams.set("action", "txlist");
        url.searchParams.set("address", address);
        url.searchParams.set("startblock", "0");
        url.searchParams.set("endblock", "99999999");
        url.searchParams.set("page", "1");
        url.searchParams.set("offset", String(Math.max(1, Math.min(10, limit))));
        url.searchParams.set("sort", "desc");
        url.searchParams.set("apikey", providerEnv.etherscanApiKey);
        const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) return [];
        const data = await response.json() as { result?: Array<Record<string, unknown>> };
        return (data.result ?? []).map((item, index) => ({
          title: `ETH tx ${toOptionalString(item.hash)?.slice(0, 12) || index}`,
          uri: toOptionalString(item.hash) ? `https://etherscan.io/tx/${toOptionalString(item.hash)}` : `https://etherscan.io/address/${address}`,
          description: `Etherscan transaction metadata for ${address}.`,
          content: "",
          kind: "web" as const,
          trustLabel: "web_secondary" as const,
          sourceId: "etherscan",
          dedupeKey: `etherscan:${toOptionalString(item.hash) || index}`,
          score: 0.69
        }));
      }
    },
    {
      id: "blockcypher",
      name: "BlockCypher",
      discover: async (query) => {
        const target = extractBlockchainAddress(query);
        if (!target) return [];
        const base = target.startsWith("0x")
          ? `https://api.blockcypher.com/v1/eth/main/addrs/${target}/balance`
          : `https://api.blockcypher.com/v1/btc/main/addrs/${target}/balance`;
        const response = await fetch(base, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) return [];
        const data = await response.json() as Record<string, unknown>;
        return [{
          title: `Blockchain address ${target.slice(0, 12)}...`,
          uri: target.startsWith("0x")
            ? `https://www.blockchain.com/explorer/addresses/eth/${target}`
            : `https://www.blockchain.com/explorer/addresses/btc/${target}`,
          description: `Address metadata from BlockCypher. Final balance: ${toOptionalString(data.final_balance) || "unknown"}.`,
          content: "",
          kind: "web" as const,
          trustLabel: "web_secondary" as const,
          sourceId: "blockcypher",
          dedupeKey: `blockcypher:${target}`,
          score: 0.68
        }];
      }
    },
    {
      id: "you",
      name: "You.com Search",
      discover: async (query, limit) => {
        const apiKey = providerEnv.youApiKey;
        if (!apiKey) return [];
        const response = await fetch(`https://api.ydc-index.io/search?query=${encodeURIComponent(query)}&num_web_results=${limit}`, {
          headers: { "X-API-Key": apiKey },
          signal: AbortSignal.timeout(15000)
        });
        if (!response.ok) return [];
        const data = await response.json() as { hits?: Array<{ title: string; url: string; snippets?: string[] }> };
        return (data.hits ?? []).map((hit) => ({
          title: hit.title,
          uri: hit.url,
          description: (hit.snippets || []).join(" "),
          content: (hit.snippets || []).join("\n\n"),
          kind: "web" as const,
          trustLabel: sourceTrustForUri(hit.url),
          sourceId: "you",
          dedupeKey: `url:${hit.url}`,
          score: 0.87
        }));
      }
    },
    {
      id: "academic",
      name: "Academic Index",
      discover: async (query, limit, options) => {
        const academic = await discoverAcademicIndexReport(query, limit, {
          sourceIds: options?.sourceIds,
          perProviderLimit: options?.perProviderLimit
        });
        return {
          results: academic.results.map((r, index) => ({
            ...r,
            content: r.content || r.description,
            trustLabel: r.trustLabel as TrustLabel,
            score: normalizedAcademicCandidateScore(r.providerScore, index)
          })),
          diagnostics: academic.diagnostics.providers
        };
      }
    }
  ];
}

/** Normalizes academic metadata scores into the registry's shared 0..1 range. */
export function normalizedAcademicCandidateScore(providerScore: number, rankIndex: number): number {
  const boundedProviderScore = Math.max(0, Math.min(100, Number.isFinite(providerScore) ? providerScore : 0));
  const boundedRank = Math.max(0, Math.min(20, Number.isInteger(rankIndex) ? rankIndex : 20));
  return Number(Math.max(0.7, 0.9 - boundedRank * 0.01 + boundedProviderScore / 10_000).toFixed(4));
}

function extractDomainsFromQuery(query: string): string[] {
  const domains = new Set<string>();
  const hostMatches = [...query.matchAll(/\b([a-z0-9.-]+\.[a-z]{2,})\b/gi)];
  for (const match of hostMatches) {
    const value = String(match[1] || "").toLowerCase();
    if (value && !/[^a-z0-9.-]/.test(value)) {
      domains.add(value.replace(/^\*\./, ""));
    }
  }
  return Array.from(domains);
}

function normalizeCdx(rows: unknown): Array<{ timestamp: string; original: string }> {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const out: Array<{ timestamp: string; original: string }> = [];
  for (const row of rows.slice(1)) {
    if (!Array.isArray(row)) continue;
    const timestamp = String(row[0] ?? "");
    const original = String(row[1] ?? "");
    if (!timestamp || !original) continue;
    out.push({ timestamp, original });
  }
  return out;
}

function parseCrtshResponse(text: string): Array<{
  id: string | null;
  commonName: string | null;
  nameValue: string | null;
  issuerName: string | null;
  notAfter: string | null;
}> {
  try {
    const parsed = JSON.parse(text) as Array<Record<string, unknown>>;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      id: toOptionalString(item.id),
      commonName: toOptionalString(item.common_name),
      nameValue: toOptionalString(item.name_value),
      issuerName: toOptionalString(item.issuer_name),
      notAfter: toOptionalString(item.not_after)
    }));
  } catch {
    return [];
  }
}

function toOptionalString(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text || null;
}

function extractDoi(text: string): string | null {
  const match = text.match(/\b(10\.\d{4,9}\/[-._;()/:a-z0-9]+)\b/i);
  if (!match?.[1]) return null;
  return match[1].replace(/[)\].,;]+$/, "");
}

function extractCik(text: string): string | null {
  const explicit = text.match(/\bCIK\s*0*([0-9]{1,10})\b/i);
  const loose = explicit?.[1] ? null : text.match(/\b0*([0-9]{6,10})\b/);
  const raw = explicit?.[1] || loose?.[1];
  if (!raw) return null;
  return raw.padStart(10, "0");
}

function extractEthAddress(text: string): string | null {
  const match = text.match(/\b0x[a-f0-9]{40}\b/i);
  return match?.[0]?.toLowerCase() || null;
}

function extractBlockchainAddress(text: string): string | null {
  const eth = extractEthAddress(text);
  if (eth) return eth;
  const btc = text.match(/\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b/);
  return btc?.[0] || null;
}

function parseCommonCrawlRows(body: string): Array<{ url: string | null; timestamp: string | null; filename: string | null }> {
  const rows: Array<{ url: string | null; timestamp: string | null; filename: string | null }> = [];
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      rows.push({
        url: toOptionalString(parsed.url),
        timestamp: toOptionalString(parsed.timestamp),
        filename: toOptionalString(parsed.filename)
      });
    } catch {
      continue;
    }
  }
  return rows;
}

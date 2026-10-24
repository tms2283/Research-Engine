import { DiscoveryProviderDiagnostic, DiscoveryResult } from "../../shared/types";
import { DiscoveryProvider, type DiscoveryOptions } from "./discoveryTypes";
import { createDiscoveryProviders } from "./discoveryProviders";

const ACADEMIC_PROVIDER_IDS = new Set([
  "academic",
  "unpaywall"
]);

// The aggregate academic adapter already queries these indexes. Retain their
// direct registry entries for explicit/internal use, but never double-call them
// during an orchestrated academic or mixed search.
const ACADEMIC_AGGREGATE_ALIASES = new Set(["semanticscholar", "pubmed"]);

export class DiscoveryRegistry {
  private providers = new Map<string, DiscoveryProvider>();

  register(provider: DiscoveryProvider) {
    this.providers.set(provider.id, provider);
  }

  getProvider(id: string) {
    return this.providers.get(id);
  }

  allClasses(): string[] {
    return [
      "web_search",
      "academic_metadata",
      "public_records",
      "blockchain_metadata",
      "infrastructure_history",
      "exposure_metadata",
      "public_host_metadata",
      "archive_catalog",
      "certificate_catalog",
      "low_visibility_index",
      "public_snippet_index",
      "reputation_metadata",
      "image_locator"
    ];
  }

  async discover(mode: "all" | "web" | "academic", query: string, limit: number, options: DiscoveryOptions = {}) {
    const rawResults: DiscoveryResult[] = [];
    const diagnostics: DiscoveryProviderDiagnostic[] = [];

    const activeProviders = Array.from(this.providers.values()).filter((p) => {
      if (options.providerIds?.length && !options.providerIds.includes(p.id)) return false;
      if (ACADEMIC_AGGREGATE_ALIASES.has(p.id)) return false;
      if (mode === "academic") return ACADEMIC_PROVIDER_IDS.has(p.id);
      if (mode === "web") return !ACADEMIC_PROVIDER_IDS.has(p.id);
      return true;
    });

    const settled = await Promise.allSettled(activeProviders.map(async p => {
      return p.discover(query, limit, options);
    }));

    settled.forEach((res, index) => {
      const p = activeProviders[index];
      if (res.status === "fulfilled") {
        const val = res.value;
        if (Array.isArray(val)) {
          rawResults.push(...val);
          diagnostics.push({
            sourceId: p.id,
            sourceName: p.name,
            status: val.length ? "succeeded" : "empty",
            resultCount: val.length
          });
        } else {
          rawResults.push(...val.results);
          if (val.diagnostics) {
            diagnostics.push(...val.diagnostics);
          } else {
            diagnostics.push({
              sourceId: p.id,
              sourceName: p.name,
              status: val.results.length ? "succeeded" : "empty",
              resultCount: val.results.length
            });
          }
        }
      } else {
        diagnostics.push({
          sourceId: p.id,
          sourceName: p.name,
          status: "failed",
          resultCount: 0,
          error: res.status === "rejected" ? String(res.reason) : "Unknown error"
        });
      }
    });

    const merged = this.mergeDiscoveryResults(rawResults, limit);

    if (merged.length === 0) {
      merged.push({
        title: `Manual research seed: ${query}`,
        uri: null,
        description: `This seed was automatically created because no external results were found for the query: "${query}".`,
        content: `Manual research seed for query: ${query}`,
        kind: "web",
        trustLabel: "unverified_claim",
        sourceId: "local_seed",
        dedupeKey: `seed:${query}`,
        score: 0.1
      });
    }

    return { results: merged, diagnostics: this.buildDiagnostics(diagnostics, merged, activeProviders.length) };
  }

  private mergeDiscoveryResults(results: DiscoveryResult[], limit: number): DiscoveryResult[] {
    const sorted = [...results].sort((a, b) => b.score - a.score);
    const seenTitle = new Map<string, DiscoveryResult>();
    const seenUri = new Map<string, DiscoveryResult>();
    const ordered: DiscoveryResult[] = [];

    for (const res of sorted) {
      const normTitle = res.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20);
      const normUri = res.uri ? res.uri.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").split("#")[0] : null;
      
      const existing = seenTitle.get(normTitle) || (normUri ? seenUri.get(normUri) : null);
      
      if (existing) {
        existing.redundancyCount = (existing.redundancyCount || 1) + 1;
        if (!existing.supportingRepeats) existing.supportingRepeats = [];
        existing.supportingRepeats.push({
          title: res.title,
          uri: res.uri,
          sourceId: res.sourceId
        });
        continue;
      }

      seenTitle.set(normTitle, res);
      if (normUri) seenUri.set(normUri, res);
      ordered.push(res);
    }

    return ordered.slice(0, limit);
  }

  private buildDiagnostics(providers: DiscoveryProviderDiagnostic[], results: DiscoveryResult[], totalProviders: number) {
    const uniqueCount = results.filter(r => r.sourceId !== "local_seed").length;
    const redundantCount = results.reduce((sum, r) => sum + (r.redundancyCount ? r.redundancyCount - 1 : 0), 0);
    
    return {
      providers,
      coverageGaps: [],
      redundantRecordCount: redundantCount,
      uniqueProviderCount: uniqueCount,
      selectedProviderCount: totalProviders
    };
  }
}

export const discoveryRegistry = new DiscoveryRegistry();
for (const provider of createDiscoveryProviders()) {
  discoveryRegistry.register(provider);
}

import type { DiscoveryResult, Source } from "../../shared/types";

export function interleaveDiscoveries(results: DiscoveryResult[]): DiscoveryResult[] {
  return [...results].sort((a, b) => b.score - a.score);
}

export function reconcileDiscoveries(results: DiscoveryResult[], imported: Source[]) {
  const importedUris = new Set<string>();
  for (const source of imported) {
    if (source.uri) importedUris.add(source.uri);
    if (source.canonicalUrl) importedUris.add(source.canonicalUrl);
    const canonicalUri = source.metadata?.canonicalUri;
    if (typeof canonicalUri === "string" && canonicalUri) importedUris.add(canonicalUri);
  }
  return results.map((r) => ({
    ...r,
    isImported: r.uri ? importedUris.has(r.uri) : false
  }));
}

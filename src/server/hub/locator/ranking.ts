import { LocateResult } from "../../../shared/types";

export function mergeLocatorResults(results: LocateResult[], limit: number) {
  const byKey = new Map<string, LocateResult>();
  let dedupedCount = 0;

  for (const result of [...results].sort((a, b) => b.confidence - a.confidence)) {
    const key = result.canonicalUrl || result.localRefs?.passageId || `${result.provider}:${result.title.toLowerCase()}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, result);
      continue;
    }
    dedupedCount += 1;
    existing.confidence = Math.max(existing.confidence, result.confidence);
    existing.securityTags = [...new Set([...existing.securityTags, ...result.securityTags])];
    existing.riskTags = [...new Set([...existing.riskTags, ...result.riskTags])];
    existing.locatorHints = {
      ...existing.locatorHints,
      duplicateProviders: [
        ...new Set([
          ...asStringArray(existing.locatorHints.duplicateProviders),
          result.provider
        ])
      ]
    };
  }

  const ordered = Array.from(byKey.values())
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, limit);

  return {
    results: ordered,
    dedupedCount
  };
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

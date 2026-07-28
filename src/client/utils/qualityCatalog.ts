import type { QualitySourceCatalogEntry } from "../../shared/types";

export function filterCatalog(catalog: QualitySourceCatalogEntry[], query: string) {
  const q = query.toLowerCase();
  return catalog.filter((s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q));
}

export function categorizeCatalog(catalog: QualitySourceCatalogEntry[]) {
  const groups: Record<string, QualitySourceCatalogEntry[]> = {};
  for (const s of catalog) {
    if (!groups[s.category]) groups[s.category] = [];
    groups[s.category].push(s);
  }
  return groups;
}

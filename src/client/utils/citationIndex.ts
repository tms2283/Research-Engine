export interface CitationRef {
  index: number;
  passageId?: string;
  sourceId?: string;
  documentId?: string;
}

export function buildCitationIndex(coverage: Record<string, unknown> | null | undefined): Map<number, CitationRef> {
  const map = new Map<number, CitationRef>();
  if (!coverage) return map;

  const citationRefs = coverage.citationRefs;
  if (Array.isArray(citationRefs)) {
    for (const item of citationRefs) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const index = Number(row.index);
      if (!Number.isFinite(index) || index < 1) continue;
      map.set(index, {
        index,
        passageId: typeof row.passageId === "string" ? row.passageId : undefined,
        sourceId: typeof row.sourceId === "string" ? row.sourceId : undefined,
        documentId: typeof row.documentId === "string" ? row.documentId : undefined
      });
    }
    if (map.size > 0) return map;
  }

  const passageIds = Array.isArray(coverage.passageIds)
    ? coverage.passageIds.filter((id): id is string => typeof id === "string")
    : [];

  passageIds.forEach((passageId, offset) => {
    map.set(offset + 1, { index: offset + 1, passageId });
  });

  return map;
}

export function extractCitationContext(content: string, index: number): string {
  const marker = `[S${index}]`;
  const pos = content.indexOf(marker);
  if (pos < 0) return `evidence passage ${index}`;
  const before = content.slice(Math.max(0, pos - 220), pos);
  const after = content.slice(pos + marker.length, pos + marker.length + 220);
  return `${before} ${after}`.replace(/\[S\d+\]/g, " ").replace(/\s+/g, " ").trim();
}

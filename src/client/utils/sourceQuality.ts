import type { Source } from "../../shared/types";

export function sourceNeedsRefetchForTextQuality(source: Source) {
  const warnings = Array.isArray(source.metadata?.textQualityWarnings)
    ? source.metadata.textQualityWarnings.map((value) => String(value))
    : [];
  return warnings.includes("contains_replacement_characters") && Boolean(source.uri) && (source.kind === "web" || source.kind === "pdf");
}

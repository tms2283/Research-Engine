export interface SourceCardFacts {
  orientation: string;
  accessClass: "remote_link" | "local_file";
  warnings: string[];
}

/** Orientation, access class, and extraction warnings for the source card. */
export function sourceCardFacts(source: {
  kind: string;
  title: string;
  uri?: string | null;
  metadata?: Record<string, unknown> | null;
}): SourceCardFacts {
  const raw = source.metadata?.warnings;
  const warnings = Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
  return {
    orientation: `${source.kind}: ${source.title}`,
    accessClass: source.uri ? "remote_link" : "local_file",
    warnings
  };
}

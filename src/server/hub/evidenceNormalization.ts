import { createHash } from "node:crypto";

export type EvidenceContentState = "full_text" | "metadata_only" | "unavailable";
export type EvidenceReliability = "direct_text" | "ocr_unverified" | "structured_extract";

export interface EvidenceSegment {
  content: string;
  charStart?: number | null;
  charEnd?: number | null;
  pageNumber?: number | null;
  sectionId?: string | null;
}

export interface EvidenceUnit {
  id: string;
  sourceId: string;
  quote: string;
  contentDigest: string;
  assertionKind: "quoted";
  provenance: {
    charStart: number | null;
    charEnd: number | null;
    pageNumber: number | null;
    sectionId: string | null;
  };
  extraction: {
    method: string;
    reliability: EvidenceReliability;
  };
  warnings: string[];
}

export interface EvidenceNormalizationInput {
  sourceId: string;
  content: string;
  extractionMethod: string;
  metadata?: Record<string, unknown>;
  segments?: EvidenceSegment[];
}

export interface EvidenceNormalizationResult {
  contentState: EvidenceContentState;
  units: EvidenceUnit[];
  warnings: string[];
}

/**
 * Converts already-extracted source text into attributable quotations. It does
 * not interpret, summarize, or infer claims, and refuses declared metadata
 * stubs so an abstract or search snippet cannot acquire full-text provenance.
 */
export function normalizeExtractedEvidence(input: EvidenceNormalizationInput): EvidenceNormalizationResult {
  const metadata = input.metadata ?? {};
  const unavailableWarning = unavailableContentWarning(metadata, input.extractionMethod);
  if (unavailableWarning) return { contentState: "unavailable", units: [], warnings: [unavailableWarning] };
  if (isMetadataOnly(metadata)) return { contentState: "metadata_only", units: [], warnings: ["metadata_only_content_not_evidence"] };

  const reliability = reliabilityFor(input.extractionMethod);
  const segments = input.segments?.length ? input.segments : [{ content: input.content }];
  const commonWarnings = sharedWarnings(metadata, reliability);
  const units = segments
    .filter((segment) => segment.content.trim())
    .map((segment) => normalizeSegment(input, segment, reliability, commonWarnings));

  return { contentState: "full_text", units, warnings: unique(units.flatMap((unit) => unit.warnings)) };
}

function normalizeSegment(
  input: EvidenceNormalizationInput,
  segment: EvidenceSegment,
  reliability: EvidenceReliability,
  sharedWarnings: string[]
): EvidenceUnit {
  const quote = segment.content;
  const charStart = validInteger(segment.charStart) ? segment.charStart : null;
  const charEnd = validInteger(segment.charEnd) ? segment.charEnd : null;
  const pageNumber = validInteger(segment.pageNumber) ? segment.pageNumber : numberMetadata(input.metadata, "pageNumber");
  const sectionId = textOrNull(segment.sectionId) ?? textOrNull(input.metadata?.sectionId);
  const warnings = [...sharedWarnings];
  if (charStart === null || charEnd === null) warnings.push("missing_char_coordinates");
  if (pageNumber === null) warnings.push("missing_page_coordinates");
  if (sectionId === null) warnings.push("missing_section_coordinates");
  const contentDigest = digest(quote);

  return {
    id: `evu_${digest(`${input.sourceId}\u0000${charStart ?? ""}\u0000${charEnd ?? ""}\u0000${quote}`).slice(7, 31)}`,
    sourceId: input.sourceId,
    quote,
    contentDigest,
    assertionKind: "quoted",
    provenance: { charStart, charEnd, pageNumber, sectionId },
    extraction: { method: input.extractionMethod, reliability },
    warnings: unique(warnings)
  };
}

function isMetadataOnly(metadata: Record<string, unknown>) {
  if (metadata.metadataOnly === true || metadata.sourceStub === true) return true;
  const scope = String(metadata.contentScope ?? metadata.extractionScope ?? metadata.contentType ?? "").toLowerCase();
  return ["abstract", "snippet", "metadata", "metadata_only", "citation"].includes(scope);
}

function unavailableContentWarning(metadata: Record<string, unknown>, extractionMethod: string) {
  if (metadata.ocrUnavailable === true || extractionMethod === "image_ocr_unavailable") return "ocr_text_unavailable";
  if (metadata.transcriptionUnavailable === true || extractionMethod === "audio_transcription_unavailable") return "transcript_unavailable";
  return null;
}

function reliabilityFor(extractionMethod: string): EvidenceReliability {
  if (extractionMethod.startsWith("image_ocr")) return "ocr_unverified";
  if (extractionMethod === "csv_parse_json" || extractionMethod === "xlsx_parse_json") return "structured_extract";
  return "direct_text";
}

function sharedWarnings(metadata: Record<string, unknown>, reliability: EvidenceReliability) {
  const warnings: string[] = [];
  if (reliability === "ocr_unverified") warnings.push("ocr_extraction_requires_verification");
  if (metadata.truncated === true || metadata.contentTruncated === true || metadata.tablePreviewCapped === true) {
    warnings.push("truncated_source_text");
  }
  return warnings;
}

function digest(value: string) {
  return `sha256:${createHash("sha256").update(value, "utf8").digest("hex")}`;
}

function validInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function numberMetadata(metadata: Record<string, unknown> | undefined, key: string) {
  const value = metadata?.[key];
  return validInteger(value) ? value : null;
}

function textOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function unique(values: string[]) {
  return [...new Set(values)];
}

import { describe, expect, it } from "vitest";
import { normalizeExtractedEvidence } from "./evidenceNormalization";

describe("evidence normalization", () => {
  it("creates stable quoted evidence units with exact digest and known provenance", () => {
    const input = {
      sourceId: "src_123",
      extractionMethod: "pdf_parse",
      content: "The intervention reduced symptoms.",
      metadata: { pageNumber: 7, sectionId: "results" },
      segments: [{ content: "The intervention reduced symptoms.", charStart: 0, charEnd: 33 }]
    };

    const first = normalizeExtractedEvidence(input);
    const second = normalizeExtractedEvidence(input);

    expect(first).toEqual(second);
    expect(first.units).toEqual([expect.objectContaining({
      sourceId: "src_123",
      quote: "The intervention reduced symptoms.",
      contentDigest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      assertionKind: "quoted",
      extraction: { method: "pdf_parse", reliability: "direct_text" },
      provenance: { charStart: 0, charEnd: 33, pageNumber: 7, sectionId: "results" }
    })]);
  });

  it("retains OCR and truncation uncertainty instead of presenting OCR text as fully reliable", () => {
    const normalized = normalizeExtractedEvidence({
      sourceId: "src_ocr",
      extractionMethod: "image_ocr",
      content: "Scanned conclusion text.",
      metadata: { truncated: true },
      segments: [{ content: "Scanned conclusion text.", charStart: 0, charEnd: 23 }]
    });

    expect(normalized.units[0]).toMatchObject({
      assertionKind: "quoted",
      extraction: { method: "image_ocr", reliability: "ocr_unverified" }
    });
    expect(normalized.units[0].warnings).toEqual(expect.arrayContaining([
      "ocr_extraction_requires_verification",
      "truncated_source_text",
      "missing_page_coordinates",
      "missing_section_coordinates"
    ]));
  });

  it("refuses metadata-only abstracts and unavailable OCR placeholders as full-text evidence", () => {
    const abstract = normalizeExtractedEvidence({
      sourceId: "src_abstract",
      extractionMethod: "manual",
      content: "This abstract summarizes a study.",
      metadata: { contentScope: "abstract" }
    });
    const unavailableOcr = normalizeExtractedEvidence({
      sourceId: "src_unavailable",
      extractionMethod: "image_ocr_unavailable",
      content: "[Image source stored; OCR unavailable]",
      metadata: { ocrUnavailable: true }
    });

    expect(abstract).toMatchObject({
      contentState: "metadata_only",
      units: [],
      warnings: ["metadata_only_content_not_evidence"]
    });
    expect(unavailableOcr).toMatchObject({
      contentState: "unavailable",
      units: [],
      warnings: ["ocr_text_unavailable"]
    });
  });
});

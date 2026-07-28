import { afterEach, beforeEach, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { ingestSource } from "./hub/ingestion";
import { getDb } from "./db/index";

async function minimalDocxBase64(text: string): Promise<string> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.folder("_rels")?.file(
    ".rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.folder("word")?.file(
    "document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body>
</w:document>`
  );
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  return buffer.toString("base64");
}

async function minimalEpubBase64(text: string): Promise<string> {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
  );
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Fixture Book</dc:title>
    <dc:identifier id="bookid">fixture-1</dc:identifier>
  </metadata>
  <manifest>
    <item id="chap1" href="chap1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="chap1"/></spine>
</package>`
  );
  zip.file(
    "OEBPS/chap1.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><body><p>${text}</p></body></html>`
  );
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  return buffer.toString("base64");
}

describe("ingestion format fixtures", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("ingests DOCX payloads into searchable passages", async () => {
    const content = await minimalDocxBase64(
      "DOCX fixture describes quantum entanglement for ingestion acceptance."
    );
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "docx",
      title: "DOCX Fixture",
      content
    });
    expect(result.document.extractionMethod).toBe("docx_extract");
    expect(result.source.kind).toBe("docx");
    const passage = getDb()
      .prepare("select content from passages where document_id = ?")
      .get(result.document.id) as { content: string };
    expect(passage.content).toContain("quantum entanglement");
  });

  it("ingests EPUB payloads into searchable passages", async () => {
    const content = await minimalEpubBase64(
      "EPUB chapter covers atmospheric carbon dioxide industrial era trends."
    );
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "epub",
      title: "EPUB Fixture",
      content
    });
    expect(result.document.extractionMethod).toBe("epub_extract");
    expect(result.source.kind).toBe("epub");
    const passage = getDb()
      .prepare("select content from passages where document_id = ?")
      .get(result.document.id) as { content: string };
    expect(passage.content).toContain("carbon dioxide");
  });

  it("ingests transcript text with transcript_extract method", async () => {
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "transcript",
      title: "Interview Transcript",
      content: [
        "[00:00] Host: Welcome to the research interview.",
        "[00:12] Guest: Quantum entanglement enables non-local correlations."
      ].join("\n")
    });
    expect(result.document.extractionMethod).toBe("transcript_extract");
    expect(result.source.kind).toBe("transcript");
    const passage = getDb()
      .prepare("select content from passages where document_id = ?")
      .get(result.document.id) as { content: string };
    expect(passage.content).toContain("Guest:");
  });

  it("ingests TSV content through the CSV path as structured JSON", async () => {
    const tsv = "name\tage\nAlice\t30\nBob\t25";
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "csv",
      title: "TSV Fixture",
      content: tsv,
      metadata: { delimiter: "tsv" }
    });
    expect(result.document.extractionMethod).toBe("csv_parse_json");
    const passage = getDb()
      .prepare("select content from passages where document_id = ?")
      .get(result.document.id) as { content: string };
    const parsed = JSON.parse(passage.content);
    expect(parsed).toMatchObject([
      { name: "Alice", age: "30" },
      { name: "Bob", age: "25" }
    ]);
  });

  it("ingests XLSX payloads into structured JSON passages", async () => {
    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`
    );
    zip.folder("_rels")?.file(
      ".rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    );
    zip.folder("xl")?.file(
      "workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
    );
    zip.folder("xl")?.folder("_rels")?.file(
      "workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
    );
    zip.folder("xl")?.file(
      "sharedStrings.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4">
  <si><t>name</t></si><si><t>age</t></si><si><t>Alice</t></si><si><t>30</t></si>
</sst>`
    );
    zip.folder("xl")?.folder("worksheets")?.file(
      "sheet1.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
    <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row>
  </sheetData>
</worksheet>`
    );
    const content = (await zip.generateAsync({ type: "nodebuffer" })).toString("base64");
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "xlsx",
      title: "XLSX Fixture",
      content
    });
    expect(result.document.extractionMethod).toBe("xlsx_parse_json");
    expect(result.source.kind).toBe("xlsx");
    expect(result.source.metadata.xlsxSheets).toEqual(["Data"]);
    const passage = getDb()
      .prepare("select content from passages where document_id = ?")
      .get(result.document.id) as { content: string };
    const parsed = JSON.parse(passage.content);
    expect(parsed[0]).toMatchObject({ name: "Alice", age: "30", __sheet: "Data" });
  });

  it("stores image sources with clear OCR-unavailable state when OCR is skipped", async () => {
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "image",
      title: "Screenshot",
      content: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      metadata: { skipOcr: true }
    });
    expect(result.document.extractionMethod).toBe("image_ocr_unavailable");
    expect(result.source.metadata.ocrUnavailable).toBe(true);
    const passage = getDb()
      .prepare("select content from passages where document_id = ?")
      .get(result.document.id) as { content: string };
    expect(passage.content).toContain("OCR");
  });

  it("stores audio without transcription as an explicit unavailable state", async () => {
    const result = await ingestSource({
      projectId: handle.projectId,
      kind: "audio",
      title: "Interview audio",
      content: " "
    });
    expect(result.document.extractionMethod).toBe("audio_transcription_unavailable");
    expect(result.source.metadata.transcriptionUnavailable).toBe(true);
  });

  it("refuses empty unsupported extraction with a clear error", async () => {
    await expect(
      ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Empty",
        content: "   "
      })
    ).rejects.toThrow(/No readable content/);
  });
});

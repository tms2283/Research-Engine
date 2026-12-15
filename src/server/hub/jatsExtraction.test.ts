import { describe, expect, it } from "vitest";
import { extractJatsText } from "./ingestion";

const padding = "Base editors install point mutations without double-strand breaks. ".repeat(4);

const jats = `<?xml version="1.0"?>
<article><front><journal-meta><journal-title>Int J Mol Sci</journal-title><publisher-name>MDPI</publisher-name></journal-meta>
<article-meta><title-group><article-title>CRISPR base editing review</article-title></title-group>
<abstract><p>Abstract paragraph one.</p><p>Abstract paragraph two.</p></abstract></article-meta></front>
<body><sec><title>1. Introduction</title><p>${padding}</p><p>Second paragraph.</p></sec>
<sec><title>2. Methods</title><p>Third paragraph.</p>
<table-wrap><caption><p>Table 1 caption</p></caption></table-wrap></sec></body>
<back><ref-list><ref><mixed-citation>Doudna J. Science 2014</mixed-citation></ref></ref-list></back></article>`;

describe("extractJatsText", () => {
  it("keeps title, abstract and body paragraphs separated and drops journal front matter and references", () => {
    const text = extractJatsText(jats) as string;
    expect(text.startsWith("CRISPR base editing review")).toBe(true);
    expect(text).toContain("Abstract paragraph one.\n\nAbstract paragraph two.");
    expect(text).toContain("## 1. Introduction");
    expect(text).toContain("Second paragraph.");
    expect(text).not.toContain("MDPI");
    expect(text).not.toContain("Doudna");
  });

  it("returns null for ordinary HTML so the generic extractor handles it", () => {
    expect(extractJatsText("<html><body><p>hello</p></body></html>")).toBeNull();
  });
});

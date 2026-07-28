import { describe, it, expect } from "vitest";
import * as cheerio from "cheerio";
import { extractMainTextFromHtml } from "./hub/ingestion";

describe("ingestion HTML extraction", () => {
  it("prefers article/main content over nav/footer noise", () => {
    const html = `
      <html>
        <body>
          <nav>
            <a href="/home">Home</a>
            <a href="/pricing">Pricing</a>
            <a href="/about">About</a>
          </nav>
          <main>
            <article>
              <h1>Research Methods</h1>
              <p>This is the first meaningful paragraph with substantial content.</p>
              <p>This is the second meaningful paragraph with additional detail.</p>
            </article>
          </main>
          <footer>
            <a href="/tos">Terms</a>
          </footer>
        </body>
      </html>
    `;
    const $ = cheerio.load(html);
    // Hub contract: extractMainTextFromHtml takes string (see hub/ingestion.ts). Use .html() for test compatibility.
    const text = extractMainTextFromHtml($.html());
    expect(text).toContain("first meaningful paragraph");
    expect(text).toContain("second meaningful paragraph");
    expect(text).not.toContain("Pricing");
  });

  it("falls back to body text when article-like nodes are missing", () => {
    const html = `<html><body><div>Simple body text only.</div></body></html>`;
    const $ = cheerio.load(html);
    // Hub contract: extractMainTextFromHtml takes string (see hub/ingestion.ts). Use .html() for test compatibility.
    const text = extractMainTextFromHtml($.html());
    expect(text).toContain("Simple body text only.");
  });
});


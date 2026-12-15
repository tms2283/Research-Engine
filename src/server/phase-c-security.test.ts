import fs from "node:fs/promises";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { 
  ingestSource, 
  exportProjectBundle,
  upsertProviderSetting 
} from "./hub";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { providerEnv, FILES_DIR } from "./config";
import { embeddingRegistry } from "./hub/embeddingRegistry";
import { htmlFixture, mockTextResponse } from "./test-fixtures/providerFixtures";
import { textPdfBase64 } from "./test-fixtures/pdfFixture";
import { remoteNetworkPolicy } from "./hub/remoteFetch";
import { refreshSource } from "./services";
import { createSelection } from "./hub/interaction";

describe("Phase C Security & Privacy Hardening", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
    vi.spyOn(embeddingRegistry, "embed").mockResolvedValue({
      embedding: new Array(32).fill(0),
      model: "test-model",
      provider: "test-provider"
    });
    vi.spyOn(remoteNetworkPolicy, "lookup").mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  afterEach(() => {
    handle.cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("Ingestion Hardening (SSRF & Fetch Policy)", () => {
    it("blocks ingestion from local/private IPv4 hosts (SSRF protection)", async () => {
      await expect(ingestSource({
        projectId: handle.projectId,
        kind: "web",
        uri: "http://127.0.0.1/admin",
        title: "SSRF Attempt"
      })).rejects.toThrow("That URL is not allowed for local security reasons");

      await expect(ingestSource({
        projectId: handle.projectId,
        kind: "web",
        uri: "http://169.254.169.254/latest/meta-data/",
        title: "Cloud Metadata SSRF"
      })).rejects.toThrow("That URL is not allowed for local security reasons");
    });

    it("blocks ingestion from loopback IPv6 hosts", async () => {
      await expect(ingestSource({
        projectId: handle.projectId,
        kind: "web",
        uri: "http://[::1]/internal",
        title: "SSRF IPv6 Attempt"
      })).rejects.toThrow("That URL is not allowed for local security reasons");
    });

    it("enforces robots.txt policy", async () => {
      const originalNodeEnv = process.env.NODE_ENV;
      const originalVitest = process.env.VITEST;
      process.env.NODE_ENV = "development";
      delete process.env.VITEST;
      vi.spyOn(remoteNetworkPolicy, "fetch").mockImplementation(async (url: string) => {
        if (url.endsWith("/robots.txt")) {
          return {
            ok: true,
            text: async () => "User-agent: *\nDisallow: /private\n"
          } as Response;
        }
        return mockTextResponse(htmlFixture("Secret Content"));
      });
      try {
        await expect(ingestSource({
          projectId: handle.projectId,
          kind: "web",
          uri: "https://example.com/private/record",
          title: "Blocked by Robots"
        })).rejects.toThrow("This URL is disallowed by the site's robots.txt policy");
      } finally {
        process.env.NODE_ENV = originalNodeEnv;
        if (originalVitest === undefined) delete process.env.VITEST;
        else process.env.VITEST = originalVitest;
      }
    });

    it("validates redirect targets during ingestion", async () => {
      vi.spyOn(remoteNetworkPolicy, "fetch").mockResolvedValue(mockTextResponse("<html>Malicious</html>", {
        redirected: true,
        url: "http://127.0.0.1/malicious-target"
      }));

      await expect(ingestSource({
        projectId: handle.projectId,
        kind: "web",
        uri: "https://trusted-site.com/redirect",
        title: "Redirect Test"
      })).rejects.toThrow("Redirect target is not allowed for local security reasons");
    });

    it("enforces payload size limits for web ingestion", async () => {
      vi.spyOn(remoteNetworkPolicy, "fetch").mockImplementation(async (url) => {
        if (String(url).endsWith("/robots.txt")) {
          return mockTextResponse("User-agent: *\nAllow: /\n", { contentType: "text/plain" });
        }
        return mockTextResponse("A".repeat(10 * 1024 * 1024), {
          contentType: "text/plain",
          contentLength: 10 * 1024 * 1024
        });
      });

      await expect(ingestSource({
        projectId: handle.projectId,
        kind: "web",
        uri: "https://huge-site.com/large.txt",
        title: "Oversized Web"
      })).rejects.toThrow("Fetched page is larger than the 5 MB local ingestion limit");
    });

    it("fetches and extracts URL content before marking the source ready", async () => {
      const fetchMock = vi.fn(async (url: string) => {
        if (String(url).endsWith("/robots.txt")) return mockTextResponse("User-agent: *\nDisallow:");
        return mockTextResponse(htmlFixture("Fetched evidence is searchable and source-grounded."), {
          url: "https://example.com/article",
          contentType: "text/html"
        });
      });
      vi.spyOn(remoteNetworkPolicy, "fetch").mockImplementation(fetchMock);

      const result = await ingestSource({
        projectId: handle.projectId,
        kind: "web",
        uri: "https://example.com/article",
        title: "Fetched article"
      });

      const passage = handle.db.prepare("select content from passages where source_id = ? order by ordinal limit 1")
        .get(result.source.id) as { content: string };
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result.source.status).toBe("ready");
      expect(result.document.extractionMethod).toBe("html_extract");
      expect(passage.content).toContain("Fetched evidence is searchable");
      expect(result.source.metadata).toMatchObject({
        finalUrl: "https://example.com/article",
        contentType: "text/html",
        htmlExtracted: true
      });
    });

    it("re-ingests changed URLs as a new document without deleting user selections", async () => {
      let version = 0;
      vi.spyOn(remoteNetworkPolicy, "fetch").mockImplementation(async (url: string) => {
        if (String(url).endsWith("/robots.txt")) return mockTextResponse("User-agent: *\nDisallow:");
        version += 1;
        return mockTextResponse(htmlFixture(`Version ${version} preserves the evidence trail.`), {
          url: "https://example.com/versioned",
          contentType: "text/html"
        });
      });

      const first = await ingestSource({
        projectId: handle.projectId,
        kind: "web",
        uri: "https://example.com/versioned",
        title: "Versioned source"
      });
      const firstPassage = handle.db.prepare("select id from passages where document_id = ? limit 1")
        .get(first.document.id) as { id: string };
      const selection = await createSelection({
        projectId: handle.projectId,
        documentId: first.document.id,
        passageId: firstPassage.id,
        selectedText: "Version 1 preserves the evidence trail."
      });

      const refreshed = await refreshSource(first.source.id, {});

      expect(refreshed.source.id).toBe(first.source.id);
      expect(refreshed.document.id).not.toBe(first.document.id);
      expect(handle.db.prepare("select count(*) as count from documents where source_id = ?").get(first.source.id))
        .toMatchObject({ count: 2 });
      expect(handle.db.prepare("select count(*) as count from selections where id = ?").get(selection.selection.id))
        .toMatchObject({ count: 1 });
    });
  });

  describe("Secret Redaction", () => {
    it("redacts API keys and sensitive patterns in project bundles", async () => {
      const originalKey = providerEnv.geminiApiKey;
      providerEnv.geminiApiKey = "AIzaSy_TEST_KEY_1234567890_SENSITIVE";
      const openAiStyleKey = "sk-testsecret01234567890123456789";

      try {
        // Add a source with sensitive metadata and content
        await ingestSource({
          projectId: handle.projectId,
          kind: "text",
          title: "Sensitive Source",
          content: `My password is password123, my email is test@example.com, my Gemini key is AIzaSy_TEST_KEY_1234567890_SENSITIVE, and my OpenAI-style key is ${openAiStyleKey}`,
          metadata: {
            auth_token: "super-secret-token",
            other_field: `This also has AIzaSy_TEST_KEY_1234567890_SENSITIVE and ${openAiStyleKey}`
          }
        });

        const bundle = await exportProjectBundle(handle.projectId);
        const bundleJson = JSON.stringify(bundle);

        expect(bundleJson).not.toContain("AIzaSy_TEST_KEY_1234567890_SENSITIVE");
        expect(bundleJson).not.toContain(openAiStyleKey);
        expect(bundleJson).not.toContain("super-secret-token");
        expect(bundleJson).toContain("[redacted-api-key]");
        expect(bundleJson).toContain("[redacted-field]");
        expect(bundleJson).toContain("[redacted-email]");
        // We don't redact "password123" in raw content yet unless it's in a known field,
        // but we DO redact URLs and emails in all strings.
      } finally {
        providerEnv.geminiApiKey = originalKey;
      }
    });

    it("redacts credentials in provider settings", async () => {
       await upsertProviderSetting(handle.projectId, {
         providerId: "tavily",
         capabilityId: "discovery.tavily.web_search.v1",
         enabled: true,
         settings: {
           apiKey: "tvly-secret-key-999"
         }
       });

       const bundle = await exportProjectBundle(handle.projectId);

       const tavilySettings = bundle.providerSettings.find((setting) => setting.providerId === "tavily");
       expect(tavilySettings).toBeTruthy();
       expect(tavilySettings?.settings).toMatchObject({
         apiKey: "[redacted-field]"
       });
    });
  });

  describe("Raw-Input Retention", () => {
    it("saves uploaded PDF payloads to FILES_DIR", async () => {
      const pdfBase64 = textPdfBase64("Retention test PDF evidence is readable.");
      
      const result = await ingestSource({
        projectId: handle.projectId,
        kind: "pdf",
        title: "Retention Test",
        content: pdfBase64
      });

      expect(result.document.rawPath).not.toBeNull();
      const filePath = path.join(FILES_DIR, result.document.rawPath!);
      const exists = await fs.access(filePath).then(() => true).catch(() => false);
      expect(exists).toBe(true);

      const buffer = await fs.readFile(filePath);
      expect(buffer.slice(0, 4).toString()).toBe("%PDF");
      const passage = handle.db.prepare("select content from passages where source_id = ? limit 1")
        .get(result.source.id) as { content: string };
      expect(passage.content).toContain("Retention test PDF evidence is readable");

      // Cleanup
      await fs.unlink(filePath);
    });
  });
});

import { describe, expect, it } from "vitest";
import { listLocatorCapabilities, providerClassForExternalProvider } from "./hub/locator/capabilities";

describe("locator capabilities", () => {
  it("lists implemented and planned provider classes", () => {
    const capabilities = listLocatorCapabilities();
    const webSearch = capabilities.find((capability) => capability.providerClass === "web_search");
    const academic = capabilities.find((capability) => capability.providerClass === "academic_metadata");
    const lowVisibility = capabilities.find((capability) => capability.providerClass === "low_visibility_index");
    const watchlist = capabilities.find((capability) => capability.providerClass === "watchlist_delta");

    expect(webSearch?.implemented).toBe(true);
    expect(academic).toMatchObject({ implemented: true, defaultEnabled: true });
    expect(lowVisibility?.implemented).toBe(true);
    expect(watchlist?.implemented).toBe(true);
  });

  it("maps existing discovery providers to locator classes", () => {
    expect(providerClassForExternalProvider("tavily")).toBe("web_search");
    expect(providerClassForExternalProvider("semanticscholar")).toBe("academic_metadata");
    expect(providerClassForExternalProvider("pubmed")).toBe("academic_metadata");
    expect(providerClassForExternalProvider("sec_edgar")).toBe("knowledge_graph");
    expect(providerClassForExternalProvider("greynoise")).toBe("reputation_metadata");
    expect(providerClassForExternalProvider("githubgists")).toBe("public_snippet_index");
    expect(providerClassForExternalProvider("wayback")).toBe("archive_catalog");
    expect(providerClassForExternalProvider("crtsh")).toBe("certificate_catalog");
  });
});

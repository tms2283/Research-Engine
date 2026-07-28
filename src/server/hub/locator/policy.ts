import { LocateRecommendedHandler, LocateSourceType, LocatorProviderClass } from "../../../shared/types";

export function sourceTypeForUrl(uri: string | null, kind: string): LocateSourceType {
  const lower = (uri ?? "").toLowerCase();
  if (kind === "pdf" || lower.endsWith(".pdf")) return "pdf";
  if (/\b(cve|advisory|security[-_ ]?bulletin|vulnerability)\b/i.test(lower)) return "advisory";
  if (/github\.com|gitlab\.com|bitbucket\.org/.test(lower)) return "code_repository";
  if (/npmjs\.com|pypi\.org|rubygems\.org|mvnrepository\.com|crates\.io|packagist\.org/.test(lower)) return "package_registry";
  if (/\/docs?\/|developer\.|docs\./.test(lower)) return "documentation";
  if (/\.(zip|tar|gz|tgz|rar|7z|iso|dmg|exe|msi|apk|bin)(\?|$)/.test(lower)) return "archive";
  if (/\.(mp4|mkv|mov|avi|mp3|wav|flac|ogg)(\?|$)/.test(lower)) return "media";
  if (/\.(csv|json|xml|parquet|sqlite|db)(\?|$)/.test(lower)) return "download";
  if (uri) return "web_page";
  return "unknown";
}

export function recommendedHandlerFor(
  uri: string | null,
  sourceType: LocateSourceType,
  securityTags: string[],
  riskTags: string[],
  intent: string,
  providerClass?: LocatorProviderClass
): { handler: LocateRecommendedHandler; reason: string } {
  if (!uri) return { handler: "locator_only", reason: "No direct URL target; locator metadata only." };
  
  if (providerClass === "exposure_metadata" || providerClass === "reputation_metadata" || providerClass === "public_host_metadata") {
    return { handler: "manual_review", reason: "High-sensitivity metadata class requires manual verification." };
  }

  if (providerClass === "certificate_catalog" || providerClass === "archive_catalog" || providerClass === "url_observation_index" || providerClass === "low_visibility_index") {
     return { handler: "locator_only", reason: "Metadata-focused index class is best handled as a pointer." };
  }

  if (riskTags.includes("requires_authorization") || riskTags.includes("credential_like")) {
    return { handler: "manual_review", reason: "Possible authorization or sensitive-credential context detected." };
  }
  if (securityTags.includes("exploit_reference")) {
    return { handler: "manual_review", reason: "Exploit-like references require manual review before any downstream action." };
  }
  if (sourceType === "pdf" || sourceType === "web_page" || sourceType === "advisory" || sourceType === "documentation") {
    return { handler: "local_ingest", reason: "Readable web/doc resource appears suitable for safe local ingest." };
  }
  if (sourceType === "archive" || sourceType === "media" || sourceType === "download") {
    return { handler: "omni_dl", reason: "Binary/archive/media style target is better handled by a downstream retrieval tool." };
  }
  if (intent === "download_locator") return { handler: "omni_dl", reason: "Query intent is download-focused." };
  return { handler: "locator_only", reason: "Result is useful as a pointer but not in the default ingest lane." };
}

export function securityTagsFor(text: string): string[] {
  const lower = text.toLowerCase();
  const tags: string[] = [];
  if (/cve-\d{4}-\d{4,}/i.test(text)) tags.push("cve_reference");
  if (/(advisory|security bulletin|vulnerability|patch|zero[- ]day)/i.test(text)) tags.push("advisory_reference");
  if (/(exploit|proof of concept|poc|metasploit|exploit-db)/i.test(text)) tags.push("exploit_reference");
  if (/(github\.com|gitlab\.com|source code|repository)/i.test(text)) tags.push("code_reference");
  if (/(npm|pypi|maven|package|dependency)/i.test(text)) tags.push("package_reference");
  if (/(vendor|documentation|manual|api reference|developer docs)/i.test(text)) tags.push("documentation_reference");
  if (lower.includes("download")) tags.push("download_reference");
  return tags;
}

export function riskTagsForUrl(uri: string | null, securityTags: string[]): string[] {
  const tags = ["public_web"];
  const lower = (uri ?? "").toLowerCase();
  if (/login|signin|account|auth|oauth|sso/.test(lower)) tags.push("requires_authorization");
  if (/password|secret|token|credential|apikey|api_key/.test(lower)) tags.push("credential_like");
  if (securityTags.includes("exploit_reference")) tags.push("exploit_reference");
  if (/\.(zip|tar|gz|tgz|rar|7z|iso|dmg|exe|msi|apk|bin|mp4|mkv|mov|mp3|wav|flac)(\?|$)/.test(lower)) {
    tags.push("large_or_binary_candidate");
  }
  return tags;
}

export function scopeTagsFor(uri: string | null, domains: string[]): string[] {
  if (!uri || !domains.length) return [];
  try {
    const host = new URL(uri).hostname.toLowerCase();
    const inScope = domains.some((domain) => {
      const normalized = domain.toLowerCase().replace(/^\*\./, "");
      return host === normalized || host.endsWith(`.${normalized}`);
    });
    return [inScope ? "in_authorized_scope" : "outside_authorized_scope"];
  } catch {
    return ["scope_unknown"];
  }
}

export function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0.1;
  return Math.max(0.1, Math.min(1, value));
}

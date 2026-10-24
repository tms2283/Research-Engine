import { getDb, json, nowIso, parseJson } from "../db/index";
import { providerEnv } from "../config";
import { upsertProviderSettingSchema } from "../../shared/contracts";
import {
  EgressControl,
  EgressMode,
  Project,
  ProviderCapabilitySetting
} from "../../shared/types";
import { 
  id, 
  rowProviderSetting, 
  Row
} from "./common";
import { isProviderCapabilityEnabled } from "./providers";
export { isProviderCapabilityEnabled };

export interface EgressPolicy {
  action: string;
  allowed: boolean;
  reason?: string;
}

export interface ProviderEgressDecision {
  providerId: string;
  capabilityId: string;
  allowed: boolean;
  requiresApproval: boolean;
  externalAllowed?: boolean;
  reason?: string;
}

export interface ResolvedEgressControl {
  approved: boolean;
  redaction: "none" | "mask_sensitive";
}

export function resolveEgressControl(input?: EgressControl): ResolvedEgressControl {
  return {
    approved: input?.approved ?? false,
    redaction: input?.redaction ?? "mask_sensitive"
  };
}

export function recordEgressDecision(
  projectId: string,
  providerId: string,
  destinationHost: string,
  byteCount: number,
  decision: "allow" | "deny"
): void {
  const bytes = Number.isFinite(byteCount) && byteCount > 0 ? Math.floor(byteCount) : 0;
  getDb().prepare(`
    insert into egress_decisions (id, project_id, provider_id, destination_host, byte_count, decision, created_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id("egd"),
    projectId,
    providerId,
    destinationHost || "",
    bytes,
    decision,
    nowIso()
  );
}

export function makeEgressDecision(
  project: Project,
  requestedProviderId: string,
  requestedCapabilityId: string,
  destinationHost: string,
  sourceIds: string[],
  passageIds: string[],
  byteCount: number,
  control?: ResolvedEgressControl
): ProviderEgressDecision {
  // Legacy callers name Gemini because the historical route was hard-coded.
  // With automatic cognition enabled, preserve their gate while attributing
  // approval to the router that selects the actual remote provider.
  const automaticRoute = requestedProviderId === "gemini"
    && requestedCapabilityId.startsWith("generation.")
    && providerEnv.cognitionProvider === "auto";
  const providerId = automaticRoute ? "auto" : requestedProviderId;
  const capabilityId = automaticRoute
    ? requestedCapabilityId.replace(/\.gemini\./, ".auto.")
    : requestedCapabilityId;
  if (automaticRoute) destinationHost = "model-router";

  // Local inference stays on this machine, so a project's external-egress
  // setting and cloud-provider approval must not disable it.
  if (providerId === "local" || providerId === "none") {
    recordEgressDecision(project.id, providerId, destinationHost, byteCount, "allow");
    return { providerId, capabilityId, allowed: true, requiresApproval: false };
  }

  if (providerId === "auto") {
    const capabilityEnabled = isProviderCapabilityEnabled(project.id, providerId, capabilityId);
    const externalAllowed = capabilityEnabled
      && project.egressMode === "allow_configured_providers"
      && control?.approved === true;
    recordEgressDecision(project.id, providerId, destinationHost || "model-router", byteCount, externalAllowed ? "allow" : "deny");
    return {
      providerId,
      capabilityId,
      allowed: true,
      requiresApproval: false,
      externalAllowed,
      reason: externalAllowed ? undefined : "Automatic routing is staying local because external-provider approval is unavailable"
    };
  }

  const isEnabled = isProviderCapabilityEnabled(project.id, providerId, capabilityId);

  if (!isEnabled) {
    recordEgressDecision(project.id, providerId, destinationHost, byteCount, "deny");
    return { providerId, capabilityId, allowed: false, requiresApproval: true, reason: "Provider capability is disabled in settings" };
  }

  const modeAllows = project.egressMode === "allow_configured_providers";
  const approved = control?.approved === true;
  const maySend = modeAllows && approved;
  const reason = project.egressMode === "local_only"
    ? "Project egress mode is set to local_only"
    : modeAllows
      ? undefined
      : "Project egress mode does not allow provider calls";

  recordEgressDecision(project.id, providerId, destinationHost, byteCount, maySend ? "allow" : "deny");

  return {
    providerId,
    capabilityId,
    allowed: isEnabled && modeAllows,
    requiresApproval: true,
    reason
  };
}

export function canUseProviderEgress(decision: ProviderEgressDecision, control: ResolvedEgressControl): boolean {
  if (!decision.allowed) return false;
  if (decision.externalAllowed !== undefined) return decision.externalAllowed;
  return !decision.requiresApproval || control.approved;
}

export function providerEgressDenialReason(
  decision: ProviderEgressDecision,
  control: ResolvedEgressControl
): string | undefined {
  if (!decision.allowed) return decision.reason || "Provider egress is denied";
  if (decision.externalAllowed !== undefined && !decision.externalAllowed) {
    return decision.reason || "Automatic routing is staying local because external-provider approval is unavailable";
  }
  if (decision.requiresApproval && !control.approved) return "This provider action requires explicit approval";
  return undefined;
}

export function prepareTextForEgress(text: string, control: ResolvedEgressControl): string {
  return control.redaction === "mask_sensitive" ? redactSensitiveText(text) : text;
}

export function canUseProjectExternalEgress(project: Project, control: ResolvedEgressControl): boolean {
  if (project.egressMode !== "allow_configured_providers") return false;
  return control.approved;
}

export function approximateBytesForPrompt(parts: string[]): number {
  return Buffer.byteLength(parts.join(""), "utf8");
}

export function redactSensitiveText(text: string): string {
  let redacted = text;
  redacted = redacted.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[redacted-email]");
  redacted = redacted.replace(/AIza[0-9A-Za-z-_]{16,}/g, "[redacted-api-key]");
  redacted = redacted.replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{20,}\b/g, "[redacted-api-key]");
  return redacted;
}

export function redactJson(value: unknown): unknown {
  if (typeof value === "string") {
    return redactSensitiveText(value);
  }
  if (Array.isArray(value)) {
    return value.map(redactJson);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => {
        const lower = k.toLowerCase();
        if (lower.includes("secret") || lower.includes("token") || lower.includes("password") || lower.includes("auth") || lower.includes("key")) {
          return [k, "[redacted-field]"];
        }
        return [k, redactJson(v)];
      })
    );
  }
  return value;
}


const DEFAULT_PROVIDER_SETTINGS: Array<{
  providerId: string;
  capabilityId: string;
  enabled: boolean;
  settings: Record<string, unknown>;
}> = [
  { providerId: "exa", capabilityId: "discovery.exa.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "brave", capabilityId: "discovery.brave.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "firecrawl", capabilityId: "discovery.firecrawl.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "you", capabilityId: "discovery.you.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "tavily", capabilityId: "discovery.tavily.web_search.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "commoncrawl", capabilityId: "discovery.commoncrawl.archive_catalog.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "semanticscholar", capabilityId: "discovery.semanticscholar.academic_metadata.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "pubmed", capabilityId: "discovery.pubmed.academic_metadata.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "unpaywall", capabilityId: "discovery.unpaywall.academic_metadata.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "sec_edgar", capabilityId: "discovery.sec_edgar.public_records.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "usaspending", capabilityId: "discovery.usaspending.public_records.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "opencorporates", capabilityId: "discovery.opencorporates.public_records.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "etherscan", capabilityId: "discovery.etherscan.blockchain_metadata.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "blockcypher", capabilityId: "discovery.blockcypher.blockchain_metadata.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "serper", capabilityId: "discovery.serper.web_search.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "serpapi", capabilityId: "discovery.serpapi.web_search.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "dataforseo", capabilityId: "discovery.dataforseo.web_search.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "shodan", capabilityId: "discovery.shodan.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "censys", capabilityId: "discovery.censys.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "zoomeye", capabilityId: "discovery.zoomeye.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "fofa", capabilityId: "discovery.fofa.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "binaryedge", capabilityId: "discovery.binaryedge.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "netlas", capabilityId: "discovery.netlas.public_host_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "securitytrails", capabilityId: "discovery.securitytrails.infrastructure_history.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "ipinfo", capabilityId: "discovery.ipinfo.infrastructure_history.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "maxmind", capabilityId: "discovery.maxmind.infrastructure_history.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "greynoise", capabilityId: "discovery.greynoise.reputation_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "hibp", capabilityId: "discovery.hibp.exposure_metadata.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "githubgists", capabilityId: "discovery.github_gists.public_snippet_index.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "darkowl", capabilityId: "discovery.darkowl.low_visibility_index.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "onionengine", capabilityId: "discovery.onionengine.low_visibility_index.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "datastreamer", capabilityId: "discovery.datastreamer.low_visibility_index.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "webz", capabilityId: "discovery.webz.low_visibility_index.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "ahmia", capabilityId: "discovery.ahmia.low_visibility_index.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "courtlistener", capabilityId: "discovery.courtlistener.public_records.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "blockchaincom", capabilityId: "discovery.blockchaincom.blockchain_metadata.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "chainalysis", capabilityId: "discovery.chainalysis.blockchain_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "arkham", capabilityId: "discovery.arkham.blockchain_metadata.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "lenso", capabilityId: "discovery.lenso.image_locator.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "profacefinder", capabilityId: "discovery.profacefinder.image_locator.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "wayback", capabilityId: "discovery.wayback.archive_catalog.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "crtsh", capabilityId: "discovery.crtsh.certificate_catalog.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "spiderfoot", capabilityId: "discovery.locator_external.spiderfoot.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "crawl4ai", capabilityId: "discovery.locator_external.crawl4ai.v1", enabled: false, settings: { riskLabel: "medium" } },
  { providerId: "theharvester", capabilityId: "discovery.locator_external.theharvester.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "sherlock", capabilityId: "discovery.locator_external.sherlock.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "reconng", capabilityId: "discovery.locator_external.reconng.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "pastepwn", capabilityId: "discovery.locator_external.pastepwn.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "torbot", capabilityId: "discovery.locator_external.torbot.v1", enabled: false, settings: { riskLabel: "critical" } },
  { providerId: "cryptoTracer", capabilityId: "discovery.locator_external.crypto_tracer.v1", enabled: false, settings: { riskLabel: "high" } },
  { providerId: "gemini", capabilityId: "generation.gemini.selection_explain.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "gemini", capabilityId: "generation.gemini.source_chat.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "gemini", capabilityId: "verification.gemini.independent.v1", enabled: true, settings: { riskLabel: "high" } },
  { providerId: "gemini", capabilityId: "generation.gemini.artifact_builder.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "gemini", capabilityId: "generation.gemini.audio_script.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "elevenlabs", capabilityId: "tts.elevenlabs.audio_overview_mp3.v1", enabled: true, settings: { riskLabel: "medium" } },
  { providerId: "localFallback", capabilityId: "generation.local.deterministic_explain.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "localFallback", capabilityId: "generation.local.deterministic_artifact.v1", enabled: true, settings: { riskLabel: "low" } },
  { providerId: "localFallback", capabilityId: "tts.local.script_only.v1", enabled: true, settings: { riskLabel: "low" } }
];

const DEFAULT_PROVIDER_CAPABILITIES = new Set(DEFAULT_PROVIDER_SETTINGS.map((item) => item.capabilityId));

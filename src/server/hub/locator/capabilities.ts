import { LocatorProviderClass } from "../../../shared/types";

export interface LocatorCapability {
  providerClass: LocatorProviderClass;
  label: string;
  description: string;
  implemented: boolean;
  defaultEnabled: boolean;
  defaultResultSensitivity: "normal" | "metadata_only" | "manual_review";
}

const CAPABILITIES: LocatorCapability[] = [
  {
    providerClass: "web_search",
    label: "Web Search",
    description: "General web discovery from configured search providers.",
    implemented: true,
    defaultEnabled: true,
    defaultResultSensitivity: "normal"
  },
  {
    providerClass: "academic_metadata",
    label: "Academic Metadata",
    description: "Multi-index scholarly discovery with provider-level coverage diagnostics.",
    implemented: true,
    defaultEnabled: true,
    defaultResultSensitivity: "metadata_only"
  },
  {
    providerClass: "local_index",
    label: "Local Index",
    description: "Already indexed project passages and sources.",
    implemented: true,
    defaultEnabled: true,
    defaultResultSensitivity: "normal"
  },
  {
    providerClass: "public_host_metadata",
    label: "Public Host Metadata",
    description: "Public host and service metadata indexes.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "manual_review"
  },
  {
    providerClass: "certificate_catalog",
    label: "Certificate Catalog",
    description: "Certificate and domain-certificate catalogs.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "metadata_only"
  },
  {
    providerClass: "url_observation_index",
    label: "URL Observation Index",
    description: "Public URL observation records.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "metadata_only"
  },
  {
    providerClass: "archive_catalog",
    label: "Archive Catalog",
    description: "Historical web and crawl catalogs.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "metadata_only"
  },
  {
    providerClass: "code_repository_index",
    label: "Code Repository Index",
    description: "Repository and code metadata search.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "normal"
  },
  {
    providerClass: "package_catalog",
    label: "Package Catalog",
    description: "Package and release metadata catalogs.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "normal"
  },
  {
    providerClass: "known_issue_catalog",
    label: "Known Issue Catalog",
    description: "Known issue, advisory, and changelog catalogs.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "normal"
  },
  {
    providerClass: "knowledge_graph",
    label: "Knowledge Graph",
    description: "Entity expansion from structured public graphs.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "metadata_only"
  },
  {
    providerClass: "low_visibility_index",
    label: "Low Visibility Index",
    description: "Specialized low-visibility public indexes.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "manual_review"
  },
  {
    providerClass: "exposure_metadata",
    label: "Exposure Metadata",
    description: "Authorized exposure metadata providers.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "manual_review"
  },
  {
    providerClass: "reputation_metadata",
    label: "Reputation Metadata",
    description: "Domain, URL, IP, or hash reputation metadata.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "manual_review"
  },
  {
    providerClass: "infrastructure_history",
    label: "Infrastructure History",
    description: "Passive infrastructure history metadata.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "metadata_only"
  },
  {
    providerClass: "public_snippet_index",
    label: "Public Snippet Index",
    description: "Public snippet and code-host metadata.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "manual_review"
  },
  {
    providerClass: "archive_shadow",
    label: "Archive Shadow",
    description: "Historical sightings of changed or removed resources.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "metadata_only"
  },
  {
    providerClass: "watchlist_delta",
    label: "Watchlist Delta",
    description: "Saved query deltas over time.",
    implemented: true,
    defaultEnabled: false,
    defaultResultSensitivity: "metadata_only"
  }
];

const EXTERNAL_PROVIDER_CLASS: Record<string, LocatorProviderClass> = {
  tavily: "web_search",
  brave: "web_search",
  exa: "web_search",
  firecrawl: "web_search",
  you: "web_search",
  semanticscholar: "academic_metadata",
  pubmed: "academic_metadata",
  unpaywall: "academic_metadata",
  sec_edgar: "knowledge_graph",
  usaspending: "knowledge_graph",
  opencorporates: "knowledge_graph",
  etherscan: "infrastructure_history",
  blockcypher: "infrastructure_history",
  commoncrawl: "archive_catalog",
  serper: "web_search",
  serpapi: "web_search",
  dataforseo: "web_search",
  shodan: "public_host_metadata",
  censys: "public_host_metadata",
  zoomeye: "public_host_metadata",
  fofa: "public_host_metadata",
  binaryedge: "public_host_metadata",
  netlas: "public_host_metadata",
  securitytrails: "infrastructure_history",
  ipinfo: "infrastructure_history",
  maxmind: "infrastructure_history",
  greynoise: "reputation_metadata",
  hibp: "exposure_metadata",
  githubgists: "public_snippet_index",
  darkowl: "low_visibility_index",
  onionengine: "low_visibility_index",
  datastreamer: "low_visibility_index",
  webz: "low_visibility_index",
  ahmia: "low_visibility_index",
  courtlistener: "knowledge_graph",
  blockchaincom: "infrastructure_history",
  chainalysis: "infrastructure_history",
  arkham: "infrastructure_history",
  lenso: "knowledge_graph",
  profacefinder: "knowledge_graph",
  wayback: "archive_catalog",
  crtsh: "certificate_catalog",
  spiderfoot: "public_host_metadata",
  crawl4ai: "web_search",
  theharvester: "exposure_metadata",
  sherlock: "public_snippet_index",
  reconng: "low_visibility_index",
  pastepwn: "public_snippet_index",
  torbot: "low_visibility_index",
  cryptoTracer: "infrastructure_history",
  wikipedia: "web_search",
  academic: "academic_metadata",
  local_seed: "web_search"
};

export function listLocatorCapabilities(): LocatorCapability[] {
  return CAPABILITIES.map((capability) => ({ ...capability }));
}

export function getLocatorCapability(providerClass: LocatorProviderClass): LocatorCapability | undefined {
  return CAPABILITIES.find((capability) => capability.providerClass === providerClass);
}

export function isLocatorProviderClassImplemented(providerClass: LocatorProviderClass): boolean {
  return Boolean(getLocatorCapability(providerClass)?.implemented);
}

export function defaultLocatorProviderClasses(): LocatorProviderClass[] {
  return CAPABILITIES.filter((capability) => capability.defaultEnabled).map((capability) => capability.providerClass);
}

export function providerClassForExternalProvider(providerId: string): LocatorProviderClass | undefined {
  return EXTERNAL_PROVIDER_CLASS[providerId];
}

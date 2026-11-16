import * as cheerio from "cheerio";
import type { Source, SourceKind } from "../shared/types";
import { providerEnv } from "./config";
import { appraiseSource } from "./hub/sourceAppraisal";

export interface AcademicDiscoverySource {
  id: string;
  name: string;
  url: string;
  category: string;
  accessType: QualitySourceAccessType;
  queryStatus: QualitySourceQueryStatus;
  queryStrategy: QualitySourceQueryStrategy;
  queryTemplate?: string;
  documentationUrl: string;
  requiresManualSetup: boolean;
  qualityNote: string;
}

export interface ExcludedAcademicSource {
  id: string;
  name: string;
  documentationUrl: string;
  exclusionReason: string;
}

export interface AcademicDiscoveryResult {
  title: string;
  uri: string | null;
  description: string;
  content: string;
  kind: SourceKind;
  trustLabel: Source["trustLabel"];
  sourceId: string;
  sourceName?: string;
  dedupeKey: string;
  score: number;
  /** Stable PubMed identity even when the preferred navigation URI is a DOI. */
  pmid?: string;
  /** Bounded metadata-query provenance; this candidate is not ingested evidence. */
  queryProvenance?: AcademicQueryProvenance;
  redundancyCount?: number;
  supportingRepeats?: AcademicDiscoveryRepeat[];
}

export interface AcademicDiscoveryRepeat {
  title: string;
  uri: string | null;
  sourceId: string;
  score: number;
  dedupeKey: string;
  redundancyReason?: "near_title" | "near_metadata";
  similarity?: number;
}

export interface AcademicDiscoveryProvider {
  id: string;
  source: AcademicDiscoverySource;
  fetch: (query: string, limit: number) => Promise<AcademicDiscoveryResult[]>;
}

export interface AcademicProviderDiagnostic {
  sourceId: string;
  sourceName: string;
  status: "succeeded" | "failed" | "empty" | "inaccessible" | "rate_limited";
  resultCount: number;
  error?: string;
}

export interface AcademicCoverageGap {
  kind: "provider_failed" | "provider_inaccessible" | "provider_rate_limited" | "low_provider_diversity" | "no_results";
  label: string;
  detail: string;
}

export interface AcademicDiscoveryDiagnostics {
  providers: AcademicProviderDiagnostic[];
  coverageGaps: AcademicCoverageGap[];
  redundantRecordCount: number;
  uniqueProviderCount: number;
  selectedProviderCount: number;
}

export interface AcademicDiscoveryReport {
  results: ReturnType<typeof publicResult>[];
  diagnostics: AcademicDiscoveryDiagnostics;
}

export interface AcademicDiscoveryOptions {
  sourceIds?: string[];
  providers?: AcademicDiscoveryProvider[];
  /** Explicit deeper metadata pool for evaluation/synthesis; hard capped at 50. */
  perProviderLimit?: number;
}

export interface AcademicQueryProvenance {
  providerId: string;
  endpoint: string;
  query: string;
  pageCount: number;
  cursorsVisited: string[];
  resultBudget: number;
  metadataOnly: true;
}

export interface OpenAlexRequestBudget {
  /** The maximum cursor pages to call (hard capped at 3). */
  maxPages?: number;
  /** The maximum unique metadata candidates to return (hard capped at 20). */
  maxResults?: number;
  /** Internal/test injection; normal discovery reads OPENALEX_API_KEY instead. */
  apiKey?: string;
}

export type AcademicFetch = (input: URL, init?: RequestInit) => Promise<Response>;

type JsonRecord = Record<string, unknown>;
export type QualitySourceAccessType = "public_api" | "crawlable_site" | "repository" | "reference";
export type QualitySourceQueryStatus = "active_connector" | "adapter_ready" | "site_search" | "metadata_enrichment" | "catalog_only";
export type QualitySourceQueryStrategy = "rest_json" | "atom_xml" | "oai_pmh" | "site_search" | "crawl" | "metadata_lookup" | "none";

export interface NormalizedQualitySourceInput {
  name: string;
  url: string;
  category: string;
  accessType: QualitySourceAccessType;
  notes: string;
}

export const ACADEMIC_DISCOVERY_SOURCES: AcademicDiscoverySource[] = [
  {
    id: "crossref",
    name: "Crossref REST API",
    url: "https://api.crossref.org/works",
    category: "Multi-Disciplinary",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://api.crossref.org/works?query={query}&rows={limit}",
    documentationUrl: "https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/",
    requiresManualSetup: false,
    qualityNote: "Open DOI and scholarly metadata infrastructure; public pool needs no signup."
  },
  {
    id: "arxiv",
    name: "arXiv API",
    url: "https://export.arxiv.org/api/query",
    category: "Science & Engineering",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "atom_xml",
    queryTemplate: "https://export.arxiv.org/api/query?search_query=all:{query}&max_results={limit}",
    documentationUrl: "https://info.arxiv.org/help/api/index.html",
    requiresManualSetup: false,
    qualityNote: "Public preprint metadata API for arXiv submissions."
  },
  {
    id: "europepmc",
    name: "Europe PMC RESTful Web Service",
    url: "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
    category: "Medicine & Health",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query={query}&pageSize={limit}&format=json",
    documentationUrl: "https://europepmc.org/RestfulWebService",
    requiresManualSetup: false,
    qualityNote: "Free life-sciences literature index with publication, preprint, and open-access metadata."
  },
  {
    id: "pubmed",
    name: "NCBI PubMed E-utilities",
    url: "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/",
    category: "Medicine & Health",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term={query}&retmax={limit}&retmode=json",
    documentationUrl: "https://www.ncbi.nlm.nih.gov/home/develop/api/",
    requiresManualSetup: false,
    qualityNote: "Public NCBI Entrez API; API keys are optional for higher request rates."
  },
  {
    id: "clinicaltrials",
    name: "ClinicalTrials.gov API v2",
    url: "https://clinicaltrials.gov/api/v2/studies",
    category: "Medicine & Health",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://clinicaltrials.gov/api/v2/studies?query.term={query}&pageSize={limit}",
    documentationUrl: "https://clinicaltrials.gov/data-about-studies/learn-about-api",
    requiresManualSetup: false,
    qualityNote: "Official U.S. clinical-study registry API."
  },
  {
    id: "plos",
    name: "PLOS Search API",
    url: "https://api.plos.org/search",
    category: "Medicine & Health",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://api.plos.org/search?q={query}&rows={limit}",
    documentationUrl: "https://api.plos.org/",
    requiresManualSetup: false,
    qualityNote: "Open PLOS article metadata and DOI search index."
  },
  {
    id: "semanticscholar",
    name: "Semantic Scholar Graph API",
    url: "https://api.semanticscholar.org/graph/v1/paper/search",
    category: "Multi-Disciplinary",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://api.semanticscholar.org/graph/v1/paper/search?query={query}&limit={limit}",
    documentationUrl: "https://www.semanticscholar.org/product/api/tutorial",
    requiresManualSetup: false,
    qualityNote: "API keys are optional but shared unauthenticated traffic can be heavily rate-limited."
  },
  {
    id: "doaj",
    name: "Directory of Open Access Journals API",
    url: "https://doaj.org/api/search/articles",
    category: "Multi-Disciplinary",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://doaj.org/api/search/articles/{query}?page=1&pageSize={limit}",
    documentationUrl: "https://doaj.org/api/swagger.json",
    requiresManualSetup: false,
    qualityNote: "Vetted directory of peer-reviewed open access journals and article metadata."
  },
  {
    id: "nasa-ntrs",
    name: "NASA Technical Reports Server API",
    url: "https://ntrs.nasa.gov/api/citations/search",
    category: "Science & Engineering",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://ntrs.nasa.gov/api/citations/search?searchText={query}&page.size={limit}",
    documentationUrl: "https://sti.nasa.gov/harvesting-data-from-ntrs/",
    requiresManualSetup: false,
    qualityNote: "NASA technical reports, metadata records, full text, images, and videos."
  },
  {
    id: "internet-archive",
    name: "Internet Archive Advanced Search API",
    url: "https://archive.org/advancedsearch.php",
    category: "Open Books & Primary Sources",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://archive.org/advancedsearch.php?q={query}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=date&fl[]=description&rows={limit}&page=1&output=json",
    documentationUrl: "https://archive.org/developers/advanced-search.html",
    requiresManualSetup: false,
    qualityNote: "Open archive metadata and item search."
  },
  {
    id: "open-library",
    name: "Open Library Search API",
    url: "https://openlibrary.org/search.json",
    category: "Open Books & Primary Sources",
    accessType: "public_api",
    queryStatus: "active_connector",
    queryStrategy: "rest_json",
    queryTemplate: "https://openlibrary.org/search.json?q={query}&fields=key,title,author_name,first_publish_year,ia,has_fulltext,public_scan_b&limit={limit}",
    documentationUrl: "https://openlibrary.org/dev/docs/api/search",
    requiresManualSetup: false,
    qualityNote: "Open book metadata API with work records and Internet Archive availability signals."
  }
];

/**
 * Explicitly selected only. OpenAlex's official API now requires an API key,
 * so it must never be silently added to no-setup discovery runs.
 */
export const OPTIONAL_ACADEMIC_DISCOVERY_SOURCES: AcademicDiscoverySource[] = [{
  id: "openalex",
  name: "OpenAlex Works API",
  url: "https://api.openalex.org/works",
  category: "Multi-Disciplinary",
  accessType: "public_api",
  queryStatus: "active_connector",
  queryStrategy: "rest_json",
  queryTemplate: "https://api.openalex.org/works?search={query}&per-page={limit}&cursor=*&api_key={configured}",
  documentationUrl: "https://developers.openalex.org/api-reference/introduction",
  requiresManualSetup: true,
  qualityNote: "Keyed, metadata-only scholarly works search. API keys are required by OpenAlex; candidates remain metadata stubs until ingestion."
}];

const EXTRA_QUALITY_SOURCES: AcademicDiscoverySource[] = [
  source("pew-research", "Pew Research Center", "https://www.pewresearch.org/", "Multi-Disciplinary", "crawlable_site", "site_search", "site_search", "Nonpartisan public opinion and social research reports."),
  source("internet-archive-scholar", "Internet Archive Scholar", "https://scholar.archive.org/", "Multi-Disciplinary", "public_api", "adapter_ready", "rest_json", "Search index for scholarly materials preserved by the Internet Archive."),
  source("base-search", "BASE Search", "https://www.base-search.net/", "Multi-Disciplinary", "crawlable_site", "site_search", "site_search", "Large academic search engine; API access can require registration, so catalog uses public search only."),
  source("unpaywall", "Unpaywall", "https://unpaywall.org/products/api", "Multi-Disciplinary", "public_api", "metadata_enrichment", "metadata_lookup", "Legal open-access location lookup by DOI; useful after another index returns DOIs."),
  source("doab", "Directory of Open Access Books", "https://www.doabooks.org/", "Multi-Disciplinary", "public_api", "adapter_ready", "rest_json", "Open access scholarly book metadata."),
  source("biorxiv-medrxiv", "bioRxiv and medRxiv", "https://www.biorxiv.org/tdm", "Science & Engineering", "public_api", "adapter_ready", "rest_json", "Life sciences and medical preprint metadata and text/data mining endpoints."),
  source("chemrxiv", "ChemRxiv", "https://chemrxiv.org/", "Science & Engineering", "crawlable_site", "site_search", "site_search", "Chemistry preprint service with public article pages."),
  source("zbmath", "zbMATH Open", "https://zbmath.org/", "Science & Engineering", "public_api", "adapter_ready", "rest_json", "Mathematics literature metadata."),
  source("nist", "NIST", "https://www.nist.gov/", "Science & Engineering", "crawlable_site", "site_search", "site_search", "U.S. standards, measurement, cybersecurity, and technical publications."),
  source("google-patents", "Google Patents", "https://patents.google.com/", "Science & Engineering", "crawlable_site", "site_search", "site_search", "Patent search and public patent document pages."),
  source("pmc", "PubMed Central", "https://pmc.ncbi.nlm.nih.gov/tools/developers/", "Medicine & Health", "public_api", "adapter_ready", "oai_pmh", "Open biomedical full-text and metadata access through PMC tools and OAI-PMH."),
  source("nlm", "National Library of Medicine", "https://www.nlm.nih.gov/", "Medicine & Health", "reference", "catalog_only", "none", "Authoritative medical library and terminology resources."),
  source("who-iris", "WHO IRIS", "https://iris.who.int/", "Medicine & Health", "repository", "adapter_ready", "oai_pmh", "World Health Organization institutional repository."),
  source("cochrane-abstracts", "Cochrane Library Abstracts", "https://www.cochranelibrary.com/", "Medicine & Health", "crawlable_site", "site_search", "site_search", "Evidence-review abstracts; full reviews may require subscription."),
  source("cdc-wonder", "CDC WONDER", "https://wonder.cdc.gov/", "Government & Institutional Data", "public_api", "adapter_ready", "rest_json", "CDC public health and epidemiological datasets."),
  source("crs-reports", "Congressional Research Service Reports", "https://crsreports.congress.gov/", "Government & Institutional Data", "crawlable_site", "site_search", "site_search", "Public CRS policy reports."),
  source("gao-reports", "GAO Reports", "https://www.gao.gov/", "Government & Institutional Data", "crawlable_site", "site_search", "site_search", "U.S. Government Accountability Office reports and testimony."),
  source("world-bank-data", "World Bank Open Data", "https://data.worldbank.org/", "Government & Institutional Data", "public_api", "adapter_ready", "rest_json", "World Bank indicators and public development data."),
  source("imf-data", "IMF Data", "https://dataservices.imf.org/REST/SDMX_JSON.svc", "Government & Institutional Data", "public_api", "adapter_ready", "rest_json", "IMF SDMX JSON economic and financial statistics."),
  source("eurostat", "Eurostat", "https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-getting-started", "Government & Institutional Data", "public_api", "adapter_ready", "rest_json", "European statistical data API."),
  source("oecd-data", "OECD Data", "https://www.oecd.org/en/data/insights/data-explainers/2024/09/api.html", "Government & Institutional Data", "public_api", "adapter_ready", "rest_json", "OECD SDMX API for official statistical datasets."),
  source("bls-v1", "Bureau of Labor Statistics Public Data API v1", "https://www.bls.gov/developers/", "Government & Institutional Data", "public_api", "adapter_ready", "rest_json", "BLS public time-series data; v1 access does not require registration."),
  source("cornell-lii", "Cornell Legal Information Institute", "https://www.law.cornell.edu/", "Law & Legal", "crawlable_site", "site_search", "site_search", "U.S. Code, CFR, Supreme Court, and legal reference pages."),
  source("courtlistener", "CourtListener", "https://www.courtlistener.com/", "Law & Legal", "crawlable_site", "site_search", "site_search", "Free Law Project legal search pages; REST API auth is not assumed."),
  source("eric", "ERIC", "https://eric.ed.gov/", "Humanities & Social Sciences", "public_api", "adapter_ready", "rest_json", "Education research records and metadata."),
  source("philpapers", "PhilPapers", "https://philpapers.org/", "Humanities & Social Sciences", "crawlable_site", "site_search", "site_search", "Philosophy bibliography and article pages."),
  source("ssrn", "SSRN", "https://www.ssrn.com/", "Humanities & Social Sciences", "crawlable_site", "site_search", "site_search", "Working paper abstracts and preprints."),
  source("hathitrust", "HathiTrust", "https://www.hathitrust.org/", "Humanities & Social Sciences", "repository", "adapter_ready", "oai_pmh", "Library repository and bibliographic metadata."),
  source("gutenberg", "Project Gutenberg", "https://www.gutenberg.org/", "Open Books & Primary Sources", "crawlable_site", "site_search", "site_search", "Public domain books and primary texts."),
  source("ideas-repec", "IDEAS/RePEc", "https://ideas.repec.org/", "Economics & Policy Research", "crawlable_site", "site_search", "site_search", "Economics working paper and publication index."),
  source("econpapers", "EconPapers", "https://econpapers.repec.org/", "Economics & Policy Research", "crawlable_site", "site_search", "site_search", "RePEc economics paper index."),
  source("mpra", "Munich Personal RePEc Archive", "https://mpra.ub.uni-muenchen.de/", "Economics & Policy Research", "repository", "adapter_ready", "oai_pmh", "Economics working paper repository."),
  source("nber", "NBER Working Papers", "https://www.nber.org/papers", "Economics & Policy Research", "crawlable_site", "site_search", "site_search", "NBER working paper abstracts and pages."),
  source("iza", "IZA Discussion Papers", "https://www.iza.org/publications/dp", "Economics & Policy Research", "crawlable_site", "site_search", "site_search", "Labor economics discussion papers."),
  source("bruegel", "Bruegel Research", "https://www.bruegel.org/", "Economics & Policy Research", "crawlable_site", "site_search", "site_search", "Economic policy research and reports."),
  source("cepr", "CEPR Publications", "https://cepr.org/publications", "Economics & Policy Research", "crawlable_site", "site_search", "site_search", "Economic policy papers and publications."),
  source("piie", "Peterson Institute Research", "https://www.piie.com/research", "Economics & Policy Research", "crawlable_site", "site_search", "site_search", "International economics policy research."),
  source("rand", "RAND Research", "https://www.rand.org/research.html", "General Policy & Governance Think Tanks", "crawlable_site", "site_search", "site_search", "Policy research reports and analysis."),
  source("brookings", "Brookings Research", "https://www.brookings.edu/research/", "General Policy & Governance Think Tanks", "crawlable_site", "site_search", "site_search", "Public policy research and analysis."),
  source("urban", "Urban Institute Research", "https://www.urban.org/research", "General Policy & Governance Think Tanks", "crawlable_site", "site_search", "site_search", "Social and economic policy research."),
  source("wilson-center", "Wilson Center Research", "https://www.wilsoncenter.org/research", "General Policy & Governance Think Tanks", "crawlable_site", "site_search", "site_search", "Policy research and analysis."),
  source("carnegie", "Carnegie Endowment Research", "https://carnegieendowment.org/research", "General Policy & Governance Think Tanks", "crawlable_site", "site_search", "site_search", "International affairs policy research."),
  source("chatham-house", "Chatham House Research", "https://www.chathamhouse.org/research", "General Policy & Governance Think Tanks", "crawlable_site", "site_search", "site_search", "International affairs research."),
  source("hoover", "Hoover Institution Research", "https://www.hoover.org/research", "General Policy & Governance Think Tanks", "crawlable_site", "site_search", "site_search", "Policy essays and research."),
  source("rff", "Resources for the Future Publications", "https://www.rff.org/publications/", "General Policy & Governance Think Tanks", "crawlable_site", "site_search", "site_search", "Environmental, energy, and resource policy publications."),
  source("mit-dspace", "MIT DSpace", "https://dspace.mit.edu/", "Institutional & University Repositories", "repository", "adapter_ready", "oai_pmh", "MIT institutional repository."),
  source("escholarship", "eScholarship", "https://escholarship.org/", "Institutional & University Repositories", "repository", "adapter_ready", "oai_pmh", "University of California open access repository."),
  source("georgetown-repository", "Georgetown Repository", "https://repository.library.georgetown.edu/", "Institutional & University Repositories", "repository", "adapter_ready", "oai_pmh", "Georgetown institutional repository."),
  source("princeton-dataspace", "Princeton DataSpace", "https://dataspace.princeton.edu/", "Institutional & University Repositories", "repository", "adapter_ready", "oai_pmh", "Princeton institutional repository."),
  source("dash-harvard", "Harvard DASH", "https://dash.harvard.edu/", "Institutional & University Repositories", "repository", "adapter_ready", "oai_pmh", "Harvard open-access repository."),
  source("opendoar", "OpenDOAR", "https://v2.sherpa.ac.uk/opendoar/", "Institutional & University Repositories", "reference", "catalog_only", "none", "Directory of open access repositories.")
];

export const QUALITY_SOURCE_CATALOG: AcademicDiscoverySource[] = [
  ...ACADEMIC_DISCOVERY_SOURCES,
  ...EXTRA_QUALITY_SOURCES
];

export const EXCLUDED_ACADEMIC_SOURCES: ExcludedAcademicSource[] = [
  {
    id: "openalex",
    name: "OpenAlex",
    documentationUrl: "https://developers.openalex.org/how-to-use-the-api/api-overview",
    exclusionReason: "Current official docs require a free API key, which is manual setup."
  },
  {
    id: "core",
    name: "CORE API",
    documentationUrl: "https://core.ac.uk/services/api",
    exclusionReason: "Requires an API key/account for API access."
  },
  {
    id: "ieee",
    name: "IEEE Xplore API",
    documentationUrl: "https://developer.ieee.org/",
    exclusionReason: "Requires registration and API credentials."
  },
  {
    id: "dimensions",
    name: "Dimensions API",
    documentationUrl: "https://docs.dimensions.ai/dsl/",
    exclusionReason: "Requires account-based API access."
  },
  {
    id: "unpaywall",
    name: "Unpaywall",
    documentationUrl: "https://unpaywall.org/products/api",
    exclusionReason: "Requires an email identifier, so it is not enabled by default."
  },
  {
    id: "base",
    name: "BASE",
    documentationUrl: "https://www.base-search.net/about/en/about_sources.php",
    exclusionReason: "Search API access requires registration; OAI-PMH harvesting is repository-oriented rather than query discovery."
  }
];

function source(
  id: string,
  name: string,
  url: string,
  category: string,
  accessType: QualitySourceAccessType,
  queryStatus: QualitySourceQueryStatus,
  queryStrategy: QualitySourceQueryStrategy,
  qualityNote: string,
  documentationUrl = url,
  queryTemplate?: string
): AcademicDiscoverySource {
  return {
    id,
    name,
    url,
    category,
    accessType,
    queryStatus,
    queryStrategy,
    queryTemplate,
    documentationUrl,
    requiresManualSetup: false,
    qualityNote
  };
}

const ACADEMIC_PROVIDER_FETCHERS: Record<string, (query: string, limit: number) => Promise<AcademicDiscoveryResult[]>> = {
  crossref: fetchCrossref,
  arxiv: fetchArxiv,
  europepmc: fetchEuropePmc,
  pubmed: fetchPubMed,
  clinicaltrials: fetchClinicalTrials,
  plos: fetchPlos,
  semanticscholar: fetchSemanticScholar,
  doaj: fetchDoaj,
  "nasa-ntrs": fetchNasaNtrs,
  "internet-archive": fetchInternetArchive,
  "open-library": fetchOpenLibrary,
  openalex: fetchOpenAlex
};

export function resolveAcademicProviderSelection(sourceIds?: string[]): AcademicDiscoveryProvider[] {
  const selectableSources = sourceIds?.length
    ? [...ACADEMIC_DISCOVERY_SOURCES, ...OPTIONAL_ACADEMIC_DISCOVERY_SOURCES]
    : ACADEMIC_DISCOVERY_SOURCES;
  const active = selectableSources.map((source) => {
    const fetch = ACADEMIC_PROVIDER_FETCHERS[source.id];
    if (!fetch) throw new Error(`No fetcher registered for academic source id: ${source.id}`);
    return { id: source.id, source, fetch };
  });
  if (!sourceIds?.length) return active;

  const selected = new Set(sourceIds);
  const unknown = [...selected].filter((sourceId) => !ACADEMIC_PROVIDER_FETCHERS[sourceId]);
  if (unknown.length) {
    // One unknown id must not take down the whole academic index; skip it loudly instead.
    console.warn(`Skipping unknown academic source id: ${unknown.join(", ")}`);
  }
  const chosen = active.filter((provider) => selected.has(provider.id));
  if (!chosen.length) throw new Error(`Unknown academic source id: ${unknown.join(", ")}`);
  return chosen;
}

export async function discoverAcademicIndexReport(query: string, limit: number, options: AcademicDiscoveryOptions = {}): Promise<AcademicDiscoveryReport> {
  const defaultPerProviderLimit = Math.max(1, Math.min(5, limit));
  const explicitPerProviderLimit = options.perProviderLimit === undefined
    ? null
    : validateAcademicProviderLimit(options.perProviderLimit, limit);
  const perProviderLimit = explicitPerProviderLimit ?? defaultPerProviderLimit;
  const providers = options.providers ?? resolveAcademicProviderSelection(options.sourceIds);
  const settled = await Promise.allSettled(providers.map((provider) => {
    const providerLimit = provider.id === "semanticscholar"
      ? Math.min(3, perProviderLimit)
      : explicitPerProviderLimit !== null
        ? perProviderLimit
        : provider.id === "pubmed" ? Math.max(perProviderLimit, Math.min(10, limit)) : perProviderLimit;
    return provider.fetch(query, providerLimit);
  }));
  const groups = settled.map((result) => result.status === "fulfilled" ? result.value : []);
  const merged = interleaveAcademicResultGroups(groups, limit);
  return {
    results: merged.map(publicResult),
    diagnostics: buildAcademicDiscoveryDiagnostics(providers, settled, merged)
  };
}

export async function discoverAcademicIndex(query: string, limit: number, options: AcademicDiscoveryOptions = {}) {
  return (await discoverAcademicIndexReport(query, limit, options)).results;
}

function validateAcademicProviderLimit(value: number, resultLimit: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 50) {
    throw new Error("Academic perProviderLimit must be an integer from 1 through 50.");
  }
  return Math.min(value, Math.max(1, resultLimit));
}

export function buildAcademicDiscoveryDiagnostics(
  providers: AcademicDiscoveryProvider[],
  settled: Array<PromiseSettledResult<AcademicDiscoveryResult[]>>,
  merged: AcademicDiscoveryResult[]
): AcademicDiscoveryDiagnostics {
  const diagnostics = providers.map((provider, index): AcademicProviderDiagnostic => {
    const result = settled[index];
    if (!result || result.status === "rejected") {
      const status = academicDiagnosticStatus(result?.reason);
      return {
        sourceId: provider.id,
        sourceName: provider.source.name,
        status,
        resultCount: 0,
        error: errorMessage(result?.reason)
      };
    }
    return {
      sourceId: provider.id,
      sourceName: provider.source.name,
      status: result.value.length ? "succeeded" : "empty",
      resultCount: result.value.length
    };
  });
  const uniqueProviderCount = new Set(merged.map((result) => result.sourceId)).size;
  const failedProviders = diagnostics.filter((provider) => provider.status === "failed");
  const inaccessibleProviders = diagnostics.filter((provider) => provider.status === "inaccessible");
  const rateLimitedProviders = diagnostics.filter((provider) => provider.status === "rate_limited");
  const redundantRecordCount = merged.reduce((total, result) => total + Math.max(0, (result.redundancyCount ?? 1) - 1), 0);
  const coverageGaps: AcademicCoverageGap[] = [];

  if (!merged.length) {
    coverageGaps.push({
      kind: "no_results",
      label: "No usable academic records",
      detail: "The selected indexes did not return importable records for this query."
    });
  }
  if (failedProviders.length) {
    coverageGaps.push({
      kind: "provider_failed",
      label: "Some indexes failed",
      detail: `${failedProviders.length} selected academic index${failedProviders.length === 1 ? "" : "es"} failed or timed out.`
    });
  }
  if (inaccessibleProviders.length) {
    coverageGaps.push({
      kind: "provider_inaccessible",
      label: "Some indexes are inaccessible",
      detail: `${inaccessibleProviders.length} selected academic index${inaccessibleProviders.length === 1 ? " is" : "es are"} unavailable without required access or authorization.`
    });
  }
  if (rateLimitedProviders.length) {
    coverageGaps.push({
      kind: "provider_rate_limited",
      label: "Some indexes were rate limited",
      detail: `${rateLimitedProviders.length} selected academic index${rateLimitedProviders.length === 1 ? " was" : "es were"} rate limited; coverage is incomplete until retried.`
    });
  }
  if (merged.length && providers.length > 1 && uniqueProviderCount < Math.min(3, providers.length)) {
    coverageGaps.push({
      kind: "low_provider_diversity",
      label: "Low provider diversity",
      detail: `Current results come from ${uniqueProviderCount} of ${providers.length} selected indexes. Add or retry indexes before treating coverage as comprehensive.`
    });
  }

  return {
    providers: diagnostics,
    coverageGaps,
    redundantRecordCount,
    uniqueProviderCount,
    selectedProviderCount: providers.length
  };
}

export function interleaveAcademicResultGroups(groups: AcademicDiscoveryResult[][], limit: number) {
  const ordered: AcademicDiscoveryResult[] = [];
  const maxGroupLength = Math.max(0, ...groups.map((group) => group.length));
  for (let index = 0; index < maxGroupLength; index += 1) {
    for (const group of groups) {
      const result = group[index];
      if (result) ordered.push(result);
    }
  }
  return mergeAcademicResults(ordered, limit);
}

export function normalizeQualitySourceInput(input: {
  name?: unknown;
  url?: unknown;
  category?: unknown;
  accessType?: unknown;
  notes?: unknown;
  noManualSetupConfirmed?: unknown;
}): NormalizedQualitySourceInput {
  if (input.noManualSetupConfirmed !== true) {
    throw new Error("Quality sources must be confirmed as requiring no manual setup.");
  }
  const name = cleanText(asString(input.name));
  if (name.length < 2) throw new Error("Quality source name is required.");
  const parsedUrl = normalizeCatalogUrl(asString(input.url));
  const category = cleanText(asString(input.category)) || "General";
  const accessType = isQualityAccessType(input.accessType) ? input.accessType : "reference";
  const notes = cleanText(asString(input.notes));
  return { name, url: parsedUrl, category, accessType, notes };
}

export function mergeAcademicResults(results: AcademicDiscoveryResult[], limit: number) {
  const clusters: Array<{ key: string; results: AcademicDiscoveryResult[] }> = [];
  for (const result of results) {
    const key = result.dedupeKey || dedupeKey({ title: result.title, uri: result.uri });
    const exactCluster = clusters.find((cluster) => cluster.key === key);
    if (exactCluster) {
      exactCluster.results.push(result);
      continue;
    }
    const nearCluster = findNearDuplicateCluster(result, clusters);
    if (nearCluster) {
      nearCluster.results.push(result);
      continue;
    }
    clusters.push({ key, results: [result] });
  }

  const merged: AcademicDiscoveryResult[] = [];
  for (const cluster of clusters) {
    const ranked = [...cluster.results].sort((left, right) => right.score - left.score);
    const representative = { ...ranked[0] };
    representative.pmid ??= ranked.find((candidate) => candidate.pmid)?.pmid;
    if (ranked.length > 1) {
      representative.redundancyCount = ranked.length;
      representative.supportingRepeats = ranked.slice(1).map((repeat) => repeatMetadata(representative, repeat));
    }
    merged.push(representative);
    if (merged.length >= limit) break;
  }
  return merged;
}

function findNearDuplicateCluster(
  result: AcademicDiscoveryResult,
  clusters: Array<{ key: string; results: AcademicDiscoveryResult[] }>
) {
  let bestCluster: { key: string; results: AcademicDiscoveryResult[] } | null = null;
  let bestSimilarity = 0;
  for (const cluster of clusters) {
    const similarity = Math.max(...cluster.results.map((existing) => academicRecordSimilarity(result, existing).score));
    if (similarity > bestSimilarity) {
      bestSimilarity = similarity;
      bestCluster = cluster;
    }
  }
  return bestSimilarity >= 0.6 ? bestCluster : null;
}

function repeatMetadata(representative: AcademicDiscoveryResult, repeat: AcademicDiscoveryResult): AcademicDiscoveryRepeat {
  const metadata: AcademicDiscoveryRepeat = {
    title: repeat.title,
    uri: repeat.uri,
    sourceId: repeat.sourceId,
    score: repeat.score,
    dedupeKey: repeat.dedupeKey
  };
  if (repeat.dedupeKey !== representative.dedupeKey) {
    const similarity = academicRecordSimilarity(representative, repeat);
    if (similarity.reason) {
      metadata.redundancyReason = similarity.reason;
      metadata.similarity = Number(similarity.score.toFixed(2));
    }
  }
  return metadata;
}

function academicRecordSimilarity(left: AcademicDiscoveryResult, right: AcademicDiscoveryResult) {
  const titleSimilarity = academicTitleSimilarity(left.title, right.title);
  if (titleSimilarity >= 0.82) {
    return { score: titleSimilarity, reason: "near_title" as const };
  }

  const leftMetadata = extractAcademicContentMetadata(left);
  const rightMetadata = extractAcademicContentMetadata(right);
  const abstractSimilarity = tokenSetSimilarity(
    normalizedMetadataTokenSet(leftMetadata.abstract),
    normalizedMetadataTokenSet(rightMetadata.abstract)
  );
  const venueSimilarity = normalizedMetadataValue(leftMetadata.venue) && normalizedMetadataValue(leftMetadata.venue) === normalizedMetadataValue(rightMetadata.venue) ? 1 : 0;
  const yearSimilarity = leftMetadata.year && rightMetadata.year
    ? leftMetadata.year === rightMetadata.year
      ? 1
      : Math.abs(leftMetadata.year - rightMetadata.year) === 1
        ? 0.7
        : 0
    : 0;
  const metadataSimilarity = titleSimilarity * 0.4 + abstractSimilarity * 0.35 + venueSimilarity * 0.15 + yearSimilarity * 0.1;
  return metadataSimilarity >= 0.6
    ? { score: metadataSimilarity, reason: "near_metadata" as const }
    : { score: titleSimilarity };
}

function academicTitleSimilarity(left: string, right: string) {
  const leftTokens = normalizedTitleTokenSet(left);
  const rightTokens = normalizedTitleTokenSet(right);
  if (leftTokens.size < 4 || rightTokens.size < 4) return 0;

  return tokenSetSimilarity(leftTokens, rightTokens);
}

function tokenSetSimilarity(leftTokens: Set<string>, rightTokens: Set<string>) {
  if (!leftTokens.size || !rightTokens.size) return 0;
  const intersection = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  const union = new Set([...leftTokens, ...rightTokens]).size;
  return union ? intersection / union : 0;
}

function normalizedTitleTokenSet(value: string) {
  const stopwords = new Set([
    "the",
    "and",
    "for",
    "from",
    "with",
    "into",
    "onto",
    "over",
    "under",
    "about",
    "between",
    "among",
    "using",
    "based",
    "study",
    "review",
    "article",
    "paper"
  ]);
  return new Set(cleanText(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map(normalizeTitleToken)
    .filter((token) => token.length > 2 && !stopwords.has(token)));
}

function normalizeTitleToken(value: string) {
  let token = value;
  if (token.length > 5 && token.endsWith("ies")) token = `${token.slice(0, -3)}y`;
  else if (token.length > 5 && token.endsWith("ing")) token = token.slice(0, -3);
  else if (token.length > 5 && token.endsWith("ed")) token = token.slice(0, -2);
  else if (token.length > 3 && token.endsWith("s") && !/(ss|is|us)$/.test(token)) token = token.slice(0, -1);
  return token.replace(/([a-z])\1$/, "$1");
}

function extractAcademicContentMetadata(result: AcademicDiscoveryResult) {
  const lines = result.description.split(/\n+/).map(cleanText).filter(Boolean);
  const yearLine = lines.find((line) => line.toLowerCase().startsWith("year:"));
  const venueLine = lines.find((line) => line.toLowerCase().startsWith("venue:"));
  return {
    year: numberFromUnknown(yearLine?.replace(/^year:\s*/i, "")),
    venue: venueLine?.replace(/^venue:\s*/i, "") ?? "",
    abstract: lines
      .filter((line) => !/^(index|authors|year|venue):/i.test(line))
      .join(" ")
  };
}

function normalizedMetadataTokenSet(value: string) {
  return normalizedTitleTokenSet(value);
}

function normalizedMetadataValue(value: string) {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function normalizeCrossrefItems(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const doi = cleanText(asString(item.DOI));
    const title = firstString(item.title) || doi || "Untitled Crossref result";
    const authors = asArray<JsonRecord>(item.author)
      .slice(0, 4)
      .map((author) => [asString(author.given), asString(author.family)].filter(Boolean).join(" "))
      .filter(Boolean);
    const year = yearFromDateParts(item["published-print"]) || yearFromDateParts(item["published-online"]) || yearFromDateParts(item.issued);
    const venue = firstString(item["container-title"]);
    const abstract = stripMarkup(asString(item.abstract));
    const uri = normalizeDoiUri(doi) || normalizeHttpUri(asString(item.URL));
    return academicCard({
      sourceId: "crossref",
      sourceLabel: "Crossref",
      title,
      uri,
      doi,
      authors,
      year,
      venue,
      abstract,
      score: 90
    });
  }).filter(hasTitle);
}

export function normalizeArxivFeed(xml: string): AcademicDiscoveryResult[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  return $("entry").map((_, entry) => {
    const node = $(entry);
    const title = cleanText(node.children("title").text()) || "Untitled arXiv result";
    const abstract = cleanText(node.children("summary").text());
    const authors = node.children("author").map((__, author) => cleanText($(author).children("name").text())).get().filter(Boolean).slice(0, 4);
    const published = cleanText(node.children("published").text());
    const alternate = node.children("link[rel='alternate']").attr("href");
    const id = cleanText(node.children("id").text());
    const uri = normalizeArxivUri(alternate || id);
    return academicCard({
      sourceId: "arxiv",
      sourceLabel: "arXiv",
      title,
      uri,
      authors,
      year: published ? Number(published.slice(0, 4)) : undefined,
      abstract,
      score: 82
    });
  }).get().filter(hasTitle);
}

export function normalizeEuropePmcResults(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const doi = cleanText(asString(item.doi));
    const pmidValue = cleanText(asString(item.pmid));
    const pmid = /^\d+$/.test(pmidValue) ? pmidValue : "";
    const pmcid = cleanText(asString(item.pmcid));
    const uri = normalizeDoiUri(doi) || (pmcid ? `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/` : pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : null);
    return {
      ...academicCard({
      sourceId: "europepmc",
      sourceLabel: "Europe PMC",
      title: cleanText(asString(item.title)) || "Untitled Europe PMC result",
      uri,
      doi,
      authors: cleanText(asString(item.authorString)).split(/\s*,\s*/).filter(Boolean).slice(0, 4),
      year: numberFromUnknown(item.pubYear),
      venue: cleanText(asString(item.journalTitle)),
      abstract: stripMarkup(asString(item.abstractText)),
      score: 86
      }),
      ...(pmid ? { pmid } : {})
    };
  }).filter(hasTitle);
}

export function normalizePlosDocs(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const doi = cleanText(asString(item.id));
    const published = firstString(item.publication_date) || asString(item.publication_date);
    return academicCard({
      sourceId: "plos",
      sourceLabel: "PLOS",
      title: firstString(item.title) || "Untitled PLOS result",
      uri: normalizeDoiUri(doi),
      doi,
      authors: asArray<string>(item.author).map(cleanText).filter(Boolean).slice(0, 4),
      year: published ? Number(published.slice(0, 4)) : undefined,
      venue: firstString(item.journal) || asString(item.journal),
      abstract: stripMarkup(firstString(item.abstract) || asString(item.abstract)),
      score: 78
    });
  }).filter(hasTitle);
}

export function normalizeDoajResults(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const bibjson = isRecord(item.bibjson) ? item.bibjson : {};
    const identifiers = asArray<JsonRecord>(bibjson.identifier);
    const doi = cleanText(asString(identifiers.find((identifier) => asString(identifier.type).toLowerCase() === "doi")?.id));
    const journal = isRecord(bibjson.journal) ? bibjson.journal : {};
    const fulltext = asArray<JsonRecord>(bibjson.link).find((link) => asString(link.type).toLowerCase() === "fulltext");
    return academicCard({
      sourceId: "doaj",
      sourceLabel: "DOAJ",
      title: cleanText(asString(bibjson.title)) || "Untitled DOAJ result",
      uri: normalizeDoiUri(doi) || normalizeHttpUri(asString(fulltext?.url)) || (item.id ? `https://doaj.org/article/${asString(item.id)}` : null),
      doi,
      authors: asArray<JsonRecord>(bibjson.author).map((author) => cleanText(asString(author.name))).filter(Boolean).slice(0, 4),
      year: numberFromUnknown(bibjson.year),
      venue: cleanText(asString(journal.title)),
      abstract: stripMarkup(asString(bibjson.abstract)),
      score: 80
    });
  }).filter(hasTitle);
}

export function normalizeNasaNtrsResults(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const id = cleanText(asString(item.id));
    const publications = asArray<JsonRecord>(item.publications);
    const sourceIdentifiers = asArray<JsonRecord>(item.sourceIdentifiers);
    const doi = cleanText(asString(publications.find((publication) => publication.doi)?.doi))
      || cleanText(asString(sourceIdentifiers.map((identifier) => identifier.number).find((number) => /doi\.org|^10\./i.test(asString(number))))).replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    const firstPublication = publications.find((publication) => publication.publicationName);
    return academicCard({
      sourceId: "nasa-ntrs",
      sourceLabel: "NASA NTRS",
      title: cleanText(asString(item.title)) || "Untitled NASA NTRS result",
      uri: normalizeDoiUri(doi) || (id ? `https://ntrs.nasa.gov/citations/${id}` : null),
      doi,
      authors: asArray<JsonRecord>(item.authorAffiliations)
        .map((affiliation) => authorNameFromNtrsAffiliation(affiliation))
        .filter(Boolean)
        .slice(0, 4),
      year: yearFromIsoish(item.modified) || yearFromIsoish(item.created) || yearFromIsoish(item.distributionDate),
      venue: cleanText(asString(firstPublication?.publicationName)) || cleanText(asString(item.stiTypeDetails)) || cleanText(asString(item.stiType)),
      abstract: cleanText(asString(item.abstract)) || cleanText(asString(item.distribution)) || "NASA STI citation metadata.",
      appraisalMetadata: { sourceType: "government_record" },
      score: 77
    });
  }).filter(hasTitle);
}

export function normalizeInternetArchiveDocs(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const identifier = cleanText(asString(item.identifier));
    return academicCard({
      sourceId: "internet-archive",
      sourceLabel: "Internet Archive",
      title: cleanText(asString(item.title)) || identifier || "Untitled Internet Archive result",
      uri: identifier ? `https://archive.org/details/${identifier}` : null,
      authors: stringList(item.creator).slice(0, 4),
      year: yearFromIsoish(item.date),
      venue: "Internet Archive",
      abstract: stripMarkup(firstString(item.description) || asString(item.description)),
      score: 66
    });
  }).filter(hasTitle);
}

export function normalizeOpenLibraryDocs(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const key = cleanText(asString(item.key));
    const archiveIds = stringList(item.ia);
    const title = cleanText(asString(item.title)) || "Untitled Open Library result";
    const availability = item.has_fulltext || item.public_scan_b ? "Full-text availability signal present." : "Metadata-only book result.";
    return academicCard({
      sourceId: "open-library",
      sourceLabel: "Open Library",
      title,
      uri: key ? `https://openlibrary.org${key}` : archiveIds[0] ? `https://archive.org/details/${archiveIds[0]}` : null,
      authors: stringList(item.author_name).slice(0, 4),
      year: numberFromUnknown(item.first_publish_year),
      venue: archiveIds[0] ? `Internet Archive item: ${archiveIds[0]}` : "Open Library",
      abstract: availability,
      score: 64
    });
  }).filter(hasTitle);
}

function normalizeSemanticScholarResults(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const externalIds = isRecord(item.externalIds) ? item.externalIds : {};
    const doi = cleanText(asString(externalIds.DOI));
    const uri = normalizeDoiUri(doi) || normalizeHttpUri(asString(item.url));
    return academicCard({
      sourceId: "semanticscholar",
      sourceLabel: "Semantic Scholar",
      title: cleanText(asString(item.title)) || "Untitled Semantic Scholar result",
      uri,
      doi,
      authors: asArray<JsonRecord>(item.authors).map((author) => cleanText(asString(author.name))).filter(Boolean).slice(0, 4),
      year: numberFromUnknown(item.year),
      venue: cleanText(asString(item.venue)),
      abstract: stripMarkup(asString(item.abstract)),
      score: 76
    });
  }).filter(hasTitle);
}

export function normalizePubMedSummaries(result: JsonRecord): AcademicDiscoveryResult[] {
  const ids = asArray<string>(result.uids);
  return ids.map((pubmedId) => {
    const item = isRecord(result[pubmedId]) ? result[pubmedId] : {};
    const articleIds = asArray<JsonRecord>(item.articleids);
    const doi = cleanText(asString(articleIds.find((id) => asString(id.idtype) === "doi")?.value));
    const pubdate = cleanText(asString(item.pubdate));
    return {
      ...academicCard({
      sourceId: "pubmed",
      sourceLabel: "PubMed",
      title: cleanText(asString(item.title)) || "Untitled PubMed result",
      uri: normalizeDoiUri(doi) || `https://pubmed.ncbi.nlm.nih.gov/${pubmedId}/`,
      doi,
      authors: asArray<JsonRecord>(item.authors).map((author) => cleanText(asString(author.name))).filter(Boolean).slice(0, 4),
      year: pubdate ? Number(pubdate.slice(0, 4)) : undefined,
      venue: cleanText(asString(item.fulljournalname)) || cleanText(asString(item.source)),
      abstract: "PubMed citation metadata. Import stores the citation stub; add full text or a PDF for passage-level analysis.",
      score: 84
      }),
      pmid: pubmedId
    };
  }).filter(hasTitle);
}

export function normalizeClinicalTrials(studies: JsonRecord[]): AcademicDiscoveryResult[] {
  return studies.map((study) => {
    const protocol = isRecord(study.protocolSection) ? study.protocolSection : {};
    const identification = isRecord(protocol.identificationModule) ? protocol.identificationModule : {};
    const status = isRecord(protocol.statusModule) ? protocol.statusModule : {};
    const sponsor = isRecord(protocol.sponsorCollaboratorsModule) ? protocol.sponsorCollaboratorsModule : {};
    const description = isRecord(protocol.descriptionModule) ? protocol.descriptionModule : {};
    const nctId = cleanText(asString(identification.nctId));
    const title = cleanText(asString(identification.briefTitle)) || cleanText(asString(identification.officialTitle)) || nctId || "Untitled clinical trial";
    const startDate = cleanText(asString(status.startDateStruct && isRecord(status.startDateStruct) ? status.startDateStruct.date : ""));
    const startYear = numberFromUnknown(startDate.match(/\d{4}/)?.[0]);
    return academicCard({
      sourceId: "clinicaltrials",
      sourceLabel: "ClinicalTrials.gov",
      title,
      uri: nctId ? `https://clinicaltrials.gov/study/${nctId}` : null,
      authors: [cleanText(asString(isRecord(sponsor.leadSponsor) ? sponsor.leadSponsor.name : ""))].filter(Boolean),
      year: startYear,
      venue: cleanText(asString(status.overallStatus)),
      abstract: cleanText(asString(description.briefSummary)),
      score: 72
    });
  }).filter(hasTitle);
}

async function fetchCrossref(query: string, limit: number) {
  const url = new URL("https://api.crossref.org/works");
  url.searchParams.set("query", query);
  url.searchParams.set("rows", String(limit));
  url.searchParams.set("select", "DOI,title,author,published-print,published-online,issued,container-title,abstract,URL");
  const data = await fetchJson(url);
  const message = isRecord(data.message) ? data.message : {};
  return normalizeCrossrefItems(asArray<JsonRecord>(message.items));
}

async function fetchArxiv(query: string, limit: number) {
  const url = new URL("https://export.arxiv.org/api/query");
  url.searchParams.set("search_query", `all:${query}`);
  url.searchParams.set("start", "0");
  url.searchParams.set("max_results", String(limit));
  url.searchParams.set("sortBy", "relevance");
  const text = await fetchText(url);
  return normalizeArxivFeed(text);
}

async function fetchEuropePmc(query: string, limit: number) {
  const url = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
  url.searchParams.set("query", query);
  url.searchParams.set("pageSize", String(limit));
  url.searchParams.set("format", "json");
  const data = await fetchJson(url);
  const resultList = isRecord(data.resultList) ? data.resultList : {};
  return normalizeEuropePmcResults(asArray<JsonRecord>(resultList.result));
}

async function fetchPubMed(query: string, limit: number) {
  const searchUrl = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi");
  searchUrl.searchParams.set("db", "pubmed");
  searchUrl.searchParams.set("term", normalizePubMedSearchQuery(query));
  searchUrl.searchParams.set("retmax", String(limit));
  searchUrl.searchParams.set("retmode", "json");
  searchUrl.searchParams.set("sort", "relevance");
  const search = await fetchNcbiJson(searchUrl);
  const idList = isRecord(search.esearchresult) ? asArray<string>(search.esearchresult.idlist) : [];
  if (!idList.length) return [];

  const summaryUrl = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi");
  summaryUrl.searchParams.set("db", "pubmed");
  summaryUrl.searchParams.set("id", idList.join(","));
  summaryUrl.searchParams.set("retmode", "json");
  const summary = await fetchNcbiJson(summaryUrl);
  return normalizePubMedSummaries(isRecord(summary.result) ? summary.result : {});
}

async function fetchClinicalTrials(query: string, limit: number) {
  const url = new URL("https://clinicaltrials.gov/api/v2/studies");
  url.searchParams.set("query.term", query);
  url.searchParams.set("pageSize", String(limit));
  const data = await fetchJson(url);
  return normalizeClinicalTrials(asArray<JsonRecord>(data.studies));
}

async function fetchPlos(query: string, limit: number) {
  const url = new URL("https://api.plos.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("rows", String(limit));
  url.searchParams.set("fl", "id,title,author,publication_date,journal,abstract");
  const data = await fetchJson(url);
  const response = isRecord(data.response) ? data.response : {};
  return normalizePlosDocs(asArray<JsonRecord>(response.docs));
}

async function fetchSemanticScholar(query: string, limit: number) {
  const url = new URL("https://api.semanticscholar.org/graph/v1/paper/search");
  url.searchParams.set("query", query);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("fields", "title,year,abstract,url,authors,citationCount,venue,externalIds");
  const data = await fetchJson(url);
  return normalizeSemanticScholarResults(asArray<JsonRecord>(data.data));
}

async function fetchDoaj(query: string, limit: number) {
  const url = new URL(`https://doaj.org/api/search/articles/${encodeURIComponent(query)}`);
  url.searchParams.set("page", "1");
  url.searchParams.set("pageSize", String(limit));
  const data = await fetchJson(url);
  return normalizeDoajResults(asArray<JsonRecord>(data.results));
}

async function fetchNasaNtrs(query: string, limit: number) {
  const url = new URL("https://ntrs.nasa.gov/api/citations/search");
  url.searchParams.set("searchText", query);
  url.searchParams.set("page.size", String(limit));
  const data = await fetchJson(url);
  return normalizeNasaNtrsResults(asArray<JsonRecord>(data.results));
}

async function fetchInternetArchive(query: string, limit: number) {
  const url = new URL("https://archive.org/advancedsearch.php");
  url.searchParams.set("q", query);
  for (const field of ["identifier", "title", "creator", "date", "description"]) {
    url.searchParams.append("fl[]", field);
  }
  url.searchParams.set("rows", String(limit));
  url.searchParams.set("page", "1");
  url.searchParams.set("output", "json");
  const data = await fetchJson(url);
  const response = isRecord(data.response) ? data.response : {};
  return normalizeInternetArchiveDocs(asArray<JsonRecord>(response.docs));
}

async function fetchOpenLibrary(query: string, limit: number) {
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", query);
  url.searchParams.set("fields", "key,title,author_name,first_publish_year,ia,has_fulltext,public_scan_b");
  url.searchParams.set("limit", String(limit));
  const data = await fetchJson(url);
  return normalizeOpenLibraryDocs(asArray<JsonRecord>(data.docs));
}

/** Removes question grammar that PubMed can misinterpret as an author field. */
export function normalizePubMedSearchQuery(query: string): string {
  const cleaned = cleanText(query);
  if (!cleaned) return cleaned;
  if (/\[[a-z ]+\]/i.test(cleaned) || /\b(?:AND|OR|NOT)\b/.test(cleaned) || /"[^"]+"/.test(cleaned)) return cleaned;
  const stopWords = new Set([
    "a", "an", "and", "are", "be", "could", "describe", "does", "for", "how",
    "in", "included", "is", "of", "on", "the", "their", "to", "used", "usefulness",
    "what", "when", "where", "which", "who", "why", "with", "would"
  ]);
  const tokens = cleaned.match(/[A-Za-z0-9][A-Za-z0-9+._-]*/g) ?? [];
  const selected = tokens.filter((token) => !stopWords.has(token.toLowerCase()));
  return selected.join(" ") || cleaned;
}

/** Normalizes bibliographic fields only; OpenAlex candidate links are never fetched here. */
export function normalizeOpenAlexWorks(items: JsonRecord[]): AcademicDiscoveryResult[] {
  return items.map((item) => {
    const doi = cleanText(asString(item.doi)).replace(/^doi:/i, "");
    const openAlexId = normalizeOpenAlexId(asString(item.id));
    const location = isRecord(item.primary_location) ? item.primary_location : {};
    const source = isRecord(location.source) ? location.source : {};
    const title = cleanText(asString(item.title)) || openAlexId || "Untitled OpenAlex result";
    const citationCount = Math.max(0, numberFromUnknown(item.cited_by_count) || 0);
    return academicCard({
      sourceId: "openalex",
      sourceLabel: "OpenAlex",
      title,
      uri: normalizeDoiUri(doi) || openAlexId || normalizeHttpUri(asString(location.landing_page_url)),
      doi,
      authors: asArray<JsonRecord>(item.authorships)
        .map((authorship) => isRecord(authorship.author) ? cleanText(asString(authorship.author.display_name)) : "")
        .filter(Boolean)
        .slice(0, 4),
      year: numberFromUnknown(item.publication_year) || yearFromIsoish(item.publication_date),
      venue: cleanText(asString(source.display_name)),
      abstract: reconstructOpenAlexAbstract(item.abstract_inverted_index),
      appraisalMetadata: { sourceType: "bibliographic_metadata", metadataOnly: true },
      score: 70 + Math.min(20, Math.round(Math.log10(citationCount + 1) * 5))
    });
  }).filter(hasTitle);
}

/** A typed error permits reports to distinguish access and quota gaps from ordinary failures. */
class AcademicProviderRequestError extends Error {
  constructor(
    message: string,
    readonly diagnosticStatus: "failed" | "inaccessible" | "rate_limited"
  ) {
    super(message);
    this.name = "AcademicProviderRequestError";
  }
}

async function fetchOpenAlex(query: string, limit: number) {
  if (!providerEnv.openAlexApiKey.trim()) {
    throw new AcademicProviderRequestError("OpenAlex is not configured: set OPENALEX_API_KEY to use this optional provider.", "inaccessible");
  }
  return fetchOpenAlexMetadata(query, { maxPages: 3, maxResults: limit });
}

/**
 * Searches only the official OpenAlex metadata endpoint.  The injected fetch
 * keeps the cursor protocol independently testable and this function never
 * follows a candidate's landing page or full-text links.
 */
export async function fetchOpenAlexMetadata(
  query: string,
  budget: OpenAlexRequestBudget = {},
  request: AcademicFetch = fetch
): Promise<AcademicDiscoveryResult[]> {
  const maxPages = clampAcademicBudget(budget.maxPages, 1, 3, 1);
  const maxResults = clampAcademicBudget(budget.maxResults, 1, 20, 5);
  const apiKey = budget.apiKey?.trim() || providerEnv.openAlexApiKey.trim();
  if (!apiKey) {
    throw new AcademicProviderRequestError("OpenAlex is not configured: set OPENALEX_API_KEY to use this optional provider.", "inaccessible");
  }

  const byKey = new Map<string, AcademicDiscoveryResult>();
  const cursorsVisited: string[] = [];
  let cursor = "*";
  let pageCount = 0;
  while (pageCount < maxPages && byKey.size < maxResults && cursor) {
    const url = new URL("https://api.openalex.org/works");
    url.searchParams.set("search", cleanText(query));
    url.searchParams.set("per-page", String(Math.min(100, maxResults)));
    url.searchParams.set("cursor", cursor);
    url.searchParams.set("sort", "cited_by_count:desc");
    url.searchParams.set("select", "id,doi,title,authorships,publication_year,publication_date,primary_location,abstract_inverted_index,cited_by_count,type");
    url.searchParams.set("api_key", apiKey);
    cursorsVisited.push(cursor);
    const response = await request(url, {
      headers: { "user-agent": "ResearchCommandCenter/2.0 (metadata-only discovery)" },
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) {
      const status = response.status === 401 || response.status === 403
        ? "inaccessible"
        : response.status === 429 ? "rate_limited" : "failed";
      throw new AcademicProviderRequestError(`OpenAlex metadata discovery failed: HTTP ${response.status}`, status);
    }
    const data = await response.json() as JsonRecord;
    pageCount += 1;
    for (const result of normalizeOpenAlexWorks(asArray<JsonRecord>(data.results))) {
      const existing = byKey.get(result.dedupeKey);
      if (!existing || result.score > existing.score || (result.score === existing.score && result.title.localeCompare(existing.title) < 0)) {
        byKey.set(result.dedupeKey, result);
      }
    }
    const meta = isRecord(data.meta) ? data.meta : {};
    const nextCursor = cleanText(asString(meta.next_cursor));
    if (!nextCursor || nextCursor === cursor) break;
    cursor = nextCursor;
  }
  const provenance: AcademicQueryProvenance = {
    providerId: "openalex",
    endpoint: "https://api.openalex.org/works",
    query: cleanText(query),
    pageCount,
    cursorsVisited,
    resultBudget: maxResults,
    metadataOnly: true
  };
  return [...byKey.values()]
    .sort((left, right) => right.score - left.score || left.title.localeCompare(right.title) || left.dedupeKey.localeCompare(right.dedupeKey))
    .slice(0, maxResults)
    .map((result) => ({ ...result, queryProvenance: provenance }));
}

async function fetchJson(url: URL): Promise<JsonRecord> {
  const response = await fetch(url, {
    headers: { "user-agent": "ResearchCommandCenter/2.0 (mailto:local@example.invalid)" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Academic discovery failed: ${response.status}`);
  return await response.json() as JsonRecord;
}

async function fetchText(url: URL): Promise<string> {
  const response = await fetch(url, {
    headers: { "user-agent": "ResearchCommandCenter/2.0 (mailto:local@example.invalid)" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Academic discovery failed: ${response.status}`);
  return await response.text();
}

function academicCard(input: {
  sourceId: string;
  sourceLabel: string;
  title: string;
  uri: string | null;
  doi?: string;
  authors?: string[];
  year?: number;
  venue?: string;
  abstract?: string;
  appraisalMetadata?: Record<string, unknown>;
  score: number;
}): AcademicDiscoveryResult {
  const title = cleanText(input.title);
  const authors = (input.authors ?? []).map(cleanText).filter(Boolean).slice(0, 4);
  const abstract = cleanText(input.abstract || "");
  const appraisal = appraiseSource({
    title,
    abstract,
    uri: input.uri,
    metadata: {
      venue: input.venue,
      ...input.appraisalMetadata
    }
  });
  const appraisalSignals = [...appraisal.signals, ...appraisal.warnings];
  const parts = [
    `Index: ${input.sourceLabel}`,
    authors.length ? `Authors: ${authors.join(", ")}` : "",
    input.year ? `Year: ${input.year}` : "",
    input.venue ? `Venue: ${input.venue}` : "",
    abstract || "Academic metadata result. Import stores this metadata and link as a source stub until full text or a PDF is added.",
    `Appraisal: ${appraisal.publicationStage}; ${appraisal.evidenceClass}; ${appraisal.usability}.`,
    `Appraisal signals: ${appraisalSignals.join(", ") || "metadata_stub"}.`
  ].filter(Boolean);
  return {
    title,
    uri: input.uri,
    description: parts.join("\n"),
    content: [title, ...parts].join("\n\n"),
    kind: "text",
    trustLabel: trustLabelFromAppraisal(appraisal),
    sourceId: input.sourceId,
    sourceName: input.sourceLabel,
    dedupeKey: dedupeKey({ doi: input.doi, uri: input.uri, title }),
    score: input.score
  };
}

function trustLabelFromAppraisal(appraisal: ReturnType<typeof appraiseSource>): Source["trustLabel"] {
  if (appraisal.retractionStatus === "retracted") return "unverified_claim";
  if (appraisal.evidenceClass === "primary_record"
    && (appraisal.publicationStage === "official_record" || appraisal.publicationStage === "registered_protocol")) {
    return "primary_source";
  }
  if (appraisal.evidenceClass === "evidence_synthesis" || appraisal.evidenceClass === "secondary") {
    return "web_secondary";
  }
  return "unverified_claim";
}

function publicResult(result: AcademicDiscoveryResult) {
  return {
    title: result.title,
    uri: result.uri,
    description: result.description,
    content: result.content,
    kind: result.kind,
    trustLabel: result.trustLabel,
    sourceId: result.sourceId,
    sourceName: result.sourceName,
    dedupeKey: result.dedupeKey,
    providerScore: result.score,
    pmid: result.pmid,
    queryProvenance: result.queryProvenance,
    redundancyCount: result.redundancyCount ?? 1,
    supportingRepeats: result.supportingRepeats ?? []
  };
}

function dedupeKey(input: { doi?: string; uri?: string | null; title?: string }) {
  const doi = cleanText(input.doi || "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").toLowerCase();
  if (doi) return `doi:${doi}`;
  const uri = normalizeHttpUri(input.uri || "");
  if (uri) return `url:${uri.toLowerCase().replace(/\/$/, "")}`;
  return `title:${cleanText(input.title || "").toLowerCase()}`;
}

function hasTitle(result: AcademicDiscoveryResult) {
  return Boolean(result.title.trim());
}

function normalizeDoiUri(doi?: string) {
  const cleaned = cleanText(doi || "")
    .replace(/^doi:/i, "")
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  return cleaned ? `https://doi.org/${cleaned}` : null;
}

let ncbiRequestQueue: Promise<void> = Promise.resolve();
let lastNcbiRequestAt = 0;

/** NCBI permits three unauthenticated requests/second; serialize at a conservative interval. */
async function fetchNcbiJson(url: URL): Promise<JsonRecord> {
  let release!: () => void;
  const predecessor = ncbiRequestQueue;
  ncbiRequestQueue = new Promise<void>((resolve) => { release = resolve; });
  await predecessor;
  try {
    const waitMs = Math.max(0, 375 - (Date.now() - lastNcbiRequestAt));
    if (waitMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
    lastNcbiRequestAt = Date.now();
    return await fetchJson(url);
  } finally {
    release();
  }
}

function normalizeOpenAlexId(value?: string | null) {
  const normalized = normalizeHttpUri(value || "");
  if (!normalized) return null;
  try {
    const url = new URL(normalized);
    if (url.hostname.toLowerCase() !== "openalex.org") return null;
    const id = url.pathname.replace(/^\/+|\/+$/g, "");
    return /^W\d+$/i.test(id) ? `https://openalex.org/${id.toUpperCase()}` : null;
  } catch {
    return null;
  }
}

function reconstructOpenAlexAbstract(value: unknown) {
  if (!isRecord(value)) return "";
  const indexed = new Map<number, string>();
  for (const [token, positions] of Object.entries(value)) {
    for (const position of asArray<number>(positions)) {
      if (Number.isInteger(position) && position >= 0 && !indexed.has(position)) indexed.set(position, token);
    }
  }
  return [...indexed.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, token]) => token)
    .join(" ");
}

function clampAcademicBudget(value: unknown, min: number, max: number, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(parsed)));
}

function academicDiagnosticStatus(error: unknown): "failed" | "inaccessible" | "rate_limited" {
  if (error instanceof AcademicProviderRequestError) return error.diagnosticStatus;
  const message = errorMessage(error);
  if (/\b(?:401|403)\b|access|authorization|forbidden|credential|api key/i.test(message)) return "inaccessible";
  if (/\b429\b|rate[ -]?limit|too many requests/i.test(message)) return "rate_limited";
  return "failed";
}

function normalizeArxivUri(value?: string | null) {
  const uri = normalizeHttpUri(value || "");
  return uri ? uri.replace(/^http:\/\/arxiv\.org/i, "https://arxiv.org") : null;
}

function normalizeHttpUri(value?: string | null) {
  const cleaned = cleanText(value || "");
  if (!cleaned) return null;
  return cleaned.replace(/^http:\/\//i, "https://");
}

function normalizeCatalogUrl(value: string) {
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withProtocol);
    url.protocol = "https:";
    return url.toString();
  } catch {
    throw new Error("Quality source URL must be a valid URL.");
  }
}

function isQualityAccessType(value: unknown): value is QualitySourceAccessType {
  return value === "public_api" || value === "crawlable_site" || value === "repository" || value === "reference";
}

function stripMarkup(value: string) {
  const decoded = cheerio.load(value, { xmlMode: false }).root().text();
  return cleanText(decoded.replace(/<[^>]+>/g, " "));
}

function cleanText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function errorMessage(value: unknown) {
  if (value instanceof Error) return cleanText(value.message);
  return cleanText(asString(value)) || "Unknown provider failure";
}

function firstString(value: unknown) {
  if (Array.isArray(value)) return cleanText(String(value.find((item) => item !== undefined && item !== null) || ""));
  return cleanText(asString(value));
}

function stringList(value: unknown) {
  if (Array.isArray(value)) return value.map((item) => cleanText(asString(item))).filter(Boolean);
  const single = cleanText(asString(value));
  return single ? [single] : [];
}

function yearFromIsoish(value: unknown) {
  const match = cleanText(asString(value)).match(/\b(18|19|20|21)\d{2}\b/);
  return match ? numberFromUnknown(match[0]) : undefined;
}

function authorNameFromNtrsAffiliation(affiliation: JsonRecord) {
  const meta = isRecord(affiliation.meta) ? affiliation.meta : {};
  const author = meta.author;
  if (isRecord(author)) return cleanText(asString(author.name));
  const authorText = cleanText(asString(author));
  const match = authorText.match(/name=([^}]+)}/);
  return cleanText(match?.[1] || authorText);
}

function asString(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function yearFromDateParts(value: unknown) {
  if (!isRecord(value)) return undefined;
  const dateParts = value["date-parts"];
  if (!Array.isArray(dateParts) || !Array.isArray(dateParts[0])) return undefined;
  return numberFromUnknown(dateParts[0][0]);
}

function numberFromUnknown(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

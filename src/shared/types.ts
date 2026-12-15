export type SourceKind =
  | "pdf" | "web" | "text" | "markdown" | "docx" | "epub" | "transcript" | "audio" | "image" | "note" | "csv" | "xlsx";
export type DepthMode =
  | "child" | "student" | "practitioner" | "expert" | "socratic" | "analogy" | "executive";
export type AutonomyLevel = "assistive" | "guided" | "autonomous" | "full";
export type ArtifactType =
  | "deep-research-report" | "summary" | "briefing" | "faq" | "report" | "study-guide" | "timeline" | "comparison" | "glossary" | "mind-map" | "claim-evidence-tree" | "flashcards" | "quiz" | "audio-overview" | "audio-script" | "canvas" | "data-table";
export type MarkupType = "note" | "highlight" | "markup";
export type TrustLabel =
  | "primary_source" | "user_note" | "derived_summary" | "web_secondary" | "model_inference" | "unverified_claim";
export type SupportStatus =
  | "supported" | "weak" | "unsupported" | "conflicting" | "needs_verification";
export type GraphNodeKind =
  | "workspace" | "project" | "source" | "document" | "section" | "passage" | "selection" | "note" | "concept" | "entity" | "claim" | "hypothesis" | "artifact" | "task";
export type GraphEdgeKind =
  | "semantic_similarity" | "citation" | "contradiction" | "elaboration" | "prerequisite" | "example_of" | "appears_in" | "mentioned_with" | "created_from" | "supports" | "refutes" | "related";
export type EgressMode = "local_only" | "allow_configured_providers";

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  defaultDepth: DepthMode;
  autonomyLevel: AutonomyLevel;
  egressMode: EgressMode;
  archived?: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Source {
  id: string;
  projectId: string;
  kind: SourceKind;
  title: string;
  uri: string | null;
  canonicalUrl: string | null;
  hash: string;
  trustLabel: TrustLabel;
  status: "queued" | "ingesting" | "ready" | "failed";
  summary: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRecord {
  id: string;
  projectId: string;
  sourceId: string;
  title: string;
  kind: SourceKind;
  extractionMethod: string;
  wordCount: number;
  qualityScore: number;
  rawPath: string | null;
  contentSha256?: string | null;
  createdAt: string;
}

export interface Passage {
  id: string;
  projectId: string;
  sourceId: string;
  documentId: string;
  sectionId: string | null;
  ordinal: number;
  heading: string | null;
  content: string;
  charStart: number;
  charEnd: number;
  tokenEstimate: number;
  embeddingJson?: number[];
  embeddingModel?: string | null;
  embeddingProvider?: string | null;
}

export interface SelectionRecord {
  id: string;
  projectId: string;
  sourceId: string | null;
  documentId: string;
  passageId: string | null;
  selectedText: string;
  contextBefore: string;
  contextAfter: string;
  charStart: number | null;
  charEnd: number | null;
  pageNumber: number | null;
  anchorJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface Artifact {
  id: string;
  projectId: string;
  type: ArtifactType;
  title: string;
  content: string;
  currentVersion: number;
  metadataJson: Record<string, unknown>;
  trustSummaryJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ArtifactVersion {
  id: string;
  projectId: string;
  artifactId: string;
  versionNumber: number;
  content: string;
  promptJson: Record<string, unknown>;
  providerJson: Record<string, unknown>;
  sourceCoverageJson: Record<string, unknown>;
  createdAt: string;
}

export interface ClaimRecord {
  id: string;
  projectId: string;
  artifactId: string | null;
  sourceId: string | null;
  claimText: string;
  supportStatus: SupportStatus;
  trustLabel: TrustLabel;
  confidence: number;
  metadataJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface CitationRecord {
  id: string;
  projectId: string;
  claimId: string | null;
  sourceId: string;
  passageId: string | null;
  selectionId: string | null;
  artifactId: string | null;
  citationText: string;
  metadataJson: Record<string, unknown>;
  createdAt: string;
}

export interface NoteRecord {
  id: string;
  projectId: string;
  selectionId: string | null;
  title: string;
  content: string;
  body: string;
  format: string;
  metadataJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface MarkupRecord {
  id: string;
  projectId: string;
  targetKind: string;
  targetId: string | null;
  markupType: MarkupType;
  selectedText: string | null;
  body: string;
  color: string;
  anchorJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRecord {
  id: string;
  projectId: string;
  title: string;
  status: "open" | "done" | "blocked";
  sourceRefJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogRecord {
  id: string;
  projectId: string;
  eventType: string;
  message: string;
  refKind: string | null;
  refId: string | null;
  payloadJson: Record<string, unknown>;
  createdAt: string;
}

export interface LocateResult {
  provider: string;
  uri: string | null;
  url: string | null;
  canonicalUrl: string | null;
  title: string;
  snippet: string;
  description?: string;
  sourceType: LocateSourceType;
  confidence: number;
  recommendedHandler: LocateRecommendedHandler;
  recommendedHandlerReason?: string;
  securityTags: string[];
  riskTags: string[];
  fetchCandidate?: boolean;
  accessPerformed?: boolean;
  localRefs?: {
    sourceId?: string;
    documentId?: string;
    passageId?: string;
  };
  locatorHints: {
    sourceName?: string;
    dedupeKey?: string;
    trustLabel?: TrustLabel;
    kind?: SourceKind;
    redundancyCount: number;
    supportingRepeats: Array<{ title: string; uri: string | null; sourceId: string }>;
    canUseWorkbenchIngest: boolean;
    providerClass: LocatorProviderClass;
    policyReason: string;
    plannedStrategy: string;
    duplicateProviders?: string[];
    fetchCandidate?: boolean;
    accessPerformed?: boolean;
    securityGateReason?: string | null;
    [key: string]: unknown;
  };
  metadata: Record<string, unknown>;
}

export type LocatorProviderClass =
  | "web_search" | "academic_catalog" | "academic_metadata" | "code_repository_index" | "package_catalog" | "known_issue_catalog" | "archive_shadow" | "certificate_catalog" | "public_host_metadata" | "url_observation_index" | "knowledge_graph" | "exposure_metadata" | "reputation_metadata" | "public_snippet_index" | "watchlist_delta" | "blockchain_explorer" | "image_index" | "archive_catalog" | "low_visibility_index" | "infrastructure_history" | "local_index" | "public_records" | "manual_fallback";

export type LocateSourceType =
  | "web_page" | "pdf" | "advisory" | "code_repository" | "package_registry" | "documentation" | "archive" | "media" | "download" | "local_passage" | "local_source" | "unknown";

export type LocateRecommendedHandler = "local_ingest" | "omni_dl" | "manual_review" | "locator_only";

export interface LocatorProviderMetadata {
  id: string;
  name?: string;
  label: string;
  description: string;
  providerClass: LocatorProviderClass;
  implemented: boolean;
  defaultEnabled: boolean;
  authType: "none" | "api_key" | "account_required";
  docsUrl?: string;
  costHint?: "free" | "free_tier" | "paid";
  dataSensitivity?: "low" | "medium" | "high" | "critical";
  defaultResultSensitivity: "normal" | "metadata_only" | "manual_review";
  defaultHandler?: LocateRecommendedHandler;
  requiresManualSetup?: boolean;
  verificationStatus?: "verified" | "partial" | "planned" | "untested";
  implementationStatus?: "implemented" | "partial" | "planned";
  notes?: string;
  allowedHandlers?: string[];
}

export interface LocatorQueryVariant {
  strategyId: string;
  providerClass: LocatorProviderClass;
  query: string;
  reason: string;
  expectedSourceTypes?: LocateSourceType[];
  sensitivity?: "normal" | "metadata_only" | "manual_review";
  scope?: Record<string, unknown>;
}

export interface LocatorPlannerInput {
  projectId: string;
  query: string;
  mode: LocateMode;
  intent: LocateIntent;
  sourceMode: "all" | "web" | "academic";
  includeExternal: boolean;
  includeLocal: boolean;
  providerClasses?: LocatorProviderClass[];
  authorizedScope?: LocateAuthorizedScope;
}

export interface LocatorQueryPlan {
  originalQuery: string;
  variants: LocatorQueryVariant[];
  omittedProviderClasses: Array<{ providerClass: LocatorProviderClass; reason: string }>;
}

export interface LocatorWatchlist {
  id: string;
  projectId: string;
  name: string;
  query: string;
  mode: LocateMode;
  intent: LocateIntent;
  sourceMode: string;
  providerClasses: LocatorProviderClass[];
  sourceIds: string[];
  authorizedScope: Record<string, unknown>;
  enabled: boolean;
  intervalMinutes: number;
  standingEgressApproval: boolean;
  autoIngest: boolean;
  lastRunAt: string | null;
  lastRunId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocatorWatchlistIngestOutcome {
  url: string;
  title: string;
  status: "ingested" | "failed";
  sourceId?: string;
  error?: string;
}

export interface LocatorWatchlistEvent {
  id: string;
  watchlistId: string;
  runId: string;
  eventType: "new_result" | "updated_result" | "removed_result";
  resultKey: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface LocatorWatchlistRunSummary {
  watchlistId: string;
  runId: string;
  totalResults: number;
  newResults: number;
  updatedResults: number;
  events: LocatorWatchlistEvent[];
  /** True when external discovery ran; false when policy or missing approval kept the run local. */
  externalSearched: boolean;
  warnings: string[];
  ingested: LocatorWatchlistIngestOutcome[];
  graph?: { nodeCount: number; edgeCount: number };
}

export type LocateMode = "general" | "omni_locator" | "provider_specific" | "academic" | "code" | "public_records" | "vulnerability" | "packages" | "blockchain" | "images" | "archives" | "infrastructure" | "web" | "all" | "security_research";
export type LocateIntent = "general" | "asset_discovery" | "documentation_lookup" | "download_locator" | "code_reference" | "package_reference" | "vulnerability_research" | "security_research";

export interface ChatMessageRecord {
  id: string;
  projectId: string;
  role: "user" | "assistant" | "system";
  content: string;
  grounding: GroundingReport;
  sourceIds: string[];
  createdAt: string;
}

export interface RetrievalAuditRecord {
  id: string;
  projectId: string;
  query: string;
  reason: string;
  retrievalConfig: RetrievalConfig;
  retrievedPassages: Array<{ passageId: string; score: number; reason: string }>;
  provider?: Record<string, unknown>;
  sourceScope?: Record<string, unknown>;
  createdAt: string;
}

export interface SearchResult {
  passageId: string;
  documentId: string;
  sourceId: string;
  title: string;
  content: string;
  score: number;
  reason: "lexical" | "vector" | "graph" | "hybrid";
  sourceQuality?: {
    trustLabel: TrustLabel;
    publicationStage: string;
    evidenceClass: string;
    studyDesign: string;
    retractionStatus: string;
    riskOfBias: string;
    usability: string;
    retrievalWeight: number;
    warnings: string[];
  };
}

export interface RetrievalConfig {
  maxPassages: number;
  lexicalWeight: number;
  vectorWeight: number;
  recencyWeight: number;
  qualityWeight: number;
  /** Drop hybrid results scoring below this threshold (0–1 scale after weighting). */
  minScore: number;
  /** When set, hybrid search only considers passages from these source IDs. */
  sourceScope: { sourceIds?: string[] };
  requireCitations?: boolean;
  embeddingModel: string | null;
  embeddingProvider: string | null;
}

export interface GroundingReport {
  isGrounded: boolean;
  totalCitations: number;
  invalidCitations: number[];
  unsupportedClaims: Array<{
    claim: string;
    citationIndex: number;
    reason?: "contradiction" | "insufficient-overlap" | "semantic-contradiction" | "semantic-insufficient" | "verifier-unavailable";
  }>;
  score: number;
  warnings?: string[];
}

export interface ProjectSnapshot {
  project: Project;
  sources: Source[];
  documents: DocumentRecord[];
  selections: SelectionRecord[];
  artifacts: Artifact[];
  claims: ClaimRecord[];
  citations: CitationRecord[];
  notes: NoteRecord[];
  markups: MarkupRecord[];
  tasks: TaskRecord[];
  agentRuns: AgentRunBundle[];
  pluginInstalls: PluginInstallRecord[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
}

export interface ProjectBundle {
  bundleVersion: number;
  appVersion: string;
  schemaVersion: number;
  project: Project;
  sources: Source[];
  documents: DocumentRecord[];
  passages: Passage[];
  selections: SelectionRecord[];
  artifacts: Artifact[];
  artifactVersions: ArtifactVersion[];
  claims: ClaimRecord[];
  citations: CitationRecord[];
  notes: NoteRecord[];
  markups: MarkupRecord[];
  tasks: TaskRecord[];
  agentRuns: AgentRunBundle[];
  pluginInstalls: PluginInstallRecord[];
  activity: ActivityLogRecord[];
  chatMessages: ChatMessageRecord[];
  providerSettings: ProviderCapabilitySetting[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
}

export interface AgentRun {
  id: string;
  projectId: string;
  goal: string;
  autonomyLevel: AutonomyLevel;
  status: "queued" | "running" | "paused" | "completed" | "stopped" | "failed";
  budgetJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AgentStep {
  id: string;
  runId: string;
  role: "scout" | "structurer" | "skeptic" | "synthesizer" | "explainer" | "visualizer";
  status: "queued" | "running" | "waiting_approval" | "completed" | "failed" | "skipped";
  inputJson: Record<string, unknown>;
  outputJson: Record<string, unknown>;
  createdAt: string;
  completedAt: string | null;
}

export interface AgentRunBundle {
  run: AgentRun;
  steps: AgentStep[];
}

export interface PluginInstallRecord {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  permissions: string[];
  capabilities: string[];
  manifest: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderCapabilitySetting {
  id: string;
  providerId: string;
  capabilityId: string;
  enabled: boolean;
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface EngineCapabilityRegistry {
  registryVersion: number;
  capabilities: any[];
  locatorModes: string[];
}

export interface LocateResponse {
  runId?: string;
  results: LocateResult[];
  warnings: string[];
  diagnostics: {
    intent: string;
    privacy: string;
    providerClasses: LocatorProviderClass[];
    queryPlan?: LocatorQueryPlan;
    providerClassCoverage?: Array<{ providerClass: LocatorProviderClass; status: string; resultCount: number; reason?: string }>;
    policyNotes?: string[];
    researchGaps?: string[];
    external?: {
      providerCount: number;
      successCount: number;
      failureCount: number;
      providers: Array<{ providerId: string; ok: boolean; resultCount: number; status?: string; error?: string }>;
    };
  };
}

export interface SourceAuditPayload {
  source: Source;
  document: DocumentRecord | null;
  stats: {
    wordCount: number;
    passageCount: number;
    selectionCount: number;
    qualityScore: number;
    qualityBand: string;
    warningCount: number;
    warnings: string[];
  };
  recentEvents: ActivityLogRecord[];
}

export interface GraphNode {
  id: string;
  projectId: string;
  kind: string;
  label: string;
  refId: string | null;
  confidence: number;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface GraphEdge {
  id: string;
  projectId: string;
  sourceNodeId: string;
  targetNodeId: string;
  kind: string;
  weight: number;
  evidenceJson: Record<string, unknown>;
  createdAt: string;
}

export interface ProviderTestResult {
  ok: boolean;
  error?: string;
  message?: string;
  details?: Record<string, unknown>;
}

export interface DiscoveryResult {
  title: string;
  uri: string | null;
  description: string;
  kind: SourceKind;
  trustLabel: TrustLabel;
  content?: string;
  sourceId: string;
  sourceName?: string;
  /** Stable biomedical record identity when an academic adapter supplies it. */
  pmid?: string;
  /** Original provider-local metadata score; registry score is normalized separately. */
  providerScore?: number;
  /** Metadata-query provenance for bounded academic adapters. */
  queryProvenance?: {
    providerId: string;
    endpoint: string;
    query: string;
    pageCount: number;
    cursorsVisited: string[];
    resultBudget: number;
    metadataOnly: true;
  };
  dedupeKey?: string;
  score: number;
  redundancyCount?: number;
  supportingRepeats?: Array<{ title: string; uri: string | null; sourceId: string }>;
  locatorHints?: {
    strategyId: string;
    providerClass: LocatorProviderClass;
    query: string;
  };
}
export type DiscoverResult = DiscoveryResult;

export interface ExplanationVariant {
  id: string;
  projectId: string;
  selectionId: string | null;
  depthMode: DepthMode;
  content: string;
  modelProvider: string;
  modelName: string;
  sourceCoverageJson: Record<string, unknown>;
  createdAt: string;
}

export interface DocumentPayload {
  document: DocumentRecord;
  source: Source | null;
  passages: Passage[];
}

export interface EgressControl {
  approved: boolean;
  redaction: "none" | "mask_sensitive";
}

export interface LocateAuthorizedScope {
  domains?: string[];
  organizations?: string[];
  products?: string[];
  repoOwners?: string[];
  packageNames?: string[];
  notes?: string;
  [key: string]: unknown;
}

export interface LocateRequest {
  projectId: string;
  query: string;
  mode?: LocateMode;
  intent?: LocateIntent;
  sourceMode?: "all" | "web" | "academic";
  maxResults?: number;
  interactive?: boolean;
  includeExternal?: boolean;
  includeLocal?: boolean;
  sourceIds?: string[];
  providerClasses?: LocatorProviderClass[];
  privacy?: {
    allowPeopleSearch?: boolean;
    allowImageFaceSearch?: boolean;
    allowSocialProfileSearch?: boolean;
  };
  authorizedScope?: LocateAuthorizedScope;
}

export interface SourceCoverageVisualSpec {
  specVersion: 1;
  visualType: "source_coverage_map";
  renderer: "rcc.sourceCoverageMap.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: any[];
  edges: any[];
  annotations: any[];
  data: any;
}

export interface ConceptMapVisualSpec {
  specVersion: 1;
  visualType: "concept_map";
  renderer: "rcc.conceptMap.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: any[];
  edges: any[];
  annotations: any[];
  data: any;
}

export interface ClaimEvidenceMatrixVisualSpec {
  specVersion: 1;
  visualType: "claim_evidence_matrix";
  renderer: "rcc.claimEvidenceMatrix.v1";
  title: string;
  claimRefs: string[];
  sourceRefs: string[];
  passageRefs: string[];
  nodes: any[];
  edges: any[];
  annotations: any[];
  data: any;
}

export interface LearningPathVisualSpec {
  specVersion: 1;
  visualType: "learning_path";
  renderer: "rcc.learningPath.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: any[];
  edges: any[];
  annotations: any[];
  data: any;
}

export interface SourceComparisonVisualSpec {
  specVersion: 1;
  visualType: "source_comparison_table";
  renderer: "rcc.sourceComparisonTable.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: any[];
  edges: any[];
  annotations: any[];
  data: any;
}

export interface SourceTimelineVisualSpec {
  specVersion: 1;
  visualType: "source_timeline";
  renderer: "rcc.sourceTimeline.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: any[];
  edges: any[];
  annotations: any[];
  data: any;
}

export interface VisualSpecDefinition {
  visualType: string;
  renderer: string;
  label: string;
  intents: string[];
}

export type SourceCoverageVisualSpecPayload = SourceCoverageVisualSpec;
export type ConceptMapVisualSpecPayload = ConceptMapVisualSpec;
export type ClaimEvidenceMatrixVisualSpecPayload = ClaimEvidenceMatrixVisualSpec;
export type LearningPathVisualSpecPayload = LearningPathVisualSpec;
export type SourceComparisonVisualSpecPayload = SourceComparisonVisualSpec;
export type SourceTimelineVisualSpecPayload = SourceTimelineVisualSpec;
export type VisualSpecDefinitionsPayload = { registryVersion: number; visualSpecs: VisualSpecDefinition[] };

export interface DiscoveryProviderDiagnostic {
  sourceId: string;
  sourceName: string;
  status: "succeeded" | "failed" | "empty" | "inaccessible" | "rate_limited";
  resultCount: number;
  error?: string;
}

export interface DiscoveryDiagnostics {
  providers: DiscoveryProviderDiagnostic[];
  coverageGaps: any[];
  redundantRecordCount: number;
  uniqueProviderCount: number;
  selectedProviderCount: number;
}

export interface CognitionProviderStatus {
  id: string;
  name: string;
  egress: boolean;
  configured: boolean;
  active: boolean;
  status: "unknown" | "operational" | "degraded";
  consecutiveFailures: number;
  lastError?: string;
  lastFailureAt?: string;
  lastSuccessAt?: string;
}

export interface ProviderStatus {
  providerStatusVersion: number;
  cognition?: { activeProviderId: string; providers: CognitionProviderStatus[] };
  gemini: { configured: boolean; capabilities: string[] };
  elevenLabs: { configured: boolean; capabilities: string[]; model: string; voicesConfigured: boolean };
  tavily: { configured: boolean; capabilities: string[] };
  exa?: { configured: boolean; capabilities: string[] };
  localFallback: { configured: boolean; capabilities: string[] };
}

export type ConciergeIntent = "explain" | "research" | "compare" | "navigate";

export interface ConciergeStep {
  kind: "classify" | "retrieve" | "research" | "synthesize" | "navigate";
  label: string;
  status: "ok" | "failed" | "skipped";
  detail?: string;
}

export interface CoverageTier {
  name: "local" | "academic" | "web" | "omnidl";
  searched: boolean;
  hits: number;
  note?: string;
}

export interface CoverageReport {
  tiers: CoverageTier[];
  notAttempted: string[];
}

export interface ConciergeDescend {
  surface: string;
  label: string;
  scope?: Record<string, unknown>;
}

export interface ConciergeTurn {
  id: string;
  intent: ConciergeIntent;
  input: string;
  /** Grounded markdown with [S#] citations, or null for navigate/refusal turns. */
  answerMarkdown: string | null;
  refusal?: { reason: string; suggestions: string[] };
  grounding: GroundingReport | null;
  provider: string;
  /** Concrete model chosen by automatic routing, when one produced the answer. */
  model?: string;
  steps: ConciergeStep[];
  coverage: CoverageReport;
  descend: ConciergeDescend[];
  related?: SearchResult[];
  /** Question-only public discovery. Never contains passages from the local project. */
  webResearch?: ConciergeWebResearch;
  outline?: AutoResearchOutline;
  outlineCoverage?: Record<string, number>;
  insightReportId?: string;
  escalation?: { prompt: string; topic: string };
  researchLineId?: string;
  epistemicObjectId?: string;
  lineDelta?: {
    eventsLogged: number;
    pinsAdded: number;
    nodesAdded: number;
  };
  createdAt: string;
}

export interface ConciergeWebResearch {
  status: "sources_found" | "no_online_sources" | "unavailable";
  searchedAt: string;
  querySubmitted: string;
  results: Array<{
    title: string;
    url: string | null;
    snippet: string;
    trustLabel: TrustLabel;
    source: string;
    score: number;
    publishedAt: string | null;
  }>;
  /** Synthesized from public results only; never from project passages. */
  synthesis?: {
    text: string;
    provider: string;
    model: string;
    grounding: GroundingReport;
  };
  /** Compares private project passages to public web evidence using local inference only. */
  localComparison?: {
    status: "proposal" | "unavailable";
    model?: string;
    text?: string;
  };
}

export interface QualitySourceCatalogPayload {
  registryVersion: number;
  sources: QualitySourceCatalogEntry[];
  excludedSources: any[];
}

export interface QualitySourceCatalogEntry {
  id: string;
  name: string;
  url: string;
  category: string;
  accessType: string;
  notes: string;
  queryStatus: string;
  queryStrategy: string;
  source: "built_in" | "user";
  enabled: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RawAgentStep {
  id: string;
  runId: string;
  role: string;
  status: string;
  inputJson: Record<string, unknown>;
  outputJson: Record<string, unknown>;
  createdAt: string;
  completedAt: string | null;
}

export interface DiscoveryProviderStatus {
  sourceId: string;
  sourceName: string;
  status: string;
  resultCount: number;
}

export interface ObsidianNoteInput {
  id: string;
  projectId: string;
  selectionId: string | null;
  title: string;
  content: string;
  contentSnippet?: string;
  body: string;
  format: string;
  metadataJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}


export type ChatStyle = "default" | "learning-guide" | "analyst" | "custom" | "podcast" | "study-guide";
export type ResponseLength = "default" | "shorter" | "longer" | "concise" | "comprehensive";

export type AutoResearchPreset = "quick" | "medium" | "full";

export interface AutoResearchLibraryHit {
  projectId: string;
  passageId: string;
  sourceId: string;
  title: string;
  score: number;
}

export interface AutoResearchCoverageDetail {
  score: number;
  hits: AutoResearchLibraryHit[];
  workspaceProjects: number;
}

export interface AutoResearchOutlineNode {
  id: string;
  label: string;
  category: "core" | "context" | "subtopic" | "media" | "market" | "evidence" | "custom";
  rationale: string;
  suggestedDepth: number;
  note?: string;
  order?: number;
}

export interface AutoResearchOutline {
  topic: string;
  preset: AutoResearchPreset;
  generatedAt: string;
  nodes: AutoResearchOutlineNode[];
}

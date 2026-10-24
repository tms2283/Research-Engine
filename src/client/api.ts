import type {
  AgentRun,
  AgentStep,
  AgentRunBundle,
  Artifact,
  ArtifactType,
  ArtifactVersion,
  AutonomyLevel,
  CitationRecord,
  ClaimRecord,
  DepthMode,
  DocumentRecord,
  GraphEdge,
  GraphNode,
  MarkupRecord,
  NoteRecord,
  Passage,
  Project,
  ProjectBundle,
  ProjectSnapshot,
  SearchResult,
  SelectionRecord,
  Source,
  SourceKind,
  TaskRecord,
  ProviderCapabilitySetting,
  TrustLabel,
  SupportStatus,
  LocateMode,
  LocateIntent,
  LocateResult,
  LocateResponse,
  LocateSourceType,
  LocatorProviderClass,
  LocatorQueryPlan,
  LocatorQueryVariant,
  LocatorProviderMetadata,
  LocatorWatchlist,
  LocatorWatchlistEvent,
  LocatorWatchlistRunSummary,
  ProviderTestResult,
  SourceCoverageVisualSpecPayload,
  ConceptMapVisualSpecPayload,
  ClaimEvidenceMatrixVisualSpecPayload,
  LearningPathVisualSpecPayload,
  SourceComparisonVisualSpecPayload,
  SourceTimelineVisualSpecPayload,
  VisualSpecDefinition,
  DiscoveryResult,
  DiscoveryDiagnostics,
  DocumentPayload,
  ProviderStatus,
  QualitySourceCatalogPayload,
  RawAgentStep,
  VisualSpecDefinitionsPayload,
  DiscoveryProviderStatus,
  ObsidianNoteInput,
  SourceAuditPayload,
  PluginInstallRecord,
  RetrievalConfig,
  RetrievalAuditRecord,
  ConciergeTurn,
  ConciergeWebResearch
} from "../shared/types";
import type { InstrumentReading } from "../shared/instrument";

const API_BASE = "/api";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...options.headers
    }
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: "Unknown error" }));
    const message = typeof error?.error === "object" && error.error?.message
      ? error.error.message
      : (error.message || res.statusText);
    throw new Error(message);
  }
  return res.json();
}

const jsonBody = (data: any) => ({ body: JSON.stringify(data) });

export interface InsightReportPayload {
  id: string;
  projectId: string;
  prompt: string;
  mode: "standard" | "serendipity" | "breakthrough";
  frameworks: string[];
  connections: Array<{ fromRef: string; toRef: string; bridge: string; novelty: string }>;
  tensions: Array<{ claimA: string; claimB: string; refs: string[] }>;
  hypotheses: Array<{ statement: string; supportingRefs: string[]; falsificationTest?: string; novelty: string }>;
  synthesisMarkdown: string;
  groundingScore: number;
  groundingWarnings: string[];
  groundingDetails?: {
    totalCitations: number;
    invalidCitations: number[];
    unsupportedClaims: Array<{ claim: string; citationIndex: number }>;
  };
  passages: SearchResult[];
  createdAt: string;
}

export type VerificationRungPayload = "V0" | "V1" | "V2" | "V3" | "V4";

export interface BreakthroughEpistemicEnvelopePayload {
  schemaVersion: 1;
  status: "research_candidate";
  primaryRung: "V1" | "V4";
  statusLabel: string;
  rationale: string;
  rungRollup: Record<VerificationRungPayload, number>;
  hypothesisAssessments: Array<{
    index: number;
    rung: "V1" | "V4";
    status: "testable" | "interpretive" | "speculative";
    rationale: string;
    evidenceRefs: string[];
    hasFalsificationTest: boolean;
  }>;
  coverage: {
    hypothesisCount: number;
    evidenceLinkedHypotheses: number;
    falsifiableHypotheses: number;
    evidenceCoverage: number;
    falsificationCoverage: number;
  };
  independentReview: {
    status: "not_run";
    note: string;
  };
  executionReceipt: {
    methodRunId: string;
    createdAt: string;
    methodCount: number;
    passageCount: number;
    sourceCount: number;
    structuralTargetCount: number;
    graphMaterialization: "complete" | "skipped" | "failed";
    externalEgress: "approved" | "not_approved";
    redaction: "none" | "mask_sensitive" | "not_applicable";
  };
  verificationDebt: string[];
  confidenceNote: string;
}

export interface MethodRunPayload {
  id: string;
  projectId: string;
  methods: string[];
  inputs: Record<string, unknown>;
  outputs: {
    creativeInsightId?: string;
    adversarialInsightId?: string;
    hypothesisCount?: number;
    gapCount?: number;
    groundingScore?: number;
    graphMaterialization?: "complete" | "skipped" | "failed";
    epistemicEnvelope?: BreakthroughEpistemicEnvelopePayload;
    [key: string]: unknown;
  };
  passageIds: string[];
  insightReportId: string | null;
  createdAt: string;
}

export interface EpistemicObjectPayload {
  id: string;
  projectId: string;
  researchLineId: string | null;
  title: string;
  thesisText: string;
  claimVersionId: string;
  rung: "V0" | "V1" | "V2" | "V3" | "V4";
  status: "speculative" | "testable" | "surviving" | "refuted";
  falsifiers: string[];
  methodRunId: string | null;
  insightReportId: string | null;
  displayLabel: "Claim";
  createdAt: string;
  updatedAt: string;
}

export interface ForecastShadowPayload {
  id: string;
  projectId: string;
  claimId: string;
  claimVersionId: string;
  statement: string;
  probability: number;
  resolverUri: string;
  resolvesAt: string;
  resolutionRule: string;
  status: "open" | "resolved" | "void";
  brierScore: number | null;
  logScore: number | null;
  resolution: { outcome: boolean; sourceUri: string; resolvedAt: string } | null;
  void: { reason: string; evidenceUri: string; voidedAt: string } | null;
  createdAt: string;
}

export interface ForecastCalibrationPayload {
  projectId: string;
  binCount: number;
  counts: { total: number; open: number; resolved: number; void: number };
  metrics: {
    meanProbability: number | null;
    observedFrequency: number | null;
    meanBrierScore: number | null;
    meanLogScore: number | null;
    expectedCalibrationError: number | null;
  };
  bins: Array<{
    index: number;
    lowerBound: number;
    upperBound: number;
    count: number;
    meanProbability: number | null;
    observedFrequency: number | null;
    absoluteCalibrationError: number | null;
  }>;
}

export interface BreakthroughReportPayload {
  id: string;
  projectId: string;
  prompt: string;
  methodRunId: string;
  epistemicObjectId?: string;
  methods: string[];
  structuralTargets: Array<{
    labelA: string;
    labelB: string;
    communityA: number;
    communityB: number;
    bridgeScore: number;
    rationale: string;
  }>;
  topologySummary: {
    nodeCount: number;
    edgeCount: number;
    communityCount: number;
    gapCount: number;
    topicalDiversity: number;
  };
  hypotheses: InsightReportPayload["hypotheses"];
  connections: InsightReportPayload["connections"];
  tensions: InsightReportPayload["tensions"];
  synthesisMarkdown: string;
  adversarialMarkdown: string;
  falsification: string[];
  survivingClaims: string[];
  methodProvenance: Array<{ methodId: string; role: string; insightReportId: string }>;
  groundingScore: number;
  groundingWarnings: string[];
  passages: SearchResult[];
  creativeInsightId: string;
  adversarialInsightId: string;
  epistemicEnvelope: BreakthroughEpistemicEnvelopePayload;
  createdAt: string;
}

export interface SerendipityGraphVisualSpecPayload {
  specVersion: number;
  visualType: string;
  projectId: string;
  insightReportId: string | null;
  data: {
    mode: string;
    prompt: string;
    pairCount: number;
    pairs: Array<{
      fromId: string;
      toId: string;
      fromLabel: string;
      toLabel: string;
      semanticDistance: number;
      bridge?: string;
      novelty?: string;
    }>;
  };
  nodes: Array<{ id: string; label: string; sourceRef?: string; citationHandle?: string; metadata?: Record<string, unknown> }>;
  edges: Array<{ source: string; target: string; weight: number; label?: string }>;
  annotations: Array<{ label: string; detail: string }>;
}

export interface ObscureAcademicDiscoveryPayload {
  tier: string;
  tierLabel: string;
  query: string;
  results: Array<{
    title: string;
    uri: string | null;
    description: string;
    sourceId: string;
    sourceName?: string;
    obscureScore: number;
    obscureTier: string;
    obscureSignals: string[];
  }>;
  diagnostics: Record<string, unknown>;
  tiers?: Array<{ id: string; label: string; description: string }>;
}

export interface GraphQueryPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: {
    nodeCount: number;
    edgeCount: number;
    kindCounts: Record<string, number>;
    edgeKindCounts: Record<string, number>;
    viewMode: string;
  };
  clusters?: Array<{ sourceId: string; label: string; childNodeIds: string[] }>;
  sankey?: { stages: Array<{ id: string; label: string; kind: string }>; links: Array<{ source: string; target: string; value: number; kind: string }>; nodeLabels: Record<string, string> };
  argumentMap?: { arguments: Array<Record<string, unknown>>; toulminLegend: string[] };
  constellation?: { bridgeCount: number };
}

export interface AutoResearchOutlineNodePayload {
  id: string;
  label: string;
  category: "core" | "context" | "subtopic" | "media" | "market" | "evidence" | "custom";
  rationale: string;
  suggestedDepth: number;
  note?: string;
  order?: number;
}

export interface AutoResearchCoverageDetailPayload {
  score: number;
  hits: Array<{ projectId: string; passageId: string; sourceId: string; title: string; score: number }>;
  workspaceProjects: number;
}

export interface AutoResearchOutlinePayload {
  topic: string;
  preset: "quick" | "medium" | "full";
  generatedAt: string;
  nodes: AutoResearchOutlineNodePayload[];
}

export const api = {
  // Projects
  listProjects: () => request<{ projects: Project[] }>("/projects"),
  getProject: (id: string) => request<ProjectSnapshot>(`/projects/${id}`),
  createProject: (payload: any) =>
    request<{ project: Project }>("/projects", { method: "POST", ...jsonBody(payload) }),
  createDemoProject: () => request<{ project: Project; sourceCount: number; reused?: boolean }>("/projects/demo", { method: "POST" }),
  updateProject: (id: string, patch: Partial<Project> & { archived?: boolean }) =>
    request<{ project: Project }>(`/projects/${id}`, { method: "PATCH", ...jsonBody(patch) }),
  deleteProject: (id: string) => request<{ success: boolean; deleted: boolean }>(`/projects/${id}`, { method: "DELETE" }),
  importProject: (bundle: ProjectBundle) =>
    request<{ project: Project; importSummary?: any }>("/projects/import", { method: "POST", ...jsonBody(bundle) }),
  exportProject: (id: string) => request<ProjectBundle>(`/projects/${id}/export`),

  // Sources
  listSources: (projectId: string) => request<{ sources: Source[] }>(`/projects/${projectId}/sources`),
  getSource: (sourceId: string) => request<Source>(`/sources/${sourceId}`),
  addSource: (projectId: string, payload: { kind: SourceKind; title: string; uri?: string; content?: string; metadata?: any }) =>
    request<{ source: Source }>(`/projects/${projectId}/sources`, { method: "POST", ...jsonBody(payload) }),
  updateSource: (sourceId: string, patch: Partial<Source>) =>
    request<{ source: Source }>(`/sources/${sourceId}`, { method: "PATCH", ...jsonBody(patch) }),
  deleteSource: (projectId: string, sourceId: string) =>
    request<{ success: boolean; deleted: boolean }>(`/projects/${projectId}/sources/${sourceId}`, { method: "DELETE" }),
  ingestSource: (payload: any) =>
    request<{ document: DocumentRecord; source: Source }>(`/projects/${payload.projectId}/sources/ingest`, { method: "POST", ...jsonBody(payload) }),
  refreshSource: (sourceId: string, options: any) =>
    request<{ document: DocumentRecord }>(`/sources/${sourceId}/refresh`, { method: "POST", ...jsonBody(options) }),
  getSourceAudit: (sourceId: string) => request<SourceAuditPayload>(`/sources/${sourceId}/audit`),

  // Documents
  getDocument: (documentId: string) => request<DocumentPayload>(`/documents/${documentId}`),
  getPassage: (passageId: string) => request<{ passage: Passage }>(`/passages/${passageId}`),

  // Locator / Discovery
  discoverSources: (payload: {
    projectId: string;
    query: string;
    sourceMode?: string;
    maxResults?: number;
    sourceIds?: string[];
    perProviderLimit?: number;
    egress?: { approved: boolean; redaction: "none" | "mask_sensitive" };
  }) =>
    request<{ results: DiscoveryResult[]; diagnostics: DiscoveryDiagnostics }>("/discovery", { method: "POST", ...jsonBody(payload) }),
  locateSources: (payload: any) =>
    request<LocateResponse>(`/projects/${payload.projectId}/locate`, { method: "POST", ...jsonBody(payload) }),
  planLocatorQuery: (projectId: string, query: string) =>
    request<LocatorQueryPlan>(`/projects/${projectId}/locate/plan`, { method: "POST", ...jsonBody({ query }) }),
  listLocatorRuns: (projectId: string) => request<{ runs: any[] }>(`/projects/${projectId}/locator/runs`),
  listLocatorProviders: () => request<{ providers: LocatorProviderMetadata[] }>("/locator/providers"),
  testLocatorProvider: (providerId: string) => request<ProviderTestResult>(`/locator/providers/${providerId}/test`),
  listProviderSettings: (projectId: string) => request<ProviderCapabilitySetting[]>(`/projects/${projectId}/providers/settings`),
  upsertProviderSetting: (projectId: string, payload: any) =>
    request<{ id: string }>(`/projects/${projectId}/providers/settings`, { method: "POST", ...jsonBody(payload) }),
  testProvider: (payload: any) => request<ProviderTestResult>("/locator/providers/test", { method: "POST", ...jsonBody(payload) }),

  // Watchlists
  listWatchlists: (projectId: string) => request<{ watchlists: LocatorWatchlist[] }>(`/projects/${projectId}/watchlists`),
  createWatchlist: (projectId: string, watchlist: any) =>
    request<{ watchlist: LocatorWatchlist }>(`/projects/${projectId}/watchlists`, { method: "POST", ...jsonBody(watchlist) }),
  updateWatchlist: (projectId: string, id: string, patch: Partial<LocatorWatchlist>) =>
    request<{ watchlist: LocatorWatchlist }>(`/projects/${projectId}/watchlists/${id}`, { method: "PATCH", ...jsonBody(patch) }),
  deleteWatchlist: (projectId: string, id: string) =>
    request<{ success: boolean }>(`/projects/${projectId}/watchlists/${id}`, { method: "DELETE" }),
  runWatchlist: (projectId: string, id: string) =>
    request<LocatorWatchlistRunSummary>(`/projects/${projectId}/watchlists/${id}/run`, { method: "POST" }),

  // Quality Catalog
  listQualitySources: () => request<QualitySourceCatalogPayload>("/quality-catalog"),
  addQualitySource: (payload: {
    name: string;
    url: string;
    category?: string;
    accessType?: string;
    notes?: string;
    noManualSetupConfirmed: true;
  }) => request<{ id: string }>("/quality-catalog", { method: "POST", ...jsonBody(payload) }),

  // Learning / FSRS
  listDueFlashcards: (projectId: string) =>
    request<{ dueCount: number; cards: Array<{ id: string; front: string; back: string; scheduling: Record<string, unknown> }> }>(
      `/projects/${projectId}/learning/flashcards/due`
    ),
  getFlashcardSchedule: (projectId: string) =>
    request<{ totalCards: number; dueNow: number; dueTomorrow: number; nextDueAt: string | null }>(
      `/projects/${projectId}/learning/flashcards/schedule`
    ),
  importFlashcards: (projectId: string, payload: { artifactId?: string; cards?: Array<{ front: string; back: string }> }) =>
    request<{ imported: number; ids: string[] }>(`/projects/${projectId}/learning/flashcards/import`, { method: "POST", ...jsonBody(payload) }),
  reviewFlashcard: (cardId: string, rating: "again" | "hard" | "good" | "easy") =>
    request<{ id: string; front: string; back: string; scheduling: Record<string, unknown> }>(
      `/learning/flashcards/${cardId}/review`,
      { method: "POST", ...jsonBody({ rating }) }
    ),

  // Intelligence
  search: (projectId: string, query: string, limit?: number) =>
    request<{ results: SearchResult[] }>(`/projects/${projectId}/search`, { method: "POST", ...jsonBody({ query, limit }) }),
  ask: (payload: any) =>
    request<{ answer: string; grounding: any; messageId?: string; related?: SearchResult[] }>(`/projects/${payload.projectId}/ask`, { method: "POST", ...jsonBody(payload) }),
  concierge: (payload: {
    projectId: string;
    input: string;
    intentOverride?: "explain" | "research" | "compare" | "navigate";
    frameworkId?: string;
    depthMode?: DepthMode;
    researchLineId?: string;
    epistemicObjectId?: string;
    pinRelated?: boolean;
    egress?: { approved: boolean; redaction: "none" | "mask_sensitive" };
  }) => request<ConciergeTurn>(`/projects/${payload.projectId}/concierge`, { method: "POST", ...jsonBody(payload) }),
  agentCapabilities: () => request<{
    version: number;
    operatingContract: string;
    toolCount: number;
    cognition: { activeProviderId: string };
    acquisition: { ok: boolean; status: string; note: string };
    tools: Array<{ name: string; description: string; kind: string; requiresEgress: boolean; refusesUngrounded: boolean; path: string; method: string }>;
  }>("/agent/capabilities"),
  agentTools: () => request<{ version: number; tools: Array<{ name: string; inputSchema: Record<string, unknown> }> }>("/agent/tools"),
  agentContext: (projectId: string) => request<Record<string, unknown>>(`/projects/${projectId}/agent-context`),
  instrument: (projectId: string) => request<InstrumentReading>(`/projects/${projectId}/instrument`),
  verifyDraft: (payload: { projectId: string; draft: string; query?: string; clientOpId?: string }) =>
    request<{ verdict: "ship" | "revise" | "refuse"; reason: string; suggestions: string[] }>(
      `/projects/${payload.projectId}/verify-draft`,
      { method: "POST", ...jsonBody(payload) }
    ),
  listResearchLines: (projectId: string) =>
    request<{ lines: Array<{ id: string; title: string; goal: string; status: string; updatedAt: string; epistemicObjectId?: string | null }> }>(`/projects/${projectId}/research-lines`),
  createResearchLine: (payload: { projectId: string; title: string; goal?: string }) =>
    request<{ line: { id: string; title: string; goal: string; status: string; epistemicObjectId?: string | null } }>(`/projects/${payload.projectId}/research-lines`, {
      method: "POST",
      ...jsonBody(payload)
    }),
  getResearchLine: (lineId: string, view: "pins" | "outline" | "todos" | "gaps" | "log" | "compact" | "full" = "compact") =>
    request<Record<string, unknown>>(`/research-lines/${lineId}?view=${view}`),
  updateResearchLine: (lineId: string, payload: { title?: string; goal?: string; status?: string; epistemicObjectId?: string | null }) =>
    request<{ line: { id: string; epistemicObjectId?: string | null } }>(`/research-lines/${lineId}`, { method: "PATCH", ...jsonBody(payload) }),
  addResearchLineNode: (lineId: string, payload: { kind: string; content: string; status?: string; clientOpId?: string }) =>
    request<{ node: { id: string }; created: boolean }>(`/research-lines/${lineId}/nodes`, { method: "POST", ...jsonBody(payload) }),
  askSubscription: (payload: {
    projectId: string;
    lineId: string;
    author?: string;
    voice: "grok" | "claude" | "cursor";
    question: string;
    approved: true;
  }) => request<{
    voice: "grok" | "claude" | "cursor";
    lineId: string;
    leftMachine: boolean;
    reused: boolean;
    question: { id: string; author: string; method: string; claim: string; lineId: string | null };
    reply: { id: string; author: string; method: string; claim: string; body: string; lineId: string | null };
  }>(`/projects/${payload.projectId}/room/ask`, { method: "POST", ...jsonBody(payload) }),
  pinResearchLine: (lineId: string, payload: { refKind: string; refId: string; clientOpId?: string; pinnedBy?: string }) =>
    request<{ pin: { id: string; anchorHealth: string }; created: boolean }>(`/research-lines/${lineId}/pins`, { method: "POST", ...jsonBody(payload) }),
  listEpistemicObjects: (projectId: string) =>
    request<{ objects: EpistemicObjectPayload[] }>(`/projects/${projectId}/epistemic-objects`),
  getEpistemicObject: (eoId: string) => request<EpistemicObjectPayload>(`/epistemic-objects/${eoId}`),
  createEpistemicObject: (payload: {
    projectId: string;
    title: string;
    thesisText: string;
    methodRunId?: string;
    status?: "speculative" | "testable" | "surviving" | "refuted";
    falsifiers?: string[];
    researchLineId?: string;
  }) => request<EpistemicObjectPayload>(`/projects/${payload.projectId}/epistemic-objects`, { method: "POST", ...jsonBody(payload) }),
  proposeEpistemicTransition: (eoId: string, payload: Record<string, unknown>) =>
    request<{ accepted: boolean; reason: string; object: EpistemicObjectPayload }>(`/epistemic-objects/${eoId}/transitions`, {
      method: "POST",
      ...jsonBody(payload)
    }),
  getEpistemicTimeline: (eoId: string) =>
    request<{
      epistemicObjectId: string;
      events: Array<{
        id: string;
        kind: string;
        message: string;
        diff?: Record<string, { before: unknown; after: unknown }>;
        createdAt: string;
      }>;
    }>(`/epistemic-objects/${eoId}/timeline`),
  exportEpistemicObject: (eoId: string) =>
    request<{ contract: string; object: EpistemicObjectPayload; events: unknown[]; pins: unknown[] }>(
      `/epistemic-objects/${eoId}/export`
    ),
  getEpistemicAblation: (eoId: string) =>
    request<{
      methodRunId: string | null;
      methods: Array<{ id: string; role: string }>;
      claims: Array<{ text: string; dependsOn: string[]; survivesIfRemoved: Record<string, boolean> }>;
      note: string;
    }>(`/epistemic-objects/${eoId}/ablation`),
  importEpistemicObject: (projectId: string, bundle: unknown) =>
    request<EpistemicObjectPayload>(`/projects/${projectId}/epistemic-objects/import`, {
      method: "POST",
      ...jsonBody(bundle as Record<string, unknown>)
    }),
  closeStructuralGap: (payload: { projectId: string; labelA?: string; labelB?: string; researchLineId?: string }) =>
    request<Record<string, unknown>>(`/projects/${payload.projectId}/gap-close`, { method: "POST", ...jsonBody(payload) }),
  memoryExport: (projectId: string, limit = 100) =>
    request<{ contract: string; count: number; entries: unknown[] }>(`/projects/${projectId}/memory-export?limit=${limit}`),
  listAgentJobs: (projectId: string) => request<{ jobs: unknown[]; acquisition: unknown }>(`/projects/${projectId}/agent/jobs`),
  getAgentJob: (kind: string, id: string) => request<Record<string, unknown>>(`/agent/jobs/${kind}/${id}`),
  cancelAgentJob: (kind: string, id: string) =>
    request<Record<string, unknown>>(`/agent/jobs/${kind}/${id}/cancel`, { method: "POST", ...jsonBody({}) }),
  enqueueAcquisitionJob: (payload: { projectId: string; url: string; titleHint?: string; ingestOnSuccess?: boolean }) =>
    request<{ accepted: boolean; job: { id: string; status: string; pollPath: string }; note: string }>(
      `/projects/${payload.projectId}/acquisition/jobs`,
      { method: "POST", ...jsonBody(payload) }
    ),
  agentOpenApi: () => request<Record<string, unknown>>("/agent/openapi.json"),
  chatSources: (payload: any) =>
    request<{ answer: string; grounding: any; messageId?: string; auditId?: string; related?: SearchResult[]; webResearch?: ConciergeWebResearch }>(`/projects/${payload.projectId}/ask`, { method: "POST", ...jsonBody(payload) }),
  exportPacket: (payload: { projectId: string; question: string; answer: string; auditId?: string | null; passageIds?: string[] }) =>
    request<{ artifactId: string; markdown: string }>(`/projects/${payload.projectId}/packet`, { method: "POST", ...jsonBody(payload) }),
  mintClaim: (payload: { projectId: string; title: string; thesisText: string; methodRunId?: string; falsifiers?: string[] }) =>
    request<{ minted: boolean; refusal: string | null; object: EpistemicObjectPayload | null }>(`/projects/${payload.projectId}/claims/mint`, { method: "POST", ...jsonBody(payload) }),
  listClaimQueue: (projectId: string) =>
    request<{ rows: Array<{ id: string; title: string; reasons: string[] }> }>(`/projects/${projectId}/claims/queue`),
  explainSelection: (payload: any) =>
    request<{ explanation: string }>(`/projects/${payload.projectId}/explain`, { method: "POST", ...jsonBody(payload) }),
  hybridSearch: (payload: any) =>
    request<{ results: SearchResult[] }>(`/projects/${payload.projectId}/search`, { method: "POST", ...jsonBody(payload) }),

  // Graph
  graph: (projectId: string, options?: {
    refId?: string;
    viewMode?: string;
    kinds?: string[];
    minConfidence?: number;
    search?: string;
    centerNodeId?: string;
    depth?: number;
    sync?: boolean;
    limit?: number;
    asOf?: string;
    constellationProjectIds?: string[];
  }) => {
    const params = new URLSearchParams();
    if (options?.refId) params.set("refId", options.refId);
    if (options?.viewMode) params.set("viewMode", options.viewMode);
    if (options?.minConfidence != null) params.set("minConfidence", String(options.minConfidence));
    if (options?.search) params.set("search", options.search);
    if (options?.centerNodeId) params.set("centerNodeId", options.centerNodeId);
    if (options?.depth != null) params.set("depth", String(options.depth));
    if (options?.sync != null) params.set("sync", String(options.sync));
    if (options?.limit != null) params.set("limit", String(options.limit));
    if (options?.asOf) params.set("asOf", options.asOf);
    if (options?.kinds?.length) params.set("kinds", options.kinds.join(","));
    if (options?.constellationProjectIds?.length) params.set("constellationProjectIds", options.constellationProjectIds.join(","));
    const qs = params.toString();
    return request<GraphQueryPayload>(`/projects/${projectId}/graph${qs ? `?${qs}` : ""}`);
  },
  suggestGraphView: (projectId: string, intent?: string) =>
    request<{ viewMode: string; diagramType: string; confidence: number; rationale: string; alternatives: Array<{ viewMode: string; rationale: string }> }>(
      `/projects/${projectId}/graph/suggest-view${intent ? `?intent=${encodeURIComponent(intent)}` : ""}`
    ),
  explainGraphEdge: (projectId: string, edgeId: string) =>
    request<{ edgeId: string; kind: string; summary: string; provenance: string; evidence: Record<string, unknown>; confidence: string; inspectHints: string[] }>(
      `/projects/${projectId}/graph/edges/${edgeId}/explain`
    ),
  createHypothesis: (payload: { projectId: string; statement: string; falsificationTest?: string; supportingNodeIds?: string[]; contraryNodeIds?: string[] }) =>
    request<{ node: GraphNode }>(`/projects/${payload.projectId}/graph/hypotheses`, { method: "POST", ...jsonBody(payload) }),
  saveGraphSnapshot: (projectId: string, label?: string) =>
    request<{ snapshotId: string; createdAt: string; nodeCount: number; edgeCount: number }>(`/projects/${projectId}/graph/snapshots`, { method: "POST", ...jsonBody({ label }) }),
  listGraphSnapshots: (projectId: string) =>
    request<{ snapshots: Array<{ id: string; label: string; createdAt: string; nodeCount: number; edgeCount: number }> }>(`/projects/${projectId}/graph/snapshots`),
  diffProjectGraph: (projectId: string, baseline?: string) =>
    request<{ baseline: string; summary: Record<string, number>; addedNodes: unknown[]; removedNodes: unknown[]; addedEdges: unknown[]; removedEdges: unknown[] }>(
      `/projects/${projectId}/graph/diff${baseline ? `?baseline=${encodeURIComponent(baseline)}` : ""}`
    ),
  validateWhatIfEdge: (payload: { projectId: string; sourceNodeId: string; targetNodeId: string; kind?: string; hypothesis?: string }) =>
    request<{ edge: GraphEdge; validation: { supported: boolean; confidence: number; recommendation: string } }>(
      `/projects/${payload.projectId}/graph/what-if`, { method: "POST", ...jsonBody(payload) }
    ),
  confirmWhatIfEdge: (projectId: string, edgeId: string) =>
    request<{ confirmed: boolean; edgeId: string }>(`/projects/${projectId}/graph/edges/${edgeId}/confirm-what-if`, { method: "POST" }),
  scoutGraphIsomorphisms: (projectIds: string[]) =>
    request<{ matches: Array<{ pattern: string; projectIds: string[]; confidence: number; rationale: string }>; bridgeCount: number; scannedProjects: number }>(
      "/graph/isomorphism-scout", { method: "POST", ...jsonBody({ projectIds }) }
    ),
  getGraphAgentWorkspace: (projectId: string) =>
    request<{ projectId: string; agentAnnotations: unknown[]; workspaceHints: string[]; focusNodes: Array<{ id: string; kind: string; label: string }> }>(
      `/projects/${projectId}/graph/agent-workspace`
    ),
  suggestConstellationProjects: (projectId: string) =>
    request<{ suggestions: Array<{ projectId: string; name: string; bridgeCount: number; reason?: string }> }>(
      `/projects/${projectId}/graph/constellation/suggestions`
    ),
  generateAutoResearchOutline: (payload: { projectId: string; topic: string; preset?: "quick" | "medium" | "full"; smartMode?: boolean }) =>
    request<{ outline: AutoResearchOutlinePayload; coverage: Record<string, number>; coverageDetails?: Record<string, AutoResearchCoverageDetailPayload> }>(
      `/projects/${payload.projectId}/auto-research/outline`,
      { method: "POST", ...jsonBody(payload) }
    ),
  startAutoResearchRun: (payload: {
    projectId: string;
    topic: string;
    preset?: "quick" | "medium" | "full";
    smartMode?: boolean;
    autonomyLevel?: "assistive" | "guided" | "autonomous" | "full";
    includeNodeIds?: string[];
    excludeNodeIds?: string[];
    customNodes?: string[];
    nodeOrder?: string[];
    nodeNotes?: Record<string, string>;
    advanced?: {
      depth?: number;
      breadth?: number;
      includeMedia?: boolean;
      mediaTypes?: Array<"images" | "videos" | "audio" | "documents" | "infographics">;
      sourceMode?: "mixed" | "internal_only" | "external_only";
      specificSites?: string[];
      informativeStyle?: "informative" | "explanatory" | "analytical";
      coverageThreshold?: number;
    };
  }) =>
    request<{ run: AgentRunBundle; outline: AutoResearchOutlinePayload; selectionSummary: { selectedCount: number; excludedCount: number; customCount: number } }>(
      `/projects/${payload.projectId}/auto-research/runs`,
      { method: "POST", ...jsonBody(payload) }
    ),
  autoResearchOutlineStreamUrl: (payload: { projectId: string; topic: string; preset?: string; smartMode?: boolean }) => {
    const params = new URLSearchParams({
      topic: payload.topic,
      preset: payload.preset || "medium",
      smartMode: String(payload.smartMode !== false)
    });
    return `${API_BASE}/projects/${encodeURIComponent(payload.projectId)}/auto-research/outline/stream?${params.toString()}`;
  },
  agentRunStreamUrl: (runId: string) => `${API_BASE}/agents/runs/${encodeURIComponent(runId)}/stream`,
  openEventStream: (
    url: string,
    handlers: Record<string, (data: unknown) => void>,
    onError?: () => void
  ) => {
    const source = new EventSource(url);
    for (const [eventName, handler] of Object.entries(handlers)) {
      source.addEventListener(eventName, (event) => {
        try {
          handler(JSON.parse((event as MessageEvent).data));
        } catch {
          // ignore malformed payloads
        }
      });
    }
    source.onerror = () => {
      onError?.();
      source.close();
    };
    return () => source.close();
  },
  syncProjectGraph: (projectId: string) => request<{ nodeCount: number; edgeCount: number }>(`/projects/${projectId}/graph/sync`, { method: "POST" }),
  listGraphViewModes: () => request<{ viewModes: Array<{ id: string; label: string; description: string }> }>("/graph/view-modes"),
  createGraphEdge: (payload: { projectId: string; sourceNodeId: string; targetNodeId: string; kind: string; weight?: number }) =>
    request<{ edge: GraphEdge }>(`/projects/${payload.projectId}/graph/edges`, { method: "POST", ...jsonBody(payload) }),
  deleteGraphEdge: (projectId: string, edgeId: string) =>
    request<{ deleted: boolean }>(`/projects/${projectId}/graph/edges/${edgeId}`, { method: "DELETE" }),
  updateGraphNode: (projectId: string, nodeId: string, patch: { label?: string; confidence?: number }) =>
    request<{ node: GraphNode }>(`/projects/${projectId}/graph/nodes/${nodeId}`, { method: "PATCH", ...jsonBody(patch) }),
  deleteGraphNode: (projectId: string, nodeId: string) =>
    request<{ deleted: boolean }>(`/projects/${projectId}/graph/nodes/${nodeId}`, { method: "DELETE" }),

  // Selections
  createSelection: (payload: any) =>
    request<SelectionRecord>(`/projects/${payload.projectId}/selections`, { method: "POST", ...jsonBody(payload) }),

  // Artifacts
  listArtifacts: (projectId: string) => request<{ artifacts: Artifact[] }>(`/projects/${projectId}/artifacts`),
  getArtifact: (projectId: string, id: string) => request<Artifact>(`/projects/${projectId}/artifacts/${id}`),
  generateArtifact: (payload: any) =>
    request<{ artifact: Artifact }>(`/projects/${payload.projectId}/artifacts`, { method: "POST", ...jsonBody(payload) }),
  regenerateArtifact: (projectId: string, artifactId: string) =>
    request<{ artifact: Artifact }>(`/projects/${projectId}/artifacts/${artifactId}/regenerate`, { method: "POST" }),
  promoteArtifactVersion: (projectId: string, artifactId: string, versionId: string) =>
    request<{ artifact: Artifact; version: ArtifactVersion }>(`/projects/${projectId}/artifacts/${artifactId}/versions/${versionId}/promote`, { method: "POST" }),
  listArtifactTemplates: () => request<{ templates: Array<{ id: string; version: string; type: ArtifactType; label: string; description: string; defaultInstructions: string }> }>("/artifact-templates"),
  getArtifactVersions: (artifactId: string) => request<{ versions: ArtifactVersion[] }>(`/artifacts/${artifactId}/versions`),

  // Notes
  listNotes: (projectId: string) => request<{ notes: NoteRecord[] }>(`/projects/${projectId}/notes`),
  createNote: (payload: any) =>
    request<{ note: NoteRecord }>(`/projects/${payload.projectId}/notes`, { method: "POST", ...jsonBody(payload) }),

  // Markups
  createMarkup: (payload: any) =>
    request<MarkupRecord>(`/projects/${payload.projectId}/markups`, { method: "POST", ...jsonBody(payload) }),

  // Agents
  listAgentRuns: (projectId: string) => request<{ runs: { run: AgentRun; steps: AgentStep[] }[] }>(`/projects/${projectId}/agents/runs`),
  createAgentRun: (payload: any) =>
    request<{ run: AgentRun }>(`/projects/${payload.projectId}/agents/runs`, { method: "POST", ...jsonBody(payload) }),
  updateAgentRun: (runId: string, status: string) =>
    request<{ run: AgentRun }>(`/agents/runs/${runId}`, { method: "PATCH", ...jsonBody({ status }) }),
  approveAgentStep: (stepId: string) =>
    request<{ success: boolean }>(`/agents/steps/${stepId}/approve`, { method: "POST" }),

  // Claims
  updateClaim: (claimId: string, supportStatus: string) =>
    request<{ claim: ClaimRecord }>(`/claims/${claimId}`, { method: "PATCH", ...jsonBody({ supportStatus }) }),

  createClaimFromSelection: (selectionId: string, payload?: { claimText?: string; supportStatus?: string }) =>
    request<{ claim: ClaimRecord; citation: CitationRecord }>(`/selections/${selectionId}/claim`, { method: "POST", ...jsonBody(payload ?? {}) }),

  // Plugins
  listPlugins: () => request<{ plugins: PluginInstallRecord[] }>("/plugins"),
  installPlugin: (payload: any) =>
    request<{ plugin: unknown }>("/plugins/install", jsonBody(payload)),

  // Provider Status
  providerStatus: () => request<ProviderStatus>("/providers/status"),

  // Visual Specs
  getVisualSpecDefinitions: () => request<VisualSpecDefinitionsPayload>("/visual-specs/definitions"),
  getSourceCoverageVisualSpec: (projectId: string) => request<SourceCoverageVisualSpecPayload>(`/projects/${projectId}/visual-specs/source-coverage`),
  getConceptMapVisualSpec: (projectId: string) => request<SourceCoverageVisualSpecPayload>(`/projects/${projectId}/visual-specs/concept-map`),
  getClaimEvidenceMatrixVisualSpec: (projectId: string) => request<SourceCoverageVisualSpecPayload>(`/projects/${projectId}/visual-specs/claim-evidence-matrix`),
  getLearningPathVisualSpec: (projectId: string) => request<SourceCoverageVisualSpecPayload>(`/projects/${projectId}/visual-specs/learning-path`),
  getSourceComparisonVisualSpec: (projectId: string) => request<SourceCoverageVisualSpecPayload>(`/projects/${projectId}/visual-specs/source-comparison`),
  getSourceTimelineVisualSpec: (projectId: string) => request<SourceCoverageVisualSpecPayload>(`/projects/${projectId}/visual-specs/source-timeline`),
  getSerendipityGraphVisualSpec: (projectId: string, reportId?: string) =>
    request<SerendipityGraphVisualSpecPayload>(`/projects/${projectId}/visual-specs/serendipity-graph${reportId ? `?reportId=${encodeURIComponent(reportId)}` : ""}`),

  // Retrieval
  getRetrievalConfig: (projectId: string) => request<{ config: RetrievalConfig }>(`/projects/${projectId}/retrieval-config`),
  updateRetrievalConfig: (projectId: string, config: Partial<RetrievalConfig>) => request<{ config: RetrievalConfig }>(`/projects/${projectId}/retrieval-config`, { method: "PATCH", ...jsonBody(config) }),
  listRetrievalAudits: (projectId: string) => request<{ audits: RetrievalAuditRecord[] }>(`/projects/${projectId}/retrieval-audits`),
  listEmbeddingProviders: () => request<{ providers: Array<{ id: string; name: string; dimensions: number; active: boolean }> }>("/embeddings/providers"),
  setEmbeddingProvider: (providerId: string) => request<{ active: string }>(`/embeddings/providers/${providerId}/activate`, { method: "POST" }),

  // Integrations
  omnidlHandoff: (payload: { projectId: string; url: string; title?: string }) =>
    request<{ success: boolean; message: string; contentPreview?: string }>("/integrations/omnidl/handoff", { method: "POST", ...jsonBody(payload) }),
  omnidlIngest: (payload: { projectId: string; url: string; title?: string }) =>
    request<{ success: boolean; message: string; documentId?: string }>("/integrations/omnidl/ingest", { method: "POST", ...jsonBody(payload) }),
  acquisitionHealth: () =>
    request<{ contractVersion: number; reachable: boolean; baseUrl: string; latencyMs: number | null; message: string }>("/integrations/acquisition/health"),
  acquire: (payload: {
    projectId: string;
    url: string;
    titleHint?: string;
    reason?: "hard_target" | "user_requested" | "locator_recommended" | "refresh";
    ingestOnSuccess?: boolean;
  }) => request<{
    contractVersion: number;
    status: string;
    url: string;
    title?: string;
    message: string;
    documentId?: string;
    sourceId?: string;
    daemonReachable: boolean;
  }>(`/projects/${payload.projectId}/acquisition`, { method: "POST", ...jsonBody(payload) }),
  graphMetrics: (projectId: string) =>
    request<{ metrics: {
      nodeCount: number;
      edgeCount: number;
      communityCount: number;
      modularityApprox: number;
      topicalDiversity: number;
      topBridges: Array<{ nodeId: string; label: string; betweenness: number; communityId: number }>;
      structuralGaps: Array<{ labelA: string; labelB: string; bridgeScore: number; rationale: string }>;
    } }>(`/projects/${projectId}/graph/metrics`),
  getUnderstandingMeter: (projectId: string) =>
    request<{
      projectId: string;
      topics: Array<{
        topic: string;
        libraryScore: number;
        masteryScore: number;
        passageHits: number;
        flashcardCount: number;
        recommendation: "study" | "research" | "maintain" | "explore";
        rationale: string;
      }>;
      summary: {
        totalPassages: number;
        totalSources: number;
        totalFlashcards: number;
        averageLibraryScore: number;
        averageMasteryScore: number;
      };
    }>(`/projects/${projectId}/learning/understanding`),
  buildExtractionTable: (payload: {
    projectId: string;
    query?: string;
    sourceIds?: string[];
    columns?: Array<{ id: string; label: string; hint?: string }>;
  }) => request<{
    query: string;
    columns: Array<{ id: string; label: string; hint?: string }>;
    rows: Array<{
      sourceId: string;
      sourceTitle: string;
      passageId: string;
      passageTitle: string;
      cells: Array<{ columnId: string; value: string; citationIndex: number; passageId: string; sourceId: string }>;
    }>;
    coverageNote: string;
  }>(`/projects/${payload.projectId}/extraction-table`, { method: "POST", ...jsonBody(payload) }),

  listInsightHistory: (projectId: string) => request<{ history: Array<{ id: string; prompt: string; mode: string; frameworks?: string[]; groundingScore: number; createdAt: string }> }>(`/projects/${projectId}/insights/history`),
  getInsightReport: (insightId: string) => request<{ report: InsightReportPayload }>(`/insights/${insightId}`),
  exportInsightArtifact: (insightId: string) => request<{ artifact: Artifact; version: ArtifactVersion }>(`/insights/${insightId}/export-artifact`, { method: "POST" }),
  materializeInsightGraph: (insightId: string) =>
    request<{ insightId: string; projectId: string; materialized: { nodes: number; edges: number } }>(`/insights/${insightId}/materialize-graph`, { method: "POST" }),
  listObscureAcademicTiers: () => request<{ tiers: Array<{ id: string; label: string; description: string; sourceIds: string[] }> }>("/academic/obscure-tiers"),
  discoverObscureAcademic: (payload: {
    projectId: string;
    query: string;
    tier?: string;
    limit?: number;
    egress?: { approved: boolean; redaction: "none" | "mask_sensitive" };
  }) =>
    request<ObscureAcademicDiscoveryPayload>("/academic/obscure-discovery", { method: "POST", ...jsonBody(payload) }),
  listSynthesisFrameworks: () => request<{ frameworks: Array<{ id: string; name: string; category: string; description: string; outputSections: string[] }> }>("/synthesis/frameworks"),
  listThinkingMethods: (query?: { kind?: string; category?: string }) => {
    const params = new URLSearchParams();
    if (query?.kind) params.set("kind", query.kind);
    if (query?.category) params.set("category", query.category);
    const suffix = params.toString() ? `?${params}` : "";
    return request<{ methods: Array<{
      id: string;
      name: string;
      kind: string;
      category: string;
      description: string;
      outputSections: string[];
      cost: number;
      falsifiability: string;
      steps?: string[];
    }> }>(`/thinking/methods${suffix}`);
  },
  runThinkingPanel: (payload: {
    projectId: string;
    prompt: string;
    shape?: "support_check" | "coverage_gap" | "breakthrough" | "neglected_view" | "causation" | "literature";
    methodIds?: string[];
    depthMode?: "child" | "student" | "practitioner" | "expert" | "socratic" | "analogy" | "executive";
    sourceIds?: string[];
    maxPassages?: number;
    egress?: { approved: boolean; redaction: "none" | "mask_sensitive" };
  }) =>
    request<Record<string, unknown>>(`/projects/${payload.projectId}/thinking/panel`, { method: "POST", ...jsonBody(payload) }),
  runDialecticProtocol: (payload: {
    projectId: string;
    prompt: string;
    sourceIds?: string[];
    maxPassages?: number;
    egress?: { approved: boolean; redaction: "none" | "mask_sensitive" };
  }) =>
    request<Record<string, unknown>>(`/projects/${payload.projectId}/thinking/dialectic`, { method: "POST", ...jsonBody(payload) }),
  runBreakthroughMode: (payload: {
    projectId: string;
    prompt: string;
    sourceIds?: string[];
    crossProjectIds?: string[];
    maxPassages?: number;
    materializeGraph?: boolean;
    egress?: { approved: boolean; redaction: "none" | "mask_sensitive" };
  }) =>
    request<{
      report: BreakthroughReportPayload;
      methodRun: MethodRunPayload;
    }>(`/projects/${payload.projectId}/thinking/breakthrough`, { method: "POST", ...jsonBody(payload) }),
  getComparativeResearchManifest: () => request<Record<string, unknown>>(
    "/evals/research/comparative/manifest"
  ),
  evaluateComparativeResearchFixture: (runs: Array<Record<string, unknown>>) => request<Record<string, unknown>>(
    "/evals/research/comparative/run",
    { method: "POST", ...jsonBody({ runs }) }
  ),
  runScholarGoldCorpusBenchmark: (mutation?: "drop_conflicting_trial" | "mis-cite_retraction" | "force_causal_overclaim" | null) => request<Record<string, unknown>>(
    "/evals/research/scholar-gold/run",
    { method: "POST", ...jsonBody({ mutation: mutation ?? null }) }
  ),
  getExternalComparativeCapturePack: () => request<Record<string, unknown>>(
    "/evals/research/external-capture/pack"
  ),
  evaluateExternalComparativeCaptures: (captures: Array<Record<string, unknown>>) => request<Record<string, unknown>>(
    "/evals/research/external-capture/evaluate",
    { method: "POST", ...jsonBody({ captures }) }
  ),
  evaluateBioAsqRetrieval: (dataset: Record<string, unknown>, runs: Array<Record<string, unknown>>) => request<Record<string, unknown>>(
    "/evals/research/bioasq/retrieval/evaluate",
    { method: "POST", ...jsonBody({ dataset, runs }) }
  ),
  runScholarBioAsqSample: (dataset: Record<string, unknown>, maxQuestions: number, publicationDateEnd?: string) => request<Record<string, unknown>>(
    "/evals/research/bioasq/retrieval/run-scholar-sample",
    { method: "POST", ...jsonBody({ dataset, maxQuestions, publicationDateEnd, externalDiscoveryApproved: true }) }
  ),
  runScientificMethod: (payload: {
    projectId: string;
    method: "systematic_review_screening" | "risk_of_bias" | "evidence_certainty" | "meta_analysis" | "bayesian_update" | "causal_dag_analysis" | "causal_effect_estimation" | "meta_sensitivity" | "study_identity_resolution" | "formal_argument_analysis";
    passageIds: string[];
    input: Record<string, unknown>;
  }) => request<{ methodRunId: string; method: string; output: Record<string, unknown> }>(
    `/projects/${payload.projectId}/thinking/scientific`,
    { method: "POST", ...jsonBody(payload) }
  ),
  submitIndependentVerification: (payload: {
    projectId: string;
    assignmentId: string;
    epistemicObjectId: string;
    passageIds: string[];
    generatedBy: { runId: string; executionBoundaryId: string; providerId: string; modelId: string };
    verifiedBy: { runId: string; executionBoundaryId: string; providerId: string; modelId: string };
    isolation: { generatorTranscriptIncluded: boolean; generatorRationaleIncluded: boolean; evidenceSetLockedBeforeVerification: boolean };
    decision: { verdict: "supported" | "contradicted" | "uncertain"; citedPassageIds: string[]; rationale: string };
    completedAt: string;
  }) => request<{
    methodRunId: string;
    claimVersionId: string;
    verification: {
      accepted: boolean;
      independenceLevel: string;
      verificationDebt: string[];
      claimResults: Array<{ accepted: boolean; verdict: string; verificationDebt: string[] }>;
      machineVerificationReceipts: unknown[];
      negativeResults: unknown[];
    };
  }>(`/projects/${payload.projectId}/verification/independent`, { method: "POST", ...jsonBody(payload) }),
  runIndependentVerification: (payload: {
    projectId: string;
    epistemicObjectId: string;
    passageIds: string[];
    egress?: { approved: boolean; redaction: "none" | "mask_sensitive" };
  }) => request<{
    status: "completed" | "unavailable" | "malformed";
    methodRunId: string;
    claimVersionId: string;
    debt: string[];
    verifierIdentity: { providerId: string; modelId: string } | null;
    verification: {
      accepted: boolean;
      independenceLevel: string;
      verificationDebt: string[];
      claimResults: Array<{ accepted: boolean; verdict: string; verificationDebt: string[] }>;
      machineVerificationReceipts: unknown[];
      negativeResults: unknown[];
    } | null;
  }>(`/projects/${payload.projectId}/verification/independent/run`, { method: "POST", ...jsonBody(payload) }),
  listForecasts: (projectId: string, epistemicObjectId?: string) =>
    request<{ forecasts: ForecastShadowPayload[] }>(
      `/projects/${projectId}/forecasts${epistemicObjectId ? `?epistemicObjectId=${encodeURIComponent(epistemicObjectId)}` : ""}`
    ),
  createForecast: (payload: {
    projectId: string;
    epistemicObjectId: string;
    statement: string;
    probability: number;
    resolverUri: string;
    resolvesAt: string;
    resolutionRule: string;
    forecastMode: "genuine_binary";
    provenance: { origin: "external" | "machine" | "owner" | "other"; locator: string };
  }) => request<{ forecast: ForecastShadowPayload; receipt: Record<string, unknown> }>(
    `/projects/${payload.projectId}/forecasts`,
    { method: "POST", ...jsonBody(payload) }
  ),
  resolveForecast: (projectId: string, forecastId: string, payload: {
    outcome: boolean;
    sourceUri: string;
    evidence: Array<{ uri: string; description: string; digest?: string }>;
  }) => request<{ forecast: ForecastShadowPayload }>(
    `/projects/${projectId}/forecasts/${forecastId}/resolve`,
    { method: "POST", ...jsonBody(payload) }
  ),
  forecastCalibration: (projectId: string, binCount = 10) =>
    request<ForecastCalibrationPayload>(`/projects/${projectId}/forecasts/calibration?binCount=${binCount}`),
  listMethodRuns: (projectId: string) =>
    request<{ runs: MethodRunPayload[] }>(
      `/projects/${projectId}/thinking/runs`
    ),
  replayMethodRun: (projectId: string, runId: string) => request<Record<string, unknown>>(
    `/projects/${projectId}/thinking/runs/${runId}/replay`,
    { method: "POST", ...jsonBody({}) }
  ),
  ablateMethodRun: (projectId: string, runId: string, payload: {
    componentIds: string[];
    metrics: Array<{ id: string; path: string[]; min: number; max: number; direction: "higher_is_better" | "lower_is_better" }>;
    budget?: { maxExecutions: number };
  }) => request<Record<string, unknown>>(
    `/projects/${projectId}/thinking/runs/${runId}/ablate`,
    { method: "POST", ...jsonBody(payload) }
  ),
  exportBreakthroughRunArtifact: (runId: string) =>
    request<{ artifact: Artifact; version: ArtifactVersion }>(`/thinking/runs/${runId}/export-artifact`, { method: "POST" }),
  runInsightSynthesis: (payload: {
    projectId: string;
    prompt: string;
    mode?: "standard" | "serendipity" | "breakthrough";
    frameworkIds?: string[];
    sourceIds?: string[];
    crossProjectIds?: string[];
    maxPassages?: number;
    egress?: { approved: boolean; redaction: "none" | "mask_sensitive" };
  }) => request<{ report: InsightReportPayload }>(`/projects/${payload.projectId}/insights`, { method: "POST", ...jsonBody(payload) }),

  getPublicConfig: () => request<{
    apiBaseUrl: string;
    aisPrefix: string;
    version: string;
    omnidlUrl: string;
    extensionEndpoints: Record<string, string>;
  }>("/config/public"),
  getGraphLayout: (projectId: string) => request<{ layout: Record<string, { x: number; y: number }> }>(`/projects/${projectId}/graph/layout`),
  saveGraphLayout: (projectId: string, layout: Record<string, { x: number; y: number }>) =>
    request<{ layout: Record<string, { x: number; y: number }> }>(`/projects/${projectId}/graph/layout`, { method: "PATCH", ...jsonBody({ layout }) }),
  listBackgroundJobs: (projectId: string) => request<{ jobs: Array<{ id: string; kind: string; status: string; createdAt: string }> }>(`/projects/${projectId}/jobs`),
  getBackgroundJob: (jobId: string) => request<{ job: { id: string; kind: string; status: string; error?: string | null } }>(`/jobs/${jobId}`),

  // Obsidian
  exportObsidianVault: (projectId: string) => request<{ success: boolean; path: string; files: any[]; manifest: any }>(`/projects/${projectId}/export/obsidian`),

  // Audio Overviews
  createAudioOverview: (payload: any) => request<{ audioUrl: string | null; script: string }>(`/projects/${payload.projectId}/audio-overviews`, { method: "POST", ...jsonBody(payload) }),

  // Selection Actions
  createNoteFromSelection: (selectionId: string) =>
    request<{ note: NoteRecord }>(`/selections/${selectionId}/note`, { method: "POST" })
};

export type {
  AgentRun,
  AgentStep,
  AgentRunBundle,
  Artifact,
  ArtifactType,
  ArtifactVersion,
  AutonomyLevel,
  CitationRecord,
  ClaimRecord,
  DepthMode,
  DocumentRecord,
  GraphEdge,
  GraphNode,
  MarkupRecord,
  NoteRecord,
  Passage,
  Project,
  ProjectBundle,
  ProjectSnapshot,
  SearchResult,
  SelectionRecord,
  Source,
  SourceKind,
  TaskRecord,
  ProviderCapabilitySetting,
  TrustLabel,
  SupportStatus,
  LocateMode,
  LocateIntent,
  LocateResult,
  LocateResponse,
  LocateSourceType,
  LocatorProviderClass,
  LocatorQueryPlan,
  LocatorQueryVariant,
  LocatorProviderMetadata,
  LocatorWatchlist,
  LocatorWatchlistEvent,
  LocatorWatchlistRunSummary,
  ProviderTestResult,
  SourceCoverageVisualSpecPayload,
  ConceptMapVisualSpecPayload,
  ClaimEvidenceMatrixVisualSpecPayload,
  LearningPathVisualSpecPayload,
  SourceComparisonVisualSpecPayload,
  SourceTimelineVisualSpecPayload,
  VisualSpecDefinition,
  DiscoveryResult,
  DiscoveryDiagnostics,
  DocumentPayload,
  ProviderStatus,
  QualitySourceCatalogPayload,
  RawAgentStep,
  VisualSpecDefinitionsPayload,
  DiscoveryProviderStatus,
  ObsidianNoteInput,
  SourceAuditPayload,
  PluginInstallRecord
};

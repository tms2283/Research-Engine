import type {
  AgentRun,
  AgentStep,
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
  AgentRunBundle,
  QualitySourceCatalogEntry,
  ExcludedQualitySourceCatalogEntry,
  SearchResult,
  SelectionRecord,
  Source,
  SourceKind,
  SupportStatus,
  TaskRecord
} from "../shared/types";

export interface ProjectSnapshot {
  project: Project;
  sources: Source[];
  documents: DocumentRecord[];
  artifacts: Artifact[];
  artifactVersions: ArtifactVersion[];
  claims: ClaimRecord[];
  citations: CitationRecord[];
  markups: MarkupRecord[];
  tasks: TaskRecord[];
  selections: SelectionRecord[];
  notes: NoteRecord[];
  agentRuns: AgentRunBundle[];
}

export interface RawAgentRun {
  id: string;
  project_id?: string;
  projectId?: string;
  goal: string;
  autonomy_level?: AutonomyLevel;
  autonomyLevel?: AutonomyLevel;
  status: string;
  budget_json?: string | Record<string, unknown>;
  budgetJson?: Record<string, unknown>;
  created_at?: string;
  createdAt?: string;
  updated_at?: string;
  updatedAt?: string;
}

export interface RawAgentStep {
  id: string;
  run_id?: string;
  runId?: string;
  role: string;
  status: string;
  input_json?: string | Record<string, unknown>;
  inputJson?: Record<string, unknown>;
  output_json?: string | Record<string, unknown>;
  outputJson?: Record<string, unknown>;
  created_at?: string;
  createdAt?: string;
  completed_at?: string | null;
  completedAt?: string | null;
}

export interface DocumentPayload {
  document: DocumentRecord;
  source: Source | null;
  passages: Passage[];
}

export interface DiscoverResult {
  title: string;
  uri: string | null;
  description: string;
  kind: SourceKind;
  trustLabel: Source["trustLabel"];
  content?: string;
  sourceId?: string;
  sourceName?: string;
  dedupeKey?: string;
  providerScore?: number;
  redundancyCount?: number;
  supportingRepeats?: Array<{
    title: string;
    uri: string | null;
    sourceId: string;
    score: number;
    dedupeKey: string;
    redundancyReason?: "near_title";
    similarity?: number;
  }>;
}

export interface DiscoveryDiagnostics {
  providers: Array<{
    sourceId: string;
    sourceName: string;
    status: "succeeded" | "failed" | "empty";
    resultCount: number;
    error?: string;
  }>;
  coverageGaps: Array<{
    kind: "provider_failed" | "low_provider_diversity" | "no_results";
    label: string;
    detail: string;
  }>;
  redundantRecordCount: number;
  uniqueProviderCount: number;
  selectedProviderCount: number;
}

export interface ProviderStatus {
  gemini: { configured: boolean; capabilities: string[] };
  elevenLabs: { configured: boolean; capabilities: string[]; model: string; voicesConfigured: boolean };
  tavily: { configured: boolean; capabilities: string[] };
  localFallback: { configured: boolean; capabilities: string[] };
}

export interface QualitySourceCatalogPayload {
  sources: QualitySourceCatalogEntry[];
  excludedSources: ExcludedQualitySourceCatalogEntry[];
}

export interface ResearchCardPayload {
  cardSetVersion: 1;
  projectId: string;
  sourceCards: Array<{
    cardVersion: 1;
    sourceId: string;
    title: string;
    kind: SourceKind;
    uri: string | null;
    trustLabel: Source["trustLabel"];
    status: Source["status"];
    citationHandle: string;
    wordCount: number;
    passageCount: number;
    tokenEstimate: number;
    keywords: string[];
    identifiers: Record<string, string>;
    providerProvenance: Record<string, unknown>;
    passageIds: string[];
    warnings: string[];
    updatedAt: string;
  }>;
  passageCards: Array<{
    cardVersion: 1;
    passageId: string;
    sourceId: string;
    documentId: string;
    citationHandle: string;
    heading: string | null;
    excerpt: string;
    tokenEstimate: number;
    keywords: string[];
  }>;
  claimCards: Array<{
    cardVersion: 1;
    claimId: string;
    claimText: string;
    supportStatus: SupportStatus;
    trustLabel: Source["trustLabel"];
    confidence: number;
    sourceRefs: string[];
    passageRefs: string[];
    citationRefs: string[];
  }>;
  conceptCards: Array<{
    cardVersion: 1;
    conceptId: string;
    label: string;
    weight: number;
    sourceRefs: string[];
    passageRefs: string[];
  }>;
  coverageCard: {
    cardVersion: 1;
    projectId: string;
    sourceCount: number;
    readySourceCount: number;
    passageCount: number;
    tokenEstimate: number;
    kindDistribution: Record<string, number>;
    trustDistribution: Record<string, number>;
    coverageGaps: Array<{ kind: string; label: string; detail: string }>;
  };
}

export interface SourceCoverageVisualSpecPayload {
  specVersion: 1;
  visualType: "source_coverage_map";
  renderer: "rcc.sourceCoverageMap.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: Array<{
    id: string;
    label: string;
    kind: "coverage" | "source";
    weight: number;
    sourceRef?: string;
    citationHandle?: string;
    metadata: Record<string, unknown>;
  }>;
  edges: Array<{
    source: string;
    target: string;
    kind: "represents";
    weight: number;
  }>;
  annotations: Array<{
    kind: "coverage_gap" | "source_warning";
    label: string;
    detail: string;
    sourceRef?: string;
  }>;
  data: {
    sourceCount: number;
    readySourceCount: number;
    passageCount: number;
    tokenEstimate: number;
    kindDistribution: Record<string, number>;
    trustDistribution: Record<string, number>;
  };
}

export interface ConceptMapVisualSpecPayload {
  specVersion: 1;
  visualType: "concept_map";
  renderer: "rcc.conceptMap.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: Array<{
    id: string;
    label: string;
    kind: "concept" | "source";
    weight: number;
    sourceRef?: string;
    citationHandle?: string;
    metadata: Record<string, unknown>;
  }>;
  edges: Array<{
    source: string;
    target: string;
    kind: "appears_in" | "related_to";
    weight: number;
  }>;
  annotations: Array<{
    kind: "coverage_gap" | "source_warning";
    label: string;
    detail: string;
    sourceRef?: string;
  }>;
  data: {
    topConcepts: Array<{
      label: string;
      sourceCount: number;
      passageCount: number;
      weight: number;
    }>;
    sourceCount: number;
    conceptCount: number;
  };
}

export interface VisualSpecDefinitionsPayload {
  registryVersion: 1;
  visualSpecs: Array<{
    visualType: "source_coverage_map" | "concept_map" | "claim_evidence_matrix" | "learning_path" | "source_comparison_table" | "source_timeline";
    renderer: "rcc.sourceCoverageMap.v1" | "rcc.conceptMap.v1" | "rcc.claimEvidenceMatrix.v1" | "rcc.learningPath.v1" | "rcc.sourceComparisonTable.v1" | "rcc.sourceTimeline.v1";
    label: string;
    intents: string[];
    requiredCards: string[];
    tokenSavingRole: string;
  }>;
}

export interface ClaimEvidenceMatrixVisualSpecPayload {
  specVersion: 1;
  visualType: "claim_evidence_matrix";
  renderer: "rcc.claimEvidenceMatrix.v1";
  title: string;
  claimRefs: string[];
  sourceRefs: string[];
  passageRefs: string[];
  nodes: Array<{ id: string; label: string; kind: string; weight: number; metadata: Record<string, unknown> }>;
  edges: Array<{ source: string; target: string; kind: string; weight: number }>;
  annotations: Array<{ kind: "coverage_gap" | "source_warning"; label: string; detail: string; sourceRef?: string }>;
  data: {
    statusColumns: Array<{ status: SupportStatus; count: number }>;
    rows: Array<{
      claimRef: string;
      claimText: string;
      supportStatus: SupportStatus;
      confidence: number;
      sourceRefs: string[];
      passageRefs: string[];
      evidenceCount: number;
    }>;
  };
}

export interface LearningPathVisualSpecPayload {
  specVersion: 1;
  visualType: "learning_path";
  renderer: "rcc.learningPath.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: Array<{ id: string; label: string; kind: "concept"; weight: number; metadata: Record<string, unknown> }>;
  edges: Array<{ source: string; target: string; kind: "prerequisite"; weight: number }>;
  annotations: Array<{ kind: "coverage_gap" | "source_warning"; label: string; detail: string; sourceRef?: string }>;
  data: {
    steps: Array<{
      stepNumber: number;
      conceptRef: string;
      label: string;
      sourceCount: number;
      passageCount: number;
      weight: number;
    }>;
  };
}

export interface SourceComparisonVisualSpecPayload {
  specVersion: 1;
  visualType: "source_comparison_table";
  renderer: "rcc.sourceComparisonTable.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: Array<{ id: string; label: string; kind: "source"; weight: number; sourceRef?: string; citationHandle?: string; metadata: Record<string, unknown> }>;
  edges: Array<{ source: string; target: string; kind: string; weight: number }>;
  annotations: Array<{ kind: "coverage_gap" | "source_warning"; label: string; detail: string; sourceRef?: string }>;
  data: {
    columns: string[];
    rows: Array<{
      sourceRef: string;
      source: string;
      kind: string;
      trust: string;
      status: string;
      passages: number;
      warnings: string[];
      keywords: string[];
    }>;
  };
}

export interface SourceTimelineVisualSpecPayload {
  specVersion: 1;
  visualType: "source_timeline";
  renderer: "rcc.sourceTimeline.v1";
  title: string;
  sourceRefs: string[];
  passageRefs: string[];
  nodes: Array<{ id: string; label: string; kind: "source"; weight: number; sourceRef?: string; citationHandle?: string; metadata: Record<string, unknown> }>;
  edges: Array<{ source: string; target: string; kind: string; weight: number }>;
  annotations: Array<{ kind: "coverage_gap" | "source_warning"; label: string; detail: string; sourceRef?: string }>;
  data: {
    events: Array<{
      sourceRef: string;
      label: string;
      date: string;
      trustLabel: string;
      status: string;
    }>;
  };
}

export interface ObsidianVaultPayload {
  vaultVersion: 1;
  projectId: string;
  files: Array<{
    path: string;
    kind: "index" | "source" | "note" | "artifact" | "concept";
    content: string;
    refId?: string;
  }>;
  manifest: {
    fileCount: number;
    sourceCount: number;
    conceptCount: number;
    noteCount: number;
    artifactCount: number;
    backlinkCount: number;
  };
}

const API_BASE = import.meta.env.VITE_API_BASE || "/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data?.error === "string"
      ? data.error
      : typeof data?.error?.message === "string"
        ? data.error.message
        : `Request failed: ${response.status}`;
    throw new Error(message);
  }
  return data as T;
}

function body(value: unknown): RequestInit {
  return { method: "POST", body: JSON.stringify(value) };
}

function patch(value: unknown): RequestInit {
  return { method: "PATCH", body: JSON.stringify(value) };
}

export const api = {
  listProjects: () => request<{ projects: Project[] }>("/projects"),
  providerStatus: () => request<ProviderStatus>("/providers/status"),
  createProject: (payload: { name: string; description?: string; defaultDepth?: DepthMode; autonomyLevel?: AutonomyLevel }) =>
    request<{ project: Project }>("/projects", body(payload)),
  updateProject: (projectId: string, payload: { name?: string; description?: string | null; defaultDepth?: DepthMode; autonomyLevel?: AutonomyLevel }) =>
    request<{ project: Project }>(`/projects/${projectId}`, patch(payload)),
  deleteProject: (projectId: string) => request<{ projectId: string; deleted: true }>(`/projects/${projectId}`, { method: "DELETE" }),
  importProject: (bundle: ProjectBundle) => request<{
    project: Project;
    importSummary: {
      bundleVersion: number;
      sourceCount: number;
      documentCount: number;
      passageCount: number;
      artifactCount: number;
      noteCount: number;
      taskCount: number;
      agentRunCount: number;
      pluginInstallCount: number;
      graphNodeCount: number;
      graphEdgeCount: number;
    };
  }>("/projects/import", body(bundle)),
  getProject: (projectId: string) => request<ProjectSnapshot>(`/projects/${projectId}`),
  exportProject: (projectId: string) => request<ProjectBundle>(`/projects/${projectId}/export`),
  exportObsidianVault: (projectId: string) => request<ObsidianVaultPayload>(`/projects/${projectId}/obsidian-vault`),
  getResearchCards: (projectId: string) => request<ResearchCardPayload>(`/projects/${projectId}/research-cards`),
  getVisualSpecDefinitions: () => request<VisualSpecDefinitionsPayload>("/visual-specs"),
  getSourceCoverageVisualSpec: (projectId: string) =>
    request<SourceCoverageVisualSpecPayload>(`/projects/${projectId}/visual-specs/source-coverage`),
  getConceptMapVisualSpec: (projectId: string) =>
    request<ConceptMapVisualSpecPayload>(`/projects/${projectId}/visual-specs/concept-map`),
  getClaimEvidenceMatrixVisualSpec: (projectId: string) =>
    request<ClaimEvidenceMatrixVisualSpecPayload>(`/projects/${projectId}/visual-specs/claim-evidence-matrix`),
  getLearningPathVisualSpec: (projectId: string) =>
    request<LearningPathVisualSpecPayload>(`/projects/${projectId}/visual-specs/learning-path`),
  getSourceComparisonVisualSpec: (projectId: string) =>
    request<SourceComparisonVisualSpecPayload>(`/projects/${projectId}/visual-specs/source-comparison`),
  getSourceTimelineVisualSpec: (projectId: string) =>
    request<SourceTimelineVisualSpecPayload>(`/projects/${projectId}/visual-specs/source-timeline`),
  discoverSources: (payload: { projectId: string; query: string; sourceMode?: "all" | "academic" | "web"; maxResults?: number; sourceIds?: string[] }) =>
    request<{ results: DiscoverResult[]; diagnostics?: DiscoveryDiagnostics }>("/sources/discover", body(payload)),
  listQualitySources: () => request<QualitySourceCatalogPayload>("/quality-sources"),
  addQualitySource: (payload: {
    name: string;
    url: string;
    category: string;
    accessType: QualitySourceCatalogEntry["accessType"];
    notes?: string;
    noManualSetupConfirmed: true;
  }) => request<{ source: QualitySourceCatalogEntry }>("/quality-sources", body(payload)),
  ingestSource: (payload: {
    projectId: string;
    kind: SourceKind;
    title?: string;
    uri?: string;
    content?: string;
    metadata?: Record<string, unknown>;
  }) => request<{ source: Source; document: DocumentRecord }>("/sources/ingest", body(payload)),
  updateSource: (sourceId: string, payload: { title?: string; uri?: string | null; trustLabel?: Source["trustLabel"]; summary?: string | null; metadata?: Record<string, unknown> }) =>
    request<{ source: Source }>(`/sources/${sourceId}`, patch(payload)),
  deleteSource: (sourceId: string) => request<{ sourceId: string; projectId: string; deleted: true }>(`/sources/${sourceId}`, { method: "DELETE" }),
  getDocument: (documentId: string) => request<DocumentPayload>(`/documents/${documentId}`),
  createSelection: (payload: {
    projectId: string;
    documentId: string;
    passageId?: string;
    selectedText: string;
    contextBefore?: string;
    contextAfter?: string;
    charStart?: number | null;
    charEnd?: number | null;
    pageNumber?: number | null;
    anchorJson?: Record<string, unknown>;
  }) => request<{ selection: SelectionRecord }>("/selections", body(payload)),
  createNote: (selectionId: string, title?: string) => request<{ note: NoteRecord }>(`/selections/${selectionId}/note`, body({ title })),
  explainSelection: (payload: { projectId: string; selectionId?: string; text?: string; depthMode: DepthMode; goal?: string }) =>
    request<{ id: string; content: string; related: SearchResult[] }>("/intelligence/explain", body(payload)),
  chatSources: (payload: { projectId: string; question: string; sourceIds?: string[] }) =>
    request<{ answer: string; related: SearchResult[] }>("/intelligence/chat", body(payload)),
  hybridSearch: (payload: { projectId: string; query: string; limit?: number }) =>
    request<{ results: SearchResult[] }>("/search/hybrid", body(payload)),
  graph: (projectId: string, refId?: string) =>
    request<{ nodes: GraphNode[]; edges: GraphEdge[] }>(`/graph/${projectId}${refId ? `?refId=${encodeURIComponent(refId)}` : ""}`),
  generateArtifact: (payload: { projectId: string; type: ArtifactType; selectionId?: string; sourceIds?: string[]; title?: string; instructions?: string }) =>
    request<{ artifact: Artifact }>("/artifacts", body(payload)),
  getArtifactVersions: (artifactId: string) =>
    request<{ versions: ArtifactVersion[] }>(`/artifacts/${artifactId}/versions`),
  createAudioOverview: (payload: { projectId: string; sourceIds?: string[]; title?: string; tone?: string; minutes?: number; generateAudio?: boolean }) =>
    request<{ overview: unknown; artifact: Artifact; audioUrl: string | null; provider: Record<string, unknown> }>("/audio/overview", body(payload)),
  createMarkup: (payload: {
    projectId: string;
    targetKind: string;
    targetId?: string | null;
    markupType: "note" | "highlight" | "markup";
    selectedText?: string | null;
    body?: string;
    color?: string;
    anchorJson?: Record<string, unknown>;
  }) => request<{ markup: MarkupRecord }>("/markups", body(payload)),
  createTask: (payload: { projectId: string; title: string; sourceRefJson?: Record<string, unknown> }) =>
    request<{ task: TaskRecord }>("/tasks", body(payload)),
  updateTask: (taskId: string, status: TaskRecord["status"]) =>
    request<{ task: TaskRecord }>(`/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  updateClaim: (claimId: string, supportStatus: SupportStatus) =>
    request<{ claim: ClaimRecord }>(`/claims/${claimId}`, { method: "PATCH", body: JSON.stringify({ supportStatus }) }),
  createAgentRun: (payload: { projectId: string; goal: string; autonomyLevel: AutonomyLevel; budgetJson?: Record<string, unknown> }) =>
    request<AgentRunBundle>("/agents/runs", body(payload)),
  updateAgentRun: (runId: string, status: "running" | "paused" | "stopped") =>
    request<AgentRunBundle>(`/agents/runs/${runId}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  installPlugin: (payload: { name: string; version: string; permissions: string[]; capabilities: string[] }) =>
    request<{ plugin: unknown }>("/plugins/install", body(payload))
};

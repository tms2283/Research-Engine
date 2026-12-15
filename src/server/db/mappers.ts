import { parseJson } from "./index";
import {
  Artifact,
  ArtifactType,
  ArtifactVersion,
  AgentRun,
  AgentStep,
  AutonomyLevel,
  CitationRecord,
  ClaimRecord,
  DepthMode,
  DocumentRecord,
  EgressMode,
  GraphEdge,
  GraphNode,
  MarkupRecord,
  NoteRecord,
  Passage,
  PluginInstallRecord,
  Project,
  QualitySourceCatalogEntry,
  SearchResult,
  SelectionRecord,
  Source,
  SourceKind,
  SupportStatus,
  TaskRecord,
  TrustLabel,
  LocateResult,
  LocateRecommendedHandler,
  LocatorProviderClass,
  LocateSourceType,
  LocatorWatchlist,
  LocatorWatchlistEvent,
  ActivityLogRecord,
  ChatMessageRecord,
  RetrievalAuditRecord,
  RetrievalConfig,
  ProviderCapabilitySetting,
  LocateMode,
  LocateIntent
} from "../../shared/types";

type Row = Record<string, unknown>;

function storedEgressMode(value: unknown): EgressMode {
  return value === "allow_configured_providers" ? "allow_configured_providers" : "local_only";
}

export function rowProject(row: Row): Project {
  const r = row as any;
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    name: String(r.name),
    description: r.description ? String(r.description) : null,
    defaultDepth: String(r.default_depth) as DepthMode,
    autonomyLevel: String(r.autonomy_level) as AutonomyLevel,
    egressMode: storedEgressMode(r.egress_mode),
    archived: Boolean(r.archived),
    archivedAt: r.archived_at ? String(r.archived_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowSource(row: Row): Source {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    kind: String(r.kind) as SourceKind,
    title: String(r.title),
    uri: r.uri ? String(r.uri) : null,
    canonicalUrl: r.canonical_url ? String(r.canonical_url) : null,
    hash: String(r.hash || r.id),
    trustLabel: String(r.trust_label) as TrustLabel,
    status: String(r.status) as Source["status"],
    summary: r.summary ? String(r.summary) : null,
    metadata: parseJson<Record<string, unknown>>(r.metadata_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowDocument(row: Row): DocumentRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    sourceId: String(r.source_id),
    title: String(r.title),
    kind: String(r.kind) as SourceKind,
    extractionMethod: String(r.extraction_method),
    wordCount: Number(r.word_count || 0),
    qualityScore: Number(r.quality_score || 0),
    rawPath: r.raw_path ? String(r.raw_path) : null,
    contentSha256: r.content_sha256 ? String(r.content_sha256) : null,
    createdAt: String(r.created_at)
  };
}

export function rowPassage(row: Row): Passage {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    sourceId: String(r.source_id),
    documentId: String(r.document_id),
    sectionId: r.section_id ? String(r.section_id) : null,
    ordinal: Number(r.ordinal || 0),
    heading: r.heading ? String(r.heading) : null,
    content: String(r.content),
    charStart: Number(r.char_start || 0),
    charEnd: Number(r.char_end || 0),
    tokenEstimate: Number(r.token_estimate || 0),
    embeddingJson: parseJson<number[]>(r.embedding_json, []),
    embeddingModel: r.embedding_model ? String(r.embedding_model) : null,
    embeddingProvider: r.embedding_provider ? String(r.embedding_provider) : null
  };
}

export function rowSelection(row: Row): SelectionRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    sourceId: r.source_id ? String(r.source_id) : null,
    documentId: String(r.document_id),
    passageId: r.passage_id ? String(r.passage_id) : null,
    selectedText: String(r.selected_text),
    contextBefore: String(r.context_before || ""),
    contextAfter: String(r.context_after || ""),
    charStart: r.char_start === null || r.char_start === undefined ? null : Number(r.char_start),
    charEnd: r.char_end === null || r.char_end === undefined ? null : Number(r.char_end),
    pageNumber: r.page_number === null || r.page_number === undefined ? null : Number(r.page_number),
    anchorJson: parseJson<Record<string, unknown>>(r.anchor_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at || r.created_at)
  };
}

export function rowArtifact(row: Row): Artifact {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    type: String(r.type) as ArtifactType,
    title: String(r.title),
    content: String(r.content),
    currentVersion: Number(r.current_version || 1),
    metadataJson: parseJson<Record<string, unknown>>(r.metadata_json, {}),
    trustSummaryJson: parseJson<Record<string, unknown>>(r.trust_summary_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowArtifactVersion(row: Row): ArtifactVersion {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    artifactId: String(r.artifact_id),
    versionNumber: Number(r.version_number || 1),
    content: String(r.content),
    promptJson: parseJson<Record<string, unknown>>(r.prompt_json, {}),
    providerJson: parseJson<Record<string, unknown>>(r.provider_json, {}),
    sourceCoverageJson: parseJson<Record<string, unknown>>(r.source_coverage_json, {}),
    createdAt: String(r.created_at)
  };
}

export function rowClaim(row: Row): ClaimRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    artifactId: r.artifact_id ? String(r.artifact_id) : null,
    sourceId: r.source_id ? String(r.source_id) : null,
    claimText: String(r.claim_text),
    supportStatus: String(r.support_status) as SupportStatus,
    trustLabel: String(r.trust_label) as TrustLabel,
    confidence: Number(r.confidence || 0.5),
    metadataJson: parseJson<Record<string, unknown>>(r.metadata_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowCitation(row: Row): CitationRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    claimId: r.claim_id ? String(r.claim_id) : null,
    sourceId: String(r.source_id),
    passageId: r.passage_id ? String(r.passage_id) : null,
    selectionId: r.selection_id ? String(r.selection_id) : null,
    artifactId: r.artifact_id ? String(r.artifact_id) : null,
    citationText: String(r.citation_text || ""),
    metadataJson: parseJson<Record<string, unknown>>(r.metadata_json, {}),
    createdAt: String(r.created_at)
  };
}

export function rowNote(row: Row): NoteRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    selectionId: r.selection_id ? String(r.selection_id) : null,
    title: String(r.title),
    content: String(r.content || ""),
    body: String(r.body || ""),
    format: String(r.format || "markdown"),
    metadataJson: parseJson<Record<string, unknown>>(r.metadata_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowMarkup(row: Row): MarkupRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    targetKind: String(r.target_kind),
    targetId: r.target_id ? String(r.target_id) : null,
    markupType: String(r.markup_type) as MarkupRecord["markupType"],
    selectedText: r.selected_text ? String(r.selected_text) : null,
    body: String(r.body || ""),
    color: String(r.color || "gold"),
    anchorJson: parseJson<Record<string, unknown>>(r.anchor_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowTask(row: Row): TaskRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    title: String(r.title),
    status: String(r.status) as TaskRecord["status"],
    sourceRefJson: parseJson<Record<string, unknown>>(r.source_ref_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowAgentRun(row: Row): AgentRun {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    goal: String(r.goal),
    autonomyLevel: String(r.autonomy_level) as AutonomyLevel,
    status: String(r.status) as AgentRun["status"],
    budgetJson: parseJson<Record<string, unknown>>(r.budget_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowAgentStep(row: Row): AgentStep {
  const r = row as any;
  return {
    id: String(r.id),
    runId: String(r.run_id),
    role: String(r.role) as AgentStep["role"],
    status: String(r.status) as AgentStep["status"],
    inputJson: parseJson<Record<string, unknown>>(r.input_json, {}),
    outputJson: parseJson<Record<string, unknown>>(r.output_json, {}),
    createdAt: String(r.created_at),
    completedAt: r.completed_at ? String(r.completed_at) : null
  };
}

export function rowProviderSetting(row: Row): ProviderCapabilitySetting {
  const r = row as any;
  return {
    id: String(r.id),
    providerId: String(r.provider),
    capabilityId: String(r.capability),
    enabled: Boolean(r.enabled),
    settings: parseJson<Record<string, unknown>>(r.settings_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowPluginInstall(row: Row): PluginInstallRecord {
  const r = row as any;
  return {
    id: String(r.id),
    name: String(r.name),
    version: String(r.version),
    enabled: Boolean(r.enabled),
    permissions: parseJson<string[]>(r.permissions_json, []),
    capabilities: parseJson<string[]>(r.capabilities_json, []),
    manifest: parseJson<Record<string, unknown>>(r.manifest_json, {}),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowActivityLog(row: Row): ActivityLogRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    eventType: String(r.event_type),
    message: String(r.message),
    refKind: r.ref_kind ? String(r.ref_kind) : null,
    refId: r.ref_id ? String(r.ref_id) : null,
    payloadJson: parseJson<Record<string, unknown>>(r.payload_json, {}),
    createdAt: String(r.created_at)
  };
}

export function rowChatMessage(row: Row): ChatMessageRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    role: String(r.role) as any,
    content: String(r.content),
    grounding: parseJson<any>(r.grounding_json, {}),
    sourceIds: parseJson<string[]>(r.source_ids_json, []),
    createdAt: String(r.created_at)
  };
}

export function rowLocatorRun(row: Row): any {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    query: String(r.query),
    status: String(r.status),
    resultCount: Number(r.result_count),
    diagnostics: parseJson<any>(r.diagnostics_json, {}),
    createdAt: String(r.created_at)
  };
}

export function rowLocatorResult(row: Row): LocateResult {
  const r = row as any;
  return {
    provider: String(r.provider),
    uri: r.uri ? String(r.uri) : null,
    url: r.url ? String(r.url) : null,
    canonicalUrl: r.canonical_url ? String(r.canonical_url) : null,
    title: String(r.title),
    snippet: String(r.snippet),
    sourceType: String(r.source_type || "unknown") as LocateSourceType,
    confidence: Number(r.score),
    recommendedHandler: String(r.handler) as LocateRecommendedHandler,
    securityTags: [],
    riskTags: [],
    locatorHints: parseJson<any>(r.hints_json, {}),
    metadata: {}
  };
}

export function rowRetrievalConfig(row: Row): RetrievalConfig {
  const r = row as any;
  return {
    maxPassages: Number(r.max_passages),
    lexicalWeight: Number(r.lexical_weight),
    vectorWeight: Number(r.vector_weight),
    recencyWeight: Number(r.recency_weight),
    qualityWeight: Number(r.quality_weight),
    minScore: Number(r.min_score ?? 0),
    sourceScope: parseJson<{ sourceIds?: string[] }>(r.source_scope_json, {}),
    requireCitations: r.require_citations === undefined ? true : Boolean(r.require_citations),
    embeddingModel: r.embedding_model ? String(r.embedding_model) : null,
    embeddingProvider: r.embedding_provider ? String(r.embedding_provider) : null
  };
}

export function rowRetrievalAudit(row: Row): RetrievalAuditRecord {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    query: String(r.query),
    reason: String(r.reason || ""),
    retrievalConfig: parseJson<any>(r.config_json, {}),
    retrievedPassages: parseJson<any>(r.results_json, []),
    createdAt: String(r.created_at)
  };
}

export function rowWatchlist(row: Row): LocatorWatchlist {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    name: String(r.name),
    query: String(r.query),
    mode: String(r.mode) as LocateMode,
    intent: String(r.intent) as LocateIntent,
    sourceMode: String(r.source_mode),
    providerClasses: parseJson<LocatorProviderClass[]>(r.provider_classes_json, []),
    sourceIds: parseJson<string[]>(r.source_ids_json, []),
    authorizedScope: parseJson<LocatorWatchlist["authorizedScope"]>(r.authorized_scope_json, {}),
    enabled: Boolean(r.enabled),
    intervalMinutes: Number(r.interval_minutes || 60),
    standingEgressApproval: Boolean(r.standing_egress_approval),
    autoIngest: Boolean(r.auto_ingest),
    lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
    lastRunId: r.last_run_id ? String(r.last_run_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

export function rowWatchlistHit(row: Row): any {
  const r = row as any;
  return {
    id: String(r.id),
    watchlistId: String(r.watchlist_id),
    resultKey: String(r.result_key),
    payload: parseJson<any>(r.payload_json, {}),
    createdAt: String(r.created_at)
  };
}

export function rowWatchlistEvent(row: Row): LocatorWatchlistEvent {
  const r = row as any;
  return {
    id: String(r.id),
    watchlistId: String(r.watchlist_id),
    runId: String(r.run_id),
    eventType: String(r.event_type) as any,
    resultKey: String(r.result_key),
    payload: parseJson<any>(r.payload_json, {}),
    createdAt: String(r.created_at)
  };
}

export function rowGraphNode(row: Row): GraphNode {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    kind: String(r.kind),
    label: String(r.label),
    refId: r.ref_id ? String(r.ref_id) : null,
    confidence: Number(r.confidence || 1.0),
    metadata: parseJson<Record<string, unknown>>(r.metadata_json, {}),
    createdAt: String(r.created_at)
  };
}

export function rowGraphEdge(row: Row): GraphEdge {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    sourceNodeId: String(r.source_node_id),
    targetNodeId: String(r.target_node_id),
    kind: String(r.kind) as any,
    weight: Number(r.weight || 1),
    evidenceJson: parseJson<Record<string, unknown>>(r.evidence_json, {}),
    createdAt: String(r.created_at)
  };
}

export function rowQualitySource(row: Row): QualitySourceCatalogEntry {
  const r = row as any;
  const enabled = Number(r.enabled ?? 1) !== 0;
  return {
    id: String(r.id),
    name: String(r.name),
    url: String(r.url),
    category: String(r.category),
    accessType: String(r.access_type) as any,
    notes: String(r.notes || ""),
    queryStatus: r.query_status ? String(r.query_status) : (enabled ? "active_connector" : "inactive"),
    queryStrategy: r.query_strategy ? String(r.query_strategy) : "none",
    source: "user",
    enabled: enabled,
    createdAt: r.created_at ? String(r.created_at) : null,
    updatedAt: r.updated_at ? String(r.updated_at) : null
  };
}

export function rowNode(row: Row): GraphNode { return rowGraphNode(row); }
export function rowEdge(row: Row): GraphEdge { return rowGraphEdge(row); }

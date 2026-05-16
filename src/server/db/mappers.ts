import { parseJson } from "./index";
import {
  Artifact,
  ArtifactType,
  ArtifactVersion,
  AgentRun,
  AgentStep,
  ActivityLogRecord,
  AutonomyLevel,
  CitationRecord,
  ClaimRecord,
  DepthMode,
  DocumentRecord,
  EgressMode,
  Project,
  Source,
  SourceKind,
  SupportStatus,
  TaskRecord,
  ProviderCapabilitySetting,
  GraphNode,
  GraphEdge,
  SelectionRecord,
  NoteRecord,
  MarkupRecord,
  PluginInstallRecord,
  QualitySourceCatalogEntry,
  Passage,
  TrustLabel,
  LocateSourceType
} from "../../shared/types";

export type Row = Record<string, unknown>;

export function rowProject(row: Row): Project {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    description: row.description ? String(row.description) : null,
    defaultDepth: String(row.default_depth) as DepthMode,
    autonomyLevel: String(row.autonomy_level) as AutonomyLevel,
    egressMode: String(row.egress_mode || "allow_configured_providers") as EgressMode,
    archivedAt: row.archived_at ? String(row.archived_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowSource(row: Row): Source {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind) as SourceKind,
    title: String(row.title),
    uri: row.uri ? String(row.uri) : null,
    hash: row.hash ? String(row.hash) : null,
    trustLabel: String(row.trust_label) as TrustLabel,
    status: String(row.status),
    summary: row.summary ? String(row.summary) : null,
    metadata: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowDocument(row: Row): DocumentRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: String(row.source_id),
    title: String(row.title),
    kind: String(row.kind) as SourceKind,
    extractionMethod: String(row.extraction_method),
    wordCount: Number(row.word_count || 0),
    qualityScore: Number(row.quality_score || 1.0),
    rawPath: row.raw_path ? String(row.raw_path) : null,
    createdAt: String(row.created_at)
  };
}

export function rowPassage(row: Row): Passage {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: String(row.source_id),
    documentId: String(row.document_id),
    sectionId: row.section_id ? String(row.section_id) : null,
    ordinal: Number(row.ordinal || 0),
    heading: row.heading ? String(row.heading) : null,
    content: String(row.content),
    charStart: Number(row.char_start || 0),
    charEnd: Number(row.char_end || 0),
    tokenEstimate: Number(row.token_estimate || 0),
    embeddingJson: parseJson<number[]>(row.embedding_json, []),
    embeddingModel: row.embedding_model ? String(row.embedding_model) : null,
    embeddingProvider: row.embedding_provider ? String(row.embedding_provider) : null
  };
}

export function rowSelection(row: Row): SelectionRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    documentId: String(row.document_id),
    passageId: row.passage_id ? String(row.passage_id) : null,
    sourceId: row.source_id ? String(row.source_id) : null,
    selectedText: String(row.selected_text),
    contextBefore: String(row.context_before || ""),
    contextAfter: String(row.context_after || ""),
    charStart: row.char_start !== null ? Number(row.char_start) : null,
    charEnd: row.char_end !== null ? Number(row.char_end) : null,
    pageNumber: row.page_number !== null ? Number(row.page_number) : null,
    anchorJson: parseJson<Record<string, unknown>>(row.anchor_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowClaim(row: Row): ClaimRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    artifactId: row.artifact_id ? String(row.artifact_id) : null,
    sourceId: row.source_id ? String(row.source_id) : null,
    claimText: String(row.claim_text),
    supportStatus: String(row.support_status) as SupportStatus,
    trustLabel: String(row.trust_label) as TrustLabel,
    confidence: Number(row.confidence || 1.0),
    metadataJson: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowCitation(row: Row): CitationRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    artifactId: row.artifact_id ? String(row.artifact_id) : null,
    claimId: String(row.claim_id),
    sourceId: String(row.source_id),
    passageId: row.passage_id ? String(row.passage_id) : null,
    selectionId: row.selection_id ? String(row.selection_id) : null,
    citationText: String(row.citation_text || ""),
    metadataJson: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at)
  };
}

export function rowArtifact(row: Row): Artifact {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    title: String(row.title),
    type: String(row.type) as ArtifactType,
    content: String(row.content || ""),
    currentVersion: Number(row.current_version || 1),
    metadataJson: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    trustSummaryJson: parseJson<Record<string, unknown>>(row.trust_summary_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowArtifactVersion(row: Row): ArtifactVersion {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    artifactId: String(row.artifact_id),
    versionNumber: Number(row.version_number),
    content: String(row.content),
    promptJson: parseJson<Record<string, unknown>>(row.prompt_json, {}),
    providerJson: parseJson<Record<string, unknown>>(row.provider_json, {}),
    sourceCoverageJson: parseJson<Record<string, unknown>>(row.source_coverage_json, {}),
    createdAt: String(row.created_at)
  };
}

export function rowNote(row: Row): NoteRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    selectionId: row.selection_id ? String(row.selection_id) : null,
    title: String(row.title),
    content: String(row.content),
    body: String(row.body || ""),
    format: String(row.format || "markdown"),
    metadataJson: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowMarkup(row: Row): MarkupRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    targetKind: String(row.target_kind),
    targetId: row.target_id ? String(row.target_id) : null,
    markupType: String(row.markup_type) as MarkupRecord["markupType"],
    selectedText: row.selected_text ? String(row.selected_text) : null,
    body: String(row.body || ""),
    color: String(row.color || "teal"),
    anchorJson: parseJson<Record<string, unknown>>(row.anchor_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowTask(row: Row): TaskRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    title: String(row.title),
    status: String(row.status) as TaskRecord["status"],
    sourceRefJson: parseJson<Record<string, unknown>>(row.source_ref_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowActivityLog(row: Row): ActivityLogRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    eventType: String(row.event_type),
    message: String(row.message),
    refKind: row.ref_kind ? String(row.ref_kind) : null,
    refId: row.ref_id ? String(row.ref_id) : null,
    payloadJson: parseJson<Record<string, unknown>>(row.payload_json, {}),
    createdAt: String(row.created_at)
  };
}

export function rowAgentRun(row: Row): AgentRun {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    goal: String(row.goal),
    autonomyLevel: String(row.autonomy_level) as AutonomyLevel,
    status: String(row.status) as AgentRun["status"],
    budgetJson: parseJson<Record<string, unknown>>(row.budget_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowAgentStep(row: Row): AgentStep {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    role: String(row.role),
    status: String(row.status),
    inputJson: parseJson<Record<string, unknown>>(row.input_json, {}),
    outputJson: parseJson<Record<string, unknown>>(row.output_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: row.completed_at ? String(row.completed_at) : null
  };
}

export function rowProviderSetting(row: Row): ProviderCapabilitySetting {
  return {
    id: String(row.id),
    providerId: String(row.provider),
    capabilityId: String(row.capability),
    enabled: Boolean(row.enabled),
    settings: parseJson<Record<string, unknown>>(row.settings_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowPluginInstall(row: Row): PluginInstallRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    version: String(row.version),
    enabled: Boolean(row.enabled),
    permissions: parseJson<string[]>(row.permissions_json, []),
    capabilities: parseJson<string[]>(row.capabilities_json, []),
    manifest: parseJson<Record<string, unknown>>(row.manifest_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function rowGraphNode(row: Row): GraphNode {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind),
    label: String(row.label),
    refId: row.ref_id ? String(row.ref_id) : null,
    confidence: Number(row.confidence || 1.0),
    metadata: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at)
  };
}

export function rowGraphEdge(row: Row): GraphEdge {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceNodeId: String(row.source_node_id),
    targetNodeId: String(row.target_node_id),
    kind: String(row.kind) as GraphEdge["kind"],
    weight: Number(row.weight || 1),
    evidenceJson: parseJson<Record<string, unknown>>(row.evidence_json, {}),
    createdAt: String(row.created_at)
  };
}

export function rowQualitySource(row: Row): QualitySourceCatalogEntry {
  const enabled = Number(row.enabled ?? 1) !== 0;
  return {
    id: String(row.id),
    name: String(row.name),
    url: String(row.url),
    category: String(row.category),
    accessType: String(row.access_type),
    notes: String(row.notes || ""),
    queryStatus: row.query_status ? String(row.query_status) : (enabled ? "active_connector" : "inactive"),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined
  };
}

export function rowNode(row: Row): GraphNode {
  return rowGraphNode(row);
}

export function rowEdge(row: Row): GraphEdge {
  return rowGraphEdge(row);
}

export type SourceKind =
  | "pdf"
  | "web"
  | "text"
  | "markdown"
  | "docx"
  | "epub"
  | "transcript"
  | "audio"
  | "image"
  | "note";

export type DepthMode =
  | "child"
  | "student"
  | "practitioner"
  | "expert"
  | "socratic"
  | "analogy"
  | "executive";

export type AutonomyLevel = "assistive" | "guided" | "autonomous" | "full";

export type ArtifactType =
  | "deep-research-report"
  | "summary"
  | "briefing"
  | "faq"
  | "report"
  | "study-guide"
  | "timeline"
  | "comparison"
  | "glossary"
  | "mind-map"
  | "claim-evidence-tree"
  | "flashcards"
  | "quiz"
  | "audio-overview"
  | "audio-script"
  | "canvas";

export type MarkupType = "note" | "highlight" | "markup";

export type TrustLabel =
  | "primary_source"
  | "user_note"
  | "derived_summary"
  | "web_secondary"
  | "model_inference"
  | "unverified_claim";

export type SupportStatus =
  | "supported"
  | "weak"
  | "unsupported"
  | "conflicting"
  | "needs_verification";

export type GraphNodeKind =
  | "workspace"
  | "project"
  | "source"
  | "document"
  | "section"
  | "passage"
  | "selection"
  | "note"
  | "concept"
  | "entity"
  | "claim"
  | "artifact"
  | "task";

export type GraphEdgeKind =
  | "semantic_similarity"
  | "citation"
  | "contradiction"
  | "elaboration"
  | "prerequisite"
  | "example_of"
  | "appears_in"
  | "mentioned_with"
  | "created_from"
  | "supports"
  | "refutes"
  | "related";

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  defaultDepth: DepthMode;
  autonomyLevel: AutonomyLevel;
  createdAt: string;
  updatedAt: string;
}

export interface Source {
  id: string;
  projectId: string;
  kind: SourceKind;
  title: string;
  uri: string | null;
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
  createdAt: string;
}

export interface Passage {
  id: string;
  projectId: string;
  sourceId: string;
  documentId: string;
  ordinal: number;
  heading: string | null;
  content: string;
  charStart: number;
  charEnd: number;
  tokenEstimate: number;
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
}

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

export interface GraphNode {
  id: string;
  projectId: string;
  kind: GraphNodeKind;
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
  kind: GraphEdgeKind;
  weight: number;
  evidenceJson: Record<string, unknown>;
  createdAt: string;
}

export interface Artifact {
  id: string;
  projectId: string;
  type: ArtifactType;
  title: string;
  content: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface CitationRecord {
  id: string;
  projectId: string;
  sourceId: string;
  passageId: string | null;
  selectionId: string | null;
  artifactId: string | null;
  citationText: string;
  createdAt: string;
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

export interface NoteRecord {
  id: string;
  projectId: string;
  selectionId: string | null;
  title: string;
  body: string;
  format: string;
  createdAt: string;
  updatedAt: string;
}

export interface QualitySourceCatalogEntry {
  id: string;
  name: string;
  url: string;
  category: string;
  accessType: "public_api" | "crawlable_site" | "repository" | "reference";
  queryStatus: "active_connector" | "adapter_ready" | "site_search" | "metadata_enrichment" | "catalog_only";
  queryStrategy: "rest_json" | "atom_xml" | "oai_pmh" | "site_search" | "crawl" | "metadata_lookup" | "none";
  queryTemplate?: string;
  notes: string;
  source: "built_in" | "user";
  enabled: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ExcludedQualitySourceCatalogEntry {
  id: string;
  name: string;
  documentationUrl: string;
  exclusionReason: string;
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

export interface SearchResult {
  passageId: string;
  documentId: string;
  sourceId: string;
  title: string;
  content: string;
  score: number;
  reason: "lexical" | "vector" | "graph" | "hybrid";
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
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
}

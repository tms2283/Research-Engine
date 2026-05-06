import fs from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import * as cheerio from "cheerio";
import { PDFParse } from "pdf-parse";
import { CURRENT_SCHEMA_VERSION, getDb, json, nowIso, parseJson } from "./db/index";
import { FILES_DIR, providerEnv } from "./config";
import { APP_VERSION } from "./version";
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
  GraphEdge,
  GraphNode,
  MarkupRecord,
  NoteRecord,
  Passage,
  PluginInstallRecord,
  Project,
  ProjectBundle,
  QualitySourceCatalogEntry,
  SearchResult,
  SelectionRecord,
  Source,
  SourceKind,
  SupportStatus,
  TaskRecord
} from "../shared/types";
import {
  addQualitySourceSchema,
  chatSourcesSchema,
  createAgentRunSchema,
  createAudioOverviewSchema,
  createMarkupSchema,
  createProjectSchema,
  createSelectionSchema,
  createTaskSchema,
  discoverSourcesSchema,
  explainSelectionSchema,
  generateArtifactSchema,
  hybridSearchSchema,
  importProjectBundleSchema,
  ingestSourceSchema,
  pluginManifestSchema,
  updateClaimSchema,
  updateProjectSchema,
  updateSourceSchema,
  updateTaskSchema
} from "../shared/contracts";
import { clampText, countWords, estimateTokens, keywords, sourceTrustForUri, splitIntoPassages, titleFromText } from "./utils";
import { buildClaimCards, buildConceptCards, buildCoverageCard, buildPassageCards, buildSourceCard } from "./researchCards";
import { buildClaimEvidenceMatrixVisualSpec, buildConceptMapVisualSpec, buildLearningPathVisualSpec, buildSourceComparisonVisualSpec, buildSourceCoverageVisualSpec, buildSourceTimelineVisualSpec, listVisualSpecDefinitions } from "./visualSpecs";
import { normalizeTextQuality } from "./textQuality";
import { buildObsidianVault, type ObsidianNoteInput } from "./obsidianVault";
import {
  EXCLUDED_ACADEMIC_SOURCES,
  QUALITY_SOURCE_CATALOG,
  discoverAcademicIndexReport,
  normalizeQualitySourceInput
} from "./academicDiscovery";

type Row = Record<string, unknown>;
type DiscoveryProviderStatus = "succeeded" | "failed" | "empty";

interface DiscoveryProviderDiagnostic {
  sourceId: string;
  sourceName: string;
  status: DiscoveryProviderStatus;
  resultCount: number;
  error?: string;
}

function id(prefix: string) {
  return `${prefix}_${nanoid(12)}`;
}

function rowProject(row: Row): Project {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    description: row.description ? String(row.description) : null,
    defaultDepth: String(row.default_depth) as DepthMode,
    autonomyLevel: String(row.autonomy_level) as AutonomyLevel,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function rowSource(row: Row): Source {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind) as SourceKind,
    title: String(row.title),
    uri: row.uri ? String(row.uri) : null,
    trustLabel: String(row.trust_label) as Source["trustLabel"],
    status: String(row.status) as Source["status"],
    summary: row.summary ? String(row.summary) : null,
    metadata: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function rowDocument(row: Row): DocumentRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: String(row.source_id),
    title: String(row.title),
    kind: String(row.kind) as SourceKind,
    extractionMethod: String(row.extraction_method),
    wordCount: Number(row.word_count || 0),
    createdAt: String(row.created_at)
  };
}

function rowPassage(row: Row): Passage {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: String(row.source_id),
    documentId: String(row.document_id),
    ordinal: Number(row.ordinal || 0),
    heading: row.heading ? String(row.heading) : null,
    content: String(row.content),
    charStart: Number(row.char_start || 0),
    charEnd: Number(row.char_end || 0),
    tokenEstimate: Number(row.token_estimate || 0)
  };
}

function rowSelection(row: Row): SelectionRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: row.source_id ? String(row.source_id) : null,
    documentId: String(row.document_id),
    passageId: row.passage_id ? String(row.passage_id) : null,
    selectedText: String(row.selected_text),
    contextBefore: String(row.context_before || ""),
    contextAfter: String(row.context_after || ""),
    charStart: row.char_start === null || row.char_start === undefined ? null : Number(row.char_start),
    charEnd: row.char_end === null || row.char_end === undefined ? null : Number(row.char_end),
    pageNumber: row.page_number === null || row.page_number === undefined ? null : Number(row.page_number),
    anchorJson: parseJson<Record<string, unknown>>(row.anchor_json, {}),
    createdAt: String(row.created_at)
  };
}

function rowArtifact(row: Row): Artifact {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    type: String(row.type) as ArtifactType,
    title: String(row.title),
    content: String(row.content),
    trustSummaryJson: parseJson<Record<string, unknown>>(row.trust_summary_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function rowArtifactVersion(row: Row): ArtifactVersion {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    artifactId: String(row.artifact_id),
    versionNumber: Number(row.version_number || 1),
    content: String(row.content),
    promptJson: parseJson<Record<string, unknown>>(row.prompt_json, {}),
    providerJson: parseJson<Record<string, unknown>>(row.provider_json, {}),
    sourceCoverageJson: parseJson<Record<string, unknown>>(row.source_coverage_json, {}),
    createdAt: String(row.created_at)
  };
}

function rowClaim(row: Row): ClaimRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    artifactId: row.artifact_id ? String(row.artifact_id) : null,
    sourceId: row.source_id ? String(row.source_id) : null,
    claimText: String(row.claim_text),
    supportStatus: String(row.support_status) as ClaimRecord["supportStatus"],
    trustLabel: String(row.trust_label) as ClaimRecord["trustLabel"],
    confidence: Number(row.confidence || 0.5),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function rowCitation(row: Row): CitationRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    sourceId: String(row.source_id),
    passageId: row.passage_id ? String(row.passage_id) : null,
    selectionId: row.selection_id ? String(row.selection_id) : null,
    artifactId: row.artifact_id ? String(row.artifact_id) : null,
    citationText: String(row.citation_text),
    createdAt: String(row.created_at)
  };
}

function rowMarkup(row: Row): MarkupRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    targetKind: String(row.target_kind),
    targetId: row.target_id ? String(row.target_id) : null,
    markupType: String(row.markup_type) as MarkupRecord["markupType"],
    selectedText: row.selected_text ? String(row.selected_text) : null,
    body: String(row.body || ""),
    color: String(row.color || "gold"),
    anchorJson: parseJson<Record<string, unknown>>(row.anchor_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function rowTask(row: Row): TaskRecord {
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

function rowNote(row: Row): NoteRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    selectionId: row.selection_id ? String(row.selection_id) : null,
    title: String(row.title),
    body: String(row.body || ""),
    format: String(row.format || "markdown"),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function rowAgentRun(row: Row): AgentRun {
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

function rowAgentStep(row: Row): AgentStep {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    role: String(row.role) as AgentStep["role"],
    status: String(row.status) as AgentStep["status"],
    inputJson: parseJson<Record<string, unknown>>(row.input_json, {}),
    outputJson: parseJson<Record<string, unknown>>(row.output_json, {}),
    createdAt: String(row.created_at),
    completedAt: row.completed_at ? String(row.completed_at) : null
  };
}

function rowPluginInstall(row: Row): PluginInstallRecord {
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

function rowQualitySource(row: Row): QualitySourceCatalogEntry {
  return {
    id: String(row.id),
    name: String(row.name),
    url: String(row.url),
    category: String(row.category),
    accessType: String(row.access_type) as QualitySourceCatalogEntry["accessType"],
    queryStatus: "catalog_only",
    queryStrategy: "none",
    notes: String(row.notes || ""),
    source: "user",
    enabled: Boolean(row.enabled),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function rowNode(row: Row): GraphNode {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind) as GraphNode["kind"],
    label: String(row.label),
    refId: row.ref_id ? String(row.ref_id) : null,
    confidence: Number(row.confidence || 0.5),
    metadata: parseJson<Record<string, unknown>>(row.metadata_json, {}),
    createdAt: String(row.created_at)
  };
}

function rowEdge(row: Row): GraphEdge {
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

export function listProjects() {
  return getDb().prepare("select * from projects order by updated_at desc").all().map((row) => rowProject(row as Row));
}

export function createProject(input: unknown) {
  const parsed = createProjectSchema.parse(input);
  const db = getDb();
  const workspace = db.prepare("select id from workspaces order by created_at limit 1").get() as { id: string };
  const timestamp = nowIso();
  const projectId = id("prj");
  db.prepare(`
    insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(projectId, workspace.id, parsed.name, parsed.description ?? null, parsed.defaultDepth, parsed.autonomyLevel, timestamp, timestamp);
  ensureGraphNode(projectId, "project", parsed.name, projectId, 1, { defaultDepth: parsed.defaultDepth });
  return getProject(projectId);
}

export function getProject(projectId: string) {
  const row = getDb().prepare("select * from projects where id = ?").get(projectId) as Row | undefined;
  if (!row) throw new Error("Project not found");
  return rowProject(row);
}

export function updateProject(projectId: string, input: unknown) {
  const parsed = updateProjectSchema.parse(input);
  getProject(projectId);
  const db = getDb();
  const timestamp = nowIso();
  const current = getProject(projectId);
  const next = {
    name: parsed.name ?? current.name,
    description: parsed.description === undefined ? current.description : parsed.description,
    defaultDepth: parsed.defaultDepth ?? current.defaultDepth,
    autonomyLevel: parsed.autonomyLevel ?? current.autonomyLevel
  };

  db.prepare(`
    update projects
    set name = ?, description = ?, default_depth = ?, autonomy_level = ?, updated_at = ?
    where id = ?
  `).run(next.name, next.description ?? null, next.defaultDepth, next.autonomyLevel, timestamp, projectId);

  const graphUpdate = db.prepare(`
    update graph_nodes
    set label = ?, metadata_json = ?
    where project_id = ? and kind = 'project' and ref_id = ?
  `).run(next.name, json({ defaultDepth: next.defaultDepth, autonomyLevel: next.autonomyLevel }), projectId, projectId);
  if (!graphUpdate.changes) {
    ensureGraphNode(projectId, "project", next.name, projectId, 1, {
      defaultDepth: next.defaultDepth,
      autonomyLevel: next.autonomyLevel
    });
  }

  return getProject(projectId);
}

export function deleteProject(projectId: string) {
  getProject(projectId);
  getDb().prepare("delete from projects where id = ?").run(projectId);
  return { projectId, deleted: true };
}

export function listSources(projectId: string) {
  return getDb().prepare("select * from sources where project_id = ? order by created_at desc").all(projectId).map((row) => rowSource(row as Row));
}

export function getSource(sourceId: string) {
  const row = getDb().prepare("select * from sources where id = ?").get(sourceId) as Row | undefined;
  if (!row) throw new Error("Source not found");
  return rowSource(row);
}

export function updateSource(sourceId: string, input: unknown) {
  const parsed = updateSourceSchema.parse(input);
  const current = getSource(sourceId);
  const timestamp = nowIso();
  const next = {
    title: parsed.title ?? current.title,
    uri: parsed.uri === undefined ? current.uri : parsed.uri,
    trustLabel: parsed.trustLabel ?? current.trustLabel,
    summary: parsed.summary === undefined ? current.summary : parsed.summary,
    metadata: parsed.metadata ? { ...current.metadata, ...parsed.metadata } : current.metadata
  };
  const db = getDb();
  db.prepare(`
    update sources
    set title = ?, uri = ?, trust_label = ?, summary = ?, metadata_json = ?, updated_at = ?
    where id = ?
  `).run(next.title, next.uri, next.trustLabel, next.summary, json(next.metadata), timestamp, sourceId);
  db.prepare("update documents set title = ? where source_id = ?").run(next.title, sourceId);
  db.prepare("update passage_fts set title = ? where source_id = ?").run(next.title, sourceId);
  db.prepare("update graph_nodes set label = ? where project_id = ? and kind = 'source' and ref_id = ?").run(next.title, current.projectId, sourceId);
  return getSource(sourceId);
}

export function deleteSource(sourceId: string) {
  const source = getSource(sourceId);
  getDb().prepare("delete from sources where id = ?").run(sourceId);
  return { sourceId, projectId: source.projectId, deleted: true };
}

export function listDocuments(projectId: string) {
  return getDb().prepare("select * from documents where project_id = ? order by created_at desc").all(projectId).map((row) => rowDocument(row as Row));
}

export function getDocument(documentId: string) {
  const db = getDb();
  const row = db.prepare("select * from documents where id = ?").get(documentId) as Row | undefined;
  if (!row) throw new Error("Document not found");
  const document = rowDocument(row);
  const passages = db.prepare("select * from passages where document_id = ? order by ordinal").all(documentId).map((item) => rowPassage(item as Row));
  const source = db.prepare("select * from sources where id = ?").get(document.sourceId) as Row | undefined;
  return { document, source: source ? rowSource(source) : null, passages };
}

export function getResearchCards(projectId: string) {
  getProject(projectId);
  const db = getDb();
  const sources = listSources(projectId);
  const documents = listDocuments(projectId);
  const passages = db.prepare("select * from passages where project_id = ? order by source_id, ordinal")
    .all(projectId)
    .map((row) => rowPassage(row as Row));
  const sourceCards = sources.map((source) => buildSourceCard(source, documents, passages));
  const passageCards = buildPassageCards(passages, sources);
  const claimCards = buildClaimCards(listClaims(projectId), listCitations(projectId));
  const conceptCards = buildConceptCards(sourceCards, passageCards);
  return {
    cardSetVersion: 1,
    projectId,
    sourceCards,
    passageCards,
    claimCards,
    conceptCards,
    coverageCard: buildCoverageCard(projectId, sourceCards)
  };
}

export function getSourceCoverageVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceCoverageVisualSpec(cards.coverageCard, cards.sourceCards);
}

export function getVisualSpecDefinitions() {
  return {
    registryVersion: 1,
    visualSpecs: listVisualSpecDefinitions()
  };
}

export function getConceptMapVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildConceptMapVisualSpec(cards.sourceCards);
}

export function getClaimEvidenceMatrixVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildClaimEvidenceMatrixVisualSpec(cards.claimCards, cards.sourceCards);
}

export function getLearningPathVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildLearningPathVisualSpec(cards.conceptCards);
}

export function getSourceComparisonVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceComparisonVisualSpec(cards.sourceCards);
}

export function getSourceTimelineVisualSpec(projectId: string) {
  const cards = getResearchCards(projectId);
  return buildSourceTimelineVisualSpec(cards.sourceCards);
}

export function listArtifacts(projectId: string) {
  return getDb().prepare("select * from artifacts where project_id = ? order by updated_at desc").all(projectId).map((row) => rowArtifact(row as Row));
}

export function listArtifactVersions(projectId: string, artifactId?: string) {
  if (artifactId) {
    return getDb().prepare(`
      select * from artifact_versions
      where project_id = ? and artifact_id = ?
      order by version_number desc, created_at desc
    `).all(projectId, artifactId).map((row) => rowArtifactVersion(row as Row));
  }
  return getDb().prepare(`
    select * from artifact_versions
    where project_id = ?
    order by created_at desc
    limit 500
  `).all(projectId).map((row) => rowArtifactVersion(row as Row));
}

export function listSelections(projectId: string) {
  return getDb().prepare("select * from selections where project_id = ? order by created_at desc limit 50").all(projectId).map((row) => rowSelection(row as Row));
}

export function listMarkups(projectId: string) {
  return getDb().prepare("select * from markups where project_id = ? order by updated_at desc limit 200").all(projectId).map((row) => rowMarkup(row as Row));
}

export function listClaims(projectId: string) {
  return getDb().prepare(`
    select * from claims
    where project_id = ?
    order by
      case support_status
        when 'needs_verification' then 0
        when 'conflicting' then 1
        when 'weak' then 2
        when 'unsupported' then 3
        else 4
      end,
      updated_at desc
    limit 300
  `).all(projectId).map((row) => rowClaim(row as Row));
}

export function listCitations(projectId: string) {
  return getDb().prepare(`
    select * from citations
    where project_id = ?
    order by created_at desc
    limit 300
  `).all(projectId).map((row) => rowCitation(row as Row));
}

export function listTasks(projectId: string) {
  return getDb().prepare(`
    select * from tasks
    where project_id = ?
    order by
      case status when 'open' then 0 when 'blocked' then 1 else 2 end,
      updated_at desc
    limit 200
  `).all(projectId).map((row) => rowTask(row as Row));
}

export function listQualitySourceCatalog() {
  const builtIn: QualitySourceCatalogEntry[] = QUALITY_SOURCE_CATALOG.map((source) => ({
    id: source.id,
    name: source.name,
    url: source.url,
    category: source.category,
    accessType: source.accessType,
    queryStatus: source.queryStatus,
    queryStrategy: source.queryStrategy,
    queryTemplate: source.queryTemplate,
    notes: source.qualityNote,
    source: "built_in",
    enabled: true,
    createdAt: null,
    updatedAt: null
  }));
  const user = getDb().prepare("select * from quality_sources where enabled = 1 order by updated_at desc, name").all().map((row) => rowQualitySource(row as Row));
  return {
    registryVersion: 1,
    sources: [...user, ...builtIn],
    excludedSources: EXCLUDED_ACADEMIC_SOURCES
  };
}

export function addQualitySource(input: unknown) {
  const parsed = addQualitySourceSchema.parse(input);
  const normalized = normalizeQualitySourceInput(parsed);
  const timestamp = nowIso();
  const sourceId = id("qsrc");
  getDb().prepare(`
    insert into quality_sources (id, name, url, category, access_type, notes, enabled, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    sourceId,
    normalized.name,
    normalized.url,
    normalized.category,
    normalized.accessType,
    normalized.notes,
    timestamp,
    timestamp
  );
  return rowQualitySource(getDb().prepare("select * from quality_sources where id = ?").get(sourceId) as Row);
}

export function providerStatus() {
  return {
    providerStatusVersion: 1,
    gemini: {
      configured: Boolean(providerEnv.geminiApiKey),
      capabilities: ["selection_explain", "source_chat", "artifact_generation", "audio_script"]
    },
    elevenLabs: {
      configured: Boolean(providerEnv.elevenLabsApiKey),
      capabilities: ["audio_overview_mp3"],
      model: providerEnv.elevenLabsModel,
      voicesConfigured: Boolean(providerEnv.elevenLabsVoiceA && providerEnv.elevenLabsVoiceB)
    },
    tavily: {
      configured: Boolean(providerEnv.tavilyApiKey),
      capabilities: ["web_discovery"]
    },
    localFallback: {
      configured: true,
      capabilities: ["offline_ingest", "deterministic_explain", "deterministic_artifacts", "script_only_audio"]
    }
  };
}

export async function discoverSources(input: unknown) {
  const parsed = discoverSourcesSchema.parse(input);
  if (parsed.sourceMode === "academic") {
    const academic = await discoverAcademicIndexReport(parsed.query, parsed.maxResults, { sourceIds: parsed.sourceIds });
    if (academic.results.length) return academic;
    return {
      results: [{
        title: `Academic seed: ${parsed.query}`,
        uri: null,
        description: "No academic index result was available. Add a DOI, abstract, PDF, or pasted source text to continue.",
        content: "",
        kind: "text" as const,
        trustLabel: "user_note"
      }],
      diagnostics: academic.diagnostics
    };
  }

  const apiKey = providerEnv.tavilyApiKey;
  const providers: DiscoveryProviderDiagnostic[] = [];
  if (apiKey) {
    try {
      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          query: parsed.query,
          max_results: parsed.maxResults,
          search_depth: "advanced"
        }),
        signal: AbortSignal.timeout(18000)
      });
      if (response.ok) {
        const data = await response.json() as { results?: Array<{ title?: string; url?: string; content?: string }> };
        const results = (data.results ?? []).filter((r) => r.title && r.url).map((r) => ({
          title: r.title!,
          uri: r.url!,
          description: r.content || "",
          kind: "web" as const,
          trustLabel: sourceTrustForUri(r.url)
        }));
        providers.push({
          sourceId: "tavily",
          sourceName: "Tavily Search",
          status: results.length ? "succeeded" : "empty",
          resultCount: results.length
        });
        if (results.length) return { results, diagnostics: discoveryDiagnostics(providers, results.length ? ["tavily"] : []) };
      }
      providers.push({
        sourceId: "tavily",
        sourceName: "Tavily Search",
        status: "failed",
        resultCount: 0,
        error: `HTTP ${response.status}`
      });
    } catch {
      providers.push({
        sourceId: "tavily",
        sourceName: "Tavily Search",
        status: "failed",
        resultCount: 0,
        error: "Search request failed or timed out."
      });
      // Deterministic fallbacks below keep the local app useful without provider setup.
    }
  } else {
    providers.push({
      sourceId: "tavily",
      sourceName: "Tavily Search",
      status: "empty",
      resultCount: 0,
      error: "TAVILY_API_KEY is not configured."
    });
  }

  if (parsed.sourceMode === "all") {
    const academic = await discoverAcademicIndexReport(parsed.query, Math.min(4, parsed.maxResults), { sourceIds: parsed.sourceIds });
    if (academic.results.length) return academic;
  }

  const wiki = await wikipediaFallback(parsed.query, parsed.maxResults);
  providers.push({
    sourceId: "wikipedia",
    sourceName: "Wikipedia Search API",
    status: wiki.length ? "succeeded" : "empty",
    resultCount: wiki.length
  });
  if (wiki.length) return { results: wiki, diagnostics: discoveryDiagnostics(providers, ["wikipedia"]) };
  return {
    results: [{
      title: `Manual research seed: ${parsed.query}`,
      uri: null,
      description: "No external discovery provider was available. Add pasted text or a URL to continue locally.",
      kind: "text" as const,
      trustLabel: "user_note"
    }],
    diagnostics: discoveryDiagnostics(providers, [])
  };
}

function discoveryDiagnostics(providers: DiscoveryProviderDiagnostic[], representedProviderIds: string[]) {
  const coverageGaps = [];
  if (!representedProviderIds.length) {
    coverageGaps.push({
      kind: "no_results",
      label: "No connector results",
      detail: "The selected web connectors did not return usable source records for this query."
    });
  }
  const failed = providers.filter((provider) => provider.status === "failed");
  if (failed.length) {
    coverageGaps.push({
      kind: "provider_failed",
      label: "Some connectors failed",
      detail: `${failed.length} discovery connector${failed.length === 1 ? "" : "s"} failed or timed out.`
    });
  }
  return {
    providers,
    coverageGaps,
    redundantRecordCount: 0,
    uniqueProviderCount: new Set(representedProviderIds).size,
    selectedProviderCount: providers.length
  };
}

async function wikipediaFallback(query: string, limit: number) {
  try {
    const url = new URL("https://en.wikipedia.org/w/api.php");
    url.searchParams.set("action", "query");
    url.searchParams.set("list", "search");
    url.searchParams.set("srsearch", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("srlimit", String(limit));
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) return [];
    const data = await response.json() as { query?: { search?: Array<{ title: string; snippet: string }> } };
    return (data.query?.search ?? []).map((item) => ({
      title: item.title,
      uri: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
      description: item.snippet.replace(/<[^>]+>/g, ""),
      kind: "web" as const,
      trustLabel: "web_secondary"
    }));
  } catch {
    return [];
  }
}

export async function ingestSource(input: unknown) {
  const parsed = ingestSourceSchema.parse(input);
  const db = getDb();
  const project = getProject(parsed.projectId);
  const timestamp = nowIso();
  let content = parsed.content || "";
  let extractionMethod = "provided_text";
  let title = parsed.title || "";

  if (parsed.uri && parsed.kind === "web") {
    const fetched = await fetchReadableText(parsed.uri);
    content = fetched.text;
    title = title || fetched.title || parsed.uri;
    extractionMethod = fetched.method;
  }

  if (parsed.kind === "pdf") {
    const extracted = parsed.uri
      ? await fetchPdfText(parsed.uri)
      : await extractPdfTextFromPayload(content);
    content = extracted.text;
    title = title || parsed.title || extracted.title || "PDF Source";
    extractionMethod = extracted.method;
  }

  const textQuality = normalizeTextQuality(content);
  content = textQuality.text;

  if (!content.trim()) throw new Error("No readable content found for source");
  title = title || titleFromText(content, parsed.uri || "Untitled Source");
  const sourceId = id("src");
  const documentId = id("doc");
  const trustLabel = sourceTrustForUri(parsed.uri);
  const summary = summarizeText(content);
  const metadata = {
    ...(parsed.metadata ?? {}),
    ...(textQuality.warnings.length ? {
      textQualityWarnings: textQuality.warnings,
      textRepairApplied: textQuality.warnings.includes("repaired_latin1_utf8_mojibake")
    } : {})
  };

  const tx = db.transaction(() => {
    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(sourceId, project.id, parsed.kind, title, parsed.uri ?? null, trustLabel, "ready", summary, json(metadata), timestamp, timestamp);

    db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, raw_path, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(documentId, project.id, sourceId, title, parsed.kind, extractionMethod, countWords(content), null, timestamp);

    const chunks = splitIntoPassages(content);
    const insertPassage = db.prepare(`
      insert into passages (id, project_id, source_id, document_id, section_id, ordinal, heading, content, char_start, char_end, token_estimate, embedding_json)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertFts = db.prepare(`
      insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
      values (?, ?, ?, ?, ?, ?)
    `);
    chunks.forEach((chunk, index) => {
      const passageId = id("pas");
      insertPassage.run(
        passageId,
        project.id,
        sourceId,
        documentId,
        null,
        index,
        index === 0 ? title : null,
        chunk.content,
        chunk.charStart,
        chunk.charEnd,
        estimateTokens(chunk.content),
        json(simpleEmbedding(chunk.content))
      );
      insertFts.run(passageId, project.id, documentId, sourceId, title, chunk.content);
    });

    const projectNode = ensureGraphNode(project.id, "project", project.name, project.id, 1, {});
    const sourceNode = ensureGraphNode(project.id, "source", title, sourceId, 0.95, { uri: parsed.uri ?? null, trustLabel });
    ensureGraphEdge(project.id, projectNode.id, sourceNode.id, "created_from", 1, { sourceId });
    for (const term of keywords(content, 10)) {
      const conceptNode = ensureGraphNode(project.id, "concept", term, null, 0.6, { extractedFrom: sourceId });
      ensureGraphEdge(project.id, sourceNode.id, conceptNode.id, "appears_in", 0.5, { sourceId });
    }
  });

  tx();
  return { source: rowSource(db.prepare("select * from sources where id = ?").get(sourceId) as Row), document: getDocument(documentId).document };
}

async function fetchReadableText(uri: string) {
  const url = new URL(uri);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only http(s) URLs are allowed");
  if (isBlockedHost(url.hostname)) throw new Error("That URL is not allowed for local security reasons");
  const response = await fetch(url, {
    headers: { "user-agent": "ResearchCommandCenter/2.0" },
    signal: AbortSignal.timeout(18000)
  });
  if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
  const type = response.headers.get("content-type") || "";
  const body = await response.text();
  if (type.includes("html") || body.includes("<html")) {
    const $ = cheerio.load(body);
    $("script,style,nav,header,footer,aside,form,noscript").remove();
    const title = $("title").first().text().trim() || $("h1").first().text().trim() || url.hostname;
    const main = $("article").text() || $("main").text() || $("body").text();
    return { title, text: normalizeExtractedText(main), method: "cheerio_readability_fallback" };
  }
  return { title: url.hostname, text: normalizeExtractedText(body), method: "plain_text_fetch" };
}

async function fetchPdfText(uri: string) {
  const url = new URL(uri);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only http(s) PDF URLs are allowed");
  if (isBlockedHost(url.hostname)) throw new Error("That PDF URL is not allowed for local security reasons");
  const response = await fetch(url, {
    headers: { "user-agent": "ResearchCommandCenter/2.0" },
    signal: AbortSignal.timeout(24000)
  });
  if (!response.ok) throw new Error(`PDF fetch failed: ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  return extractPdfText(buffer, "pdf_parse_url");
}

async function extractPdfTextFromPayload(payload: string) {
  const buffer = decodePdfPayload(payload);
  if (!buffer) throw new Error("PDF ingestion expects a PDF upload payload or a PDF URL");
  return extractPdfText(buffer, "pdf_parse_upload");
}

async function extractPdfText(data: Buffer, method: string) {
  if (data.byteLength > 30 * 1024 * 1024) throw new Error("PDF is larger than the 30 MB local ingestion limit");
  const parser = new PDFParse({ data });
  try {
    const result = await parser.getText();
    const text = normalizeExtractedText(result.text || "");
    if (!text) throw new Error("No selectable text could be extracted from that PDF");
    return { title: "PDF Source", text, method };
  } finally {
    await parser.destroy();
  }
}

function decodePdfPayload(payload: string) {
  const trimmed = payload.trim();
  const base64 = trimmed.startsWith("data:")
    ? trimmed.slice(trimmed.indexOf(",") + 1)
    : trimmed;
  if (!base64 || !/^[a-z0-9+/=\s]+$/i.test(base64)) return null;
  return Buffer.from(base64.replace(/\s+/g, ""), "base64");
}

function isBlockedHost(hostname: string) {
  const lower = hostname.toLowerCase();
  return lower === "localhost" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    /^127\./.test(lower) ||
    /^10\./.test(lower) ||
    /^192\.168\./.test(lower) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(lower) ||
    lower === "169.254.169.254";
}

function normalizeExtractedText(text: string) {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]*/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.split(/\s+/).length >= 4)
    .join("\n\n")
    .trim()
    .slice(0, 200000);
}

function summarizeText(text: string) {
  const words = text.trim().split(/\s+/).slice(0, 64).join(" ");
  return `${words}${countWords(text) > 64 ? "..." : ""}`;
}

function simpleEmbedding(text: string) {
  const vector = new Array<number>(32).fill(0);
  for (const [index, char] of [...text.toLowerCase()].entries()) {
    vector[index % vector.length] += char.charCodeAt(0) / 255;
  }
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => Number((value / length).toFixed(5)));
}

export function createSelection(input: unknown) {
  const parsed = createSelectionSchema.parse(input);
  const db = getDb();
  const doc = db.prepare("select * from documents where id = ? and project_id = ?").get(parsed.documentId, parsed.projectId) as Row | undefined;
  if (!doc) throw new Error("Document not found");
  const timestamp = nowIso();
  const selectionId = id("sel");
  const sourceId = String(doc.source_id);
  db.prepare(`
    insert into selections (id, project_id, source_id, document_id, passage_id, selected_text, context_before, context_after, char_start, char_end, page_number, anchor_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    selectionId,
    parsed.projectId,
    sourceId,
    parsed.documentId,
    parsed.passageId ?? null,
    parsed.selectedText,
    parsed.contextBefore,
    parsed.contextAfter,
    parsed.charStart ?? null,
    parsed.charEnd ?? null,
    parsed.pageNumber ?? null,
    json(parsed.anchorJson ?? {}),
    timestamp
  );
  db.prepare("insert into highlights (id, project_id, selection_id, color, note, created_at) values (?, ?, ?, ?, ?, ?)")
    .run(id("hlt"), parsed.projectId, selectionId, "gold", null, timestamp);

  const selectionNode = ensureGraphNode(parsed.projectId, "selection", clampText(parsed.selectedText, 80), selectionId, 0.9, { documentId: parsed.documentId });
  if (parsed.passageId) {
    const passageNode = ensureGraphNode(parsed.projectId, "passage", `Passage ${parsed.passageId.slice(-4)}`, parsed.passageId, 0.8, {});
    ensureGraphEdge(parsed.projectId, passageNode.id, selectionNode.id, "created_from", 1, { passageId: parsed.passageId });
  }
  for (const term of keywords(parsed.selectedText, 6)) {
    const conceptNode = ensureGraphNode(parsed.projectId, "concept", term, null, 0.7, { extractedFrom: selectionId });
    ensureGraphEdge(parsed.projectId, selectionNode.id, conceptNode.id, "elaboration", 0.75, { selectionId });
  }

  return getSelection(selectionId);
}

export function getSelection(selectionId: string) {
  const row = getDb().prepare("select * from selections where id = ?").get(selectionId) as Row | undefined;
  if (!row) throw new Error("Selection not found");
  return rowSelection(row);
}

export async function explainSelection(input: unknown) {
  const parsed = explainSelectionSchema.parse(input);
  const db = getDb();
  const selection = parsed.selectionId ? getSelection(parsed.selectionId) : null;
  const text = selection?.selectedText || parsed.text || "";
  const context = selection ? `${selection.contextBefore}\n${selection.selectedText}\n${selection.contextAfter}` : text;
  const related = hybridSearch({ projectId: parsed.projectId, query: text, limit: 5 });
  const content = await providerExplain(text, context, parsed.depthMode, parsed.goal, related);
  const timestamp = nowIso();
  const explanationId = id("exp");
  db.prepare(`
    insert into explanation_variants (id, project_id, selection_id, depth_mode, content, model_provider, model_name, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    explanationId,
    parsed.projectId,
    selection?.id ?? null,
    parsed.depthMode,
    content,
    providerEnv.geminiApiKey || providerEnv.openaiApiKey ? "configured-provider" : "local-fallback",
    providerEnv.openaiModel || "deterministic-depth-template",
    json({ relatedPassageIds: related.map((item) => item.passageId) }),
    timestamp
  );
  return { id: explanationId, content, related };
}

async function providerExplain(text: string, context: string, depth: DepthMode, goal: string | undefined, related: SearchResult[]) {
  const sourceList = related.map((item, index) => `[S${index + 1}] ${item.title}: ${clampText(item.content, 260)}`).join("\n");
  const prompt = [
    `Explain the selected text in ${depth} mode.`,
    goal ? `User goal: ${goal}` : "",
    `Selected text: ${text}`,
    `Context: ${context}`,
    sourceList ? `Related source passages:\n${sourceList}` : "",
    "Return a concise, source-grounded explanation with caveats."
  ].filter(Boolean).join("\n\n");

  const gemini = await callGemini(prompt, { temperature: 0.35, maxOutputTokens: 900 });
  if (gemini) return gemini;

  return fallbackExplanation(text, depth, related);
}

async function callGemini(prompt: string, options?: { temperature?: number; maxOutputTokens?: number }) {
  if (!providerEnv.geminiApiKey) return null;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${providerEnv.geminiApiKey}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: options?.temperature ?? 0.3,
          maxOutputTokens: options?.maxOutputTokens ?? 1200
        }
      }),
      signal: AbortSignal.timeout(30000)
    });
    const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const output = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n").trim();
    if (response.ok && output) return output;
  } catch {
    return null;
  }
  return null;
}

function fallbackExplanation(text: string, depth: DepthMode, related: SearchResult[]) {
  const base = clampText(text, 420);
  const sources = related.slice(0, 3).map((item, index) => `[S${index + 1}] ${item.title}`).join(", ");
  const sourceNote = sources ? `\n\nSource trail: ${sources}.` : "\n\nSource trail: no related passages found yet.";
  const caveat = "\n\nCaveat: this is a local deterministic explanation. Add a model provider key for richer reasoning.";
  const map: Record<DepthMode, string> = {
    child: `Simple idea: "${base}" means there is one important piece of information we should keep track of. Think of it like putting a sticky note on the exact sentence that matters, then asking what it means in plain words.`,
    student: `Study explanation: "${base}" is a selected passage worth understanding in context. The key move is to define the main terms, connect them to the surrounding source, and check whether the source directly supports any claim you make from it.`,
    practitioner: `Applied explanation: "${base}" should be converted into an operational note: what decision it informs, what evidence it provides, what uncertainty remains, and what follow-up source would make it more reliable.`,
    expert: `Technical explanation: "${base}" is a source-bound evidence span. Treat it as an addressable object with provenance, passage context, extraction metadata, and possible graph edges to claims, entities, and concepts.`,
    socratic: `Questions to investigate: What claim does "${base}" actually support? Which term needs definition? What source would challenge it? What would change if the surrounding paragraph said the opposite?`,
    analogy: `Analogy: this selection is a specimen under a microscope. The passage is the slide, the citation is the label, the graph is the lab notebook, and the explanation is the observation you can revisit later.`,
    executive: `Executive read: "${base}" matters if it changes a conclusion, risk, or next action. Capture the source, summarize the implication, and flag any evidence gap before using it in a final artifact.`
  };
  return `${map[depth]}${sourceNote}${caveat}`;
}

export function hybridSearch(input: unknown): SearchResult[] {
  const parsed = hybridSearchSchema.parse(input);
  const db = getDb();
  const ftsQuery = parsed.query.replace(/["']/g, " ").trim().split(/\s+/).filter(Boolean).map((part) => `${part}*`).join(" OR ");
  let rows: Row[] = [];
  if (ftsQuery) {
    try {
      rows = db.prepare(`
        select p.id as passage_id, p.document_id, p.source_id, d.title, p.content, bm25(passage_fts) as rank
        from passage_fts
        join passages p on p.id = passage_fts.passage_id
        join documents d on d.id = p.document_id
        where passage_fts match ? and p.project_id = ?
        order by rank limit ?
      `).all(ftsQuery, parsed.projectId, parsed.limit) as Row[];
    } catch {
      rows = [];
    }
  }
  if (!rows.length) {
    rows = db.prepare(`
      select p.id as passage_id, p.document_id, p.source_id, d.title, p.content, 1 as rank
      from passages p
      join documents d on d.id = p.document_id
      where p.project_id = ? and lower(p.content) like lower(?)
      order by p.ordinal limit ?
    `).all(parsed.projectId, `%${parsed.query}%`, parsed.limit) as Row[];
  }
  return rows.map((row, index) => ({
    passageId: String(row.passage_id),
    documentId: String(row.document_id),
    sourceId: String(row.source_id),
    title: String(row.title),
    content: String(row.content),
    score: Math.max(0.1, 1 - index * 0.08),
    reason: "hybrid"
  }));
}

export function graphNeighborhood(projectId: string, refId?: string, limit = 80) {
  const db = getDb();
  if (refId) {
    const center = db.prepare("select * from graph_nodes where project_id = ? and (ref_id = ? or id = ?) limit 1").get(projectId, refId, refId) as Row | undefined;
    if (!center) return { nodes: [], edges: [] };
    const centerId = String(center.id);
    const edgeRows = db.prepare(`
      select * from graph_edges
      where project_id = ? and (source_node_id = ? or target_node_id = ?)
      order by weight desc limit ?
    `).all(projectId, centerId, centerId, limit) as Row[];
    const ids = new Set<string>([centerId]);
    edgeRows.forEach((edge) => {
      ids.add(String(edge.source_node_id));
      ids.add(String(edge.target_node_id));
    });
    const placeholders = [...ids].map(() => "?").join(",");
    const nodeRows = db.prepare(`select * from graph_nodes where id in (${placeholders})`).all(...ids) as Row[];
    return { nodes: nodeRows.map(rowNode), edges: edgeRows.map(rowEdge) };
  }
  const nodeRows = db.prepare("select * from graph_nodes where project_id = ? order by created_at desc limit ?").all(projectId, limit) as Row[];
  const edgeRows = db.prepare("select * from graph_edges where project_id = ? order by created_at desc limit ?").all(projectId, limit) as Row[];
  return { nodes: nodeRows.map(rowNode), edges: edgeRows.map(rowEdge) };
}

export function ensureGraphNode(
  projectId: string,
  kind: GraphNode["kind"],
  label: string,
  refId: string | null,
  confidence: number,
  metadata: Record<string, unknown>
) {
  const db = getDb();
  const existing = refId
    ? db.prepare("select * from graph_nodes where project_id = ? and kind = ? and ref_id = ? limit 1").get(projectId, kind, refId) as Row | undefined
    : db.prepare("select * from graph_nodes where project_id = ? and kind = ? and lower(label) = lower(?) limit 1").get(projectId, kind, label) as Row | undefined;
  if (existing) return rowNode(existing);
  const nodeId = id("gn");
  db.prepare(`
    insert into graph_nodes (id, project_id, kind, label, ref_id, confidence, metadata_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(nodeId, projectId, kind, label, refId, confidence, json(metadata), nowIso());
  return rowNode(db.prepare("select * from graph_nodes where id = ?").get(nodeId) as Row);
}

export function ensureGraphEdge(
  projectId: string,
  sourceNodeId: string,
  targetNodeId: string,
  kind: GraphEdge["kind"],
  weight: number,
  evidence: Record<string, unknown>
) {
  const db = getDb();
  const existing = db.prepare(`
    select * from graph_edges where project_id = ? and source_node_id = ? and target_node_id = ? and kind = ? limit 1
  `).get(projectId, sourceNodeId, targetNodeId, kind) as Row | undefined;
  if (existing) return rowEdge(existing);
  const edgeId = id("ge");
  db.prepare(`
    insert into graph_edges (id, project_id, source_node_id, target_node_id, kind, weight, evidence_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(edgeId, projectId, sourceNodeId, targetNodeId, kind, weight, json(evidence), nowIso());
  return rowEdge(db.prepare("select * from graph_edges where id = ?").get(edgeId) as Row);
}

export async function generateArtifact(input: unknown) {
  const parsed = generateArtifactSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const selection = parsed.selectionId ? getSelection(parsed.selectionId) : null;
  const query = selection?.selectedText || parsed.instructions || parsed.type;
  const passages = parsed.sourceIds?.length
    ? passagesForSources(parsed.projectId, parsed.sourceIds, 18)
    : hybridSearch({ projectId: parsed.projectId, query, limit: parsed.type === "deep-research-report" ? 18 : 8 });
  const cards = getResearchCards(parsed.projectId);
  const title = parsed.title || artifactTitle(parsed.type, selection?.selectedText);
  const generated = await providerArtifactContent(parsed.type, title, selection?.selectedText ?? "", passages, parsed.instructions, cards);
  const content = generated.content;
  const artifactId = id("art");
  const trust = {
    usedSourceCount: new Set(passages.map((p) => p.sourceId)).size,
    citedPassageCount: passages.length,
    weakClaims: parsed.type === "report" ? 1 : 0,
    generatedAt: timestamp,
    status: "draft_with_source_trail",
    provider: generated.provider.provider
  };
  db.prepare(`
    insert into artifacts (id, project_id, type, title, content, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(artifactId, parsed.projectId, parsed.type, title, content, json(trust), timestamp, timestamp);
  const artifactNode = ensureGraphNode(parsed.projectId, "artifact", title, artifactId, 0.8, { type: parsed.type });
  db.prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id("av"),
    parsed.projectId,
    artifactId,
    1,
    content,
    json({
      type: parsed.type,
      instructions: parsed.instructions ?? null,
      cardSetVersion: cards.cardSetVersion,
      cardContext: {
        sourceCardCount: cards.sourceCards.length,
        passageCardCount: cards.passageCards.length,
        claimCardCount: cards.claimCards.length,
        conceptCardCount: cards.conceptCards.length,
        coverageGaps: cards.coverageCard.coverageGaps.map((gap) => gap.kind)
      }
    }),
    json(generated.provider),
    json({
      passageIds: passages.map((p) => p.passageId),
      sourceIds: [...new Set(passages.map((p) => p.sourceId))],
      sourceCardIds: cards.sourceCards.map((card) => card.sourceId),
      passageCardIds: cards.passageCards.map((card) => card.passageId),
      claimCardIds: cards.claimCards.map((card) => card.claimId),
      conceptCardIds: cards.conceptCards.map((card) => card.conceptId)
    }),
    timestamp
  );
  passages.slice(0, 5).forEach((passage, index) => {
    db.prepare(`
      insert into citations (id, project_id, source_id, passage_id, selection_id, artifact_id, citation_text, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id("cit"), parsed.projectId, passage.sourceId, passage.passageId, selection?.id ?? null, artifactId, `[S${index + 1}] ${passage.title}`, timestamp);
  });
  extractSimpleClaims(content).forEach((claim) => {
    const claimId = id("clm");
    db.prepare(`
      insert into claims (id, project_id, artifact_id, source_id, claim_text, support_status, trust_label, confidence, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(claimId, parsed.projectId, artifactId, passages[0]?.sourceId ?? null, claim, "needs_verification", "model_inference", 0.55, timestamp, timestamp);
    const claimNode = ensureGraphNode(parsed.projectId, "claim", clampText(claim, 90), claimId, 0.55, { artifactId });
    ensureGraphEdge(parsed.projectId, artifactNode.id, claimNode.id, "created_from", 0.75, { artifactId, claimId });
  });
  const artifact = rowArtifact(db.prepare("select * from artifacts where id = ?").get(artifactId) as Row);
  for (const passage of passages.slice(0, 4)) {
    const passageNode = ensureGraphNode(parsed.projectId, "passage", `${passage.title} p.${passage.passageId.slice(-4)}`, passage.passageId, 0.65, {});
    ensureGraphEdge(parsed.projectId, passageNode.id, artifactNode.id, "supports", 0.65, { artifactId });
  }
  return artifact;
}

async function providerArtifactContent(type: ArtifactType, title: string, selectedText: string, passages: SearchResult[], instructions: string | undefined, cards: ReturnType<typeof getResearchCards>) {
  const cardSummary = researchCardPromptSummary(cards);
  const fallback = artifactContent(type, title, selectedText, passages, instructions, cardSummary);
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}\n${clampText(p.content, 700)}`).join("\n\n");
  const prompt = [
    `Create a ${type} artifact titled "${title}" for Research Command Center.`,
    "Use only the notebook sources and research cards below. Keep citations inline as [S1], [S2], etc. Include gaps and caveats when evidence is weak.",
    selectedText ? `Selected span:\n${selectedText}` : "",
    instructions ? `User instructions:\n${instructions}` : "",
    `Research cards:\n${cardSummary}`,
    sourceRefs ? `Notebook sources:\n${sourceRefs}` : "Notebook sources: none",
    "Return Markdown only."
  ].filter(Boolean).join("\n\n");
  const maxOutputTokens = type === "deep-research-report" ? 2200 : type === "audio-overview" || type === "audio-script" ? 1300 : 1400;
  const gemini = await callGemini(prompt, { temperature: 0.28, maxOutputTokens });
  if (gemini) {
    return {
      content: gemini,
      provider: { provider: "gemini", model: "gemini-2.5-flash", fallbackUsed: false }
    };
  }
  return {
    content: fallback,
    provider: { provider: "local-fallback", fallbackUsed: true }
  };
}

function researchCardPromptSummary(cards: ReturnType<typeof getResearchCards>) {
  const sources = cards.sourceCards.slice(0, 10).map((card) => [
    `${card.citationHandle} ${card.title}`,
    `trust=${card.trustLabel}`,
    `status=${card.status}`,
    `passages=${card.passageCount}`,
    card.warnings.length ? `warnings=${card.warnings.join("|")}` : ""
  ].filter(Boolean).join("; ")).join("\n");
  const concepts = cards.conceptCards.slice(0, 12).map((card) => `${card.label} (${card.sourceRefs.length} sources)`).join(", ");
  const claims = cards.claimCards.slice(0, 8).map((card) => `${card.supportStatus}: ${clampText(card.claimText, 140)}`).join("\n");
  const gaps = cards.coverageCard.coverageGaps.map((gap) => `${gap.label}: ${gap.detail}`).join("\n");
  return [
    `cardSetVersion=${cards.cardSetVersion}`,
    `coverage: sources=${cards.coverageCard.sourceCount}, ready=${cards.coverageCard.readySourceCount}, passages=${cards.coverageCard.passageCount}`,
    sources ? `sources:\n${sources}` : "sources: none",
    concepts ? `concepts: ${concepts}` : "concepts: none",
    claims ? `claims:\n${claims}` : "claims: none",
    gaps ? `coverage gaps:\n${gaps}` : "coverage gaps: none"
  ].join("\n");
}

function passagesForSources(projectId: string, sourceIds: string[], limit: number): SearchResult[] {
  if (!sourceIds.length) return [];
  const placeholders = sourceIds.map(() => "?").join(",");
  const rows = getDb().prepare(`
    select p.id as passage_id, p.document_id, p.source_id, d.title, p.content
    from passages p
    join documents d on d.id = p.document_id
    where p.project_id = ? and p.source_id in (${placeholders})
    order by d.created_at desc, p.ordinal
    limit ?
  `).all(projectId, ...sourceIds, limit) as Row[];
  return rows.map((row, index) => ({
    passageId: String(row.passage_id),
    documentId: String(row.document_id),
    sourceId: String(row.source_id),
    title: String(row.title),
    content: String(row.content),
    score: Math.max(0.1, 1 - index * 0.03),
    reason: "hybrid"
  }));
}

function artifactTitle(type: ArtifactType, seed?: string) {
  const base = type.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
  return seed ? `${base}: ${clampText(seed, 70)}` : base;
}

function artifactContent(type: ArtifactType, title: string, selectedText: string, passages: SearchResult[], instructions?: string, cardSummary?: string) {
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}\n${clampText(p.content, 420)}`).join("\n\n");
  const seed = selectedText ? `\n\n## Selected Span\n\n${selectedText}` : "";
  const instructionBlock = instructions ? `\n\n## Instructions\n\n${instructions}` : "";
  const cardBlock = cardSummary ? `\n\n## Research Card Context\n\n${cardSummary}` : "";
  if (type === "deep-research-report") {
    const themes = keywords(passages.map((passage) => passage.content).join("\n"), 10);
    return `# ${title}${instructionBlock}${cardBlock}\n\n## Executive Thesis\n\nThe imported source set points to ${themes.slice(0, 4).join(", ") || "several connected themes"}. This report is grounded only in the current notebook sources and should be expanded as source coverage improves.\n\n## Source Synthesis\n\n${passages.length ? passages.map((p, i) => `- [S${i + 1}] ${clampText(p.content, 360)}`).join("\n") : "No imported source passages were available."}\n\n## Evidence Map\n\n${themes.map((theme) => `- ${theme}: review supporting and conflicting passages before finalizing.`).join("\n") || "- Add more source material to build the evidence map."}\n\n## Gaps And Follow-Up\n\n- Check whether primary sources are present.\n- Add counterpoint sources before using this as a final report.\n- Convert important claims into Evidence Board review items.\n\n## Source Trail\n\n${sourceRefs || "No passages found yet."}`;
  }
  if (type === "audio-overview" || type === "audio-script") {
    return audioScriptContent(title, passages, instructions);
  }
  if (type === "faq") {
    return `# ${title}${seed}${instructionBlock}${cardBlock}\n\n## FAQ\n\n1. What is the main idea?\n   The selected material should be interpreted through the cited project sources.\n\n2. What evidence supports it?\n   See the source trail below.\n\n3. What should be checked next?\n   Look for counterexamples, newer sources, and primary evidence.\n\n## Source Trail\n\n${sourceRefs || "No passages found yet."}`;
  }
  if (type === "briefing") {
    return `# ${title}${seed}${instructionBlock}${cardBlock}\n\n## Bottom Line\n\nThe current source set supports a cautious draft briefing. The key next step is to verify major claims against primary passages.\n\n## Evidence\n\n${sourceRefs || "No passages found yet."}\n\n## Risks And Gaps\n\n- Source coverage may be incomplete.\n- Claims should be challenged before final publication.`;
  }
  return `# ${title}${seed}${instructionBlock}${cardBlock}\n\n## Draft\n\n${passages.length ? passages.map((p, i) => `- [S${i + 1}] ${clampText(p.content, 260)}`).join("\n") : "No source passages were found yet."}\n\n## Source Trail\n\n${sourceRefs || "No passages found yet."}`;
}

function audioScriptContent(title: string, passages: SearchResult[], instructions?: string) {
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}: ${clampText(p.content, 230)}`).join("\n");
  return `# ${title}\n\n## Podcast Script\n\nHost A: Welcome. Today we are unpacking the current notebook sources and looking for what they actually support.\n\nHost B: The central thread is ${clampText(passages[0]?.content || instructions || "still forming because the notebook needs more sources", 260)}\n\nHost A: The strongest source trail starts here:\n${sourceRefs || "No source trail exists yet."}\n\nHost B: The main caveat is source coverage. Before treating this as settled, we should look for primary sources, contradictions, and newer evidence.\n\nHost A: Final takeaway: keep the useful explanation, but keep the citation trail visible.`;
}

function extractSimpleClaims(content: string) {
  return content
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 60 && !sentence.startsWith("#"))
    .slice(0, 8);
}

export function createNoteFromSelection(selectionId: string, title?: string) {
  const selection = getSelection(selectionId);
  const db = getDb();
  const timestamp = nowIso();
  const noteId = id("note");
  db.prepare(`
    insert into notes (id, project_id, selection_id, title, body, format, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    noteId,
    selection.projectId,
    selection.id,
    title || clampText(selection.selectedText, 80),
    `> ${selection.selectedText}\n\nNotes:\n`,
    "markdown",
    timestamp,
    timestamp
  );
  const noteNode = ensureGraphNode(selection.projectId, "note", title || clampText(selection.selectedText, 80), noteId, 0.75, {});
  const selectionNode = ensureGraphNode(selection.projectId, "selection", clampText(selection.selectedText, 80), selection.id, 0.9, {});
  ensureGraphEdge(selection.projectId, selectionNode.id, noteNode.id, "created_from", 1, { selectionId });
  return db.prepare("select * from notes where id = ?").get(noteId);
}

export function listNotes(projectId: string) {
  return getDb().prepare("select * from notes where project_id = ? order by updated_at desc").all(projectId).map((row) => rowNote(row as Row));
}

export function createMarkup(input: unknown) {
  const parsed = createMarkupSchema.parse(input);
  getProject(parsed.projectId);
  const timestamp = nowIso();
  const markupId = id("mrk");
  getDb().prepare(`
    insert into markups (id, project_id, target_kind, target_id, markup_type, selected_text, body, color, anchor_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    markupId,
    parsed.projectId,
    parsed.targetKind,
    parsed.targetId ?? null,
    parsed.markupType,
    parsed.selectedText ?? null,
    parsed.body,
    parsed.color,
    json(parsed.anchorJson ?? {}),
    timestamp,
    timestamp
  );
  const label = parsed.selectedText ? clampText(parsed.selectedText, 70) : `${parsed.markupType} on ${parsed.targetKind}`;
  const markupNode = ensureGraphNode(parsed.projectId, "note", label, markupId, 0.7, {
    targetKind: parsed.targetKind,
    targetId: parsed.targetId ?? null,
    markupType: parsed.markupType
  });
  if (parsed.targetId) {
    const targetNode = ensureGraphNode(parsed.projectId, "task", `${parsed.targetKind}:${parsed.targetId}`, parsed.targetId, 0.55, { universalTarget: true });
    ensureGraphEdge(parsed.projectId, targetNode.id, markupNode.id, "created_from", 0.8, { markupId });
  }
  return rowMarkup(getDb().prepare("select * from markups where id = ?").get(markupId) as Row);
}

export function createTask(input: unknown) {
  const parsed = createTaskSchema.parse(input);
  getProject(parsed.projectId);
  const timestamp = nowIso();
  const taskId = id("tsk");
  getDb().prepare(`
    insert into tasks (id, project_id, title, status, source_ref_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(
    taskId,
    parsed.projectId,
    parsed.title.trim(),
    "open",
    json(parsed.sourceRefJson),
    timestamp,
    timestamp
  );
  ensureGraphNode(parsed.projectId, "task", parsed.title.trim(), taskId, 0.8, parsed.sourceRefJson);
  return rowTask(getDb().prepare("select * from tasks where id = ?").get(taskId) as Row);
}

export function updateTask(taskId: string, input: unknown) {
  const parsed = updateTaskSchema.parse(input);
  const existing = getDb().prepare("select * from tasks where id = ?").get(taskId) as Row | undefined;
  if (!existing) throw new Error("Task not found");
  getDb().prepare("update tasks set status = ?, updated_at = ? where id = ?").run(parsed.status, nowIso(), taskId);
  return rowTask(getDb().prepare("select * from tasks where id = ?").get(taskId) as Row);
}

export function updateClaim(claimId: string, input: unknown) {
  const parsed = updateClaimSchema.parse(input);
  const existing = getDb().prepare("select * from claims where id = ?").get(claimId) as Row | undefined;
  if (!existing) throw new Error("Claim not found");
  const confidenceByStatus: Record<SupportStatus, number> = {
    supported: 0.82,
    weak: 0.46,
    unsupported: 0.18,
    conflicting: 0.32,
    needs_verification: 0.55
  };
  getDb().prepare("update claims set support_status = ?, confidence = ?, updated_at = ? where id = ?")
    .run(parsed.supportStatus, confidenceByStatus[parsed.supportStatus], nowIso(), claimId);
  return rowClaim(getDb().prepare("select * from claims where id = ?").get(claimId) as Row);
}

export async function chatWithSources(input: unknown) {
  const parsed = chatSourcesSchema.parse(input);
  getProject(parsed.projectId);
  const passages = parsed.sourceIds?.length
    ? passagesForSources(parsed.projectId, parsed.sourceIds, 8)
    : hybridSearch({ projectId: parsed.projectId, query: parsed.question, limit: 8 });
  const answer = await providerSourceAnswer(parsed.question, passages);
  return { answer, related: passages };
}

async function providerSourceAnswer(question: string, passages: SearchResult[]) {
  const sourceList = passages.map((item, index) => `[S${index + 1}] ${item.title}: ${clampText(item.content, 450)}`).join("\n");
  const prompt = [
    "Answer the user question using only the provided notebook sources.",
    "If the sources do not contain the answer, say that clearly and suggest what source is missing.",
    `Question: ${question}`,
    sourceList ? `Sources:\n${sourceList}` : "Sources: none"
  ].join("\n\n");

  const gemini = await callGemini(prompt, { temperature: 0.25, maxOutputTokens: 1000 });
  if (gemini) return gemini;

  if (!passages.length) {
    return "I do not have enough imported source material to answer that from the notebook yet. Add sources or run source discovery first.";
  }
  return [
    `Source-grounded answer: the current notebook points to ${clampText(passages[0].content, 360)}`,
    "",
    passages.slice(0, 4).map((passage, index) => `[S${index + 1}] ${passage.title}: ${clampText(passage.content, 220)}`).join("\n\n"),
    "",
    "Caveat: this is the local fallback answer. Add a model provider key for richer synthesis."
  ].join("\n");
}

export async function createAudioOverview(input: unknown) {
  const parsed = createAudioOverviewSchema.parse(input);
  getProject(parsed.projectId);
  const timestamp = nowIso();
  const passages = parsed.sourceIds?.length
    ? passagesForSources(parsed.projectId, parsed.sourceIds, 12)
    : getDb().prepare(`
        select p.id as passage_id, p.document_id, p.source_id, d.title, p.content
        from passages p
        join documents d on d.id = p.document_id
        where p.project_id = ?
        order by d.created_at desc, p.ordinal
        limit 12
      `).all(parsed.projectId).map((row, index) => ({
        passageId: String((row as Row).passage_id),
        documentId: String((row as Row).document_id),
        sourceId: String((row as Row).source_id),
        title: String((row as Row).title),
        content: String((row as Row).content),
        score: Math.max(0.1, 1 - index * 0.03),
        reason: "hybrid" as const
      }));
  const title = parsed.title || "Notebook Audio Overview";
  const script = await providerAudioScriptContent(title, passages, `${parsed.minutes} minute ${parsed.tone} podcast`);
  const artifact = await generateArtifact({
    projectId: parsed.projectId,
    type: "audio-overview",
    title,
    sourceIds: parsed.sourceIds,
    instructions: `${parsed.minutes} minute ${parsed.tone} podcast using ElevenLabs when configured.`
  });
  const audio = parsed.generateAudio
    ? await maybeGenerateElevenLabsDialogue(script, title)
    : {
        path: null,
        provider: {
          provider: "script_only",
          reason: "MP3 generation was not requested for this overview."
        }
      };
  const overviewId = id("aud");
  getDb().prepare(`
    insert into audio_overviews (id, project_id, title, script, audio_path, provider_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(
    overviewId,
    parsed.projectId,
    title,
    script,
    audio.path,
    json(audio.provider),
    timestamp
  );
  return {
    overview: getDb().prepare("select * from audio_overviews where id = ?").get(overviewId),
    artifact,
    audioUrl: audio.path ? `/files/${path.basename(audio.path)}` : null,
    provider: audio.provider
  };
}

async function providerAudioScriptContent(title: string, passages: SearchResult[], instructions: string) {
  const fallback = audioScriptContent(title, passages, instructions);
  const sourceRefs = passages.map((p, i) => `[S${i + 1}] ${p.title}: ${clampText(p.content, 520)}`).join("\n\n");
  const prompt = [
    `Write a concise two-host podcast script titled "${title}".`,
    `Format every spoken line exactly as "Host A: ..." or "Host B: ...".`,
    "Use only the source excerpts. Mention uncertainty and source gaps naturally. Keep it suitable for text-to-dialogue TTS.",
    `Target: ${instructions}.`,
    sourceRefs ? `Source excerpts:\n${sourceRefs}` : "Source excerpts: none",
    "Return only the script lines, no markdown table."
  ].join("\n\n");
  const gemini = await callGemini(prompt, { temperature: 0.45, maxOutputTokens: 1300 });
  return gemini || fallback;
}

async function maybeGenerateElevenLabsDialogue(script: string, title: string) {
  if (!providerEnv.elevenLabsApiKey) {
    return {
      path: null,
      provider: {
        provider: "script_only",
        reason: "Set ELEVENLABS_API_KEY plus optional ELEVENLABS_VOICE_A and ELEVENLABS_VOICE_B to generate audio."
      }
    };
  }
  const inputs = scriptToDialogueInputs(script).slice(0, 12);
  const response = await fetch("https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "xi-api-key": providerEnv.elevenLabsApiKey
    },
    body: JSON.stringify({
      inputs,
      model_id: providerEnv.elevenLabsModel
    }),
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    return {
      path: null,
      provider: { provider: "elevenlabs", status: "failed", statusCode: response.status, error: clampText(errorText, 300) }
    };
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  await fs.mkdir(FILES_DIR, { recursive: true });
  const filename = `${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "audio-overview"}-${Date.now()}.mp3`;
  const outputPath = path.join(FILES_DIR, filename);
  await fs.writeFile(outputPath, bytes);
  return {
    path: outputPath,
    provider: { provider: "elevenlabs", status: "generated", model: providerEnv.elevenLabsModel, bytes: bytes.byteLength }
  };
}

function scriptToDialogueInputs(script: string) {
  return script
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^Host [AB]:/.test(line))
    .map((line) => {
      const speakerA = line.startsWith("Host A:");
      return {
        text: clampText(line.replace(/^Host [AB]:\s*/, ""), 450),
        voice_id: speakerA ? providerEnv.elevenLabsVoiceA : providerEnv.elevenLabsVoiceB
      };
    })
    .filter((input) => input.text);
}

export function createAgentRun(input: unknown) {
  const parsed = createAgentRunSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const runId = id("run");
  const roles: Array<"scout" | "structurer" | "skeptic" | "synthesizer" | "explainer" | "visualizer"> = [
    "scout", "structurer", "skeptic", "synthesizer", "explainer", "visualizer"
  ];
  db.prepare(`
    insert into agent_runs (id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(runId, parsed.projectId, parsed.goal, parsed.autonomyLevel, "completed", json(parsed.budgetJson), timestamp, timestamp);
  roles.forEach((role, index) => {
    const needsApproval = parsed.autonomyLevel !== "full" && ["scout", "synthesizer"].includes(role);
    db.prepare(`
      insert into agent_steps (id, run_id, role, status, input_json, output_json, created_at, completed_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id("step"),
      runId,
      role,
      needsApproval ? "waiting_approval" : "completed",
      json({ goal: parsed.goal, order: index + 1 }),
      json(agentStepOutput(role, parsed.goal, parsed.autonomyLevel)),
      timestamp,
      needsApproval ? null : timestamp
    );
  });
  return getAgentRun(runId);
}

function agentStepOutput(role: string, goal: string, autonomy: AutonomyLevel) {
  const prefix = autonomy === "full" ? "Full-autonomy trace" : "Inspectable trace";
  return {
    summary: `${prefix}: ${role} stage prepared for "${goal}".`,
    nextAction: role === "skeptic" ? "Challenge weak evidence and search for contradictions." : "Review the generated trace before drafting."
  };
}

export function getAgentRun(runId: string) {
  const db = getDb();
  const run = db.prepare("select * from agent_runs where id = ?").get(runId) as Row | undefined;
  if (!run) throw new Error("Agent run not found");
  const steps = db.prepare("select * from agent_steps where run_id = ? order by created_at").all(runId).map((step) => rowAgentStep(step as Row));
  return { run: rowAgentRun(run), steps };
}

export function listAgentRuns(projectId: string) {
  const db = getDb();
  return db.prepare("select * from agent_runs where project_id = ? order by created_at desc limit 20").all(projectId).map((run) => ({
    run: rowAgentRun(run as Row),
    steps: db.prepare("select * from agent_steps where run_id = ? order by created_at").all((run as { id: string }).id).map((step) => rowAgentStep(step as Row))
  }));
}

export function updateAgentRun(runId: string, status: "running" | "paused" | "stopped") {
  getDb().prepare("update agent_runs set status = ?, updated_at = ? where id = ?").run(status, nowIso(), runId);
  return getAgentRun(runId);
}

export function listPlugins() {
  return getDb().prepare("select * from plugin_installs order by name").all().map((row) => rowPluginInstall(row as Row));
}

export function installPlugin(input: unknown) {
  const manifest = pluginManifestSchema.parse(input);
  const timestamp = nowIso();
  const pluginId = id("plg");
  getDb().prepare(`
    insert into plugin_installs (id, name, version, enabled, permissions_json, capabilities_json, manifest_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(pluginId, manifest.name, manifest.version, 1, json(manifest.permissions), json(manifest.capabilities), json(manifest), timestamp, timestamp);
  return rowPluginInstall(getDb().prepare("select * from plugin_installs where id = ?").get(pluginId) as Row);
}

function textField(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function nullableTextField(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

function numberField(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function mapBundleJson(value: unknown, idMap: Map<string, string>): unknown {
  if (typeof value === "string") return idMap.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => mapBundleJson(item, idMap));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, mapBundleJson(item, idMap)]));
  }
  return value;
}

function mappedId(value: unknown, idMap: Map<string, string>) {
  return typeof value === "string" ? idMap.get(value) ?? null : null;
}

function makeIdMap(rows: Array<Record<string, unknown>>, prefix: string, idMap: Map<string, string>) {
  const local = new Map<string, string>();
  for (const row of rows) {
    if (typeof row.id !== "string" || !row.id) continue;
    const next = id(prefix);
    local.set(row.id, next);
    idMap.set(row.id, next);
  }
  return local;
}

export function importProjectBundle(input: unknown) {
  const bundle = importProjectBundleSchema.parse(input);
  if (bundle.bundleVersion !== 1) throw new Error(`Unsupported project bundle version: ${bundle.bundleVersion}`);
  if (bundle.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Project bundle schema ${bundle.schemaVersion} is newer than local schema ${CURRENT_SCHEMA_VERSION}`);
  }

  const db = getDb();
  const workspace = db.prepare("select id from workspaces order by created_at limit 1").get() as { id: string } | undefined;
  if (!workspace) throw new Error("No workspace is available for import");

  const idMap = new Map<string, string>();
  const sourceMap = makeIdMap(bundle.sources, "src", idMap);
  const documentMap = makeIdMap(bundle.documents, "doc", idMap);
  const passageMap = makeIdMap(bundle.passages, "pas", idMap);
  const selectionMap = makeIdMap(bundle.selections, "sel", idMap);
  const artifactMap = makeIdMap(bundle.artifacts, "art", idMap);
  const artifactVersionMap = makeIdMap(bundle.artifactVersions, "av", idMap);
  const claimMap = makeIdMap(bundle.claims, "clm", idMap);
  const citationMap = makeIdMap(bundle.citations, "cit", idMap);
  const noteMap = makeIdMap(bundle.notes, "note", idMap);
  const markupMap = makeIdMap(bundle.markups, "mk", idMap);
  const taskMap = makeIdMap(bundle.tasks, "tsk", idMap);
  const agentRunRows = bundle.agentRuns
    .map((item) => item.run)
    .filter((run): run is Record<string, unknown> => Boolean(run && typeof run === "object" && !Array.isArray(run)));
  const agentStepRows = bundle.agentRuns.flatMap((item) => Array.isArray(item.steps) ? item.steps : []);
  const agentRunMap = makeIdMap(agentRunRows, "run", idMap);
  const agentStepMap = makeIdMap(agentStepRows, "step", idMap);
  const graphNodeMap = makeIdMap(bundle.graph.nodes, "gn", idMap);
  const graphEdgeMap = makeIdMap(bundle.graph.edges, "ge", idMap);
  const projectId = id("prj");
  if (typeof bundle.project.id === "string") idMap.set(bundle.project.id, projectId);
  const timestamp = nowIso();

  const runImport = db.transaction(() => {
    db.prepare(`
      insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      projectId,
      workspace.id,
      `${bundle.project.name} (imported)`,
      bundle.project.description ?? null,
      bundle.project.defaultDepth,
      bundle.project.autonomyLevel,
      timestamp,
      timestamp
    );

    for (const source of bundle.sources) {
      const sourceId = sourceMap.get(String(source.id));
      if (!sourceId) continue;
      db.prepare(`
        insert into sources (id, project_id, kind, title, uri, trust_label, status, summary, metadata_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        sourceId,
        projectId,
        textField(source.kind, "text"),
        textField(source.title, "Imported source"),
        nullableTextField(source.uri),
        textField(source.trustLabel, "unverified_claim"),
        textField(source.status, "ready"),
        nullableTextField(source.summary),
        json(mapBundleJson(source.metadata ?? {}, idMap)),
        textField(source.createdAt, timestamp),
        timestamp
      );
    }

    for (const document of bundle.documents) {
      const documentId = documentMap.get(String(document.id));
      const sourceId = mappedId(document.sourceId, idMap);
      if (!documentId || !sourceId) continue;
      db.prepare(`
        insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, raw_path, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        documentId,
        projectId,
        sourceId,
        textField(document.title, "Imported document"),
        textField(document.kind, "text"),
        textField(document.extractionMethod, "imported_bundle"),
        numberField(document.wordCount),
        null,
        textField(document.createdAt, timestamp)
      );
    }

    for (const passage of bundle.passages) {
      const passageId = passageMap.get(String(passage.id));
      const sourceId = mappedId(passage.sourceId, idMap);
      const documentId = mappedId(passage.documentId, idMap);
      if (!passageId || !sourceId || !documentId) continue;
      db.prepare(`
        insert into passages (id, project_id, source_id, document_id, ordinal, heading, content, char_start, char_end, token_estimate)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        passageId,
        projectId,
        sourceId,
        documentId,
        numberField(passage.ordinal),
        nullableTextField(passage.heading),
        textField(passage.content),
        numberField(passage.charStart),
        numberField(passage.charEnd),
        numberField(passage.tokenEstimate)
      );
      const documentRow = db.prepare("select title from documents where id = ?").get(documentId) as { title: string } | undefined;
      db.prepare("insert into passage_fts (passage_id, project_id, document_id, source_id, title, content) values (?, ?, ?, ?, ?, ?)")
        .run(passageId, projectId, documentId, sourceId, documentRow?.title ?? "", textField(passage.content));
    }

    for (const selection of bundle.selections) {
      const selectionId = selectionMap.get(String(selection.id));
      const documentId = mappedId(selection.documentId, idMap);
      if (!selectionId || !documentId) continue;
      db.prepare(`
        insert into selections (id, project_id, source_id, document_id, passage_id, selected_text, context_before, context_after, char_start, char_end, page_number, anchor_json, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        selectionId,
        projectId,
        mappedId(selection.sourceId, idMap),
        documentId,
        mappedId(selection.passageId, idMap),
        textField(selection.selectedText),
        textField(selection.contextBefore),
        textField(selection.contextAfter),
        selection.charStart ?? null,
        selection.charEnd ?? null,
        selection.pageNumber ?? null,
        json(mapBundleJson(selection.anchorJson ?? {}, idMap)),
        textField(selection.createdAt, timestamp)
      );
    }

    for (const artifact of bundle.artifacts) {
      const artifactId = artifactMap.get(String(artifact.id));
      if (!artifactId) continue;
      db.prepare(`
        insert into artifacts (id, project_id, type, title, content, trust_summary_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        artifactId,
        projectId,
        textField(artifact.type, "summary"),
        textField(artifact.title, "Imported artifact"),
        textField(artifact.content),
        json(mapBundleJson(artifact.trustSummaryJson ?? {}, idMap)),
        textField(artifact.createdAt, timestamp),
        timestamp
      );
    }

    for (const version of bundle.artifactVersions) {
      const versionId = artifactVersionMap.get(String(version.id));
      const artifactId = mappedId(version.artifactId, idMap);
      if (!versionId || !artifactId) continue;
      db.prepare(`
        insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        versionId,
        projectId,
        artifactId,
        numberField(version.versionNumber, 1),
        textField(version.content),
        json(mapBundleJson(version.promptJson ?? {}, idMap)),
        json(mapBundleJson(version.providerJson ?? {}, idMap)),
        json(mapBundleJson(version.sourceCoverageJson ?? {}, idMap)),
        textField(version.createdAt, timestamp)
      );
    }

    for (const claim of bundle.claims) {
      const claimId = claimMap.get(String(claim.id));
      if (!claimId) continue;
      db.prepare(`
        insert into claims (id, project_id, artifact_id, source_id, claim_text, support_status, trust_label, confidence, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        claimId,
        projectId,
        mappedId(claim.artifactId, idMap),
        mappedId(claim.sourceId, idMap),
        textField(claim.claimText),
        textField(claim.supportStatus, "needs_verification"),
        textField(claim.trustLabel, "model_inference"),
        numberField(claim.confidence, 0.5),
        textField(claim.createdAt, timestamp),
        timestamp
      );
    }

    for (const citation of bundle.citations) {
      const citationId = citationMap.get(String(citation.id));
      const sourceId = mappedId(citation.sourceId, idMap);
      if (!citationId || !sourceId) continue;
      db.prepare(`
        insert into citations (id, project_id, source_id, passage_id, selection_id, artifact_id, citation_text, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        citationId,
        projectId,
        sourceId,
        mappedId(citation.passageId, idMap),
        mappedId(citation.selectionId, idMap),
        mappedId(citation.artifactId, idMap),
        textField(citation.citationText),
        textField(citation.createdAt, timestamp)
      );
    }

    for (const note of bundle.notes) {
      const noteId = noteMap.get(String(note.id));
      if (!noteId) continue;
      db.prepare(`
        insert into notes (id, project_id, selection_id, title, body, format, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        noteId,
        projectId,
        mappedId(note.selectionId, idMap),
        textField(note.title, "Imported note"),
        textField(note.body),
        textField(note.format, "markdown"),
        textField(note.createdAt, timestamp),
        timestamp
      );
    }

    for (const markup of bundle.markups) {
      const markupId = markupMap.get(String(markup.id));
      if (!markupId) continue;
      db.prepare(`
        insert into markups (id, project_id, target_kind, target_id, markup_type, selected_text, body, color, anchor_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        markupId,
        projectId,
        textField(markup.targetKind, "project"),
        mappedId(markup.targetId, idMap) ?? nullableTextField(markup.targetId),
        textField(markup.markupType, "note"),
        nullableTextField(markup.selectedText),
        textField(markup.body),
        textField(markup.color, "gold"),
        json(mapBundleJson(markup.anchorJson ?? {}, idMap)),
        textField(markup.createdAt, timestamp),
        timestamp
      );
    }

    for (const task of bundle.tasks) {
      const taskId = taskMap.get(String(task.id));
      if (!taskId) continue;
      db.prepare(`
        insert into tasks (id, project_id, title, status, source_ref_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?)
      `).run(
        taskId,
        projectId,
        textField(task.title, "Imported task"),
        textField(task.status, "open"),
        json(mapBundleJson(task.sourceRefJson ?? {}, idMap)),
        textField(task.createdAt, timestamp),
        timestamp
      );
    }

    for (const run of agentRunRows) {
      const runId = agentRunMap.get(String(run.id));
      if (!runId) continue;
      db.prepare(`
        insert into agent_runs (id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        runId,
        projectId,
        textField(run.goal, "Imported agent run"),
        textField(run.autonomyLevel, "guided"),
        textField(run.status, "completed"),
        json(mapBundleJson(run.budgetJson ?? {}, idMap)),
        textField(run.createdAt, timestamp),
        timestamp
      );
    }

    for (const step of agentStepRows) {
      const stepId = agentStepMap.get(String(step.id));
      const runId = mappedId(step.runId, idMap);
      if (!stepId || !runId) continue;
      db.prepare(`
        insert into agent_steps (id, run_id, role, status, input_json, output_json, created_at, completed_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        stepId,
        runId,
        textField(step.role, "scout"),
        textField(step.status, "completed"),
        json(mapBundleJson(step.inputJson ?? {}, idMap)),
        json(mapBundleJson(step.outputJson ?? {}, idMap)),
        textField(step.createdAt, timestamp),
        nullableTextField(step.completedAt)
      );
    }

    for (const plugin of bundle.pluginInstalls) {
      const name = textField(plugin.name);
      const version = textField(plugin.version, "0.0.0");
      if (!name) continue;
      const existing = db.prepare("select id from plugin_installs where name = ? and version = ?").get(name, version) as { id: string } | undefined;
      if (existing) continue;
      db.prepare(`
        insert into plugin_installs (id, name, version, enabled, permissions_json, capabilities_json, manifest_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id("plg"),
        name,
        version,
        plugin.enabled === false ? 0 : 1,
        json(Array.isArray(plugin.permissions) ? plugin.permissions : []),
        json(Array.isArray(plugin.capabilities) ? plugin.capabilities : []),
        json(mapBundleJson(plugin.manifest ?? {}, idMap)),
        textField(plugin.createdAt, timestamp),
        timestamp
      );
    }

    for (const node of bundle.graph.nodes) {
      const nodeId = graphNodeMap.get(String(node.id));
      if (!nodeId) continue;
      db.prepare(`
        insert into graph_nodes (id, project_id, kind, label, ref_id, confidence, metadata_json, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        nodeId,
        projectId,
        textField(node.kind, "concept"),
        textField(node.label, "Imported node"),
        mappedId(node.refId, idMap) ?? nullableTextField(node.refId),
        numberField(node.confidence, 0.5),
        json(mapBundleJson(node.metadata ?? {}, idMap)),
        textField(node.createdAt, timestamp)
      );
    }

    for (const edge of bundle.graph.edges) {
      const edgeId = graphEdgeMap.get(String(edge.id));
      const sourceNodeId = mappedId(edge.sourceNodeId, idMap);
      const targetNodeId = mappedId(edge.targetNodeId, idMap);
      if (!edgeId || !sourceNodeId || !targetNodeId) continue;
      db.prepare(`
        insert into graph_edges (id, project_id, source_node_id, target_node_id, kind, weight, evidence_json, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        edgeId,
        projectId,
        sourceNodeId,
        targetNodeId,
        textField(edge.kind, "related"),
        numberField(edge.weight, 1),
        json(mapBundleJson(edge.evidenceJson ?? {}, idMap)),
        textField(edge.createdAt, timestamp)
      );
    }
  });

  runImport();
  return {
    project: getProject(projectId),
    importSummary: {
      bundleVersion: bundle.bundleVersion,
      sourceCount: sourceMap.size,
      documentCount: documentMap.size,
      passageCount: passageMap.size,
      artifactCount: artifactMap.size,
      noteCount: noteMap.size,
      taskCount: taskMap.size,
      agentRunCount: agentRunMap.size,
      pluginInstallCount: bundle.pluginInstalls.length,
      graphNodeCount: graphNodeMap.size,
      graphEdgeCount: graphEdgeMap.size
    }
  };
}

export function exportProjectBundle(projectId: string): ProjectBundle {
  const project = getProject(projectId);
  const sources = listSources(projectId);
  const documents = listDocuments(projectId);
  const passages = getDb().prepare("select * from passages where project_id = ? order by document_id, ordinal").all(projectId).map((row) => rowPassage(row as Row));
  const selections = listSelections(projectId);
  const artifacts = listArtifacts(projectId);
  const artifactVersions = listArtifactVersions(projectId);
  const claims = listClaims(projectId);
  const citations = listCitations(projectId);
  const notes = listNotes(projectId);
  const markups = listMarkups(projectId);
  const tasks = listTasks(projectId);
  const agentRuns = listAgentRuns(projectId);
  const pluginInstalls = listPlugins();
  const graph = graphNeighborhood(projectId, undefined, 1000);
  return {
    bundleVersion: 1,
    appVersion: APP_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    project,
    sources,
    documents,
    passages,
    selections,
    artifacts,
    artifactVersions,
    claims,
    citations,
    notes,
    markups,
    tasks,
    agentRuns,
    pluginInstalls,
    graph
  };
}

export function exportObsidianVault(projectId: string) {
  const project = getProject(projectId);
  const sources = listSources(projectId);
  const passages = getDb().prepare("select * from passages where project_id = ? order by document_id, ordinal")
    .all(projectId)
    .map((row) => rowPassage(row as Row));
  const cards = getResearchCards(projectId);
  return buildObsidianVault({
    project,
    sources,
    passages,
    selections: listSelections(projectId),
    notes: listNotes(projectId).map((note) => note as ObsidianNoteInput),
    artifacts: listArtifacts(projectId),
    concepts: cards.conceptCards
  });
}

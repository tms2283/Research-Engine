import fs from "node:fs/promises";
import path from "node:path";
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
  TaskRecord,
  TrustLabel,
  LocateMode,
  LocateIntent,
  LocateResponse,
  ProjectSnapshot,
  DocumentPayload,
  SourceAuditPayload
} from "../shared/types";
import {
  createProjectSchema,
  updateProjectSchema,
  importProjectBundleSchema,
  ingestSourceSchema,
  updateSourceSchema,
  createTaskSchema,
  updateTaskSchema,
  updateClaimSchema,
  createAudioOverviewSchema
} from "../shared/contracts";
import { estimateTokens, keywords, sourceTrustForUri, splitIntoPassages, titleFromText } from "./utils";
import { normalizeTextQuality } from "./textQuality";
import { getPublicConfig as getPublicConfigFromHub } from "./hub/publicConfig";
import {
  Row,
  id,
  nanoid,
  clampText,
  countWords,
  rowProject,
  rowSource,
  rowDocument,
  rowPassage,
  rowSelection,
  rowArtifact,
  rowArtifactVersion,
  rowClaim,
  rowCitation,
  rowNote,
  rowMarkup,
  rowTask,
  rowAgentRun,
  rowAgentStep,
  rowGraphNode,
  rowGraphEdge,
  rowQualitySource,
  rowPluginInstall,
  rowActivityLog,
  rowChatMessage,
  rowLocatorRun,
  rowLocatorResult,
  rowRetrievalConfig,
  rowRetrievalAudit,
  rowWatchlist,
  rowWatchlistHit,
  rowWatchlistEvent,
  DiscoveryProviderDiagnostic
} from "./hub/common";

import {
  exportProjectBundle,
  importProjectBundle as modImportProjectBundle,
  ingestSource as modIngestSource,
  locateSources as modLocateSources,
  planLocatorQuery as modPlanLocatorQuery,
  listLocatorProviders as modListLocatorProviders,
  listWatchlists as modListWatchlists,
  listLocatorRuns as modListLocatorRuns,
  createWatchlist as modCreateWatchlist,
  updateWatchlist as modUpdateWatchlist,
  deleteWatchlist as modDeleteWatchlist,
  runWatchlist as modRunWatchlist,
  runDueLocatorWatchlists as modRunDueLocatorWatchlists,
  chatSources as modChatSources,
  hybridSearch as modHybridSearch,
  getRetrievalConfig as modGetRetrievalConfig,
  updateRetrievalConfig as modUpdateRetrievalConfig,
  listRetrievalAudits as modListRetrievalAudits,
  explainSelection as modExplainSelection,
  generateArtifact as modGenerateArtifact,
  getArtifact as modGetArtifact,
  getArtifactVersions as modGetArtifactVersions,
  listArtifacts as modListArtifacts,
  createAgentRun as modCreateAgentRun,
  listAgentRuns as modListAgentRuns,
  updateAgentRun as modUpdateAgentRun,
  approveAgentStep as modApproveAgentStep,
  createNote as modCreateNote,
  listNotes as modListNotes,
  listClaims as modListClaims,
  listCitations as modListCitations,
  createSelection as modCreateSelection,
  listSelections as modListSelections,
  createMarkup as modCreateMarkup,
  listMarkups as modListMarkups,
  listTasks as modListTasks,
  getAgentRun as modGetAgentRun,
  listActivityLog as modListActivityLog,
  listPlugins as modListPlugins,
  installPlugin as modInstallPlugin,
  listQualitySources as modListQualitySources,
  addQualitySource as modAddQualitySource,
  engineCapabilities as modEngineCapabilities,
  testProvider as modTestProvider,
  listProviderSettings as modListProviderSettings,
  upsertProviderSetting as modUpsertProviderSetting,
  defineTerm as modDefineTerm,
  rewriteForColleague as modRewriteForColleague,
  listProjects as modListProjects,
  createProject as modCreateProject,
  updateProject as modUpdateProject,
  deleteProject as modDeleteProject,
  listSources as modListSources,
  getSource as modGetSource,
  listDocuments as modListDocuments,
  getDocument as modGetDocument,
  getPassage as modGetPassage,
  getSourceAudit as modGetSourceAudit,
  updateSource as modUpdateSource,
  deleteSource as modDeleteSource,
  createTask as modCreateTask,
  updateTask as modUpdateTask,
  updateClaim as modUpdateClaim,
  createAudioOverview as modCreateAudioOverview,
  getProject as modGetProjectRecord
} from "./hub";


// --- Public Service Interface ---

export async function listProjects() {
  const projects = await modListProjects();
  return { projects: [...projects].sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function getProject(projectId: string): Promise<ProjectSnapshot> {
  const { queryProjectGraph } = await import("./hub/graph");
  const project = modGetProjectRecord(projectId);
  return {
    project,
    sources: modListSources(projectId),
    documents: modListDocuments(projectId),
    selections: await modListSelections(projectId),
    artifacts: modListArtifacts(projectId),
    claims: modListClaims(projectId),
    citations: modListCitations(projectId),
    notes: (await modListNotes(projectId)) as any[],
    markups: modListMarkups(projectId),
    tasks: modListTasks(projectId),
    agentRuns: modListAgentRuns(projectId).map((run) => modGetAgentRun(run.id)),
    pluginInstalls: modListPlugins(),
    graph: queryProjectGraph(projectId, { sync: true, limit: 120 })
  };
}

export async function graphNeighborhood(projectId: string, refId?: string, query: Record<string, unknown> = {}) {
  const { graphQuerySchema } = await import("../shared/contracts");
  const kindsRaw = query.kinds;
  const kinds = typeof kindsRaw === "string"
    ? kindsRaw.split(",").map((item) => item.trim()).filter(Boolean)
    : Array.isArray(kindsRaw) ? kindsRaw : undefined;
  const parsed = graphQuerySchema.parse({
    ...query,
    kinds,
    centerNodeId: query.centerNodeId || refId || undefined,
    refId: query.refId || refId || undefined
  });
  const { queryProjectGraph } = await import("./hub/graph");
  return queryProjectGraph(projectId, parsed);
}

export async function syncProjectGraph(projectId: string) {
  const { syncProjectGraph: modSync } = await import("./hub/graphSync");
  return modSync(projectId);
}

export async function listGraphViewModes() {
  const { listGraphViewModes: modList } = await import("./hub/graph");
  return modList();
}

export async function createGraphEdge(input: unknown) {
  const { createGraphEdgeSchema } = await import("../shared/contracts");
  const parsed = createGraphEdgeSchema.parse(input);
  const { createManualGraphEdge } = await import("./hub/graph");
  return createManualGraphEdge(parsed);
}

export async function deleteGraphEdge(edgeId: string) {
  const { deleteGraphEdge: modDelete } = await import("./hub/graph");
  return modDelete(edgeId);
}

export async function updateGraphNode(nodeId: string, input: unknown) {
  const { updateGraphNodeSchema } = await import("../shared/contracts");
  const parsed = updateGraphNodeSchema.parse(input);
  const { updateGraphNode: modUpdate } = await import("./hub/graph");
  return { node: modUpdate(nodeId, parsed) };
}

export async function deleteGraphNode(nodeId: string) {
  const { deleteGraphNode: modDelete } = await import("./hub/graph");
  return modDelete(nodeId);
}

export async function suggestGraphView(projectId: string, intent?: string) {
  const { suggestGraphViewMode } = await import("./hub/graphGrammar");
  return suggestGraphViewMode(projectId, intent);
}

export async function explainGraphEdge(edgeId: string) {
  const { explainGraphEdge: modExplain } = await import("./hub/graphEpistemic");
  return modExplain(edgeId);
}

export async function materializeInsightGraph(insightId: string) {
  const { materializeInsightToGraph } = await import("./hub/graphInsightBridge");
  return materializeInsightToGraph(insightId);
}

export async function createHypothesisNode(input: unknown) {
  const { createHypothesisSchema } = await import("../shared/contracts");
  const parsed = createHypothesisSchema.parse(input);
  const { createHypothesisNode: modCreate } = await import("./hub/graphHypothesis");
  return modCreate(parsed);
}

export async function listHypothesisNodes(projectId: string) {
  const { listHypothesisNodes: modList } = await import("./hub/graphHypothesis");
  return modList(projectId);
}

export async function saveGraphSnapshot(projectId: string, label?: string) {
  const { saveGraphSnapshot: modSave } = await import("./hub/graphTimeTravel");
  return modSave(projectId, label);
}

export async function listGraphSnapshots(projectId: string) {
  const { listGraphSnapshots: modList } = await import("./hub/graphTimeTravel");
  return modList(projectId);
}

export async function diffProjectGraph(projectId: string, baselineSnapshotId?: string) {
  const { diffProjectGraph: modDiff } = await import("./hub/graphDiff");
  return modDiff(projectId, baselineSnapshotId);
}

export async function validateWhatIfEdge(input: unknown) {
  const { whatIfEdgeSchema } = await import("../shared/contracts");
  const parsed = whatIfEdgeSchema.parse(input);
  const { validateWhatIfEdge: modValidate } = await import("./hub/graphWhatIf");
  return modValidate(parsed);
}

export async function confirmWhatIfEdge(projectId: string, edgeId: string) {
  const { confirmWhatIfEdge: modConfirm } = await import("./hub/graphWhatIf");
  return modConfirm(projectId, edgeId);
}

export async function scoutGraphIsomorphisms(projectIds: string[]) {
  const { scoutCrossProjectIsomorphisms } = await import("./hub/graphIsomorphism");
  return scoutCrossProjectIsomorphisms(projectIds);
}

export async function getGraphConstellation(projectIds: string[]) {
  const { buildCrossProjectConstellation } = await import("./hub/graphConstellation");
  return buildCrossProjectConstellation(projectIds);
}

export async function suggestConstellationProjects(projectId: string) {
  const { suggestConstellationProjects: modSuggest } = await import("./hub/graphConstellation");
  return modSuggest(projectId);
}

export async function getGraphAgentWorkspace(projectId: string) {
  const { getGraphAgentWorkspace: modGet } = await import("./hub/graphAgentWorkspace");
  return modGet(projectId);
}

export async function generateAutoResearchOutline(input: unknown) {
  const { generateAutoResearchOutline: modGenerate } = await import("./hub/autoResearch");
  return modGenerate(input);
}

export async function startAutoResearchRun(input: unknown) {
  const { startAutoResearchRun: modStart } = await import("./hub/autoResearch");
  return modStart(input);
}


export async function createProject(input: unknown) {
  return { project: modCreateProject(input) };
}

export async function updateProject(projectId: string, input: unknown) {
  return { project: modUpdateProject(projectId, input) };
}

export async function deleteProject(projectId: string) {
  modDeleteProject(projectId);
  return { success: true, deleted: true };
}

export async function importProject(input: unknown) {
  const parsed = importProjectBundleSchema.parse(input);
  return modImportProjectBundle(parsed as any);
}

export function exportProject(projectId: string) {
  return exportProjectBundle(projectId);
}

export function listSources(projectId: string): Source[] {
  return modListSources(projectId);
}

export function getSource(sourceId: string): Source {
  return modGetSource(sourceId);
}

export async function deleteSource(projectId: string, sourceId: string) {
  await modDeleteSource(projectId, sourceId);
  return { success: true, deleted: true };
}

export function listDocuments(projectId: string): DocumentRecord[] {
  return modListDocuments(projectId);
}

export async function getDocument(documentId: string) {
  return modGetDocument(documentId);
}

export function getPassage(passageId: string): Passage {
  return modGetPassage(passageId);
}

export async function ingestSource(input: unknown) {
  return modIngestSource(input);
}

export async function getSourceAudit(sourceId: string) {
  return modGetSourceAudit(sourceId);
}

export async function updateSource(sourceId: string, input: unknown) {
  return { source: modUpdateSource(sourceId, input) };
}

export async function createTask(input: unknown) {
  return modCreateTask(input);
}

export async function updateTask(taskId: string, input: unknown) {
  return modUpdateTask(taskId, input);
}

export async function updateClaim(claimId: string, input: unknown) {
  return { claim: modUpdateClaim(claimId, input) };
}

export async function createClaimFromSelection(selectionId: string, input: unknown) {
  const { createClaimFromSelection: modCreateClaimFromSelection } = await import("./hub/evidence");
  return modCreateClaimFromSelection(selectionId, input);
}

export async function createNoteFromSelection(selectionId: string) {
  const { createNoteFromSelection: modCreateNoteFromSelection } = await import("./hub/interaction");
  return modCreateNoteFromSelection(selectionId);
}

export async function createAudioOverview(input: unknown) {
  return modCreateAudioOverview(input);
}

// --- Delegate Wrappers ---

export async function chatSources(input: unknown) { return modChatSources(input); }
export async function hybridSearch(input: unknown) { return modHybridSearch(input); }
export function getRetrievalConfig(projectId: string) { return modGetRetrievalConfig(projectId); }
export function updateRetrievalConfig(projectId: string, config: any) { return modUpdateRetrievalConfig(projectId, config); }
export function listRetrievalAudits(projectId: string) { return modListRetrievalAudits(projectId); }
export async function explainSelection(input: unknown) { return modExplainSelection(input); }
export async function locateSources(input: unknown) { return modLocateSources(input); }
export async function planLocatorQuery(projectId: string, query: string) { 
  return modPlanLocatorQuery({
    query,
    projectId,
    mode: "omni_locator",
    intent: "general",
    sourceMode: "all",
    includeExternal: true,
    includeLocal: true
  }); 
}
export async function listLocatorProviders() { return modListLocatorProviders(); }
export async function createAgentRun(input: unknown) { return modCreateAgentRun(input); }
export async function listAgentRuns(projectId: string) { return modListAgentRuns(projectId); }
export async function updateAgentRun(runId: string, status: string) { return modUpdateAgentRun(runId, status as any); }
export async function approveAgentStep(stepId: string) { return modApproveAgentStep(stepId); }
export async function createNote(input: unknown) { return modCreateNote(input); }
export async function listNotes(projectId: string) { return modListNotes(projectId); }
export async function createSelection(input: unknown) { return modCreateSelection(input); }
export async function listSelections(projectId: string) { return modListSelections(projectId); }
export async function createMarkup(input: unknown) { return modCreateMarkup(input); }
export async function listMarkups(projectId: string) { return modListMarkups(projectId); }
export async function listWatchlists(projectId: string) { return modListWatchlists(projectId); }
export async function listLocatorRuns(projectId: string) { return modListLocatorRuns(projectId); }
export async function createWatchlist(input: unknown) { return modCreateWatchlist(input); }
export async function updateWatchlist(projectId: string, id: string, input: unknown) { return modUpdateWatchlist(projectId, id, input); }
export async function deleteWatchlist(projectId: string, id: string) { return modDeleteWatchlist(projectId, id); }
export async function runWatchlist(projectId: string, id: string, options: unknown = {}) { return modRunWatchlist(projectId, id, options); }
export async function runDueLocatorWatchlists(projectId: string, input: unknown = {}) { return modRunDueLocatorWatchlists(projectId, input); }
export async function listPlugins() { return modListPlugins(); }
export async function installPlugin(input: unknown) { return modInstallPlugin(input); }
export async function listQualitySources() { return modListQualitySources(); }
export async function addQualitySource(input: unknown) { return modAddQualitySource(input); }

export async function importProjectFlashcards(projectId: string, input: unknown) {
  const { importProjectFlashcards: modImport } = await import("./hub/learningReview");
  return modImport(projectId, input);
}

export async function listDueProjectFlashcards(projectId: string) {
  const { listDueFlashcards } = await import("./hub/learningReview");
  return listDueFlashcards(projectId);
}

export async function getProjectFlashcardSchedule(projectId: string) {
  const { getFlashcardScheduleSummary } = await import("./hub/learningReview");
  return getFlashcardScheduleSummary(projectId);
}

export async function reviewProjectFlashcard(cardId: string, input: unknown) {
  const { reviewFlashcardSchema } = await import("../shared/contracts");
  const parsed = reviewFlashcardSchema.parse(input);
  const { reviewFlashcard } = await import("./hub/learningReview");
  return reviewFlashcard(cardId, parsed.rating);
}
export async function engineCapabilities() { return modEngineCapabilities(); }
export async function testProvider(input: unknown) { return modTestProvider(input); }
export async function listProviderSettings(projectId: string) { return modListProviderSettings(projectId); }
export async function upsertProviderSetting(projectId: string, input: unknown) { return modUpsertProviderSetting(projectId, input); }

export async function exportObsidianVault(projectId: string) {
  const { exportObsidianVault: modExport } = await import("./hub");
  return modExport(projectId);
}

export async function getVisualSpecDefinitions() {
  const { getVisualSpecDefinitions: modGet } = await import("./hub/workbenchVisuals");
  return modGet();
}

export async function getSourceCoverageVisualSpec(projectId: string) {
  const { getSourceCoverageVisualSpec: modGet } = await import("./hub/workbenchVisuals");
  return modGet(projectId);
}

export async function getConceptMapVisualSpec(projectId: string) {
  const { getConceptMapVisualSpec: modGet } = await import("./hub/workbenchVisuals");
  return modGet(projectId);
}

export async function getClaimEvidenceMatrixVisualSpec(projectId: string) {
  const { getClaimEvidenceMatrixVisualSpec: modGet } = await import("./hub/workbenchVisuals");
  return modGet(projectId);
}

export async function getLearningPathVisualSpec(projectId: string) {
  const { getLearningPathVisualSpec: modGet } = await import("./hub/workbenchVisuals");
  return modGet(projectId);
}

export async function getSourceComparisonVisualSpec(projectId: string) {
  const { getSourceComparisonVisualSpec: modGet } = await import("./hub/workbenchVisuals");
  return modGet(projectId);
}

export async function getSourceTimelineVisualSpec(projectId: string) {
  const { getSourceTimelineVisualSpec: modGet } = await import("./hub/workbenchVisuals");
  return modGet(projectId);
}

export async function generateArtifact(input: unknown) {
  return modGenerateArtifact(input);
}

export async function regenerateArtifact(artifactId: string) {
  const { regenerateArtifact: modRegenerate } = await import("./hub/artifacts");
  return modRegenerate(artifactId);
}

export async function createDemoProject() {
  const { createDemoProject: modCreateDemo } = await import("./hub/demoProject");
  return modCreateDemo();
}

export async function omnidlHandoff(input: { projectId: string; url: string; title?: string }) {
  const { handoffToOmniDL } = await import("./hub/omnidlHandoff");
  return handoffToOmniDL(input);
}

export async function omnidlIngest(input: { projectId: string; url: string; title?: string }) {
  const { ingestFromOmniDL } = await import("./hub/omnidlHandoff");
  return ingestFromOmniDL(input);
}

export async function listEmbeddingProviders() {
  const { listProviders } = await import("./hub/embeddingRegistry");
  return { providers: listProviders() };
}

export async function setEmbeddingProvider(providerId: string) {
  const { activateAndProbeProvider, embeddingRegistry } = await import("./hub/embeddingRegistry");
  await activateAndProbeProvider(providerId);
  return { active: embeddingRegistry.activeProvider.id };
}

export async function listArtifactTemplates() {
  const { listArtifactTemplates: modList } = await import("./hub/artifacts");
  return { templates: modList() };
}

export async function promoteArtifactVersion(artifactId: string, versionId: string) {
  const { promoteArtifactVersion: modPromote } = await import("./hub/artifacts");
  return modPromote(artifactId, versionId);
}

export async function getGraphLayout(projectId: string) {
  const { getGraphLayout: modGet } = await import("./hub/graph");
  return { layout: modGet(projectId) };
}

export async function saveGraphLayout(projectId: string, layout: Record<string, { x: number; y: number }>) {
  const { saveGraphLayout: modSave } = await import("./hub/graph");
  return modSave(projectId, layout);
}

export async function listBackgroundJobs(projectId: string) {
  const { listJobs } = await import("./hub/jobs");
  return { jobs: listJobs(projectId) };
}

export async function getBackgroundJob(jobId: string) {
  const { getJob } = await import("./hub/jobs");
  const job = getJob(jobId);
  if (!job) throw new Error("Job not found");
  return { job };
}

export async function listSynthesisFrameworks() {
  const { listSynthesisFrameworks: modList } = await import("./hub/synthesisFrameworks");
  return { frameworks: modList() };
}

export async function runInsightSynthesis(input: unknown) {
  const { runInsightSynthesis: modRun } = await import("./hub/insightEngine");
  const report = await modRun(input);
  return { report };
}

export async function listInsightHistory(projectId: string) {
  const { listInsightHistory: modList } = await import("./hub/insightEngine");
  return { history: modList(projectId) };
}

export async function getInsightReport(insightId: string) {
  const { getInsightReport: modGet } = await import("./hub/insightPersistence");
  return { report: modGet(insightId) };
}

export async function exportInsightArtifact(insightId: string) {
  const { exportInsightAsArtifact } = await import("./hub/insightPersistence");
  return exportInsightAsArtifact(insightId);
}

export async function discoverObscureAcademicSources(input: unknown) {
  const { discoverObscureAcademicSources: modDiscover } = await import("./hub/obscureDiscovery");
  return modDiscover(input);
}

export async function listObscureAcademicTiers() {
  const { listObscureAcademicTiers: modList } = await import("./hub/academicObscure");
  return { tiers: modList() };
}

export async function getSerendipityGraphVisualSpec(projectId: string, reportId?: string) {
  const { getSerendipityGraphVisualSpec: modGet } = await import("./hub/workbenchVisuals");
  return modGet(projectId, reportId);
}

export function getPublicConfig(host: string) {
  return getPublicConfigFromHub(host);
}

export async function getArtifact(projectId: string, id: string) {
  return modGetArtifact(id);
}

export function getArtifactVersions(artifactId: string) {
  return { versions: modGetArtifactVersions(artifactId) };
}

export function listArtifacts(projectId: string) {
  return modListArtifacts(projectId);
}

export async function discoverSources(input: unknown) {
  const { discoverSources: modDiscover } = await import("./hub/sourceDiscovery");
  return modDiscover(input);
}

export async function refreshSource(sourceId: string, input: unknown) {
  const { refreshSource: modRefresh } = await import("./hub/ingestion");
  return modRefresh(sourceId, input);
}

export async function defineTerm(payload: any) { return modDefineTerm(payload); }
export async function rewriteForColleague(payload: any) { return modRewriteForColleague(payload); }




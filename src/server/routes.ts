import { Router, Response } from "express";
import { ZodError } from "zod";
import { health } from "./services/health";
import {
  chatWithSources,
  createAgentRun,
  createAudioOverview,
  createMarkup,
  createNote,
  createNoteFromSelection,
  createProject,
  createSelection,
  createTask,
  deleteProject,
  deleteSource,
  discoverSources,
  exportProjectBundle,
  exportObsidianVault,
  getAgentRun,
  getDocument,
  getProject,
  getResearchCards,
  getRetrievalConfig,
  getSourceAudit,
  importProjectBundle,
  ingestSource,
  listActivityLog,
  listAgentRuns,
  listArtifacts,
  listArtifactVersions,
  listArtifactVersionsForProject,
  listClaims,
  listCitations,
  listDocuments,
  listNotes,
  listMarkups,
  listProviderSettings,
  listPlugins,
  installPlugin,
  listRetrievalAudits,
  engineCapabilities,
  listProjects,
  listChatMessages,
  listLocatorRuns,
  listLocatorProviderRegistry,
  listLocatorWatchlists,
  listLocatorWatchlistEvents,
  createLocatorWatchlist,
  updateLocatorWatchlist,
  deleteLocatorWatchlist,
  runLocatorWatchlist,
  runDueLocatorWatchlists,
  listQualitySourceCatalog,
  addQualitySource,
  exportQualitySourceRegistry,
  importQualitySourceRegistry,
  listSelections,
  listSources,
  listTasks,
  providerStatus,
  refreshSource,
  testProvider,
  upsertProviderSetting,
  updateAgentRun,
  approveAgentStep,
  updateClaim,
  updateProject,
  updateRetrievalConfig,
  updateSource,
  updateTask,
  explainSelection,
  locateSources,
  hybridSearch,
  listEmbeddingProviders,
  setActiveEmbeddingProvider,
  generateArtifact
} from "./services/index";
import { graphNeighborhood } from "./services/graph";
import {
  getConceptMapVisualSpec,
  getSourceCoverageVisualSpec,
  getClaimEvidenceMatrixVisualSpec,
  getLearningPathVisualSpec,
  getSourceComparisonVisualSpec,
  getSourceTimelineVisualSpec,
  getVisualSpecDefinitions
} from "./visualSpecs";

const apiRouter = Router();

function asyncRoute<T>(handler: () => Promise<T> | T, res: Response) {
  let result: Promise<T> | T;
  try {
    result = handler();
  } catch (error) {
    handleRouteError(error, res);
    return;
  }
  Promise.resolve(result)
    .then((value) => res.json(value))
    .catch((error) => {
      handleRouteError(error, res);
    });
}

function handleRouteError(error: unknown, res: Response) {
  const zodLikeIssues = (error as any)?.issues ?? (error as any)?.errors;
  const zodLikeName = typeof (error as any)?.name === "string" && (error as any).name.toLowerCase().includes("zod");
  if (error instanceof ZodError || zodLikeName || (Array.isArray(zodLikeIssues) && zodLikeIssues.length > 0)) {
    const issues = Array.isArray(zodLikeIssues) ? zodLikeIssues : [];
    res.status(400).json({
      error: {
        message: "Request validation failed",
        details: issues.map((e: any) => `${e.path?.join(".") || "input"}: ${e.message}`)
      }
    });
    return;
  }

  const { status, message } = routeErrorResponse(error);
  if (status >= 500) {
    const sanitizedError = error instanceof Error ? {
      name: error.name,
      message: error.message,
      stack: process.env.NODE_ENV === "development" ? error.stack : undefined
    } : { message: "Unknown error" };
    console.error("[api] Unhandled route error", sanitizedError);
  }
  res.status(status).json({ error: { message } });
}

function routeErrorResponse(error: unknown): { status: number; message: string } {
  const explicitStatus = Number((error as any)?.statusCode ?? (error as any)?.status);
  const rawMessage = typeof (error as any)?.message === "string" && (error as any).message.trim()
    ? (error as any).message.trim()
    : "Internal server error";

  if (Number.isInteger(explicitStatus) && explicitStatus >= 400 && explicitStatus <= 599) {
    return { status: explicitStatus, message: rawMessage };
  }
  if (/not found/i.test(rawMessage)) return { status: 404, message: rawMessage };
  if (/(not authorized|unauthorized|forbidden|consent required)/i.test(rawMessage)) {
    return { status: 401, message: rawMessage };
  }
  if (/(not configured|disabled|not allowed|disallowed|requires|larger than|failed to parse|invalid|missing)/i.test(rawMessage)) {
    return { status: 400, message: rawMessage };
  }
  return { status: 500, message: rawMessage || "Internal server error" };
}

function queryLimit(value: unknown, fallback = 50, max = 200): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = typeof raw === "string" || typeof raw === "number" ? Number(raw) : fallback;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.min(max, Math.floor(parsed)));
}

apiRouter.get("/health", (_req, res) => asyncRoute(() => health(), res));

// Project Management
apiRouter.get("/projects", (_req, res) => asyncRoute(() => ({ projects: listProjects() }), res));
apiRouter.get("/projects/:projectId", (req, res) => asyncRoute(() => ({
  project: getProject(req.params.projectId),
  sources: listSources(req.params.projectId),
  documents: listDocuments(req.params.projectId),
  artifacts: listArtifacts(req.params.projectId),
  artifactVersions: listArtifactVersionsForProject(req.params.projectId),
  claims: listClaims(req.params.projectId),
  citations: listCitations(req.params.projectId),
  selections: listSelections(req.params.projectId),
  markups: listMarkups(req.params.projectId),
  tasks: listTasks(req.params.projectId),
  notes: listNotes(req.params.projectId),
  agentRuns: listAgentRuns(req.params.projectId),
  activity: listActivityLog(req.params.projectId),
  chatMessages: listChatMessages(req.params.projectId)
}), res));
apiRouter.post("/projects", (req, res) => asyncRoute(() => ({ project: createProject(req.body) }), res));
apiRouter.patch("/projects/:projectId", (req, res) => asyncRoute(() => ({ project: updateProject(req.params.projectId, req.body) }), res));
apiRouter.delete("/projects/:projectId", (req, res) => asyncRoute(() => deleteProject(req.params.projectId), res));
apiRouter.get("/projects/:projectId/retrieval-config", (req, res) => asyncRoute(() => ({ config: getRetrievalConfig(req.params.projectId) }), res));
apiRouter.patch("/projects/:projectId/retrieval-config", (req, res) => asyncRoute(() => ({ config: updateRetrievalConfig(req.params.projectId, req.body) }), res));
apiRouter.get("/projects/:projectId/retrieval-audits", (req, res) => asyncRoute(() => ({ audits: listRetrievalAudits(req.params.projectId) }), res));
apiRouter.get("/projects/:projectId/activity", (req, res) => asyncRoute(() => ({ activity: listActivityLog(req.params.projectId) }), res));
apiRouter.get("/projects/:projectId/graph", (req, res) => asyncRoute(() => graphNeighborhood(req.params.projectId, req.query.refId ? String(req.query.refId) : undefined), res));

// Project Export/Import
apiRouter.get("/projects/:projectId/export", (req, res) => asyncRoute(() => exportProjectBundle(req.params.projectId), res));
apiRouter.post("/projects/import", (req, res) => asyncRoute(() => importProjectBundle(req.body), res));
apiRouter.get("/projects/:projectId/obsidian-vault", (req, res) => asyncRoute(() => exportObsidianVault(req.params.projectId), res));

// Source Management
apiRouter.get("/quality-sources", (_req, res) => asyncRoute(() => listQualitySourceCatalog(), res));
apiRouter.post("/quality-sources", (req, res) => asyncRoute(() => ({ source: addQualitySource(req.body) }), res));
apiRouter.get("/quality-sources/export", (_req, res) => asyncRoute(() => exportQualitySourceRegistry(), res));
apiRouter.post("/quality-sources/import", (req, res) => asyncRoute(() => importQualitySourceRegistry(req.body), res));
apiRouter.post("/sources/discover", (req, res) => asyncRoute(() => discoverSources(req.body), res));
apiRouter.post("/search/locate", (req, res) => asyncRoute(() => locateSources(req.body), res));
apiRouter.get("/search/locator-providers", (_req, res) => asyncRoute(() => listLocatorProviderRegistry(), res));
apiRouter.get("/projects/:projectId/locator-runs", (req, res) => asyncRoute(() => ({ runs: listLocatorRuns(req.params.projectId) }), res));
apiRouter.get("/projects/:projectId/locator-watchlists", (req, res) => asyncRoute(() => ({ watchlists: listLocatorWatchlists(req.params.projectId) }), res));
apiRouter.post("/projects/:projectId/locator-watchlists", (req, res) => asyncRoute(() => ({
  watchlist: createLocatorWatchlist({
    ...req.body,
    projectId: req.params.projectId
  })
}), res));
apiRouter.patch("/projects/:projectId/locator-watchlists/:watchlistId", (req, res) => asyncRoute(() => ({
  watchlist: updateLocatorWatchlist(req.params.projectId, req.params.watchlistId, req.body)
}), res));
apiRouter.delete("/projects/:projectId/locator-watchlists/:watchlistId", (req, res) => asyncRoute(() => (
  deleteLocatorWatchlist(req.params.projectId, req.params.watchlistId)
), res));
apiRouter.post("/projects/:projectId/locator-watchlists/:watchlistId/run", (req, res) => asyncRoute(async () => ({
  summary: await runLocatorWatchlist(req.params.projectId, req.params.watchlistId)
}), res));
apiRouter.post("/projects/:projectId/locator-watchlists/run-due", (req, res) => asyncRoute(async () => (
  await runDueLocatorWatchlists(req.params.projectId, req.body)
), res));
apiRouter.get("/projects/:projectId/locator-watchlists/:watchlistId/events", (req, res) => asyncRoute(() => ({
  events: listLocatorWatchlistEvents(
    req.params.projectId,
    req.params.watchlistId,
    queryLimit(req.query.limit)
  )
}), res));
apiRouter.post("/sources/ingest", (req, res) => asyncRoute(() => ingestSource(req.body), res));
apiRouter.get("/sources/:sourceId/audit", (req, res) => asyncRoute(() => getSourceAudit(req.params.sourceId), res));
apiRouter.post("/sources/:sourceId/refresh", (req, res) => asyncRoute(() => refreshSource(req.params.sourceId, req.body), res));
apiRouter.patch("/sources/:sourceId", (req, res) => asyncRoute(() => ({ source: updateSource(req.params.sourceId, req.body) }), res));
apiRouter.delete("/sources/:sourceId", (req, res) => asyncRoute(() => deleteSource(req.params.sourceId), res));

apiRouter.get("/documents/:documentId", (req, res) => asyncRoute(() => getDocument(req.params.documentId), res));

// Intelligence & Reasoning
apiRouter.post("/intelligence/search", (req, res) => asyncRoute(() => hybridSearch(req.body), res));
apiRouter.post("/intelligence/chat", (req, res) => asyncRoute(() => chatWithSources(req.body), res));
apiRouter.post("/intelligence/explain", (req, res) => asyncRoute(() => explainSelection(req.body), res));
apiRouter.post("/intelligence/artifact", (req, res) => asyncRoute(() => generateArtifact(req.body), res));
apiRouter.get("/artifacts/:artifactId/versions", (req, res) => asyncRoute(() => ({ versions: listArtifactVersions(req.params.artifactId) }), res));

// Audio
apiRouter.post("/audio/overview", (req, res) => asyncRoute(() => createAudioOverview(req.body), res));

// Providers & Settings
apiRouter.get("/providers/status", (_req, res) => asyncRoute(() => providerStatus(), res));
apiRouter.get("/engine/capabilities", (_req, res) => asyncRoute(() => engineCapabilities(), res));
apiRouter.post("/providers/test", (req, res) => asyncRoute(() => testProvider(req.body), res));
apiRouter.get("/providers/settings", (_req, res) => asyncRoute(() => listProviderSettings(), res));
apiRouter.patch("/providers/settings", (req, res) => asyncRoute(() => upsertProviderSetting(req.body), res));

// Embeddings
apiRouter.get("/embeddings/providers", (_req, res) => asyncRoute(() => ({ providers: listEmbeddingProviders() }), res));
apiRouter.post("/embeddings/providers/active", (req, res) => asyncRoute(() => {
   setActiveEmbeddingProvider(req.body.id);
   return { success: true };
}, res));

// Visual Specs
apiRouter.get("/projects/:projectId/research-cards", (req, res) => asyncRoute(() => getResearchCards(req.params.projectId), res));
apiRouter.get("/visual-specs", (_req, res) => asyncRoute(() => getVisualSpecDefinitions(), res));
apiRouter.get("/projects/:projectId/visual-specs/source-coverage", (req, res) => asyncRoute(() => getSourceCoverageVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/concept-map", (req, res) => asyncRoute(() => getConceptMapVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/claim-evidence-matrix", (req, res) => asyncRoute(() => getClaimEvidenceMatrixVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/learning-path", (req, res) => asyncRoute(() => getLearningPathVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/source-comparison", (req, res) => asyncRoute(() => getSourceComparisonVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/source-timeline", (req, res) => asyncRoute(() => getSourceTimelineVisualSpec(req.params.projectId), res));

// Selections & Markups
apiRouter.post("/selections", (req, res) => asyncRoute(() => createSelection(req.body), res));
apiRouter.post("/markups", (req, res) => asyncRoute(() => createMarkup(req.body), res));
apiRouter.post("/notes", (req, res) => asyncRoute(() => createNote(req.body), res));
apiRouter.post("/notes/from-selection", (req, res) => asyncRoute(() => createNoteFromSelection(req.body.selectionId), res));

// Evidence
apiRouter.get("/projects/:projectId/claims", (req, res) => asyncRoute(() => ({ claims: listClaims(req.params.projectId) }), res));
apiRouter.patch("/claims/:claimId", (req, res) => asyncRoute(() => ({ claim: updateClaim(req.params.claimId, req.body) }), res));

// Tasks
apiRouter.post("/tasks", (req, res) => asyncRoute(() => createTask(req.body), res));
apiRouter.patch("/tasks/:taskId", (req, res) => asyncRoute(() => ({ task: updateTask(req.params.taskId, req.body) }), res));

// Agents
apiRouter.post("/agents/runs", (req, res) => asyncRoute(() => createAgentRun(req.body), res));
apiRouter.get("/projects/:projectId/agents/runs", (req, res) => asyncRoute(() => ({ runs: listAgentRuns(req.params.projectId) }), res));
apiRouter.patch("/agents/runs/:runId", (req, res) => asyncRoute(() => updateAgentRun(req.params.runId, req.body.status), res));
apiRouter.post("/agents/steps/:stepId/approve", (req, res) => asyncRoute(() => approveAgentStep(req.params.stepId), res));

// Plugins
apiRouter.get("/plugins", (_req, res) => asyncRoute(() => ({ plugins: listPlugins() }), res));
apiRouter.post("/plugins/install", (req, res) => asyncRoute(() => ({ plugin: installPlugin(req.body) }), res));

export { apiRouter };

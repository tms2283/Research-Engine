import { Router, Response } from "express";
import { addQualitySourceSchema, importFlashcardsSchema, reviewFlashcardSchema } from "../shared/contracts";
import { ZodError } from "zod";
import { health } from "./hub/health";
import { streamAutoResearchOutline } from "./hub/autoResearch";
import { formatSseEvent, subscribeAgentRunStream } from "./hub/autoResearchStream";
import { getAgentRun } from "./hub/agents";
import { orchestrateConcierge } from "./hub/concierge";
import { acquireViaBroker, probeAcquisitionBroker } from "./hub/acquisitionBroker";
import { computeGraphNetworkMetrics } from "./hub/graphMetrics";
import { listGraphNodes, listGraphEdges } from "./hub/graph";
import {

  chatSources,
  createAgentRun,
  createAudioOverview,
  createMarkup,
  createNote,
  createProject,
  createSelection,
  createTask,
  deleteProject,
  deleteSource,
  deleteWatchlist,
  exportProject,
  exportObsidianVault,
  getArtifact,
  getArtifactVersions,
  getClaimEvidenceMatrixVisualSpec,
  getConceptMapVisualSpec,
  getDocument,
  getPassage,
  getLearningPathVisualSpec,
  getProject,
  getSource,
  getSourceAudit,
  getSourceComparisonVisualSpec,
  getSourceCoverageVisualSpec,
  getSourceTimelineVisualSpec,
  getVisualSpecDefinitions,
  graphNeighborhood,
  syncProjectGraph,
  listGraphViewModes,
  createGraphEdge,
  deleteGraphEdge,
  updateGraphNode,
  deleteGraphNode,
  suggestGraphView,
  explainGraphEdge,
  materializeInsightGraph,
  createHypothesisNode,
  listHypothesisNodes,
  saveGraphSnapshot,
  listGraphSnapshots,
  diffProjectGraph,
  validateWhatIfEdge,
  confirmWhatIfEdge,
  scoutGraphIsomorphisms,
  getGraphConstellation,
  suggestConstellationProjects,
  getGraphAgentWorkspace,
  generateAutoResearchOutline,
  startAutoResearchRun,
  hybridSearch,
  getRetrievalConfig,
  updateRetrievalConfig,
  listRetrievalAudits,
  // AIS / extension high-quality tools (Define, Depth explain, Humanizer, Detector, vault)
  defineTerm,
  humanizeText,
  detectAiText,
  importProject,
  ingestSource,
  installPlugin,
  listAgentRuns,
  listArtifacts,
  listLocatorProviders,
  listProjects,
  listQualitySources,
  addQualitySource,
  importProjectFlashcards,
  listDueProjectFlashcards,
  getProjectFlashcardSchedule,
  reviewProjectFlashcard,
  listSources,
  listWatchlists,
  locateSources,
  planLocatorQuery,
  runWatchlist,
  testProvider,
  updateClaim,
  updateProject,
  updateSource,
  updateTask,
  updateWatchlist,
  updateAgentRun,
  approveAgentStep,
  explainSelection,
  createWatchlist,
  generateArtifact,
  regenerateArtifact,
  createDemoProject,
  omnidlHandoff,
  omnidlIngest,
  listEmbeddingProviders,
  setEmbeddingProvider,
  listArtifactTemplates,
  promoteArtifactVersion,
  getGraphLayout,
  saveGraphLayout,
  listBackgroundJobs,
  getBackgroundJob,
  listSynthesisFrameworks,
  runInsightSynthesis,
  listInsightHistory,
  getInsightReport,
  exportInsightArtifact,
  discoverObscureAcademicSources,
  listObscureAcademicTiers,
  getSerendipityGraphVisualSpec,
  getPublicConfig,
  createClaimFromSelection,
  createNoteFromSelection,
  discoverSources,
  listNotes,
  listProviderSettings,
  listLocatorRuns,
  upsertProviderSetting,
  refreshSource
} from "./services";

const apiRouter = Router();

const asyncRoute = async (fn: () => Promise<any>, res: Response) => {
  try {
    const result = await fn();
    res.json(result);
  } catch (error: any) {
    if (error instanceof ZodError) {
      res.status(400).json({ message: "Request validation failed", errors: (error as any).errors });
    } else {
      console.error(error);
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  }
};

// Projects
apiRouter.get("/projects", (_req, res) => asyncRoute(async () => listProjects(), res));
apiRouter.get("/projects/:id", (req, res) => asyncRoute(async () => getProject(req.params.id), res));
apiRouter.post("/projects", (req, res) => asyncRoute(async () => createProject(req.body), res));
apiRouter.post("/projects/demo", (_req, res) => asyncRoute(async () => createDemoProject(), res));
apiRouter.patch("/projects/:id", (req, res) => asyncRoute(async () => updateProject(req.params.id, req.body), res));
apiRouter.delete("/projects/:id", (req, res) => asyncRoute(async () => deleteProject(req.params.id), res));
apiRouter.post("/projects/import", (req, res) => asyncRoute(async () => importProject(req.body), res));
apiRouter.get("/projects/:id/export", (req, res) => asyncRoute(async () => exportProject(req.params.id), res));

// Sources
apiRouter.get("/projects/:id/sources", (req, res) => asyncRoute(async () => listSources(req.params.id), res));
apiRouter.get("/projects/:id/graph", (req, res) => asyncRoute(async () => graphNeighborhood(req.params.id, req.query.refId as string | undefined, req.query as Record<string, unknown>), res));
apiRouter.post("/projects/:id/graph/sync", (req, res) => asyncRoute(async () => syncProjectGraph(req.params.id), res));
apiRouter.get("/graph/view-modes", (_req, res) => asyncRoute(async () => listGraphViewModes(), res));
apiRouter.post("/projects/:id/graph/edges", (req, res) => asyncRoute(async () => createGraphEdge({ ...req.body, projectId: req.params.id }), res));
apiRouter.delete("/projects/:id/graph/edges/:edgeId", (req, res) => asyncRoute(async () => deleteGraphEdge(req.params.edgeId), res));
apiRouter.patch("/projects/:id/graph/nodes/:nodeId", (req, res) => asyncRoute(async () => updateGraphNode(req.params.nodeId, req.body), res));
apiRouter.delete("/projects/:id/graph/nodes/:nodeId", (req, res) => asyncRoute(async () => deleteGraphNode(req.params.nodeId), res));
apiRouter.get("/projects/:id/graph/layout", (req, res) => asyncRoute(async () => getGraphLayout(req.params.id), res));
apiRouter.patch("/projects/:id/graph/layout", (req, res) => asyncRoute(async () => saveGraphLayout(req.params.id, req.body.layout || {}), res));
apiRouter.get("/projects/:id/graph/suggest-view", (req, res) => asyncRoute(async () => suggestGraphView(req.params.id, typeof req.query.intent === "string" ? req.query.intent : undefined), res));
apiRouter.get("/projects/:id/graph/edges/:edgeId/explain", (req, res) => asyncRoute(async () => explainGraphEdge(req.params.edgeId), res));
apiRouter.post("/projects/:id/graph/hypotheses", (req, res) => asyncRoute(async () => createHypothesisNode({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/projects/:id/graph/hypotheses", (req, res) => asyncRoute(async () => listHypothesisNodes(req.params.id), res));
apiRouter.post("/projects/:id/graph/snapshots", (req, res) => asyncRoute(async () => saveGraphSnapshot(req.params.id, req.body.label), res));
apiRouter.get("/projects/:id/graph/snapshots", (req, res) => asyncRoute(async () => listGraphSnapshots(req.params.id), res));
apiRouter.get("/projects/:id/graph/diff", (req, res) => asyncRoute(async () => diffProjectGraph(req.params.id, typeof req.query.baseline === "string" ? req.query.baseline : undefined), res));
apiRouter.post("/projects/:id/graph/what-if", (req, res) => asyncRoute(async () => validateWhatIfEdge({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/graph/edges/:edgeId/confirm-what-if", (req, res) => asyncRoute(async () => confirmWhatIfEdge(req.params.id, req.params.edgeId), res));
apiRouter.get("/projects/:id/graph/constellation/suggestions", (req, res) => asyncRoute(async () => suggestConstellationProjects(req.params.id), res));
apiRouter.get("/graph/constellation", (req, res) => asyncRoute(async () => {
  const raw = req.query.projectIds;
  const projectIds = typeof raw === "string" ? raw.split(",").map((item) => item.trim()).filter(Boolean) : [];
  return getGraphConstellation(projectIds);
}, res));
apiRouter.post("/graph/isomorphism-scout", (req, res) => asyncRoute(async () => scoutGraphIsomorphisms(req.body.projectIds || []), res));
apiRouter.get("/projects/:id/graph/agent-workspace", (req, res) => asyncRoute(async () => getGraphAgentWorkspace(req.params.id), res));
apiRouter.post("/projects/:id/auto-research/outline", (req, res) => asyncRoute(async () => generateAutoResearchOutline({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/projects/:id/auto-research/outline/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  void streamAutoResearchOutline({
    projectId: req.params.id,
    topic: String(req.query.topic || ""),
    preset: req.query.preset || "medium",
    smartMode: req.query.smartMode !== "false"
  }, (event, data) => {
    if (!res.writableEnded) res.write(formatSseEvent(event, data));
  }).then(() => {
    if (!res.writableEnded) res.end();
  }).catch((error) => {
    if (!res.writableEnded) {
      res.write(formatSseEvent("error", { message: error instanceof Error ? error.message : String(error) }));
      res.end();
    }
  });
  req.on("close", () => {
    if (!res.writableEnded) res.end();
  });
});
apiRouter.post("/projects/:id/auto-research/runs", (req, res) => asyncRoute(async () => startAutoResearchRun({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/agents/runs/:runId/stream", (req, res) => {
  const runId = req.params.runId;
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (event: string, data: Record<string, unknown>) => {
    if (!res.writableEnded) res.write(formatSseEvent(event, data));
  };

  try {
    const state = getAgentRun(runId);
    send("run_status", { status: state.run.status, goal: state.run.goal });
    for (const step of state.steps) {
      if (step.role.startsWith("auto_node:")) {
        send("node_step", {
          role: step.role,
          status: step.status,
          output: step.outputJson || {}
        });
      }
    }
    if (state.run.status === "completed" || state.run.status === "stopped") {
      send("run_complete", { status: state.run.status });
      res.end();
      return;
    }

    const unsubscribe = subscribeAgentRunStream(runId, send);
    const poll = setInterval(() => {
      try {
        const latest = getAgentRun(runId);
        send("run_status", { status: latest.run.status });
        if (latest.run.status === "completed" || latest.run.status === "stopped" || latest.run.status === "paused") {
          send("run_complete", { status: latest.run.status });
          clearInterval(poll);
          unsubscribe();
          if (!res.writableEnded) res.end();
        }
      } catch {
        clearInterval(poll);
        unsubscribe();
        if (!res.writableEnded) res.end();
      }
    }, 2000);

    req.on("close", () => {
      clearInterval(poll);
      unsubscribe();
    });
  } catch (error) {
    send("error", { message: error instanceof Error ? error.message : String(error) });
    res.end();
  }
});
apiRouter.get("/projects/:id/jobs", (req, res) => asyncRoute(async () => listBackgroundJobs(req.params.id), res));
apiRouter.get("/jobs/:id", (req, res) => asyncRoute(async () => getBackgroundJob(req.params.id), res));
apiRouter.get("/config/public", (req, res) => asyncRoute(async () => getPublicConfig(req.get("host") || "127.0.0.1:8787"), res));
apiRouter.get("/artifact-templates", (_req, res) => asyncRoute(async () => listArtifactTemplates(), res));

apiRouter.post("/projects/:id/sources", (req, res) => asyncRoute(async () => ingestSource({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/sources/ingest", (req, res) => asyncRoute(async () => ingestSource({ ...req.body, projectId: req.params.id }), res));

apiRouter.get("/sources/:id", (req, res) => asyncRoute(async () => getSource(req.params.id), res));
apiRouter.patch("/sources/:id", (req, res) => asyncRoute(async () => updateSource(req.params.id, req.body), res));
apiRouter.post("/sources/:id/refresh", (req, res) => asyncRoute(async () => refreshSource(req.params.id, req.body), res));
apiRouter.delete("/projects/:projectId/sources/:id", (req, res) => asyncRoute(async () => deleteSource(req.params.projectId, req.params.id), res));
apiRouter.get("/sources/:id/audit", (req, res) => asyncRoute(async () => getSourceAudit(req.params.id), res));

// Documents
apiRouter.get("/documents/:id", (req, res) => asyncRoute(async () => getDocument(req.params.id), res));
apiRouter.get("/passages/:id", (req, res) => asyncRoute(async () => ({ passage: getPassage(req.params.id) }), res));

// Locator / Discovery
apiRouter.post("/projects/:id/locate", (req, res) => asyncRoute(async () => locateSources({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/locate/plan", (req, res) => asyncRoute(async () => planLocatorQuery(req.params.id, req.body.query), res));
apiRouter.get("/projects/:id/locator/runs", (req, res) => asyncRoute(async () => listLocatorRuns(req.params.id), res));
apiRouter.get("/locator/providers", (_req, res) => asyncRoute(async () => listLocatorProviders(), res));
apiRouter.post("/locator/providers/:id/test", (req, res) => asyncRoute(async () => testProvider({ provider: req.params.id }), res));
apiRouter.post("/discovery", (req, res) => asyncRoute(async () => discoverSources(req.body), res));

// Watchlists
apiRouter.get("/projects/:id/watchlists", (req, res) => asyncRoute(async () => listWatchlists(req.params.id), res));
apiRouter.post("/projects/:id/watchlists", (req, res) => asyncRoute(async () => createWatchlist({ ...req.body, projectId: req.params.id }), res));
apiRouter.patch("/projects/:projectId/watchlists/:id", (req, res) => asyncRoute(async () => updateWatchlist(req.params.projectId, req.params.id, req.body), res));
apiRouter.delete("/projects/:projectId/watchlists/:id", (req, res) => asyncRoute(async () => deleteWatchlist(req.params.projectId, req.params.id), res));
apiRouter.post("/projects/:projectId/watchlists/:id/run", (req, res) => asyncRoute(async () => runWatchlist(req.params.projectId, req.params.id), res));

apiRouter.get("/synthesis/frameworks", (_req, res) => asyncRoute(async () => listSynthesisFrameworks(), res));
apiRouter.post("/projects/:id/insights", (req, res) => asyncRoute(async () => runInsightSynthesis({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/projects/:id/insights/history", (req, res) => asyncRoute(async () => listInsightHistory(req.params.id), res));
apiRouter.get("/insights/:insightId", (req, res) => asyncRoute(async () => getInsightReport(req.params.insightId), res));
apiRouter.post("/insights/:insightId/export-artifact", (req, res) => asyncRoute(async () => exportInsightArtifact(req.params.insightId), res));
apiRouter.post("/insights/:insightId/materialize-graph", (req, res) => asyncRoute(async () => materializeInsightGraph(req.params.insightId), res));
apiRouter.get("/academic/obscure-tiers", (_req, res) => asyncRoute(async () => listObscureAcademicTiers(), res));
apiRouter.post("/academic/obscure-discovery", (req, res) => asyncRoute(async () => discoverObscureAcademicSources(req.body), res));

// Intelligence (real LLM-backed for best quality)
apiRouter.post("/projects/:id/ask", (req, res) => asyncRoute(async () => chatSources({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/concierge", (req, res) => asyncRoute(async () => orchestrateConcierge({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/integrations/acquisition/health", (_req, res) => asyncRoute(async () => probeAcquisitionBroker(), res));
apiRouter.post("/projects/:id/acquisition", (req, res) => asyncRoute(async () => acquireViaBroker({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/projects/:id/graph/metrics", (req, res) => asyncRoute(async () => {
  const nodes = listGraphNodes(req.params.id).map((node) => ({ id: node.id, label: node.label, kind: node.kind }));
  const edges = listGraphEdges(req.params.id).map((edge) => ({
    id: edge.id,
    sourceId: edge.sourceNodeId,
    targetId: edge.targetNodeId,
    kind: edge.kind
  }));
  return { metrics: computeGraphNetworkMetrics(nodes, edges) };
}, res));
apiRouter.post("/projects/:id/explain", (req, res) => asyncRoute(async () => explainSelection({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/search", (req, res) => asyncRoute(async () => hybridSearch({ ...req.body, projectId: req.params.id }), res));

// Retrieval Config & Audits
apiRouter.get("/projects/:id/retrieval-config", (req, res) => asyncRoute(async () => ({ config: getRetrievalConfig(req.params.id) }), res));
apiRouter.patch("/projects/:id/retrieval-config", (req, res) => asyncRoute(async () => ({ config: updateRetrievalConfig(req.params.id, req.body) }), res));
apiRouter.get("/projects/:id/retrieval-audits", (req, res) => asyncRoute(async () => ({ audits: listRetrievalAudits(req.params.id) }), res));

// AIS / Extension endpoints (Define, Depth Engine explain at levels, Humanizer, Detector, vault actions)
// These power the "ais-*" context menus in the OmniDL extension for in-page research help.
apiRouter.post("/define", (req, res) => asyncRoute(async () => defineTerm(req.body), res));
apiRouter.post("/explain", (req, res) => asyncRoute(async () => explainSelection(req.body), res));
apiRouter.post("/humanize", (req, res) => asyncRoute(async () => humanizeText(req.body), res));
apiRouter.post("/detect", (req, res) => asyncRoute(async () => detectAiText(req.body), res));
apiRouter.post("/vault/save-selection", (req, res) => asyncRoute(async () => {
  // For best modularity: create a selection in Scholar (or forward to OmniDL). Here we create a lightweight record.
  const { text, url, projectId } = req.body;
  if (projectId) {
    return createSelection({ projectId, selectedText: text, documentId: "inpage", charStart: 0, charEnd: (text||"").length });
  }
  return { saved: true, note: "Selection received (provide projectId for full Scholar storage)" };
}, res));
apiRouter.post("/vault/seed-bank", (req, res) => asyncRoute(async () => {
  const { topic, url } = req.body;
  // Simple seed bank entry (can be enhanced to use central or Scholar SeedBank model later)
  return { added: true, topic, url, note: "Added to research seeds (Scholar can expand this into a project)" };
}, res));

const aisRouter = Router();
aisRouter.post("/define", (req, res) => asyncRoute(async () => defineTerm(req.body), res));
aisRouter.post("/explain", (req, res) => asyncRoute(async () => explainSelection(req.body), res));
aisRouter.post("/humanize", (req, res) => asyncRoute(async () => humanizeText(req.body), res));
aisRouter.post("/detect", (req, res) => asyncRoute(async () => detectAiText(req.body), res));
aisRouter.post("/vault/save-selection", (req, res) => asyncRoute(async () => {
  const { text, url, projectId } = req.body;
  if (projectId) {
    return createSelection({ projectId, selectedText: text, documentId: "inpage", charStart: 0, charEnd: (text||"").length });
  }
  return { saved: true, note: "Selection received (provide projectId for full Scholar storage)" };
}, res));
aisRouter.post("/vault/seed-bank", (req, res) => asyncRoute(async () => {
  const { topic, url } = req.body;
  return { added: true, topic, url, note: "Added to research seeds (Scholar can expand this into a project)" };
}, res));
apiRouter.use("/ais", aisRouter);

// Artifacts
apiRouter.get("/projects/:id/artifacts", (req, res) => asyncRoute(async () => listArtifacts(req.params.id), res));
apiRouter.post("/projects/:id/artifacts", (req, res) => asyncRoute(async () => generateArtifact({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:projectId/artifacts/:artifactId/regenerate", (req, res) => asyncRoute(async () => regenerateArtifact(req.params.artifactId), res));
apiRouter.post("/projects/:projectId/artifacts/:artifactId/versions/:versionId/promote", (req, res) => asyncRoute(async () => promoteArtifactVersion(req.params.artifactId, req.params.versionId), res));
apiRouter.get("/projects/:projectId/artifacts/:id", (req, res) => asyncRoute(async () => getArtifact(req.params.projectId, req.params.id), res));
apiRouter.get("/projects/:projectId/artifacts/:id/versions", (req, res) => asyncRoute(async () => getArtifactVersions(req.params.id), res));
apiRouter.get("/artifacts/:artifactId/versions", (req, res) => asyncRoute(async () => getArtifactVersions(req.params.artifactId), res));
apiRouter.get("/embeddings/providers", (_req, res) => asyncRoute(async () => listEmbeddingProviders(), res));
apiRouter.post("/embeddings/providers/:id/activate", (req, res) => asyncRoute(async () => setEmbeddingProvider(req.params.id), res));
apiRouter.post("/integrations/omnidl/handoff", (req, res) => asyncRoute(async () => omnidlHandoff(req.body), res));
apiRouter.post("/integrations/omnidl/ingest", (req, res) => asyncRoute(async () => omnidlIngest(req.body), res));

// Notes & Selections
apiRouter.get("/projects/:id/notes", (req, res) => asyncRoute(async () => listNotes(req.params.id), res));
apiRouter.post("/projects/:id/notes", (req, res) => asyncRoute(async () => createNote({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/selections", (req, res) => asyncRoute(async () => createSelection({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/markups", (req, res) => asyncRoute(async () => createMarkup({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/selections/:selectionId/note", (req, res) => asyncRoute(async () => createNoteFromSelection(req.params.selectionId), res));
apiRouter.post("/selections/:selectionId/claim", (req, res) => asyncRoute(async () => createClaimFromSelection(req.params.selectionId, req.body), res));
apiRouter.patch("/claims/:claimId", (req, res) => asyncRoute(async () => updateClaim(req.params.claimId, req.body), res));

// Provider status
apiRouter.get("/providers/status", (_req, res) => asyncRoute(async () => {
  const { providerStatus: modProviderStatus } = await import("./hub/providers");
  return modProviderStatus();
}, res));
apiRouter.get("/projects/:id/providers/settings", (req, res) => asyncRoute(async () => listProviderSettings(req.params.id), res));
apiRouter.post("/projects/:id/providers/settings", (req, res) => asyncRoute(async () => upsertProviderSetting(req.params.id, req.body), res));

// Agents
apiRouter.get("/projects/:id/agents/runs", (req, res) => asyncRoute(async () => listAgentRuns(req.params.id), res));
apiRouter.post("/projects/:id/agents/runs", (req, res) => asyncRoute(async () => createAgentRun({ ...req.body, projectId: req.params.id }), res));
apiRouter.patch("/agents/runs/:runId", (req, res) => asyncRoute(async () => updateAgentRun(req.params.runId, req.body.status), res));
apiRouter.post("/agents/steps/:stepId/approve", (req, res) => asyncRoute(async () => approveAgentStep(req.params.stepId), res));
apiRouter.post("/projects/:id/audio-overviews", (req, res) => asyncRoute(async () => createAudioOverview({ ...req.body, projectId: req.params.id }), res));

// Visual Specs
apiRouter.get("/visual-specs/definitions", (_req, res) => asyncRoute(async () => getVisualSpecDefinitions(), res));
apiRouter.get("/projects/:id/visual-specs/source-coverage", (req, res) => asyncRoute(async () => getSourceCoverageVisualSpec(req.params.id), res));
apiRouter.get("/projects/:id/visual-specs/concept-map", (req, res) => asyncRoute(async () => getConceptMapVisualSpec(req.params.id), res));
apiRouter.get("/projects/:id/visual-specs/claim-evidence-matrix", (req, res) => asyncRoute(async () => getClaimEvidenceMatrixVisualSpec(req.params.id), res));
apiRouter.get("/projects/:id/visual-specs/learning-path", (req, res) => asyncRoute(async () => getLearningPathVisualSpec(req.params.id), res));
apiRouter.get("/projects/:id/visual-specs/source-comparison", (req, res) => asyncRoute(async () => getSourceComparisonVisualSpec(req.params.id), res));
apiRouter.get("/projects/:id/visual-specs/source-timeline", (req, res) => asyncRoute(async () => getSourceTimelineVisualSpec(req.params.id), res));
apiRouter.get("/projects/:id/visual-specs/serendipity-graph", (req, res) => asyncRoute(async () => getSerendipityGraphVisualSpec(req.params.id, typeof req.query.reportId === "string" ? req.query.reportId : undefined), res));

// Export
apiRouter.get("/projects/:id/export/obsidian", (req, res) => asyncRoute(async () => exportObsidianVault(req.params.id), res));

// Quality Catalog
apiRouter.get("/quality-catalog", (_req, res) => asyncRoute(async () => listQualitySources(), res));
apiRouter.post("/quality-catalog", (req, res) => asyncRoute(async () => addQualitySource(addQualitySourceSchema.parse(req.body)), res));

// Learning / FSRS
apiRouter.get("/projects/:id/learning/flashcards/due", (req, res) => asyncRoute(async () => listDueProjectFlashcards(req.params.id), res));
apiRouter.get("/projects/:id/learning/flashcards/schedule", (req, res) => asyncRoute(async () => getProjectFlashcardSchedule(req.params.id), res));
apiRouter.post("/projects/:id/learning/flashcards/import", (req, res) => asyncRoute(async () => importProjectFlashcards(req.params.id, req.body), res));
apiRouter.post("/learning/flashcards/:id/review", (req, res) => asyncRoute(async () => reviewProjectFlashcard(req.params.id, reviewFlashcardSchema.parse(req.body)), res));

// Plugins
apiRouter.get("/plugins", (_req, res) => asyncRoute(async () => ({ plugins: [] }), res));
apiRouter.post("/plugins/install", (req, res) => asyncRoute(async () => installPlugin(req.body), res));

apiRouter.get("/health", (_req, res) => asyncRoute(async () => health(), res));

// OmniDL Extension Integration
apiRouter.post("/vault/report-article", (req, res) => asyncRoute(async () => {
  console.log("[Scholar] OmniDL Extension saved an article:", req.body.url);
  return { success: true };
}, res));

export { apiRouter };



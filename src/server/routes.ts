import { Router, Response } from "express";
import { addQualitySourceSchema, importFlashcardsSchema, reviewFlashcardSchema } from "../shared/contracts";
import { ZodError } from "zod";
import { health } from "./hub/health";
import { streamAutoResearchOutline } from "./hub/autoResearch";
import { formatSseEvent, subscribeAgentRunStream } from "./hub/autoResearchStream";
import { getAgentRun } from "./hub/agents";
import { chatSourcesWithCurrentWeb, orchestrateConcierge } from "./hub/concierge";
import { acquireViaBroker, probeAcquisitionBroker } from "./hub/acquisitionBroker";
import { computeGraphNetworkMetrics } from "./hub/graphMetrics";
import { listGraphNodes, listGraphEdges } from "./hub/graph";
import { buildUnderstandingMeter } from "./hub/understandingMeter";
import { buildExtractionTable } from "./hub/extractionTable";
import { getAgentCapabilities, getAgentToolSchemas } from "./hub/agentCapabilities";
import { buildAgentContext } from "./hub/agentContext";
import { buildInstrumentReading } from "./hub/instrument";
import { verifyDraft } from "./hub/verifyDraft";
import {
  listResearchLines,
  createResearchLine,
  updateResearchLine,
  getResearchLine,
  pinToResearchLine,
  addResearchLineNode,
  researchLineViewSchema
} from "./hub/researchLines";
import { castRoomVote, getProjectRoom, getRoomTurn, listRoomTurns, postRoomTurn } from "./hub/projectRoom";
import { askSubscription } from "./hub/subscriptionAsk";
import { routeSourceFree, SourceFreeRejected } from "./hub/sourceFreeRoute";
import { discoverQuestionSources } from "./hub/questionResearch";
import { buildAgentOpenApi } from "./hub/agentOpenApi";
import { closeStructuralGap } from "./hub/gapClose";
import { exportMemoryLogShaped } from "./hub/memoryExport";
import { cancelAgentJob, enqueueAcquisitionJob, getAgentJob, listProjectAgentJobs } from "./hub/agentJobs";
import { captureFromPop, saveSelectionToVault } from "./hub/popCapture";
import { exportBreakthroughRunArtifact, listThinkingMethods, runBreakthroughMode, runDialecticProtocol, runThinkingPanel } from "./hub/thinking";
import { listMethodRuns, getMethodRun } from "./hub/thinking/methodRunLedger";
import { runScientificMethod } from "./hub/scientificMethodRunner";
import { submitIndependentVerification } from "./hub/independentVerificationRunner";
import { orchestrateIndependentVerification } from "./hub/independentVerificationOrchestrator";
import {
  createForecastShadow,
  getForecastCalibration,
  listForecastShadows,
  resolveForecastShadow,
  voidForecastShadow
} from "./hub/forecastService";
import { ablateMethodRun, replayMethodRun } from "./hub/methodRunReplay";
import { ablateMethodRunSchema, replayMethodRunSchema } from "../shared/contracts";
import { evaluateBioAsqRetrievalSchema, evaluateComparativeResearchFixtureSchema, evaluateExternalComparativeCapturesSchema, runScholarBioAsqSampleSchema, runScholarGoldCorpusBenchmarkSchema } from "../shared/contracts";
import { evaluateComparativeResearchBenchmark } from "./evals/comparativeResearchBenchmark";
import { createComparativeResearchFixtureManifest } from "./evals/comparativeResearchFixtures";
import { runScholarGoldCorpusBenchmark } from "./evals/scholarGoldCorpusBenchmark";
import {
  createExternalComparativeCapturePack,
  toComparativeSystemRun,
  type ExternalComparativeCapture
} from "./evals/externalComparativeCapture";
import { evaluateBioAsqRetrieval, runScholarBioAsqRetrievalSample } from "./evals/bioAsqRetrievalBenchmark";
import {
  createEpistemicObject,
  getEpistemicObject,
  listEpistemicObjects,
  proposeEpistemicTransition,
  getEpistemicObjectTimeline,
  exportEpistemicObjectBundle,
  importEpistemicObjectBundle,
  getEpistemicObjectAblation
} from "./hub/epistemicObjects";
import { buildResearchPacket } from "./hub/researchPacket";
import {
  bindClaimDependency,
  claimStaleness,
  knowledgeDelta,
  markClaimVerified,
  mintClaim,
  recordCounterArgument,
  recordPreregistration,
  regenerateClaimBriefing,
  verificationQueue
} from "./hub/claimWeek";
import {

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
  defineTerm,
  rewriteForColleague,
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
  runDueLocatorWatchlists,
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
apiRouter.post("/paradigm/web-search", (req, res) => asyncRoute(async () => discoverQuestionSources(req.body), res));

// Watchlists
apiRouter.get("/projects/:id/watchlists", (req, res) => asyncRoute(async () => listWatchlists(req.params.id), res));
apiRouter.post("/projects/:id/watchlists", (req, res) => asyncRoute(async () => createWatchlist({ ...req.body, projectId: req.params.id }), res));
apiRouter.patch("/projects/:projectId/watchlists/:id", (req, res) => asyncRoute(async () => updateWatchlist(req.params.projectId, req.params.id, req.body), res));
apiRouter.delete("/projects/:projectId/watchlists/:id", (req, res) => asyncRoute(async () => deleteWatchlist(req.params.projectId, req.params.id), res));
apiRouter.post("/projects/:projectId/watchlists/:id/run", (req, res) => asyncRoute(async () => runWatchlist(req.params.projectId, req.params.id, req.body), res));
apiRouter.post("/projects/:id/watchlists/run-due", (req, res) => asyncRoute(async () => runDueLocatorWatchlists(req.params.id, req.body ?? {}), res));

apiRouter.get("/synthesis/frameworks", (_req, res) => asyncRoute(async () => listSynthesisFrameworks(), res));
apiRouter.get("/thinking/methods", (req, res) =>
  asyncRoute(async () => listThinkingMethods({
    kind: typeof req.query.kind === "string" ? req.query.kind : undefined,
    category: typeof req.query.category === "string" ? req.query.category : undefined
  }), res)
);
apiRouter.get("/evals/research/comparative/manifest", (_req, res) =>
  asyncRoute(async () => createComparativeResearchFixtureManifest(), res)
);
apiRouter.post("/evals/research/comparative/run", (req, res) =>
  asyncRoute(async () => {
    const parsed = evaluateComparativeResearchFixtureSchema.parse(req.body);
    return evaluateComparativeResearchBenchmark(createComparativeResearchFixtureManifest(), parsed.runs);
  }, res)
);
apiRouter.post("/evals/research/scholar-gold/run", (req, res) =>
  asyncRoute(async () => {
    const parsed = runScholarGoldCorpusBenchmarkSchema.parse(req.body);
    return runScholarGoldCorpusBenchmark(parsed.mutation ?? null);
  }, res)
);
apiRouter.get("/evals/research/external-capture/pack", (_req, res) =>
  asyncRoute(async () => createExternalComparativeCapturePack(), res)
);
apiRouter.post("/evals/research/external-capture/evaluate", (req, res) =>
  asyncRoute(async () => {
    const parsed = evaluateExternalComparativeCapturesSchema.parse(req.body);
    const pack = createExternalComparativeCapturePack();
    const captures = parsed.captures.map((capture) =>
      toComparativeSystemRun(capture as ExternalComparativeCapture, pack)
    );
    return {
      verificationStatus: "observer_attested_not_independently_verified",
      captures,
      report: evaluateComparativeResearchBenchmark(
        createComparativeResearchFixtureManifest(),
        captures.map((capture) => capture.run)
      )
    };
  }, res)
);
apiRouter.post("/evals/research/bioasq/retrieval/evaluate", (req, res) =>
  asyncRoute(async () => {
    const parsed = evaluateBioAsqRetrievalSchema.parse(req.body);
    return evaluateBioAsqRetrieval(parsed.dataset, parsed.runs);
  }, res)
);
apiRouter.post("/evals/research/bioasq/retrieval/run-scholar-sample", (req, res) =>
  asyncRoute(async () => {
    const parsed = runScholarBioAsqSampleSchema.parse(req.body);
    return runScholarBioAsqRetrievalSample(parsed.dataset, {
      maxQuestions: parsed.maxQuestions,
      publicationDateEnd: parsed.publicationDateEnd
    });
  }, res)
);
apiRouter.post("/projects/:id/thinking/breakthrough", (req, res) =>
  asyncRoute(async () => runBreakthroughMode({ ...req.body, projectId: req.params.id }), res)
);
apiRouter.post("/projects/:id/thinking/panel", (req, res) =>
  asyncRoute(async () => runThinkingPanel({ ...req.body, projectId: req.params.id }), res)
);
apiRouter.post("/projects/:id/thinking/dialectic", (req, res) =>
  asyncRoute(async () => runDialecticProtocol({ ...req.body, projectId: req.params.id }), res)
);
apiRouter.post("/projects/:id/thinking/scientific", (req, res) =>
  asyncRoute(async () => runScientificMethod({ ...req.body, projectId: req.params.id }), res)
);
apiRouter.post("/projects/:id/verification/independent", (req, res) =>
  asyncRoute(async () => submitIndependentVerification({ ...req.body, projectId: req.params.id }), res)
);
apiRouter.post("/projects/:id/verification/independent/run", (req, res) =>
  asyncRoute(async () => orchestrateIndependentVerification({ ...req.body, projectId: req.params.id }), res)
);
apiRouter.get("/projects/:id/forecasts", (req, res) =>
  asyncRoute(async () => listForecastShadows(
    req.params.id,
    typeof req.query.epistemicObjectId === "string" ? req.query.epistemicObjectId : undefined
  ), res)
);
apiRouter.post("/projects/:id/forecasts", (req, res) =>
  asyncRoute(async () => createForecastShadow({ ...req.body, projectId: req.params.id }), res)
);
apiRouter.post("/projects/:id/forecasts/:forecastId/resolve", (req, res) =>
  asyncRoute(async () => resolveForecastShadow({
    ...req.body,
    projectId: req.params.id,
    forecastId: req.params.forecastId
  }), res)
);
apiRouter.post("/projects/:id/forecasts/:forecastId/void", (req, res) =>
  asyncRoute(async () => voidForecastShadow({
    ...req.body,
    projectId: req.params.id,
    forecastId: req.params.forecastId
  }), res)
);
apiRouter.get("/projects/:id/forecasts/calibration", (req, res) =>
  asyncRoute(async () => getForecastCalibration(
    req.params.id,
    typeof req.query.binCount === "string" ? Number(req.query.binCount) : 10
  ), res)
);
apiRouter.get("/projects/:id/thinking/runs", (req, res) =>
  asyncRoute(async () => ({ runs: listMethodRuns(req.params.id) }), res)
);
apiRouter.get("/thinking/runs/:runId", (req, res) =>
  asyncRoute(async () => ({ run: getMethodRun(req.params.runId) }), res)
);
apiRouter.post("/projects/:id/thinking/runs/:runId/replay", (req, res) =>
  asyncRoute(async () => {
    const parsed = replayMethodRunSchema.parse({ projectId: req.params.id, runId: req.params.runId });
    const run = getMethodRun(parsed.runId);
    if (run.projectId !== parsed.projectId) throw new Error("MethodRun does not belong to this project.");
    return replayMethodRun(parsed.runId);
  }, res)
);
apiRouter.post("/projects/:id/thinking/runs/:runId/ablate", (req, res) =>
  asyncRoute(async () => {
    const parsed = ablateMethodRunSchema.parse({ ...req.body, projectId: req.params.id, runId: req.params.runId });
    const run = getMethodRun(parsed.runId);
    if (run.projectId !== parsed.projectId) throw new Error("MethodRun does not belong to this project.");
    return ablateMethodRun(parsed.runId, parsed.componentIds, parsed.metrics, {
      budget: parsed.budget,
      design: parsed.design
    });
  }, res)
);
apiRouter.post("/thinking/runs/:runId/export-artifact", (req, res) =>
  asyncRoute(async () => exportBreakthroughRunArtifact(req.params.runId), res)
);
apiRouter.post("/projects/:id/insights", (req, res) => asyncRoute(async () => runInsightSynthesis({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/projects/:id/insights/history", (req, res) => asyncRoute(async () => listInsightHistory(req.params.id), res));
apiRouter.get("/insights/:insightId", (req, res) => asyncRoute(async () => getInsightReport(req.params.insightId), res));
apiRouter.post("/insights/:insightId/export-artifact", (req, res) => asyncRoute(async () => exportInsightArtifact(req.params.insightId), res));
apiRouter.post("/insights/:insightId/materialize-graph", (req, res) => asyncRoute(async () => materializeInsightGraph(req.params.insightId), res));
apiRouter.get("/academic/obscure-tiers", (_req, res) => asyncRoute(async () => listObscureAcademicTiers(), res));
apiRouter.post("/academic/obscure-discovery", (req, res) => asyncRoute(async () => discoverObscureAcademicSources(req.body), res));

// Intelligence (real LLM-backed for best quality)
apiRouter.post("/cognition/source-free", (req, res) => {
  void (async () => {
    try {
      res.json(await routeSourceFree(req.body));
    } catch (error) {
      if (error instanceof SourceFreeRejected) {
        res.status(400).json({ message: error.message });
        return;
      }
      console.error(error);
      const message = error instanceof Error ? error.message : "Internal server error";
      res.status(500).json({ message });
    }
  })();
});
apiRouter.post("/projects/:id/ask", (req, res) => asyncRoute(async () => chatSourcesWithCurrentWeb({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/concierge", (req, res) => asyncRoute(async () => orchestrateConcierge({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/integrations/acquisition/health", (_req, res) => asyncRoute(async () => probeAcquisitionBroker(), res));
apiRouter.post("/projects/:id/acquisition", (req, res) => asyncRoute(async () => acquireViaBroker({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/acquisition/jobs", (req, res) => asyncRoute(async () => enqueueAcquisitionJob({ ...req.body, projectId: req.params.id }), res));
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

// Extension endpoints. Colleague register names its audience. Detector routes are not mounted.
apiRouter.post("/define", (req, res) => asyncRoute(async () => defineTerm(req.body), res));
apiRouter.post("/explain", (req, res) => asyncRoute(async () => explainSelection(req.body), res));
apiRouter.post("/colleague-register", (req, res) => asyncRoute(async () => rewriteForColleague(req.body), res));
apiRouter.post("/vault/save-selection", (req, res) => asyncRoute(async () => saveSelectionToVault(req.body || {}), res));
apiRouter.post("/vault/seed-bank", (req, res) => asyncRoute(async () => {
  const { topic, url } = req.body;
  // Simple seed bank entry (can be enhanced to use central or Scholar SeedBank model later)
  return { added: true, topic, url, note: "Added to research seeds (Scholar can expand this into a project)" };
}, res));
/** POP OS/web capture → Scholar notebook (source + selection + note). */
apiRouter.post("/pop/capture", (req, res) => asyncRoute(async () => captureFromPop(req.body || {}), res));

const aisRouter = Router();
aisRouter.post("/define", (req, res) => asyncRoute(async () => defineTerm(req.body), res));
aisRouter.post("/explain", (req, res) => asyncRoute(async () => explainSelection(req.body), res));
aisRouter.post("/colleague-register", (req, res) => asyncRoute(async () => rewriteForColleague(req.body), res));
aisRouter.post("/vault/save-selection", (req, res) => asyncRoute(async () => saveSelectionToVault(req.body || {}), res));
aisRouter.post("/pop/capture", (req, res) => asyncRoute(async () => captureFromPop(req.body || {}), res));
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
apiRouter.get("/projects/:id/learning/understanding", (req, res) => asyncRoute(async () => buildUnderstandingMeter(req.params.id), res));
apiRouter.post("/projects/:id/extraction-table", (req, res) => asyncRoute(async () => buildExtractionTable({ ...req.body, projectId: req.params.id }), res));

// Agent substrate + Research Lines
apiRouter.get("/agent/capabilities", (_req, res) => asyncRoute(async () => getAgentCapabilities(), res));
apiRouter.get("/agent/tools", (_req, res) => asyncRoute(async () => getAgentToolSchemas(), res));
apiRouter.get("/agent/openapi.json", (_req, res) => asyncRoute(async () => buildAgentOpenApi(), res));
apiRouter.get("/projects/:id/agent-context", (req, res) => asyncRoute(async () => buildAgentContext(req.params.id), res));
apiRouter.get("/projects/:id/instrument", (req, res) => asyncRoute(async () => buildInstrumentReading(req.params.id), res));
apiRouter.post("/projects/:id/verify-draft", (req, res) => asyncRoute(async () => verifyDraft({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/gap-close", (req, res) => asyncRoute(async () => closeStructuralGap({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/projects/:id/memory-export", (req, res) => asyncRoute(async () => {
  const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 100;
  return exportMemoryLogShaped(req.params.id, Number.isFinite(limit) ? limit : 100);
}, res));
apiRouter.get("/projects/:id/agent/jobs", (req, res) => asyncRoute(async () => listProjectAgentJobs(req.params.id), res));
apiRouter.get("/agent/jobs/:kind/:id", (req, res) => asyncRoute(async () => getAgentJob(req.params.kind, req.params.id), res));
apiRouter.post("/agent/jobs/:kind/:id/cancel", (req, res) => asyncRoute(async () => cancelAgentJob(req.params.kind, req.params.id), res));
apiRouter.get("/projects/:id/research-lines", (req, res) => asyncRoute(async () => listResearchLines(req.params.id), res));
apiRouter.post("/projects/:id/research-lines", (req, res) => asyncRoute(async () => createResearchLine({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/research-lines/:lineId", (req, res) => asyncRoute(async () => {
  const view = researchLineViewSchema.catch("full").parse(req.query.view ?? "full");
  return getResearchLine(req.params.lineId, view);
}, res));
apiRouter.patch("/research-lines/:lineId", (req, res) => asyncRoute(async () => updateResearchLine(req.params.lineId, req.body), res));
apiRouter.post("/research-lines/:lineId/pins", (req, res) => asyncRoute(async () => pinToResearchLine(req.params.lineId, req.body), res));
apiRouter.post("/research-lines/:lineId/nodes", (req, res) => asyncRoute(async () => addResearchLineNode(req.params.lineId, req.body), res));
apiRouter.get("/projects/:id/room", (req, res) => asyncRoute(async () => getProjectRoom(req.params.id), res));
apiRouter.get("/projects/:id/room/turns", (req, res) => asyncRoute(async () => listRoomTurns({
  projectId: req.params.id,
  lineId: typeof req.query.lineId === "string" ? req.query.lineId : undefined,
  unansweredFor: typeof req.query.unansweredFor === "string" ? req.query.unansweredFor : undefined
}), res));
apiRouter.post("/projects/:id/room/ask", (req, res) => asyncRoute(async () => askSubscription({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/projects/:id/room/turns", (req, res) => asyncRoute(async () => postRoomTurn({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/projects/:id/room/turns/:turnId", (req, res) => asyncRoute(async () => getRoomTurn(req.params.id, req.params.turnId), res));
apiRouter.post("/projects/:id/room/turns/:turnId/votes", (req, res) => asyncRoute(async () => castRoomVote({ ...req.body, projectId: req.params.id, turnId: req.params.turnId }), res));

// Epistemic Objects (Claims)
apiRouter.get("/projects/:id/epistemic-objects", (req, res) => asyncRoute(async () => listEpistemicObjects(req.params.id), res));
apiRouter.post("/projects/:id/epistemic-objects", (req, res) => asyncRoute(async () => createEpistemicObject({ ...req.body, projectId: req.params.id }), res));
apiRouter.get("/epistemic-objects/:eoId", (req, res) => asyncRoute(async () => getEpistemicObject(req.params.eoId), res));
apiRouter.post("/epistemic-objects/:eoId/transitions", (req, res) => asyncRoute(async () => proposeEpistemicTransition(req.params.eoId, req.body), res));
apiRouter.get("/epistemic-objects/:eoId/timeline", (req, res) => asyncRoute(async () => getEpistemicObjectTimeline(req.params.eoId), res));
apiRouter.get("/epistemic-objects/:eoId/export", (req, res) => asyncRoute(async () => exportEpistemicObjectBundle(req.params.eoId), res));
apiRouter.get("/epistemic-objects/:eoId/ablation", (req, res) => asyncRoute(async () => getEpistemicObjectAblation(req.params.eoId), res));
apiRouter.post("/projects/:id/epistemic-objects/import", (req, res) => asyncRoute(async () => importEpistemicObjectBundle(req.params.id, req.body), res));
apiRouter.get("/projects/:id/claims/queue", (req, res) => asyncRoute(async () => verificationQueue(req.params.id), res));
apiRouter.post("/projects/:id/claims/mint", (req, res) => asyncRoute(async () => mintClaim({ ...req.body, projectId: req.params.id }), res));
apiRouter.post("/epistemic-objects/:eoId/counter-argument", (req, res) => asyncRoute(async () => recordCounterArgument(req.params.eoId, req.body), res));
apiRouter.post("/epistemic-objects/:eoId/preregistration", (req, res) => asyncRoute(async () => recordPreregistration(req.params.eoId, req.body), res));
apiRouter.post("/epistemic-objects/:eoId/verification", (req, res) => asyncRoute(async () => markClaimVerified(req.params.eoId, req.body), res));
apiRouter.get("/projects/:id/claims/delta", (req, res) => asyncRoute(async () => knowledgeDelta(
  req.params.id,
  typeof req.query.from === "string" ? req.query.from : "",
  typeof req.query.to === "string" ? req.query.to : ""
), res));
apiRouter.post("/epistemic-objects/:eoId/dependency", (req, res) => asyncRoute(async () => bindClaimDependency(req.params.eoId), res));
apiRouter.get("/epistemic-objects/:eoId/staleness", (req, res) => asyncRoute(async () => claimStaleness(req.params.eoId), res));
apiRouter.post("/epistemic-objects/:eoId/regenerate", (req, res) => asyncRoute(async () => regenerateClaimBriefing(req.params.eoId), res));
apiRouter.post("/projects/:id/packet", (req, res) => asyncRoute(async () => buildResearchPacket({
  projectId: req.params.id,
  question: String(req.body?.question || ""),
  answer: String(req.body?.answer || ""),
  auditId: req.body?.auditId ? String(req.body.auditId) : null,
  passageIds: Array.isArray(req.body?.passageIds) ? req.body.passageIds.filter((item: unknown) => typeof item === "string") : []
}), res));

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

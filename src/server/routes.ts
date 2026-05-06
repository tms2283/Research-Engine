import { Router } from "express";
import { ZodError } from "zod";
import { health } from "./services/health";
import {
  chatWithSources,
  createAgentRun,
  createAudioOverview,
  createMarkup,
  createNoteFromSelection,
  createProject,
  createSelection,
  createTask,
  deleteProject,
  deleteSource,
  discoverSources,
  exportObsidianVault,
  exportProjectBundle,
  getClaimEvidenceMatrixVisualSpec,
  getConceptMapVisualSpec,
  getLearningPathVisualSpec,
  generateArtifact,
  getDocument,
  getProject,
  getResearchCards,
  getSourceCoverageVisualSpec,
  getSourceComparisonVisualSpec,
  getSourceTimelineVisualSpec,
  getVisualSpecDefinitions,
  graphNeighborhood,
  hybridSearch,
  addQualitySource,
  importProjectBundle,
  ingestSource,
  installPlugin,
  listAgentRuns,
  listArtifacts,
  listArtifactVersions,
  listClaims,
  listCitations,
  listDocuments,
  listNotes,
  listMarkups,
  listPlugins,
  listProjects,
  listQualitySourceCatalog,
  listSelections,
  listSources,
  listTasks,
  providerStatus,
  updateAgentRun,
  updateClaim,
  updateProject,
  updateSource,
  updateTask,
  explainSelection
} from "./services";

export const apiRouter = Router();

export interface ApiErrorResponse {
  status: number;
  error: {
    code: string;
    message: string;
    details?: unknown;
    retryable: boolean;
  };
}

export function apiErrorResponse(error: unknown): ApiErrorResponse {
  if (error instanceof ZodError) {
    return {
      status: 422,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message
        })),
        retryable: false
      }
    };
  }

  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  const notFound = lower.includes("not found");
  const conflict = lower.includes("unsupported") || lower.includes("newer than local schema");

  return {
    status: notFound ? 404 : conflict ? 409 : 400,
    error: {
      code: notFound ? "NOT_FOUND" : conflict ? "UNSUPPORTED_VERSION" : "BAD_REQUEST",
      message,
      retryable: false
    }
  };
}

function asyncRoute<T>(handler: () => Promise<T> | T, res: import("express").Response) {
  Promise.resolve(handler())
    .then((data) => res.json(data))
    .catch((error) => {
      const response = apiErrorResponse(error);
      res.status(response.status).json({ error: response.error });
    });
}

apiRouter.use((req, res, next) => {
  const startedAt = Date.now();
  res.on("finish", () => {
    console.info(JSON.stringify({
      kind: "api_request",
      method: req.method,
      route: req.originalUrl.split("?")[0],
      status: res.statusCode,
      durationMs: Date.now() - startedAt
    }));
  });
  next();
});

apiRouter.get("/health", (_req, res) => asyncRoute(() => health(), res));
apiRouter.get("/providers/status", (_req, res) => asyncRoute(() => providerStatus(), res));

apiRouter.get("/projects", (_req, res) => asyncRoute(() => ({ projects: listProjects() }), res));
apiRouter.post("/projects", (req, res) => asyncRoute(() => ({ project: createProject(req.body) }), res));
apiRouter.patch("/projects/:projectId", (req, res) => asyncRoute(() => ({ project: updateProject(req.params.projectId, req.body) }), res));
apiRouter.delete("/projects/:projectId", (req, res) => asyncRoute(() => deleteProject(req.params.projectId), res));
apiRouter.post("/projects/import", (req, res) => asyncRoute(() => importProjectBundle(req.body), res));
apiRouter.get("/projects/:projectId", (req, res) => asyncRoute(() => ({
  project: getProject(req.params.projectId),
  sources: listSources(req.params.projectId),
  documents: listDocuments(req.params.projectId),
  artifacts: listArtifacts(req.params.projectId),
  artifactVersions: listArtifactVersions(req.params.projectId),
  claims: listClaims(req.params.projectId),
  citations: listCitations(req.params.projectId),
  selections: listSelections(req.params.projectId),
  markups: listMarkups(req.params.projectId),
  tasks: listTasks(req.params.projectId),
  notes: listNotes(req.params.projectId),
  agentRuns: listAgentRuns(req.params.projectId)
}), res));
apiRouter.get("/projects/:projectId/export", (req, res) => asyncRoute(() => exportProjectBundle(req.params.projectId), res));
apiRouter.get("/projects/:projectId/obsidian-vault", (req, res) => asyncRoute(() => exportObsidianVault(req.params.projectId), res));
apiRouter.get("/projects/:projectId/research-cards", (req, res) => asyncRoute(() => getResearchCards(req.params.projectId), res));
apiRouter.get("/visual-specs", (_req, res) => asyncRoute(() => getVisualSpecDefinitions(), res));
apiRouter.get("/projects/:projectId/visual-specs/source-coverage", (req, res) => asyncRoute(() => getSourceCoverageVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/concept-map", (req, res) => asyncRoute(() => getConceptMapVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/claim-evidence-matrix", (req, res) => asyncRoute(() => getClaimEvidenceMatrixVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/learning-path", (req, res) => asyncRoute(() => getLearningPathVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/source-comparison", (req, res) => asyncRoute(() => getSourceComparisonVisualSpec(req.params.projectId), res));
apiRouter.get("/projects/:projectId/visual-specs/source-timeline", (req, res) => asyncRoute(() => getSourceTimelineVisualSpec(req.params.projectId), res));

apiRouter.post("/sources/discover", (req, res) => asyncRoute(() => discoverSources(req.body), res));
apiRouter.post("/sources/ingest", (req, res) => asyncRoute(() => ingestSource(req.body), res));
apiRouter.patch("/sources/:sourceId", (req, res) => asyncRoute(() => ({ source: updateSource(req.params.sourceId, req.body) }), res));
apiRouter.delete("/sources/:sourceId", (req, res) => asyncRoute(() => deleteSource(req.params.sourceId), res));
apiRouter.get("/projects/:projectId/sources", (req, res) => asyncRoute(() => ({ sources: listSources(req.params.projectId) }), res));
apiRouter.get("/quality-sources", (_req, res) => asyncRoute(() => listQualitySourceCatalog(), res));
apiRouter.post("/quality-sources", (req, res) => asyncRoute(() => ({ source: addQualitySource(req.body) }), res));

apiRouter.get("/documents/:documentId", (req, res) => asyncRoute(() => getDocument(req.params.documentId), res));
apiRouter.post("/selections", (req, res) => asyncRoute(() => ({ selection: createSelection(req.body) }), res));
apiRouter.post("/selections/:selectionId/note", (req, res) => asyncRoute(() => ({ note: createNoteFromSelection(req.params.selectionId, req.body?.title) }), res));
apiRouter.get("/projects/:projectId/selections", (req, res) => asyncRoute(() => ({ selections: listSelections(req.params.projectId) }), res));

apiRouter.post("/intelligence/explain", (req, res) => asyncRoute(() => explainSelection(req.body), res));
apiRouter.post("/intelligence/chat", (req, res) => asyncRoute(() => chatWithSources(req.body), res));
apiRouter.post("/search/hybrid", (req, res) => asyncRoute(() => ({ results: hybridSearch(req.body) }), res));

apiRouter.get("/graph/:projectId", (req, res) => asyncRoute(() => graphNeighborhood(req.params.projectId, req.query.refId ? String(req.query.refId) : undefined), res));
apiRouter.get("/graph/:projectId/neighborhood", (req, res) => asyncRoute(() => graphNeighborhood(req.params.projectId, req.query.refId ? String(req.query.refId) : undefined), res));

apiRouter.post("/artifacts", (req, res) => asyncRoute(async () => ({ artifact: await generateArtifact(req.body) }), res));
apiRouter.get("/projects/:projectId/artifacts", (req, res) => asyncRoute(() => ({ artifacts: listArtifacts(req.params.projectId) }), res));
apiRouter.get("/projects/:projectId/artifact-versions", (req, res) => asyncRoute(() => ({ versions: listArtifactVersions(req.params.projectId) }), res));
apiRouter.get("/artifacts/:artifactId/versions", (req, res) => asyncRoute(() => {
  const artifact = listProjects()
    .flatMap((project) => listArtifacts(project.id))
    .find((item) => item.id === req.params.artifactId);
  if (!artifact) throw new Error("Artifact not found");
  return { versions: listArtifactVersions(artifact.projectId, artifact.id) };
}, res));
apiRouter.post("/audio/overview", (req, res) => asyncRoute(() => createAudioOverview(req.body), res));

apiRouter.get("/projects/:projectId/claims", (req, res) => asyncRoute(() => ({ claims: listClaims(req.params.projectId) }), res));
apiRouter.patch("/claims/:claimId", (req, res) => asyncRoute(() => ({ claim: updateClaim(req.params.claimId, req.body) }), res));
apiRouter.get("/projects/:projectId/citations", (req, res) => asyncRoute(() => ({ citations: listCitations(req.params.projectId) }), res));

apiRouter.post("/markups", (req, res) => asyncRoute(() => ({ markup: createMarkup(req.body) }), res));
apiRouter.get("/projects/:projectId/markups", (req, res) => asyncRoute(() => ({ markups: listMarkups(req.params.projectId) }), res));

apiRouter.post("/tasks", (req, res) => asyncRoute(() => ({ task: createTask(req.body) }), res));
apiRouter.get("/projects/:projectId/tasks", (req, res) => asyncRoute(() => ({ tasks: listTasks(req.params.projectId) }), res));
apiRouter.patch("/tasks/:taskId", (req, res) => asyncRoute(() => ({ task: updateTask(req.params.taskId, req.body) }), res));

apiRouter.post("/agents/runs", (req, res) => asyncRoute(() => createAgentRun(req.body), res));
apiRouter.get("/projects/:projectId/agents/runs", (req, res) => asyncRoute(() => ({ runs: listAgentRuns(req.params.projectId) }), res));
apiRouter.patch("/agents/runs/:runId", (req, res) => asyncRoute(() => updateAgentRun(req.params.runId, req.body.status), res));

apiRouter.get("/plugins", (_req, res) => asyncRoute(() => ({ plugins: listPlugins() }), res));
apiRouter.post("/plugins/install", (req, res) => asyncRoute(() => ({ plugin: installPlugin(req.body) }), res));

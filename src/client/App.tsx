import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Brain, FolderOpen, Plus, Sparkles } from "lucide-react";
import { api } from "./api";
import { Header, type Surface } from "./components/Header";
import { surfaceFromLocation } from "./utils/surfaceNav";
import { LeftRail } from "./components/LeftRail";
import { SelectionPane } from "./components/SelectionPane";
import { SurfaceContainer } from "./components/SurfaceContainer";
import { Footer } from "./components/Footer";
import { ResearchProgressRail, dismissResearchGuide, isResearchGuideDismissed } from "./components/ResearchProgressRail";
import { ToastViewport } from "./components/ToastViewport";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { useApp } from "./contexts/AppContext";
import { useProject } from "./contexts/ProjectContext";
import { useReader } from "./hooks/useReader";
import { useIntelligence } from "./hooks/useIntelligence";
import { useGraph } from "./hooks/useGraph";
import type { GraphQueryState } from "./hooks/useGraph";
import { useAppShell } from "./hooks/useAppShell";
import { useSelectionPaneActions } from "./hooks/useSelectionPaneActions";
import { useGlobalMarkup } from "./hooks/useGlobalMarkup";
import { dedupeProjectsForWelcome, formatProjectLabel, isPopInboxProject } from "./utils/projectLabels";
import type { DepthMode, Passage } from "../shared/types";

const LAST_SURFACE_KEY = "rcc_last_surface";

function App() {
  const { busy, setBusy, setError, setMessage, toasts, dismissToast } = useApp();
  const {
    projects,
    projectsLoaded,
    activeProjectId,
    project,
    snapshot,
    refreshProject,
    loadProjectById,
    createProject,
    showProjectList,
    updateActiveProject,
    deleteActiveProject,
    importProjectBundle
  } = useProject();

  const {
    activeDocumentId,
    documentPayload,
    activeSelection,
    setActiveSelection,
    focusPassageId,
    setFocusPassageId,
    loadDocument,
    resolveActionEgress,
    egressPrompt,
    createSelection
  } = useReader();

  const { depthMode, setDepthMode, explanation, related, explain } = useIntelligence();
  const {
    graph,
    query: graphQuery,
    loadGraph,
    focusNode,
    clearFocus,
    createEdge,
    removeEdge,
    removeNode,
    selectedNode: graphSelectedNode,
    setSelectedNode: onGraphSelectNode,
    selectedEdge: graphSelectedEdge,
    setSelectedEdge: onGraphSelectEdge,
    setQuery: onGraphQueryChangePatch,
    busy: graphBusy
  } = useGraph();

  const onGraphQueryChange = useCallback((patch: Partial<GraphQueryState>) => {
    onGraphQueryChangePatch((current) => ({ ...current, ...patch }));
  }, [onGraphQueryChangePatch]);

  const [surface, setSurface] = useState<Surface>(() => surfaceFromLocation() ?? "concierge");
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [welcomeProjectName, setWelcomeProjectName] = useState("");
  const [guideDismissed, setGuideDismissed] = useState(() => isResearchGuideDismissed(activeProjectId));
  const mainRef = useRef<HTMLElement | null>(null);
  const openedProjectRef = useRef<string | null>(null);

  useEffect(() => {
    setGuideDismissed(isResearchGuideDismissed(activeProjectId));
  }, [activeProjectId]);

  useEffect(() => {
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0 });
      if (mainRef.current) mainRef.current.scrollTop = 0;
      const center = mainRef.current?.querySelector<HTMLElement>(".center-surface");
      if (center) center.scrollTop = 0;
    });
  }, [activeProjectId, surface]);

  useEffect(() => {
    const onHashChange = () => {
      const next = surfaceFromLocation();
      if (next) setSurface(next);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    if (!activeProjectId) {
      openedProjectRef.current = null;
      return;
    }
    if (snapshot?.project.id !== activeProjectId) return;
    if (openedProjectRef.current === activeProjectId) return;
    openedProjectRef.current = activeProjectId;
    const empty = (snapshot.sources?.length ?? 0) === 0;
    const fromHash = surfaceFromLocation();
    const saved = localStorage.getItem(LAST_SURFACE_KEY) as Surface | null;
    const next = empty ? "search" : (fromHash || saved || "concierge");
    setSurface(next);
    localStorage.setItem(LAST_SURFACE_KEY, next);
    window.history.replaceState(null, "", `#${next}`);
  }, [activeProjectId, snapshot]);

  const commitSurface = useCallback((next: Surface) => {
    setSurface(next);
    localStorage.setItem(LAST_SURFACE_KEY, next);
    window.history.replaceState(null, "", `#${next}`);
  }, []);

  const navigateSurface = useCallback((next: Surface) => {
    if (!activeProjectId) {
      setMessage("Select or create a project first — use the cards below or Try demo project.");
      return;
    }
    commitSurface(next);
  }, [activeProjectId, commitSurface, setMessage]);

  const {
    selectedArtifact,
    createSelectionAndExplain,
    onIngested
  } = useAppShell({
    createProjectAction: createProject,
    refreshProject,
    loadDocument,
    resolveActionEgress,
    explain,
    loadGraph,
    createSelection,
    snapshot,
    activeDocumentId
  });

  const { createNoteFromSelection, generateArtifactFromSelection, promoteSelectionToEvidence } = useSelectionPaneActions({
    activeProjectId,
    activeSelectionId: activeSelection?.id ?? null,
    refreshProject,
    resolveActionEgress,
    setBusy,
    setSurface: navigateSurface,
    setMessage,
    setError
  });

  useEffect(() => {
    if (!snapshot?.sources?.length) {
      setSourceIds([]);
      return;
    }
    setSourceIds((current) => {
      if (current.length === 0) return snapshot.sources.map((source) => source.id);
      const valid = current.filter((id) => snapshot.sources.some((source) => source.id === id));
      return valid.length > 0 ? valid : snapshot.sources.map((source) => source.id);
    });
  }, [snapshot?.project.id, snapshot?.sources]);

  useEffect(() => {
    if (!activeProjectId || !snapshot) return;
    if (snapshot.sources.length === 0 && surface === "notebook") {
      navigateSurface("search");
    }
  }, [activeProjectId, snapshot?.sources.length, surface, navigateSurface]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea" || target?.isContentEditable) return;
        event.preventDefault();
        if (!activeProjectId) {
          setMessage("Select or create a project first, then press / to jump to Search.");
          return;
        }
        navigateSurface("search");
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent("rcc:focus-search"));
        }, 0);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeProjectId, navigateSurface, setMessage]);

  const toggleSource = useCallback((sourceId: string) => {
    setSourceIds((current) =>
      current.includes(sourceId)
        ? current.filter((id) => id !== sourceId)
        : [...current, sourceId]
    );
  }, []);

  const handleCreateSelectionAndExplain = useCallback(
    async (passage: Passage, text: string) => {
      if (!activeProjectId) return;
      setBusy("Creating selection...");
      try {
        const selection = await createSelection(passage, text);
        if (selection) {
          setActiveSelection(selection);
          setMessage("Selection captured — see the panel on the right");
          await explain(selection, await resolveActionEgress("Explain selection"));
          await loadGraph(selection.id);
        }
      } finally {
        setBusy("");
      }
    },
    [activeProjectId, createSelection, explain, loadGraph, resolveActionEgress, setActiveSelection, setBusy, setMessage]
  );

  const handleDepth = useCallback(
    async (mode: DepthMode) => {
      setDepthMode(mode);
      if (activeSelection) {
        await explain(activeSelection, await resolveActionEgress("Explain selection"), mode);
      }
    },
    [activeSelection, explain, resolveActionEgress, setDepthMode]
  );

  const handleUniversalMarkup = useGlobalMarkup({
    activeProjectId,
    surface,
    activeSelectionId: activeSelection?.id ?? null,
    activeDocumentId: activeDocumentId ?? null,
    refreshProject,
    setMessage,
    setError
  });

  const handleAudit = useCallback(
    (sourceId: string) => {
      setMessage(`Source audit available in Settings — source ${sourceId.slice(0, 8)}…`);
    },
    [setMessage]
  );

  const workspaceClass = useMemo(() => {
    if (surface === "reader") return "workspace";
    if (surface === "notebook") return "workspace no-sidebar";
    return "workspace full-width";
  }, [surface]);

  const showLeftRail = surface === "reader" || surface === "notebook";
  const showRightRail = surface === "reader";

  const lastProjectId = typeof window !== "undefined" ? localStorage.getItem("rcc_active_project_id") : null;
  const lastProject = projects.find((p) => p.id === lastProjectId);
  const welcomeProjects = useMemo(() => dedupeProjectsForWelcome(projects), [projects]);

  async function submitWelcomeProject() {
    const name = welcomeProjectName.trim();
    if (!name) {
      setError("Enter a project name before creating.");
      return;
    }
    await createProject(name);
    setWelcomeProjectName("");
  }

  async function tryDemoProject() {
    setBusy("demo");
    try {
      const result = await api.createDemoProject();
      await loadProjectById(result.project.id);
      setMessage(
        result.reused
          ? `Reopened demo project with ${result.sourceCount} sample sources`
          : `Demo project loaded with ${result.sourceCount} sample sources`
      );
      commitSurface("concierge");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create demo project");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <Header
        projects={projects}
        activeProjectId={activeProjectId}
        hasActiveProject={Boolean(activeProjectId)}
        showMarkupTools={Boolean(activeProjectId && surface === "reader" && activeDocumentId)}
        surface={surface}
        onSurface={navigateSurface}
        onUniversalMarkup={handleUniversalMarkup}
        onCreateProject={createProject}
        onProject={loadProjectById}
        onShowAllProjects={showProjectList}
      />

      <main ref={mainRef} className="app-main" id="main-content" data-active-surface={surface} tabIndex={-1}>
        {activeProjectId ? (
          <div className={workspaceClass}>
            {showLeftRail && (
              <LeftRail
                project={project}
                snapshot={snapshot}
                activeDocumentId={activeDocumentId ?? ""}
                busy={busy}
                onRefresh={() => void refreshProject()}
                onDocument={(id) => {
                  void loadDocument(id);
                  navigateSurface("reader");
                }}
                onIngested={onIngested}
                onNotice={setMessage}
                onError={setError}
              />
            )}

            <div className="center-surface">
              {!guideDismissed && (
                <ResearchProgressRail
                  snapshot={snapshot}
                  onNavigate={navigateSurface}
                  onDismiss={() => {
                    dismissResearchGuide(activeProjectId);
                    setGuideDismissed(true);
                  }}
                />
              )}
              <SurfaceContainer
                surface={surface}
                projectId={activeProjectId}
                project={project}
                projects={projects}
                snapshot={snapshot}
                documentPayload={documentPayload}
                focusPassageId={focusPassageId}
                onFocusPassageHandled={() => setFocusPassageId(null)}
                activeSelection={activeSelection}
                selectedArtifact={selectedArtifact}
                graph={graph}
                graphQuery={graphQuery}
                graphBusy={graphBusy}
                graphSelectedNode={graphSelectedNode}
                graphSelectedEdge={graphSelectedEdge}
                onGraphRefresh={loadGraph}
                onGraphFocus={focusNode}
                onGraphClearFocus={clearFocus}
                onGraphQueryChange={onGraphQueryChange}
                onGraphSelectNode={onGraphSelectNode}
                onGraphSelectEdge={onGraphSelectEdge}
                onGraphCreateEdge={createEdge}
                onGraphDeleteEdge={removeEdge}
                onGraphDeleteNode={removeNode}
                related={related}
                sourceIds={sourceIds}
                busy={busy}
                onIngested={onIngested}
                onRefreshProject={refreshProject}
                onGenerated={() => void refreshProject()}
                onLoadGraph={loadGraph}
                onSetSurface={navigateSurface}
                onSetActiveDocumentId={(id) => void loadDocument(id)}
                onSetFocusPassageId={setFocusPassageId}
                onCreateSelectionAndExplain={handleCreateSelectionAndExplain}
                onUpdateActiveProject={updateActiveProject}
                onDeleteActiveProject={deleteActiveProject}
                onImportProjectBundle={importProjectBundle}
                onToggleSource={toggleSource}
                resolveActionEgress={resolveActionEgress}
                onAudit={handleAudit}
                setError={setError}
                setMessage={setMessage}
              />
            </div>

            {showRightRail && (
              <SelectionPane
                projectId={activeProjectId}
                selection={activeSelection}
                depthMode={depthMode}
                explanation={explanation}
                related={related}
                busy={busy}
                graph={graph}
                onDepth={handleDepth}
                onExplain={() => void (async () => {
                  await explain(activeSelection, await resolveActionEgress("Explain selection"));
                })()}
                onNote={() => void createNoteFromSelection()}
                onPromoteToEvidence={() => void promoteSelectionToEvidence()}
                onArtifact={(type) => void generateArtifactFromSelection(type)}
                onGraph={() => {
                  void loadGraph(activeSelection?.id);
                  navigateSurface("graph");
                }}
              />
            )}
          </div>
        ) : (
          <div className="welcome-screen">
            <div className="welcome-content">
              <div className="welcome-header">
                <Brain size={48} className="welcome-icon" />
                <h1>Research Workbench</h1>
                <p>
                  Your local research studio — discover sources, read with citations, synthesize insights, and export evidence-backed reports. Current fact-checks send only a sanitized question to public search; private sources and learned state stay on this machine.
                </p>
              </div>

              <div className="welcome-steps">
                <div className="welcome-step welcome-step-highlight">
                  <strong>Fastest start</strong>
                  <span>Try the demo project — sample sources, Notebook Q&amp;A, and Auto Research in under a minute</span>
                </div>
                <div className="welcome-step">
                  <strong>1. Create a project</strong>
                  <span>Name a topic you are researching</span>
                </div>
                <div className="welcome-step">
                  <strong>2. Search &amp; ingest</strong>
                  <span>Add a file or link. Question chat always checks current public sources; project source discovery follows your egress settings</span>
                </div>
                <div className="welcome-step">
                  <strong>3. Insight Lab</strong>
                  <span>Combine distant sources with 14 reasoning frameworks for breakthrough hypotheses</span>
                </div>
                <div className="welcome-step">
                  <strong>4. Read &amp; export</strong>
                  <span>Examine evidence, generate artifacts, export your research</span>
                </div>
              </div>

              <div className="project-selection">
                {!projectsLoaded ? (
                  <div className="empty-projects">
                    <p>Loading projects…</p>
                  </div>
                ) : welcomeProjects.length > 0 ? (
                  <div className="project-grid">
                    <h2 className="project-grid-title">Your Projects</h2>
                    {lastProject && !activeProjectId && (
                      <button className="primary-button welcome-continue" onClick={() => void loadProjectById(lastProject.id)}>
                        <FolderOpen size={18} />
                        <span>Continue with {formatProjectLabel(lastProject)}</span>
                      </button>
                    )}
                    <div className="grid gap-3">
                      {welcomeProjects.map((p) => (
                        <button
                          key={p.id}
                          className={`project-card${isPopInboxProject(p) ? " project-card-pop" : ""}`}
                          onClick={() => void loadProjectById(p.id)}
                        >
                          <FolderOpen size={20} />
                          <div className="text-left">
                            <div className="font-bold">{formatProjectLabel(p)}</div>
                            {isPopInboxProject(p) ? (
                              <div className="muted text-sm">OS captures from POP land here</div>
                            ) : null}
                          </div>
                        </button>
                      ))}
                    </div>
                    <button className="secondary-button welcome-demo" onClick={() => void tryDemoProject()} disabled={busy === "demo"}>
                      <Sparkles size={18} />
                      <span>{busy === "demo" ? "Loading demo…" : "Try demo project"}</span>
                    </button>
                    <div className="welcome-create">
                      <input
                        value={welcomeProjectName}
                        onChange={(e) => setWelcomeProjectName(e.target.value)}
                        placeholder="e.g. Climate policy literature review"
                        onKeyDown={(e) => e.key === "Enter" && void submitWelcomeProject()}
                        aria-label="New project name"
                      />
                      <button className="secondary-button" onClick={() => void submitWelcomeProject()} disabled={!welcomeProjectName.trim()}>
                        <Plus size={18} />
                        <span>Create project</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="empty-projects">
                    <p>You don&apos;t have any projects yet. Try the demo or create one to unlock Search, Reader, and outputs.</p>
                    <button className="primary-button welcome-demo" onClick={() => void tryDemoProject()} disabled={busy === "demo"}>
                      <Sparkles size={18} />
                      <span>{busy === "demo" ? "Loading demo…" : "Try demo project"}</span>
                    </button>
                    <div className="welcome-create">
                      <input
                        value={welcomeProjectName}
                        onChange={(e) => setWelcomeProjectName(e.target.value)}
                        placeholder="e.g. Climate policy literature review"
                        onKeyDown={(e) => e.key === "Enter" && void submitWelcomeProject()}
                        aria-label="New project name"
                      />
                      <button className="secondary-button" onClick={() => void submitWelcomeProject()} disabled={!welcomeProjectName.trim()}>
                        <Plus size={18} />
                        <span>Create Your First Project</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer busy={busy} />
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
      {egressPrompt && (
        <ConfirmDialog
          title="Provider approval required"
          message={`${egressPrompt.action} may send selected project text to a configured external provider. Sensitive values will be masked.`}
          confirmLabel="Allow (masked)"
          cancelLabel="Deny"
          tone="primary"
          onCancel={() => egressPrompt.settle({ approved: false, redaction: "mask_sensitive" })}
          onConfirm={() => egressPrompt.settle({ approved: true, redaction: "mask_sensitive" })}
        />
      )}
    </div>
  );
}

export default App;

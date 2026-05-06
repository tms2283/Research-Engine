import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import cytoscape from "cytoscape";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Brain,
  CalendarRange,
  Columns3,
  Database,
  Download,
  FileOutput,
  FileText,
  GitBranch,
  Globe,
  GraduationCap,
  Layers,
  Lightbulb,
  MessageCircle,
  Mic2,
  Network,
  Pause,
  Play,
  Plug,
  Plus,
  Quote,
  RefreshCw,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  StickyNote,
  Target,
  CheckSquare,
  Trash2,
  Upload,
  Wand2,
  Workflow
} from "lucide-react";
import {
  api,
  ClaimEvidenceMatrixVisualSpecPayload,
  ConceptMapVisualSpecPayload,
  DiscoverResult,
  DiscoveryDiagnostics,
  DocumentPayload,
  LearningPathVisualSpecPayload,
  ProjectSnapshot,
  ProviderStatus,
  QualitySourceCatalogPayload,
  RawAgentStep,
  SourceComparisonVisualSpecPayload,
  SourceCoverageVisualSpecPayload,
  SourceTimelineVisualSpecPayload,
  VisualSpecDefinitionsPayload
} from "./api";
import type {
  AgentRunBundle,
  AgentStep,
  Artifact,
  ArtifactType,
  ArtifactVersion,
  AutonomyLevel,
  DepthMode,
  DocumentRecord,
  GraphEdge,
  GraphNode,
  Passage,
  Project,
  ProjectBundle,
  QualitySourceCatalogEntry,
  SearchResult,
  SelectionRecord,
  SourceKind,
  Source,
  SupportStatus
} from "../shared/types";

type Surface = "notebook" | "reader" | "graph" | "outputs" | "agents" | "evidence" | "learning" | "canvas" | "settings";

const depthModes: Array<{ id: DepthMode; label: string }> = [
  { id: "child", label: "Simple" },
  { id: "student", label: "Study" },
  { id: "practitioner", label: "Applied" },
  { id: "expert", label: "Expert" },
  { id: "socratic", label: "Questions" },
  { id: "analogy", label: "Analogy" },
  { id: "executive", label: "Exec" }
];

const surfaces: Array<{ id: Surface; label: string; Icon: typeof BookOpen }> = [
  { id: "notebook", label: "Notebook", Icon: Brain },
  { id: "reader", label: "Reader", Icon: BookOpen },
  { id: "graph", label: "Graph", Icon: Network },
  { id: "outputs", label: "Outputs", Icon: FileOutput },
  { id: "agents", label: "Agents", Icon: Bot },
  { id: "evidence", label: "Evidence", Icon: Scale },
  { id: "learning", label: "Learning", Icon: GraduationCap },
  { id: "canvas", label: "Canvas", Icon: Columns3 },
  { id: "settings", label: "Settings", Icon: Settings }
];

const artifactTypes: Array<{ id: ArtifactType; label: string }> = [
  { id: "deep-research-report", label: "Deep Report" },
  { id: "summary", label: "Summary" },
  { id: "briefing", label: "Briefing" },
  { id: "faq", label: "FAQ" },
  { id: "report", label: "Report" },
  { id: "timeline", label: "Timeline" },
  { id: "comparison", label: "Comparison" },
  { id: "glossary", label: "Glossary" },
  { id: "flashcards", label: "Flashcards" },
  { id: "quiz", label: "Quiz" },
  { id: "audio-overview", label: "Audio Overview" }
];

const autonomyModes: Array<{ id: AutonomyLevel; label: string; detail: string }> = [
  { id: "assistive", label: "Assistive", detail: "User-led calls and edits" },
  { id: "guided", label: "Guided", detail: "Approval gates on major steps" },
  { id: "autonomous", label: "Autonomous", detail: "Runs bounded pipelines" },
  { id: "full", label: "Full", detail: "Requires budget and stop controls" }
];

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [snapshot, setSnapshot] = useState<ProjectSnapshot | null>(null);
  const [activeDocumentId, setActiveDocumentId] = useState("");
  const [documentPayload, setDocumentPayload] = useState<DocumentPayload | null>(null);
  const [activeSelection, setActiveSelection] = useState<SelectionRecord | null>(null);
  const [surface, setSurface] = useState<Surface>("reader");
  const [depthMode, setDepthMode] = useState<DepthMode>("student");
  const [explanation, setExplanation] = useState("");
  const [related, setRelated] = useState<SearchResult[]>([]);
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; edges: GraphEdge[] }>({ nodes: [], edges: [] });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const setMessage = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2800);
  }, []);

  const loadProjectById = useCallback(async (projectId: string) => {
    const data = await api.getProject(projectId);
    setSnapshot(data);
    setActiveProjectId(projectId);
    setDepthMode(data.project.defaultDepth);
    return data;
  }, []);

  const boot = useCallback(async () => {
    setError("");
    try {
      const list = await api.listProjects();
      let nextProjects = list.projects;
      if (!nextProjects.length) {
        const created = await api.createProject({
          name: "Research Command Center Demo",
          description: "Local-first research workspace",
          defaultDepth: "student",
          autonomyLevel: "guided"
        });
        nextProjects = [created.project];
      }
      setProjects(nextProjects);
      const first = nextProjects[0];
      await loadProjectById(first.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [loadProjectById]);

  useEffect(() => {
    void boot();
  }, [boot]);

  useEffect(() => {
    const firstDocument = snapshot?.documents[0];
    if (!activeDocumentId && firstDocument) setActiveDocumentId(firstDocument.id);
  }, [activeDocumentId, snapshot?.documents]);

  const loadDocument = useCallback(async (documentId: string) => {
    setBusy("document");
    setError("");
    try {
      const payload = await api.getDocument(documentId);
      setDocumentPayload(payload);
      setActiveDocumentId(documentId);
      setSurface("reader");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, []);

  useEffect(() => {
    if (activeDocumentId) void loadDocument(activeDocumentId);
  }, [activeDocumentId, loadDocument]);

  const refreshProject = useCallback(async () => {
    if (!activeProjectId) return;
    await loadProjectById(activeProjectId);
  }, [activeProjectId, loadProjectById]);

  const explain = useCallback(async (selection: SelectionRecord | null, overrideDepth?: DepthMode) => {
    if (!activeProjectId || (!selection && !activeSelection)) return;
    const target = selection || activeSelection;
    if (!target) return;
    setBusy("explain");
    setError("");
    try {
      const result = await api.explainSelection({
        projectId: activeProjectId,
        selectionId: target.id,
        depthMode: overrideDepth || depthMode
      });
      setExplanation(result.content);
      setRelated(result.related);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [activeProjectId, activeSelection, depthMode]);

  const loadGraph = useCallback(async (refId?: string) => {
    if (!activeProjectId) return;
    try {
      const data = await api.graph(activeProjectId, refId);
      setGraph(data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (!activeProjectId) return;
    if (surface === "graph") void loadGraph();
  }, [activeProjectId, loadGraph, surface]);

  const createSelection = useCallback(async (passage: Passage, selectedText: string) => {
    if (!activeProjectId || !documentPayload) return;
    const clean = selectedText.replace(/\s+/g, " ").trim();
    if (!clean || clean.length < 2) return;
    const charStart = passage.content.indexOf(clean);
    const contextStart = Math.max(0, charStart < 0 ? 0 : charStart - 420);
    const contextEnd = charStart < 0 ? Math.min(passage.content.length, clean.length + 420) : Math.min(passage.content.length, charStart + clean.length + 420);
    setBusy("selection");
    setError("");
    try {
      const result = await api.createSelection({
        projectId: activeProjectId,
        documentId: documentPayload.document.id,
        passageId: passage.id,
        selectedText: clean,
        contextBefore: passage.content.slice(contextStart, Math.max(contextStart, charStart < 0 ? contextStart : charStart)),
        contextAfter: passage.content.slice(charStart < 0 ? clean.length : charStart + clean.length, contextEnd),
        charStart: charStart >= 0 ? passage.charStart + charStart : null,
        charEnd: charStart >= 0 ? passage.charStart + charStart + clean.length : null,
        anchorJson: { passageOrdinal: passage.ordinal, capture: "browser_selection" }
      });
      window.getSelection()?.removeAllRanges();
      setActiveSelection(result.selection);
      setMessage("Selection captured");
      await refreshProject();
      await explain(result.selection);
      await loadGraph(result.selection.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [activeProjectId, documentPayload, explain, loadGraph, refreshProject, setMessage]);

  const createUniversalMarkup = useCallback(async (markupType: "note" | "highlight" | "markup") => {
    if (!activeProjectId) return;
    const selectedText = window.getSelection()?.toString().replace(/\s+/g, " ").trim() || "";
    const fallback = markupType === "note" ? "App note" : markupType === "highlight" ? "App highlight" : "App markup";
    try {
      await api.createMarkup({
        projectId: activeProjectId,
        targetKind: surface,
        targetId: activeSelection?.id || activeDocumentId || activeProjectId,
        markupType,
        selectedText: selectedText || null,
        body: selectedText ? "" : fallback,
        color: markupType === "highlight" ? "gold" : markupType === "markup" ? "indigo" : "teal",
        anchorJson: {
          surface,
          documentId: activeDocumentId || null,
          selectionId: activeSelection?.id || null,
          url: window.location.href
        }
      });
      window.getSelection()?.removeAllRanges();
      await refreshProject();
      setMessage(`${markupType === "note" ? "Note" : markupType === "highlight" ? "Highlight" : "Markup"} attached`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [activeDocumentId, activeProjectId, activeSelection?.id, refreshProject, setMessage, surface]);

  const createProjectFromHeader = useCallback(async (name: string) => {
    const clean = name.replace(/\s+/g, " ").trim();
    if (clean.length < 2) return;
    setBusy("project");
    setError("");
    try {
      const created = await api.createProject({
        name: clean,
        description: "Local-first research notebook",
        defaultDepth: "student",
        autonomyLevel: "guided"
      });
      const list = await api.listProjects();
      setProjects(list.projects);
      setActiveDocumentId("");
      setDocumentPayload(null);
      setActiveSelection(null);
      await loadProjectById(created.project.id);
      setSurface("notebook");
      setMessage("Project created");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [loadProjectById, setMessage]);

  const updateActiveProject = useCallback(async (payload: { name?: string; description?: string | null; defaultDepth?: DepthMode; autonomyLevel?: AutonomyLevel }) => {
    if (!activeProjectId) return;
    setBusy("project");
    setError("");
    try {
      const updated = await api.updateProject(activeProjectId, payload);
      const list = await api.listProjects();
      setProjects(list.projects);
      await loadProjectById(updated.project.id);
      setMessage("Project settings saved");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [activeProjectId, loadProjectById, setMessage]);

  const deleteActiveProject = useCallback(async () => {
    if (!activeProjectId) return;
    const currentName = snapshot?.project.name || "this project";
    if (!window.confirm(`Delete ${currentName}? This removes its sources, notes, artifacts, and graph data from the local database.`)) {
      return;
    }
    setBusy("project");
    setError("");
    try {
      await api.deleteProject(activeProjectId);
      let list = await api.listProjects();
      if (!list.projects.length) {
        const created = await api.createProject({
          name: "New Research Project",
          description: "Local-first research notebook",
          defaultDepth: "student",
          autonomyLevel: "guided"
        });
        list = { projects: [created.project] };
      }
      setProjects(list.projects);
      setActiveDocumentId("");
      setDocumentPayload(null);
      setActiveSelection(null);
      await loadProjectById(list.projects[0].id);
      setSurface("notebook");
      setMessage("Project deleted");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [activeProjectId, loadProjectById, setMessage, snapshot?.project.name]);

  const importProjectBundle = useCallback(async (bundle: ProjectBundle) => {
    setBusy("project");
    setError("");
    try {
      const imported = await api.importProject(bundle);
      const list = await api.listProjects();
      setProjects(list.projects);
      setActiveDocumentId("");
      setDocumentPayload(null);
      setActiveSelection(null);
      await loadProjectById(imported.project.id);
      setSurface("notebook");
      setMessage(`Imported ${imported.importSummary.sourceCount} sources`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }, [loadProjectById, setMessage]);

  const project = snapshot?.project ?? projects[0] ?? null;
  const selectedArtifact = useMemo(() => snapshot?.artifacts[0] ?? null, [snapshot?.artifacts]);

  return (
    <div className="app-shell">
      <Header
        projects={projects}
        activeProjectId={activeProjectId}
        surface={surface}
        onSurface={setSurface}
        onUniversalMarkup={createUniversalMarkup}
        onCreateProject={createProjectFromHeader}
        onProject={async (projectId) => {
          setActiveDocumentId("");
          setDocumentPayload(null);
          await loadProjectById(projectId);
        }}
      />

      <main className="workspace">
        <LeftRail
          project={project}
          snapshot={snapshot}
          activeDocumentId={activeDocumentId}
          busy={busy}
          onRefresh={refreshProject}
          onDocument={setActiveDocumentId}
          onIngested={async (documentId) => {
            await refreshProject();
            await loadDocument(documentId);
          }}
          onError={setError}
          onNotice={setMessage}
        />

        <section className="center-surface">
          {surface === "notebook" && (
            <NotebookSurface
              projectId={activeProjectId}
              snapshot={snapshot}
              onIngested={async (documentId) => {
                await refreshProject();
                await loadDocument(documentId);
              }}
              onGenerated={async () => {
                await refreshProject();
                setSurface("outputs");
                setMessage("Notebook output created");
              }}
              onChanged={refreshProject}
              onError={setError}
              onNotice={setMessage}
            />
          )}
          {surface === "reader" && (
            <ReaderSurface
              payload={documentPayload}
              activeSelection={activeSelection}
              busy={busy}
              onSelectText={createSelection}
            />
          )}
          {surface === "graph" && (
            <GraphSurface
              graph={graph}
              snapshot={snapshot}
              onRefresh={() => loadGraph()}
              onFocus={(refId) => loadGraph(refId)}
            />
          )}
          {surface === "outputs" && (
            <OutputsSurface
              projectId={activeProjectId}
              activeSelection={activeSelection}
              artifacts={snapshot?.artifacts ?? []}
              selectedArtifact={selectedArtifact}
              onGenerated={async () => {
                await refreshProject();
                setMessage("Artifact drafted");
              }}
              onError={setError}
              onNotice={setMessage}
            />
          )}
          {surface === "agents" && (
            <AgentsSurface
              project={project}
              runs={snapshot?.agentRuns ?? []}
              onChanged={refreshProject}
              onError={setError}
            />
          )}
          {surface === "evidence" && (
            <EvidenceSurface
              projectId={activeProjectId}
              snapshot={snapshot}
              related={related}
              onGenerated={async () => {
                await refreshProject();
                setSurface("outputs");
                setMessage("Evidence artifact created");
              }}
              onChanged={refreshProject}
              onError={setError}
            />
          )}
          {surface === "learning" && (
            <LearningSurface
              projectId={activeProjectId}
              activeSelection={activeSelection}
              onGenerated={refreshProject}
              onError={setError}
            />
          )}
          {surface === "canvas" && <CanvasSurface snapshot={snapshot} activeSelection={activeSelection} onError={setError} />}
          {surface === "settings" && (
            <SettingsSurface
              project={project}
              onProjectUpdate={updateActiveProject}
              onProjectDelete={deleteActiveProject}
              onProjectImport={importProjectBundle}
              onPluginInstalled={async () => {
                await refreshProject();
                setMessage("Plugin manifest installed");
              }}
              onError={setError}
            />
          )}
        </section>

        <SelectionPane
          projectId={activeProjectId}
          selection={activeSelection}
          depthMode={depthMode}
          explanation={explanation}
          related={related}
          busy={busy}
          graph={graph}
          onDepth={async (mode) => {
            setDepthMode(mode);
            await explain(activeSelection, mode);
          }}
          onExplain={() => explain(activeSelection)}
          onNote={async () => {
            if (!activeSelection) return;
            try {
              await api.createNote(activeSelection.id);
              await refreshProject();
              setMessage("Note created");
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : String(caught));
            }
          }}
          onArtifact={async (type) => {
            if (!activeProjectId) return;
            try {
              await api.generateArtifact({ projectId: activeProjectId, type, selectionId: activeSelection?.id });
              await refreshProject();
              setSurface("outputs");
              setMessage("Output created");
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : String(caught));
            }
          }}
          onGraph={() => {
            setSurface("graph");
            void loadGraph(activeSelection?.id);
          }}
        />
      </main>

      {(error || notice) && (
        <div className={`toast ${error ? "toast-error" : ""}`}>
          {error || notice}
          {error && <button onClick={() => setError("")}>Dismiss</button>}
        </div>
      )}
    </div>
  );
}

function Header({
  projects,
  activeProjectId,
  surface,
  onSurface,
  onUniversalMarkup,
  onCreateProject,
  onProject
}: {
  projects: Project[];
  activeProjectId: string;
  surface: Surface;
  onSurface: (surface: Surface) => void;
  onUniversalMarkup: (type: "note" | "highlight" | "markup") => void | Promise<void>;
  onCreateProject: (name: string) => void | Promise<void>;
  onProject: (projectId: string) => void | Promise<void>;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [projectName, setProjectName] = useState("");

  async function submitProject() {
    if (!projectName.trim()) return;
    await onCreateProject(projectName);
    setProjectName("");
    setShowCreate(false);
  }

  return (
    <header className="topbar">
      <div className="brand-lockup">
        <div className="brand-mark"><Sparkles size={18} /></div>
        <div>
          <strong>Research Command Center 2.0</strong>
          <span>Local-first knowledge OS</span>
        </div>
      </div>
      <nav className="surface-tabs">
        {surfaces.map(({ id, label, Icon }) => (
          <button key={id} className={surface === id ? "active" : ""} onClick={() => onSurface(id)} title={label}>
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="global-markup-bar">
        <button title="Attach note to current app context" onClick={() => void onUniversalMarkup("note")}><StickyNote size={15} /></button>
        <button title="Highlight selected text anywhere in the app" onClick={() => void onUniversalMarkup("highlight")}><Quote size={15} /></button>
        <button title="Create markup on current surface" onClick={() => void onUniversalMarkup("markup")}><Target size={15} /></button>
      </div>
      <div className="project-tools">
        {showCreate ? (
          <div className="project-create">
            <input
              value={projectName}
              autoFocus
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="New project"
              onKeyDown={(event) => {
                if (event.key === "Enter") void submitProject();
                if (event.key === "Escape") setShowCreate(false);
              }}
            />
            <button onClick={() => void submitProject()} title="Create project"><Plus size={15} /></button>
          </div>
        ) : (
          <button className="new-project-button" onClick={() => setShowCreate(true)} title="Create project"><Plus size={15} /></button>
        )}
        <select className="project-picker" value={activeProjectId} onChange={(event) => void onProject(event.target.value)}>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </div>
    </header>
  );
}

function LeftRail({
  project,
  snapshot,
  activeDocumentId,
  busy,
  onRefresh,
  onDocument,
  onIngested,
  onError,
  onNotice
}: {
  project: Project | null;
  snapshot: ProjectSnapshot | null;
  activeDocumentId: string;
  busy: string;
  onRefresh: () => void | Promise<void>;
  onDocument: (documentId: string) => void;
  onIngested: (documentId: string) => void | Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [kind, setKind] = useState<SourceKind>("text");
  const [title, setTitle] = useState("");
  const [uri, setUri] = useState("");
  const [content, setContent] = useState("");
  const [query, setQuery] = useState("");
  const [discoveries, setDiscoveries] = useState<DiscoverResult[]>([]);
  const [taskTitle, setTaskTitle] = useState("");
  const [localBusy, setLocalBusy] = useState("");

  const projectId = project?.id || "";

  async function ingest(payload?: Partial<{ kind: SourceKind; title: string; uri: string; content: string }>) {
    if (!projectId) return;
    setLocalBusy("ingest");
    onError("");
    try {
      const nextKind = payload?.kind || kind;
      const result = await api.ingestSource({
        projectId,
        kind: nextKind,
        title: payload?.title || title || undefined,
        uri: payload?.uri || (nextKind === "web" ? uri : undefined),
        content: payload?.content || (nextKind === "web" ? undefined : content),
        metadata: { intake: "command-center" }
      });
      setTitle("");
      setUri("");
      setContent("");
      onNotice("Source ingested");
      await onIngested(result.document.id);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLocalBusy("");
    }
  }

  async function handlePdf(file: File | null) {
    if (!file) return;
    setKind("pdf");
    setTitle(file.name.replace(/\.pdf$/i, ""));
    const reader = new FileReader();
    reader.onload = () => setContent(String(reader.result || ""));
    reader.onerror = () => onError("Could not read PDF file");
    reader.readAsDataURL(file);
  }

  async function discover() {
    if (!projectId || !query.trim()) return;
    setLocalBusy("discover");
    onError("");
    try {
      const result = await api.discoverSources({ projectId, query, maxResults: 6 });
      setDiscoveries(result.results);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLocalBusy("");
    }
  }

  async function createTask() {
    const clean = taskTitle.replace(/\s+/g, " ").trim();
    if (!projectId || clean.length < 2) return;
    setLocalBusy("task");
    onError("");
    try {
      await api.createTask({
        projectId,
        title: clean,
        sourceRefJson: { surface: "left_rail", createdFrom: "todo_list" }
      });
      setTaskTitle("");
      onNotice("Task added");
      await onRefresh();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLocalBusy("");
    }
  }

  async function setTaskStatus(taskId: string, status: "open" | "done" | "blocked") {
    setLocalBusy(`task-${taskId}`);
    onError("");
    try {
      await api.updateTask(taskId, status);
      await onRefresh();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLocalBusy("");
    }
  }

  return (
    <aside className="left-rail">
      <section className="rail-section project-card">
        <div className="section-title">
          <Database size={16} />
          <span>{project?.name || "Workspace"}</span>
          <button className="icon-button" onClick={() => void onRefresh()} title="Refresh"><RefreshCw size={15} /></button>
        </div>
        <div className="stats-grid">
          <Metric label="Sources" value={snapshot?.sources.length ?? 0} />
          <Metric label="Docs" value={snapshot?.documents.length ?? 0} />
          <Metric label="Selections" value={snapshot?.selections.length ?? 0} />
          <Metric label="Tasks" value={snapshot?.tasks?.length ?? 0} />
        </div>
      </section>

      <section className="rail-section">
        <div className="section-title"><CheckSquare size={16} /><span>Research ToDo</span></div>
        <div className="inline-form">
          <input
            value={taskTitle}
            onChange={(event) => setTaskTitle(event.target.value)}
            placeholder="Next research task"
            onKeyDown={(event) => {
              if (event.key === "Enter") void createTask();
            }}
          />
          <button className="icon-button" disabled={localBusy === "task"} onClick={() => void createTask()} title="Add task">
            <Plus size={15} />
          </button>
        </div>
        <div className="task-list">
          {(snapshot?.tasks ?? []).slice(0, 10).map((task) => (
            <article key={task.id} className={`task-row ${task.status}`}>
              <label>
                <input
                  type="checkbox"
                  checked={task.status === "done"}
                  disabled={localBusy === `task-${task.id}`}
                  onChange={(event) => void setTaskStatus(task.id, event.target.checked ? "done" : "open")}
                />
                <span>{task.title}</span>
              </label>
              <button
                className={task.status === "blocked" ? "status-pill blocked" : "status-pill"}
                onClick={() => void setTaskStatus(task.id, task.status === "blocked" ? "open" : "blocked")}
                title={task.status === "blocked" ? "Reopen task" : "Mark blocked"}
              >
                {task.status}
              </button>
            </article>
          ))}
        </div>
        {!snapshot?.tasks?.length && <p className="muted">No research tasks yet.</p>}
      </section>

      <section className="rail-section">
        <div className="section-title"><Upload size={16} /><span>Source Intake</span></div>
        <div className="segmented">
          {(["text", "web", "pdf", "markdown"] as SourceKind[]).map((item) => (
            <button key={item} className={kind === item ? "active" : ""} onClick={() => setKind(item)}>{item}</button>
          ))}
        </div>
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title" />
        {kind === "web" ? (
          <input value={uri} onChange={(event) => setUri(event.target.value)} placeholder="https://..." />
        ) : kind === "pdf" ? (
          <label className="file-drop">
            <Upload size={18} />
            <span>{content ? "PDF loaded" : "Choose PDF"}</span>
            <input type="file" accept="application/pdf,.pdf" onChange={(event) => void handlePdf(event.target.files?.[0] || null)} />
          </label>
        ) : (
          <textarea value={content} onChange={(event) => setContent(event.target.value)} placeholder="Paste source text" rows={7} />
        )}
        <button className="primary-button" disabled={localBusy === "ingest"} onClick={() => void ingest()}>
          <Plus size={16} /> Add Source
        </button>
      </section>

      <section className="rail-section">
        <div className="section-title"><Search size={16} /><span>Discovery</span></div>
        <div className="inline-form">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search topic" onKeyDown={(event) => {
            if (event.key === "Enter") void discover();
          }} />
          <button className="icon-button" disabled={localBusy === "discover"} onClick={() => void discover()} title="Search">
            <Search size={15} />
          </button>
        </div>
        {discoveries.length > 0 && (
          <div className="compact-list">
            {discoveries.map((item) => (
              <article key={`${item.title}-${item.uri}`} className="mini-item">
                <strong>{item.title}</strong>
                <span>{stripHtml(item.description)}</span>
                {item.uri && (
                  <button onClick={() => void ingest({ kind: "web", title: item.title, uri: item.uri || undefined })}>
                    <Globe size={14} /> Ingest
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rail-section source-list">
        <div className="section-title"><FileText size={16} /><span>Documents</span></div>
        {(snapshot?.documents ?? []).map((document) => (
          <button
            key={document.id}
            className={`document-row ${activeDocumentId === document.id ? "active" : ""}`}
            onClick={() => onDocument(document.id)}
          >
            <span>{document.title}</span>
            <small>{document.kind} · {document.wordCount.toLocaleString()} words</small>
          </button>
        ))}
        {!snapshot?.documents.length && <p className="muted">No sources yet.</p>}
        {busy === "document" && <p className="muted">Loading document...</p>}
      </section>

      <section className="rail-section">
        <div className="section-title"><StickyNote size={16} /><span>Notes And Markups</span></div>
        <div className="compact-list markup-list">
          {(snapshot?.markups ?? []).slice(0, 10).map((markup) => (
            <article key={markup.id} className={`mini-item markup-item ${markup.markupType}`}>
              <strong>{markup.markupType} on {markup.targetKind}</strong>
              <span>{markup.selectedText || markup.body || "No text captured"}</span>
              <small>{new Date(markup.createdAt).toLocaleString()}</small>
            </article>
          ))}
        </div>
        {!snapshot?.markups.length && <p className="muted">No app-wide notes or markups yet.</p>}
      </section>
    </aside>
  );
}

function NotebookSurface({
  projectId,
  snapshot,
  onIngested,
  onGenerated,
  onChanged,
  onError,
  onNotice
}: {
  projectId: string;
  snapshot: ProjectSnapshot | null;
  onIngested: (documentId: string) => void | Promise<void>;
  onGenerated: () => void | Promise<void>;
  onChanged: () => void | Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [sourceMode, setSourceMode] = useState<"all" | "academic" | "web">("academic");
  const [maxResults, setMaxResults] = useState(8);
  const [results, setResults] = useState<DiscoverResult[]>([]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [selectedDiscoverySourceIds, setSelectedDiscoverySourceIds] = useState<string[]>([]);
  const [discoveryDiagnostics, setDiscoveryDiagnostics] = useState<DiscoveryDiagnostics | null>(null);
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [chat, setChat] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [catalog, setCatalog] = useState<QualitySourceCatalogPayload | null>(null);
  const [catalogDraft, setCatalogDraft] = useState<{
    name: string;
    url: string;
    category: string;
    accessType: QualitySourceCatalogEntry["accessType"];
    notes: string;
    noManualSetupConfirmed: boolean;
  }>({
    name: "",
    url: "",
    category: "Multi-Disciplinary",
    accessType: "crawlable_site" as const,
    notes: "",
    noManualSetupConfirmed: false
  });

  useEffect(() => {
    if (!snapshot?.sources.length) return;
    setSourceIds((current) => current.length ? current : snapshot.sources.slice(0, 6).map((source) => source.id));
  }, [snapshot?.sources]);

  useEffect(() => {
    void refreshCatalog();
  }, []);

  async function refreshCatalog() {
    try {
      setCatalog(await api.listQualitySources());
    } catch {
      setCatalog(null);
    }
  }

  const selectedResults = results.filter((item) => checked[resultKey(item)]);
  const activeDiscoverySources = (catalog?.sources ?? []).filter((source) => source.queryStatus === "active_connector");
  const effectiveDiscoverySourceIds = selectedDiscoverySourceIds.length
    ? selectedDiscoverySourceIds
    : activeDiscoverySources.map((source) => source.id);

  async function discover() {
    if (!projectId || !query.trim()) return;
    setBusy("discover");
    onError("");
    try {
      const response = await api.discoverSources({
        projectId,
        query,
        sourceMode,
        maxResults,
        sourceIds: sourceMode === "web" ? undefined : effectiveDiscoverySourceIds
      });
      setResults(response.results);
      setDiscoveryDiagnostics(response.diagnostics ?? null);
      setChecked(Object.fromEntries(response.results.map((item, index) => [resultKey(item), index < Math.min(3, response.results.length)])));
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function importSelected() {
    if (!projectId || !selectedResults.length) return;
    setBusy("import");
    onError("");
    try {
      const imported: string[] = [];
      let firstDocument = "";
      for (const item of selectedResults) {
        const useTextStub = Boolean(item.content || sourceMode === "academic");
        const result = await api.ingestSource({
          projectId,
          kind: useTextStub ? "text" : item.kind,
          title: item.title,
          uri: item.uri || undefined,
          content: useTextStub ? item.content || `${item.title}\n\n${stripHtml(item.description)}` : undefined,
          metadata: {
            intake: "notebook_auto_source_search",
            sourceMode,
            selectiveImport: true,
            originalUri: item.uri,
            discoverySourceId: item.sourceId,
            discoverySourceName: item.sourceName,
            dedupeKey: item.dedupeKey,
            redundancyCount: item.redundancyCount,
            supportingRepeats: item.supportingRepeats
          }
        });
        imported.push(result.source.id);
        firstDocument ||= result.document.id;
      }
      setSourceIds((current) => [...new Set([...imported, ...current])]);
      onNotice(`Imported ${imported.length} selected source${imported.length === 1 ? "" : "s"}`);
      if (firstDocument) await onIngested(firstDocument);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function ask() {
    if (!projectId || !question.trim()) return;
    const currentQuestion = question;
    setQuestion("");
    setChat((current) => [...current, { role: "user", content: currentQuestion }]);
    setBusy("chat");
    onError("");
    try {
      const response = await api.chatSources({ projectId, question: currentQuestion, sourceIds });
      setChat((current) => [...current, { role: "assistant", content: response.answer }]);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function deepReport() {
    if (!projectId) return;
    setBusy("report");
    onError("");
    try {
      await api.generateArtifact({
        projectId,
        type: "deep-research-report",
        sourceIds,
        title: "Deep Research Report",
        instructions: "Create a source-grounded report from the selected notebook sources, including synthesis, evidence map, gaps, and follow-up questions."
      });
      await onGenerated();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function audioOverview(generateAudio: boolean) {
    if (!projectId) return;
    setBusy("audio");
    onError("");
    try {
      const response = await api.createAudioOverview({
        projectId,
        sourceIds,
        title: generateAudio ? "Notebook Audio Overview MP3" : "Notebook Audio Overview Script",
        tone: "two-host NotebookLM-style research podcast",
        minutes: 6,
        generateAudio
      });
      setAudioUrl(response.audioUrl);
      await onGenerated();
      onNotice(response.audioUrl ? "ElevenLabs audio generated" : "Audio script created; add ELEVENLABS_API_KEY to generate MP3");
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function addCatalogSource() {
    if (!catalogDraft.name.trim() || !catalogDraft.url.trim() || !catalogDraft.noManualSetupConfirmed) return;
    setBusy("catalog");
    onError("");
    try {
      await api.addQualitySource({
        name: catalogDraft.name,
        url: catalogDraft.url,
        category: catalogDraft.category,
        accessType: catalogDraft.accessType,
        notes: catalogDraft.notes,
        noManualSetupConfirmed: true
      });
      setCatalogDraft({
        name: "",
        url: "",
        category: "Multi-Disciplinary",
        accessType: "crawlable_site",
        notes: "",
        noManualSetupConfirmed: false
      });
      await refreshCatalog();
      onNotice("Quality source added to catalog");
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function renameSource(source: Source) {
    const nextTitle = window.prompt("Source title", source.title)?.replace(/\s+/g, " ").trim();
    if (!nextTitle || nextTitle === source.title) return;
    setBusy(`source-${source.id}`);
    onError("");
    try {
      await api.updateSource(source.id, { title: nextTitle });
      onNotice("Source updated");
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  async function deleteImportedSource(source: Source) {
    if (!window.confirm(`Delete source "${source.title}"? This removes its document, passages, selections, citations, and graph links from the local project.`)) {
      return;
    }
    setBusy(`source-${source.id}`);
    onError("");
    try {
      await api.deleteSource(source.id);
      setSourceIds((current) => current.filter((id) => id !== source.id));
      onNotice("Source deleted");
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="notebook-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Notebook</span>
          <h1>Auto Source Search And Source Chat</h1>
          <p>Choose source count, import selectively, chat with sources, and create reports or podcast overviews.</p>
        </div>
        <div className="selection-actions">
          <button onClick={() => void deepReport()} disabled={busy === "report"}><FileOutput size={15} /> Deep Report</button>
          <button onClick={() => void audioOverview(false)} disabled={busy === "audio"}><Mic2 size={15} /> Audio Script</button>
          <button onClick={() => void audioOverview(true)} disabled={busy === "audio"}><Mic2 size={15} /> ElevenLabs MP3</button>
        </div>
      </div>

      <div className="notebook-grid">
        <section className="notebook-panel">
          <div className="section-title"><Search size={16} /><span>Auto Source Search</span></div>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Research question or topic" onKeyDown={(event) => {
            if (event.key === "Enter") void discover();
          }} />
          <div className="notebook-controls">
            <select value={sourceMode} onChange={(event) => setSourceMode(event.target.value as "all" | "academic" | "web")}>
              <option value="academic">Academic only</option>
              <option value="web">Web only</option>
              <option value="all">All sources</option>
            </select>
            <label>
              <span>Sources</span>
              <input type="number" min={1} max={25} value={maxResults} onChange={(event) => setMaxResults(Number(event.target.value))} />
            </label>
            <button className="primary-button" onClick={() => void discover()} disabled={busy === "discover"}><Search size={16} /> Search</button>
          </div>
          {activeDiscoverySources.length > 0 && sourceMode !== "web" && (
            <div className="discovery-source-picker">
              <div className="picker-header">
                <span>Academic indexes</span>
                <button type="button" onClick={() => setSelectedDiscoverySourceIds(activeDiscoverySources.map((source) => source.id))}>All</button>
              </div>
              <div className="discovery-source-options">
                {activeDiscoverySources.map((source) => {
                  const checkedSource = selectedDiscoverySourceIds.length === 0 || selectedDiscoverySourceIds.includes(source.id);
                  return (
                    <label key={source.id} className={checkedSource ? "active" : ""}>
                      <input
                        type="checkbox"
                        checked={checkedSource}
                        onChange={(event) => {
                          setSelectedDiscoverySourceIds((current) => {
                            const basis = current.length ? current : activeDiscoverySources.map((item) => item.id);
                            return event.target.checked
                              ? [...new Set([...basis, source.id])]
                              : basis.filter((id) => id !== source.id);
                          });
                        }}
                      />
                      <span>{source.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          {discoveryDiagnostics && (
            <div className="discovery-diagnostics">
              <div className="diagnostic-metrics">
                <span><strong>{discoveryDiagnostics.uniqueProviderCount}</strong> indexes represented</span>
                <span><strong>{discoveryDiagnostics.redundantRecordCount}</strong> repeats collapsed</span>
              </div>
              {discoveryDiagnostics.coverageGaps.map((gap) => (
                <div key={gap.kind} className="coverage-gap">
                  <strong>{gap.label}</strong>
                  <span>{gap.detail}</span>
                </div>
              ))}
            </div>
          )}
          <div className="selectable-results">
            {results.map((item) => (
              <label key={resultKey(item)} className="source-choice">
                <input
                  type="checkbox"
                  checked={Boolean(checked[resultKey(item)])}
                  onChange={(event) => setChecked((current) => ({ ...current, [resultKey(item)]: event.target.checked }))}
                />
                <span>
                  <strong>{item.title}</strong>
                  <small>{[item.sourceName || item.sourceId, item.trustLabel.replace(/_/g, " "), item.uri || "metadata import"].filter(Boolean).join(" · ")}</small>
                  {(item.redundancyCount ?? 1) > 1 && <b className="repeat-badge">Best of {item.redundancyCount} matching or similar records</b>}
                  <em>{stripHtml(item.description).slice(0, 220)}</em>
                </span>
              </label>
            ))}
          </div>
          <button className="primary-button" onClick={() => void importSelected()} disabled={!selectedResults.length || busy === "import"}>
            <Plus size={16} /> Import Selected
          </button>
          <div className="quality-catalog">
            <div className="section-title"><ShieldCheck size={16} /><span>Quality Source Catalog</span></div>
            <div className="catalog-summary">
              {(catalog?.sources ?? []).map((source) => (
                <a key={`${source.source}-${source.id}`} href={source.url} target="_blank" rel="noreferrer">
                  <strong>{source.name}</strong>
                  <small>{source.category} · {source.queryStatus.replace(/_/g, " ")} · {source.source === "built_in" ? "built in" : "added"}</small>
                </a>
              ))}
              {!catalog?.sources.length && <p className="muted">Catalog unavailable.</p>}
            </div>
            <div className="catalog-form">
              <input
                value={catalogDraft.name}
                onChange={(event) => setCatalogDraft((current) => ({ ...current, name: event.target.value }))}
                placeholder="Source name"
              />
              <input
                value={catalogDraft.url}
                onChange={(event) => setCatalogDraft((current) => ({ ...current, url: event.target.value }))}
                placeholder="https://source.example"
              />
              <div className="catalog-form-row">
                <select
                  value={catalogDraft.category}
                  onChange={(event) => setCatalogDraft((current) => ({ ...current, category: event.target.value }))}
                >
                  <option>Multi-Disciplinary</option>
                  <option>Science & Engineering</option>
                  <option>Medicine & Health</option>
                  <option>Government & Institutional Data</option>
                  <option>Law & Legal</option>
                  <option>Humanities & Social Sciences</option>
                  <option>Open Books & Primary Sources</option>
                </select>
                <select
                  value={catalogDraft.accessType}
                  onChange={(event) => setCatalogDraft((current) => ({ ...current, accessType: event.target.value as typeof catalogDraft.accessType }))}
                >
                  <option value="crawlable_site">Crawlable site</option>
                  <option value="public_api">Public API</option>
                  <option value="repository">Repository</option>
                  <option value="reference">Reference</option>
                </select>
              </div>
              <textarea
                value={catalogDraft.notes}
                onChange={(event) => setCatalogDraft((current) => ({ ...current, notes: event.target.value }))}
                placeholder="Why this source is reputable"
                rows={2}
              />
              <label className="catalog-confirm">
                <input
                  type="checkbox"
                  checked={catalogDraft.noManualSetupConfirmed}
                  onChange={(event) => setCatalogDraft((current) => ({ ...current, noManualSetupConfirmed: event.target.checked }))}
                />
                <span>No API key, login, account request, or manual setup is required.</span>
              </label>
              <button
                className="secondary-button"
                onClick={() => void addCatalogSource()}
                disabled={busy === "catalog" || !catalogDraft.name.trim() || !catalogDraft.url.trim() || !catalogDraft.noManualSetupConfirmed}
              >
                <Plus size={15} /> Add Quality Source
              </button>
            </div>
          </div>
        </section>

        <section className="notebook-panel">
          <div className="section-title"><Database size={16} /><span>Imported Source Scope</span></div>
          <div className="source-scope-list">
            {(snapshot?.sources ?? []).map((source) => (
              <div key={source.id} className="source-scope-row">
                <input
                  type="checkbox"
                  checked={sourceIds.includes(source.id)}
                  onChange={(event) => setSourceIds((current) => event.target.checked ? [...new Set([...current, source.id])] : current.filter((id) => id !== source.id))}
                />
                <span>
                  <strong>{source.title}</strong>
                  <small>{source.kind} · {source.trustLabel.replace(/_/g, " ")}</small>
                </span>
                <div className="row-actions">
                  <button onClick={() => void renameSource(source)} disabled={busy === `source-${source.id}`} title="Rename source"><FileText size={14} /></button>
                  <button onClick={() => void deleteImportedSource(source)} disabled={busy === `source-${source.id}`} title="Delete source"><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="notebook-panel chat-panel">
          <div className="section-title"><MessageCircle size={16} /><span>Chat With Sources And Reports</span></div>
          <div className="chat-log">
            {chat.length ? chat.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`chat-message ${message.role}`}>
                <strong>{message.role === "user" ? "You" : "Notebook AI"}</strong>
                <MarkdownLite content={message.content} />
              </div>
            )) : <div className="quiet-panel"><MessageCircle size={22} /><p>Ask about selected notebook sources.</p></div>}
          </div>
          <div className="chat-input">
            <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a source-grounded question" onKeyDown={(event) => {
              if (event.key === "Enter") void ask();
            }} />
            <button className="primary-button" onClick={() => void ask()} disabled={busy === "chat"}><MessageCircle size={16} /> Ask</button>
          </div>
          {audioUrl && <audio controls src={audioUrl} className="audio-player" />}
        </section>
      </div>
    </div>
  );
}

function resultKey(item: DiscoverResult) {
  return `${item.title}:${item.uri || item.description.slice(0, 40)}`;
}

function ReaderSurface({
  payload,
  activeSelection,
  busy,
  onSelectText
}: {
  payload: DocumentPayload | null;
  activeSelection: SelectionRecord | null;
  busy: string;
  onSelectText: (passage: Passage, text: string) => void | Promise<void>;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);

  async function search() {
    if (!payload || !searchQuery.trim()) return;
    const response = await api.hybridSearch({ projectId: payload.document.projectId, query: searchQuery, limit: 8 });
    setResults(response.results);
  }

  if (!payload) {
    return (
      <section className="empty-state">
        <BookOpen size={34} />
        <h1>Research Command Center</h1>
        <p>The local workspace is ready.</p>
      </section>
    );
  }

  return (
    <div className="reader-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Reader</span>
          <h1>{payload.document.title}</h1>
          <p>{payload.source?.trustLabel.replace(/_/g, " ") || "source"} · {payload.document.extractionMethod}</p>
        </div>
        <div className="search-box">
          <Search size={16} />
          <input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Hybrid search" onKeyDown={(event) => {
            if (event.key === "Enter") void search();
          }} />
          <button onClick={() => void search()}>Run</button>
        </div>
      </div>

      {results.length > 0 && (
        <div className="result-strip">
          {results.map((result) => (
            <button key={result.passageId} onClick={() => {
              document.getElementById(result.passageId)?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}>
              <Quote size={14} />
              <span>{result.title}</span>
            </button>
          ))}
        </div>
      )}

      <article className="reader-document">
        {payload.passages.map((passage) => {
          const isActive = activeSelection?.passageId === passage.id;
          return (
            <section key={passage.id} id={passage.id} className={`passage ${isActive ? "active" : ""}`}>
              <div className="passage-meta">
                <span>{String(passage.ordinal + 1).padStart(2, "0")}</span>
                <button
                  title="Capture paragraph"
                  onClick={() => void onSelectText(passage, passage.content.slice(0, 900))}
                >
                  <Target size={14} />
                </button>
              </div>
              <p
                onMouseUp={() => {
                  const text = window.getSelection()?.toString() || "";
                  void onSelectText(passage, text);
                }}
              >
                {passage.content}
              </p>
            </section>
          );
        })}
      </article>
      {busy === "selection" && <div className="inline-status">Capturing selection...</div>}
    </div>
  );
}

function SelectionPane({
  projectId,
  selection,
  depthMode,
  explanation,
  related,
  busy,
  graph,
  onDepth,
  onExplain,
  onNote,
  onArtifact,
  onGraph
}: {
  projectId: string;
  selection: SelectionRecord | null;
  depthMode: DepthMode;
  explanation: string;
  related: SearchResult[];
  busy: string;
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  onDepth: (mode: DepthMode) => void | Promise<void>;
  onExplain: () => void | Promise<void>;
  onNote: () => void | Promise<void>;
  onArtifact: (type: ArtifactType) => void | Promise<void>;
  onGraph: () => void;
}) {
  return (
    <aside className="right-rail">
      <section className="rail-section selection-card">
        <div className="section-title"><Brain size={16} /><span>Selection Intelligence</span></div>
        {selection ? (
          <>
            <blockquote>{selection.selectedText}</blockquote>
            <div className="selection-actions">
              <button onClick={() => void onNote()}><StickyNote size={15} /> Note</button>
              <button onClick={onGraph}><GitBranch size={15} /> Graph</button>
              <button disabled={!projectId || busy === "explain"} onClick={() => void onExplain()}><Wand2 size={15} /> Explain</button>
            </div>
          </>
        ) : (
          <div className="quiet-panel">
            <Quote size={20} />
            <p>No active selection.</p>
          </div>
        )}
      </section>

      <section className="rail-section">
        <div className="section-title"><SlidersHorizontal size={16} /><span>Depth Engine</span></div>
        <div className="depth-grid">
          {depthModes.map((mode) => (
            <button key={mode.id} className={depthMode === mode.id ? "active" : ""} disabled={!selection} onClick={() => void onDepth(mode.id)}>
              {mode.label}
            </button>
          ))}
        </div>
        <div className="explanation-box">
          {busy === "explain" ? <p>Thinking through the source trail...</p> : <MarkdownLite content={explanation || "Explanation variants will appear here."} />}
        </div>
      </section>

      <section className="rail-section">
        <div className="section-title"><ShieldCheck size={16} /><span>Trust Panel</span></div>
        <div className="trust-grid">
          <Metric label="Related" value={related.length} />
          <Metric label="Graph" value={graph.nodes.length} />
          <Metric label="Edges" value={graph.edges.length} />
        </div>
        <div className="compact-list">
          {related.slice(0, 4).map((item, index) => (
            <article key={item.passageId} className="mini-item">
              <strong>[S{index + 1}] {item.title}</strong>
              <span>{item.content.slice(0, 190)}</span>
            </article>
          ))}
        </div>
      </section>

      <section className="rail-section">
        <div className="section-title"><FileOutput size={16} /><span>Send To Output</span></div>
        <div className="action-grid">
          {(["summary", "briefing", "faq", "report"] as ArtifactType[]).map((type) => (
            <button key={type} disabled={!projectId} onClick={() => void onArtifact(type)}>
              <FileText size={14} /> {type}
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}

function GraphSurface({
  graph,
  snapshot,
  onRefresh,
  onFocus
}: {
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  snapshot: ProjectSnapshot | null;
  onRefresh: () => void | Promise<void>;
  onFocus: (refId: string) => void | Promise<void>;
}) {
  return (
    <div className="graph-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Knowledge Graph</span>
          <h1>{snapshot?.project.name || "Graph"}</h1>
          <p>{graph.nodes.length} nodes · {graph.edges.length} edges</p>
        </div>
        <button className="primary-button" onClick={() => void onRefresh()}><RefreshCw size={16} /> Refresh</button>
      </div>
      <div className="graph-layout">
        <GraphCanvas graph={graph} />
        <div className="node-list">
          {graph.nodes.map((node) => (
            <button key={node.id} onClick={() => void onFocus(node.refId || node.id)}>
              <span className={`node-dot ${node.kind}`} />
              <strong>{node.label}</strong>
              <small>{node.kind} · {Math.round(node.confidence * 100)}%</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function GraphCanvas({ graph }: { graph: { nodes: GraphNode[]; edges: GraphEdge[] } }) {
  const container = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const instance = cytoscape({
      container: container.current,
      elements: [
        ...graph.nodes.map((node) => ({ data: { id: node.id, label: node.label, kind: node.kind } })),
        ...graph.edges.map((edge) => ({ data: { id: edge.id, source: edge.sourceNodeId, target: edge.targetNodeId, label: edge.kind } }))
      ],
      style: [
        {
          selector: "node",
          style: {
            label: "data(label)",
            "background-color": "#1f9d8a",
            color: "#18211f",
            "font-size": 11,
            "text-valign": "bottom",
            "text-halign": "center",
            "text-margin-y": 8,
            width: 28,
            height: 28
          }
        },
        { selector: "node[kind = 'selection']", style: { "background-color": "#e6aa24", width: 34, height: 34 } },
        { selector: "node[kind = 'artifact']", style: { "background-color": "#6c7ee1", width: 32, height: 32 } },
        { selector: "node[kind = 'concept']", style: { "background-color": "#d46c52" } },
        {
          selector: "edge",
          style: {
            width: 2,
            "line-color": "#a5b3ae",
            "target-arrow-color": "#a5b3ae",
            "target-arrow-shape": "triangle",
            "curve-style": "bezier",
            opacity: 0.68
          }
        }
      ],
      layout: { name: "cose", animate: false, fit: true, padding: 48 }
    });
    return () => instance.destroy();
  }, [graph]);

  return <div ref={container} className="graph-canvas" />;
}

function OutputsSurface({
  projectId,
  activeSelection,
  artifacts,
  selectedArtifact,
  onGenerated,
  onError,
  onNotice
}: {
  projectId: string;
  activeSelection: SelectionRecord | null;
  artifacts: Artifact[];
  selectedArtifact: Artifact | null;
  onGenerated: () => void | Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [type, setType] = useState<ArtifactType>("briefing");
  const [instructions, setInstructions] = useState("");
  const [activeId, setActiveId] = useState("");
  const [versions, setVersions] = useState<ArtifactVersion[]>([]);
  const activeArtifact = artifacts.find((artifact) => artifact.id === activeId) || selectedArtifact;

  useEffect(() => {
    if (!activeArtifact?.id) {
      setVersions([]);
      return;
    }
    api.getArtifactVersions(activeArtifact.id)
      .then((result) => setVersions(result.versions))
      .catch(() => setVersions([]));
  }, [activeArtifact?.id]);

  async function generate() {
    if (!projectId) return;
    try {
      const result = await api.generateArtifact({
        projectId,
        type,
        selectionId: activeSelection?.id,
        instructions
      });
      setActiveId(result.artifact.id);
      setInstructions("");
      await onGenerated();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function exportBundle() {
    if (!projectId) return;
    try {
      const bundle = await api.exportProject(projectId);
      downloadBlob(`${safeDownloadName(bundle.project.name)}-bundle.json`, "application/json", JSON.stringify(bundle, null, 2));
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function exportVault() {
    if (!projectId) return;
    try {
      const vault = await api.exportObsidianVault(projectId);
      const directoryPicker = (window as Window & { showDirectoryPicker?: () => Promise<ObsidianDirectoryHandle> }).showDirectoryPicker;
      if (directoryPicker) {
        const directory = await directoryPicker();
        await writeVaultFiles(directory, vault.files);
        onNotice(`Exported ${vault.manifest.fileCount} Markdown file${vault.manifest.fileCount === 1 ? "" : "s"} to Obsidian vault`);
      } else {
        downloadBlob(`${safeDownloadName(vault.projectId)}-obsidian-vault.json`, "application/json", JSON.stringify(vault, null, 2));
        onNotice("Downloaded Obsidian vault payload");
      }
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  function exportArtifact(format: "markdown" | "html" | "txt") {
    if (!activeArtifact) return;
    const safeName = safeDownloadName(activeArtifact.title);
    const map = {
      markdown: {
        name: `${safeName}.md`,
        type: "text/markdown",
        content: activeArtifact.content
      },
      txt: {
        name: `${safeName}.txt`,
        type: "text/plain",
        content: activeArtifact.content.replace(/^#+\s*/gm, "")
      },
      html: {
        name: `${safeName}.html`,
        type: "text/html",
        content: `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(activeArtifact.title)}</title></head><body>${markdownToHtml(activeArtifact.content)}</body></html>`
      }
    }[format];
    downloadBlob(map.name, map.type, map.content);
  }

  return (
    <div className="outputs-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Output Studio</span>
          <h1>Cited Artifacts</h1>
          <p>{artifacts.length} drafts with provenance metadata</p>
        </div>
        <div className="toolbar-actions">
          <button onClick={() => exportArtifact("markdown")} disabled={!activeArtifact}><Download size={16} /> MD</button>
          <button onClick={() => exportArtifact("html")} disabled={!activeArtifact}><Download size={16} /> HTML</button>
          <button onClick={() => void exportVault()}><StickyNote size={16} /> Obsidian</button>
          <button className="primary-button" onClick={() => void exportBundle()}><Download size={16} /> Bundle</button>
        </div>
      </div>
      <div className="studio-layout">
        <section className="studio-controls">
          <div className="section-title"><Wand2 size={16} /><span>Generate</span></div>
          <select value={type} onChange={(event) => setType(event.target.value as ArtifactType)}>
            {artifactTypes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <textarea rows={6} value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Scope, audience, format, constraints" />
          <button className="primary-button" onClick={() => void generate()}><Sparkles size={16} /> Draft Output</button>
          <div className="compact-list">
            {artifacts.map((artifact) => (
              <button key={artifact.id} className={`artifact-row ${activeArtifact?.id === artifact.id ? "active" : ""}`} onClick={() => setActiveId(artifact.id)}>
                <strong>{artifact.title}</strong>
                <span>{artifact.type} · {String(artifact.trustSummaryJson?.citedPassageCount ?? 0)} citations</span>
              </button>
            ))}
          </div>
        </section>
        <section className="artifact-editor">
          {activeArtifact ? <ArtifactEditor artifact={activeArtifact} versions={versions} /> : <div className="quiet-panel"><FileOutput size={22} /><p>No artifacts yet.</p></div>}
        </section>
      </div>
    </div>
  );
}

function ArtifactEditor({ artifact, versions }: { artifact: Artifact; versions: ArtifactVersion[] }) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: markdownToHtml(artifact.content),
    editorProps: {
      attributes: { class: "tiptap-body" }
    }
  });

  useEffect(() => {
    editor?.commands.setContent(markdownToHtml(artifact.content));
  }, [artifact.id, artifact.content, editor]);

  return (
    <>
      <div className="artifact-header">
        <div>
          <span className="eyebrow">{artifact.type}</span>
          <h2>{artifact.title}</h2>
        </div>
        <div className="trust-chip">{String(artifact.trustSummaryJson?.status || "draft")}</div>
      </div>
      <div className="artifact-metadata-grid">
        <Metric label="Versions" value={versions.length || 1} />
        <Metric label="Sources" value={Number(artifact.trustSummaryJson?.usedSourceCount ?? 0)} />
        <Metric label="Citations" value={Number(artifact.trustSummaryJson?.citedPassageCount ?? 0)} />
      </div>
      <div className="version-timeline">
        {versions.map((version) => {
          const sourceIds = Array.isArray(version.sourceCoverageJson.sourceIds) ? version.sourceCoverageJson.sourceIds : [];
          const passageIds = Array.isArray(version.sourceCoverageJson.passageIds) ? version.sourceCoverageJson.passageIds : [];
          const provider = String(version.providerJson.provider || "local");
          return (
            <article key={version.id} className="version-item">
              <strong>v{version.versionNumber} - {provider}</strong>
              <span>{sourceIds.length} sources - {passageIds.length} passages - {new Date(version.createdAt).toLocaleString()}</span>
            </article>
          );
        })}
      </div>
      <EditorContent editor={editor} />
    </>
  );
}

function AgentsSurface({
  project,
  runs,
  onChanged,
  onError
}: {
  project: Project | null;
  runs: AgentRunBundle[];
  onChanged: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [goal, setGoal] = useState("");
  const [autonomy, setAutonomy] = useState<AutonomyLevel>(project?.autonomyLevel || "guided");

  useEffect(() => {
    if (project?.autonomyLevel) setAutonomy(project.autonomyLevel);
  }, [project?.autonomyLevel]);

  async function startRun() {
    if (!project || !goal.trim()) return;
    try {
      await api.createAgentRun({
        projectId: project.id,
        goal,
        autonomyLevel: autonomy,
        budgetJson: {
          maxSteps: 6,
          maxProviderCalls: autonomy === "full" ? 16 : 8,
          requireApprovalForExternalSearch: autonomy !== "full"
        }
      });
      setGoal("");
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function update(runId: string, status: "running" | "paused" | "stopped") {
    try {
      await api.updateAgentRun(runId, status);
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return (
    <div className="agents-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Agentic Research Studio</span>
          <h1>Inspectable Pipelines</h1>
          <p>Scout · Structurer · Skeptic · Synthesizer · Explainer · Visualizer</p>
        </div>
      </div>
      <div className="agent-composer">
        <textarea value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="Research goal" rows={4} />
        <div className="mode-row">
          {autonomyModes.map((mode) => (
            <button key={mode.id} className={autonomy === mode.id ? "active" : ""} onClick={() => setAutonomy(mode.id)}>
              <strong>{mode.label}</strong>
              <span>{mode.detail}</span>
            </button>
          ))}
        </div>
        <button className="primary-button" onClick={() => void startRun()}><Play size={16} /> Start Run</button>
      </div>
      <div className="run-list">
        {runs.map((bundle) => {
          const run = normalizeRun(bundle);
          return (
            <article key={run.id} className="run-item">
              <div className="run-header">
                <div>
                  <strong>{run.goal}</strong>
                  <span>{run.autonomyLevel} · {run.status}</span>
                </div>
                <div className="selection-actions">
                  <button onClick={() => void update(run.id, "paused")}><Pause size={14} /> Pause</button>
                  <button onClick={() => void update(run.id, "stopped")}><Square size={14} /> Stop</button>
                </div>
              </div>
              <div className="step-grid">
                {bundle.steps.map((step: AgentStep) => {
                  const parsed = normalizeStep(step);
                  return (
                    <div key={parsed.id} className={`step-card ${parsed.status}`}>
                      <strong>{parsed.role}</strong>
                      <span>{parsed.status}</span>
                      <p>{String(parsed.output.summary || parsed.output.nextAction || "Trace pending")}</p>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function EvidenceSurface({
  projectId,
  snapshot,
  related,
  onGenerated,
  onChanged,
  onError
}: {
  projectId: string;
  snapshot: ProjectSnapshot | null;
  related: SearchResult[];
  onGenerated: () => void | Promise<void>;
  onChanged: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const selections = snapshot?.selections ?? [];
  const markups = snapshot?.markups ?? [];
  const sources = snapshot?.sources ?? [];
  const claims = snapshot?.claims ?? [];
  const citations = snapshot?.citations ?? [];

  async function setClaimStatus(claimId: string, supportStatus: SupportStatus) {
    try {
      await api.updateClaim(claimId, supportStatus);
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function generateEvidenceArtifact(type: ArtifactType) {
    if (!projectId) return;
    try {
      await api.generateArtifact({
        projectId,
        type,
        sourceIds: sources.map((source) => source.id),
        instructions: type === "claim-evidence-tree"
          ? "Create a claim-evidence tree using all imported sources, captured selections, and weak-evidence caveats."
          : "Create an evidence review brief with criteria, included sources, key claims, support levels, and gaps."
      });
      await onGenerated();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }
  return (
    <div className="evidence-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Evidence Board</span>
          <h1>Claims, Sources, Coverage</h1>
          <p>{claims.length} claims - {citations.length} citations - {related.length} current related passages</p>
          <div className="toolbar-actions inline-toolbar">
            <button onClick={() => void generateEvidenceArtifact("briefing")}><FileOutput size={16} /> Evidence Brief</button>
            <button className="primary-button" onClick={() => void generateEvidenceArtifact("claim-evidence-tree")}><GitBranch size={16} /> Claim Tree</button>
          </div>
        </div>
      </div>
      <div className="evidence-summary-grid">
        <Metric label="Sources" value={sources.length} />
        <Metric label="Claims" value={claims.length} />
        <Metric label="Citations" value={citations.length} />
        <Metric label="Markups" value={markups.length} />
      </div>
      <div className="evidence-table claim-table">
        <div className="table-head"><span>Claim</span><span>Status</span><span>Challenge</span></div>
        {claims.map((claim) => (
          <div key={claim.id} className="table-row">
            <span>{claim.claimText}</span>
            <span className={`status-pill support-${claim.supportStatus}`}>{claim.supportStatus.replace(/_/g, " ")}</span>
            <span className="claim-actions">
              {(["supported", "weak", "conflicting", "unsupported"] as SupportStatus[]).map((status) => (
                <button
                  key={status}
                  className={claim.supportStatus === status ? "active" : ""}
                  onClick={() => void setClaimStatus(claim.id, status)}
                >
                  {status === "conflicting" ? "conflict" : status}
                </button>
              ))}
            </span>
          </div>
        ))}
        {!claims.length && <div className="table-row"><span>No generated claims yet.</span><span className="status-pill">empty</span><span>draft output</span></div>}
      </div>
      <div className="evidence-review-grid">
        <section className="evidence-side-panel">
          <div className="section-title"><Database size={16} /><span>Source Coverage</span></div>
          <div className="compact-list">
            {sources.map((source) => (
              <article key={source.id} className="mini-item">
                <strong>{source.title}</strong>
                <span>{source.kind} - {source.trustLabel.replace(/_/g, " ")}</span>
              </article>
            ))}
          </div>
        </section>
        <section className="evidence-side-panel">
          <div className="section-title"><Quote size={16} /><span>Citation Trail</span></div>
          <div className="compact-list">
            {citations.slice(0, 10).map((citation) => (
              <article key={citation.id} className="mini-item">
                <strong>{citation.citationText}</strong>
                <span>{citation.passageId ? `passage ${citation.passageId.slice(-6)}` : "source citation"} - {citation.artifactId ? `artifact ${citation.artifactId.slice(-6)}` : "selection"}</span>
              </article>
            ))}
            {!citations.length && <p className="muted">No citations yet.</p>}
          </div>
        </section>
      </div>
      <div className="evidence-review-grid">
        <section className="evidence-side-panel">
          <div className="section-title"><StickyNote size={16} /><span>Review Markups</span></div>
          <div className="compact-list">
            {markups.slice(0, 8).map((markup) => (
              <article key={markup.id} className="mini-item">
                <strong>{markup.markupType} - {markup.targetKind}</strong>
                <span>{markup.selectedText || markup.body || "No text captured"}</span>
              </article>
            ))}
          </div>
        </section>
        <section className="evidence-side-panel">
          <div className="section-title"><Quote size={16} /><span>Captured Selections</span></div>
          <div className="compact-list">
            {selections.slice(0, 8).map((selection) => (
              <article key={selection.id} className="mini-item">
                <strong>{selection.passageId ? "Anchored span" : "Floating span"}</strong>
                <span>{selection.selectedText}</span>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function LearningSurface({
  projectId,
  activeSelection,
  onGenerated,
  onError
}: {
  projectId: string;
  activeSelection: SelectionRecord | null;
  onGenerated: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  async function generate(type: ArtifactType) {
    if (!projectId) return;
    try {
      await api.generateArtifact({
        projectId,
        type,
        selectionId: activeSelection?.id,
        instructions: type === "flashcards" ? "Create spaced-repetition cards with source trail." : "Create a short quiz with answer key and citations."
      });
      await onGenerated();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return (
    <div className="learning-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Learning Studio</span>
          <h1>Recall Objects</h1>
          <p>Flashcards, quizzes, explain-back prompts, and study guides</p>
        </div>
      </div>
      <div className="learning-grid">
        <button onClick={() => void generate("flashcards")}><Layers size={22} /><strong>Flashcards</strong><span>FSRS-ready artifact draft</span></button>
        <button onClick={() => void generate("quiz")}><Lightbulb size={22} /><strong>Quiz</strong><span>Questions with source coverage</span></button>
        <button onClick={() => void generate("study-guide")}><BookOpen size={22} /><strong>Study Guide</strong><span>Depth-engine review path</span></button>
      </div>
    </div>
  );
}

function CanvasSurface({
  snapshot,
  activeSelection,
  onError
}: {
  snapshot: ProjectSnapshot | null;
  activeSelection: SelectionRecord | null;
  onError: (message: string) => void;
}) {
  const [definitions, setDefinitions] = useState<VisualSpecDefinitionsPayload | null>(null);
  const [conceptMap, setConceptMap] = useState<ConceptMapVisualSpecPayload | null>(null);
  const [coverageMap, setCoverageMap] = useState<SourceCoverageVisualSpecPayload | null>(null);
  const [claimMatrix, setClaimMatrix] = useState<ClaimEvidenceMatrixVisualSpecPayload | null>(null);
  const [learningPath, setLearningPath] = useState<LearningPathVisualSpecPayload | null>(null);
  const [comparisonTable, setComparisonTable] = useState<SourceComparisonVisualSpecPayload | null>(null);
  const [sourceTimeline, setSourceTimeline] = useState<SourceTimelineVisualSpecPayload | null>(null);
  const [focus, setFocus] = useState<{ key: string; label: string; sourceRefs: string[]; conceptRefs: string[] } | null>(null);
  const [canvasMode, setCanvasMode] = useState<"all" | "sources" | "concepts" | "claims" | "warnings">("all");
  const projectId = snapshot?.project.id ?? "";
  const items = useMemo(() => [
    ...(snapshot?.documents ?? []).slice(0, 4).map((document, index, documents) => ({
      id: document.id,
      title: document.title,
      kind: "document",
      ...semanticCanvasPosition("document", index, documents.length),
      sourceRefs: [document.sourceId],
      conceptRefs: []
    })),
    ...(snapshot?.artifacts ?? []).slice(0, 4).map((artifact, index, artifacts) => ({
      id: artifact.id,
      title: artifact.title,
      kind: "artifact",
      ...semanticCanvasPosition("artifact", index, artifacts.length),
      sourceRefs: [],
      conceptRefs: []
    })),
    ...(activeSelection ? [{
      id: activeSelection.id,
      title: activeSelection.selectedText,
      kind: "selection",
      ...semanticCanvasPosition("selection", 0, 1),
      sourceRefs: activeSelection.sourceId ? [activeSelection.sourceId] : [],
      conceptRefs: []
    }] : [])
  ], [activeSelection, snapshot?.artifacts, snapshot?.documents]);
  const conceptNodes = useMemo(() => (conceptMap?.nodes.filter((node) => node.kind === "concept").slice(0, 8) ?? []).map((node, index, nodes) => ({
    ...node,
    ...semanticCanvasPosition("concept", index, nodes.length),
    sourceRefs: (conceptMap?.edges ?? [])
      .filter((edge) => edge.source === node.id || edge.target === node.id)
      .map((edge) => conceptMap?.nodes.find((candidate) => candidate.id === (edge.source === node.id ? edge.target : edge.source)))
      .map((candidate) => candidate?.sourceRef)
      .filter((value): value is string => Boolean(value))
  })), [conceptMap]);
  const sourceNodes = useMemo(() => (coverageMap?.nodes.filter((node) => node.kind === "source").slice(0, 4) ?? []).map((node, index, nodes) => ({
    ...node,
    ...semanticCanvasPosition("source", index, nodes.length),
    sourceRef: node.sourceRef ?? node.id
  })), [coverageMap]);
  const coverageHub = coverageMap ? {
    id: "coverage:project",
    title: "Coverage",
    ...semanticCanvasPosition("coverage", 0, 1),
    sourceRefs: coverageMap.sourceRefs,
    conceptRefs: []
  } : null;
  const conceptEdges = useMemo(() => conceptMap?.edges.slice(0, 6).map((edge) => {
    const sourceNode = conceptMap.nodes.find((node) => node.id === edge.source);
    const targetNode = conceptMap.nodes.find((node) => node.id === edge.target);
    return {
      id: `${edge.source}:${edge.target}`,
      sourceId: edge.source,
      targetId: edge.target,
      sourceRefs: [sourceNode?.sourceRef, targetNode?.sourceRef].filter((value): value is string => Boolean(value)),
      sourceLabel: sourceNode?.label ?? edge.source,
      targetLabel: targetNode?.label ?? edge.target,
      weight: edge.weight
    };
  }) ?? [], [conceptMap]);
  const boardWarnings = useMemo(() => [
    ...(coverageMap?.annotations ?? []),
    ...(conceptMap?.annotations ?? [])
  ].slice(0, 6), [conceptMap, coverageMap]);
  const matrixRows = claimMatrix?.data.rows.slice(0, 6) ?? [];
  const comparisonRows = comparisonTable?.data.rows.slice(0, 5) ?? [];
  const timelineEvents = sourceTimeline?.data.events.slice(0, 6) ?? [];
  const learningSteps = learningPath?.data.steps.slice(0, 6) ?? [];
  const visibleBoardWarnings = canvasMode === "all" || canvasMode === "warnings" ? boardWarnings : [];
  const visibleMatrixRows = canvasMode === "all" || canvasMode === "claims" ? matrixRows : [];
  const visibleConceptNodes = canvasMode === "all" || canvasMode === "concepts" ? conceptNodes : [];
  const visibleSourceNodes = canvasMode === "all" || canvasMode === "sources" || canvasMode === "concepts" || canvasMode === "claims" ? sourceNodes : [];
  const focusedSourceRefs = useMemo(() => new Set(focus?.sourceRefs ?? []), [focus]);
  const focusedConceptRefs = useMemo(() => new Set(focus?.conceptRefs ?? []), [focus]);
  const hasFocus = Boolean(focus);
  const boardPositions = useMemo(() => {
    const positions = new Map<string, { x: number; y: number }>();
    if (coverageHub) positions.set(coverageHub.id, cardCenter(coverageHub.x, coverageHub.y));
    conceptNodes.forEach((node, index) => {
      positions.set(node.id, cardCenter(node.x, node.y));
    });
    sourceNodes.forEach((node, index) => {
      positions.set(`source:${node.sourceRef}`, cardCenter(node.x, node.y));
    });
    items.forEach((item) => {
      positions.set(`${item.kind}:${item.id}`, cardCenter(item.x, item.y));
    });
    return positions;
  }, [conceptNodes, coverageHub, items, sourceNodes]);
  const boardEdges = useMemo(() => {
    const nextEdges: Array<{
      id: string;
      source: { x: number; y: number };
      target: { x: number; y: number };
      active: boolean;
      dimmed: boolean;
      weight: number;
    }> = [];
    const addEdge = (id: string, sourceKey: string, targetKey: string, sourceRefs: string[], conceptRefs: string[], weight: number) => {
      const source = boardPositions.get(sourceKey);
      const target = boardPositions.get(targetKey);
      if (!source || !target) return;
      const active = sourceRefs.some((sourceRef) => focusedSourceRefs.has(sourceRef)) || conceptRefs.some((conceptRef) => focusedConceptRefs.has(conceptRef));
      nextEdges.push({
        id,
        source,
        target,
        active,
        dimmed: hasFocus && !active,
        weight
      });
    };

    if (coverageHub && canvasMode !== "concepts" && canvasMode !== "claims" && canvasMode !== "warnings") {
      sourceNodes.forEach((node) => addEdge(
        `coverage:${node.sourceRef}`,
        coverageHub.id,
        `source:${node.sourceRef}`,
        [node.sourceRef],
        [],
        Number(node.weight ?? 1)
      ));
    }
    if (canvasMode === "all" || canvasMode === "concepts") conceptEdges.forEach((edge) => {
      const sourceRef = edge.sourceRefs[0];
      if (!sourceRef) return;
      addEdge(edge.id, edge.sourceId, `source:${sourceRef}`, edge.sourceRefs, [edge.sourceId, edge.targetId], edge.weight);
    });
    if (canvasMode === "all" || canvasMode === "sources") items.forEach((item) => {
      item.sourceRefs.forEach((sourceRef) => addEdge(
        `${item.kind}:${item.id}:${sourceRef}`,
        `${item.kind}:${item.id}`,
        `source:${sourceRef}`,
        [sourceRef],
        item.conceptRefs,
        0.75
      ));
    });
    return nextEdges.slice(0, 18);
  }, [boardPositions, canvasMode, conceptEdges, coverageHub, focusedConceptRefs, focusedSourceRefs, hasFocus, items, sourceNodes]);

  const toggleFocus = useCallback((next: { key: string; label: string; sourceRefs: string[]; conceptRefs: string[] }) => {
    setFocus((current) => current?.key === next.key ? null : next);
  }, []);

  useEffect(() => {
    if (!projectId) {
      setDefinitions(null);
      setConceptMap(null);
      setCoverageMap(null);
      setClaimMatrix(null);
      setLearningPath(null);
      setComparisonTable(null);
      setSourceTimeline(null);
      setFocus(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      api.getVisualSpecDefinitions(),
      api.getConceptMapVisualSpec(projectId),
      api.getSourceCoverageVisualSpec(projectId),
      api.getClaimEvidenceMatrixVisualSpec(projectId),
      api.getLearningPathVisualSpec(projectId),
      api.getSourceComparisonVisualSpec(projectId),
      api.getSourceTimelineVisualSpec(projectId)
    ]).then(([
      nextDefinitions,
      nextConceptMap,
      nextCoverageMap,
      nextClaimMatrix,
      nextLearningPath,
      nextComparisonTable,
      nextSourceTimeline
    ]) => {
      if (cancelled) return;
      setDefinitions(nextDefinitions);
      setConceptMap(nextConceptMap);
      setCoverageMap(nextCoverageMap);
      setClaimMatrix(nextClaimMatrix);
      setLearningPath(nextLearningPath);
      setComparisonTable(nextComparisonTable);
      setSourceTimeline(nextSourceTimeline);
    }).catch((caught) => {
      if (!cancelled) onError(caught instanceof Error ? caught.message : String(caught));
    });
    return () => {
      cancelled = true;
    };
  }, [projectId, onError]);

  function focusClass(isActive: boolean) {
    if (!hasFocus) return " clickable";
    return isActive ? " active clickable" : " dimmed clickable";
  }

  function hasRelatedSource(sourceRefs: string[]) {
    return sourceRefs.some((sourceRef) => focusedSourceRefs.has(sourceRef));
  }

  return (
    <div className="canvas-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Canvas</span>
          <h1>Spatial Research Board</h1>
          <p>{items.length} linked objects</p>
        </div>
      </div>
      {focus && (
        <div className="canvas-focus-banner">
          <strong>Focused:</strong> {focus.label}
          <span>{focus.sourceRefs.length} source link{focus.sourceRefs.length === 1 ? "" : "s"}</span>
          <span>{focus.conceptRefs.length} concept link{focus.conceptRefs.length === 1 ? "" : "s"}</span>
        </div>
      )}
      <div className="canvas-mode-bar" aria-label="Canvas emphasis filters">
        <SlidersHorizontal size={15} />
        {(["all", "sources", "concepts", "claims", "warnings"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            className={canvasMode === mode ? "active" : ""}
            onClick={() => setCanvasMode(mode)}
          >
            {humanizeToken(mode)}
          </button>
        ))}
      </div>
      <div className="visual-spec-strip">
        <section>
          <div className="section-title"><Workflow size={16} /><span>Visual Spec Registry</span></div>
          <div className="spec-chip-row">
            {(definitions?.visualSpecs ?? []).map((definition) => (
              <span key={definition.visualType} className="spec-chip">
                {definition.label}
                <small>{definition.renderer}</small>
              </span>
            ))}
            {!definitions?.visualSpecs.length && <span className="muted">No visual specs loaded.</span>}
          </div>
        </section>
        <section>
          <div className="section-title"><Target size={16} /><span>Coverage Inputs</span></div>
          <div className="spec-metrics">
            <Metric label="Concepts" value={conceptMap?.data.conceptCount ?? 0} />
            <Metric label="Sources" value={coverageMap?.data.sourceCount ?? 0} />
            <Metric label="Passages" value={coverageMap?.data.passageCount ?? 0} />
            <Metric label="Claims" value={claimMatrix?.data.rows.length ?? 0} />
            <Metric label="Path Steps" value={learningPath?.data.steps.length ?? 0} />
            <Metric label="Timeline Events" value={sourceTimeline?.data.events.length ?? 0} />
          </div>
        </section>
      </div>
      <div className="canvas-board">
        <svg className="canvas-edge-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {boardEdges.map((edge) => (
            <path
              key={edge.id}
              className={`canvas-edge${edge.active ? " is-active" : ""}${edge.dimmed ? " is-dimmed" : ""}`}
              d={edgePath(edge.source, edge.target)}
              strokeWidth={Math.max(0.22, Math.min(0.75, edge.weight * 0.28))}
            />
          ))}
        </svg>
        <section className="canvas-rail left">
          <div className="canvas-rail-header"><ShieldCheck size={15} /><span>Warnings and Gaps</span></div>
          <div className="canvas-rail-list">
            {visibleBoardWarnings.length ? visibleBoardWarnings.map((annotation) => (
              <button
                key={`${annotation.kind}:${annotation.label}:${annotation.detail}`}
                type="button"
                className={`canvas-note-card${annotation.sourceRef ? focusClass(hasRelatedSource([annotation.sourceRef])) : ""}`}
                onClick={() => annotation.sourceRef ? toggleFocus({
                  key: `warning:${annotation.sourceRef}:${annotation.label}`,
                  label: annotation.label,
                  sourceRefs: [annotation.sourceRef],
                  conceptRefs: []
                }) : undefined}
                disabled={!annotation.sourceRef}
              >
                <strong>{annotation.label}</strong>
                <small>{annotation.detail}</small>
              </button>
            )) : <span className="muted">{canvasMode === "warnings" ? "No current warnings." : "Hidden by current emphasis."}</span>}
          </div>
        </section>
        {coverageHub && (
          <button
            type="button"
            className={`canvas-item coverage${focusClass(hasRelatedSource(coverageHub.sourceRefs))}`}
            style={{ left: `${coverageHub.x}%`, top: `${coverageHub.y}%` }}
            onClick={() => toggleFocus({
              key: coverageHub.id,
              label: coverageHub.title,
              sourceRefs: coverageHub.sourceRefs,
              conceptRefs: []
            })}
          >
            <span>coverage</span>
            <strong>{coverageHub.title}</strong>
            <small>{coverageMap?.data.readySourceCount ?? 0} ready of {coverageMap?.data.sourceCount ?? 0} sources</small>
          </button>
        )}
        {visibleConceptNodes.map((node) => (
          <button
            key={node.id}
            type="button"
            className={`canvas-item concept${focusClass(focusedConceptRefs.has(node.id) || hasRelatedSource(node.sourceRefs))}`}
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
            onClick={() => toggleFocus({
              key: node.id,
              label: node.label,
              sourceRefs: node.sourceRefs,
              conceptRefs: [node.id]
            })}
          >
            <span>concept</span>
            <strong>{node.label}</strong>
            <small>{Number(node.metadata.sourceCount ?? 0)} sources</small>
          </button>
        ))}
        {visibleSourceNodes.map((node) => (
          <button
            key={node.id}
            type="button"
            className={`canvas-item source${focusClass(focusedSourceRefs.has(node.sourceRef))}`}
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
            onClick={() => toggleFocus({
              key: `source:${node.sourceRef}`,
              label: node.label,
              sourceRefs: [node.sourceRef],
              conceptRefs: []
            })}
          >
            <span>source</span>
            <strong>{node.label}</strong>
            <small>{String(node.metadata.trustLabel ?? "source")}</small>
          </button>
        ))}
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`canvas-item ${item.kind}${focusClass(hasRelatedSource(item.sourceRefs) || item.conceptRefs.some((conceptRef) => focusedConceptRefs.has(conceptRef)))}`}
            style={{ left: `${item.x}%`, top: `${item.y}%` }}
            onClick={() => toggleFocus({
              key: `${item.kind}:${item.id}`,
              label: item.title,
              sourceRefs: item.sourceRefs,
              conceptRefs: item.conceptRefs
            })}
          >
            <span>{item.kind}</span>
            <strong>{item.title}</strong>
          </button>
        ))}
        <section className="canvas-rail right">
          <div className="canvas-rail-header"><GitBranch size={15} /><span>Concept Links</span></div>
          <div className="canvas-rail-list">
            {conceptEdges.length ? conceptEdges.map((edge) => (
              <button
                key={edge.id}
                type="button"
                className={`canvas-link-row${focusClass(
                  focusedConceptRefs.has(edge.sourceId) ||
                  focusedConceptRefs.has(edge.targetId) ||
                  hasRelatedSource(edge.sourceRefs)
                )}`}
                onClick={() => toggleFocus({
                  key: edge.id,
                  label: `${edge.sourceLabel} -> ${edge.targetLabel}`,
                  sourceRefs: edge.sourceRefs,
                  conceptRefs: [edge.sourceId, edge.targetId]
                })}
              >
                <div>
                  <strong>{edge.sourceLabel}</strong>
                  <small>{edge.targetLabel}</small>
                </div>
                <span>{edge.weight.toFixed(1)}</span>
              </button>
            )) : <span className="muted">No concept links yet.</span>}
          </div>
        </section>
      </div>
      <div className="canvas-detail-grid">
        <section className="canvas-detail-panel">
          <div className="section-title"><Scale size={16} /><span>Claim Evidence Matrix</span></div>
          <div className="matrix-summary-row">
            {(claimMatrix?.data.statusColumns ?? []).map((column) => (
              <span key={column.status} className={`status-pill ${column.status}`}>
                {humanizeToken(column.status)} {column.count}
              </span>
            ))}
            {!claimMatrix?.data.statusColumns.length && <span className="muted">No claims extracted yet.</span>}
          </div>
          <div className="canvas-table compact">
            <div className="canvas-table-head">
              <span>Claim</span>
              <span>Status</span>
              <span>Confidence</span>
              <span>Evidence</span>
            </div>
            {visibleMatrixRows.map((row) => (
              <button
                key={row.claimRef}
                type="button"
                className={`canvas-table-row${focusClass(hasRelatedSource(row.sourceRefs))}`}
                onClick={() => toggleFocus({
                  key: `claim:${row.claimRef}`,
                  label: row.claimText,
                  sourceRefs: row.sourceRefs,
                  conceptRefs: []
                })}
              >
                <strong>{row.claimText}</strong>
                <span>{humanizeToken(row.supportStatus)}</span>
                <span>{Math.round(row.confidence * 100)}%</span>
                <span>{row.evidenceCount}</span>
              </button>
            ))}
            {!visibleMatrixRows.length && <span className="muted canvas-empty-row">{canvasMode === "claims" ? "No claims extracted yet." : "Hidden by current emphasis."}</span>}
          </div>
        </section>
        <section className="canvas-detail-panel">
          <div className="section-title"><Workflow size={16} /><span>Learning Path</span></div>
          <div className="learning-path-list">
            {(canvasMode === "all" || canvasMode === "concepts" ? learningSteps : []).map((step, index) => (
              <button
                key={step.conceptRef}
                type="button"
                className={`learning-path-step${focusClass(focusedConceptRefs.has(step.conceptRef))}`}
                onClick={() => toggleFocus({
                  key: step.conceptRef,
                  label: step.label,
                  sourceRefs: conceptNodes.find((node) => node.id === step.conceptRef)?.sourceRefs ?? [],
                  conceptRefs: [step.conceptRef]
                })}
              >
                <div className="learning-step-index">{step.stepNumber}</div>
                <div>
                  <strong>{step.label}</strong>
                  <small>{step.sourceCount} sources, {step.passageCount} passages</small>
                </div>
                {index < learningSteps.length - 1 && <ArrowRight size={14} className="learning-step-arrow" />}
              </button>
            ))}
            {!(canvasMode === "all" || canvasMode === "concepts" ? learningSteps : []).length && <span className="muted">{canvasMode === "concepts" ? "Learning sequence will appear here once concepts are extracted." : "Hidden by current emphasis."}</span>}
          </div>
        </section>
        <section className="canvas-detail-panel">
          <div className="section-title"><Database size={16} /><span>Source Comparison</span></div>
          <div className="comparison-list">
            {(canvasMode === "all" || canvasMode === "sources" ? comparisonRows : []).map((row) => (
              <button
                key={row.sourceRef}
                type="button"
                className={`comparison-row${focusClass(focusedSourceRefs.has(row.sourceRef))}`}
                onClick={() => toggleFocus({
                  key: `comparison:${row.sourceRef}`,
                  label: row.source,
                  sourceRefs: [row.sourceRef],
                  conceptRefs: []
                })}
              >
                <div>
                  <strong>{row.source}</strong>
                  <small>{row.kind} | {row.trust}</small>
                </div>
                <div className="comparison-meta">
                  <span>{row.passages} passages</span>
                  <span>{row.status}</span>
                </div>
              </button>
            ))}
            {!(canvasMode === "all" || canvasMode === "sources" ? comparisonRows : []).length && <span className="muted">{canvasMode === "sources" ? "No source comparison rows yet." : "Hidden by current emphasis."}</span>}
          </div>
        </section>
        <section className="canvas-detail-panel">
          <div className="section-title"><CalendarRange size={16} /><span>Source Timeline</span></div>
          <div className="timeline-list">
            {(canvasMode === "all" || canvasMode === "sources" ? timelineEvents : []).map((event) => (
              <button
                key={`${event.sourceRef}:${event.date}`}
                type="button"
                className={`timeline-row${focusClass(focusedSourceRefs.has(event.sourceRef))}`}
                onClick={() => toggleFocus({
                  key: `timeline:${event.sourceRef}:${event.date}`,
                  label: event.label,
                  sourceRefs: [event.sourceRef],
                  conceptRefs: []
                })}
              >
                <div className="timeline-date">{formatShortDate(event.date)}</div>
                <div>
                  <strong>{event.label}</strong>
                  <small>{event.trustLabel} | {event.status}</small>
                </div>
              </button>
            ))}
            {!(canvasMode === "all" || canvasMode === "sources" ? timelineEvents : []).length && <span className="muted">{canvasMode === "sources" ? "No timeline events yet." : "Hidden by current emphasis."}</span>}
          </div>
        </section>
      </div>
    </div>
  );
}

function humanizeToken(value: string) {
  return value.replace(/_/g, " ");
}

function semanticCanvasPosition(kind: "coverage" | "source" | "concept" | "document" | "artifact" | "selection", index: number, total: number) {
  const boundedTotal = Math.max(1, total);
  if (kind === "coverage") return { x: 46, y: 9 };
  if (kind === "selection") return { x: 44, y: 31 };

  const lanes: Record<Exclude<typeof kind, "coverage" | "selection">, { x: number[]; yStart: number; yGap: number }> = {
    document: { x: [25, 38], yStart: 15, yGap: 16 },
    source: { x: [38, 52], yStart: 46, yGap: 16 },
    concept: { x: [62, 76], yStart: 14, yGap: 14 },
    artifact: { x: [28, 43, 58], yStart: 74, yGap: 10 }
  };
  const lane = lanes[kind];
  const column = index % lane.x.length;
  const row = Math.floor(index / lane.x.length);
  const compressedGap = boundedTotal > lane.x.length * 2 ? Math.max(8, lane.yGap - 3) : lane.yGap;
  return {
    x: lane.x[column],
    y: Math.min(84, lane.yStart + row * compressedGap)
  };
}

function cardCenter(x: number, y: number) {
  return {
    x: Math.min(92, x + 9),
    y: Math.min(92, y + 7)
  };
}

function edgePath(source: { x: number; y: number }, target: { x: number; y: number }) {
  const midX = (source.x + target.x) / 2;
  const bend = Math.max(4, Math.min(12, Math.abs(target.y - source.y) * 0.25));
  return `M ${source.x} ${source.y} C ${midX} ${source.y + bend}, ${midX} ${target.y - bend}, ${target.x} ${target.y}`;
}

function formatShortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(date);
}

function SettingsSurface({
  project,
  onProjectUpdate,
  onProjectDelete,
  onProjectImport,
  onPluginInstalled,
  onError
}: {
  project: Project | null;
  onProjectUpdate: (payload: { name?: string; description?: string | null; defaultDepth?: DepthMode; autonomyLevel?: AutonomyLevel }) => void | Promise<void>;
  onProjectDelete: () => void | Promise<void>;
  onProjectImport: (bundle: ProjectBundle) => void | Promise<void>;
  onPluginInstalled: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [projectName, setProjectName] = useState(project?.name ?? "");
  const [projectDescription, setProjectDescription] = useState(project?.description ?? "");
  const [projectDepth, setProjectDepth] = useState<DepthMode>(project?.defaultDepth ?? "student");
  const [projectAutonomy, setProjectAutonomy] = useState<AutonomyLevel>(project?.autonomyLevel ?? "guided");
  const [name, setName] = useState("Local Research Plugin");
  const [version, setVersion] = useState("0.1.0");
  const [permissions, setPermissions] = useState("read:project, write:artifacts");
  const [capabilities, setCapabilities] = useState("workflow.step, output.builder");
  const [providers, setProviders] = useState<ProviderStatus | null>(null);

  useEffect(() => {
    api.providerStatus().then(setProviders).catch(() => setProviders(null));
  }, []);

  useEffect(() => {
    setProjectName(project?.name ?? "");
    setProjectDescription(project?.description ?? "");
    setProjectDepth(project?.defaultDepth ?? "student");
    setProjectAutonomy(project?.autonomyLevel ?? "guided");
  }, [project?.autonomyLevel, project?.defaultDepth, project?.description, project?.name]);

  async function saveProject() {
    const cleanName = projectName.replace(/\s+/g, " ").trim();
    if (cleanName.length < 2) {
      onError("Project name must be at least 2 characters");
      return;
    }
    await onProjectUpdate({
      name: cleanName,
      description: projectDescription.trim() || null,
      defaultDepth: projectDepth,
      autonomyLevel: projectAutonomy
    });
  }

  async function importBundleFile(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as ProjectBundle;
      await onProjectImport(parsed);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  async function install() {
    try {
      await api.installPlugin({
        name,
        version,
        permissions: permissions.split(",").map((item) => item.trim()).filter(Boolean),
        capabilities: capabilities.split(",").map((item) => item.trim()).filter(Boolean)
      });
      await onPluginInstalled();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return (
    <div className="settings-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Settings</span>
          <h1>{project?.name || "Project"}</h1>
          <p>Provider registry, autonomy, plugins, storage, and sync foundations</p>
        </div>
      </div>
      <div className="settings-grid">
        <section>
          <div className="section-title"><SlidersHorizontal size={16} /><span>Project Profile</span></div>
          <label className="settings-field">
            <span>Name</span>
            <input value={projectName} onChange={(event) => setProjectName(event.target.value)} />
          </label>
          <label className="settings-field">
            <span>Description</span>
            <textarea value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} />
          </label>
          <div className="settings-two-col">
            <label className="settings-field">
              <span>Default explanation</span>
              <select value={projectDepth} onChange={(event) => setProjectDepth(event.target.value as DepthMode)}>
                {depthModes.map((mode) => <option key={mode.id} value={mode.id}>{mode.label}</option>)}
              </select>
            </label>
            <label className="settings-field">
              <span>Autonomy</span>
              <select value={projectAutonomy} onChange={(event) => setProjectAutonomy(event.target.value as AutonomyLevel)}>
                {autonomyModes.map((mode) => <option key={mode.id} value={mode.id}>{mode.label}</option>)}
              </select>
            </label>
          </div>
          <div className="settings-actions">
            <button className="primary-button" onClick={() => void saveProject()}><CheckSquare size={16} /> Save</button>
            <button className="secondary-button" onClick={() => importInputRef.current?.click()}><Upload size={16} /> Import</button>
            <button className="danger-button" onClick={() => void onProjectDelete()}><Trash2 size={16} /> Delete</button>
          </div>
          <input
            ref={importInputRef}
            className="visually-hidden"
            type="file"
            accept="application/json,.json"
            onChange={(event) => void importBundleFile(event.target.files?.[0])}
          />
        </section>
        <section>
          <div className="section-title"><Brain size={16} /><span>Autonomy Modes</span></div>
          <div className="mode-row vertical">
            {autonomyModes.map((mode) => (
              <button key={mode.id} className={projectAutonomy === mode.id ? "mode-card active" : "mode-card"} onClick={() => setProjectAutonomy(mode.id)}>
                <strong>{mode.label}</strong>
                <span>{mode.detail}</span>
              </button>
            ))}
          </div>
        </section>
        <section>
          <div className="section-title"><Plug size={16} /><span>Plugin Manifest</span></div>
          <input value={name} onChange={(event) => setName(event.target.value)} />
          <input value={version} onChange={(event) => setVersion(event.target.value)} />
          <input value={permissions} onChange={(event) => setPermissions(event.target.value)} />
          <input value={capabilities} onChange={(event) => setCapabilities(event.target.value)} />
          <button className="primary-button" onClick={() => void install()}><Plug size={16} /> Install</button>
        </section>
        <section>
          <div className="section-title"><Workflow size={16} /><span>Provider Registry</span></div>
          <ProviderRow name="Gemini" capability="explain, chat, reports, scripts" env="GEMINI_API_KEY" configured={providers?.gemini.configured} />
          <ProviderRow name="OpenAI-compatible" capability="draft, rerank" env="OPENAI_API_KEY" configured={false} />
          <ProviderRow name="Tavily" capability="source discovery" env="TAVILY_API_KEY" configured={providers?.tavily.configured} />
          <ProviderRow name="ElevenLabs" capability={`audio overview podcast${providers?.elevenLabs.model ? ` · ${providers.elevenLabs.model}` : ""}`} env="ELEVENLABS_API_KEY" configured={providers?.elevenLabs.configured} />
          <ProviderRow name="Local fallback" capability="deterministic MVP" env="built-in" configured={true} />
        </section>
      </div>
    </div>
  );
}

function ProviderRow({ name, capability, env, configured }: { name: string; capability: string; env: string; configured?: boolean }) {
  return (
    <div className="provider-row">
      <strong>{name}</strong>
      <span>{capability}</span>
      <code>{env}</code>
      <small className={configured ? "provider-status ok" : "provider-status"}>{configured ? "configured" : "not configured"}</small>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="metric">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function MarkdownLite({ content }: { content: string }) {
  return <div className="markdown-lite" dangerouslySetInnerHTML={{ __html: markdownToHtml(content) }} />;
}

function downloadBlob(filename: string, mimeType: string, content: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

interface ObsidianDirectoryHandle {
  getDirectoryHandle: (name: string, options: { create: boolean }) => Promise<ObsidianDirectoryHandle>;
  getFileHandle: (name: string, options: { create: boolean }) => Promise<{
    createWritable: () => Promise<{
      write: (content: string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

async function writeVaultFiles(root: ObsidianDirectoryHandle, files: Array<{ path: string; content: string }>) {
  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    const filename = parts.pop();
    if (!filename) continue;
    let directory = root;
    for (const part of parts) {
      directory = await directory.getDirectoryHandle(part, { create: true });
    }
    const handle = await directory.getFileHandle(filename, { create: true });
    const writable = await handle.createWritable();
    await writable.write(file.content);
    await writable.close();
  }
}

function safeDownloadName(value: string) {
  return value.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "research-command-center";
}

function markdownToHtml(markdown: string) {
  const blocks = markdown.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return blocks.map((block) => {
    if (block.startsWith("# ")) return `<h1>${escapeHtml(block.slice(2))}</h1>`;
    if (block.startsWith("## ")) return `<h2>${escapeHtml(block.slice(3))}</h2>`;
    if (block.startsWith("> ")) return `<blockquote>${escapeHtml(block.slice(2))}</blockquote>`;
    if (block.includes("\n- ")) {
      const items = block.split(/\n/).filter((line) => line.startsWith("- ")).map((line) => `<li>${escapeHtml(line.slice(2))}</li>`).join("");
      return `<ul>${items}</ul>`;
    }
    return `<p>${escapeHtml(block).replace(/\n/g, "<br />")}</p>`;
  }).join("");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripHtml(value: string) {
  return value.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

function parseJsonish(value: unknown) {
  if (!value) return {};
  if (typeof value === "object") return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

function normalizeRun(bundle: AgentRunBundle) {
  const run = bundle.run as {
    id: string;
    goal: string;
    status: string;
    autonomyLevel?: AutonomyLevel;
    autonomy_level?: AutonomyLevel;
  };
  return {
    id: run.id,
    goal: run.goal,
    status: run.status,
    autonomyLevel: run.autonomyLevel || run.autonomy_level || "guided"
  };
}

function normalizeStep(step: RawAgentStep | { id: string; role: string; status: string; outputJson?: Record<string, unknown> }) {
  const raw = step as RawAgentStep;
  return {
    id: raw.id,
    role: raw.role,
    status: raw.status,
    output: raw.outputJson || parseJsonish(raw.output_json)
  };
}

export default App;

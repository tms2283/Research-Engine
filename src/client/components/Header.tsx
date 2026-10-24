import { useEffect, useRef, useState } from "react";
import { BookOpen, Bot, Columns3, Database, FileOutput, GraduationCap, Highlighter, Lightbulb, MousePointer2, Network, Plus, Scale, Settings, Sparkles, StickyNote, Search, FlaskConical, ChevronDown } from "lucide-react";
import { Project } from "../../shared/types";
import { formatProjectLabel, formatProjectPickerLabel, isPopInboxProject } from "../utils/projectLabels";

export type Surface = "concierge" | "notebook" | "search" | "reader" | "graph" | "outputs" | "insights" | "agents" | "auto-research" | "evidence" | "learning" | "canvas" | "settings";

export const surfaces: Array<{ id: Surface; label: string; Icon: typeof BookOpen }> = [
  { id: "concierge", label: "Concierge", Icon: Sparkles },
  { id: "notebook", label: "Notebook", Icon: Database },
  { id: "search", label: "Search", Icon: Search },
  { id: "auto-research", label: "Auto Research", Icon: FlaskConical },
  { id: "insights", label: "Insights", Icon: Lightbulb },
  { id: "reader", label: "Reader", Icon: BookOpen },
  { id: "graph", label: "Graph", Icon: Network },
  { id: "outputs", label: "Outputs", Icon: FileOutput },
  { id: "evidence", label: "Evidence", Icon: Scale },
  { id: "agents", label: "Agents", Icon: Bot },
  { id: "learning", label: "Learning", Icon: GraduationCap },
  { id: "canvas", label: "Canvas", Icon: Columns3 },
  { id: "settings", label: "Settings", Icon: Settings }
];

const PRIMARY_SURFACE_IDS: Surface[] = [
  "concierge",
  "notebook",
  "search",
  "auto-research",
  "insights"
];

interface HeaderProps {
  projects: Project[];
  activeProjectId: string;
  hasActiveProject: boolean;
  showMarkupTools: boolean;
  surface: Surface;
  onSurface: (surface: Surface) => void;
  onUniversalMarkup: (type: "note" | "highlight" | "markup") => void | Promise<void>;
  onCreateProject: (name: string) => void | Promise<void>;
  onProject: (projectId: string) => void | Promise<void>;
  onShowAllProjects?: () => void;
}

export function Header({
  projects,
  activeProjectId,
  hasActiveProject,
  showMarkupTools,
  surface,
  onSurface,
  onUniversalMarkup,
  onCreateProject,
  onProject,
  onShowAllProjects
}: HeaderProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const primarySurfaces = surfaces.filter(({ id }) => PRIMARY_SURFACE_IDS.includes(id));
  const settingsSurface = surfaces.find(({ id }) => id === "settings");
  const moreSurfaces = surfaces.filter(({ id }) => !PRIMARY_SURFACE_IDS.includes(id) && id !== "settings");
  const secondaryActive = moreSurfaces.some(({ id }) => id === surface);
  const activeProject = projects.find((project) => project.id === activeProjectId);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!moreMenuRef.current?.contains(event.target as Node)) {
        setShowMoreMenu(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setShowMoreMenu(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  async function submitProject() {
    if (!projectName.trim()) return;
    await onCreateProject(projectName.trim());
    setProjectName("");
    setShowCreate(false);
  }

  function renderSurfaceButton({ id, label, Icon }: { id: Surface; label: string; Icon: typeof BookOpen }) {
    return (
      <button
        key={id}
        type="button"
        className={surface === id ? "active" : ""}
        onClick={() => onSurface(id)}
        title={hasActiveProject ? label : `${label} — select a project first`}
        aria-current={surface === id ? "page" : undefined}
        aria-disabled={!hasActiveProject}
        disabled={!hasActiveProject}
      >
        <Icon size={16} />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <header className={`topbar${showMarkupTools ? " has-markup-tools" : ""}`}>
      <div className="brand-lockup">
        <div className="brand-mark"><Sparkles size={18} /></div>
        <div>
          <strong>Research Workbench 2.0</strong>
          <span>Local-first research projects</span>
        </div>
      </div>
      <nav className={`surface-tabs${hasActiveProject ? "" : " surface-tabs-gated"}`} aria-label="Workbench sections">
        {primarySurfaces.map(renderSurfaceButton)}
        <div className="surface-more-menu" ref={moreMenuRef}>
          <button
            type="button"
            className={secondaryActive ? "active surface-more-trigger" : "surface-more-trigger"}
            aria-expanded={showMoreMenu}
            aria-haspopup="menu"
            disabled={!hasActiveProject}
            onClick={() => setShowMoreMenu((open) => !open)}
          >
            <ChevronDown size={16} />
            <span>More</span>
          </button>
          {showMoreMenu && hasActiveProject && (
            <div className="surface-more-dropdown" role="menu">
              {moreSurfaces.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="menuitem"
                  className={surface === id ? "active" : ""}
                  onClick={() => {
                    onSurface(id);
                    setShowMoreMenu(false);
                  }}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>
      {showMarkupTools && (
      <div className="global-markup-bar" aria-label="Reader markup tools">
        <button aria-label="Attach note in Reader" title="Attach note to current passage" onClick={() => void onUniversalMarkup("note")}><StickyNote size={15} /></button>
        <button aria-label="Highlight selection in Reader" title="Highlight selected text in Reader" onClick={() => void onUniversalMarkup("highlight")}><Highlighter size={15} /></button>
        <button aria-label="Create markup in Reader" title="Create markup on current passage" onClick={() => void onUniversalMarkup("markup")}><MousePointer2 size={15} /></button>
      </div>
      )}
      <div className="project-tools">
        {settingsSurface && (
          <button
            type="button"
            className={surface === "settings" ? "active settings-button" : "settings-button"}
            onClick={() => onSurface("settings")}
            title={hasActiveProject ? "Settings" : "Settings — select a project first"}
            aria-current={surface === "settings" ? "page" : undefined}
            disabled={!hasActiveProject}
          >
            <Settings size={16} />
            <span>Settings</span>
          </button>
        )}
        {hasActiveProject && onShowAllProjects && (
          <button type="button" className="secondary-button all-projects-button" onClick={onShowAllProjects}>
            All projects
          </button>
        )}
        {showCreate ? (
          <div className="project-create">
            <input
              value={projectName}
              autoFocus
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="New project"
              aria-label="New project name"
              onKeyDown={(event) => {
                if (event.key === "Enter") void submitProject();
                if (event.key === "Escape") setShowCreate(false);
              }}
            />
            <button onClick={() => void submitProject()} title="Save new project" aria-label="Save new project" disabled={!projectName.trim()}>
              <Plus size={15} />
            </button>
          </div>
        ) : (
          <button className="new-project-button labeled" onClick={() => setShowCreate(true)} title="New project" aria-label="New project">
            <Plus size={15} />
            <span>New project</span>
          </button>
        )}
        <select
          className={`project-picker${isPopInboxProject(activeProject) ? " project-picker-pop" : ""}`}
          value={activeProjectId}
          onChange={(event) => void onProject(event.target.value)}
          aria-label="Active project"
          title={activeProject ? formatProjectLabel(activeProject) : "Active project"}
          disabled={!projects.length}
        >
          {!activeProjectId && <option value="">Select a project…</option>}
          {[...projects]
            .sort((a, b) => Number(isPopInboxProject(b)) - Number(isPopInboxProject(a)))
            .map((project) => (
              <option key={project.id} value={project.id}>{formatProjectPickerLabel(project)}</option>
            ))}
        </select>
      </div>
    </header>
  );
}

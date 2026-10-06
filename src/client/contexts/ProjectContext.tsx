import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../api";
import { Project, ProjectSnapshot, ProjectBundle } from "../../shared/types";
import { useApp } from "./AppContext";
import { maybeAutoLinkDemoConstellation } from "../utils/demoConstellation";
import { resolveInitialProjectId } from "../utils/projectLabels";

interface ProjectContextValue {
  projects: Project[];
  projectsLoaded: boolean;
  activeProjectId: string;
  project: Project | null;
  snapshot: ProjectSnapshot | null;
  refreshProject: () => Promise<void>;
  loadProjectById: (id: string) => Promise<void>;
  createProject: (name: string) => Promise<void>;
  updateActiveProject: (payload: Partial<Project> & { archived?: boolean }) => Promise<void>;
  deleteActiveProject: () => Promise<void>;
  importProjectBundle: (bundle: ProjectBundle) => Promise<void>;
}

const ProjectContext = createContext<ProjectContextValue | undefined>(undefined);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { setError, setMessage, clearToasts } = useApp();
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [snapshot, setSnapshot] = useState<ProjectSnapshot | null>(null);

  const refreshProjectList = useCallback(async () => {
    try {
      const data = await api.listProjects();
      setProjects(data.projects);
      return data.projects;
    } catch (error) {
      console.error("Failed to list projects:", error);
      return [];
    } finally {
      setProjectsLoaded(true);
    }
  }, []);

  const loadProjectById = useCallback(async (id: string) => {
    if (!id) return;
    clearToasts();
    try {
      const data = await api.getProject(id);
      setSnapshot(data);
      setActiveProjectId(id);
      localStorage.setItem("rcc_active_project_id", id);
      if (!localStorage.getItem("rcc_demo_constellation_linked")) {
        const projectList = await refreshProjectList();
        const linked = maybeAutoLinkDemoConstellation(projectList, id);
        if (linked.applied) {
          setMessage(`Graph constellation linked with ${linked.partnerName} — open Graph to explore bridges`);
        }
      }
    } catch (caught) {
      setError(`Failed to load project: ${caught instanceof Error ? caught.message : String(caught)}`);
    }
  }, [clearToasts, refreshProjectList, setError, setMessage]);

  const refreshProject = useCallback(async () => {
    if (activeProjectId) {
      await loadProjectById(activeProjectId);
    }
    await refreshProjectList();
  }, [activeProjectId, loadProjectById, refreshProjectList]);

  const createProject = useCallback(async (name: string) => {
    if (!name?.trim()) {
      setError("Project name is required");
      return;
    }
    try {
      const result = await api.createProject({
        name: name.trim(),
        defaultDepth: "student",
        autonomyLevel: "guided",
        egressMode: "local_only"
      });
      await refreshProjectList();
      await loadProjectById(result.project.id);
      try {
        const constellation = await api.suggestConstellationProjects(result.project.id);
        if (constellation.suggestions.length > 0) {
          sessionStorage.setItem("constellationSuggest", JSON.stringify({
            projectId: result.project.id,
            suggestions: constellation.suggestions
          }));
          const bridged = constellation.suggestions.filter((item) => item.bridgeCount > 0).length;
          setMessage(
            bridged > 0
              ? `Project created — ${bridged} constellation match(es) available in Graph`
              : `Project created — link other projects in Graph constellation view`
          );
        } else {
          setMessage(`Project "${result.project.name}" created`);
        }
      } catch {
        setMessage(`Project "${result.project.name}" created`);
      }
    } catch (caught) {
      setError(`Failed to create project: ${caught instanceof Error ? caught.message : String(caught)}`);
    }
  }, [refreshProjectList, loadProjectById, setError, setMessage]);

  const updateActiveProject = useCallback(async (payload: Partial<Project> & { archived?: boolean }) => {
    if (!activeProjectId) return;
    try {
      await api.updateProject(activeProjectId, payload);
      await refreshProject();
      setMessage("Project settings updated");
    } catch (caught) {
      setError(`Failed to update project: ${caught instanceof Error ? caught.message : String(caught)}`);
    }
  }, [activeProjectId, refreshProject, setError, setMessage]);

  const deleteActiveProject = useCallback(async () => {
    if (!activeProjectId) return;
    try {
      await api.deleteProject(activeProjectId);
      setActiveProjectId("");
      setSnapshot(null);
      localStorage.removeItem("rcc_active_project_id");
      await refreshProjectList();
      setMessage("Project deleted");
    } catch (caught) {
      setError(`Failed to delete project: ${caught instanceof Error ? caught.message : String(caught)}`);
    }
  }, [activeProjectId, refreshProjectList, setError, setMessage]);

  const importProjectBundle = useCallback(async (bundle: ProjectBundle) => {
    try {
      const result = await api.importProject(bundle);
      await refreshProjectList();
      await loadProjectById(result.project.id);
      setMessage("Project bundle imported");
    } catch (caught) {
      setError(`Failed to import project: ${caught instanceof Error ? caught.message : String(caught)}`);
    }
  }, [refreshProjectList, loadProjectById, setError, setMessage]);

  useEffect(() => {
    const saved = localStorage.getItem("rcc_active_project_id");
    const queryProjectId = new URLSearchParams(window.location.search).get("project");
    void refreshProjectList().then((list) => {
      const initial = resolveInitialProjectId(list, {
        queryProjectId,
        savedProjectId: saved
      });
      if (initial) void loadProjectById(initial);
    });
  }, []);

  return (
    <ProjectContext.Provider value={{
      projects,
      projectsLoaded,
      activeProjectId,
      project: snapshot?.project ?? null,
      snapshot,
      refreshProject,
      loadProjectById,
      createProject,
      updateActiveProject,
      deleteActiveProject,
      importProjectBundle
    }}>
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  const context = useContext(ProjectContext);
  if (!context) throw new Error("useProject must be used within a ProjectProvider");
  return context;
}

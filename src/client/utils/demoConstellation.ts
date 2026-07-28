import type { Project } from "../../shared/types";

const DEMO_NAME_PREFIX = "Demo:";
const LINKED_KEY = "rcc_demo_constellation_linked";
const AUTO_LINK_KEY = "constellationAutoLink";
const SUGGEST_KEY = "constellationSuggest";

export function isDemoProject(project: Pick<Project, "name">) {
  return project.name.startsWith(DEMO_NAME_PREFIX);
}

export function maybeAutoLinkDemoConstellation(
  projects: Project[],
  activeProjectId: string
): { applied: boolean; partnerName?: string } {
  if (!activeProjectId || localStorage.getItem(LINKED_KEY)) {
    return { applied: false };
  }

  const demoProjects = projects.filter(isDemoProject);
  const userProjects = projects.filter((project) => !isDemoProject(project));
  if (demoProjects.length !== 1 || userProjects.length !== 1 || projects.length !== 2) {
    return { applied: false };
  }

  const demoProject = demoProjects[0];
  const userProject = userProjects[0];
  const partner = activeProjectId === demoProject.id ? userProject : demoProject;
  if (partner.id === activeProjectId) {
    return { applied: false };
  }

  localStorage.setItem(LINKED_KEY, "1");
  sessionStorage.setItem(AUTO_LINK_KEY, JSON.stringify({
    projectId: activeProjectId,
    partnerIds: [partner.id]
  }));
  sessionStorage.setItem(SUGGEST_KEY, JSON.stringify({
    projectId: activeProjectId,
    suggestions: [{
      projectId: partner.id,
      name: partner.name,
      bridgeCount: 0,
      reason: "Auto-linked demo + your project"
    }]
  }));

  return { applied: true, partnerName: partner.name };
}

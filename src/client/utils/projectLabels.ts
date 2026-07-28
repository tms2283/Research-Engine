import type { Project } from "../../shared/types";

export function formatProjectLabel(project: Project): string {
  const date = new Date(project.createdAt).toLocaleDateString();
  if (project.archivedAt) return `${project.name} · ${date} [archived]`;
  return `${project.name} · ${date}`;
}

/** Welcome grid: one card per project name (latest wins) to avoid duplicate-name walls. */
export function dedupeProjectsForWelcome(projects: Project[]): Project[] {
  const latestByName = new Map<string, Project>();
  for (const project of projects) {
    if (project.archivedAt) continue;
    const existing = latestByName.get(project.name);
    if (!existing || new Date(project.createdAt) > new Date(existing.createdAt)) {
      latestByName.set(project.name, project);
    }
  }
  return [...latestByName.values()].sort(
    (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  );
}

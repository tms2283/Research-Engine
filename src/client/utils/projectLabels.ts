import type { Project } from "../../shared/types";

export const POP_INBOX_NAME = "POP Inbox";

export function isPopInboxProject(project: Pick<Project, "name"> | null | undefined): boolean {
  return project?.name === POP_INBOX_NAME;
}

export function formatProjectLabel(project: Project): string {
  const date = new Date(project.createdAt).toLocaleDateString();
  const name = isPopInboxProject(project) ? `POP Inbox · captures` : project.name;
  if (project.archivedAt) return `${name} · ${date} [archived]`;
  return `${name} · ${date}`;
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
  return [...latestByName.values()].sort((left, right) => {
    if (isPopInboxProject(left) !== isPopInboxProject(right)) {
      return isPopInboxProject(left) ? -1 : 1;
    }
    return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
  });
}

/** Prefer `?project=` deep link, then saved id, then POP Inbox when present. */
export function resolveInitialProjectId(
  projects: Project[],
  opts?: { queryProjectId?: string | null; savedProjectId?: string | null }
): string | null {
  const queryId = opts?.queryProjectId?.trim();
  if (queryId && projects.some((p) => p.id === queryId && !p.archivedAt)) return queryId;
  const saved = opts?.savedProjectId?.trim();
  if (saved && projects.some((p) => p.id === saved && !p.archivedAt)) return saved;
  const inbox = projects.find((p) => isPopInboxProject(p) && !p.archivedAt);
  return inbox?.id ?? null;
}

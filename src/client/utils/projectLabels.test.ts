import { describe, expect, it } from "vitest";
import { dedupeProjectsForWelcome, formatProjectLabel } from "./projectLabels";
import type { Project } from "../../shared/types";

function project(id: string, name: string, createdAt: string): Project {
  return {
    id,
    workspaceId: "ws_test",
    name,
    description: null,
    defaultDepth: "student",
    autonomyLevel: "guided",
    egressMode: "local_only",
    archivedAt: null,
    createdAt,
    updatedAt: createdAt
  };
}

describe("projectLabels", () => {
  it("formats project labels with created date", () => {
    const label = formatProjectLabel(project("prj_a", "Demo: Research Starter Kit", "2026-07-06T12:00:00.000Z"));
    expect(label).toContain("Demo: Research Starter Kit");
    expect(label).toContain("·");
  });

  it("dedupes welcome list to latest project per name", () => {
    const list = dedupeProjectsForWelcome([
      project("prj_old", "Demo: Research Starter Kit", "2026-07-01T12:00:00.000Z"),
      project("prj_new", "Demo: Research Starter Kit", "2026-07-06T12:00:00.000Z"),
      project("prj_user", "My Topic", "2026-07-05T12:00:00.000Z")
    ]);
    expect(list).toHaveLength(2);
    expect(list.find((item) => item.name === "Demo: Research Starter Kit")?.id).toBe("prj_new");
  });
});

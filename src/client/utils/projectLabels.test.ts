import { describe, expect, it } from "vitest";
import {
  dedupeProjectsForWelcome,
  formatProjectLabel,
  formatProjectPickerLabel,
  resolveInitialProjectId
} from "./projectLabels";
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

  it("keeps both ends of a long project name in the menu", () => {
    const base = "Brown sugar flavored Oreos market research sample notes";
    const original = formatProjectPickerLabel(project("prj_a", base, "2026-10-15T00:00:00.000Z"));
    const repeat = formatProjectPickerLabel(project("prj_b", `${base} (repeat)`, "2026-10-15T01:00:00.000Z"));
    expect(original).not.toBe(repeat);
    expect(repeat).toContain("(repeat)");
    expect(original.length).toBeLessThanOrEqual(64);
    expect(repeat.length).toBeLessThanOrEqual(64);
    expect(original.slice(0, 24)).not.toBe(repeat.slice(0, 24));
  });

  it("labels POP Inbox as capture inbox", () => {
    const label = formatProjectLabel(project("prj_pop", "POP Inbox", "2026-08-02T12:00:00.000Z"));
    expect(label).toContain("POP Inbox · captures");
  });

  it("dedupes welcome list to latest project per name and pins POP Inbox first", () => {
    const list = dedupeProjectsForWelcome([
      project("prj_old", "Demo: Research Starter Kit", "2026-07-01T12:00:00.000Z"),
      project("prj_new", "Demo: Research Starter Kit", "2026-07-06T12:00:00.000Z"),
      project("prj_user", "My Topic", "2026-07-05T12:00:00.000Z"),
      project("prj_pop", "POP Inbox", "2026-07-02T12:00:00.000Z")
    ]);
    expect(list).toHaveLength(3);
    expect(list[0]?.name).toBe("POP Inbox");
    expect(list.find((item) => item.name === "Demo: Research Starter Kit")?.id).toBe("prj_new");
  });

  it("resolves deep-link project id before saved or inbox", () => {
    const projects = [
      project("prj_pop", "POP Inbox", "2026-08-01T00:00:00.000Z"),
      project("prj_a", "Alpha", "2026-08-01T00:00:00.000Z")
    ];
    expect(resolveInitialProjectId(projects, { queryProjectId: "prj_a", savedProjectId: "prj_pop" })).toBe("prj_a");
    expect(resolveInitialProjectId(projects, { savedProjectId: "prj_a" })).toBe("prj_a");
    expect(resolveInitialProjectId(projects, {})).toBe("prj_pop");
  });
});

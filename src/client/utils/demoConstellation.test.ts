import { describe, expect, it, beforeEach, vi } from "vitest";
import { maybeAutoLinkDemoConstellation } from "./demoConstellation";
import type { Project } from "../../shared/types";

function project(id: string, name: string): Project {
  return {
    id,
    workspaceId: "ws_test",
    name,
    description: null,
    defaultDepth: "student",
    autonomyLevel: "guided",
    egressMode: "allow_configured_providers",
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
}

function mockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => { store.clear(); }
  };
}

describe("maybeAutoLinkDemoConstellation", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", mockStorage());
    vi.stubGlobal("sessionStorage", mockStorage());
  });

  it("links demo and single user project once", () => {
    const projects = [
      project("prj_demo", "Demo: Research Starter Kit"),
      project("prj_user", "My Thesis")
    ];
    const result = maybeAutoLinkDemoConstellation(projects, "prj_user");
    expect(result.applied).toBe(true);
    expect(sessionStorage.getItem("constellationAutoLink")).toContain("prj_demo");
    expect(maybeAutoLinkDemoConstellation(projects, "prj_demo").applied).toBe(false);
  });

  it("skips when more than two projects exist", () => {
    const projects = [
      project("prj_demo", "Demo: Research Starter Kit"),
      project("prj_user", "My Thesis"),
      project("prj_other", "Side Project")
    ];
    expect(maybeAutoLinkDemoConstellation(projects, "prj_user").applied).toBe(false);
  });
});

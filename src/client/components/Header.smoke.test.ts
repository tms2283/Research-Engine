import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { Header, Surface } from "./Header";

describe("Header smoke", () => {
  it("renders brand, surface tabs, and project picker", () => {
    const html = renderToStaticMarkup(
      React.createElement(Header, {
        projects: [
          {
            id: "prj_1",
            workspaceId: "ws_1",
            name: "Project One",
            description: null,
            defaultDepth: "student",
            autonomyLevel: "guided",
            egressMode: "allow_configured_providers",
            archivedAt: null,
            createdAt: "2026-05-12T00:00:00.000Z",
            updatedAt: "2026-05-12T00:00:00.000Z"
          }
        ],
        activeProjectId: "prj_1",
        hasActiveProject: true,
        showMarkupTools: false,
        surface: "notebook" as Surface,
        onSurface: vi.fn(),
        onUniversalMarkup: vi.fn(),
        onCreateProject: vi.fn(),
        onProject: vi.fn(),
        onShowAllProjects: vi.fn()
      })
    );

    expect(html).toContain("Research Workbench 2.0");
    expect(html).toContain("Notebook");
    expect(html).toContain("Auto Research");
    expect(html).toContain("Insights");
    expect(html).toContain("More");
    expect(html).toContain("Settings");
    expect(html).toContain("All projects");
    expect(html).toContain("Project One ·");
  });
});

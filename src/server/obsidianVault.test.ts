import { describe, expect, it } from "vitest";
import { buildObsidianVault } from "./hub/vaultBuilder";
import type { Passage, Project, SelectionRecord, Source } from "../shared/types";

describe("obsidian vault export", () => {
  it("builds project, source, and note markdown files with backlinks and frontmatter", async () => {
    const project: Project = {
      id: "prj_vault",
      workspaceId: "ws_1",
      name: "Difficult Topic",
      description: "A project for visual explanations.",
      defaultDepth: "student",
      autonomyLevel: "guided",
      egressMode: "allow_configured_providers",
      archivedAt: null,
      createdAt: "2026-05-05T18:00:00.000Z",
      updatedAt: "2026-05-05T18:00:00.000Z"
    };
    const source: Source = {
      id: "src_vault",
      projectId: project.id,
      kind: "text",
      title: "Evidence Mapping",
      uri: "https://example.test/evidence",
      hash: "h_vault",
      trustLabel: "primary_source",
      status: "ready",
      summary: "Evidence maps help organize support and gaps.",
      metadata: { citationHandle: "S1" },
      canonicalUrl: null,
  createdAt: project.createdAt,
      updatedAt: project.updatedAt
    };
    const passage: Passage = {
      id: "pas_vault",
      projectId: project.id,
      sourceId: source.id,
      documentId: "doc_vault",
      sectionId: null,
      ordinal: 0,
      heading: "Overview",
      content: "Evidence mapping keeps source claims, gaps, and explanations visually inspectable.",
      charStart: 0,
      charEnd: 78,
      tokenEstimate: 14
    };
    const selection: SelectionRecord = {
      id: "sel_vault",
      projectId: project.id,
      sourceId: source.id,
      documentId: "doc_vault",
      passageId: passage.id,
      selectedText: "Evidence mapping keeps source claims visible.",
      contextBefore: "",
      contextAfter: "",
      charStart: 0,
      charEnd: 45,
      pageNumber: null,
      anchorJson: {},
      createdAt: project.createdAt,
      updatedAt: project.updatedAt
    };

    const vault = await buildObsidianVault({
      project,
      sources: [source],
      passages: [passage],
      selections: [selection],
      notes: [{
        id: "note_vault",
        projectId: project.id,
        selectionId: selection.id,
        title: "Obsidian Note",
        content: "This note has a [[Evidence Mapping]] link.",
        body: "This note has a [[Evidence Mapping]] link.",
        format: "markdown",
        metadataJson: {},
        createdAt: project.createdAt,
        updatedAt: project.updatedAt
      }]
    });

    expect(vault.vaultVersion).toBe(1);
    expect(vault.files.map((file) => file.path)).toEqual([
      "README.md",
      "Sources/Evidence Mapping.md",
      "Notes/Obsidian Note.md"
    ]);

    const projectMd = vault.files.find((f) => f.path === "README.md")?.content || "";
    expect(projectMd).toContain("# Difficult Topic");
    expect(projectMd).toContain("[[Sources/Evidence Mapping|Evidence Mapping]]");
    expect(projectMd).toContain("[[Notes/Obsidian Note|Obsidian Note]]");

    const sourceMd = vault.files.find((f) => f.path === "Sources/Evidence Mapping.md")?.content || "";
    expect(sourceMd).toContain("# Evidence Mapping");
    expect(sourceMd).toContain("Evidence mapping keeps source claims, gaps, and explanations visually inspectable.");

    const noteMd = vault.files.find((f) => f.path === "Notes/Obsidian Note.md")?.content || "";
    expect(noteMd).toContain("# Obsidian Note");
    expect(noteMd).toContain("[[Evidence Mapping]]");
  });
});

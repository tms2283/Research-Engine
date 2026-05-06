import { describe, expect, it } from "vitest";
import { buildObsidianVault } from "./obsidianVault";
import type { Passage, Project, SelectionRecord, Source } from "../shared/types";

describe("obsidian vault export", () => {
  it("builds project, source, and note markdown files with backlinks and frontmatter", () => {
    const project: Project = {
      id: "prj_vault",
      workspaceId: "ws_1",
      name: "Difficult Topic",
      description: "A project for visual explanations.",
      defaultDepth: "student",
      autonomyLevel: "guided",
      createdAt: "2026-05-05T18:00:00.000Z",
      updatedAt: "2026-05-05T18:00:00.000Z"
    };
    const source: Source = {
      id: "src_vault",
      projectId: project.id,
      kind: "text",
      title: "Evidence Mapping",
      uri: "https://example.test/evidence",
      trustLabel: "primary_source",
      status: "ready",
      summary: "Evidence maps help organize support and gaps.",
      metadata: { citationHandle: "S1" },
      createdAt: project.createdAt,
      updatedAt: project.updatedAt
    };
    const passage: Passage = {
      id: "pas_vault",
      projectId: project.id,
      sourceId: source.id,
      documentId: "doc_vault",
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
      createdAt: project.createdAt
    };

    const vault = buildObsidianVault({
      project,
      sources: [source],
      passages: [passage],
      selections: [selection],
      notes: [{
        id: "note_vault",
        project_id: project.id,
        selection_id: selection.id,
        title: "Selection Insight",
        body: "This note should point back to the selected source.",
        format: "markdown",
        created_at: project.createdAt,
        updated_at: project.updatedAt
      }],
      artifacts: [],
      concepts: [{
        cardVersion: 1,
        conceptId: "concept:evidence mapping",
        label: "evidence mapping",
        weight: 3,
        sourceRefs: [source.id],
        passageRefs: [passage.id]
      }]
    });

    expect(vault.vaultVersion).toBe(1);
    expect(vault.files.map((file) => file.path)).toEqual([
      "README.md",
      "Sources/Evidence Mapping.md",
      "Notes/Selection Insight.md",
      "Concepts/evidence mapping.md"
    ]);
    expect(vault.files.find((file) => file.path === "README.md")?.content).toContain("[[Sources/Evidence Mapping|Evidence Mapping]]");
    expect(vault.files.find((file) => file.path === "README.md")?.content).toContain("[[Concepts/evidence mapping|evidence mapping]]");
    expect(vault.files.find((file) => file.path === "Sources/Evidence Mapping.md")?.content).toContain("rcc_kind: source");
    expect(vault.files.find((file) => file.path === "Sources/Evidence Mapping.md")?.content).toContain("passage_id: pas_vault");
    expect(vault.files.find((file) => file.path === "Notes/Selection Insight.md")?.content).toContain("[[Sources/Evidence Mapping|Evidence Mapping]]");
    expect(vault.files.find((file) => file.path === "Concepts/evidence mapping.md")?.content).toContain("rcc_kind: concept");
    expect(vault.files.find((file) => file.path === "Concepts/evidence mapping.md")?.content).toContain("[[Sources/Evidence Mapping|Evidence Mapping]]");
    expect(vault.manifest).toMatchObject({
      fileCount: 4,
      sourceCount: 1,
      conceptCount: 1,
      noteCount: 1,
      backlinkCount: 5
    });
  });
});

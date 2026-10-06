import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { captureFromPop, ensurePopInboxProject, saveSelectionToVault } from "./popCapture";
import { listNotes } from "./interaction";
import { listSources } from "./sources";
import { getProject } from "./projects";

describe("POP → Scholar capture", () => {
  let handle: ReturnType<typeof setupTestDb>;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("creates POP Inbox, ingests source, selection, and note", async () => {
    const projectId = await ensurePopInboxProject();
    const project = getProject(projectId);
    expect(project.name).toBe("POP Inbox");

    const result = await captureFromPop({
      verb: "save",
      text: "Neurons that fire together wire together — Hebbian learning in brief.",
      originKind: "os",
      originSig: "os://WINWORD/abc123/Hebb",
      appId: "WINWORD",
      windowTitle: "Hebb.docx - Word"
    });

    expect(result.saved).toBe(true);
    expect(result.projectId).toBe(projectId);
    expect(result.source.id).toBeTruthy();
    expect(result.selection.selectedText).toContain("Hebbian");
    expect(result.note.content).toContain("Hebbian");

    const notes = listNotes(projectId);
    expect(notes.some((n) => n.id === result.note.id)).toBe(true);
    const sources = listSources(projectId);
    expect(sources.some((s) => s.id === result.source.id)).toBe(true);
  });

  it("extract verb persists longer text as extract note", async () => {
    const projectId = await ensurePopInboxProject();
    const body =
      "Paragraph one.\n\nParagraph two with enough mass to be an article extract for the inbox.";
    const result = await captureFromPop({
      verb: "extract",
      text: body,
      projectId,
      originKind: "web",
      url: "https://example.com/article",
      pageTitle: "Example Article"
    });
    expect(result.note.title.startsWith("Extract:")).toBe(true);
    expect(result.document.id).toBeTruthy();
  });

  it("legacy vault/save-selection body persists for real", async () => {
    const result = await saveSelectionToVault({
      text: "A short vault selection from the extension menu.",
      url: "https://example.com/page"
    });
    expect(result.saved).toBe(true);
    expect(result.note.id).toMatch(/^not/);
  });

  it("can target an existing project id", async () => {
    const result = await captureFromPop({
      verb: "save",
      text: "Pinned into the harness project directly.",
      projectId: handle.projectId,
      originKind: "os",
      appId: "notepad"
    });
    expect(result.projectId).toBe(handle.projectId);
  });

  it("explain verb saves note and pins to POP Captures line", async () => {
    const projectId = await ensurePopInboxProject();
    const result = await captureFromPop({
      verb: "explain",
      text: "## Selection\n\nHebbian learning.\n\n## Explanation\n\nCells that fire together wire together.",
      selectionText: "Hebbian learning.",
      projectId,
      originKind: "os",
      appId: "WINWORD",
      windowTitle: "Hebb.docx"
    });
    expect(result.note.title.startsWith("Explain:")).toBe(true);
    expect(result.researchLineId).toBeTruthy();
    expect(result.note.content).toContain("Explanation");
  });
});

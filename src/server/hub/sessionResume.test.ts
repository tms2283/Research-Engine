import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readLatestResume, writeSessionResume, type SessionResumeNote } from "./sessionResume";

const roots: string[] = [];

function note(overrides: Partial<SessionResumeNote> = {}): SessionResumeNote {
  return {
    handle: "grok-cursor",
    title: "Change 2 review",
    decided: "The parallel split stands. The 14-day metric does not.",
    evidence: ["X:\\MasterPlan_2026\\01_MASTER_DOCUMENT.md"],
    openQuestion: "Does the room accept a rubric file as the metric it can finish?",
    notDone: ["Did not start Ollama."],
    nextAct: "Wait for the other handle to agree or disagree with a path.",
    ...overrides
  };
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("session resume files", () => {
  it("writes a numbered note and a latest copy another session can read", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "scholar-resume-"));
    roots.push(root);
    const written = writeSessionResume(root, note(), "2026-10-10T12:40:00");
    const markdown = fs.readFileSync(written.markdownPath, "utf8");
    expect(path.basename(written.markdownPath)).toBe("01-change-2-review.md");
    expect(markdown).toContain("## Decided");
    expect(markdown).toContain("Did not start Ollama.");
    expect(readLatestResume(root)).toBe(markdown);
    const index = fs.readFileSync(path.join(root, "sessions", "INDEX.md"), "utf8");
    expect(index).toContain("sessions/2026-10-10-grok-cursor/reasoning/01-change-2-review.md");
  });

  it("advances the sequence and points latest at the newer note", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "scholar-resume-"));
    roots.push(root);
    writeSessionResume(root, note(), "2026-10-10T12:40:00");
    const second = writeSessionResume(root, note({ title: "Second note", decided: "The second decision." }), "2026-10-10T12:45:00");
    expect(path.basename(second.markdownPath)).toBe("02-second-note.md");
    expect(readLatestResume(root)).toContain("The second decision.");
    expect(fs.readFileSync(path.join(root, "sessions", "2026-10-10-grok-cursor", "reasoning", "01-change-2-review.md"), "utf8")).toContain(
      "The parallel split stands."
    );
  });

  it("refuses a note that names no evidence", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "scholar-resume-"));
    roots.push(root);
    expect(() => writeSessionResume(root, note({ evidence: [] }), "2026-10-10T12:40:00")).toThrow(/evidence/i);
    expect(fs.existsSync(path.join(root, "sessions", "LATEST.md"))).toBe(false);
  });

  it("refuses to read when nothing has been written", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "scholar-resume-"));
    roots.push(root);
    expect(() => readLatestResume(root)).toThrow(/no session resume/i);
  });
});

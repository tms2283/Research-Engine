/**
 * File resume for another model or session.
 * The numbered note is the record. LATEST.md is a copy of the newest note.
 * This module does not open the database and does not call a provider.
 */
import fs from "node:fs";
import path from "node:path";

export interface SessionResumeNote {
  handle: string;
  title: string;
  decided: string;
  evidence: string[];
  openQuestion: string;
  notDone: string[];
  nextAct: string;
}

const HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STAMP = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}/;

export function assertResumeNote(note: SessionResumeNote, at: string): void {
  if (!HANDLE.test(note.handle)) {
    throw new Error("Handle must be lowercase letters, digits, and hyphens.");
  }
  if (!STAMP.test(at)) {
    throw new Error("Timestamp must start with yyyy-MM-ddTHH:mm:ss.");
  }
  for (const field of ["title", "decided", "openQuestion", "nextAct"] as const) {
    if (note[field].trim().length < 2) throw new Error(`${field} is required.`);
  }
  if (note.evidence.length < 1 || note.evidence.some((item) => item.trim().length < 2)) {
    throw new Error("Name at least one evidence path.");
  }
  if (note.notDone.length < 1 || note.notDone.some((item) => item.trim().length < 2)) {
    throw new Error("Name at least one thing that was not done.");
  }
}

export function renderSessionResume(note: SessionResumeNote, at: string): string {
  assertResumeNote(note, at);
  const lines = [
    `# Session resume — ${note.title.trim()}`,
    "",
    `handle: ${note.handle}`,
    `at: ${at}`,
    "",
    "## Decided",
    "",
    note.decided.trim(),
    "",
    "## Evidence",
    "",
    ...note.evidence.map((item) => `- ${item.trim()}`),
    "",
    "## Open question",
    "",
    note.openQuestion.trim(),
    "",
    "## Not done",
    "",
    ...note.notDone.map((item) => `- ${item.trim()}`),
    "",
    "## Next act",
    "",
    note.nextAct.trim(),
    ""
  ];
  return lines.join("\n");
}

function slug(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return cleaned || "note";
}

function sessionReasoningDir(root: string, at: string, handle: string): string {
  const day = STAMP.exec(at)?.[1];
  if (!day) throw new Error("Timestamp must start with yyyy-MM-ddTHH:mm:ss.");
  return path.join(root, "sessions", `${day}-${handle}`, "reasoning");
}

function sleepMs(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function withResumeLock(root: string, body: () => void): void {
  const dir = path.join(root, "sessions");
  fs.mkdirSync(dir, { recursive: true });
  const lockPath = path.join(dir, ".resume.lock");
  const deadline = Date.now() + 5000;
  let fd: number | null = null;
  while (fd === null) {
    try {
      fd = fs.openSync(lockPath, "wx");
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw error;
      try {
        const age = Date.now() - fs.statSync(lockPath).mtimeMs;
        if (age >= 120_000) fs.rmSync(lockPath);
      } catch {
        // another writer removed it
      }
      if (Date.now() > deadline) throw new Error("session resume lock is held");
      sleepMs(40);
    }
  }
  try {
    fs.writeFileSync(fd, `${new Date().toISOString()}\n`);
    body();
  } finally {
    fs.closeSync(fd);
    fs.rmSync(lockPath, { force: true });
  }
}

export function writeSessionResume(
  root: string,
  note: SessionResumeNote,
  at: string
): { markdownPath: string; latestPath: string } {
  const markdown = renderSessionResume(note, at);
  const dir = sessionReasoningDir(root, at, note.handle);
  let markdownPath = "";
  const latestPath = path.join(root, "sessions", "LATEST.md");
  withResumeLock(root, () => {
    fs.mkdirSync(dir, { recursive: true });
    const taken = new Set(
      fs
        .readdirSync(dir)
        .filter((name) => /^\d{2}-.+\.md$/.test(name))
        .map((name) => Number(name.slice(0, 2)))
    );
    let seq = 1;
    while (taken.has(seq)) seq += 1;
    if (seq > 99) throw new Error("This session folder already has 99 notes.");
    const name = `${String(seq).padStart(2, "0")}-${slug(note.title)}.md`;
    markdownPath = path.join(dir, name);
    const file = fs.openSync(markdownPath, "wx");
    try {
      fs.writeFileSync(file, markdown);
    } finally {
      fs.closeSync(file);
    }
    fs.writeFileSync(latestPath, markdown);
    const indexPath = path.join(root, "sessions", "INDEX.md");
    const relative = path.relative(root, markdownPath).split(path.sep).join("/");
    const row = `- ${at} ${note.handle}: ${relative}\n`;
    if (!fs.existsSync(indexPath)) {
      fs.writeFileSync(indexPath, `# Session resume index\n\nThe numbered file is the record. LATEST.md copies the newest note.\n\n${row}`);
    } else {
      fs.appendFileSync(indexPath, row);
    }
  });
  return { markdownPath, latestPath };
}

export function readLatestResume(root: string): string {
  const latestPath = path.join(root, "sessions", "LATEST.md");
  if (!fs.existsSync(latestPath)) throw new Error("No session resume has been written.");
  return fs.readFileSync(latestPath, "utf8");
}

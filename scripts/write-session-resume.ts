/**
 * Write or read a file resume another model can open without the database.
 *
 *   npx tsx scripts/write-session-resume.ts --root <folder> --note <note.json>
 *   npx tsx scripts/write-session-resume.ts --root <folder> --read
 *
 * note.json fields: handle, title, decided, evidence[], openQuestion, notDone[], nextAct.
 * Optional --at yyyy-MM-ddTHH:mm:ss. Default is the local time.
 */
import fs from "node:fs";
import { readLatestResume, writeSessionResume, type SessionResumeNote } from "../src/server/hub/sessionResume.ts";

function flag(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

function localStamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

const root = flag("--root");
if (!root) {
  console.error("Need --root.");
  process.exit(1);
}

if (process.argv.includes("--read")) {
  process.stdout.write(readLatestResume(root));
  process.exit(0);
}

const notePath = flag("--note");
if (!notePath) {
  console.error("Need --note <file.json> or --read.");
  process.exit(1);
}

const note = JSON.parse(fs.readFileSync(notePath, "utf8")) as SessionResumeNote;
const at = flag("--at") ?? localStamp();
const written = writeSessionResume(root, note, at);
process.stdout.write(`${written.markdownPath}\n`);

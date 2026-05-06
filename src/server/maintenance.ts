import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR, ensureDataDirs } from "./config";

const BACKUP_ROOT = path.resolve(process.cwd(), ".rcc-backups");

async function pathExists(target: string) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function assertSafeDataPath(target: string) {
  const resolved = path.resolve(target);
  const cwd = path.resolve(process.cwd());
  if (!resolved.startsWith(cwd + path.sep) || resolved === cwd) {
    throw new Error(`Refusing to modify unsafe path: ${resolved}`);
  }
}

async function assertBackupLooksValid(source: string) {
  const stat = await fs.stat(source).catch(() => null);
  if (!stat?.isDirectory()) throw new Error(`Backup path is not a directory: ${source}`);
  const entries = await fs.readdir(source);
  if (!entries.length) throw new Error(`Backup path is empty: ${source}`);
  if (!entries.includes("research-command-center.sqlite") && !entries.includes("files")) {
    throw new Error("Backup does not look like an RCC data directory");
  }
}

export async function backupData() {
  ensureDataDirs();
  await fs.mkdir(BACKUP_ROOT, { recursive: true });
  const target = path.join(BACKUP_ROOT, `rcc-data-${stamp()}`);
  await fs.cp(DATA_DIR, target, { recursive: true, force: false, errorOnExist: true });
  await assertBackupLooksValid(target);
  return target;
}

export async function restoreData(sourceArg: string | undefined) {
  if (!sourceArg) throw new Error("Usage: npm run data:restore -- <backup-directory>");
  const source = path.resolve(process.cwd(), sourceArg);
  await assertBackupLooksValid(source);
  assertSafeDataPath(DATA_DIR);

  if (await pathExists(DATA_DIR)) {
    await fs.mkdir(BACKUP_ROOT, { recursive: true });
    const safetyBackup = path.join(BACKUP_ROOT, `pre-restore-${stamp()}`);
    await fs.cp(DATA_DIR, safetyBackup, { recursive: true, force: false, errorOnExist: true });
  }

  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.cp(source, DATA_DIR, { recursive: true, force: false, errorOnExist: true });
  await assertBackupLooksValid(DATA_DIR);
  return DATA_DIR;
}

async function main() {
  const [, , command, arg] = process.argv;
  if (command === "backup") {
    const target = await backupData();
    console.log(`RCC data backup written to ${target}`);
    return;
  }
  if (command === "restore") {
    const target = await restoreData(arg);
    console.log(`RCC data restored to ${target}`);
    return;
  }
  throw new Error("Usage: tsx src/server/maintenance.ts <backup|restore> [backup-directory]");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

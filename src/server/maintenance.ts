import fs from "node:fs/promises";
import path from "node:path";
import Database from "better-sqlite3";
import { DATA_DIR, FILES_DIR, RAW_INPUT_RETENTION_DAYS, ensureDataDirs } from "./config";

const DEFAULT_BACKUP_ROOT = path.resolve(process.cwd(), ".rcc-backups");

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

function assertSafeDataPath(target: string, cwd = process.cwd()) {
  const resolved = path.resolve(target);
  const root = path.resolve(cwd);
  if (!resolved.startsWith(root + path.sep) || resolved === root) {
    throw new Error(`Refusing to modify unsafe path: ${resolved}`);
  }
}

export async function assertBackupLooksValid(source: string) {
  const stat = await fs.stat(source).catch(() => null);
  if (!stat?.isDirectory()) throw new Error(`Backup path is not a directory: ${source}`);
  const entries = await fs.readdir(source);
  if (!entries.length) throw new Error(`Backup path is empty: ${source}`);
  if (!entries.includes("research-command-center.sqlite") && !entries.includes("files")) {
    throw new Error("Backup does not look like an RCC data directory");
  }
}

export interface BackupOptions {
  dataDir?: string;
  backupRoot?: string;
  cwd?: string;
}

export interface RestoreOptions {
  dataDir?: string;
  backupRoot?: string;
  cwd?: string;
}

export interface PruneRawOptions {
  dataDir?: string;
  filesDir?: string;
  retentionDays?: number;
  includeReferenced?: boolean;
  cwd?: string;
}

export interface PruneRawResult {
  removedOrphans: string[];
  removedReferenced: string[];
  kept: number;
  retentionDays: number;
  includeReferenced: boolean;
}

/** Copy a live data directory into a stamped backup folder. */
export async function backupData(options: BackupOptions = {}) {
  const dataDir = options.dataDir ?? DATA_DIR;
  const backupRoot = options.backupRoot ?? DEFAULT_BACKUP_ROOT;
  const cwd = options.cwd ?? process.cwd();

  if (dataDir === DATA_DIR) ensureDataDirs();
  else await fs.mkdir(path.join(dataDir, "files"), { recursive: true });

  assertSafeDataPath(dataDir, cwd);
  await fs.mkdir(backupRoot, { recursive: true });
  const target = path.join(backupRoot, `rcc-data-${stamp()}`);
  await fs.cp(dataDir, target, { recursive: true, force: false, errorOnExist: true });
  await assertBackupLooksValid(target);
  return target;
}

/** Replace the live data directory from a validated backup; keeps a pre-restore safety copy. */
export async function restoreData(sourceArg: string | undefined, options: RestoreOptions = {}) {
  if (!sourceArg) throw new Error("Usage: npm run data:restore -- <backup-directory>");
  const cwd = options.cwd ?? process.cwd();
  const dataDir = options.dataDir ?? DATA_DIR;
  const backupRoot = options.backupRoot ?? DEFAULT_BACKUP_ROOT;
  const source = path.isAbsolute(sourceArg) ? sourceArg : path.resolve(cwd, sourceArg);

  await assertBackupLooksValid(source);
  assertSafeDataPath(dataDir, cwd);

  if (await pathExists(dataDir)) {
    await fs.mkdir(backupRoot, { recursive: true });
    const safetyBackup = path.join(backupRoot, `pre-restore-${stamp()}`);
    await fs.cp(dataDir, safetyBackup, { recursive: true, force: false, errorOnExist: true });
  }

  await fs.rm(dataDir, { recursive: true, force: true });
  await fs.cp(source, dataDir, { recursive: true, force: false, errorOnExist: true });
  await assertBackupLooksValid(dataDir);
  return dataDir;
}

/**
 * Default: delete orphan files under files/ not referenced by documents.raw_path.
 * With includeReferenced: also delete referenced raw files whose document is older than retentionDays,
 * and clear documents.raw_path for those rows.
 */
export async function pruneRawInputs(options: PruneRawOptions = {}): Promise<PruneRawResult> {
  const cwd = options.cwd ?? process.cwd();
  const dataDir = options.dataDir ?? DATA_DIR;
  const filesDir = options.filesDir ?? (options.dataDir ? path.join(options.dataDir, "files") : FILES_DIR);
  const retentionDays = Math.max(1, options.retentionDays ?? RAW_INPUT_RETENTION_DAYS);
  const includeReferenced = Boolean(options.includeReferenced);

  assertSafeDataPath(dataDir, cwd);
  assertSafeDataPath(filesDir, cwd);
  await fs.mkdir(filesDir, { recursive: true });

  const dbPath = path.join(dataDir, "research-command-center.sqlite");
  if (!(await pathExists(dbPath))) {
    throw new Error(`No SQLite database found at ${dbPath}`);
  }

  const db = new Database(dbPath, { readonly: !includeReferenced, fileMustExist: true });
  try {
    const referencedRows = db.prepare(`
      select id, raw_path, created_at
      from documents
      where raw_path is not null and trim(raw_path) != ''
    `).all() as Array<{ id: string; raw_path: string; created_at: string }>;

    const referencedNames = new Set(
      referencedRows.map((row) => path.basename(row.raw_path.replace(/\\/g, "/")))
    );

    const entries = await fs.readdir(filesDir, { withFileTypes: true });
    const fileNames = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);

    const removedOrphans: string[] = [];
    for (const name of fileNames) {
      if (referencedNames.has(name)) continue;
      await fs.unlink(path.join(filesDir, name));
      removedOrphans.push(name);
    }

    const removedReferenced: string[] = [];
    if (includeReferenced) {
      const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
      const clearStmt = db.prepare("update documents set raw_path = null where id = ?");
      const clearMany = db.transaction((ids: string[]) => {
        for (const id of ids) clearStmt.run(id);
      });

      const expiredIds: string[] = [];
      for (const row of referencedRows) {
        const createdMs = Date.parse(row.created_at);
        if (!Number.isFinite(createdMs) || createdMs > cutoff) continue;
        const base = path.basename(row.raw_path.replace(/\\/g, "/"));
        const absolute = path.join(filesDir, base);
        if (await pathExists(absolute)) {
          await fs.unlink(absolute);
          removedReferenced.push(base);
        }
        expiredIds.push(row.id);
      }
      if (expiredIds.length) clearMany(expiredIds);
    }

    const remaining = (await fs.readdir(filesDir, { withFileTypes: true }))
      .filter((entry) => entry.isFile()).length;

    return {
      removedOrphans,
      removedReferenced,
      kept: remaining,
      retentionDays,
      includeReferenced
    };
  } finally {
    db.close();
  }
}

function parsePruneArgs(argv: string[]) {
  let retentionDays: number | undefined;
  let includeReferenced = false;
  for (const token of argv) {
    if (token === "--include-referenced") {
      includeReferenced = true;
      continue;
    }
    if (/^\d+$/.test(token)) {
      retentionDays = Number(token);
      continue;
    }
    throw new Error(`Unknown prune-raw argument: ${token}`);
  }
  return { retentionDays, includeReferenced };
}

async function main() {
  const [, , command, ...rest] = process.argv;
  if (command === "backup") {
    const target = await backupData();
    console.log(`RCC data backup written to ${target}`);
    return;
  }
  if (command === "restore") {
    const target = await restoreData(rest[0]);
    console.log(`RCC data restored to ${target}`);
    return;
  }
  if (command === "prune-raw") {
    const parsed = parsePruneArgs(rest);
    const result = await pruneRawInputs(parsed);
    console.log(
      `Raw prune complete: orphans=${result.removedOrphans.length}, referenced=${result.removedReferenced.length}, kept=${result.kept}` +
        (result.includeReferenced ? ` (include-referenced, ${result.retentionDays}d)` : " (orphan-only)")
    );
    if (result.removedOrphans.length) {
      console.log(`Orphans removed: ${result.removedOrphans.join(", ")}`);
    }
    if (result.removedReferenced.length) {
      console.log(`Referenced removed: ${result.removedReferenced.join(", ")}`);
    }
    return;
  }
  throw new Error("Usage: tsx src/server/maintenance.ts <backup|restore|prune-raw> [days] [--include-referenced]");
}

const isDirectRun = process.argv[1]?.includes("maintenance");
if (isDirectRun) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}

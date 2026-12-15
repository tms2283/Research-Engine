import Database from "better-sqlite3";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CURRENT_SCHEMA_VERSION, MIGRATIONS, getSchemaVersion, runMigrations } from "./db/migrations";
import { backupData, pruneRawInputs, restoreData } from "./maintenance";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { ingestSource } from "./hub";
import { listActivityLog, recordActivity } from "./hub/activity";
import { queryProjectGraph } from "./hub/graph";

async function makeTempRoot(label: string) {
  return fs.mkdtemp(path.join(os.tmpdir(), `rcc-${label}-`));
}

describe("release drills — backup / restore", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
  });

  it("round-trips sqlite + files through backup and restore", async () => {
    const root = await makeTempRoot("backup");
    roots.push(root);
    const dataDir = path.join(root, "data");
    const backupRoot = path.join(root, "backups");
    await fs.mkdir(path.join(dataDir, "files"), { recursive: true });
    await fs.writeFile(path.join(dataDir, "research-command-center.sqlite"), "sqlite-fixture-v1");
    await fs.writeFile(path.join(dataDir, "files", "note.txt"), "retained raw input");

    const backupPath = await backupData({ dataDir, backupRoot, cwd: root });
    expect(backupPath.startsWith(backupRoot)).toBe(true);

    await fs.writeFile(path.join(dataDir, "research-command-center.sqlite"), "corrupted-live-db");
    await fs.writeFile(path.join(dataDir, "files", "note.txt"), "should-be-replaced");

    const restored = await restoreData(backupPath, { dataDir, backupRoot, cwd: root });
    expect(restored).toBe(dataDir);
    expect(await fs.readFile(path.join(dataDir, "research-command-center.sqlite"), "utf8")).toBe("sqlite-fixture-v1");
    expect(await fs.readFile(path.join(dataDir, "files", "note.txt"), "utf8")).toBe("retained raw input");

    const safetyCopies = (await fs.readdir(backupRoot)).filter((name) => name.startsWith("pre-restore-"));
    expect(safetyCopies.length).toBe(1);
  });

  it("rejects restore from a directory that is not an RCC data backup", async () => {
    const root = await makeTempRoot("bad-backup");
    roots.push(root);
    const junk = path.join(root, "junk");
    await fs.mkdir(junk, { recursive: true });
    await fs.writeFile(path.join(junk, "readme.txt"), "not a backup");

    await expect(restoreData(junk, {
      dataDir: path.join(root, "data"),
      backupRoot: path.join(root, "backups"),
      cwd: root
    })).rejects.toThrow(/does not look like an RCC data directory/);
  });
});

describe("release drills — prune-raw", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
  });

  async function seedDataDir(root: string) {
    const dataDir = path.join(root, "data");
    const filesDir = path.join(dataDir, "files");
    await fs.mkdir(filesDir, { recursive: true });
    const db = new Database(path.join(dataDir, "research-command-center.sqlite"));
    runMigrations(db);
    const timestamp = new Date().toISOString();
    const oldStamp = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare(`insert into workspaces (id, name, created_at, updated_at) values (?, ?, ?, ?)`)
      .run("ws_prune", "Prune WS", timestamp, timestamp);
    db.prepare(`
      insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, egress_mode, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("prj_prune", "ws_prune", "Prune Project", null, "student", "guided", "local_only", timestamp, timestamp);
    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, hash, trust_label, status, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("src_prune", "prj_prune", "pdf", "PDF", null, "h1", "user", "ready", "{}", timestamp, timestamp);
    db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, quality_score, raw_path, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_keep", "prj_prune", "src_prune", "Keep", "pdf", "pdf_parse", 10, 1, "kept.pdf", timestamp);
    db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, quality_score, raw_path, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("doc_old", "prj_prune", "src_prune", "Old", "pdf", "pdf_parse", 10, 1, "old.pdf", oldStamp);
    db.close();

    await fs.writeFile(path.join(filesDir, "kept.pdf"), "%PDF keep");
    await fs.writeFile(path.join(filesDir, "old.pdf"), "%PDF old");
    await fs.writeFile(path.join(filesDir, "orphan.bin"), "orphan");
    return { dataDir, filesDir };
  }

  it("removes orphan files by default and keeps referenced raw inputs", async () => {
    const root = await makeTempRoot("prune-orphan");
    roots.push(root);
    const { dataDir, filesDir } = await seedDataDir(root);

    const result = await pruneRawInputs({ dataDir, filesDir, cwd: root });
    expect(result.removedOrphans).toEqual(["orphan.bin"]);
    expect(result.removedReferenced).toEqual([]);
    expect(await fs.readFile(path.join(filesDir, "kept.pdf"), "utf8")).toContain("keep");
    expect(await fs.readFile(path.join(filesDir, "old.pdf"), "utf8")).toContain("old");
    await expect(fs.access(path.join(filesDir, "orphan.bin"))).rejects.toThrow();
  });

  it("removes aged referenced raw files only with --include-referenced", async () => {
    const root = await makeTempRoot("prune-ref");
    roots.push(root);
    const { dataDir, filesDir } = await seedDataDir(root);

    const result = await pruneRawInputs({
      dataDir,
      filesDir,
      cwd: root,
      includeReferenced: true,
      retentionDays: 30
    });
    expect(result.removedReferenced).toContain("old.pdf");
    expect(result.removedOrphans).toContain("orphan.bin");
    expect(await fs.readFile(path.join(filesDir, "kept.pdf"), "utf8")).toContain("keep");
    await expect(fs.access(path.join(filesDir, "old.pdf"))).rejects.toThrow();

    const db = new Database(path.join(dataDir, "research-command-center.sqlite"), { readonly: true });
    const oldDoc = db.prepare("select raw_path from documents where id = ?").get("doc_old") as { raw_path: string | null };
    const keepDoc = db.prepare("select raw_path from documents where id = ?").get("doc_keep") as { raw_path: string | null };
    db.close();
    expect(oldDoc.raw_path).toBeNull();
    expect(keepDoc.raw_path).toBe("kept.pdf");
  });
});

describe("release drills — schema upgrade preserves project data", () => {
  it("applies pending migrations and recreates missing upgrade tables without dropping projects/sources", () => {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");

    for (const migration of MIGRATIONS.filter((entry) => entry.version <= 6)) {
      migration.up(db);
      db.prepare(
        "insert or ignore into schema_migrations (version, label, applied_at) values (?, ?, ?)"
      ).run(migration.version, migration.label, new Date().toISOString());
    }

    db.exec("drop table if exists graph_snapshots");
    db.prepare("delete from schema_migrations where version >= 7").run();
    expect(getSchemaVersion(db)).toBe(6);

    const timestamp = new Date().toISOString();
    db.prepare(`
      insert into workspaces (id, name, created_at, updated_at) values (?, ?, ?, ?)
    `).run("ws_upgrade", "Upgrade Workspace", timestamp, timestamp);
    db.prepare(`
      insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, egress_mode, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "prj_upgrade",
      "ws_upgrade",
      "Upgrade Project",
      "must survive",
      "student",
      "guided",
      "local_only",
      timestamp,
      timestamp
    );
    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, hash, trust_label, status, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "src_upgrade",
      "prj_upgrade",
      "text",
      "Pre-upgrade source",
      null,
      "hash_upgrade",
      "user",
      "ready",
      "{}",
      timestamp,
      timestamp
    );

    expect(
      db.prepare("select name from sqlite_master where type = 'table' and name = 'graph_snapshots'").get()
    ).toBeUndefined();

    const result = runMigrations(db);
    expect(result.applied).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(result.current).toBe(CURRENT_SCHEMA_VERSION);

    const project = db.prepare("select name, description, egress_mode from projects where id = ?")
      .get("prj_upgrade") as { name: string; description: string; egress_mode: string };
    const source = db.prepare("select title, status from sources where id = ?")
      .get("src_upgrade") as { title: string; status: string };
    const snapshotsAfter = db.prepare(
      "select name from sqlite_master where type = 'table' and name = 'graph_snapshots'"
    ).get() as { name: string } | undefined;

    expect(project).toMatchObject({
      name: "Upgrade Project",
      description: "must survive",
      egress_mode: "local_only"
    });
    expect(source).toMatchObject({ title: "Pre-upgrade source", status: "ready" });
    expect(snapshotsAfter?.name).toBe("graph_snapshots");
    expect(
      (db.prepare("select name from sqlite_master where type = 'table' and name = 'research_lines'").get() as { name: string } | undefined)?.name
    ).toBe("research_lines");
    expect(
      (db.prepare("select name from sqlite_master where type = 'table' and name = 'method_runs'").get() as { name: string } | undefined)?.name
    ).toBe("method_runs");
    expect(
      (db.prepare("select name from sqlite_master where type = 'table' and name = 'epistemic_objects'").get() as { name: string } | undefined)?.name
    ).toBe("epistemic_objects");
    expect(
      (db.prepare("select name from sqlite_master where type = 'table' and name = 'epistemic_object_events'").get() as { name: string } | undefined)?.name
    ).toBe("epistemic_object_events");
  });
});

describe("release drills — large-project bounds", () => {
  let handle: TestDbHandle;

  afterEach(() => {
    handle?.cleanup();
  });

  it("caps activity log listings even when more events exist", () => {
    handle = setupTestDb();
    for (let index = 0; index < 1005; index += 1) {
      recordActivity(handle.projectId, "test.event", `Event ${index}`);
    }
    const listed = listActivityLog(handle.projectId);
    expect(listed.length).toBe(1000);
  });

  it("caps source listings even when more sources exist", async () => {
    handle = setupTestDb();
    for (let index = 0; index < 45; index += 1) {
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: `Bounded source ${String(index).padStart(2, "0")}`,
        content: `Bounded source body ${index} for list pagination acceptance coverage.`
      });
    }
    const { listSources, countSources } = await import("./hub/sources");
    expect(countSources(handle.projectId)).toBe(45);
    const page = listSources(handle.projectId, { limit: 12, offset: 0 });
    expect(page.length).toBe(12);
    const next = listSources(handle.projectId, { limit: 12, offset: 12 });
    expect(next.length).toBe(12);
    expect(next[0]?.id).not.toBe(page[0]?.id);
  });

  it("caps graph query node returns to the requested limit", async () => {
    handle = setupTestDb();
    for (let index = 0; index < 40; index += 1) {
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: `Large project source ${index}`,
        content: `Passage body ${index} with enough text for indexing and graph sync coverage.`
      });
    }

    const bounded = queryProjectGraph(handle.projectId, { sync: true, limit: 12 });
    expect(bounded.nodes.length).toBeLessThanOrEqual(12);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { getProject } from "./services";
import { nowIso } from "./db/index";

describe("project snapshot truth", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    handle?.cleanup();
    handle = null;
  });

  it("composes persisted review, task, agent, and plugin records", async () => {
    handle = setupTestDb();
    const db = handle.db;
    const timestamp = nowIso();

    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values ('src_snapshot', ?, 'text', 'Snapshot source', null, null, 'snapshot-hash', 'user_note', 'ready', '', '{}', ?, ?)
    `).run(handle.projectId, timestamp, timestamp);
    db.prepare(`
      insert into claims (id, project_id, claim_text, support_status, confidence, metadata_json, created_at, updated_at)
      values ('clm_snapshot', ?, 'Snapshot claim', 'supported', 0.9, '{}', ?, ?)
    `).run(handle.projectId, timestamp, timestamp);
    db.prepare(`
      insert into citations (id, project_id, claim_id, source_id, passage_id, selection_id, artifact_id, citation_text, metadata_json, created_at)
      values ('cit_snapshot', ?, 'clm_snapshot', 'src_snapshot', null, null, null, 'Snapshot citation', '{}', ?)
    `).run(handle.projectId, timestamp);
    db.prepare(`
      insert into markups (id, project_id, target_kind, target_id, markup_type, selected_text, body, color, anchor_json, created_at, updated_at)
      values ('mk_snapshot', ?, 'project', ?, 'note', null, 'Snapshot markup', '#fff', '{}', ?, ?)
    `).run(handle.projectId, handle.projectId, timestamp, timestamp);
    db.prepare(`
      insert into tasks (id, project_id, title, status, source_ref_json, created_at, updated_at)
      values ('task_snapshot', ?, 'Snapshot task', 'open', '{}', ?, ?)
    `).run(handle.projectId, timestamp, timestamp);
    db.prepare(`
      insert into agent_runs (id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at)
      values ('run_snapshot', ?, 'Snapshot run', 'guided', 'completed', '{}', ?, ?)
    `).run(handle.projectId, timestamp, timestamp);
    db.prepare(`
      insert into plugin_installs (id, name, version, enabled, permissions_json, capabilities_json, manifest_json, created_at, updated_at)
      values ('plg_snapshot', 'Snapshot Plugin', '1.0.0', 1, '[]', '[]', '{}', ?, ?)
    `).run(timestamp, timestamp);

    const snapshot = await getProject(handle.projectId);

    expect(snapshot.claims.map((item) => item.id)).toContain("clm_snapshot");
    expect(snapshot.citations.map((item) => item.id)).toContain("cit_snapshot");
    expect(snapshot.markups.map((item) => item.id)).toContain("mk_snapshot");
    expect(snapshot.tasks.map((item) => item.id)).toContain("task_snapshot");
    expect(snapshot.agentRuns.map((item) => item.run.id)).toContain("run_snapshot");
    expect(snapshot.pluginInstalls.map((item) => item.id)).toContain("plg_snapshot");
  });
});

import fs from "node:fs/promises";
import path from "node:path";
import { ProjectBundle, Project } from "../../shared/types";
import { getDb, json, nowIso, parseJson } from "../db/index";
import { FILES_DIR } from "../config";
import {
  id,
  Row,
  rowProject,
  rowSource,
  rowDocument,
  rowPassage,
  rowSelection,
  rowArtifact,
  rowArtifactVersion,
  rowClaim,
  rowCitation,
  rowNote,
  rowMarkup,
  rowTask,
  rowAgentRun,
  rowAgentStep,
  rowPluginInstall,
  rowActivityLog,
  rowChatMessage,
  rowProviderSetting,
  rowGraphNode,
  rowGraphEdge
} from "./common";

export interface ImportSummary {
  sourceCount: number;
  documentCount: number;
  passageCount: number;
  noteCount: number;
  agentRunCount: number;
  artifactCount: number;
  selectionCount: number;
}

function redactValue(val: unknown, key?: string): unknown {
  if (typeof val === "string") {
    let next = val;
    next = next.replace(/AIza[0-9A-Za-z-_]{16,}/g, "[redacted-api-key]");
    next = next.replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{20,}\b/g, "[redacted-api-key]");
    next = next.replace(/tvly-[0-9A-Za-z]{20,60}/g, "[redacted-api-key]");
    next = next.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[redacted-email]");
    if (key?.toLowerCase().includes("token") || key?.toLowerCase().includes("secret") || key?.toLowerCase().includes("key")) {
      return "[redacted-field]";
    }
    return next;
  }
  if (val && typeof val === "object") {
    const next: Record<string, unknown> = Array.isArray(val) ? [] as unknown as Record<string, unknown> : {};
    if (Array.isArray(val)) {
      return val.map((item) => redactValue(item));
    }
    for (const k of Object.keys(val as Record<string, unknown>)) {
      next[k] = redactValue((val as Record<string, unknown>)[k], k);
    }
    return next;
  }
  return val;
}

export async function exportProjectBundle(projectId: string): Promise<ProjectBundle> {
  const db = getDb();
  const project = rowProject(db.prepare("select * from projects where id = ?").get(projectId) as Row);
  let sources = db.prepare("select * from sources where project_id = ?").all(projectId).map((r) => rowSource(r as Row));
  const documents = db.prepare("select * from documents where project_id = ?").all(projectId).map((r) => rowDocument(r as Row));
  const passages = db.prepare("select * from passages where project_id = ?").all(projectId).map((r) => rowPassage(r as Row));
  const selections = db.prepare("select * from selections where project_id = ?").all(projectId).map((r) => rowSelection(r as Row));
  const artifacts = db.prepare("select * from artifacts where project_id = ?").all(projectId).map((r) => rowArtifact(r as Row));
  const artifactVersions = db.prepare("select * from artifact_versions where project_id = ?").all(projectId).map((r) => rowArtifactVersion(r as Row));
  const claims = db.prepare("select * from claims where project_id = ?").all(projectId).map((r) => rowClaim(r as Row));
  const citations = db.prepare("select * from citations where project_id = ?").all(projectId).map((r) => rowCitation(r as Row));
  const notes = db.prepare("select * from notes where project_id = ?").all(projectId).map((r) => rowNote(r as Row));
  const markups = db.prepare("select * from markups where project_id = ?").all(projectId).map((r) => rowMarkup(r as Row));
  const tasks = db.prepare("select * from tasks where project_id = ?").all(projectId).map((r) => rowTask(r as Row));
  const agentRunRows = db.prepare("select * from agent_runs where project_id = ?").all(projectId) as Row[];
  const agentRuns = agentRunRows.map((run) => ({
    run: rowAgentRun(run),
    steps: db.prepare("select * from agent_steps where run_id = ? order by created_at").all(run.id).map((step) => rowAgentStep(step as Row))
  }));
  const pluginInstalls = db.prepare("select * from plugin_installs").all().map((r) => rowPluginInstall(r as Row));
  const activity = db.prepare("select * from activity_log where project_id = ?").all(projectId).map((r) => rowActivityLog(r as Row));
  const chatMessages = db.prepare("select * from chat_messages where project_id = ?").all(projectId).map((r) => rowChatMessage(r as Row));
  let providerSettings = db.prepare("select * from provider_settings where project_id = ?").all(projectId).map((r) => rowProviderSetting(r as Row));
  const nodes = db.prepare("select * from graph_nodes where project_id = ?").all(projectId).map((r) => rowGraphNode(r as Row));
  const edges = db.prepare("select * from graph_edges where project_id = ?").all(projectId).map((r) => rowGraphEdge(r as Row));

  sources = sources.map((s) => ({ ...s, metadata: redactValue(s.metadata) as Record<string, unknown> }));
  providerSettings = providerSettings.map((ps) => ({ ...ps, settings: redactValue(ps.settings) as Record<string, unknown> }));

  const bundle: ProjectBundle = {
    bundleVersion: 1,
    appVersion: "2.0.0",
    schemaVersion: 1,
    project,
    sources,
    documents,
    passages,
    selections,
    artifacts,
    artifactVersions,
    claims,
    citations,
    notes,
    markups,
    tasks,
    agentRuns,
    pluginInstalls,
    activity,
    chatMessages,
    providerSettings,
    graph: { nodes, edges }
  };

  return redactValue(bundle) as ProjectBundle;
}

export async function importProjectBundle(bundle: ProjectBundle): Promise<{ project: Project; importSummary: ImportSummary }> {
  const db = getDb();
  const timestamp = nowIso();
  const newProjectId = id("prj");
  const idMap = new Map<string, string>();
  idMap.set(bundle.project.id, newProjectId);

  db.prepare(`
    insert or ignore into workspaces (id, name, created_at, updated_at)
    values (?, ?, ?, ?)
  `).run(bundle.project.workspaceId, "Imported Workspace", timestamp, timestamp);

  const newProject: Project = {
    ...bundle.project,
    id: newProjectId,
    name: `${bundle.project.name} (imported)`,
    createdAt: timestamp,
    updatedAt: timestamp
  };

  db.prepare(`
    insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, egress_mode, archived_at, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newProjectId,
    bundle.project.workspaceId,
    newProject.name,
    newProject.description,
    newProject.defaultDepth,
    newProject.autonomyLevel,
    newProject.egressMode ?? "local_only",
    bundle.project.archivedAt ?? null,
    timestamp,
    timestamp
  );

  for (const s of bundle.sources) {
    const newId = id("src");
    idMap.set(s.id, newId);
    db.prepare(`
      insert into sources (id, project_id, kind, title, uri, canonical_url, hash, trust_label, status, summary, metadata_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId, newProjectId, s.kind, s.title, s.uri, s.canonicalUrl, s.hash, s.trustLabel, s.status, s.summary, json(s.metadata), timestamp, timestamp);
  }

  for (const d of bundle.documents) {
    const newId = id("doc");
    idMap.set(d.id, newId);
    db.prepare(`
      insert into documents (id, project_id, source_id, title, kind, extraction_method, word_count, quality_score, raw_path, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId, newProjectId, idMap.get(d.sourceId) ?? d.sourceId, d.title, d.kind, d.extractionMethod, d.wordCount, d.qualityScore, d.rawPath, timestamp);
  }

  const insertFts = db.prepare(`
    insert into passage_fts (passage_id, project_id, document_id, source_id, title, content)
    values (?, ?, ?, ?, ?, ?)
  `);

  for (const p of bundle.passages) {
    const passageId = id("psg");
    idMap.set(p.id, passageId);
    const newSourceId = idMap.get(p.sourceId) ?? p.sourceId;
    const newDocId = idMap.get(p.documentId) ?? p.documentId;
    db.prepare(`
      insert into passages (id, project_id, source_id, document_id, section_id, ordinal, heading, content, char_start, char_end, token_estimate)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(passageId, newProjectId, newSourceId, newDocId, p.sectionId, p.ordinal, p.heading, p.content, p.charStart, p.charEnd, p.tokenEstimate);
    insertFts.run(passageId, newProjectId, newDocId, newSourceId, "Imported Content", p.content);
  }

  for (const n of bundle.notes) {
    db.prepare(`
      insert into notes (id, project_id, selection_id, title, body, format, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id("note"), newProjectId, n.selectionId ? idMap.get(n.selectionId) ?? null : null, n.title, n.body, n.format, timestamp, timestamp);
  }

  for (const s of bundle.selections ?? []) {
    const newId = id("sel");
    idMap.set(s.id, newId);
    db.prepare(`
      insert into selections (id, project_id, document_id, passage_id, selected_text, char_start, char_end, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId, newProjectId, idMap.get(s.documentId) ?? s.documentId, s.passageId ? (idMap.get(s.passageId) ?? s.passageId) : null, s.selectedText, s.charStart, s.charEnd, timestamp);
  }

  for (const a of bundle.artifacts ?? []) {
    const newId = id("art");
    idMap.set(a.id, newId);
    db.prepare(`
      insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newId, newProjectId, a.type, a.title, a.content, a.currentVersion, json(a.metadataJson ?? {}), json(a.trustSummaryJson ?? {}), timestamp, timestamp);
  }

  for (const v of bundle.artifactVersions ?? []) {
    db.prepare(`
      insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id("arv"), newProjectId, idMap.get(v.artifactId) ?? v.artifactId, v.versionNumber, v.content, json(v.promptJson), json(v.providerJson), json(v.sourceCoverageJson), timestamp);
  }

  const runIdMap = new Map<string, string>();
  for (const bundleRun of bundle.agentRuns ?? []) {
    const newRunId = id("run");
    runIdMap.set(bundleRun.run.id, newRunId);
    db.prepare(`
      insert into agent_runs (id, project_id, goal, autonomy_level, status, budget_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(newRunId, newProjectId, bundleRun.run.goal, bundleRun.run.autonomyLevel, bundleRun.run.status, json(bundleRun.run.budgetJson), timestamp, timestamp);

    for (const step of bundleRun.steps ?? []) {
      db.prepare(`
        insert into agent_steps (id, run_id, role, status, input_json, output_json, created_at, updated_at, completed_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id("step"), newRunId, step.role, step.status, json(step.inputJson), json(step.outputJson), step.createdAt || timestamp, timestamp, step.completedAt);
    }
  }

  for (const plugin of bundle.pluginInstalls ?? []) {
    const existing = db.prepare("select id from plugin_installs where name = ?").get(plugin.name) as { id: string } | undefined;
    if (!existing) {
      db.prepare(`
        insert into plugin_installs (id, name, version, enabled, permissions_json, capabilities_json, manifest_json, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id("plg"), plugin.name, plugin.version, plugin.enabled ? 1 : 0, json(plugin.permissions), json(plugin.capabilities), json(plugin.manifest), timestamp, timestamp);
    }
  }

  for (const setting of bundle.providerSettings ?? []) {
    db.prepare(`
      insert into provider_settings (id, project_id, provider, capability, enabled, settings_json, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id("pvset"), newProjectId, setting.providerId, setting.capabilityId, setting.enabled ? 1 : 0, json(setting.settings), timestamp, timestamp);
  }

  for (const node of bundle.graph?.nodes ?? []) {
    const newId = id("node");
    idMap.set(node.id, newId);
    db.prepare(`
      insert into graph_nodes (id, project_id, kind, label, confidence, metadata_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?)
    `).run(newId, newProjectId, node.kind, node.label, node.confidence, json(node.metadata), timestamp);
  }

  for (const edge of bundle.graph?.edges ?? []) {
    db.prepare(`
      insert into graph_edges (id, project_id, source_node_id, target_node_id, kind, weight, metadata_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id("edge"), newProjectId, idMap.get(edge.sourceNodeId) ?? edge.sourceNodeId, idMap.get(edge.targetNodeId) ?? edge.targetNodeId, edge.kind, edge.weight, json(edge.evidenceJson ?? {}), timestamp);
  }

  if (!bundle.graph?.nodes?.length) {
    db.prepare(`
      insert into graph_nodes (id, project_id, kind, label, confidence, metadata_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?)
    `).run(id("node"), newProjectId, "project", newProject.name, 1.0, json({ defaultDepth: newProject.defaultDepth, autonomyLevel: newProject.autonomyLevel }), timestamp);
  }

  const importSummary: ImportSummary = {
    sourceCount: bundle.sources.length,
    documentCount: bundle.documents.length,
    passageCount: bundle.passages.length,
    noteCount: bundle.notes.length,
    agentRunCount: bundle.agentRuns?.length ?? 0,
    artifactCount: bundle.artifacts?.length ?? 0,
    selectionCount: bundle.selections?.length ?? 0
  };

  return { project: newProject, importSummary };
}

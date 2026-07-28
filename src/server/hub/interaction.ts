import { getDb, json, nowIso } from "../db/index";
import {
  createMarkupSchema,
  createNoteSchema,
  createSelectionSchema,
  createTaskSchema,
  updateTaskSchema
} from "../../shared/contracts";
import { clampText, id, Row, rowSelection, rowMarkup, rowTask, rowNote } from "./common";
import { recordActivity } from "./activity";
import { ensureGraphNode, ensureGraphEdge } from "./graph";
import { 
  MarkupRecord, 
  SelectionRecord, 
  TaskRecord,
  NoteRecord
} from "../../shared/types";
import { getProject } from "./projects";

export function listSelections(projectId: string) {
  return getDb().prepare("select * from selections where project_id = ? order by created_at desc").all(projectId).map((row) => rowSelection(row as Row));
}

export function listMarkups(projectId: string) {
  return getDb().prepare("select * from markups where project_id = ? order by created_at desc").all(projectId).map((row) => rowMarkup(row as Row));
}

export function listTasks(projectId: string) {
  return getDb().prepare("select * from tasks where project_id = ? order by created_at desc").all(projectId).map((row) => rowTask(row as Row));
}

export function listNotes(projectId: string): NoteRecord[] {
  return getDb().prepare("select * from notes where project_id = ? order by created_at desc").all(projectId).map((rowRaw) => {
    const row = rowRaw as Row;
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      selectionId: row.selection_id ? String(row.selection_id) : null,
      title: String(row.title),
      content: String(row.content),
      body: String(row.body || ""),
      format: String(row.format || "markdown"),
      metadataJson: parseJson(row.metadata_json, {}),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
  });
}

function parseJson(val: any, fallback: any) {
  try { return val ? JSON.parse(val) : fallback; } catch { return fallback; }
}

export function getSelection(selectionId: string): SelectionRecord {
  const row = getDb().prepare("select * from selections where id = ?").get(selectionId) as Row | undefined;
  if (!row) throw new Error("Selection not found");
  return rowSelection(row);
}

export async function createSelection(input: unknown) {
  const parsed = createSelectionSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const selectionId = id("sel");
  const passage = parsed.passageId
    ? db.prepare("select source_id from passages where id = ? and project_id = ?").get(parsed.passageId, parsed.projectId) as { source_id: string } | undefined
    : undefined;

  db.prepare(`
    insert into selections (
      id, project_id, document_id, passage_id, source_id, selected_text,
      context_before, context_after, char_start, char_end, page_number,
      anchor_json, created_at, updated_at
    )
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    selectionId,
    parsed.projectId,
    parsed.documentId,
    parsed.passageId ?? null,
    passage?.source_id ?? null,
    parsed.selectedText,
    parsed.contextBefore || "",
    parsed.contextAfter || "",
    parsed.charStart ?? null,
    parsed.charEnd ?? null,
    parsed.pageNumber ?? null,
    json(parsed.anchorJson || {}),
    timestamp,
    timestamp
  );

  const node = ensureGraphNode(parsed.projectId, {
    kind: "selection",
    label: clampText(parsed.selectedText, 40),
    refId: selectionId
  });

  if (parsed.passageId) {
     const passage = db.prepare("select id from graph_nodes where ref_id = ?").get(parsed.passageId) as { id: string } | undefined;
     if (passage) {
       ensureGraphEdge(parsed.projectId, passage.id, node.id, "contains");
     }
  }

  recordActivity(parsed.projectId, "selection_created", `Created selection: ${clampText(parsed.selectedText, 70)}`, "selection", selectionId);

  return { selection: getSelection(selectionId) };
}

export function createMarkup(input: unknown) {
  const parsed = createMarkupSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const markupId = id("mrk");

  db.prepare(`
    insert into markups (id, project_id, target_kind, target_id, markup_type, selected_text, body, color, anchor_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    markupId,
    parsed.projectId,
    parsed.targetKind,
    parsed.targetId ?? null,
    parsed.markupType,
    parsed.selectedText ?? null,
    parsed.body,
    parsed.color,
    json(parsed.anchorJson || {}),
    timestamp,
    timestamp
  );

  recordActivity(parsed.projectId, "markup_created", `Created ${parsed.markupType} on ${parsed.targetKind}`, "markup", markupId);

  return { markup: rowMarkup(db.prepare("select * from markups where id = ?").get(markupId) as Row) };
}

export function createTask(input: unknown) {
  const parsed = createTaskSchema.parse(input);
  const db = getDb();
  const timestamp = nowIso();
  const taskId = id("tsk");

  db.prepare(`
    insert into tasks (id, project_id, title, status, source_ref_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `).run(
    taskId,
    parsed.projectId,
    parsed.title,
    "open",
    json(parsed.sourceRefJson || {}),
    timestamp,
    timestamp
  );

  recordActivity(parsed.projectId, "task_created", `Created task: ${parsed.title}`, "task", taskId);

  return { task: rowTask(db.prepare("select * from tasks where id = ?").get(taskId) as Row) };
}

export function createNote(input: unknown) {
  const parsed = createNoteSchema.parse(input);
  getProject(parsed.projectId);
  if (parsed.selectionId) {
    const selection = getSelection(parsed.selectionId);
    if (selection.projectId !== parsed.projectId) {
      throw new Error("Invalid selection for project");
    }
  }

  const db = getDb();
  const timestamp = nowIso();
  const noteId = id("not");
  const firstLine = (parsed.content || "").split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "Notebook note";
  const title = parsed.title?.trim() || `Note: ${clampText(firstLine, 64)}`;

  db.prepare(`
    insert into notes (id, project_id, selection_id, title, content, body, format, metadata_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    noteId,
    parsed.projectId,
    parsed.selectionId ?? null,
    title,
    parsed.content,
    parsed.content,
    parsed.format,
    json(parsed.metadataJson || {}),
    timestamp,
    timestamp
  );

  recordActivity(parsed.projectId, "note_created", `Created note: ${clampText(title, 80)}`, "note", noteId);

  return { note: rowNote(db.prepare("select * from notes where id = ?").get(noteId) as Row) };
}

export function updateTask(taskId: string, input: unknown) {
  const parsed = updateTaskSchema.parse(input);
  const db = getDb();
  const current = db.prepare("select * from tasks where id = ?").get(taskId) as Row | undefined;
  if (!current) throw new Error("Task not found");
  db.prepare("update tasks set status = ?, updated_at = ? where id = ?").run(parsed.status, nowIso(), taskId);
  return { task: rowTask(db.prepare("select * from tasks where id = ?").get(taskId) as Row) };
}

export async function createNoteFromSelection(selectionId: string) {
  const selection = getSelection(selectionId);
  const db = getDb();
  const timestamp = nowIso();
  const noteId = id("not");

  db.prepare(`
    insert into notes (id, project_id, selection_id, title, content, body, format, metadata_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    noteId,
    selection.projectId,
    selectionId,
    `Note on: ${clampText(selection.selectedText, 40)}`,
    selection.selectedText,
    "",
    "markdown",
    json({}),
    timestamp,
    timestamp
  );

  recordActivity(selection.projectId, "note_created", "Created note from selection", "note", noteId);

  return { note: rowNote(db.prepare("select * from notes where id = ?").get(noteId) as Row) };
}

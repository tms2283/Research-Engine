/**
 * POP → Scholar capture seam.
 *
 * POP (OS/web surfaces) captures selections; Scholar is the notebook dashboard
 * and knowledge store. This module persists captures as real sources + notes
 * in a project (default: "POP Inbox"), not stub acknowledgements.
 */
import { z } from "zod";
import { getDb } from "../db/index";
import { createProject, getProject, listProjects } from "./projects";
import { ingestSource } from "./ingestion";
import { createNote, createSelection } from "./interaction";
import { clampText } from "./common";
import { createResearchLine, listResearchLines, pinToResearchLine } from "./researchLines";

export const popCaptureSchema = z.object({
  verb: z.enum(["save", "extract", "note", "explain"]).default("save"),
  text: z.string().min(1).max(200_000),
  projectId: z.string().min(1).optional(),
  title: z.string().max(300).optional(),
  url: z.string().max(2000).optional().nullable(),
  originKind: z.enum(["web", "os", "canvas"]).optional(),
  originSig: z.string().max(2000).optional(),
  pageTitle: z.string().max(500).optional(),
  appId: z.string().max(120).optional(),
  windowTitle: z.string().max(500).optional(),
  selectionText: z.string().max(12_000).optional(),
  pinToLine: z.boolean().optional(),
  researchLineId: z.string().min(1).optional(),
  anchorJson: z.record(z.string(), z.unknown()).optional()
});

const INBOX_NAME = "POP Inbox";

export async function ensurePopInboxProject(): Promise<string> {
  const projects = await listProjects();
  const existing = projects.find((p) => p.name === INBOX_NAME && !p.archivedAt);
  if (existing) return existing.id;
  const created = createProject({
    name: INBOX_NAME,
    description: "OS-wide and in-page captures from POP (selections, extracts, notes).",
    defaultDepth: "student",
    autonomyLevel: "guided",
    egressMode: "local_only"
  });
  return created.id;
}

function resolveHttpUri(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return undefined;
}

export async function captureFromPop(input: unknown) {
  const parsed = popCaptureSchema.parse(input);
  const projectId = parsed.projectId || (await ensurePopInboxProject());
  getProject(projectId); // throw if missing when explicit id passed

  const httpUri = resolveHttpUri(parsed.url);
  const verbLabel =
    parsed.verb === "extract" ? "Extract" : parsed.verb === "explain" ? "Explain" : "Capture";
  const title =
    parsed.title?.trim() ||
    parsed.pageTitle?.trim() ||
    (parsed.appId
      ? `${verbLabel} · ${parsed.appId}${parsed.windowTitle ? `: ${parsed.windowTitle}` : ""}`
      : clampText(parsed.selectionText || parsed.text, 80));

  const kind = httpUri ? "web" : "text";
  const ingested = await ingestSource({
    projectId,
    kind,
    title,
    uri: httpUri ?? null,
    content: parsed.text,
    trustLabel: "user_note",
    metadata: {
      pop: true,
      popVerb: parsed.verb,
      originKind: parsed.originKind ?? (httpUri ? "web" : "os"),
      originSig: parsed.originSig ?? parsed.url ?? null,
      appId: parsed.appId ?? null,
      windowTitle: parsed.windowTitle ?? null,
      selectionText: parsed.selectionText ?? null,
      capturedAt: new Date().toISOString()
    }
  });

  const documentId = ingested.document.id;
  const selectedText = (parsed.selectionText || parsed.text).slice(0, 12_000);
  const { selection } = await createSelection({
    projectId,
    documentId,
    selectedText,
    charStart: 0,
    charEnd: selectedText.length,
    contextBefore: "",
    contextAfter: "",
    anchorJson: {
      ...(parsed.anchorJson || {}),
      originKind: parsed.originKind,
      originSig: parsed.originSig,
      popVerb: parsed.verb
    }
  });

  const noteTitle =
    parsed.verb === "extract"
      ? `Extract: ${clampText(title, 64)}`
      : parsed.verb === "explain"
        ? `Explain: ${clampText(selectedText, 64)}`
        : `Note: ${clampText(selectedText, 64)}`;

  const { note } = createNote({
    projectId,
    selectionId: selection.id,
    title: noteTitle,
    content: parsed.text,
    format: "markdown",
    metadataJson: {
      pop: true,
      popVerb: parsed.verb,
      sourceId: ingested.source.id,
      documentId,
      originKind: parsed.originKind,
      originSig: parsed.originSig,
      selectionText: parsed.selectionText ?? null
    }
  });

  let researchLineId: string | null = null;
  const shouldPin = parsed.pinToLine === true || parsed.verb === "explain" || Boolean(parsed.researchLineId);
  if (shouldPin) {
    researchLineId = parsed.researchLineId ?? ensurePopCapturesLine(projectId);
    try {
      pinToResearchLine(researchLineId, {
        refKind: "note",
        refId: note.id,
        excerpt: clampText(selectedText, 280),
        citationLabel: noteTitle,
        pinnedBy: "tool"
      });
    } catch {
      researchLineId = null;
    }
  }

  return {
    saved: true,
    projectId,
    source: ingested.source,
    document: ingested.document,
    selection,
    note,
    researchLineId,
    scholarUrl: `http://127.0.0.1:5177/?project=${projectId}`
  };
}

function ensurePopCapturesLine(projectId: string): string {
  const existing = listResearchLines(projectId).lines.find(
    (line) => line.title === "POP Captures" && line.status !== "archived"
  );
  if (existing) return existing.id;
  return createResearchLine({
    projectId,
    title: "POP Captures",
    goal: "OS-wide Explain/Save captures from POP"
  }).line.id;
}

/** Back-compat wrapper for legacy vault/save-selection body shape. */
export async function saveSelectionToVault(body: Record<string, unknown>) {
  const text = String(body.text || body.selectedText || "").trim();
  if (!text) {
    throw new Error("text is required");
  }
  return captureFromPop({
    verb: "save",
    text,
    projectId: typeof body.projectId === "string" ? body.projectId : undefined,
    url: typeof body.url === "string" ? body.url : undefined,
    pageTitle: typeof body.pageTitle === "string" ? body.pageTitle : undefined,
    originKind: body.originKind === "os" || body.originKind === "web" || body.originKind === "canvas"
      ? body.originKind
      : undefined,
    originSig: typeof body.originSig === "string" ? body.originSig : undefined,
    appId: typeof body.appId === "string" ? body.appId : undefined,
    windowTitle: typeof body.windowTitle === "string" ? body.windowTitle : undefined,
    anchorJson: typeof body.anchorJson === "object" && body.anchorJson ? (body.anchorJson as Record<string, unknown>) : undefined
  });
}

/** Test helper: inbox exists after ensure. */
export function popInboxExists(): boolean {
  const row = getDb()
    .prepare("select id from projects where name = ? and archived_at is null")
    .get(INBOX_NAME) as { id: string } | undefined;
  return Boolean(row);
}

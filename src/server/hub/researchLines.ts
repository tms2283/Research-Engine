import { z } from "zod";
import { getDb, json, nowIso, parseJson } from "../db/index";
import { id } from "./common";
import {
  createResearchLineSchema,
  pinToResearchLineSchema,
  researchLineNodeSchema,
  updateResearchLineSchema
} from "../../shared/contracts";

export type PinRefKind = "passage" | "claim" | "source" | "artifact" | "graph_node" | "note";
export type AnchorHealth = "bound" | "missing";
export type LineView = "pins" | "outline" | "todos" | "gaps" | "log" | "compact" | "full";

const DEFAULT_BUDGET = {
  maxEgressBytes: 250_000,
  maxCloudCalls: 20,
  maxCaptureJobs: 5,
  autonomy: "guided" as const
};

function touchLine(lineId: string) {
  getDb().prepare("update research_lines set updated_at = ? where id = ?").run(nowIso(), lineId);
}

function appendEvent(lineId: string, kind: string, message: string, payload: Record<string, unknown> = {}) {
  getDb().prepare(`
    insert into research_line_events (id, line_id, kind, message, payload_json, created_at)
    values (?, ?, ?, ?, ?, ?)
  `).run(id("rlev"), lineId, kind, message, json(payload), nowIso());
}

function resolvePinAnchor(refKind: PinRefKind, refId: string): { health: AnchorHealth; excerpt: string; citationLabel: string } {
  const db = getDb();
  if (refKind === "passage") {
    const row = db.prepare(`
      select p.content, coalesce(p.heading, s.title) as label
      from passages p join sources s on s.id = p.source_id
      where p.id = ?
    `).get(refId) as { content: string; label: string } | undefined;
    if (!row) return { health: "missing", excerpt: "", citationLabel: refId };
    return { health: "bound", excerpt: row.content.slice(0, 280), citationLabel: row.label || refId };
  }
  if (refKind === "source") {
    const row = db.prepare("select title, summary from sources where id = ?").get(refId) as { title: string; summary: string | null } | undefined;
    if (!row) return { health: "missing", excerpt: "", citationLabel: refId };
    return { health: "bound", excerpt: (row.summary || row.title).slice(0, 280), citationLabel: row.title };
  }
  if (refKind === "claim") {
    const row = db.prepare("select claim_text from claims where id = ?").get(refId) as { claim_text: string } | undefined;
    if (!row) return { health: "missing", excerpt: "", citationLabel: refId };
    return { health: "bound", excerpt: row.claim_text.slice(0, 280), citationLabel: "claim" };
  }
  if (refKind === "artifact") {
    const row = db.prepare("select title, content from artifacts where id = ?").get(refId) as { title: string; content: string } | undefined;
    if (!row) return { health: "missing", excerpt: "", citationLabel: refId };
    return { health: "bound", excerpt: row.content.slice(0, 280), citationLabel: row.title };
  }
  if (refKind === "graph_node") {
    const row = db.prepare("select label from graph_nodes where id = ?").get(refId) as { label: string } | undefined;
    if (!row) return { health: "missing", excerpt: "", citationLabel: refId };
    return { health: "bound", excerpt: row.label, citationLabel: row.label };
  }
  if (refKind === "note") {
    const row = db.prepare("select content from notes where id = ?").get(refId) as { content: string } | undefined;
    if (!row) return { health: "missing", excerpt: "", citationLabel: refId };
    return { health: "bound", excerpt: row.content.slice(0, 280), citationLabel: "note" };
  }
  return { health: "missing", excerpt: "", citationLabel: refId };
}

function mapLine(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    title: String(row.title),
    goal: String(row.goal || ""),
    status: String(row.status) as "active" | "paused" | "archived",
    budget: parseJson(String(row.budget_json || "{}"), DEFAULT_BUDGET),
    metadata: parseJson(String(row.metadata_json || "{}"), {}),
    epistemicObjectId: row.epistemic_object_id ? String(row.epistemic_object_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapPin(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    lineId: String(row.line_id),
    refKind: String(row.ref_kind) as PinRefKind,
    refId: String(row.ref_id),
    excerpt: String(row.excerpt || ""),
    citationLabel: String(row.citation_label || ""),
    rank: Number(row.rank || 0),
    pinnedBy: String(row.pinned_by || "user"),
    anchorHealth: String(row.anchor_health || "bound") as AnchorHealth,
    clientOpId: row.client_op_id ? String(row.client_op_id) : null,
    createdAt: String(row.created_at)
  };
}

function mapNode(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    lineId: String(row.line_id),
    kind: String(row.kind),
    content: String(row.content),
    status: String(row.status),
    parentId: row.parent_id ? String(row.parent_id) : null,
    rank: Number(row.rank || 0),
    source: String(row.source || "user"),
    weight: Number(row.weight || 1),
    links: parseJson(String(row.links_json || "[]"), [] as Array<{ to: string; relation: string }>),
    tags: parseJson(String(row.tags_json || "[]"), [] as string[]),
    clientOpId: row.client_op_id ? String(row.client_op_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function listResearchLines(projectId: string) {
  const rows = getDb().prepare(`
    select * from research_lines where project_id = ? order by updated_at desc
  `).all(projectId) as Array<Record<string, unknown>>;
  return { lines: rows.map(mapLine) };
}

export function createResearchLine(input: unknown) {
  const parsed = createResearchLineSchema.parse(input);
  const timestamp = nowIso();
  const lineId = id("rline");
  const budget = { ...DEFAULT_BUDGET, ...(parsed.budget || {}) };
  getDb().prepare(`
    insert into research_lines (id, project_id, title, goal, status, budget_json, metadata_json, created_at, updated_at)
    values (?, ?, ?, ?, 'active', ?, '{}', ?, ?)
  `).run(lineId, parsed.projectId, parsed.title, parsed.goal || "", json(budget), timestamp, timestamp);
  appendEvent(lineId, "line_created", `Created research line “${parsed.title}”`, { goal: parsed.goal || "" });
  return getResearchLine(lineId, "full");
}

export function updateResearchLine(lineId: string, input: unknown) {
  const parsed = updateResearchLineSchema.parse(input);
  const existing = getDb().prepare("select * from research_lines where id = ?").get(lineId) as Record<string, unknown> | undefined;
  if (!existing) throw new Error("Research line not found");
  const title = parsed.title ?? String(existing.title);
  const goal = parsed.goal ?? String(existing.goal || "");
  const status = parsed.status ?? String(existing.status);
  const budget = parsed.budget
    ? { ...parseJson(String(existing.budget_json || "{}"), DEFAULT_BUDGET), ...parsed.budget }
    : parseJson(String(existing.budget_json || "{}"), DEFAULT_BUDGET);
  const metadata = {
    ...parseJson(String(existing.metadata_json || "{}"), {} as Record<string, unknown>),
    ...(parsed.linkedProjectIds ? { linkedProjectIds: parsed.linkedProjectIds } : {})
  };
  let epistemicObjectId =
    existing.epistemic_object_id != null ? String(existing.epistemic_object_id) : null;
  if (parsed.epistemicObjectId !== undefined) {
    epistemicObjectId = parsed.epistemicObjectId;
    if (epistemicObjectId) {
      const eo = getDb().prepare("select id, project_id from epistemic_objects where id = ?").get(epistemicObjectId) as
        | { id: string; project_id: string }
        | undefined;
      if (!eo || eo.project_id !== String(existing.project_id)) {
        throw new Error("Epistemic object (Claim) not found in this project");
      }
      getDb().prepare("update epistemic_objects set research_line_id = ?, updated_at = ? where id = ?")
        .run(lineId, nowIso(), epistemicObjectId);
    } else if (existing.epistemic_object_id) {
      getDb().prepare(`
        update epistemic_objects set research_line_id = null, updated_at = ? where id = ? and research_line_id = ?
      `).run(nowIso(), String(existing.epistemic_object_id), lineId);
    }
  }
  getDb().prepare(`
    update research_lines set title = ?, goal = ?, status = ?, budget_json = ?, metadata_json = ?, epistemic_object_id = ?, updated_at = ? where id = ?
  `).run(title, goal, status, json(budget), json(metadata), epistemicObjectId, nowIso(), lineId);
  appendEvent(lineId, "line_updated", "Research line updated", {
    title,
    status,
    linkedProjectIds: parsed.linkedProjectIds,
    epistemicObjectId
  });
  return getResearchLine(lineId, "full");
}

export function pinToResearchLine(lineId: string, input: unknown) {
  const parsed = pinToResearchLineSchema.parse(input);
  const line = getDb().prepare("select id, project_id from research_lines where id = ?").get(lineId) as { id: string; project_id: string } | undefined;
  if (!line) throw new Error("Research line not found");

  if (parsed.clientOpId) {
    const prior = getDb().prepare(`
      select * from research_line_pins where line_id = ? and client_op_id = ?
    `).get(lineId, parsed.clientOpId) as Record<string, unknown> | undefined;
    if (prior) {
      return { pin: mapPin(prior), created: false, delta: { pinsAdded: 0 } };
    }
  }

  const resolved = resolvePinAnchor(parsed.refKind, parsed.refId);
  const excerpt = parsed.excerpt?.trim() || resolved.excerpt;
  const citationLabel = parsed.citationLabel?.trim() || resolved.citationLabel;
  const pinId = id("rlpin");
  const rank = parsed.rank ?? (getDb().prepare("select count(*) as c from research_line_pins where line_id = ?").get(lineId) as { c: number }).c;
  getDb().prepare(`
    insert into research_line_pins (id, line_id, ref_kind, ref_id, excerpt, citation_label, rank, pinned_by, anchor_health, client_op_id, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    pinId,
    lineId,
    parsed.refKind,
    parsed.refId,
    excerpt,
    citationLabel,
    rank,
    parsed.pinnedBy || "user",
    resolved.health,
    parsed.clientOpId ?? null,
    nowIso()
  );
  touchLine(lineId);
  appendEvent(lineId, "pin_added", `Pinned ${parsed.refKind} ${citationLabel}`, {
    pinId,
    refKind: parsed.refKind,
    refId: parsed.refId,
    anchorHealth: resolved.health
  });
  const pin = mapPin(getDb().prepare("select * from research_line_pins where id = ?").get(pinId) as Record<string, unknown>);
  return { pin, created: true, delta: { pinsAdded: 1, anchorHealth: resolved.health } };
}

export function addResearchLineNode(lineId: string, input: unknown) {
  const parsed = researchLineNodeSchema.parse(input);
  const line = getDb().prepare("select id from research_lines where id = ?").get(lineId) as { id: string } | undefined;
  if (!line) throw new Error("Research line not found");

  if (parsed.clientOpId) {
    const prior = getDb().prepare(`
      select * from research_line_nodes where line_id = ? and client_op_id = ?
    `).get(lineId, parsed.clientOpId) as Record<string, unknown> | undefined;
    if (prior) return { node: mapNode(prior), created: false, delta: { nodesAdded: 0 } };
  }

  const nodeId = id("rlnod");
  const rank = parsed.rank ?? (getDb().prepare("select count(*) as c from research_line_nodes where line_id = ?").get(lineId) as { c: number }).c;
  const timestamp = nowIso();
  getDb().prepare(`
    insert into research_line_nodes (id, line_id, kind, content, status, parent_id, rank, source, weight, links_json, tags_json, client_op_id, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    nodeId,
    lineId,
    parsed.kind,
    parsed.content,
    parsed.status || "active",
    parsed.parentId ?? null,
    rank,
    parsed.source || "user",
    parsed.weight ?? 1,
    json(parsed.links || []),
    json(parsed.tags || []),
    parsed.clientOpId ?? null,
    timestamp,
    timestamp
  );
  touchLine(lineId);
  appendEvent(lineId, "node_added", `Added ${parsed.kind}`, { nodeId, kind: parsed.kind });
  const node = mapNode(getDb().prepare("select * from research_line_nodes where id = ?").get(nodeId) as Record<string, unknown>);
  return { node, created: true, delta: { nodesAdded: 1 } };
}

export function getResearchLine(lineId: string, view: LineView = "full") {
  const row = getDb().prepare("select * from research_lines where id = ?").get(lineId) as Record<string, unknown> | undefined;
  if (!row) throw new Error("Research line not found");
  const line = mapLine(row);
  const pins = (getDb().prepare("select * from research_line_pins where line_id = ? order by rank, created_at").all(lineId) as Array<Record<string, unknown>>).map(mapPin);
  // Refresh anchor health cheaply for bound pins that may have been deleted
  const refreshedPins = pins.map((pin) => {
    if (pin.anchorHealth === "missing") return pin;
    const resolved = resolvePinAnchor(pin.refKind, pin.refId);
    if (resolved.health !== pin.anchorHealth) {
      getDb().prepare("update research_line_pins set anchor_health = ? where id = ?").run(resolved.health, pin.id);
      return { ...pin, anchorHealth: resolved.health };
    }
    return pin;
  });
  const nodes = (getDb().prepare("select * from research_line_nodes where line_id = ? order by rank, created_at").all(lineId) as Array<Record<string, unknown>>).map(mapNode);
  const events = (getDb().prepare("select * from research_line_events where line_id = ? order by created_at desc limit 80").all(lineId) as Array<Record<string, unknown>>).map((event) => ({
    id: String(event.id),
    kind: String(event.kind),
    message: String(event.message),
    payload: parseJson(String(event.payload_json || "{}"), {}),
    createdAt: String(event.created_at)
  }));

  if (view === "pins") return { line, pins: refreshedPins };
  if (view === "outline") {
    return {
      line,
      outline: nodes.filter((node) => ["goal", "question", "outline_item", "finding", "decision"].includes(node.kind))
    };
  }
  if (view === "todos") {
    return { line, todos: nodes.filter((node) => node.kind === "todo") };
  }
  if (view === "gaps") {
    return { line, gaps: nodes.filter((node) => node.kind === "gap") };
  }
  if (view === "log") return { line, events };

  if (view === "compact") {
    // Token-optimized pack for LLM context
    const claim = line.epistemicObjectId
      ? (() => {
          const eo = getDb().prepare(`
            select id, title, thesis_text, rung, status from epistemic_objects where id = ?
          `).get(line.epistemicObjectId) as
            | { id: string; title: string; thesis_text: string; rung: string; status: string }
            | undefined;
          if (!eo) return null;
          return {
            id: eo.id,
            displayLabel: "Claim" as const,
            title: eo.title,
            thesisText: eo.thesis_text,
            rung: eo.rung,
            status: eo.status
          };
        })()
      : null;
    return {
      line: {
        id: line.id,
        projectId: line.projectId,
        title: line.title,
        goal: line.goal,
        status: line.status,
        budget: line.budget,
        epistemicObjectId: line.epistemicObjectId
      },
      claim,
      pins: refreshedPins.map((pin) => ({
        id: pin.id,
        refKind: pin.refKind,
        refId: pin.refId,
        citationLabel: pin.citationLabel,
        anchorHealth: pin.anchorHealth,
        excerpt: pin.excerpt.slice(0, 120)
      })),
      outline: nodes
        .filter((node) => ["goal", "question", "outline_item", "finding", "decision"].includes(node.kind))
        .map((node) => ({ id: node.id, kind: node.kind, content: node.content.slice(0, 160), status: node.status })),
      todos: nodes
        .filter((node) => node.kind === "todo")
        .map((node) => ({ id: node.id, content: node.content.slice(0, 120), status: node.status })),
      gaps: nodes
        .filter((node) => node.kind === "gap")
        .map((node) => ({ id: node.id, content: node.content.slice(0, 120), status: node.status })),
      recentEvents: events.slice(0, 12).map((event) => ({ kind: event.kind, message: event.message, createdAt: event.createdAt }))
    };
  }

  return { line, pins: refreshedPins, nodes, events };
}

export const researchLineViewSchema = z.enum(["pins", "outline", "todos", "gaps", "log", "compact", "full"]);

export interface LineAttachDelta {
  eventsLogged: number;
  pinsAdded: number;
  nodesAdded: number;
}

/**
 * Attach a Concierge turn to a Research Line: glass-box log + optional passage pins.
 * Never throws for missing related passages; reports honest anchor health via pin API.
 */
export function attachConciergeTurnToLine(
  lineId: string,
  turn: {
    id: string;
    intent: string;
    input: string;
    answerMarkdown?: string | null;
    refusal?: { reason: string };
    related?: Array<{ passageId: string; title?: string; content?: string }>;
  },
  options?: { pinRelated?: boolean; maxPins?: number }
): LineAttachDelta {
  const line = getDb().prepare("select id from research_lines where id = ?").get(lineId) as { id: string } | undefined;
  if (!line) throw new Error("Research line not found");

  let eventsLogged = 0;
  let pinsAdded = 0;
  let nodesAdded = 0;

  appendEvent(lineId, "concierge_turn", `${turn.intent.toUpperCase()}: ${turn.input.slice(0, 160)}`, {
    turnId: turn.id,
    intent: turn.intent,
    refused: Boolean(turn.refusal)
  });
  eventsLogged += 1;

  if (turn.refusal) {
    appendEvent(lineId, "concierge_refusal", turn.refusal.reason.slice(0, 300), { turnId: turn.id });
    eventsLogged += 1;
  } else if (turn.answerMarkdown) {
    addResearchLineNode(lineId, {
      kind: turn.intent === "research" ? "outline_item" : "finding",
      content: turn.answerMarkdown.slice(0, 500),
      source: "agent",
      status: "active",
      clientOpId: `concierge-finding-${turn.id}`
    });
    nodesAdded += 1;
  }

  if (options?.pinRelated !== false && turn.related?.length) {
    const limit = options?.maxPins ?? 5;
    for (const related of turn.related.slice(0, limit)) {
      const result = pinToResearchLine(lineId, {
        refKind: "passage",
        refId: related.passageId,
        excerpt: related.content?.slice(0, 280),
        citationLabel: related.title,
        pinnedBy: "agent",
        clientOpId: `concierge-pin-${turn.id}-${related.passageId}`
      });
      if (result.created) pinsAdded += 1;
    }
  }

  touchLine(lineId);
  return { eventsLogged, pinsAdded, nodesAdded };
}

export function resolveActiveResearchLineId(projectId: string, preferredId?: string | null): string | null {
  if (preferredId) {
    const row = getDb().prepare("select id from research_lines where id = ? and project_id = ?").get(preferredId, projectId) as { id: string } | undefined;
    if (row) return row.id;
  }
  const active = getDb().prepare(`
    select id from research_lines where project_id = ? and status = 'active' order by updated_at desc limit 1
  `).get(projectId) as { id: string } | undefined;
  return active?.id ?? null;
}

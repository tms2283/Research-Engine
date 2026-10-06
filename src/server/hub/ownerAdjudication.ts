import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { getDb } from "../db";
import { claimVersionId } from "./epistemicObjects";
import type { OwnerAdjudicationReceipt } from "./epistemicPolicy";

/** A terminal adjudication is intentionally not an owner preference or endorsement. */
export type OwnerAdjudicationOutcome = "accepted" | "rejected" | "inconclusive";
export type OwnerAdjudicationStatus = "open" | "terminal";

export interface OwnerAdjudicationEvidence {
  locator: string;
  description: string;
  digest?: string;
}

export interface CreateOwnerAdjudicationInput {
  projectId: string;
  claimId: string;
  claimVersionId: string;
  /** Must identify the owner via a trusted human identity authority. */
  assignedOwnerId: string;
  prompt: string;
  assignmentProvenanceLocator: string;
}

export interface ResolveOwnerAdjudicationInput {
  projectId: string;
  taskId: string;
  /** The persisted assignee must be the actor; callers cannot select another owner. */
  actorOwnerId: string;
  outcome: OwnerAdjudicationOutcome;
  evidence: OwnerAdjudicationEvidence[];
  provenanceLocator: string;
}

export interface OwnerAdjudicationTask {
  id: string;
  projectId: string;
  claimId: string;
  claimVersionId: string;
  assignedOwnerId: string;
  prompt: string;
  assignmentProvenanceLocator: string;
  status: OwnerAdjudicationStatus;
  terminal: {
    outcome: OwnerAdjudicationOutcome;
    evidence: OwnerAdjudicationEvidence[];
    provenanceLocator: string;
    resolvedAt: string;
  } | null;
  createdAt: string;
  assignedAt: string;
}

export interface OwnerAdjudicationAuditEvent {
  id: string;
  taskId: string;
  sequence: number;
  kind: "created" | "assigned" | "terminal";
  payload: Record<string, unknown>;
  createdAt: string;
}

/** A policy receipt is issued only for terminal, conclusive human outcomes. */
export interface OwnerOutcomeReceipt extends OwnerAdjudicationReceipt {
  decisionKind: "outcome";
  outcome: "accepted" | "rejected";
  adjudicationOutcome: "accepted" | "rejected";
  taskId: string;
  evidence: OwnerAdjudicationEvidence[];
  resolvedAt: string;
}

/**
 * Authentication/identity belongs outside this ledger. Requiring this authority
 * prevents an agent from merely asserting that an arbitrary string is human.
 */
export interface HumanOwnerIdentityAuthority {
  assertHumanOwner(ownerId: string): void;
}

export interface OwnerAdjudicationLedgerOptions {
  db?: Database.Database;
  now?: () => Date | string;
  idFactory?: () => string;
  humanOwnerIdentityAuthority: HumanOwnerIdentityAuthority;
}

interface TaskRow {
  id: string;
  project_id: string;
  epistemic_object_id: string;
  claim_version_id: string;
  assigned_owner_id: string;
  prompt: string;
  assignment_provenance_locator: string;
  status: OwnerAdjudicationStatus;
  terminal_outcome: OwnerAdjudicationOutcome | null;
  terminal_evidence_json: string | null;
  terminal_provenance_locator: string | null;
  created_at: string;
  assigned_at: string;
  resolved_at: string | null;
}

const OUTCOMES: ReadonlySet<OwnerAdjudicationOutcome> = new Set(["accepted", "rejected", "inconclusive"]);

function requiredText(value: unknown, label: string, minimum = 1): string {
  if (typeof value !== "string" || value.trim().length < minimum) {
    throw new Error(`${label} must contain at least ${minimum} non-whitespace character${minimum === 1 ? "" : "s"}`);
  }
  return value.trim();
}

function durableLocator(value: unknown, label: string): string {
  const text = requiredText(value, label);
  let protocol: string;
  try {
    protocol = new URL(text).protocol;
  } catch {
    throw new Error(`${label} must be a durable HTTPS or URN locator`);
  }
  if (protocol !== "https:" && protocol !== "urn:") {
    throw new Error(`${label} must be a durable HTTPS or URN locator`);
  }
  return text;
}

function isoInstant(value: unknown, label: string): string {
  const text = requiredText(value, label);
  const epoch = Date.parse(text);
  if (!Number.isFinite(epoch)) throw new Error(`${label} must be a valid ISO timestamp`);
  return new Date(epoch).toISOString();
}

function normalizeEvidence(value: unknown): OwnerAdjudicationEvidence[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("Terminal adjudication requires at least one evidence locator");
  }
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error(`Evidence ${index + 1} is invalid`);
    const candidate = item as Partial<OwnerAdjudicationEvidence>;
    const evidence: OwnerAdjudicationEvidence = {
      locator: durableLocator(candidate.locator, `Evidence ${index + 1} locator`),
      description: requiredText(candidate.description, `Evidence ${index + 1} description`, 3)
    };
    if (candidate.digest !== undefined) evidence.digest = requiredText(candidate.digest, `Evidence ${index + 1} digest`, 6);
    return evidence;
  });
}

function parseEvidence(value: string | null): OwnerAdjudicationEvidence[] {
  if (!value) throw new Error("Terminal adjudication evidence is missing");
  try {
    return normalizeEvidence(JSON.parse(value));
  } catch (error) {
    throw new Error(error instanceof Error && /Evidence/.test(error.message)
      ? `Terminal adjudication evidence is corrupt: ${error.message}`
      : "Terminal adjudication evidence is corrupt");
  }
}

function toTask(row: TaskRow): OwnerAdjudicationTask {
  const terminal = row.status === "terminal"
    ? {
        outcome: row.terminal_outcome ?? (() => { throw new Error("Terminal adjudication outcome is missing"); })(),
        evidence: parseEvidence(row.terminal_evidence_json),
        provenanceLocator: requiredText(row.terminal_provenance_locator, "Terminal adjudication provenance locator"),
        resolvedAt: isoInstant(row.resolved_at, "Terminal adjudication resolved time")
      }
    : null;
  return {
    id: row.id,
    projectId: row.project_id,
    claimId: row.epistemic_object_id,
    claimVersionId: row.claim_version_id,
    assignedOwnerId: row.assigned_owner_id,
    prompt: row.prompt,
    assignmentProvenanceLocator: row.assignment_provenance_locator,
    status: row.status,
    terminal,
    createdAt: isoInstant(row.created_at, "Task creation time"),
    assignedAt: isoInstant(row.assigned_at, "Task assignment time")
  };
}

export class OwnerAdjudicationLedger {
  private readonly db: Database.Database;
  private readonly clock: () => Date | string;
  private readonly idFactory: () => string;
  private readonly identityAuthority: HumanOwnerIdentityAuthority;

  constructor(options: OwnerAdjudicationLedgerOptions) {
    if (!options?.humanOwnerIdentityAuthority || typeof options.humanOwnerIdentityAuthority.assertHumanOwner !== "function") {
      throw new Error("Owner adjudication requires a trusted human owner identity authority");
    }
    this.db = options.db ?? getDb();
    this.clock = options.now ?? (() => new Date());
    this.idFactory = options.idFactory ?? randomUUID;
    this.identityAuthority = options.humanOwnerIdentityAuthority;
  }

  private nowIso(): string {
    const supplied = this.clock();
    const instant = supplied instanceof Date ? supplied : new Date(supplied);
    if (!Number.isFinite(instant.getTime())) throw new Error("Ledger clock returned an invalid instant");
    return instant.toISOString();
  }

  private assertHumanOwner(ownerId: unknown): string {
    const normalized = requiredText(ownerId, "Human owner identity", 3);
    this.identityAuthority.assertHumanOwner(normalized);
    return normalized;
  }

  private row(taskId: string): TaskRow {
    const id = requiredText(taskId, "Owner adjudication task id");
    const row = this.db.prepare("select * from owner_adjudication_tasks where id = ?").get(id) as TaskRow | undefined;
    if (!row) throw new Error("Owner adjudication task not found");
    return row;
  }

  private boundRow(projectId: string, taskId: string): TaskRow {
    const project = requiredText(projectId, "Project id");
    const row = this.row(taskId);
    if (row.project_id !== project) throw new Error("Owner adjudication task does not have the exact requested project binding");
    return row;
  }

  private assertCurrentClaimBinding(row: Pick<TaskRow, "project_id" | "epistemic_object_id" | "claim_version_id">) {
    const current = this.db.prepare("select project_id, thesis_text from epistemic_objects where id = ?")
      .get(row.epistemic_object_id) as { project_id: string; thesis_text: string } | undefined;
    if (!current || current.project_id !== row.project_id
      || claimVersionId(current.thesis_text) !== row.claim_version_id) {
      throw new Error("Owner adjudication no longer binds the epistemic object's exact current claim version");
    }
  }

  private appendEvent(taskId: string, sequence: number, kind: OwnerAdjudicationAuditEvent["kind"], payload: Record<string, unknown>, at: string) {
    this.db.prepare(`
      insert into owner_adjudication_events (id, owner_adjudication_task_id, sequence, kind, payload_json, created_at)
      values (?, ?, ?, ?, ?, ?)
    `).run(`${taskId}:event:${sequence}`, taskId, sequence, kind, JSON.stringify(payload), at);
  }

  create(input: CreateOwnerAdjudicationInput): OwnerAdjudicationTask {
    const projectId = requiredText(input.projectId, "Project id");
    const claimId = requiredText(input.claimId, "Epistemic object id");
    const claimVersionId = requiredText(input.claimVersionId, "Claim version id", 8);
    const assignedOwnerId = this.assertHumanOwner(input.assignedOwnerId);
    const prompt = requiredText(input.prompt, "Adjudication prompt", 12);
    const assignmentProvenanceLocator = durableLocator(input.assignmentProvenanceLocator, "Assignment provenance locator");
    const binding = this.db.prepare("select project_id, thesis_text from epistemic_objects where id = ?")
      .get(claimId) as { project_id: string; thesis_text: string } | undefined;
    if (!binding || binding.project_id !== projectId) {
      throw new Error("Owner adjudication requires an exact project and epistemic-object binding");
    }
    if (claimVersionId !== claimVersionIdFor(binding.thesis_text)) {
      throw new Error("Owner adjudication claim version must exactly match the epistemic object's current thesis");
    }
    const taskId = requiredText(this.idFactory(), "Generated owner adjudication task id");
    const now = this.nowIso();
    this.db.transaction(() => {
      this.db.prepare(`
        insert into owner_adjudication_tasks (
          id, project_id, epistemic_object_id, claim_version_id, assigned_owner_id, prompt,
          assignment_provenance_locator, status, created_at, assigned_at
        ) values (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
      `).run(taskId, projectId, claimId, claimVersionId, assignedOwnerId, prompt, assignmentProvenanceLocator, now, now);
      this.appendEvent(taskId, 1, "created", {
        claim: { claimId, versionId: claimVersionId }, prompt, assignmentProvenanceLocator
      }, now);
      this.appendEvent(taskId, 2, "assigned", { assignedOwnerId }, now);
    })();
    return this.get(taskId);
  }

  get(taskId: string): OwnerAdjudicationTask {
    return toTask(this.row(taskId));
  }

  list(projectId: string, claimId?: string): OwnerAdjudicationTask[] {
    const project = requiredText(projectId, "Project id");
    const rows = claimId
      ? this.db.prepare(`select * from owner_adjudication_tasks where project_id = ? and epistemic_object_id = ? order by created_at asc, id asc`)
        .all(project, requiredText(claimId, "Epistemic object id"))
      : this.db.prepare("select * from owner_adjudication_tasks where project_id = ? order by created_at asc, id asc").all(project);
    return (rows as TaskRow[]).map(toTask);
  }

  resolve(input: ResolveOwnerAdjudicationInput): OwnerAdjudicationTask {
    const row = this.boundRow(input.projectId, input.taskId);
    this.assertCurrentClaimBinding(row);
    const actorOwnerId = this.assertHumanOwner(input.actorOwnerId);
    if (actorOwnerId !== row.assigned_owner_id) throw new Error("Only the explicitly assigned human owner may adjudicate this task");
    if (!OUTCOMES.has(input.outcome)) throw new Error("Terminal adjudication outcome must be accepted, rejected, or inconclusive");
    const evidence = normalizeEvidence(input.evidence);
    const provenanceLocator = durableLocator(input.provenanceLocator, "Terminal provenance locator");

    if (row.status === "terminal") {
      const existing = toTask(row).terminal!;
      const identical = existing.outcome === input.outcome
        && existing.provenanceLocator === provenanceLocator
        && JSON.stringify(existing.evidence) === JSON.stringify(evidence);
      if (identical) return toTask(row);
      throw new Error("Owner adjudication is already terminal with a different outcome, evidence, or provenance");
    }

    const now = this.nowIso();
    this.db.transaction(() => {
      const result = this.db.prepare(`
        update owner_adjudication_tasks set
          status = 'terminal', terminal_outcome = ?, terminal_evidence_json = ?,
          terminal_provenance_locator = ?, resolved_at = ?
        where id = ? and project_id = ? and status = 'open'
      `).run(input.outcome, JSON.stringify(evidence), provenanceLocator, now, row.id, row.project_id);
      if (result.changes !== 1) throw new Error("Owner adjudication lifecycle changed concurrently; terminal adjudication refused");
      this.appendEvent(row.id, 3, "terminal", {
        actorOwnerId, outcome: input.outcome, evidence, provenanceLocator
      }, now);
    })();
    return this.get(row.id);
  }

  toReceipt(taskId: string): OwnerOutcomeReceipt {
    const row = this.row(taskId);
    this.assertCurrentClaimBinding(row);
    const task = toTask(row);
    if (!task.terminal) throw new Error("Only a valid terminal owner adjudication can issue an outcome receipt");
    if (task.terminal.outcome === "inconclusive") {
      throw new Error("An inconclusive terminal adjudication is retained but cannot support a V3 outcome receipt");
    }
    return {
      kind: "owner_adjudication",
      id: task.id,
      taskId: task.id,
      claim: { claimId: task.claimId, versionId: task.claimVersionId },
      provenance: { origin: "owner", locator: task.terminal.provenanceLocator },
      ownerId: task.assignedOwnerId,
      taskClass: "owner_adjudication",
      decisionKind: "outcome",
      outcome: task.terminal.outcome,
      adjudicationOutcome: task.terminal.outcome,
      evidence: task.terminal.evidence.map((item) => ({ ...item })),
      resolvedAt: task.terminal.resolvedAt
    };
  }

  history(taskId: string): OwnerAdjudicationAuditEvent[] {
    const id = requiredText(taskId, "Owner adjudication task id");
    this.row(id);
    const rows = this.db.prepare(`
      select id, owner_adjudication_task_id, sequence, kind, payload_json, created_at
      from owner_adjudication_events where owner_adjudication_task_id = ? order by sequence asc
    `).all(id) as Array<{
      id: string; owner_adjudication_task_id: string; sequence: number;
      kind: OwnerAdjudicationAuditEvent["kind"]; payload_json: string; created_at: string;
    }>;
    return rows.map((event) => {
      let payload: Record<string, unknown>;
      try {
        const parsed = JSON.parse(event.payload_json) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
        payload = parsed as Record<string, unknown>;
      } catch {
        throw new Error("Owner adjudication audit event payload is corrupt");
      }
      return {
        id: event.id, taskId: event.owner_adjudication_task_id, sequence: event.sequence,
        kind: event.kind, payload, createdAt: isoInstant(event.created_at, "Audit event time")
      };
    });
  }
}

function claimVersionIdFor(thesisText: string): string {
  return claimVersionId(thesisText);
}

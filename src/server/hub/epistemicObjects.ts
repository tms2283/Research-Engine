/**
 * Epistemic Objects (Claims) — canonical identity binding thesis, method provenance,
 * verification rung, falsifiers, and optional Research Line projection.
 */
import { getDb, json, nowIso, parseJson } from "../db/index";
import { createHash } from "node:crypto";
import { id } from "./common";
import {
  createEpistemicObjectSchema,
  epistemicObjectProposeSchema,
  type CreateEpistemicObjectInput,
  type EpistemicObjectProposeInput
} from "../../shared/contracts";
import { persistMethodRun } from "./thinking/methodRunLedger";
import {
  decideEpistemicTransition,
  type EpistemicReceipt,
  type NegativeResult,
  type VerificationDebt
} from "./epistemicPolicy";

export type EpistemicRung = "V0" | "V1" | "V2" | "V3" | "V4";
export type EpistemicStatus = "speculative" | "testable" | "surviving" | "refuted";

export interface EpistemicObject {
  id: string;
  projectId: string;
  researchLineId: string | null;
  title: string;
  thesisText: string;
  /** Content-addressed version used to bind transition receipts to this exact thesis. */
  claimVersionId: string;
  rung: EpistemicRung;
  status: EpistemicStatus;
  falsifiers: string[];
  methodRunId: string | null;
  insightReportId: string | null;
  /** User-facing dual label per APEX-EVAL design — always "Claim". */
  displayLabel: "Claim";
  createdAt: string;
  updatedAt: string;
}

export interface BreakthroughUpsertInput {
  projectId: string;
  title: string;
  thesisText: string;
  methodRunId: string;
  insightReportId?: string | null;
  researchLineId?: string | null;
  rung: EpistemicRung;
  falsifiers: string[];
  survivingClaims?: string[];
}

function mapEo(row: Record<string, unknown>): EpistemicObject {
  const thesisText = String(row.thesis_text);
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    researchLineId: row.research_line_id ? String(row.research_line_id) : null,
    title: String(row.title),
    thesisText,
    claimVersionId: claimVersionId(thesisText),
    rung: String(row.rung) as EpistemicRung,
    status: String(row.status) as EpistemicStatus,
    falsifiers: parseJson(String(row.falsifiers_json || "[]"), [] as string[]),
    methodRunId: row.method_run_id ? String(row.method_run_id) : null,
    insightReportId: row.insight_report_id ? String(row.insight_report_id) : null,
    displayLabel: "Claim",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function claimVersionId(thesisText: string): string {
  return `sha256:${createHash("sha256").update(thesisText, "utf8").digest("hex")}`;
}

function claimVersion(eo: Pick<EpistemicObject, "id" | "claimVersionId">) {
  return { claimId: eo.id, versionId: eo.claimVersionId };
}

function persistIdempotent(clientOpId: string | undefined, projectId: string, operation: string, result: unknown) {
  if (!clientOpId) return;
  getDb().prepare(`
    insert or ignore into agent_idempotency (client_op_id, project_id, operation, result_json, created_at)
    values (?, ?, ?, ?, ?)
  `).run(clientOpId, projectId, operation, json(result), nowIso());
}

function loadIdempotent(clientOpId: string | undefined): unknown | null {
  if (!clientOpId) return null;
  const prior = getDb().prepare("select result_json from agent_idempotency where client_op_id = ?").get(clientOpId) as
    | { result_json: string }
    | undefined;
  return prior ? JSON.parse(prior.result_json) : null;
}

function appendLineEvent(lineId: string | null | undefined, kind: string, message: string, payload: Record<string, unknown>) {
  if (!lineId) return;
  getDb().prepare(`
    insert into research_line_events (id, line_id, kind, message, payload_json, created_at)
    values (?, ?, ?, ?, ?, ?)
  `).run(id("rlev"), lineId, kind, message, json(payload), nowIso());
  getDb().prepare("update research_lines set updated_at = ? where id = ?").run(nowIso(), lineId);
}

function snapshotEo(eo: EpistemicObject) {
  return {
    title: eo.title,
    thesisText: eo.thesisText,
    rung: eo.rung,
    status: eo.status,
    falsifiers: [...eo.falsifiers],
    methodRunId: eo.methodRunId,
    researchLineId: eo.researchLineId
  };
}

type EoSnapshot = ReturnType<typeof snapshotEo>;

function diffSnapshots(before: EoSnapshot, after: EoSnapshot): Record<string, { before: unknown; after: unknown }> {
  const diff: Record<string, { before: unknown; after: unknown }> = {};
  (Object.keys(before) as Array<keyof EoSnapshot>).forEach((key) => {
    const left = before[key];
    const right = after[key];
    if (JSON.stringify(left) !== JSON.stringify(right)) {
      diff[key] = { before: left, after: right };
    }
  });
  return diff;
}

export function appendEpistemicEvent(
  eoId: string,
  kind: string,
  message: string,
  payload: Record<string, unknown> = {}
) {
  const lineId = getEpistemicObject(eoId).researchLineId;
  appendEoEvent(eoId, kind, message, payload, lineId);
}

function appendEoEvent(
  eoId: string,
  kind: string,
  message: string,
  payload: Record<string, unknown> = {},
  lineId?: string | null
) {
  const timestamp = nowIso();
  getDb().prepare(`
    insert into epistemic_object_events (id, epistemic_object_id, kind, message, payload_json, created_at)
    values (?, ?, ?, ?, ?, ?)
  `).run(id("eoev"), eoId, kind, message, json(payload), timestamp);

  const mirrorLineId = lineId ?? null;
  if (mirrorLineId) {
    appendLineEvent(mirrorLineId, kind.startsWith("epistemic_") ? kind : `epistemic_${kind}`, message, {
      ...payload,
      epistemicObjectId: eoId
    });
  }
}

/** Event payloads are the append-only receipt ledger; no mutable receipt column is needed. */
function getPersistedNegativeResults(eoId: string): NegativeResult[] {
  const rows = getDb().prepare(`
    select payload_json from epistemic_object_events
    where epistemic_object_id = ? order by created_at asc, id asc
  `).all(eoId) as Array<{ payload_json: string }>;
  const seen = new Set<string>();
  const results: NegativeResult[] = [];
  for (const row of rows) {
    const payload = parseJson(row.payload_json, {} as Record<string, unknown>);
    const policy = payload.policy;
    if (!policy || typeof policy !== "object") continue;
    const retained = (policy as { retainedNegativeResults?: unknown }).retainedNegativeResults;
    if (!Array.isArray(retained)) continue;
    for (const result of retained) {
      if (!result || typeof result !== "object") continue;
      const value = result as NegativeResult;
      if (typeof value.receiptId !== "string" || seen.has(value.receiptId)) continue;
      seen.add(value.receiptId);
      results.push(value);
    }
  }
  return results;
}

function policyPayload(input: {
  claim: { claimId: string; versionId: string };
  receipts: EpistemicReceipt[];
  verificationDebt: VerificationDebt[];
  retainedNegativeResults: NegativeResult[];
  evaluationAt: string;
}) {
  return {
    claim: input.claim,
    receipts: input.receipts,
    verificationDebt: input.verificationDebt,
    retainedNegativeResults: input.retainedNegativeResults,
    evaluationAt: input.evaluationAt
  };
}

function deriveStatus(input: {
  status?: EpistemicStatus;
  methodRunId?: string | null;
  falsifiers: string[];
}): EpistemicStatus {
  if (input.status) return input.status;
  if (input.methodRunId && input.falsifiers.length > 0) return "testable";
  return "speculative";
}

function deriveRung(input: { rung?: EpistemicRung; status: EpistemicStatus }): EpistemicRung {
  if (input.rung) return input.rung;
  return input.status === "speculative" ? "V4" : "V1";
}

export function listEpistemicObjects(projectId: string) {
  const rows = getDb().prepare(`
    select * from epistemic_objects where project_id = ? order by updated_at desc
  `).all(projectId) as Array<Record<string, unknown>>;
  return { objects: rows.map(mapEo) };
}

export function getEpistemicObject(eoId: string): EpistemicObject {
  const row = getDb().prepare("select * from epistemic_objects where id = ?").get(eoId) as Record<string, unknown> | undefined;
  if (!row) throw new Error("Epistemic object (Claim) not found");
  return mapEo(row);
}

export function createEpistemicObject(input: unknown): EpistemicObject {
  const parsed = createEpistemicObjectSchema.parse(input) as CreateEpistemicObjectInput;
  const falsifiers = parsed.falsifiers ?? [];
  const methodRunId = parsed.methodRunId ?? null;

  if (!methodRunId && parsed.status !== "speculative") {
    throw new Error("Create requires methodRunId, or explicit status: speculative");
  }
  if (methodRunId) {
    const run = getDb().prepare("select id from method_runs where id = ? and project_id = ?").get(methodRunId, parsed.projectId);
    if (!run) throw new Error("methodRunId not found for this project");
  }

  const status = deriveStatus({ status: parsed.status, methodRunId, falsifiers });
  const rung = deriveRung({ rung: parsed.rung, status });
  const timestamp = nowIso();
  const eoId = id("eo");

  getDb().prepare(`
    insert into epistemic_objects (
      id, project_id, research_line_id, title, thesis_text, rung, status,
      falsifiers_json, method_run_id, insight_report_id, created_at, updated_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    eoId,
    parsed.projectId,
    parsed.researchLineId ?? null,
    parsed.title,
    parsed.thesisText,
    rung,
    status,
    json(falsifiers),
    methodRunId,
    parsed.insightReportId ?? null,
    timestamp,
    timestamp
  );

  if (parsed.researchLineId) {
    bindResearchLineToEpistemicObject(parsed.researchLineId, eoId);
  }

  appendEoEvent(eoId, "created", `Claim created: ${parsed.title}`, {
    status,
    rung,
    researchLineId: parsed.researchLineId ?? null,
    claim: { claimId: eoId, versionId: claimVersionId(parsed.thesisText) }
  }, parsed.researchLineId);

  return getEpistemicObject(eoId);
}

export function upsertEpistemicObjectFromBreakthrough(input: BreakthroughUpsertInput): EpistemicObject {
  const falsifiers = (input.falsifiers || []).map((item) => item.trim()).filter(Boolean);
  const thesisText = input.thesisText.trim()
    || input.survivingClaims?.[0]?.trim()
    || "Breakthrough candidate (untitled thesis)";
  const status = deriveStatus({ methodRunId: input.methodRunId, falsifiers });
  const rung = deriveRung({ rung: input.rung, status });

  const existing = getDb().prepare(`
    select id from epistemic_objects where method_run_id = ? limit 1
  `).get(input.methodRunId) as { id: string } | undefined;

  if (existing) {
    const before = getEpistemicObject(existing.id);
    getDb().prepare(`
      update epistemic_objects set
        title = ?, thesis_text = ?, rung = ?, status = ?,
        falsifiers_json = ?, insight_report_id = coalesce(?, insight_report_id),
        research_line_id = coalesce(?, research_line_id),
        updated_at = ?
      where id = ?
    `).run(
      input.title.slice(0, 200),
      thesisText,
      rung,
      status,
      json(falsifiers),
      input.insightReportId ?? null,
      input.researchLineId ?? null,
      nowIso(),
      existing.id
    );
    if (input.researchLineId) {
      bindResearchLineToEpistemicObject(input.researchLineId, existing.id);
    }
    const after = getEpistemicObject(existing.id);
    const diff = diffSnapshots(snapshotEo(before), snapshotEo(after));
    if (Object.keys(diff).length) {
      appendEoEvent(existing.id, "breakthrough_upsert", "Breakthrough Mode refreshed Claim", { diff }, after.researchLineId);
    }
    return after;
  }

  return createEpistemicObject({
    projectId: input.projectId,
    title: input.title.slice(0, 200) || "Breakthrough claim",
    thesisText,
    methodRunId: input.methodRunId,
    insightReportId: input.insightReportId ?? undefined,
    researchLineId: input.researchLineId ?? undefined,
    falsifiers,
    rung,
    status
  });
}

export function bindResearchLineToEpistemicObject(lineId: string, eoId: string) {
  const line = getDb().prepare("select id, project_id from research_lines where id = ?").get(lineId) as
    | { id: string; project_id: string }
    | undefined;
  if (!line) throw new Error("Research line not found");
  const eo = getEpistemicObject(eoId);
  if (eo.projectId !== line.project_id) {
    throw new Error("Epistemic object and Research Line must share a project");
  }

  getDb().prepare(`
    update research_lines set epistemic_object_id = ?, updated_at = ? where id = ?
  `).run(eoId, nowIso(), lineId);
  getDb().prepare(`
    update epistemic_objects set research_line_id = ?, updated_at = ? where id = ?
  `).run(lineId, nowIso(), eoId);
  appendEoEvent(eoId, "bound", `Bound Claim to Research Line`, { researchLineId: lineId }, lineId);

  return { lineId, epistemicObjectId: eoId };
}

export type EpistemicTransitionResult = {
  accepted: boolean;
  reason: string;
  object: EpistemicObject;
  created: boolean;
  /** Additive field; callers can render concrete work still required for verification. */
  verificationDebt: VerificationDebt[];
};

export function proposeEpistemicTransition(eoId: string, input: unknown): EpistemicTransitionResult {
  const parsed = epistemicObjectProposeSchema.parse(input) as EpistemicObjectProposeInput;
  const prior = loadIdempotent(parsed.clientOpId);
  if (prior) return prior as EpistemicTransitionResult;

  const eo = getEpistemicObject(eoId);
  if (eo.projectId !== parsed.projectId) {
    throw new Error("Epistemic object does not belong to this project");
  }

  const groundedStatuses: EpistemicStatus[] = ["testable", "surviving"];
  let accepted = true;
  let reason = "Transition accepted";
  let next = { ...eo };
  let policyDecision: ReturnType<typeof decideEpistemicTransition> | null = null;
  let policyEvaluationAt: string | null = null;

  if (parsed.kind === "thesis") {
    const thesisText = parsed.thesisText?.trim();
    if (!thesisText) {
      accepted = false;
      reason = "thesis transition requires thesisText";
    } else if (groundedStatuses.includes(eo.status) && !parsed.methodRunId) {
      accepted = false;
      reason = "Refuse ungrounded thesis change on a testable Claim — supply methodRunId provenance or demote via status";
    } else {
      next.thesisText = thesisText;
      if (parsed.methodRunId) {
        const run = getDb().prepare("select id from method_runs where id = ? and project_id = ?").get(parsed.methodRunId, eo.projectId);
        if (!run) {
          accepted = false;
          reason = "methodRunId not found for this project";
        } else {
          next.methodRunId = parsed.methodRunId;
        }
      }
    }
  } else if (parsed.kind === "falsifier") {
    const falsifier = parsed.falsifier?.trim();
    if (!falsifier) {
      accepted = false;
      reason = "falsifier transition requires falsifier text";
    } else if (!next.falsifiers.includes(falsifier)) {
      next.falsifiers = [...next.falsifiers, falsifier];
      if (next.status === "speculative" && next.methodRunId) {
        next.status = "testable";
        if (next.rung === "V4") next.rung = "V1";
      }
    }
  } else if (parsed.kind === "rung") {
    if (!parsed.rung) {
      accepted = false;
      reason = "rung transition requires rung";
    } else {
      next.rung = parsed.rung;
    }
  } else if (parsed.kind === "status") {
    if (!parsed.status) {
      accepted = false;
      reason = "status transition requires status";
    } else if (parsed.status === "testable" && (!next.methodRunId || next.falsifiers.length === 0)) {
      accepted = false;
      reason = "Cannot promote to testable without methodRunId and at least one falsifier";
    } else {
      next.status = parsed.status;
    }
  } else if (parsed.kind === "bind_line") {
    if (!parsed.researchLineId) {
      accepted = false;
      reason = "bind_line requires researchLineId";
    } else {
      bindResearchLineToEpistemicObject(parsed.researchLineId, eoId);
      next = getEpistemicObject(eoId);
    }
  }

  // Every rung change and every status adjudication crosses the policy boundary.
  // This includes the legacy falsifier path, which may otherwise auto-promote V4 to V1.
  const policyRequired = accepted && (next.rung !== eo.rung || parsed.kind === "status");
  if (policyRequired) {
    policyEvaluationAt = parsed.evaluationAt ?? nowIso();
    const proposedClaim = { claimId: eo.id, versionId: claimVersionId(next.thesisText) };
    policyDecision = decideEpistemicTransition({
      current: {
        claim: claimVersion(eo),
        rung: eo.rung,
        status: eo.status,
        negativeResults: getPersistedNegativeResults(eo.id)
      },
      proposal: {
        // The server derives the version from the stored thesis; receipt claim/version
        // binding therefore cannot be spoofed by a caller-supplied version identifier.
        claim: proposedClaim,
        rung: next.rung,
        status: next.status,
        derivedConfidence: parsed.derivedConfidence,
        receipts: (parsed.receipts ?? []) as EpistemicReceipt[]
      },
      evaluationAt: policyEvaluationAt
    });
    if (!policyDecision.accepted) {
      accepted = false;
      reason = `Epistemic policy refused transition: ${policyDecision.verificationDebt.join(", ")}`;
    }
  }

  if (!accepted) {
    const result = {
      accepted: false as const,
      reason,
      object: eo,
      created: false,
      verificationDebt: policyDecision?.verificationDebt ?? []
    };
    persistIdempotent(parsed.clientOpId, parsed.projectId, "epistemic_object_propose", result);
    appendEoEvent(eoId, "transition_refused", reason, {
      kind: parsed.kind,
      ...(policyDecision && policyEvaluationAt ? {
        policy: policyPayload({
          claim: { claimId: eo.id, versionId: claimVersionId(next.thesisText) },
          receipts: (parsed.receipts ?? []) as EpistemicReceipt[],
          verificationDebt: policyDecision.verificationDebt,
          retainedNegativeResults: policyDecision.retainedNegativeResults,
          evaluationAt: policyEvaluationAt
        })
      } : {})
    }, eo.researchLineId);
    return result;
  }

  const beforeSnap = snapshotEo(eo);
  if (parsed.kind !== "bind_line") {
    getDb().prepare(`
      update epistemic_objects set
        thesis_text = ?, rung = ?, status = ?, falsifiers_json = ?,
        method_run_id = ?, updated_at = ?
      where id = ?
    `).run(
      next.thesisText,
      next.rung,
      next.status,
      json(next.falsifiers),
      next.methodRunId,
      nowIso(),
      eoId
    );
  }

  const object = getEpistemicObject(eoId);
  const diff = diffSnapshots(beforeSnap, snapshotEo(object));
  const result = {
    accepted: true as const,
    reason,
    object,
    created: false,
    verificationDebt: policyDecision?.verificationDebt ?? []
  };
  persistIdempotent(parsed.clientOpId, parsed.projectId, "epistemic_object_propose", result);
  appendEoEvent(eoId, "transition", `${parsed.kind}: ${reason}`, {
    kind: parsed.kind,
    diff,
    ...(policyDecision && policyEvaluationAt ? {
      policy: policyPayload({
        claim: claimVersion(object),
        receipts: (parsed.receipts ?? []) as EpistemicReceipt[],
        verificationDebt: policyDecision.verificationDebt,
        retainedNegativeResults: policyDecision.retainedNegativeResults,
        evaluationAt: policyEvaluationAt
      })
    } : {})
  }, object.researchLineId);
  return result;
}

export interface EpistemicTimelineEvent {
  id: string;
  kind: string;
  message: string;
  payload: Record<string, unknown>;
  diff?: Record<string, { before: unknown; after: unknown }>;
  createdAt: string;
}

export function getEpistemicObjectTimeline(eoId: string) {
  getEpistemicObject(eoId);
  const rows = getDb().prepare(`
    select * from epistemic_object_events
    where epistemic_object_id = ?
    order by created_at asc, id asc
  `).all(eoId) as Array<Record<string, unknown>>;
  const events: EpistemicTimelineEvent[] = rows.map((row) => {
    const payload = parseJson(String(row.payload_json || "{}"), {} as Record<string, unknown>);
    const diff = payload.diff && typeof payload.diff === "object"
      ? payload.diff as Record<string, { before: unknown; after: unknown }>
      : undefined;
    return {
      id: String(row.id),
      kind: String(row.kind),
      message: String(row.message),
      payload,
      diff,
      createdAt: String(row.created_at)
    };
  });
  return { epistemicObjectId: eoId, events };
}

export function exportEpistemicObjectBundle(eoId: string) {
  const object = getEpistemicObject(eoId);
  const timeline = getEpistemicObjectTimeline(eoId);
  let methodRun: Record<string, unknown> | null = null;
  if (object.methodRunId) {
    const row = getDb().prepare("select * from method_runs where id = ?").get(object.methodRunId) as Record<string, unknown> | undefined;
    if (row) {
      methodRun = {
        id: String(row.id),
        methods: parseJson(String(row.methods_json || "[]"), [] as string[]),
        inputs: parseJson(String(row.inputs_json || "{}"), {}),
        outputs: parseJson(String(row.outputs_json || "{}"), {}),
        passageIds: parseJson(String(row.passage_ids_json || "[]"), [] as string[]),
        insightReportId: row.insight_report_id ? String(row.insight_report_id) : null,
        createdAt: String(row.created_at)
      };
    }
  }
  let pins: Array<Record<string, unknown>> = [];
  if (object.researchLineId) {
    pins = (getDb().prepare(`
      select id, ref_kind, ref_id, excerpt, citation_label, anchor_health, created_at
      from research_line_pins where line_id = ? order by rank, created_at
    `).all(object.researchLineId) as Array<Record<string, unknown>>).map((pin) => ({
      id: String(pin.id),
      refKind: String(pin.ref_kind),
      refId: String(pin.ref_id),
      excerpt: String(pin.excerpt || ""),
      citationLabel: String(pin.citation_label || ""),
      anchorHealth: String(pin.anchor_health || "bound"),
      createdAt: String(pin.created_at)
    }));
  }
  return {
    contract: "epistemic_object.bundle.v1" as const,
    exportedAt: nowIso(),
    object,
    methodRun,
    pins,
    events: timeline.events
  };
}

export function importEpistemicObjectBundle(projectId: string, bundle: unknown) {
  const parsed = bundle as {
    contract?: string;
    object?: {
      title?: string;
      thesisText?: string;
      falsifiers?: string[];
      rung?: EpistemicRung;
      status?: EpistemicStatus;
      insightReportId?: string | null;
    };
    methodRun?: {
      methods?: string[];
      inputs?: Record<string, unknown>;
      outputs?: Record<string, unknown>;
      passageIds?: string[];
      insightReportId?: string | null;
    } | null;
  };
  if (parsed.contract !== "epistemic_object.bundle.v1" || !parsed.object?.thesisText || !parsed.object?.title) {
    throw new Error("Invalid epistemic_object.bundle.v1 payload");
  }

  const importedRun = parsed.methodRun
    ? persistMethodRun({
        projectId,
        methods: Array.isArray(parsed.methodRun.methods) ? parsed.methodRun.methods : [],
        inputs: parsed.methodRun.inputs && typeof parsed.methodRun.inputs === "object" ? parsed.methodRun.inputs : {},
        outputs: parsed.methodRun.outputs && typeof parsed.methodRun.outputs === "object" ? parsed.methodRun.outputs : {},
        passageIds: Array.isArray(parsed.methodRun.passageIds) ? parsed.methodRun.passageIds : [],
        insightReportId: parsed.methodRun.insightReportId ?? null
      })
    : null;
  const object = createEpistemicObject({
    projectId,
    title: parsed.object.title.slice(0, 200),
    thesisText: parsed.object.thesisText,
    falsifiers: parsed.object.falsifiers ?? [],
    rung: parsed.object.rung,
    status: importedRun ? parsed.object.status : "speculative",
    methodRunId: importedRun?.id,
    insightReportId: parsed.object.insightReportId ?? undefined
  });
  appendEoEvent(object.id, "imported", "Claim imported from epistemic_object.bundle.v1", {
    hasMethodRun: Boolean(importedRun),
    originalEventCount: Array.isArray((bundle as { events?: unknown }).events)
      ? (bundle as { events: unknown[] }).events.length
      : 0
  });
  return getEpistemicObject(object.id);
}

const METHOD_ROLES: Record<string, "topology" | "creative" | "adversarial" | "other"> = {
  structural_gap_scan: "topology",
  bridge_centrality: "topology",
  breakthrough_lens: "creative",
  serendipity_scan: "creative",
  analogical_bridge: "creative",
  breakthrough_prompt_pack: "creative",
  adversarial_pack: "adversarial",
  red_team: "adversarial",
  steel_man: "adversarial"
};

export function getEpistemicObjectAblation(eoId: string) {
  const object = getEpistemicObject(eoId);
  if (!object.methodRunId) {
    return {
      epistemicObjectId: eoId,
      methodRunId: null as string | null,
      methods: [] as Array<{ id: string; role: string }>,
      claims: [] as Array<{ text: string; dependsOn: string[]; survivesIfRemoved: Record<string, boolean> }>,
      note: "No MethodRun linked — ablation requires breakthrough provenance."
    };
  }
  const row = getDb().prepare("select methods_json, outputs_json from method_runs where id = ?").get(object.methodRunId) as
    | { methods_json: string; outputs_json: string }
    | undefined;
  if (!row) {
    throw new Error("Linked MethodRun not found");
  }
  const methods = parseJson(String(row.methods_json || "[]"), [] as string[]);
  const outputs = parseJson(String(row.outputs_json || "{}"), {} as Record<string, unknown>);
  const surviving = Array.isArray(outputs.survivingClaims)
    ? (outputs.survivingClaims as unknown[]).map(String)
    : [];

  const methodMeta = methods.map((methodId) => ({
    id: methodId,
    role: METHOD_ROLES[methodId] || "other"
  }));

  const claimSpecs: Array<{ text: string; dependsOnRoles: Array<"topology" | "creative" | "adversarial" | "other"> }> = [
    { text: object.thesisText, dependsOnRoles: ["creative"] },
    ...object.falsifiers.map((text) => ({ text, dependsOnRoles: ["adversarial", "creative"] as Array<"topology" | "creative" | "adversarial" | "other"> })),
    ...surviving.map((text) => ({ text, dependsOnRoles: ["adversarial"] as Array<"topology" | "creative" | "adversarial" | "other"> }))
  ];

  const claims = claimSpecs.map((spec) => {
    const dependsOn = methodMeta
      .filter((method) => spec.dependsOnRoles.includes(method.role as "topology" | "creative" | "adversarial" | "other"))
      .map((method) => method.id);
    const survivesIfRemoved: Record<string, boolean> = {};
    for (const method of methodMeta) {
      const remaining = dependsOn.filter((id) => id !== method.id);
      survivesIfRemoved[method.id] = remaining.length > 0 || dependsOn.length === 0;
    }
    return { text: spec.text, dependsOn, survivesIfRemoved };
  });

  return {
    epistemicObjectId: eoId,
    methodRunId: object.methodRunId,
    methods: methodMeta,
    claims,
    note: "Heuristic from MethodRun outputs; not a re-execution. Ablation survival means another listed method still covers the claim role."
  };
}

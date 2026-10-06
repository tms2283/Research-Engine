/**
 * Claim week on the existing epistemic rows.
 * No second claim store. Export stays epistemic_object.bundle.v1.
 * Replay ablation stays out of this module.
 */
import { createHash } from "node:crypto";
import { getDb, json, nowIso, parseJson } from "../db/index";
import { id } from "./common";
import {
  appendEpistemicEvent,
  createEpistemicObject,
  getEpistemicObject,
  listEpistemicObjects,
  type EpistemicObject
} from "./epistemicObjects";


export interface ClaimQueueRow {
  id: string;
  title: string;
  reasons: Array<"missing_falsifiers" | "missing_pins">;
}

export interface MintClaimResult {
  minted: boolean;
  refusal: string | null;
  object: EpistemicObject | null;
}

function passagePins(projectId: string, methodRunId: string | null): string[] {
  if (!methodRunId) return [];
  const run = getDb().prepare("select project_id, passage_ids_json from method_runs where id = ?").get(methodRunId) as
    | { project_id: string; passage_ids_json: string }
    | undefined;
  if (!run || run.project_id !== projectId) return [];
  const pins = parseJson(run.passage_ids_json, [] as unknown[]);
  return Array.isArray(pins) ? pins.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
}

function runStatus(methodRunId: string | null): string {
  if (!methodRunId) return "";
  const run = getDb().prepare("select inputs_json, outputs_json from method_runs where id = ?").get(methodRunId) as
    | { inputs_json: string; outputs_json: string }
    | undefined;
  if (!run) return "";
  const inputs = parseJson(run.inputs_json, {} as Record<string, unknown>);
  const outputs = parseJson(run.outputs_json, {} as Record<string, unknown>);
  const status = outputs.status ?? inputs.status ?? "";
  return typeof status === "string" ? status : "";
}

export function verificationQueue(projectId: string): { rows: ClaimQueueRow[] } {
  const rows: ClaimQueueRow[] = [];
  for (const object of listEpistemicObjects(projectId).objects) {
    const reasons: ClaimQueueRow["reasons"] = [];
    if (object.falsifiers.length === 0) reasons.push("missing_falsifiers");
    if (passagePins(object.projectId, object.methodRunId).length === 0) reasons.push("missing_pins");
    if (reasons.length) rows.push({ id: object.id, title: object.title, reasons });
  }
  return { rows };
}

export function mintClaim(input: {
  projectId: string;
  title: string;
  thesisText: string;
  methodRunId?: string | null;
  falsifiers?: string[];
  researchLineId?: string;
}): MintClaimResult {
  const methodRunId = input.methodRunId ?? null;
  const falsifiers = (input.falsifiers ?? []).map((item) => item.trim()).filter(Boolean);
  if (!methodRunId) {
    return {
      minted: false,
      refusal: "Unpinned thesis refused. A claim mint needs a method run with passage pins and falsifiers.",
      object: null
    };
  }
  const run = getDb().prepare("select id from method_runs where id = ? and project_id = ?").get(methodRunId, input.projectId);
  if (!run) {
    return { minted: false, refusal: "methodRunId not found for this project", object: null };
  }
  if (passagePins(input.projectId, methodRunId).length === 0) {
    return {
      minted: false,
      refusal: "Unpinned thesis refused. The method run has no passage pins.",
      object: null
    };
  }
  if (falsifiers.length === 0) {
    return { minted: false, refusal: "Mint refused. Name at least one falsifier.", object: null };
  }
  const object = createEpistemicObject({
    projectId: input.projectId,
    title: input.title,
    thesisText: input.thesisText,
    methodRunId,
    falsifiers,
    researchLineId: input.researchLineId
  });
  return { minted: true, refusal: null, object };
}

export function markClaimVerified(eoId: string, verifier: { runId: string }): { accepted: boolean; reason: string; status: string; rung: string } {
  const before = getEpistemicObject(eoId);
  if (runStatus(verifier.runId) === "generating") {
    return {
      accepted: false,
      reason: "A generating run cannot mark a claim verified.",
      status: before.status,
      rung: before.rung
    };
  }
  if (before.methodRunId && verifier.runId === before.methodRunId) {
    return {
      accepted: false,
      reason: "Do not mark a Claim verified from the run that minted it.",
      status: before.status,
      rung: before.rung
    };
  }
  return {
    accepted: false,
    reason: "Verification was not applied. Status and rung stay as they are.",
    status: before.status,
    rung: before.rung
  };
}

export function recordCounterArgument(eoId: string, input: { text: string }): EpistemicObject {
  const text = input.text.trim();
  if (text.length < 2) throw new Error("A counter-argument needs text.");
  const before = getEpistemicObject(eoId);
  appendEpistemicEvent(eoId, "counter_argument", "Counter-argument recorded. Verification was not changed.", {
    label: "counter_argument",
    text
  });
  const after = getEpistemicObject(eoId);
  if (after.status !== before.status || after.rung !== before.rung) {
    throw new Error("A counter-argument must not change claim status or rung.");
  }
  return after;
}

export interface PreregistrationInput {
  hypothesis: string;
  arms: string[];
  metric: string;
  gate: string;
  falsifiers: string[];
  exclusions: string[];
  dataHash: string;
  afterProse?: boolean;
}

export function recordPreregistration(eoId: string, input: PreregistrationInput): { timing: "prospective" | "retrospective"; createdAt: string } {
  const required: Array<[string, string]> = [
    ["hypothesis", input.hypothesis],
    ["metric", input.metric],
    ["gate", input.gate],
    ["dataHash", input.dataHash]
  ];
  for (const [name, value] of required) {
    if (!value || value.trim().length < 2) throw new Error(`Preregistration needs ${name}.`);
  }
  if (!Array.isArray(input.arms) || input.arms.length === 0) throw new Error("Preregistration needs arms.");
  if (!Array.isArray(input.falsifiers) || input.falsifiers.length === 0) throw new Error("Preregistration needs falsifiers.");
  if (!Array.isArray(input.exclusions)) throw new Error("Preregistration needs exclusions.");

  const prior = getDb().prepare(
    "select kind, payload_json from epistemic_object_events where epistemic_object_id = ?"
  ).all(eoId) as Array<{ kind: string; payload_json: string }>;
  const proseAlready = prior.some((row) => {
    if (row.kind === "result_prose") return true;
    const payload = parseJson(row.payload_json, {} as Record<string, unknown>);
    return typeof payload.resultProse === "string" && payload.resultProse.trim().length > 0;
  });
  const timing: "prospective" | "retrospective" = input.afterProse || proseAlready ? "retrospective" : "prospective";
  const createdAt = nowIso();
  appendEpistemicEvent(
    eoId,
    "preregistration",
    timing === "retrospective" ? "Preregistration card is retrospective. It was recorded after prose." : "Preregistration recorded before prose.",
    {
      timing,
      hypothesis: input.hypothesis.trim(),
      arms: input.arms,
      metric: input.metric.trim(),
      gate: input.gate.trim(),
      falsifiers: input.falsifiers,
      exclusions: input.exclusions,
      dataHash: input.dataHash.trim(),
      timestamp: createdAt
    }
  );
  return { timing, createdAt };
}

export function knowledgeDelta(projectId: string, from: string, to: string): { artifactId: string; markdown: string; eventCount: number } {
  if (!from || !to) throw new Error("Knowledge delta needs a from and to date.");
  const events = getDb().prepare(`
    select e.kind, e.message, e.created_at, o.title
    from epistemic_object_events e
    join epistemic_objects o on o.id = e.epistemic_object_id
    where o.project_id = ? and e.created_at >= ? and e.created_at <= ?
    order by e.created_at asc, e.id asc
  `).all(projectId, from, to) as Array<{ kind: string; message: string; created_at: string; title: string }>;

  const lines = events.map((event) => `- ${event.created_at} · ${event.title} · ${event.kind}: ${event.message}`);
  const markdown = [
    "# Knowledge delta",
    "",
    `Events from ${from} to ${to}. This is a briefing, not a graph.`,
    "",
    lines.length ? lines.join("\n") : "_No claim events in this range._"
  ].join("\n");

  const timestamp = nowIso();
  const artifactId = id("art");
  getDb().prepare(`
    insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    artifactId,
    projectId,
    "briefing",
    `Knowledge delta ${from.slice(0, 10)}`,
    markdown,
    1,
    json({ packet: "knowledge_delta", from, to, provider: "heuristic" }),
    json({ provider: "heuristic", eventCount: events.length }),
    timestamp,
    timestamp
  );
  return { artifactId, markdown, eventCount: events.length };
}

function dependencyFingerprint(object: EpistemicObject, pins: string[]): string {
  const body = JSON.stringify({
    rung: object.rung,
    falsifiers: [...object.falsifiers].sort(),
    methodRunId: object.methodRunId,
    passageIds: [...pins].sort()
  });
  return `sha256:${createHash("sha256").update(body, "utf8").digest("hex")}`;
}

function latestDependency(eoId: string): { id: string; projectId: string; version: number; fingerprint: string; content: string } | null {
  const rows = getDb().prepare(
    "select id, project_id, current_version, metadata_json, content from artifacts where type = 'briefing' order by updated_at desc"
  ).all() as Array<{ id: string; project_id: string; current_version: number; metadata_json: string; content: string }>;
  for (const row of rows) {
    const metadata = parseJson(row.metadata_json, {} as Record<string, unknown>);
    if (metadata.packet === "claim_dependency" && metadata.epistemicObjectId === eoId && typeof metadata.fingerprint === "string") {
      return {
        id: row.id,
        projectId: row.project_id,
        version: Number(row.current_version) || 1,
        fingerprint: metadata.fingerprint,
        content: row.content
      };
    }
  }
  return null;
}

export function bindClaimDependency(eoId: string): { artifactId: string; fingerprint: string; version: number } {
  const object = getEpistemicObject(eoId);
  const pins = passagePins(object.projectId, object.methodRunId);
  const fingerprint = dependencyFingerprint(object, pins);
  const existing = latestDependency(eoId);
  if (existing) return { artifactId: existing.id, fingerprint: existing.fingerprint, version: existing.version };
  const timestamp = nowIso();
  const artifactId = id("art");
  const content = `# Claim dependency\n\n${object.title}\n\nFingerprint ${fingerprint}\nRung ${object.rung}\nPins ${pins.join(", ") || "none"}`;
  getDb().prepare(`
    insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    artifactId,
    object.projectId,
    "briefing",
    `Dependency: ${object.title.slice(0, 72)}`,
    content,
    1,
    json({ packet: "claim_dependency", epistemicObjectId: eoId, fingerprint, provider: "heuristic" }),
    json({ provider: "heuristic" }),
    timestamp,
    timestamp
  );
  getDb().prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id("arv"), object.projectId, artifactId, 1, content, json({ mode: "claim_dependency" }), json({ provider: "heuristic" }), json({ passageIds: pins }), timestamp);
  return { artifactId, fingerprint, version: 1 };
}

export function claimStaleness(eoId: string): { bound: boolean; stale: boolean; fingerprint: string; recordedFingerprint: string | null } {
  const object = getEpistemicObject(eoId);
  const fingerprint = dependencyFingerprint(object, passagePins(object.projectId, object.methodRunId));
  const recorded = latestDependency(eoId);
  if (!recorded) return { bound: false, stale: true, fingerprint, recordedFingerprint: null };
  return {
    bound: true,
    stale: recorded.fingerprint !== fingerprint,
    fingerprint,
    recordedFingerprint: recorded.fingerprint
  };
}

export function regenerateClaimBriefing(eoId: string): { artifactId: string; version: number; fingerprint: string } {
  const recorded = latestDependency(eoId);
  if (!recorded) throw new Error("Bind a dependency before regenerating.");
  const object = getEpistemicObject(eoId);
  const pins = passagePins(object.projectId, object.methodRunId);
  const fingerprint = dependencyFingerprint(object, pins);
  const version = recorded.version + 1;
  const timestamp = nowIso();
  const content = `# Claim dependency\n\n${object.title}\n\nFingerprint ${fingerprint}\nRung ${object.rung}\nPins ${pins.join(", ") || "none"}\nVersion ${version}`;
  getDb().prepare(`
    update artifacts
    set content = ?, current_version = ?, metadata_json = ?, updated_at = ?
    where id = ?
  `).run(
    content,
    version,
    json({ packet: "claim_dependency", epistemicObjectId: eoId, fingerprint, provider: "heuristic" }),
    timestamp,
    recorded.id
  );
  getDb().prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id("arv"),
    recorded.projectId,
    recorded.id,
    version,
    content,
    json({ mode: "claim_dependency", regenerate: true }),
    json({ provider: "heuristic" }),
    json({ passageIds: pins }),
    timestamp
  );
  return { artifactId: recorded.id, version, fingerprint };
}


/**
 * MethodRun ledger — provenance for Thinking Methods Substrate runs.
 */
import { getDb, json, nowIso, parseJson } from "../../db/index";
import { id, type Row } from "../common";
import {
  createMethodRunReceipt,
  type ExecutionComponent,
  type MethodRunReceipt,
  type VersionedIdentity
} from "../replayAblation";

export const NATIVE_REPLAY_RECEIPT_OUTPUT_KEY = "__scholarNativeReplayReceiptV1";

export type NativeReplayMethodId =
  | "systematic_review_screening"
  | "meta_analysis"
  | "risk_of_bias"
  | "evidence_certainty"
  | "bayesian_update"
  | "causal_dag_analysis"
  | "causal_effect_estimation"
  | "meta_sensitivity"
  | "study_identity_resolution"
  | "formal_argument_analysis";

export interface NativeReplaySpecification {
  method: VersionedIdentity;
  executor: VersionedIdentity;
  components: ExecutionComponent[];
}

const NATIVE_EXECUTOR: VersionedIdentity = {
  id: "scholar-native-scientific-runtime",
  version: "1.0.0"
};

const NATIVE_METHOD_VERSIONS: Record<NativeReplayMethodId, string> = {
  systematic_review_screening: "1.0.0",
  meta_analysis: "1.0.0",
  risk_of_bias: "1.0.0",
  evidence_certainty: "1.0.0",
  bayesian_update: "1.0.0",
  causal_dag_analysis: "1.0.0",
  causal_effect_estimation: "1.0.0",
  meta_sensitivity: "1.0.0",
  study_identity_resolution: "1.0.0",
  formal_argument_analysis: "1.0.0"
};

export function getNativeReplaySpecification(methodId: string): NativeReplaySpecification | null {
  if (!Object.prototype.hasOwnProperty.call(NATIVE_METHOD_VERSIONS, methodId)) return null;
  const nativeId = methodId as NativeReplayMethodId;
  const method = { id: nativeId, version: NATIVE_METHOD_VERSIONS[nativeId] };
  return {
    method,
    executor: { ...NATIVE_EXECUTOR },
    components: [{ ...method, kind: "method" }]
  };
}

export interface MethodRunRecord {
  id: string;
  projectId: string;
  methods: string[];
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  passageIds: string[];
  insightReportId: string | null;
  createdAt: string;
}

export function persistMethodRun(input: {
  projectId: string;
  methods: string[];
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  passageIds: string[];
  insightReportId?: string | null;
}): MethodRunRecord {
  const runId = id("mrun");
  const createdAt = nowIso();
  const storedOutputs = attachNativeReplayReceipt(runId, input);
  getDb()
    .prepare(
      `
    insert into method_runs (
      id, project_id, methods_json, inputs_json, outputs_json, passage_ids_json, insight_report_id, created_at
    ) values (?, ?, ?, ?, ?, ?, ?, ?)
  `
    )
    .run(
      runId,
      input.projectId,
      json(input.methods),
      json(input.inputs),
      json(storedOutputs),
      json(input.passageIds),
      input.insightReportId ?? null,
      createdAt
    );

  return {
    id: runId,
    projectId: input.projectId,
    methods: input.methods,
    inputs: input.inputs,
    outputs: storedOutputs,
    passageIds: input.passageIds,
    insightReportId: input.insightReportId ?? null,
    createdAt
  };
}

function attachNativeReplayReceipt(
  runId: string,
  input: {
    projectId: string;
    methods: string[];
    inputs: Record<string, unknown>;
    outputs: Record<string, unknown>;
    passageIds: string[];
  }
): Record<string, unknown> {
  if (Object.prototype.hasOwnProperty.call(input.outputs, NATIVE_REPLAY_RECEIPT_OUTPUT_KEY)) {
    return input.outputs;
  }
  if (input.methods.length !== 1) return input.outputs;
  const methodId = input.methods[0];
  const specification = getNativeReplaySpecification(methodId);
  if (!specification || input.inputs.method !== methodId || !("input" in input.inputs)) return input.outputs;
  if (new Set(input.passageIds).size !== input.passageIds.length) return input.outputs;

  const evidence = input.passageIds.length === 0
    ? []
    : loadExactPassageEvidence(input.projectId, input.passageIds);
  if (!evidence) return input.outputs;
  try {
    const receipt = createMethodRunReceipt({
      runId,
      ...specification,
      inputs: {
        ...input.inputs,
        provenance: {
          projectId: input.projectId,
          passageIds: [...input.passageIds]
        }
      },
      evidence,
      output: input.outputs
    });
    return { ...input.outputs, [NATIVE_REPLAY_RECEIPT_OUTPUT_KEY]: receipt };
  } catch {
    // Persistence remains backward compatible. A run without a valid canonical
    // receipt is explicitly non-replayable at the replay boundary.
    return input.outputs;
  }
}

function loadExactPassageEvidence(projectId: string, passageIds: string[]) {
  const placeholders = passageIds.map(() => "?").join(", ");
  const rows = getDb().prepare(
    `select id, content from passages where project_id = ? and id in (${placeholders})`
  ).all(projectId, ...passageIds) as Array<{ id: string; content: string }>;
  const contentById = new Map(rows.map((row) => [String(row.id), String(row.content)]));
  if (passageIds.some((passageId) => !contentById.has(passageId))) return null;
  return passageIds.map((passageId) => ({ id: passageId, content: contentById.get(passageId) as string }));
}

export function getNativeReplayReceipt(outputs: Record<string, unknown>): MethodRunReceipt | null {
  const candidate = outputs[NATIVE_REPLAY_RECEIPT_OUTPUT_KEY];
  return candidate && typeof candidate === "object" ? candidate as MethodRunReceipt : null;
}

export function getMethodRun(runId: string): MethodRunRecord {
  const row = getDb().prepare("select * from method_runs where id = ?").get(runId) as Row | undefined;
  if (!row) throw new Error("Method run not found");
  return rowToRecord(row);
}

export function listMethodRuns(projectId: string, limit = 20): MethodRunRecord[] {
  const rows = getDb()
    .prepare(
      `
    select * from method_runs
    where project_id = ?
    order by created_at desc
    limit ?
  `
    )
    .all(projectId, limit) as Row[];
  return rows.map(rowToRecord);
}

function rowToRecord(row: Row): MethodRunRecord {
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    methods: parseJson(String(r.methods_json || "[]"), []) as string[],
    inputs: parseJson(String(r.inputs_json || "{}"), {}) as Record<string, unknown>,
    outputs: parseJson(String(r.outputs_json || "{}"), {}) as Record<string, unknown>,
    passageIds: parseJson(String(r.passage_ids_json || "[]"), []) as string[],
    insightReportId: r.insight_report_id ? String(r.insight_report_id) : null,
    createdAt: String(r.created_at)
  };
}

import { analyzeCausalDag } from "./causalMethods";
import {
  replayMethodRun as replayCanonicalMethodRun,
  runDeclaredAblation,
  type DeclaredAblationResult,
  type OutcomeMetricDeclaration,
  type RandomizedInterventionalDesign,
  type ReplayDebt,
  type ReplayExecutor,
  type ReplayResult
} from "./replayAblation";
import { assessRiskOfBias } from "./riskOfBias";
import { assessEvidenceCertainty } from "./evidenceCertainty";
import { bayesianUpdate, runMetaAnalysis, screenSystematicReview } from "./scientificMethods";
import { runMetaSensitivity } from "./metaSensitivity";
import { resolveStudyIdentities } from "./studyIdentity";
import { analyzeFormal } from "./formalArgument";
import { estimateCausalEffect } from "./causalEffectEstimation";
import {
  getMethodRun,
  getNativeReplayReceipt,
  getNativeReplaySpecification,
  NATIVE_REPLAY_RECEIPT_OUTPUT_KEY,
  persistMethodRun,
  type MethodRunRecord,
  type NativeReplayMethodId,
  type NativeReplaySpecification
} from "./thinking/methodRunLedger";
import { getDb } from "../db/index";

export { NATIVE_REPLAY_RECEIPT_OUTPUT_KEY };

export interface RegisteredMethodRunExecutor {
  specification: NativeReplaySpecification;
  executor: ReplayExecutor;
}

/**
 * Explicit allow-list for replayable implementations. Registration is keyed by
 * method id and refuses replacement so a caller cannot silently shadow a
 * verified implementation within one registry.
 */
export class MethodRunExecutorRegistry {
  private readonly registrations = new Map<string, RegisteredMethodRunExecutor>();

  register(registration: RegisteredMethodRunExecutor): void {
    const methodId = registration.specification.method.id;
    if (this.registrations.has(methodId)) throw new Error(`Replay executor already registered for ${methodId}`);
    if (
      registration.executor.id !== registration.specification.executor.id
      || registration.executor.version !== registration.specification.executor.version
    ) {
      throw new Error(`Replay executor identity does not match the declared specification for ${methodId}`);
    }
    this.registrations.set(methodId, {
      specification: {
        method: { ...registration.specification.method },
        executor: { ...registration.specification.executor },
        components: registration.specification.components.map((component) => ({ ...component }))
      },
      executor: {
        id: registration.executor.id,
        version: registration.executor.version,
        execute: registration.executor.execute
      }
    });
  }

  get(methodId: string): RegisteredMethodRunExecutor | null {
    const registration = this.registrations.get(methodId);
    if (!registration) return null;
    return {
      specification: {
        method: { ...registration.specification.method },
        executor: { ...registration.specification.executor },
        components: registration.specification.components.map((component) => ({ ...component }))
      },
      executor: { ...registration.executor }
    };
  }

  list(): NativeReplaySpecification[] {
    return [...this.registrations.values()]
      .map((registration) => registration.specification)
      .sort((left, right) => left.method.id.localeCompare(right.method.id));
  }
}

const NATIVE_METHOD_IDS: NativeReplayMethodId[] = [
  "systematic_review_screening",
  "meta_analysis",
  "risk_of_bias",
  "evidence_certainty",
  "bayesian_update",
  "causal_dag_analysis",
  "causal_effect_estimation",
  "meta_sensitivity",
  "study_identity_resolution",
  "formal_argument_analysis"
];

function executeNativeMethod(methodId: NativeReplayMethodId, input: unknown): Record<string, unknown> {
  switch (methodId) {
    case "systematic_review_screening":
      return screenSystematicReview(input as Parameters<typeof screenSystematicReview>[0]) as unknown as Record<string, unknown>;
    case "meta_analysis":
      return runMetaAnalysis(input as Parameters<typeof runMetaAnalysis>[0]) as unknown as Record<string, unknown>;
    case "risk_of_bias":
      return assessRiskOfBias(input as Parameters<typeof assessRiskOfBias>[0]) as unknown as Record<string, unknown>;
    case "evidence_certainty":
      return assessEvidenceCertainty(input as Parameters<typeof assessEvidenceCertainty>[0]) as unknown as Record<string, unknown>;
    case "bayesian_update":
      return bayesianUpdate(input as Parameters<typeof bayesianUpdate>[0]) as unknown as Record<string, unknown>;
    case "causal_dag_analysis":
      return analyzeCausalDag(input as Parameters<typeof analyzeCausalDag>[0]) as unknown as Record<string, unknown>;
    case "causal_effect_estimation":
      return estimateCausalEffect(input as Parameters<typeof estimateCausalEffect>[0]) as unknown as Record<string, unknown>;
    case "meta_sensitivity":
      return runMetaSensitivity(input as Parameters<typeof runMetaSensitivity>[0]) as unknown as Record<string, unknown>;
    case "study_identity_resolution": {
      const declared = input as { records: Parameters<typeof resolveStudyIdentities>[0]; options?: Parameters<typeof resolveStudyIdentities>[1] };
      return resolveStudyIdentities(declared.records, declared.options) as unknown as Record<string, unknown>;
    }
    case "formal_argument_analysis":
      return analyzeFormal(input as Parameters<typeof analyzeFormal>[0]) as unknown as Record<string, unknown>;
  }
}

function nativeExecutor(methodId: NativeReplayMethodId, specification: NativeReplaySpecification): ReplayExecutor {
  return {
    ...specification.executor,
    execute(context) {
      if (context.method.id !== specification.method.id || context.method.version !== specification.method.version) {
        throw new Error(`Method identity does not match registered native implementation ${specification.method.id}`);
      }
      if (!context.activeComponents.some((component) => component.id === methodId)) {
        throw new Error(`Declared native method component ${methodId} was removed; no substitute output is inferred`);
      }
      if (!context.inputs || typeof context.inputs !== "object") throw new Error("Stored native method inputs are invalid");
      const stored = context.inputs as Record<string, unknown>;
      if (stored.method !== methodId || !("input" in stored)) {
        throw new Error(`Stored inputs do not declare native method ${methodId}`);
      }
      const provenance = stored.provenance;
      if (!provenance || typeof provenance !== "object") throw new Error("Stored project provenance is missing");
      const declared = provenance as Record<string, unknown>;
      if (typeof declared.projectId !== "string" || !Array.isArray(declared.passageIds)) {
        throw new Error("Stored project or passage provenance is invalid");
      }
      const declaredPassages = declared.passageIds.map(String).sort();
      const suppliedPassages = context.evidence.map((item) => item.id).sort();
      if (JSON.stringify(declaredPassages) !== JSON.stringify(suppliedPassages)) {
        throw new Error("Replay evidence does not match stored passage provenance");
      }
      if (methodId === "risk_of_bias") {
        const methodInput = stored.input as Record<string, unknown>;
        const sourceId = methodInput?.sourceId;
        const source = typeof sourceId === "string"
          ? getDb().prepare("select id from sources where id = ? and project_id = ?").get(sourceId, declared.projectId)
          : null;
        if (!source) throw new Error("Risk-of-bias source no longer belongs to the recorded project");
      }
      return executeNativeMethod(methodId, stored.input);
    }
  };
}

export function createNativeMethodRunExecutorRegistry(): MethodRunExecutorRegistry {
  const registry = new MethodRunExecutorRegistry();
  for (const methodId of NATIVE_METHOD_IDS) {
    const specification = getNativeReplaySpecification(methodId);
    if (!specification) continue;
    registry.register({ specification, executor: nativeExecutor(methodId, specification) });
  }
  return registry;
}

const defaultRegistry = createNativeMethodRunExecutorRegistry();

export type DurableReplayDebt = ReplayDebt
  | "non_replayable_method"
  | "executor_not_registered"
  | "method_version_not_registered"
  | "project_provenance_mismatch";

export interface DurableMethodRunReplay {
  sourceMethodRunId: string;
  projectId: string;
  status: ReplayResult["status"] | "non_replayable";
  debt: DurableReplayDebt[];
  replay: ReplayResult | null;
  auditMethodRunId: string;
}

interface ReplayEvaluation extends Omit<DurableMethodRunReplay, "auditMethodRunId"> {
  source: MethodRunRecord;
  registration: RegisteredMethodRunExecutor | null;
  evidence: Array<{ id: string; content: string }>;
}

function loadCurrentEvidence(run: MethodRunRecord): Array<{ id: string; content: string }> {
  if (run.passageIds.length === 0) return [];
  const placeholders = run.passageIds.map(() => "?").join(", ");
  const rows = getDb().prepare(
    `select id, content from passages where project_id = ? and id in (${placeholders})`
  ).all(run.projectId, ...run.passageIds) as Array<{ id: string; content: string }>;
  const contentById = new Map(rows.map((row) => [String(row.id), String(row.content)]));
  return run.passageIds
    .filter((passageId) => contentById.has(passageId))
    .map((passageId) => ({ id: passageId, content: contentById.get(passageId) as string }));
}

async function evaluateReplay(
  source: MethodRunRecord,
  registry: MethodRunExecutorRegistry
): Promise<ReplayEvaluation> {
  const receipt = getNativeReplayReceipt(source.outputs);
  const registeredMethod = source.methods.length === 1 ? registry.get(source.methods[0]) : null;
  const evidence = loadCurrentEvidence(source);
  if (!receipt) {
    const debt: DurableReplayDebt[] = ["missing_receipt"];
    if (!registeredMethod) debt.unshift("non_replayable_method");
    return {
      sourceMethodRunId: source.id,
      projectId: source.projectId,
      status: "non_replayable",
      debt,
      replay: null,
      source,
      registration: registeredMethod,
      evidence
    };
  }
  const registration = registry.get(receipt.method.id);
  if (!registration) {
    return {
      sourceMethodRunId: source.id,
      projectId: source.projectId,
      status: "non_replayable",
      debt: ["executor_not_registered"],
      replay: null,
      source,
      registration: null,
      evidence
    };
  }
  if (
    registration.specification.method.version !== receipt.method.version
    || registration.specification.method.id !== receipt.method.id
  ) {
    return {
      sourceMethodRunId: source.id,
      projectId: source.projectId,
      status: "blocked",
      debt: ["method_version_not_registered"],
      replay: null,
      source,
      registration,
      evidence
    };
  }
  const receiptInputs = receipt.inputs && typeof receipt.inputs === "object"
    ? receipt.inputs as Record<string, unknown>
    : null;
  const provenance = receiptInputs?.provenance && typeof receiptInputs.provenance === "object"
    ? receiptInputs.provenance as Record<string, unknown>
    : null;
  const declaredPassageIds = Array.isArray(provenance?.passageIds)
    ? provenance.passageIds.map(String)
    : null;
  if (
    provenance?.projectId !== source.projectId
    || !declaredPassageIds
    || JSON.stringify(declaredPassageIds) !== JSON.stringify(source.passageIds)
  ) {
    return {
      sourceMethodRunId: source.id,
      projectId: source.projectId,
      status: "blocked",
      debt: ["project_provenance_mismatch"],
      replay: null,
      source,
      registration,
      evidence
    };
  }
  const replay = await replayCanonicalMethodRun({ receipt, executor: registration.executor, evidence });
  return {
    sourceMethodRunId: source.id,
    projectId: source.projectId,
    status: replay.status,
    debt: replay.debt,
    replay,
    source,
    registration,
    evidence
  };
}

function persistReplayAudit(evaluation: ReplayEvaluation): string {
  const audit = persistMethodRun({
    projectId: evaluation.source.projectId,
    methods: ["method_run_replay"],
    inputs: {
      sourceMethodRunId: evaluation.source.id,
      sourceMethods: evaluation.source.methods,
      sourcePassageIds: evaluation.source.passageIds
    },
    outputs: {
      status: evaluation.status,
      debt: evaluation.debt,
      replay: evaluation.replay
    },
    passageIds: evaluation.source.passageIds
  });
  return audit.id;
}

export async function replayMethodRun(
  runId: string,
  registry: MethodRunExecutorRegistry = defaultRegistry
): Promise<DurableMethodRunReplay> {
  const evaluation = await evaluateReplay(getMethodRun(runId), registry);
  const auditMethodRunId = persistReplayAudit(evaluation);
  return {
    sourceMethodRunId: evaluation.sourceMethodRunId,
    projectId: evaluation.projectId,
    status: evaluation.status,
    debt: evaluation.debt,
    replay: evaluation.replay,
    auditMethodRunId
  };
}

export interface MethodRunAblationOptions {
  budget?: { maxExecutions: number };
  design?: RandomizedInterventionalDesign;
  registry?: MethodRunExecutorRegistry;
}

export interface DurableMethodRunAblation {
  sourceMethodRunId: string;
  projectId: string;
  status: "completed" | "completed_with_failures" | "blocked" | "non_replayable" | "failed";
  debt: DurableReplayDebt[] | string[];
  preflight: Omit<DurableMethodRunReplay, "auditMethodRunId">;
  ablation: DeclaredAblationResult | null;
  error: string | null;
  auditMethodRunId: string;
}

function publicPreflight(evaluation: ReplayEvaluation): Omit<DurableMethodRunReplay, "auditMethodRunId"> {
  return {
    sourceMethodRunId: evaluation.sourceMethodRunId,
    projectId: evaluation.projectId,
    status: evaluation.status,
    debt: evaluation.debt,
    replay: evaluation.replay
  };
}

function persistAblationAudit(input: {
  source: MethodRunRecord;
  componentIds: string[];
  metrics: OutcomeMetricDeclaration[];
  budget: { maxExecutions: number };
  design?: RandomizedInterventionalDesign;
  status: DurableMethodRunAblation["status"];
  debt: string[];
  preflight: Omit<DurableMethodRunReplay, "auditMethodRunId">;
  ablation: DeclaredAblationResult | null;
  error: string | null;
}): string {
  return persistMethodRun({
    projectId: input.source.projectId,
    methods: ["method_run_ablation"],
    inputs: {
      sourceMethodRunId: input.source.id,
      sourceMethods: input.source.methods,
      sourcePassageIds: input.source.passageIds,
      removedComponentIds: input.componentIds,
      metrics: input.metrics,
      budget: input.budget,
      design: input.design ?? null
    },
    outputs: {
      status: input.status,
      debt: input.debt,
      preflight: input.preflight,
      ablation: input.ablation,
      error: input.error
    },
    passageIds: input.source.passageIds
  }).id;
}

export async function ablateMethodRun(
  runId: string,
  componentIds: string[],
  metrics: OutcomeMetricDeclaration[],
  options: MethodRunAblationOptions = {}
): Promise<DurableMethodRunAblation> {
  const source = getMethodRun(runId);
  const registry = options.registry ?? defaultRegistry;
  const evaluation = await evaluateReplay(source, registry);
  const preflight = publicPreflight(evaluation);
  const budget = options.budget ?? { maxExecutions: componentIds.length + 1 };
  if (evaluation.status !== "matched" || !evaluation.registration) {
    const status = evaluation.status === "non_replayable" ? "non_replayable" : "blocked";
    const auditMethodRunId = persistAblationAudit({
      source,
      componentIds,
      metrics,
      budget,
      design: options.design,
      status,
      debt: evaluation.debt,
      preflight,
      ablation: null,
      error: null
    });
    return {
      sourceMethodRunId: source.id,
      projectId: source.projectId,
      status,
      debt: evaluation.debt,
      preflight,
      ablation: null,
      error: null,
      auditMethodRunId
    };
  }

  const receipt = getNativeReplayReceipt(source.outputs);
  if (!receipt) throw new Error("Matched replay did not retain its canonical receipt");
  try {
    const ablation = await runDeclaredAblation({
      runId: source.id,
      method: receipt.method,
      executor: evaluation.registration.executor,
      inputs: receipt.inputs,
      evidence: evaluation.evidence,
      components: receipt.components,
      variants: componentIds.map((componentId) => ({
        id: `without:${componentId}`,
        removedComponentId: componentId
      })),
      metrics,
      budget,
      design: options.design
    });
    const hasFailures = ablation.baseline.status === "failed"
      || ablation.baseline.metricDebt.length > 0
      || ablation.negativeResults.length > 0;
    const status = hasFailures ? "completed_with_failures" : "completed";
    const auditMethodRunId = persistAblationAudit({
      source,
      componentIds,
      metrics,
      budget,
      design: options.design,
      status,
      debt: [],
      preflight,
      ablation,
      error: null
    });
    return {
      sourceMethodRunId: source.id,
      projectId: source.projectId,
      status,
      debt: [],
      preflight,
      ablation,
      error: null,
      auditMethodRunId
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const debt = ["ablation_execution_failed"];
    const auditMethodRunId = persistAblationAudit({
      source,
      componentIds,
      metrics,
      budget,
      design: options.design,
      status: "failed",
      debt,
      preflight,
      ablation: null,
      error: message
    });
    return {
      sourceMethodRunId: source.id,
      projectId: source.projectId,
      status: "failed",
      debt,
      preflight,
      ablation: null,
      error: message,
      auditMethodRunId
    };
  }
}

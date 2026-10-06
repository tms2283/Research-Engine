import { createHash } from "node:crypto";

const HARD_MAX_VARIANTS = 32;

export interface VersionedIdentity {
  id: string;
  version: string;
}

export interface ExecutionComponent extends VersionedIdentity {
  kind: "method" | "component";
}

export interface EvidenceContent {
  id: string;
  content: unknown;
}

export interface EvidenceDigest {
  id: string;
  digest: string;
}

export interface ReplayExecutionContext {
  runId: string;
  inputs: unknown;
  evidence: EvidenceContent[];
  method: VersionedIdentity;
  activeComponents: ExecutionComponent[];
  removedComponentId: string | null;
}

export interface ReplayExecutor extends VersionedIdentity {
  execute(context: ReplayExecutionContext): unknown | Promise<unknown>;
}

export interface MethodRunReceipt {
  schemaVersion: 1;
  runId: string;
  method: VersionedIdentity;
  executor: VersionedIdentity;
  components: ExecutionComponent[];
  inputs: unknown;
  evidence: EvidenceDigest[];
  digests: {
    inputs: string;
    evidence: string;
    execution: string;
    output: string;
    receipt: string;
  };
}

export interface RuntimeExecutionReceipt {
  status: "succeeded" | "failed";
  method: VersionedIdentity;
  executor: VersionedIdentity;
  activeComponents: ExecutionComponent[];
  removedComponentId: string | null;
  inputDigest: string;
  evidence: EvidenceDigest[];
  evidenceDigest: string;
  executionDigest: string;
  outputDigest: string | null;
  receiptDigest: string;
  error: string | null;
}

export type ReplayDebt =
  | "missing_receipt"
  | "invalid_receipt"
  | "missing_executor"
  | "executor_identity_mismatch"
  | "missing_evidence"
  | "unexpected_evidence"
  | "evidence_digest_mismatch"
  | "input_digest_mismatch"
  | "evidence_set_digest_mismatch"
  | "execution_digest_mismatch"
  | "receipt_digest_mismatch"
  | "execution_failed"
  | "output_digest_mismatch";

export interface ReplayResult {
  status: "matched" | "drifted" | "blocked" | "failed";
  debt: ReplayDebt[];
  receiptIntegrity: boolean;
  nondeterminismDetected: boolean;
  execution: RuntimeExecutionReceipt | null;
  note: string;
}

export interface AblationVariantDeclaration {
  id: string;
  removedComponentId: string;
}

export interface OutcomeMetricDeclaration {
  id: string;
  path: string[];
  min: number;
  max: number;
  direction: "higher_is_better" | "lower_is_better";
}

export interface RandomizedInterventionalDesign {
  kind: "randomized_interventional";
  declarationId: string;
  intervention: string;
  assignmentMechanism: string;
  experimentalUnits: string;
}

export interface AblationMetricDelta {
  metricId: string;
  baseline: number;
  variant: number;
  rawDelta: number;
  contributionScore: number;
  formula: "(baseline - variant) / (max - min)" | "(variant - baseline) / (max - min)";
}

export interface AblationExecutionResult {
  status: "succeeded" | "failed";
  receipt: RuntimeExecutionReceipt;
  output: unknown | null;
  error: string | null;
  metricValues: Record<string, number>;
  metricDebt: string[];
}

export interface AblationVariantResult extends AblationExecutionResult {
  variantId: string;
  removedComponentId: string;
  metrics: AblationMetricDelta[];
}

export interface AblationNegativeResult {
  target: "baseline" | "variant";
  variantId: string | null;
  removedComponentId: string | null;
  error: string;
  receiptDigest: string;
}

export interface DeclaredAblationResult {
  runId: string;
  baseline: AblationExecutionResult;
  variants: AblationVariantResult[];
  negativeResults: AblationNegativeResult[];
  causalInterpretation: {
    status: "unsupported" | "design_declared";
    reason: string;
    declarationId: string | null;
  };
  receiptDigest: string;
}

function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function canonicalValue(value: unknown, path = "$"): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`Canonical content contains a non-finite number at ${path}`);
    return Object.is(value, -0) ? 0 : value;
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => {
      if (item === undefined) throw new Error(`Canonical content contains undefined at ${path}[${index}]`);
      return canonicalValue(item, `${path}[${index}]`);
    });
  }
  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error(`Canonical content contains a non-plain object at ${path}`);
    }
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => {
          if (item === undefined) throw new Error(`Canonical content contains undefined at ${path}.${key}`);
          return [key, canonicalValue(item, `${path}.${key}`)];
        })
    );
  }
  throw new Error(`Canonical content contains unsupported ${typeof value} at ${path}`);
}

export function canonicalContentDigest(value: unknown): string {
  const serialized = JSON.stringify(canonicalValue(value));
  return `sha256:${createHash("sha256").update(serialized, "utf8").digest("hex")}`;
}

function normalizeIdentity(identity: VersionedIdentity, label: string): VersionedIdentity {
  if (!nonBlank(identity?.id) || !nonBlank(identity?.version)) {
    throw new Error(`${label} id and version are required`);
  }
  return { id: identity.id.trim(), version: identity.version.trim() };
}

function normalizeComponents(components: ExecutionComponent[] = []): ExecutionComponent[] {
  const normalized = components.map((component) => ({
    ...normalizeIdentity(component, "Component"),
    kind: component.kind
  }));
  if (normalized.some((component) => component.kind !== "method" && component.kind !== "component")) {
    throw new Error("Every execution component must declare kind method or component");
  }
  const ids = normalized.map((component) => component.id);
  if (new Set(ids).size !== ids.length) throw new Error("Execution component ids must be unique");
  return normalized.sort((left, right) => left.id.localeCompare(right.id));
}

function evidenceReceipts(evidence: EvidenceContent[]): EvidenceDigest[] {
  const normalized = evidence.map((item) => {
    if (!nonBlank(item?.id)) throw new Error("Evidence id is required");
    return { id: item.id.trim(), digest: canonicalContentDigest(item.content) };
  });
  const ids = normalized.map((item) => item.id);
  if (new Set(ids).size !== ids.length) throw new Error("Evidence ids must be unique");
  return normalized.sort((left, right) => left.id.localeCompare(right.id));
}

function normalizeEvidence(evidence: EvidenceContent[]): EvidenceContent[] {
  evidenceReceipts(evidence);
  return evidence
    .map((item) => ({ id: item.id.trim(), content: canonicalValue(item.content) }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

function executionDigest(
  method: VersionedIdentity,
  executor: VersionedIdentity,
  components: ExecutionComponent[]
): string {
  return canonicalContentDigest({
    method: { id: method.id, version: method.version },
    executor: { id: executor.id, version: executor.version },
    activeComponents: components
  });
}

function evidenceSetDigest(evidence: EvidenceDigest[]): string {
  return canonicalContentDigest(evidence);
}

function methodReceiptPayload(receipt: Omit<MethodRunReceipt, "digests">, digests: Omit<MethodRunReceipt["digests"], "receipt">) {
  return { ...receipt, digests };
}

export function createMethodRunReceipt(input: {
  runId: string;
  method: VersionedIdentity;
  executor: VersionedIdentity;
  components?: ExecutionComponent[];
  inputs: unknown;
  evidence: EvidenceContent[];
  output: unknown;
}): MethodRunReceipt {
  if (!nonBlank(input.runId)) throw new Error("MethodRun id is required");
  const method = normalizeIdentity(input.method, "Method");
  const executor = normalizeIdentity(input.executor, "Executor");
  const components = normalizeComponents(input.components);
  const inputs = canonicalValue(input.inputs);
  const evidence = evidenceReceipts(input.evidence);
  const base = {
    schemaVersion: 1 as const,
    runId: input.runId.trim(),
    method,
    executor,
    components,
    inputs,
    evidence
  };
  const withoutReceiptDigest = {
    inputs: canonicalContentDigest(inputs),
    evidence: evidenceSetDigest(evidence),
    execution: executionDigest(method, executor, components),
    output: canonicalContentDigest(input.output)
  };
  return {
    ...base,
    digests: {
      ...withoutReceiptDigest,
      receipt: canonicalContentDigest(methodReceiptPayload(base, withoutReceiptDigest))
    }
  };
}

function uniqueDebt(debt: ReplayDebt[]): ReplayDebt[] {
  return [...new Set(debt)];
}

function validateReceiptIntegrity(receipt: MethodRunReceipt): ReplayDebt[] {
  const debt: ReplayDebt[] = [];
  const components = normalizeComponents(receipt.components);
  const inputDigest = canonicalContentDigest(receipt.inputs);
  const evidenceDigest = evidenceSetDigest(receipt.evidence);
  const declaredExecutionDigest = executionDigest(receipt.method, receipt.executor, components);
  if (inputDigest !== receipt.digests.inputs) debt.push("input_digest_mismatch");
  if (evidenceDigest !== receipt.digests.evidence) debt.push("evidence_set_digest_mismatch");
  if (declaredExecutionDigest !== receipt.digests.execution) debt.push("execution_digest_mismatch");
  const { receipt: _ignored, ...withoutReceipt } = receipt.digests;
  const expectedReceiptDigest = canonicalContentDigest(methodReceiptPayload({
    schemaVersion: receipt.schemaVersion,
    runId: receipt.runId,
    method: receipt.method,
    executor: receipt.executor,
    components,
    inputs: receipt.inputs,
    evidence: receipt.evidence
  }, withoutReceipt));
  if (expectedReceiptDigest !== receipt.digests.receipt) debt.push("receipt_digest_mismatch");
  return debt;
}

function compareEvidence(expected: EvidenceDigest[], actual: EvidenceContent[]): ReplayDebt[] {
  const debt: ReplayDebt[] = [];
  const actualById = new Map(evidenceReceipts(actual).map((item) => [item.id, item.digest]));
  const expectedIds = new Set(expected.map((item) => item.id));
  if (expected.some((item) => !actualById.has(item.id))) debt.push("missing_evidence");
  if ([...actualById.keys()].some((id) => !expectedIds.has(id))) debt.push("unexpected_evidence");
  if (expected.some((item) => actualById.has(item.id) && actualById.get(item.id) !== item.digest)) {
    debt.push("evidence_digest_mismatch");
  }
  return debt;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && nonBlank(error.message)) return error.message;
  if (typeof error === "string" && nonBlank(error)) return error;
  return "Executor failed without a usable error message";
}

async function executeWithReceipt(input: {
  runId: string;
  method: VersionedIdentity;
  executor: ReplayExecutor;
  inputs: unknown;
  evidence: EvidenceContent[];
  activeComponents: ExecutionComponent[];
  removedComponentId: string | null;
}): Promise<{ receipt: RuntimeExecutionReceipt; output: unknown | null; error: string | null }> {
  const normalizedEvidence = normalizeEvidence(input.evidence);
  const inputDigest = canonicalContentDigest(input.inputs);
  const evidence = evidenceReceipts(normalizedEvidence);
  const evidenceDigest = evidenceSetDigest(evidence);
  const declaredExecutionDigest = executionDigest(input.method, input.executor, input.activeComponents);
  const receiptContext = {
    method: { id: input.method.id, version: input.method.version },
    executor: { id: input.executor.id, version: input.executor.version },
    activeComponents: input.activeComponents.map((component) => ({ ...component })),
    removedComponentId: input.removedComponentId,
    inputDigest,
    evidence,
    evidenceDigest,
    executionDigest: declaredExecutionDigest
  };
  try {
    const rawOutput = await input.executor.execute({
      runId: input.runId,
      inputs: canonicalValue(input.inputs),
      evidence: normalizedEvidence,
      method: { ...input.method },
      activeComponents: input.activeComponents.map((component) => ({ ...component })),
      removedComponentId: input.removedComponentId
    });
    const output = canonicalValue(rawOutput);
    const outputDigest = canonicalContentDigest(output);
    const receiptBase = {
      status: "succeeded" as const,
      ...receiptContext,
      outputDigest,
      error: null
    };
    return {
      receipt: { ...receiptBase, receiptDigest: canonicalContentDigest(receiptBase) },
      output,
      error: null
    };
  } catch (error) {
    const message = errorMessage(error);
    const receiptBase = {
      status: "failed" as const,
      ...receiptContext,
      outputDigest: null,
      error: message
    };
    return {
      receipt: { ...receiptBase, receiptDigest: canonicalContentDigest(receiptBase) },
      output: null,
      error: message
    };
  }
}

export async function replayMethodRun(input: {
  receipt?: MethodRunReceipt;
  executor?: ReplayExecutor;
  evidence: EvidenceContent[];
}): Promise<ReplayResult> {
  if (!input.receipt) {
    return {
      status: "blocked",
      debt: ["missing_receipt"],
      receiptIntegrity: false,
      nondeterminismDetected: false,
      execution: null,
      note: "Replay blocked: no content-addressed MethodRun receipt was supplied."
    };
  }

  const receipt = input.receipt;
  let integrityDebt: ReplayDebt[];
  let evidenceDebt: ReplayDebt[];
  try {
    integrityDebt = validateReceiptIntegrity(receipt);
    evidenceDebt = compareEvidence(receipt.evidence, input.evidence);
  } catch {
    integrityDebt = ["invalid_receipt"];
    evidenceDebt = [];
  }
  const debt: ReplayDebt[] = [...integrityDebt, ...evidenceDebt];
  if (!input.executor) debt.push("missing_executor");
  else if (input.executor.id !== receipt.executor.id || input.executor.version !== receipt.executor.version) {
    debt.push("executor_identity_mismatch");
  }
  const blockingDebt = uniqueDebt(debt);
  if (blockingDebt.length > 0) {
    return {
      status: "blocked",
      debt: blockingDebt,
      receiptIntegrity: integrityDebt.length === 0,
      nondeterminismDetected: false,
      execution: null,
      note: "Replay blocked because the exact recorded execution boundary could not be reconstructed."
    };
  }

  const execution = await executeWithReceipt({
    runId: receipt.runId,
    method: receipt.method,
    executor: input.executor as ReplayExecutor,
    inputs: receipt.inputs,
    evidence: input.evidence,
    activeComponents: receipt.components,
    removedComponentId: null
  });
  if (execution.receipt.status === "failed") {
    return {
      status: "failed",
      debt: ["execution_failed"],
      receiptIntegrity: true,
      nondeterminismDetected: false,
      execution: execution.receipt,
      note: `Replay executor failed: ${execution.error}`
    };
  }
  if (execution.receipt.outputDigest !== receipt.digests.output) {
    return {
      status: "drifted",
      debt: ["output_digest_mismatch"],
      receiptIntegrity: true,
      nondeterminismDetected: true,
      execution: execution.receipt,
      note: "The same declared inputs, evidence, executor version, and method version produced a different output. This is nondeterminism or undeclared runtime drift."
    };
  }
  return {
    status: "matched",
    debt: [],
    receiptIntegrity: true,
    nondeterminismDetected: false,
    execution: execution.receipt,
    note: "Replay output matched the recorded normalized output digest."
  };
}

function normalizeMetricDeclarations(metrics: OutcomeMetricDeclaration[]): OutcomeMetricDeclaration[] {
  if (!Array.isArray(metrics) || metrics.length === 0) throw new Error("At least one bounded outcome metric is required");
  const ids = new Set<string>();
  return metrics.map((metric) => {
    if (!nonBlank(metric.id)) throw new Error("Metric id is required");
    if (ids.has(metric.id)) throw new Error("Metric ids must be unique");
    ids.add(metric.id);
    if (!Array.isArray(metric.path) || metric.path.length === 0 || metric.path.some((part) => !nonBlank(part))) {
      throw new Error(`Metric ${metric.id} requires a non-empty output path`);
    }
    if (!Number.isFinite(metric.min) || !Number.isFinite(metric.max) || metric.max <= metric.min) {
      throw new Error(`Metric ${metric.id} requires finite bounds with max greater than min`);
    }
    if (metric.direction !== "higher_is_better" && metric.direction !== "lower_is_better") {
      throw new Error(`Metric ${metric.id} requires an explicit outcome direction`);
    }
    return { ...metric, id: metric.id.trim(), path: metric.path.map((part) => part.trim()) };
  });
}

function readMetric(output: unknown, metric: OutcomeMetricDeclaration): number {
  let value = output;
  for (const part of metric.path) {
    if (!value || typeof value !== "object" || !(part in value)) {
      throw new Error(`Metric ${metric.id} output path ${metric.path.join(".")} is missing`);
    }
    value = (value as Record<string, unknown>)[part];
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Metric ${metric.id} must resolve to a finite number`);
  }
  if (value < metric.min || value > metric.max) {
    throw new Error(`Metric ${metric.id} value ${value} is outside declared bounds [${metric.min}, ${metric.max}]`);
  }
  return value;
}

function metricValues(output: unknown, metrics: OutcomeMetricDeclaration[]): {
  values: Record<string, number>;
  debt: string[];
} {
  const values: Record<string, number> = {};
  const debt: string[] = [];
  for (const metric of metrics) {
    try {
      values[metric.id] = readMetric(output, metric);
    } catch (error) {
      debt.push(errorMessage(error));
    }
  }
  return { values, debt };
}

function validateAblation(input: {
  runId: string;
  method: VersionedIdentity;
  executor: ReplayExecutor;
  components: ExecutionComponent[];
  variants: AblationVariantDeclaration[];
  metrics: OutcomeMetricDeclaration[];
  budget: { maxExecutions: number };
}) {
  if (!nonBlank(input.runId)) throw new Error("MethodRun id is required");
  normalizeIdentity(input.method, "Method");
  normalizeIdentity(input.executor, "Executor");
  const components = normalizeComponents(input.components);
  const componentIds = new Set(components.map((component) => component.id));
  if (!Array.isArray(input.variants) || input.variants.length === 0) {
    throw new Error("At least one declared ablation variant is required");
  }
  if (input.variants.length > HARD_MAX_VARIANTS) {
    throw new Error(`Ablation exceeds the hard cap of ${HARD_MAX_VARIANTS} variants`);
  }
  const variantIds = new Set<string>();
  const removals = new Set<string>();
  for (const variant of input.variants) {
    if (!nonBlank(variant.id) || !nonBlank(variant.removedComponentId)) {
      throw new Error("Every ablation variant requires an id and exactly one removed component id");
    }
    if (variantIds.has(variant.id)) throw new Error(`Duplicate variant id: ${variant.id}`);
    if (removals.has(variant.removedComponentId)) {
      throw new Error(`Duplicate removal variant for component: ${variant.removedComponentId}`);
    }
    if (!componentIds.has(variant.removedComponentId)) {
      throw new Error(`Ablation variant ${variant.id} does not remove a declared component`);
    }
    variantIds.add(variant.id);
    removals.add(variant.removedComponentId);
  }
  const requiredExecutions = input.variants.length + 1;
  if (!Number.isInteger(input.budget?.maxExecutions) || input.budget.maxExecutions < requiredExecutions) {
    throw new Error(`Ablation budget must allow all ${requiredExecutions} declared executions`);
  }
  return { components, metrics: normalizeMetricDeclarations(input.metrics) };
}

function causalInterpretation(design: RandomizedInterventionalDesign | undefined): DeclaredAblationResult["causalInterpretation"] {
  const complete = design?.kind === "randomized_interventional"
    && nonBlank(design.declarationId)
    && nonBlank(design.intervention)
    && nonBlank(design.assignmentMechanism)
    && nonBlank(design.experimentalUnits);
  if (!complete) {
    return {
      status: "unsupported",
      reason: "Component-removal deltas are descriptive. Causal attribution is unsupported without an explicit randomized interventional design declaration.",
      declarationId: null
    };
  }
  return {
    status: "design_declared",
    reason: "A randomized interventional design was explicitly declared; the declaration permits causal evaluation but does not by itself prove a causal claim.",
    declarationId: design.declarationId
  };
}

export async function runDeclaredAblation(input: {
  runId: string;
  method: VersionedIdentity;
  executor: ReplayExecutor;
  inputs: unknown;
  evidence: EvidenceContent[];
  components: ExecutionComponent[];
  variants: AblationVariantDeclaration[];
  metrics: OutcomeMetricDeclaration[];
  budget: { maxExecutions: number };
  design?: RandomizedInterventionalDesign;
}): Promise<DeclaredAblationResult> {
  const normalized = validateAblation(input);
  const method = normalizeIdentity(input.method, "Method");
  const executorIdentity = normalizeIdentity(input.executor, "Executor");
  const evidence = normalizeEvidence(input.evidence);
  const baselineExecution = await executeWithReceipt({
    runId: input.runId,
    method,
    executor: input.executor,
    inputs: input.inputs,
    evidence,
    activeComponents: normalized.components,
    removedComponentId: null
  });
  const baselineMetrics = baselineExecution.receipt.status === "succeeded"
    ? metricValues(baselineExecution.output, normalized.metrics)
    : { values: {}, debt: [] };
  const baseline: AblationExecutionResult = {
    status: baselineExecution.receipt.status,
    receipt: baselineExecution.receipt,
    output: baselineExecution.output,
    error: baselineExecution.error,
    metricValues: baselineMetrics.values,
    metricDebt: baselineMetrics.debt
  };

  const variants: AblationVariantResult[] = [];
  const negativeResults: AblationNegativeResult[] = [];
  if (baselineExecution.error) {
    negativeResults.push({
      target: "baseline",
      variantId: null,
      removedComponentId: null,
      error: baselineExecution.error,
      receiptDigest: baselineExecution.receipt.receiptDigest
    });
  }
  for (const metricError of baselineMetrics.debt) {
    negativeResults.push({
      target: "baseline",
      variantId: null,
      removedComponentId: null,
      error: metricError,
      receiptDigest: baselineExecution.receipt.receiptDigest
    });
  }
  for (const declaration of input.variants) {
    const activeComponents = normalized.components.filter(
      (component) => component.id !== declaration.removedComponentId
    );
    const execution = await executeWithReceipt({
      runId: input.runId,
      method,
      executor: input.executor,
      inputs: input.inputs,
      evidence,
      activeComponents,
      removedComponentId: declaration.removedComponentId
    });
    const variantMetricValues = execution.receipt.status === "succeeded"
      ? metricValues(execution.output, normalized.metrics)
      : { values: {}, debt: [] };
    const deltas: AblationMetricDelta[] = [];
    for (const metric of normalized.metrics) {
      const baselineValue = baselineMetrics.values[metric.id];
      const variantValue = variantMetricValues.values[metric.id];
      if (baselineValue === undefined || variantValue === undefined) continue;
      const rawDelta = variantValue - baselineValue;
      const higherIsBetter = metric.direction === "higher_is_better";
      deltas.push({
        metricId: metric.id,
        baseline: baselineValue,
        variant: variantValue,
        rawDelta,
        contributionScore: higherIsBetter
          ? (baselineValue - variantValue) / (metric.max - metric.min)
          : (variantValue - baselineValue) / (metric.max - metric.min),
        formula: higherIsBetter
          ? "(baseline - variant) / (max - min)"
          : "(variant - baseline) / (max - min)"
      });
    }
    const variant: AblationVariantResult = {
      variantId: declaration.id,
      removedComponentId: declaration.removedComponentId,
      status: execution.receipt.status,
      receipt: execution.receipt,
      output: execution.output,
      error: execution.error,
      metricValues: variantMetricValues.values,
      metricDebt: variantMetricValues.debt,
      metrics: deltas
    };
    variants.push(variant);
    if (execution.error) {
      negativeResults.push({
        target: "variant",
        variantId: declaration.id,
        removedComponentId: declaration.removedComponentId,
        error: execution.error,
        receiptDigest: execution.receipt.receiptDigest
      });
    }
    for (const metricError of variantMetricValues.debt) {
      negativeResults.push({
        target: "variant",
        variantId: declaration.id,
        removedComponentId: declaration.removedComponentId,
        error: metricError,
        receiptDigest: execution.receipt.receiptDigest
      });
    }
  }

  const interpretation = causalInterpretation(input.design);
  const receiptDigest = canonicalContentDigest({
    runId: input.runId,
    method,
    executor: executorIdentity,
    baselineReceipt: baseline.receipt,
    variantReceipts: variants.map((variant) => ({
      variantId: variant.variantId,
      removedComponentId: variant.removedComponentId,
      receipt: variant.receipt,
      metrics: variant.metrics,
      metricDebt: variant.metricDebt
    })),
    causalInterpretation: interpretation
  });
  return {
    runId: input.runId,
    baseline,
    variants,
    negativeResults,
    causalInterpretation: interpretation,
    receiptDigest
  };
}

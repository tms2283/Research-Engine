/**
 * A persistent-friendly, pure record of what a research run has (and has not)
 * covered.  This is intentionally an evidence ledger, not a claim that a
 * search is complete.
 */

export const COVERAGE_LEDGER_VERSION = 1 as const;

export type SearchAttemptStatus = "succeeded" | "failed" | "inaccessible";
export type QueryFamilyState = "unsearched" | "covered" | "failed" | "inaccessible" | "mixed";
export type StopReason = "budget_exhausted" | "saturation" | "declared_universe_exhausted";

export interface DeclaredSourceUniverse {
  /** Stable identifier for the finite universe being tracked. */
  id: string;
  /** A class such as "primary_literature", "case_law", or "named_archives". */
  sourceClass: string;
  /** Finite, explicitly named targets. An empty list is not exhaustible evidence. */
  sourceIds: readonly string[];
}

export interface DeclaredQueryFamily {
  id: string;
  label?: string;
}

export interface SaturationPolicy {
  /** Number of latest successful attempts that form the saturation window. */
  recentAttemptCount: number;
  /** Maximum newly discovered results allowed across that window. */
  maximumNewUniqueResults: number;
  /** Evidence floor that prevents a run of empty searches being called saturated. */
  minimumObservedResults?: number;
}

export interface CoverageLedgerDefinition {
  declaredSourceUniverses: readonly DeclaredSourceUniverse[];
  queryFamilies?: readonly DeclaredQueryFamily[];
  maximumAttempts?: number;
  saturation?: SaturationPolicy;
  /** Whether snowball work is expected; absence is still reported honestly. */
  citationSnowballRequired?: boolean;
}

export interface SearchAttemptInput {
  id: string;
  provider: string;
  query: string;
  status: SearchAttemptStatus;
  startedAt: string;
  completedAt: string;
  queryFamilyId?: string;
  /** Raw result identifiers. Repeated identifiers are retained in the count. */
  resultSourceIds?: readonly string[];
  /** Targets directly checked by this search; needed for universe exhaustion. */
  targetSourceIds?: readonly string[];
  inaccessibleSourceIds?: readonly string[];
  failureCount?: number;
  citationSnowball?: {
    direction: "backward" | "forward";
    depth: number;
    seedSourceId?: string;
    expandedCitationCount?: number;
  };
}

export interface NormalizedSearchAttempt {
  id: string;
  provider: string;
  query: string;
  status: SearchAttemptStatus;
  startedAt: string;
  completedAt: string;
  queryFamilyId: string | null;
  resultCount: number;
  uniqueResultCount: number;
  duplicateResultCount: number;
  inaccessibleResultCount: number;
  failureCount: number;
  resultSourceIds: readonly string[];
  targetSourceIds: readonly string[];
  inaccessibleSourceIds: readonly string[];
  citationSnowball: {
    direction: "backward" | "forward";
    depth: number;
    seedSourceId: string | null;
    expandedCitationCount: number;
  } | null;
}

export interface SourceUniverseCoverage {
  universeId: string;
  sourceClass: string;
  declaredSourceCount: number;
  successfullySearchedSourceIds: readonly string[];
  unsearchedSourceIds: readonly string[];
  failedSourceIds: readonly string[];
  inaccessibleSourceIds: readonly string[];
}

export interface QueryFamilyCoverage {
  queryFamilyId: string;
  label: string | null;
  state: QueryFamilyState;
  attemptCount: number;
  successfulAttemptCount: number;
  failedAttemptCount: number;
  inaccessibleAttemptCount: number;
  lastAttemptAt: string | null;
}

export interface CitationSnowballCoverage {
  required: boolean;
  attemptCount: number;
  successfulAttemptCount: number;
  backwardAttemptCount: number;
  forwardAttemptCount: number;
  maximumDepth: number;
  expandedCitationCount: number;
  missingDirections: readonly ("backward" | "forward")[];
}

export interface CoverageGaps {
  unsearchedSourceIds: readonly string[];
  failedSourceIds: readonly string[];
  inaccessibleSourceIds: readonly string[];
  failedAttemptIds: readonly string[];
  inaccessibleAttemptIds: readonly string[];
  unsearchedQueryFamilyIds: readonly string[];
  failedQueryFamilyIds: readonly string[];
  inaccessibleQueryFamilyIds: readonly string[];
}

export interface SaturationAssessment {
  applicable: boolean;
  saturated: boolean;
  recentAttemptIds: readonly string[];
  recentNewUniqueResultCount: number;
  observedResultCount: number;
}

export interface CoverageDecision {
  action: "stop" | "continue";
  reasons: readonly StopReason[] | readonly ["continue"];
}

export interface CoverageLedgerAssessment {
  sourceUniverses: readonly SourceUniverseCoverage[];
  queryFamilies: readonly QueryFamilyCoverage[];
  citationSnowball: CitationSnowballCoverage;
  gaps: CoverageGaps;
  saturation: SaturationAssessment;
  /** Null unless a finite declared universe was explicitly searched successfully. */
  estimatedRecall: number | null;
  estimatedRecallBasis: "declared_universe_successfully_searched" | null;
  decision: CoverageDecision;
}

export interface CoverageLedgerSnapshot {
  version: typeof COVERAGE_LEDGER_VERSION;
  definition: CoverageLedgerDefinition;
  attempts: readonly NormalizedSearchAttempt[];
  assessment: CoverageLedgerAssessment;
}

function requiredText(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} must not be empty`);
  return normalized;
}

function normalizeQuery(value: string): string {
  return requiredText(value, "query").replace(/\s+/g, " ").toLowerCase();
}

function normalizeTimestamp(value: string, label: string): string {
  if (!value.trim() || Number.isNaN(Date.parse(value))) throw new Error(`${label} must be an ISO-parseable timestamp`);
  return new Date(value).toISOString();
}

function uniqueTexts(values: readonly string[] | undefined): string[] {
  const output: string[] = [];
  for (const value of values ?? []) {
    const normalized = value.trim();
    if (normalized && !output.includes(normalized)) output.push(normalized);
  }
  return output;
}

function safeCount(value: number | undefined): number {
  return Number.isFinite(value) && value! > 0 ? Math.floor(value!) : 0;
}

function latestAttempts(attempts: readonly NormalizedSearchAttempt[]): NormalizedSearchAttempt[] {
  return [...attempts].sort((left, right) =>
    left.completedAt.localeCompare(right.completedAt) || left.id.localeCompare(right.id)
  );
}

function normalizeDefinition(input: CoverageLedgerDefinition): CoverageLedgerDefinition {
  const universeIds = new Set<string>();
  const declaredSourceUniverses = input.declaredSourceUniverses.map((universe) => {
    const id = requiredText(universe.id, "declared source universe id");
    if (universeIds.has(id)) throw new Error(`duplicate declared source universe id: ${id}`);
    universeIds.add(id);
    return { id, sourceClass: requiredText(universe.sourceClass, "source class"), sourceIds: uniqueTexts(universe.sourceIds) };
  });
  const familyIds = new Set<string>();
  const queryFamilies = (input.queryFamilies ?? []).map((family) => {
    const id = requiredText(family.id, "query family id");
    if (familyIds.has(id)) throw new Error(`duplicate query family id: ${id}`);
    familyIds.add(id);
    return { id, ...(family.label?.trim() ? { label: family.label.trim() } : {}) };
  });
  const maximumAttempts = input.maximumAttempts;
  if (maximumAttempts !== undefined && (!Number.isInteger(maximumAttempts) || maximumAttempts < 1)) {
    throw new Error("maximumAttempts must be a positive integer");
  }
  const saturation = input.saturation;
  if (saturation && (
    !Number.isInteger(saturation.recentAttemptCount) || saturation.recentAttemptCount < 1 ||
    !Number.isInteger(saturation.maximumNewUniqueResults) || saturation.maximumNewUniqueResults < 0 ||
    (saturation.minimumObservedResults !== undefined && (!Number.isInteger(saturation.minimumObservedResults) || saturation.minimumObservedResults < 1))
  )) throw new Error("invalid saturation policy");
  return { declaredSourceUniverses, queryFamilies, ...(maximumAttempts ? { maximumAttempts } : {}), ...(saturation ? { saturation: { ...saturation } } : {}), citationSnowballRequired: Boolean(input.citationSnowballRequired) };
}

function normalizeAttempt(input: SearchAttemptInput, seenResultSourceIds: ReadonlySet<string>): NormalizedSearchAttempt {
  const startedAt = normalizeTimestamp(input.startedAt, "startedAt");
  const completedAt = normalizeTimestamp(input.completedAt, "completedAt");
  if (completedAt < startedAt) throw new Error("completedAt must not precede startedAt");
  const rawResultSourceIds = (input.resultSourceIds ?? []).map((value) => value.trim()).filter(Boolean);
  const newlySeen = new Set<string>();
  let uniqueResultCount = 0;
  for (const sourceId of rawResultSourceIds) {
    if (!seenResultSourceIds.has(sourceId) && !newlySeen.has(sourceId)) {
      newlySeen.add(sourceId);
      uniqueResultCount += 1;
    }
  }
  const failureCount = input.status === "failed" ? Math.max(1, safeCount(input.failureCount)) : safeCount(input.failureCount);
  const snowball = input.citationSnowball;
  if (snowball && (!Number.isInteger(snowball.depth) || snowball.depth < 1)) throw new Error("citation snowball depth must be a positive integer");
  return {
    id: requiredText(input.id, "attempt id"),
    provider: requiredText(input.provider, "provider").toLowerCase(),
    query: normalizeQuery(input.query),
    status: input.status,
    startedAt,
    completedAt,
    queryFamilyId: input.queryFamilyId?.trim() || null,
    resultCount: rawResultSourceIds.length,
    uniqueResultCount,
    duplicateResultCount: rawResultSourceIds.length - uniqueResultCount,
    inaccessibleResultCount: uniqueTexts(input.inaccessibleSourceIds).length,
    failureCount,
    resultSourceIds: rawResultSourceIds,
    targetSourceIds: uniqueTexts(input.targetSourceIds),
    inaccessibleSourceIds: uniqueTexts(input.inaccessibleSourceIds),
    citationSnowball: snowball ? {
      direction: snowball.direction,
      depth: snowball.depth,
      seedSourceId: snowball.seedSourceId?.trim() || null,
      expandedCitationCount: safeCount(snowball.expandedCitationCount)
    } : null
  };
}

/** Creates a serializable empty ledger; timestamps always come from callers. */
export function createCoverageLedger(definition: CoverageLedgerDefinition): CoverageLedgerSnapshot {
  const normalizedDefinition = normalizeDefinition(definition);
  const ledger = { version: COVERAGE_LEDGER_VERSION, definition: normalizedDefinition, attempts: [] as readonly NormalizedSearchAttempt[] };
  return { ...ledger, assessment: assessCoverageLedger(ledger) };
}

/** Appends one normalized attempt without mutating the prior snapshot. */
export function recordCoverageAttempt(ledger: CoverageLedgerSnapshot, input: SearchAttemptInput): CoverageLedgerSnapshot {
  if (ledger.attempts.some((attempt) => attempt.id === input.id.trim())) throw new Error(`duplicate attempt id: ${input.id.trim()}`);
  const seenResultSourceIds = new Set(ledger.attempts.flatMap((attempt) => attempt.resultSourceIds));
  const attempt = normalizeAttempt(input, seenResultSourceIds);
  const next = { version: COVERAGE_LEDGER_VERSION, definition: ledger.definition, attempts: [...ledger.attempts, attempt] as readonly NormalizedSearchAttempt[] };
  return { ...next, assessment: assessCoverageLedger(next) };
}

/** Recomputes coverage from ledger evidence. It never mutates or reads wall-clock time. */
export function assessCoverageLedger(ledger: Pick<CoverageLedgerSnapshot, "definition" | "attempts">): CoverageLedgerAssessment {
  const attempts = latestAttempts(ledger.attempts);
  const sourceUniverses = ledger.definition.declaredSourceUniverses.map((universe) => {
    const states = new Map<string, SearchAttemptStatus>();
    for (const attempt of attempts) {
      for (const sourceId of attempt.targetSourceIds) {
        if (universe.sourceIds.includes(sourceId)) states.set(sourceId, attempt.status);
      }
      for (const sourceId of attempt.inaccessibleSourceIds) {
        if (universe.sourceIds.includes(sourceId)) states.set(sourceId, "inaccessible");
      }
    }
    const idsFor = (state: SearchAttemptStatus) => universe.sourceIds.filter((id) => states.get(id) === state);
    return {
      universeId: universe.id,
      sourceClass: universe.sourceClass,
      declaredSourceCount: universe.sourceIds.length,
      successfullySearchedSourceIds: idsFor("succeeded"),
      unsearchedSourceIds: universe.sourceIds.filter((id) => !states.has(id)),
      failedSourceIds: idsFor("failed"),
      inaccessibleSourceIds: idsFor("inaccessible")
    };
  });
  const queryFamilies = (ledger.definition.queryFamilies ?? []).map((family) => {
    const familyAttempts = attempts.filter((attempt) => attempt.queryFamilyId === family.id);
    const counts = {
      succeeded: familyAttempts.filter((attempt) => attempt.status === "succeeded").length,
      failed: familyAttempts.filter((attempt) => attempt.status === "failed").length,
      inaccessible: familyAttempts.filter((attempt) => attempt.status === "inaccessible").length
    };
    const state: QueryFamilyState = familyAttempts.length === 0 ? "unsearched" :
      counts.succeeded === familyAttempts.length ? "covered" :
      counts.failed === familyAttempts.length ? "failed" :
      counts.inaccessible === familyAttempts.length ? "inaccessible" : "mixed";
    return { queryFamilyId: family.id, label: family.label ?? null, state, attemptCount: familyAttempts.length, successfulAttemptCount: counts.succeeded, failedAttemptCount: counts.failed, inaccessibleAttemptCount: counts.inaccessible, lastAttemptAt: familyAttempts.at(-1)?.completedAt ?? null };
  });
  const snowballAttempts = attempts.filter((attempt) => attempt.citationSnowball !== null);
  const snowballDirections = new Set(snowballAttempts.map((attempt) => attempt.citationSnowball!.direction));
  const citationSnowball: CitationSnowballCoverage = {
    required: Boolean(ledger.definition.citationSnowballRequired),
    attemptCount: snowballAttempts.length,
    successfulAttemptCount: snowballAttempts.filter((attempt) => attempt.status === "succeeded").length,
    backwardAttemptCount: snowballAttempts.filter((attempt) => attempt.citationSnowball!.direction === "backward").length,
    forwardAttemptCount: snowballAttempts.filter((attempt) => attempt.citationSnowball!.direction === "forward").length,
    maximumDepth: Math.max(0, ...snowballAttempts.map((attempt) => attempt.citationSnowball!.depth)),
    expandedCitationCount: snowballAttempts.reduce((sum, attempt) => sum + attempt.citationSnowball!.expandedCitationCount, 0),
    missingDirections: (["backward", "forward"] as const).filter((direction) => !snowballDirections.has(direction))
  };
  const gaps: CoverageGaps = {
    unsearchedSourceIds: sourceUniverses.flatMap((universe) => universe.unsearchedSourceIds),
    failedSourceIds: sourceUniverses.flatMap((universe) => universe.failedSourceIds),
    inaccessibleSourceIds: sourceUniverses.flatMap((universe) => universe.inaccessibleSourceIds),
    failedAttemptIds: attempts.filter((attempt) => attempt.status === "failed").map((attempt) => attempt.id),
    inaccessibleAttemptIds: attempts.filter((attempt) => attempt.status === "inaccessible").map((attempt) => attempt.id),
    unsearchedQueryFamilyIds: queryFamilies.filter((family) => family.state === "unsearched").map((family) => family.queryFamilyId),
    failedQueryFamilyIds: queryFamilies.filter((family) => family.state === "failed" || family.state === "mixed").map((family) => family.queryFamilyId),
    inaccessibleQueryFamilyIds: queryFamilies.filter((family) => family.state === "inaccessible" || family.state === "mixed").map((family) => family.queryFamilyId)
  };
  const policy = ledger.definition.saturation;
  const successfulAttempts = attempts.filter((attempt) => attempt.status === "succeeded");
  const recentAttempts = policy ? successfulAttempts.slice(-policy.recentAttemptCount) : [];
  const observedResultCount = attempts.reduce((sum, attempt) => sum + attempt.resultCount, 0);
  const saturation: SaturationAssessment = {
    applicable: Boolean(policy),
    saturated: Boolean(policy && recentAttempts.length === policy.recentAttemptCount && observedResultCount >= (policy.minimumObservedResults ?? 1) && recentAttempts.reduce((sum, attempt) => sum + attempt.uniqueResultCount, 0) <= policy.maximumNewUniqueResults),
    recentAttemptIds: recentAttempts.map((attempt) => attempt.id),
    recentNewUniqueResultCount: recentAttempts.reduce((sum, attempt) => sum + attempt.uniqueResultCount, 0),
    observedResultCount
  };
  const finiteDeclaredSources = sourceUniverses.flatMap((universe) => universe.successfullySearchedSourceIds);
  const declaredSourceCount = sourceUniverses.reduce((sum, universe) => sum + universe.declaredSourceCount, 0);
  const declaredUniverseExhausted = declaredSourceCount > 0 && finiteDeclaredSources.length === declaredSourceCount && gaps.failedSourceIds.length === 0 && gaps.inaccessibleSourceIds.length === 0;
  const unresolvedOperationalGaps = gaps.failedAttemptIds.length > 0 || gaps.inaccessibleAttemptIds.length > 0 || gaps.failedQueryFamilyIds.length > 0 || gaps.inaccessibleQueryFamilyIds.length > 0;
  const reasons: StopReason[] = [];
  if (ledger.definition.maximumAttempts !== undefined && attempts.length >= ledger.definition.maximumAttempts) reasons.push("budget_exhausted");
  if (declaredUniverseExhausted) reasons.push("declared_universe_exhausted");
  if (saturation.saturated && !unresolvedOperationalGaps) reasons.push("saturation");
  return {
    sourceUniverses,
    queryFamilies,
    citationSnowball,
    gaps,
    saturation,
    estimatedRecall: declaredUniverseExhausted ? 1 : null,
    estimatedRecallBasis: declaredUniverseExhausted ? "declared_universe_successfully_searched" : null,
    decision: reasons.length ? { action: "stop", reasons } : { action: "continue", reasons: ["continue"] }
  };
}

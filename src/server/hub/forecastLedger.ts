import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { getDb } from "../db";
import { claimVersionId } from "./epistemicObjects";
import type { ForecastShadowReceipt, Provenance } from "./epistemicPolicy";

export type ForecastStatus = "open" | "resolved" | "void";

export interface ForecastEvidence {
  uri: string;
  description: string;
  digest?: string;
}

export interface CreateForecastShadowInput {
  projectId: string;
  claimId: string;
  claimVersionId: string;
  statement: string;
  probability: number;
  resolverUri: string;
  resolvesAt: string;
  resolutionRule: string;
  /** Runtime-checked so untyped callers cannot disguise a counterfactual as calibration data. */
  forecastMode: string;
  isCounterfactual?: boolean;
  isSham?: boolean;
  provenance: Provenance;
}

export interface EarlyResolutionBasis {
  basis: string;
  auditUri: string;
  auditorIdentity: string;
  independentlyAudited: boolean;
}

export interface ResolveForecastShadowInput {
  projectId: string;
  forecastId: string;
  outcome: boolean;
  sourceUri: string;
  evidence: ForecastEvidence[];
  earlyResolution?: EarlyResolutionBasis;
}

export interface VoidForecastShadowInput {
  projectId: string;
  forecastId: string;
  reason: string;
  evidenceUri: string;
}

export interface ForecastResolution {
  outcome: boolean;
  sourceUri: string;
  evidence: ForecastEvidence[];
  earlyResolution: EarlyResolutionBasis | null;
  resolvedAt: string;
}

export interface ForecastVoid {
  reason: string;
  evidenceUri: string;
  voidedAt: string;
}

export interface ForecastShadow {
  id: string;
  projectId: string;
  claimId: string;
  claimVersionId: string;
  statement: string;
  probability: number;
  resolverUri: string;
  resolvesAt: string;
  resolutionRule: string;
  provenance: Provenance;
  status: ForecastStatus;
  resolution: ForecastResolution | null;
  void: ForecastVoid | null;
  brierScore: number | null;
  logScore: number | null;
  createdAt: string;
}

export interface ForecastAuditEvent {
  id: string;
  forecastId: string;
  sequence: number;
  kind: "created" | "resolved" | "voided";
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface CalibrationBin {
  index: number;
  lowerBound: number;
  upperBound: number;
  count: number;
  meanProbability: number | null;
  observedFrequency: number | null;
  meanBrierScore: number | null;
  meanLogScore: number | null;
  absoluteCalibrationError: number | null;
}

export interface CalibrationReport {
  projectId: string;
  binCount: number;
  counts: { total: number; open: number; resolved: number; void: number };
  metrics: {
    meanProbability: number | null;
    observedFrequency: number | null;
    meanBrierScore: number | null;
    meanLogScore: number | null;
    expectedCalibrationError: number | null;
  };
  bins: CalibrationBin[];
}

export interface ForecastLedgerOptions {
  db?: Database.Database;
  now?: () => Date | string;
  idFactory?: () => string;
}

interface ForecastRow {
  id: string;
  project_id: string;
  epistemic_object_id: string;
  claim_version_id: string;
  statement: string;
  probability: number;
  resolver_uri: string;
  resolves_at: string;
  resolution_rule: string;
  provenance_origin: Provenance["origin"];
  provenance_locator: string;
  status: ForecastStatus;
  resolution_outcome: number | null;
  resolution_source_uri: string | null;
  resolution_evidence_json: string | null;
  early_resolution_basis: string | null;
  early_resolution_audit_uri: string | null;
  early_resolution_auditor: string | null;
  brier_score: number | null;
  log_score: number | null;
  void_reason: string | null;
  void_evidence_uri: string | null;
  created_at: string;
  resolved_at: string | null;
  voided_at: string | null;
}

const ORIGINS: ReadonlySet<Provenance["origin"]> = new Set(["external", "machine", "owner", "other"]);

function requiredText(value: unknown, label: string, minimum = 1): string {
  if (typeof value !== "string" || value.trim().length < minimum) {
    throw new Error(`${label} must contain at least ${minimum} non-whitespace character${minimum === 1 ? "" : "s"}`);
  }
  return value.trim();
}

function isoInstant(value: unknown, label: string): string {
  const text = requiredText(value, label);
  const epoch = Date.parse(text);
  if (!Number.isFinite(epoch)) throw new Error(`${label} must be a valid ISO timestamp`);
  return new Date(epoch).toISOString();
}

function durableUri(value: unknown, label: string, allowUrn = false): string {
  const text = requiredText(value, label);
  let protocol: string;
  try {
    protocol = new URL(text).protocol;
  } catch {
    throw new Error(`${label} must be a durable URI`);
  }
  if (protocol !== "https:" && !(allowUrn && protocol === "urn:")) {
    throw new Error(`${label} must use HTTPS${allowUrn ? " or URN" : ""}`);
  }
  return text;
}

function round(value: number, precision = 15): number {
  return Number(value.toFixed(precision));
}

function parseEvidence(value: string | null): ForecastEvidence[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) throw new Error("not an array");
    return parsed as ForecastEvidence[];
  } catch {
    throw new Error("Forecast evidence is corrupt");
  }
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function normalizeEvidence(evidence: unknown): ForecastEvidence[] {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    throw new Error("Resolution evidence must include at least one durable item");
  }
  return evidence.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error(`Resolution evidence ${index + 1} is invalid`);
    const candidate = item as Partial<ForecastEvidence>;
    const normalized: ForecastEvidence = {
      uri: durableUri(candidate.uri, `Resolution evidence ${index + 1} URI`, true),
      description: requiredText(candidate.description, `Resolution evidence ${index + 1} description`, 3)
    };
    if (candidate.digest !== undefined) normalized.digest = requiredText(candidate.digest, `Resolution evidence ${index + 1} digest`, 6);
    return normalized;
  });
}

function normalizeEarlyBasis(value: EarlyResolutionBasis | undefined): EarlyResolutionBasis | null {
  if (!value) return null;
  if (value.independentlyAudited !== true) {
    throw new Error("Early resolution requires an independently audited basis");
  }
  return {
    basis: requiredText(value.basis, "Early resolution basis", 12),
    auditUri: durableUri(value.auditUri, "Early resolution audit URI", true),
    auditorIdentity: requiredText(value.auditorIdentity, "Independent auditor identity", 3),
    independentlyAudited: true
  };
}

function rowToForecast(row: ForecastRow): ForecastShadow {
  const earlyResolution = row.early_resolution_basis && row.early_resolution_audit_uri && row.early_resolution_auditor
    ? {
        basis: row.early_resolution_basis,
        auditUri: row.early_resolution_audit_uri,
        auditorIdentity: row.early_resolution_auditor,
        independentlyAudited: true as const
      }
    : null;
  return {
    id: row.id,
    projectId: row.project_id,
    claimId: row.epistemic_object_id,
    claimVersionId: row.claim_version_id,
    statement: row.statement,
    probability: row.probability,
    resolverUri: row.resolver_uri,
    resolvesAt: row.resolves_at,
    resolutionRule: row.resolution_rule,
    provenance: { origin: row.provenance_origin, locator: row.provenance_locator },
    status: row.status,
    resolution: row.status === "resolved" && row.resolved_at && row.resolution_source_uri && row.resolution_outcome !== null
      ? {
          outcome: row.resolution_outcome === 1,
          sourceUri: row.resolution_source_uri,
          evidence: parseEvidence(row.resolution_evidence_json),
          earlyResolution,
          resolvedAt: row.resolved_at
        }
      : null,
    void: row.status === "void" && row.void_reason && row.void_evidence_uri && row.voided_at
      ? { reason: row.void_reason, evidenceUri: row.void_evidence_uri, voidedAt: row.voided_at }
      : null,
    brierScore: row.brier_score,
    logScore: row.log_score,
    createdAt: row.created_at
  };
}

export class ForecastLedger {
  private readonly db: Database.Database;
  private readonly clock: () => Date | string;
  private readonly idFactory: () => string;

  constructor(options: ForecastLedgerOptions = {}) {
    this.db = options.db ?? getDb();
    this.clock = options.now ?? (() => new Date());
    this.idFactory = options.idFactory ?? randomUUID;
  }

  private nowIso(): string {
    const supplied = this.clock();
    const instant = supplied instanceof Date ? supplied : new Date(supplied);
    if (!Number.isFinite(instant.getTime())) throw new Error("Ledger clock returned an invalid instant");
    return instant.toISOString();
  }

  private appendEvent(forecastId: string, sequence: number, kind: ForecastAuditEvent["kind"], payload: Record<string, unknown>, at: string) {
    this.db.prepare(`
      insert into forecast_shadow_events (id, forecast_shadow_id, sequence, kind, payload_json, created_at)
      values (?, ?, ?, ?, ?, ?)
    `).run(`${forecastId}:event:${sequence}`, forecastId, sequence, kind, JSON.stringify(payload), at);
  }

  private row(forecastId: string): ForecastRow {
    const id = requiredText(forecastId, "Forecast id");
    const row = this.db.prepare("select * from forecast_shadows where id = ?").get(id) as ForecastRow | undefined;
    if (!row) throw new Error("Forecast shadow not found");
    return row;
  }

  private boundRow(projectId: string, forecastId: string): ForecastRow {
    const project = requiredText(projectId, "Project id");
    const row = this.row(forecastId);
    if (row.project_id !== project) throw new Error("Forecast does not have the exact requested project binding");
    return row;
  }

  create(input: CreateForecastShadowInput): ForecastShadow {
    const now = this.nowIso();
    const projectId = requiredText(input.projectId, "Project id");
    const claimId = requiredText(input.claimId, "Claim id");
    const exactClaimVersionId = requiredText(input.claimVersionId, "Claim version id", 3);
    const statement = requiredText(input.statement, "Binary forecast statement", 12);
    const resolutionRule = requiredText(input.resolutionRule, "Resolution rule", 12);
    if (input.forecastMode !== "genuine_binary") throw new Error("Forecast must be a genuine binary forecast");
    if (input.isCounterfactual !== undefined && input.isCounterfactual !== false) {
      throw new Error("Counterfactual forecasts cannot enter the calibration ledger");
    }
    if (input.isSham !== undefined && input.isSham !== false) {
      throw new Error("Sham forecasts cannot enter the calibration ledger");
    }
    if (typeof input.probability !== "number" || !Number.isFinite(input.probability)
      || input.probability <= 0 || input.probability >= 1) {
      throw new Error("Forecast probability must be strictly between 0 and 1");
    }
    const resolverUri = durableUri(input.resolverUri, "Resolver URI");
    const resolvesAt = isoInstant(input.resolvesAt, "Resolution time");
    if (Date.parse(resolvesAt) <= Date.parse(now)) throw new Error("Resolution time must be in the future");
    if (!input.provenance || !ORIGINS.has(input.provenance.origin)) {
      throw new Error("Forecast provenance must be external, machine, owner, or other; internal red-team output is not sufficient");
    }
    const provenanceLocator = durableUri(input.provenance.locator, "Provenance locator", true);

    const binding = this.db.prepare("select project_id, thesis_text from epistemic_objects where id = ?").get(claimId) as
      | { project_id: string; thesis_text: string }
      | undefined;
    if (!binding || binding.project_id !== projectId) {
      throw new Error("Forecast requires an exact project and epistemic-object binding");
    }
    if (claimVersionId(binding.thesis_text) !== exactClaimVersionId) {
      throw new Error("Forecast claim version must exactly match the epistemic object's current thesis");
    }

    const id = requiredText(this.idFactory(), "Generated forecast id");
    this.db.transaction(() => {
      this.db.prepare(`
        insert into forecast_shadows (
          id, project_id, epistemic_object_id, claim_version_id, statement, probability,
          resolver_uri, resolves_at, resolution_rule, provenance_origin, provenance_locator,
          is_counterfactual, status, created_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'open', ?)
      `).run(
        id, projectId, claimId, exactClaimVersionId, statement, input.probability,
        resolverUri, resolvesAt, resolutionRule, input.provenance.origin, provenanceLocator, now
      );
      this.appendEvent(id, 1, "created", {
        claim: { claimId, versionId: exactClaimVersionId },
        statement,
        probability: input.probability,
        resolverUri,
        resolvesAt,
        resolutionRule,
        provenance: { origin: input.provenance.origin, locator: provenanceLocator },
        isCounterfactual: false
      }, now);
    })();

    return this.get(id);
  }

  get(forecastId: string): ForecastShadow {
    return rowToForecast(this.row(forecastId));
  }

  list(projectId: string, claimId?: string): ForecastShadow[] {
    const project = requiredText(projectId, "Project id");
    const rows = claimId
      ? this.db.prepare(`
          select * from forecast_shadows
          where project_id = ? and epistemic_object_id = ? order by created_at asc, id asc
        `).all(project, requiredText(claimId, "Claim id"))
      : this.db.prepare(`
          select * from forecast_shadows where project_id = ? order by created_at asc, id asc
        `).all(project);
    return (rows as ForecastRow[]).map(rowToForecast);
  }

  toReceipt(forecastId: string): ForecastShadowReceipt {
    const forecast = this.get(forecastId);
    if (forecast.status !== "open") throw new Error("Only an open forecast shadow can support a V2 transition");
    const current = this.db.prepare("select project_id, thesis_text from epistemic_objects where id = ?")
      .get(forecast.claimId) as { project_id: string; thesis_text: string } | undefined;
    if (!current || current.project_id !== forecast.projectId
      || claimVersionId(current.thesis_text) !== forecast.claimVersionId) {
      throw new Error("Forecast no longer binds the epistemic object's exact current claim version");
    }
    return {
      kind: "forecast_shadow",
      id: forecast.id,
      claim: { claimId: forecast.claimId, versionId: forecast.claimVersionId },
      provenance: forecast.provenance,
      resolverUri: forecast.resolverUri,
      resolvesAt: forecast.resolvesAt,
      probability: forecast.probability,
      isCounterfactual: false
    };
  }

  resolve(input: ResolveForecastShadowInput): ForecastShadow {
    const row = this.boundRow(input.projectId, input.forecastId);
    if (row.status === "void") throw new Error("A void forecast cannot be resolved");
    if (typeof input.outcome !== "boolean") throw new Error("Resolution outcome must be exactly true or false");
    const sourceUri = durableUri(input.sourceUri, "Resolution source URI", true);
    const evidence = normalizeEvidence(input.evidence);
    const earlyResolution = normalizeEarlyBasis(input.earlyResolution);

    if (row.status === "resolved") {
      const existing = rowToForecast(row);
      const identical = existing.resolution?.outcome === input.outcome
        && existing.resolution.sourceUri === sourceUri
        && JSON.stringify(existing.resolution.evidence) === JSON.stringify(evidence)
        && JSON.stringify(existing.resolution.earlyResolution) === JSON.stringify(earlyResolution);
      if (identical) return existing;
      throw new Error("Forecast is already resolved with a different outcome or evidence");
    }

    const now = this.nowIso();
    const isEarly = Date.parse(now) < Date.parse(row.resolves_at);
    if (isEarly && !earlyResolution) {
      throw new Error("Early resolution requires an independently audited early-resolution basis");
    }
    if (!isEarly && earlyResolution) {
      throw new Error("An early-resolution basis may only be supplied before the due time");
    }
    if (earlyResolution
      && (earlyResolution.auditUri === sourceUri || earlyResolution.auditUri === row.resolver_uri)) {
      throw new Error("Early resolution audit must be independently located from the outcome source and resolver");
    }

    const observed = input.outcome ? 1 : 0;
    const brierScore = round((row.probability - observed) ** 2);
    const outcomeProbability = input.outcome ? row.probability : 1 - row.probability;
    const logScore = round(-Math.log(outcomeProbability));

    this.db.transaction(() => {
      const result = this.db.prepare(`
        update forecast_shadows set
          status = 'resolved', resolution_outcome = ?, resolution_source_uri = ?,
          resolution_evidence_json = ?, early_resolution_basis = ?, early_resolution_audit_uri = ?,
          early_resolution_auditor = ?, brier_score = ?, log_score = ?, resolved_at = ?
        where id = ? and project_id = ? and status = 'open'
      `).run(
        observed, sourceUri, JSON.stringify(evidence), earlyResolution?.basis ?? null,
        earlyResolution?.auditUri ?? null, earlyResolution?.auditorIdentity ?? null,
        brierScore, logScore, now, row.id, row.project_id
      );
      if (result.changes !== 1) throw new Error("Forecast lifecycle changed concurrently; resolution refused");
      this.appendEvent(row.id, 2, "resolved", {
        outcome: input.outcome,
        sourceUri,
        evidence,
        earlyResolution,
        scores: { brier: brierScore, log: logScore }
      }, now);
    })();
    return this.get(row.id);
  }

  void(input: VoidForecastShadowInput): ForecastShadow {
    const row = this.boundRow(input.projectId, input.forecastId);
    const reason = requiredText(input.reason, "Void reason", 12);
    const evidenceUri = durableUri(input.evidenceUri, "Void evidence URI", true);
    if (row.status === "resolved") throw new Error("A resolved forecast cannot be voided");
    if (row.status === "void") {
      if (row.void_reason === reason && row.void_evidence_uri === evidenceUri) return rowToForecast(row);
      throw new Error("Forecast is already void with a different reason or evidence");
    }
    const now = this.nowIso();
    this.db.transaction(() => {
      const result = this.db.prepare(`
        update forecast_shadows set status = 'void', void_reason = ?, void_evidence_uri = ?, voided_at = ?
        where id = ? and project_id = ? and status = 'open'
      `).run(reason, evidenceUri, now, row.id, row.project_id);
      if (result.changes !== 1) throw new Error("Forecast lifecycle changed concurrently; void refused");
      this.appendEvent(row.id, 2, "voided", { reason, evidenceUri }, now);
    })();
    return this.get(row.id);
  }

  history(forecastId: string): ForecastAuditEvent[] {
    const id = requiredText(forecastId, "Forecast id");
    this.row(id);
    const rows = this.db.prepare(`
      select id, forecast_shadow_id, sequence, kind, payload_json, created_at
      from forecast_shadow_events where forecast_shadow_id = ? order by sequence asc
    `).all(id) as Array<{
      id: string;
      forecast_shadow_id: string;
      sequence: number;
      kind: ForecastAuditEvent["kind"];
      payload_json: string;
      created_at: string;
    }>;
    return rows.map((event) => {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(event.payload_json) as Record<string, unknown>;
      } catch {
        throw new Error("Forecast audit history is corrupt");
      }
      return {
        id: event.id,
        forecastId: event.forecast_shadow_id,
        sequence: event.sequence,
        kind: event.kind,
        payload,
        createdAt: event.created_at
      };
    });
  }

  calibration(projectId: string, binCount = 10): CalibrationReport {
    const project = requiredText(projectId, "Project id");
    if (!Number.isInteger(binCount) || binCount < 2 || binCount > 100) {
      throw new Error("Calibration bin count must be an integer from 2 through 100");
    }
    const exists = this.db.prepare("select id from projects where id = ?").get(project);
    if (!exists) throw new Error("Project not found");
    const forecasts = this.list(project);
    const resolved = forecasts.filter((forecast) => forecast.status === "resolved" && forecast.resolution);
    const bins: CalibrationBin[] = Array.from({ length: binCount }, (_, index) => {
      const members = resolved.filter((forecast) => Math.min(Math.floor(forecast.probability * binCount), binCount - 1) === index);
      const probabilities = members.map((forecast) => forecast.probability);
      const outcomes = members.map((forecast) => forecast.resolution?.outcome ? 1 : 0);
      const meanProbability = mean(probabilities);
      const observedFrequency = mean(outcomes);
      return {
        index,
        lowerBound: round(index / binCount),
        upperBound: round((index + 1) / binCount),
        count: members.length,
        meanProbability,
        observedFrequency,
        meanBrierScore: mean(members.map((forecast) => forecast.brierScore as number)),
        meanLogScore: mean(members.map((forecast) => forecast.logScore as number)),
        absoluteCalibrationError: meanProbability === null || observedFrequency === null
          ? null
          : round(Math.abs(meanProbability - observedFrequency))
      };
    });
    const expectedCalibrationError = resolved.length === 0
      ? null
      : round(bins.reduce((sum, bin) => sum + (bin.absoluteCalibrationError ?? 0) * bin.count, 0) / resolved.length);
    return {
      projectId: project,
      binCount,
      counts: {
        total: forecasts.length,
        open: forecasts.filter((forecast) => forecast.status === "open").length,
        resolved: resolved.length,
        void: forecasts.filter((forecast) => forecast.status === "void").length
      },
      metrics: {
        meanProbability: mean(resolved.map((forecast) => forecast.probability)),
        observedFrequency: mean(resolved.map((forecast) => forecast.resolution?.outcome ? 1 : 0)),
        meanBrierScore: mean(resolved.map((forecast) => forecast.brierScore as number)),
        meanLogScore: mean(resolved.map((forecast) => forecast.logScore as number)),
        expectedCalibrationError
      },
      bins
    };
  }
}

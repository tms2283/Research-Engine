import Database from "better-sqlite3";
import { beforeEach, describe, expect, it } from "vitest";
import { SCHEMA_SQL } from "../db/schema";
import { claimVersionId } from "./epistemicObjects";
import {
  ForecastLedger,
  type CreateForecastShadowInput,
  type ResolveForecastShadowInput
} from "./forecastLedger";

const CREATED_AT = "2030-01-01T00:00:00.000Z";
const RESOLVES_AT = "2030-02-01T00:00:00.000Z";
const THESIS = "The intervention reduces mortality.";
const CURRENT_VERSION = claimVersionId(THESIS);

function seed(db: Database.Database) {
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA_SQL);
  db.prepare("insert into workspaces (id, name, created_at, updated_at) values (?, ?, ?, ?)")
    .run("ws-1", "Workspace", CREATED_AT, CREATED_AT);
  db.prepare(`
    insert into projects (id, workspace_id, name, created_at, updated_at)
    values (?, ?, ?, ?, ?)
  `).run("project-1", "ws-1", "Forecasts", CREATED_AT, CREATED_AT);
  db.prepare(`
    insert into epistemic_objects
      (id, project_id, title, thesis_text, rung, status, falsifiers_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("claim-1", "project-1", "Claim", THESIS, "V3", "testable", "[]", CREATED_AT, CREATED_AT);
}

function validCreate(overrides: Partial<CreateForecastShadowInput> = {}): CreateForecastShadowInput {
  return {
    projectId: "project-1",
    claimId: "claim-1",
    claimVersionId: CURRENT_VERSION,
    statement: "The registered primary outcome will favor the intervention.",
    probability: 0.7,
    resolverUri: "https://registry.example/trials/NCT-123/results",
    resolvesAt: RESOLVES_AT,
    resolutionRule: "True only if the registered primary endpoint has p < 0.05 in the prespecified direction.",
    forecastMode: "genuine_binary",
    provenance: { origin: "machine", locator: "urn:scholar:method-run:run-7" },
    ...overrides
  };
}

function validResolution(overrides: Partial<ResolveForecastShadowInput> = {}): ResolveForecastShadowInput {
  return {
    projectId: "project-1",
    forecastId: "forecast-1",
    outcome: true,
    sourceUri: "https://registry.example/trials/NCT-123/results",
    evidence: [{
      uri: "https://registry.example/trials/NCT-123/results#primary-outcome",
      description: "Posted primary-outcome result",
      digest: "sha256:abc123"
    }],
    ...overrides
  };
}

describe("ForecastLedger", () => {
  let db: Database.Database;
  let now: string;
  let ledger: ForecastLedger;

  beforeEach(() => {
    db = new Database(":memory:");
    seed(db);
    now = CREATED_AT;
    ledger = new ForecastLedger({ db, now: () => now, idFactory: () => "forecast-1" });
  });

  it("creates an exact claim-version forecast and emits a policy-compatible receipt", () => {
    const forecast = ledger.create(validCreate());

    expect(forecast).toMatchObject({
      id: "forecast-1",
      projectId: "project-1",
      claimId: "claim-1",
      claimVersionId: CURRENT_VERSION,
      probability: 0.7,
      status: "open"
    });
    expect(ledger.toReceipt(forecast.id)).toEqual({
      kind: "forecast_shadow",
      id: "forecast-1",
      claim: { claimId: "claim-1", versionId: CURRENT_VERSION },
      provenance: { origin: "machine", locator: "urn:scholar:method-run:run-7" },
      resolverUri: "https://registry.example/trials/NCT-123/results",
      resolvesAt: RESOLVES_AT,
      probability: 0.7,
      isCounterfactual: false
    });
    expect(ledger.history(forecast.id)).toHaveLength(1);
  });

  it("rejects stale or arbitrary versions and refuses receipts after thesis supersession", () => {
    expect(() => ledger.create(validCreate({ claimVersionId: "sha256:arbitrary" }))).toThrow(/current thesis/i);

    ledger.create(validCreate());
    db.prepare("update epistemic_objects set thesis_text = ?, updated_at = ? where id = ?")
      .run("The intervention does not reduce mortality.", "2030-01-02T00:00:00.000Z", "claim-1");

    expect(() => ledger.toReceipt("forecast-1")).toThrow(/exact current claim version/i);
  });

  it("fails closed for bad bindings, non-binary/sham forecasts, bad probabilities, and nonfuture resolution", () => {
    expect(() => ledger.create(validCreate({ projectId: "wrong-project" }))).toThrow(/binding/i);
    expect(() => ledger.create(validCreate({ probability: 1 }))).toThrow(/probability/i);
    expect(() => ledger.create(validCreate({ forecastMode: "counterfactual" as "genuine_binary" }))).toThrow(/genuine/i);
    expect(() => ledger.create(validCreate({ isSham: true }))).toThrow(/sham/i);
    expect(() => ledger.create(validCreate({ isCounterfactual: "false" as unknown as boolean }))).toThrow(/counterfactual/i);
    expect(() => ledger.create(validCreate({ resolvesAt: CREATED_AT }))).toThrow(/future/i);
    expect(() => ledger.create(validCreate({ resolverUri: "javascript:alert(1)" }))).toThrow(/resolver/i);
  });

  it("keeps probability and forecast identity immutable in storage", () => {
    ledger.create(validCreate());

    expect(() => db.prepare("update forecast_shadows set probability = 0.2 where id = ?").run("forecast-1"))
      .toThrow(/immutable/i);
    expect(() => db.prepare("update forecast_shadows set claim_version_id = 'other' where id = ?").run("forecast-1"))
      .toThrow(/immutable/i);
    expect(() => db.prepare("update forecast_shadows set status = 'resolved' where id = ?").run("forecast-1"))
      .toThrow(/invalid forecast lifecycle/i);
    expect(() => db.prepare("update forecast_shadow_events set payload_json = '{}' where forecast_shadow_id = ?").run("forecast-1"))
      .toThrow(/append-only/i);
    expect(() => db.prepare("delete from forecast_shadow_events where forecast_shadow_id = ?").run("forecast-1"))
      .toThrow(/append-only/i);
  });

  it("resolves only at maturity, scores it, and makes identical resolution idempotent", () => {
    ledger.create(validCreate());
    now = RESOLVES_AT;

    const first = ledger.resolve(validResolution());
    const second = ledger.resolve(validResolution());

    expect(first).toMatchObject({
      status: "resolved",
      resolution: { outcome: true, sourceUri: "https://registry.example/trials/NCT-123/results" },
      brierScore: 0.09
    });
    expect(first.logScore).toBeCloseTo(-Math.log(0.7));
    expect(second).toEqual(first);
    expect(ledger.history(first.id).map((event) => event.kind)).toEqual(["created", "resolved"]);
    expect(() => ledger.resolve(validResolution({ outcome: false }))).toThrow(/already resolved/i);
  });

  it("requires an independently audited basis for early resolution", () => {
    ledger.create(validCreate());
    now = "2030-01-15T00:00:00.000Z";

    expect(() => ledger.resolve(validResolution())).toThrow(/early resolution/i);
    expect(() => ledger.resolve(validResolution({
      earlyResolution: {
        basis: "The registered result became final before the scheduled date.",
        auditUri: "https://audit.example/reviews/early-NCT-123",
        auditorIdentity: "independent-review-board-4",
        independentlyAudited: true
      }
    }))).not.toThrow();
  });

  it("supports explicit voiding without scoring and forbids terminal-state rewrites", () => {
    ledger.create(validCreate());
    const voided = ledger.void({
      projectId: "project-1",
      forecastId: "forecast-1",
      reason: "The outcome definition was withdrawn before data lock.",
      evidenceUri: "https://registry.example/trials/NCT-123/history"
    });

    expect(voided).toMatchObject({ status: "void", brierScore: null, logScore: null });
    expect(() => ledger.resolve(validResolution())).toThrow(/void/i);
    expect(() => ledger.void({
      projectId: "project-1",
      forecastId: "forecast-1",
      reason: "Different reason",
      evidenceUri: "https://registry.example/trials/NCT-123/history"
    })).toThrow(/already void/i);
  });

  it("computes project calibration bins and aggregate proper scores from resolved forecasts", () => {
    ledger.create(validCreate({ probability: 0.7 }));
    now = RESOLVES_AT;
    ledger.resolve(validResolution({ outcome: true }));

    now = CREATED_AT;
    const second = new ForecastLedger({ db, now: () => now, idFactory: () => "forecast-2" });
    second.create(validCreate({ probability: 0.2 }));
    now = RESOLVES_AT;
    second.resolve(validResolution({ forecastId: "forecast-2", outcome: false }));

    const report = ledger.calibration("project-1", 10);
    expect(report).toMatchObject({
      projectId: "project-1",
      counts: { total: 2, open: 0, resolved: 2, void: 0 },
      metrics: { meanProbability: 0.45, observedFrequency: 0.5, meanBrierScore: 0.065 }
    });
    expect(report.metrics.meanLogScore).toBeCloseTo((-Math.log(0.7) - Math.log(0.8)) / 2);
    expect(report.bins.filter((bin) => bin.count > 0)).toHaveLength(2);
  });
});

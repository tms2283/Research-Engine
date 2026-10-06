import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { createEpistemicObject } from "./epistemicObjects";
import {
  createForecastShadow,
  getForecastCalibration,
  listForecastShadows,
  resolveForecastShadow,
  voidForecastShadow
} from "./forecastService";

describe("forecast service contracts", () => {
  let handle: TestDbHandle;
  beforeEach(() => { handle = setupTestDb(); });
  afterEach(() => handle.cleanup());

  function claim() {
    return createEpistemicObject({
      projectId: handle.projectId,
      title: "Trial outcome",
      thesisText: "The registered primary outcome will favor the intervention.",
      status: "speculative"
    });
  }

  it("server-binds the exact EO version and exposes a policy receipt", () => {
    const eo = claim();
    const forecast = createForecastShadow({
      projectId: handle.projectId,
      epistemicObjectId: eo.id,
      statement: "The registered primary outcome will favor the intervention.",
      probability: 0.7,
      resolverUri: "https://registry.example/trial/results",
      resolvesAt: "2035-01-01T00:00:00.000Z",
      resolutionRule: "True only when the registered primary endpoint is positive.",
      forecastMode: "genuine_binary",
      provenance: { origin: "machine", locator: "urn:scholar:method-run:7" }
    });
    expect(forecast.receipt).toMatchObject({
      kind: "forecast_shadow",
      claim: { claimId: eo.id, versionId: eo.claimVersionId }
    });
    expect(listForecastShadows(handle.projectId, eo.id).forecasts).toHaveLength(1);
  });

  it("resolves, calibrates, and voids through validated public boundaries", () => {
    const first = claim();
    const resolved = createForecastShadow({
      projectId: handle.projectId,
      epistemicObjectId: first.id,
      statement: "The registered primary outcome will favor the intervention.",
      probability: 0.7,
      resolverUri: "https://registry.example/trial/results",
      resolvesAt: "2026-01-01T00:00:00.000Z",
      resolutionRule: "True only when the registered primary endpoint is positive.",
      forecastMode: "genuine_binary",
      provenance: { origin: "owner", locator: "urn:scholar:owner:1" }
    }, { now: () => "2025-01-01T00:00:00.000Z", idFactory: () => "forecast-resolve" });
    const resolution = resolveForecastShadow({
      projectId: handle.projectId,
      forecastId: resolved.forecast.id,
      outcome: true,
      sourceUri: "https://registry.example/trial/results",
      evidence: [{ uri: "https://registry.example/trial/results#primary", description: "Registered outcome" }]
    }, { now: () => "2026-01-01T00:00:00.000Z" });
    expect(resolution.forecast).toMatchObject({ status: "resolved", brierScore: 0.09 });
    expect(getForecastCalibration(handle.projectId).metrics.meanBrierScore).toBeCloseTo(0.09);

    const second = createEpistemicObject({
      projectId: handle.projectId,
      title: "Second outcome",
      thesisText: "A second registered primary outcome will favor treatment.",
      status: "speculative"
    });
    const open = createForecastShadow({
      projectId: handle.projectId,
      epistemicObjectId: second.id,
      statement: "A second registered primary outcome will favor treatment.",
      probability: 0.4,
      resolverUri: "https://registry.example/trial-2/results",
      resolvesAt: "2035-01-01T00:00:00.000Z",
      resolutionRule: "True only when the second registered primary endpoint is positive.",
      forecastMode: "genuine_binary",
      provenance: { origin: "owner", locator: "urn:scholar:owner:2" }
    }, { idFactory: () => "forecast-void" });
    expect(voidForecastShadow({
      projectId: handle.projectId,
      forecastId: open.forecast.id,
      reason: "The outcome definition was withdrawn before the data lock.",
      evidenceUri: "https://registry.example/trial-2/history"
    }).forecast.status).toBe("void");
  });
});

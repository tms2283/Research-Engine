import {
  createForecastShadowSchema,
  resolveForecastShadowSchema,
  voidForecastShadowSchema,
  type CreateForecastShadowRequest,
  type ResolveForecastShadowRequest,
  type VoidForecastShadowRequest
} from "../../shared/contracts";
import { getEpistemicObject } from "./epistemicObjects";
import { ForecastLedger, type ForecastLedgerOptions } from "./forecastLedger";

export function createForecastShadow(input: CreateForecastShadowRequest, options?: ForecastLedgerOptions) {
  const parsed = createForecastShadowSchema.parse(input);
  const eo = getEpistemicObject(parsed.epistemicObjectId);
  if (eo.projectId !== parsed.projectId) throw new Error("Epistemic Object does not belong to this project.");
  const ledger = new ForecastLedger(options);
  const forecast = ledger.create({
    projectId: parsed.projectId,
    claimId: eo.id,
    claimVersionId: eo.claimVersionId,
    statement: parsed.statement,
    probability: parsed.probability,
    resolverUri: parsed.resolverUri,
    resolvesAt: parsed.resolvesAt,
    resolutionRule: parsed.resolutionRule,
    forecastMode: parsed.forecastMode,
    isCounterfactual: parsed.isCounterfactual,
    isSham: parsed.isSham,
    provenance: parsed.provenance
  });
  return { forecast, receipt: ledger.toReceipt(forecast.id) };
}

export function listForecastShadows(projectId: string, claimId?: string) {
  return { forecasts: new ForecastLedger().list(projectId, claimId) };
}

export function resolveForecastShadow(input: ResolveForecastShadowRequest, options?: ForecastLedgerOptions) {
  const parsed = resolveForecastShadowSchema.parse(input);
  const ledger = new ForecastLedger(options);
  const forecast = ledger.resolve(parsed);
  return { forecast, history: ledger.history(forecast.id) };
}

export function voidForecastShadow(input: VoidForecastShadowRequest, options?: ForecastLedgerOptions) {
  const parsed = voidForecastShadowSchema.parse(input);
  const ledger = new ForecastLedger(options);
  const forecast = ledger.void(parsed);
  return { forecast, history: ledger.history(forecast.id) };
}

export function getForecastCalibration(projectId: string, binCount = 10) {
  return new ForecastLedger().calibration(projectId, binCount);
}

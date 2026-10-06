import { useEffect, useMemo, useState } from "react";
import { Activity, Calculator, CheckCircle2, FlaskConical, ShieldCheck, Target } from "lucide-react";
import {
  api,
  type EpistemicObjectPayload,
  type ForecastCalibrationPayload,
  type ForecastShadowPayload
} from "../api";

type NativeMethod = "systematic_review_screening" | "risk_of_bias" | "evidence_certainty" | "meta_analysis" | "bayesian_update" | "causal_dag_analysis" | "causal_effect_estimation" | "meta_sensitivity" | "study_identity_resolution" | "formal_argument_analysis";

const METHOD_TEMPLATES: Record<NativeMethod, Record<string, unknown>> = {
  systematic_review_screening: {
    records: [
      { id: "study-1", title: "Randomized intervention trial", year: 2025, studyDesign: "randomized_controlled_trial", peerReviewed: true }
    ],
    criteria: { requiredTerms: ["intervention"], excludeRetracted: true }
  },
  risk_of_bias: {
    sourceId: "replace-with-source-id",
    design: "randomized_controlled_trial",
    signallingAnswers: {
      randomization_process: "no_information",
      deviations_from_intended_interventions: "no_information",
      missing_outcome_data: "no_information",
      measurement_of_outcome: "no_information",
      selection_of_reported_result: "no_information"
    }
  },
  evidence_certainty: {
    evidenceBody: { id: "evidence-body-1", studyDesign: "randomized_controlled_trial" },
    reviewerJudgments: {
      downgrades: {
        risk_of_bias: { judgment: "not_assessable", rationale: "Replace with an evidence-bound reviewer judgment.", evidenceLocators: ["passage:replace"] },
        inconsistency: { judgment: "not_assessable", rationale: "Replace with an evidence-bound reviewer judgment.", evidenceLocators: ["analysis:replace"] },
        indirectness: { judgment: "not_assessable", rationale: "Replace with an evidence-bound reviewer judgment.", evidenceLocators: ["protocol:replace"] },
        imprecision: { judgment: "not_assessable", rationale: "Replace with an evidence-bound reviewer judgment.", evidenceLocators: ["interval:replace"] },
        publication_bias: { judgment: "not_assessable", rationale: "Replace with an evidence-bound reviewer judgment.", evidenceLocators: ["search:replace"] }
      },
      upgrades: {
        large_effect: { judgment: "not_applicable", rationale: "No observational upgrade declared.", evidenceLocators: ["method:declared"] },
        dose_response: { judgment: "not_applicable", rationale: "No observational upgrade declared.", evidenceLocators: ["method:declared"] },
        residual_confounding: { judgment: "not_applicable", rationale: "No observational upgrade declared.", evidenceLocators: ["method:declared"] }
      }
    }
  },
  meta_analysis: {
    model: "random",
    estimates: [
      { id: "study-1", effect: 0.2, standardError: 0.1 },
      { id: "study-2", effect: 0.35, standardError: 0.14 }
    ]
  },
  meta_sensitivity: {
    estimates: [
      { id: "study-1", effect: 0.2, standardError: 0.1 },
      { id: "study-2", effect: 0.35, standardError: 0.14 },
      { id: "study-3", effect: -0.05, standardError: 0.18 }
    ],
    cumulativeOrder: ["study-1", "study-2", "study-3"]
  },
  study_identity_resolution: {
    records: [
      { id: "report-1", kind: "trial_registration", title: "Declared trial", registryAccession: "NCT01234567", year: 2024 },
      { id: "report-2", kind: "publication", title: "Declared trial results", registryAccession: "NCT01234567", doi: "10.1000/example", year: 2025 }
    ]
  },
  formal_argument_analysis: {
    mode: "argument",
    argument: {
      premises: [
        { type: "implies", left: { type: "atom", name: "P" }, right: { type: "atom", name: "Q" } },
        { type: "atom", name: "P" }
      ],
      conclusion: { type: "atom", name: "Q" }
    }
  },
  bayesian_update: {
    priorProbability: 0.5,
    evidence: [{ id: "evidence-1", likelihoodRatio: 2 }]
  },
  causal_dag_analysis: {
    nodes: [
      { id: "Z", label: "Declared common cause", observed: true, temporalOrder: 0 },
      { id: "X", label: "Exposure", observed: true, temporalOrder: 1 },
      { id: "Y", label: "Outcome", observed: true, temporalOrder: 2 }
    ],
    edges: [{ from: "Z", to: "X" }, { from: "Z", to: "Y" }, { from: "X", to: "Y" }],
    exposureId: "X",
    outcomeId: "Y"
  },
  causal_effect_estimation: {
    method: "iptw",
    treatmentKey: "treated",
    outcomeKey: "outcome",
    covariateKeys: ["baselineRisk"],
    declaredAssumptions: ["consistency", "no_interference", "positivity", "correct_propensity_model"],
    rows: [
      { treated: 0, outcome: 0, baselineRisk: -3 },
      { treated: 1, outcome: 2, baselineRisk: -2 },
      { treated: 0, outcome: 0, baselineRisk: -1 },
      { treated: 1, outcome: 2, baselineRisk: 0 },
      { treated: 0, outcome: 0, baselineRisk: 1 },
      { treated: 1, outcome: 2, baselineRisk: 2 },
      { treated: 0, outcome: 0, baselineRisk: 3 },
      { treated: 1, outcome: 2, baselineRisk: 4 }
    ]
  }
};

function ids(value: string): string[] {
  return [...new Set(value.split(/[\s,]+/).map((item) => item.trim()).filter(Boolean))];
}

function datetimeLocalToIso(value: string): string {
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) throw new Error("Choose a valid resolution date and time.");
  return time.toISOString();
}

function percent(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

export function ResearchIntegrityLab({
  projectId,
  onError,
  onNotice
}: {
  projectId: string;
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
}) {
  const [claims, setClaims] = useState<EpistemicObjectPayload[]>([]);
  const [forecasts, setForecasts] = useState<ForecastShadowPayload[]>([]);
  const [calibration, setCalibration] = useState<ForecastCalibrationPayload | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [nativeMethod, setNativeMethod] = useState<NativeMethod>("meta_analysis");
  const [methodInput, setMethodInput] = useState(JSON.stringify(METHOD_TEMPLATES.meta_analysis, null, 2));
  const [methodPassages, setMethodPassages] = useState("");
  const [methodResult, setMethodResult] = useState<Record<string, unknown> | null>(null);

  const [forecastClaimId, setForecastClaimId] = useState("");
  const [forecastStatement, setForecastStatement] = useState("");
  const [forecastProbability, setForecastProbability] = useState(50);
  const [forecastResolver, setForecastResolver] = useState("");
  const [forecastRule, setForecastRule] = useState("");
  const [forecastDate, setForecastDate] = useState("");
  const [resolutionSources, setResolutionSources] = useState<Record<string, string>>({});
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const [verificationClaimId, setVerificationClaimId] = useState("");
  const [verificationPassages, setVerificationPassages] = useState("");
  const [verificationEgressApproved, setVerificationEgressApproved] = useState(false);
  const [verificationVerdict, setVerificationVerdict] = useState<"supported" | "contradicted" | "uncertain">("uncertain");
  const [verificationRationale, setVerificationRationale] = useState("");
  const [generatorIdentity, setGeneratorIdentity] = useState("");
  const [verifierIdentity, setVerifierIdentity] = useState("");
  const [verificationResult, setVerificationResult] = useState<Record<string, unknown> | null>(null);

  const selectedForecastClaim = useMemo(
    () => claims.find((claim) => claim.id === forecastClaimId) ?? null,
    [claims, forecastClaimId]
  );

  async function refresh() {
    const [claimResponse, forecastResponse, calibrationResponse] = await Promise.all([
      api.listEpistemicObjects(projectId),
      api.listForecasts(projectId),
      api.forecastCalibration(projectId)
    ]);
    setClaims(claimResponse.objects);
    setForecasts(forecastResponse.forecasts);
    setCalibration(calibrationResponse);
    setForecastClaimId((current) => current || claimResponse.objects[0]?.id || "");
    setVerificationClaimId((current) => current || claimResponse.objects[0]?.id || "");
  }

  useEffect(() => {
    void refresh().catch((error) => onError?.(error instanceof Error ? error.message : String(error)));
  }, [projectId]);

  useEffect(() => {
    if (selectedForecastClaim && !forecastStatement.trim()) setForecastStatement(selectedForecastClaim.thesisText);
  }, [selectedForecastClaim?.id]);

  async function runMethod() {
    setBusy("method");
    try {
      const input = JSON.parse(methodInput) as Record<string, unknown>;
      const result = await api.runScientificMethod({
        projectId,
        method: nativeMethod,
        passageIds: ids(methodPassages),
        input
      });
      setMethodResult(result as unknown as Record<string, unknown>);
      onNotice?.(`Native method complete · ${result.methodRunId}`);
    } catch (error) {
      onError?.(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function createForecast() {
    setBusy("forecast");
    try {
      if (!forecastClaimId) throw new Error("Create or select a Claim first.");
      await api.createForecast({
        projectId,
        epistemicObjectId: forecastClaimId,
        statement: forecastStatement,
        probability: forecastProbability / 100,
        resolverUri: forecastResolver,
        resolvesAt: datetimeLocalToIso(forecastDate),
        resolutionRule: forecastRule,
        forecastMode: "genuine_binary",
        provenance: { origin: "owner", locator: `urn:scholar:owner-forecast:${crypto.randomUUID()}` }
      });
      await refresh();
      onNotice?.("Immutable forecast shadow created with an exact Claim-version receipt");
    } catch (error) {
      onError?.(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function resolveForecast(forecast: ForecastShadowPayload, outcome: boolean) {
    setBusy(forecast.id);
    try {
      const sourceUri = resolutionSources[forecast.id]?.trim();
      const description = resolutionNotes[forecast.id]?.trim();
      if (!sourceUri || !description) throw new Error("Resolution source and evidence description are required.");
      await api.resolveForecast(projectId, forecast.id, {
        outcome,
        sourceUri,
        evidence: [{ uri: sourceUri, description }]
      });
      await refresh();
      onNotice?.(`Forecast resolved ${outcome ? "true" : "false"}; calibration updated`);
    } catch (error) {
      onError?.(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function submitVerification() {
    setBusy("verification");
    try {
      const passageIds = ids(verificationPassages);
      const generator = JSON.parse(generatorIdentity) as { runId: string; executionBoundaryId: string; providerId: string; modelId: string };
      const verifier = JSON.parse(verifierIdentity) as { runId: string; executionBoundaryId: string; providerId: string; modelId: string };
      const result = await api.submitIndependentVerification({
        projectId,
        assignmentId: crypto.randomUUID(),
        epistemicObjectId: verificationClaimId,
        passageIds,
        generatedBy: generator,
        verifiedBy: verifier,
        isolation: {
          generatorTranscriptIncluded: false,
          generatorRationaleIncluded: false,
          evidenceSetLockedBeforeVerification: true
        },
        decision: {
          verdict: verificationVerdict,
          citedPassageIds: passageIds,
          rationale: verificationRationale
        },
        completedAt: new Date().toISOString()
      });
      setVerificationResult(result as unknown as Record<string, unknown>);
      onNotice?.(result.verification.accepted
        ? "Independent verification receipt issued"
        : `Verification debt: ${result.verification.verificationDebt.join(", ") || result.verification.claimResults[0]?.verificationDebt.join(", ")}`);
    } catch (error) {
      onError?.(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function runIsolatedVerification() {
    setBusy("verification-run");
    try {
      const result = await api.runIndependentVerification({
        projectId,
        epistemicObjectId: verificationClaimId,
        passageIds: ids(verificationPassages),
        egress: { approved: verificationEgressApproved, redaction: "mask_sensitive" }
      });
      setVerificationResult(result as unknown as Record<string, unknown>);
      onNotice?.(result.verification?.accepted
        ? `Server-isolated verification accepted · ${result.verifierIdentity?.providerId}/${result.verifierIdentity?.modelId}`
        : `Verification retained with debt · ${result.debt.join(", ") || result.verification?.claimResults[0]?.verificationDebt.join(", ") || result.status}`);
    } catch (error) {
      onError?.(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <details className="rail-section integrity-lab">
      <summary><ShieldCheck size={16} /><span>Research integrity lab</span></summary>
      <p className="chat-hint">Executable methods, exact Claim-version forecasts, and isolated verification. Every accepted operation produces a durable receipt.</p>

      <details className="integrity-instrument">
        <summary><Calculator size={15} /> Native scientific method</summary>
        <label>
          <span>Executable method</span>
          <select value={nativeMethod} onChange={(event) => {
            const next = event.target.value as NativeMethod;
            setNativeMethod(next);
            setMethodInput(JSON.stringify(METHOD_TEMPLATES[next], null, 2));
            setMethodResult(null);
          }}>
            <option value="systematic_review_screening">Systematic-review screening</option>
            <option value="risk_of_bias">Risk-of-bias assessment</option>
            <option value="evidence_certainty">Evidence certainty (GRADE-inspired)</option>
            <option value="meta_analysis">Meta-analysis</option>
            <option value="meta_sensitivity">Meta-analysis sensitivity + bias diagnostics</option>
            <option value="study_identity_resolution">Study identity resolution</option>
            <option value="formal_argument_analysis">Formal argument analysis</option>
            <option value="bayesian_update">Bayesian update</option>
            <option value="causal_dag_analysis">Causal DAG identification</option>
            <option value="causal_effect_estimation">Causal effect estimation</option>
          </select>
        </label>
        <label>
          <span>Evidence passage IDs <small>(comma separated)</small></span>
          <input value={methodPassages} onChange={(event) => setMethodPassages(event.target.value)} placeholder="psg_…" />
        </label>
        <label>
          <span>Declared inputs</span>
          <textarea className="integrity-json" spellCheck={false} value={methodInput} onChange={(event) => setMethodInput(event.target.value)} />
        </label>
        {nativeMethod === "evidence_certainty" && (
          <p className="integrity-method-note">
            GRADE-inspired structuring only—not formal GRADE certification. Every domain needs a reviewer rationale and evidence locator; missing judgments fail closed to very low certainty.
          </p>
        )}
        <button type="button" className="secondary-button" disabled={busy === "method"} onClick={() => void runMethod()}>
          <FlaskConical size={15} /> {busy === "method" ? "Executing…" : "Execute + persist receipt"}
        </button>
        {methodResult && (
          <div className="integrity-output-card" role="status">
            <strong><CheckCircle2 size={15} /> MethodRun persisted</strong>
            <span>{String(methodResult.method ?? nativeMethod).replaceAll("_", " ")} · <code>{String(methodResult.methodRunId ?? "receipt unavailable")}</code></span>
            <details className="integrity-raw">
              <summary>Inspect structured output</summary>
              <pre className="integrity-result">{JSON.stringify(methodResult, null, 2)}</pre>
            </details>
          </div>
        )}
      </details>

      <details className="integrity-instrument">
        <summary><Target size={15} /> Forecast shadow + calibration</summary>
        {!claims.length ? <p className="muted">Create a Claim before registering a forecast.</p> : (
          <>
            <label><span>Exact Claim version</span><select value={forecastClaimId} onChange={(event) => {
              const claimId = event.target.value;
              setForecastClaimId(claimId);
              setForecastStatement(claims.find((claim) => claim.id === claimId)?.thesisText ?? "");
            }}>{claims.map((claim) => <option key={claim.id} value={claim.id}>{claim.title} · {claim.rung}</option>)}</select></label>
            <label><span>Binary forecast statement</span><textarea value={forecastStatement} onChange={(event) => setForecastStatement(event.target.value)} /></label>
            <label><span>Probability · {forecastProbability}%</span><input type="range" min={1} max={99} value={forecastProbability} onChange={(event) => setForecastProbability(Number(event.target.value))} /></label>
            <label><span>Resolution date</span><input type="datetime-local" value={forecastDate} onChange={(event) => setForecastDate(event.target.value)} /></label>
            <label><span>Durable resolver URL</span><input type="url" value={forecastResolver} onChange={(event) => setForecastResolver(event.target.value)} placeholder="https://registry.example/results" /></label>
            <label><span>Unambiguous resolution rule</span><textarea value={forecastRule} onChange={(event) => setForecastRule(event.target.value)} /></label>
            <button type="button" className="secondary-button" disabled={busy === "forecast"} onClick={() => void createForecast()}>
              <Target size={15} /> {busy === "forecast" ? "Registering…" : "Register immutable forecast"}
            </button>
          </>
        )}
        {calibration && (
          <div className="integrity-metrics" aria-label="Forecast calibration">
            <span><strong>{calibration.counts.resolved}</strong> resolved</span>
            <span><strong>{calibration.counts.open}</strong> open</span>
            <span><strong>{calibration.metrics.meanBrierScore?.toFixed(3) ?? "—"}</strong> Brier</span>
            <span><strong>{percent(calibration.metrics.expectedCalibrationError)}</strong> ECE</span>
          </div>
        )}
        <div className="compact-list">
          {forecasts.slice(-5).reverse().map((forecast) => (
            <article key={forecast.id} className={`integrity-forecast status-${forecast.status}`}>
              <div><span className="mode-chip">{forecast.status}</span><strong>{Math.round(forecast.probability * 100)}%</strong></div>
              <p>{forecast.statement}</p>
              <small>Claim <code>{forecast.claimVersionId.slice(0, 18)}…</code> · resolves {new Date(forecast.resolvesAt).toLocaleString()}</small>
              {forecast.status === "open" && (
                <div className="integrity-resolution">
                  <input type="url" placeholder="Outcome source URL" value={resolutionSources[forecast.id] ?? ""} onChange={(event) => setResolutionSources((current) => ({ ...current, [forecast.id]: event.target.value }))} />
                  <input placeholder="What the source resolves" value={resolutionNotes[forecast.id] ?? ""} onChange={(event) => setResolutionNotes((current) => ({ ...current, [forecast.id]: event.target.value }))} />
                  <div><button type="button" disabled={busy === forecast.id} onClick={() => void resolveForecast(forecast, true)}>Resolve true</button><button type="button" disabled={busy === forecast.id} onClick={() => void resolveForecast(forecast, false)}>Resolve false</button></div>
                </div>
              )}
            </article>
          ))}
        </div>
      </details>

      <details className="integrity-instrument">
        <summary><CheckCircle2 size={15} /> Independent verification</summary>
        <p className="chat-hint">Scholar can launch a fresh verifier with only the exact Claim and locked evidence. The server records the actual provider/model and withholds all generator reasoning.</p>
        <label><span>Claim</span><select value={verificationClaimId} onChange={(event) => setVerificationClaimId(event.target.value)}>{claims.map((claim) => <option key={claim.id} value={claim.id}>{claim.title} · {claim.rung}</option>)}</select></label>
        <label><span>Locked/cited passage IDs</span><input value={verificationPassages} onChange={(event) => setVerificationPassages(event.target.value)} placeholder="psg_1, psg_2" /></label>
        <label className="integrity-inline-check"><input type="checkbox" checked={verificationEgressApproved} onChange={(event) => setVerificationEgressApproved(event.target.checked)} /><span>Approve masked evidence egress if the active verifier is cloud-hosted</span></label>
        <button type="button" className="secondary-button" disabled={busy === "verification-run" || !verificationClaimId} onClick={() => void runIsolatedVerification()}>
          <Activity size={15} /> {busy === "verification-run" ? "Running isolated verifier…" : "Run server-isolated check"}
        </button>
        <details className="integrity-manual-verification">
          <summary>Manual verifier intake (advanced)</summary>
          <p className="chat-hint">Use only for a verifier already executed in a genuinely separate boundary. Caller-supplied identity remains a weaker attestation.</p>
        <label><span>Generator identity JSON</span><textarea className="integrity-json compact" spellCheck={false} value={generatorIdentity} onChange={(event) => setGeneratorIdentity(event.target.value)} placeholder='{"runId":"…","executionBoundaryId":"…","providerId":"…","modelId":"…"}' /></label>
        <label><span>Verifier identity JSON</span><textarea className="integrity-json compact" spellCheck={false} value={verifierIdentity} onChange={(event) => setVerifierIdentity(event.target.value)} placeholder='{"runId":"…","executionBoundaryId":"…","providerId":"…","modelId":"…"}' /></label>
        <label><span>Verdict</span><select value={verificationVerdict} onChange={(event) => setVerificationVerdict(event.target.value as typeof verificationVerdict)}><option value="uncertain">Uncertain</option><option value="supported">Supported</option><option value="contradicted">Contradicted</option></select></label>
        <label><span>Verifier rationale</span><textarea value={verificationRationale} onChange={(event) => setVerificationRationale(event.target.value)} /></label>
        <button type="button" className="secondary-button" disabled={busy === "verification" || !verificationClaimId} onClick={() => void submitVerification()}>
          <Activity size={15} /> {busy === "verification" ? "Checking isolation + grounding…" : "Submit independent check"}
        </button>
        </details>
        {verificationResult && (
          <div className="integrity-output-card" role="status">
            <strong><CheckCircle2 size={15} /> Verification attempt persisted</strong>
            <span>Acceptance, debt, negative results, and exact-version receipts are retained in the MethodRun.</span>
            <details className="integrity-raw">
              <summary>Inspect verification record</summary>
              <pre className="integrity-result">{JSON.stringify(verificationResult, null, 2)}</pre>
            </details>
          </div>
        )}
      </details>
    </details>
  );
}

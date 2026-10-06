import { AlertTriangle, CheckCircle2, FlaskConical, ReceiptText, ShieldCheck } from "lucide-react";
import type { BreakthroughEpistemicEnvelopePayload, VerificationRungPayload } from "../api";

const RUNG_META: Array<{ rung: VerificationRungPayload; label: string; description: string }> = [
  { rung: "V0", label: "Machine-checked mechanics", description: "The protocol and deterministic topology scan ran." },
  { rung: "V1", label: "Testable candidates", description: "Evidence-linked hypotheses with an explicit falsifier." },
  { rung: "V2", label: "Resolves later", description: "Dated forecast shadows; this run creates none automatically." },
  { rung: "V3", label: "Owner-adjudicated", description: "Outcome feedback from the owner; not collected in this run." },
  { rung: "V4", label: "Opinion / unresolved", description: "Interpretation without a derived confidence claim." }
];

function percent(value: number) {
  return Math.round(Math.max(0, Math.min(1, value)) * 100);
}

export function EpistemicEnvelope({ envelope }: { envelope: BreakthroughEpistemicEnvelopePayload }) {
  const evidencePct = percent(envelope.coverage.evidenceCoverage);
  const falsificationPct = percent(envelope.coverage.falsificationCoverage);
  const receipt = envelope.executionReceipt;

  return (
    <section className="epistemic-envelope" aria-labelledby="epistemic-envelope-title">
      <header className="epistemic-envelope-header">
        <div className="epistemic-envelope-title">
          <ShieldCheck size={20} aria-hidden="true" />
          <div>
            <span className="eyebrow">Verification envelope</span>
            <h2 id="epistemic-envelope-title">{envelope.statusLabel}</h2>
          </div>
        </div>
        <span className={`verification-rung verification-rung-${envelope.primaryRung.toLowerCase()}`}>
          {envelope.primaryRung}
        </span>
      </header>

      <p className="epistemic-rationale">{envelope.rationale}</p>

      <div className="verification-coverage-grid">
        <article>
          <span>Evidence-linked</span>
          <strong>{envelope.coverage.evidenceLinkedHypotheses}/{envelope.coverage.hypothesisCount}</strong>
          <div className="verification-meter" role="progressbar" aria-label="Evidence-linked hypothesis coverage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={evidencePct}>
            <span style={{ width: `${evidencePct}%` }} />
          </div>
        </article>
        <article>
          <span>Falsifier specified</span>
          <strong>{envelope.coverage.falsifiableHypotheses}/{envelope.coverage.hypothesisCount}</strong>
          <div className="verification-meter" role="progressbar" aria-label="Falsification test coverage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={falsificationPct}>
            <span style={{ width: `${falsificationPct}%` }} />
          </div>
        </article>
        <article className="verification-review-pending">
          <span>Independent review</span>
          <strong>Not run</strong>
          <small>Internal red-team is not replication.</small>
        </article>
      </div>

      <ol className="verification-ladder" aria-label="Verification ladder distribution">
        {RUNG_META.map(({ rung, label, description }) => (
          <li key={rung} className={envelope.rungRollup[rung] > 0 ? "active" : "empty"}>
            <span className={`verification-rung verification-rung-${rung.toLowerCase()}`}>{rung}</span>
            <div>
              <strong>{label}</strong>
              <small>{description}</small>
            </div>
            <span className="verification-rung-count" aria-label={`${envelope.rungRollup[rung]} items`}>{envelope.rungRollup[rung]}</span>
          </li>
        ))}
      </ol>

      <div className="independent-review-note">
        <FlaskConical size={17} aria-hidden="true" />
        <span>{envelope.independentReview.note}</span>
      </div>

      {envelope.verificationDebt.length > 0 && (
        <details className="verification-debt">
          <summary>
            <AlertTriangle size={16} aria-hidden="true" />
            Verification debt ({envelope.verificationDebt.length})
          </summary>
          <ul>
            {envelope.verificationDebt.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </details>
      )}

      <details className="method-receipt">
        <summary>
          <ReceiptText size={16} aria-hidden="true" />
          Reproducibility receipt
        </summary>
        <dl>
          <div><dt>MethodRun</dt><dd><code>{receipt.methodRunId}</code></dd></div>
          <div><dt>Recorded</dt><dd><time dateTime={receipt.createdAt}>{new Date(receipt.createdAt).toLocaleString()}</time></dd></div>
          <div><dt>Protocol</dt><dd>{receipt.methodCount} methods</dd></div>
          <div><dt>Corpus</dt><dd>{receipt.passageCount} passages / {receipt.sourceCount} sources</dd></div>
          <div><dt>Topology</dt><dd>{receipt.structuralTargetCount} targets / graph {receipt.graphMaterialization}</dd></div>
          <div><dt>External egress</dt><dd>{receipt.externalEgress === "approved" ? `Approved (${receipt.redaction})` : "Not approved"}</dd></div>
        </dl>
      </details>

      <footer className="epistemic-confidence-note">
        <CheckCircle2 size={15} aria-hidden="true" />
        <span>{envelope.confidenceNote}</span>
      </footer>
    </section>
  );
}

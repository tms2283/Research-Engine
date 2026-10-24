import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Compass, XCircle, MinusCircle } from "lucide-react";
import { ConciergeTurn, ConciergeStep, CoverageTier } from "../../shared/types";
import { CitationMarkdown } from "./CitationMarkdown";
import { GroundingPanel } from "./GroundingPanel";
import { WebResearchPanel } from "./WebResearchPanel";

interface EvidenceCardProps {
  turn: ConciergeTurn;
  onDescend: (surface: string, scope?: Record<string, unknown>) => void;
  onCitationClick?: (index: number) => void;
  onEscalate?: (topic: string) => void;
}

function stepIcon(step: ConciergeStep) {
  if (step.status === "ok") return <CheckCircle2 size={13} className="evidence-step-ok" />;
  if (step.status === "failed") return <XCircle size={13} className="evidence-step-failed" />;
  return <MinusCircle size={13} className="evidence-step-skipped" />;
}

function tierLabel(tier: CoverageTier): string {
  if (tier.searched) return `${tier.name}: ${tier.hits} hit${tier.hits === 1 ? "" : "s"}`;
  return `${tier.name}: not attempted`;
}

export function EvidenceCard({ turn, onDescend, onCitationClick, onEscalate }: EvidenceCardProps) {
  const [showTrail, setShowTrail] = useState(false);

  return (
    <article className={`evidence-card evidence-card-${turn.intent}`} aria-label={`Concierge ${turn.intent} result`}>
      <header className="evidence-card-header">
        <span className={`evidence-intent-badge intent-${turn.intent}`}>{turn.intent.toUpperCase()}</span>
        <span className="evidence-card-input">{turn.input}</span>
      </header>

      {turn.refusal ? (
        <div className="evidence-refusal" role="status">
          <AlertTriangle size={16} />
          <div>
            <strong>{turn.refusal.reason}</strong>
            <ul>
              {turn.refusal.suggestions.map((suggestion) => (
                <li key={suggestion}>{suggestion}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : turn.answerMarkdown ? (
        <CitationMarkdown content={turn.answerMarkdown} onCitationClick={onCitationClick} />
      ) : (
        <p className="evidence-navigate-note">Routing you to the right surface — nothing was generated.</p>
      )}

      {turn.grounding && (
        <GroundingPanel
          compact
          score={turn.grounding.score}
          totalCitations={turn.grounding.totalCitations}
          invalidCitations={turn.grounding.invalidCitations}
          unsupportedClaims={turn.grounding.unsupportedClaims}
          warnings={turn.grounding.warnings}
          passageCount={turn.related?.length}
        />
      )}

      <WebResearchPanel research={turn.webResearch} />

      <div className="evidence-trust-strip">
        <span className="evidence-provider" title="Cognition provider used for this turn">
          model: {turn.model || turn.provider}
        </span>
        {turn.related && <span>{turn.related.length} passage{turn.related.length === 1 ? "" : "s"}</span>}
      </div>

      {turn.escalation && onEscalate && (
        <button
          type="button"
          className="evidence-escalate secondary-button"
          onClick={() => onEscalate(turn.escalation!.topic)}
        >
          <Compass size={14} />
          {turn.escalation.prompt}
        </button>
      )}

      <button
        type="button"
        className="evidence-trail-toggle"
        aria-expanded={showTrail}
        onClick={() => setShowTrail((open) => !open)}
      >
        {showTrail ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        How I got this
      </button>
      {showTrail && (
        <ol className="evidence-plan-trail">
          {turn.steps.map((step, index) => (
            <li key={`${step.kind}-${index}`} className={`evidence-step evidence-step-${step.status}`}>
              {stepIcon(step)}
              <span>{step.label}</span>
              {step.detail && <small>{step.detail}</small>}
            </li>
          ))}
        </ol>
      )}

      <footer className="evidence-coverage-footer" aria-label="Coverage honesty report">
        {turn.coverage.tiers.map((tier) => (
          <span
            key={tier.name}
            className={`coverage-tier coverage-tier-${tier.searched ? "searched" : "skipped"}`}
            title={tier.note || tierLabel(tier)}
          >
            {tierLabel(tier)}
          </span>
        ))}
      </footer>

      {turn.descend.length > 0 && (
        <div className="evidence-descend-row" aria-label="Descend into specialist surfaces">
          {turn.descend.map((chip) => (
            <button
              key={`${chip.surface}-${chip.label}`}
              type="button"
              className="evidence-descend-chip"
              onClick={() => onDescend(chip.surface, chip.scope)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

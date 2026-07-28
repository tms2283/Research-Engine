import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";

export interface GroundingPanelProps {
  score: number;
  totalCitations?: number;
  invalidCitations?: number[];
  unsupportedClaims?: Array<{ claim: string; citationIndex: number }>;
  warnings?: string[];
  passageCount?: number;
  compact?: boolean;
}

function formatWarning(warning: string): string {
  if (warning === "low_grounding") return "Low grounding — verify citations against sources";
  if (warning === "no_citations") return "No passage citations detected in output";
  if (warning.startsWith("unsupported:")) return warning.replace(/^unsupported:\s*/, "Unsupported claim: ");
  return warning.replace(/_/g, " ");
}

function scoreTone(score: number): "strong" | "moderate" | "weak" {
  if (score >= 0.75) return "strong";
  if (score >= 0.5) return "moderate";
  return "weak";
}

export function GroundingPanel({
  score,
  totalCitations = 0,
  invalidCitations = [],
  unsupportedClaims = [],
  warnings = [],
  passageCount,
  compact = false
}: GroundingPanelProps) {
  const pct = Math.round(score * 100);
  const tone = scoreTone(score);
  const hasIssues = warnings.length > 0 || invalidCitations.length > 0 || unsupportedClaims.length > 0;

  return (
    <section className={`grounding-panel grounding-${tone}${compact ? " compact" : ""}`} aria-label="Grounding quality">
      <div className="grounding-panel-header">
        <ShieldCheck size={16} />
        <strong>Evidence grounding</strong>
        <span className={`grounding-badge grounding-badge-${tone}`}>{pct}% grounded</span>
        {score >= 0.75 && !hasIssues && (
          <span className="grounding-ok" title="Citations align with source passages">
            <CheckCircle2 size={14} />
          </span>
        )}
      </div>

      <div className="grounding-score-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className="grounding-score-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="grounding-stats">
        {typeof passageCount === "number" && (
          <span>{passageCount} source passage{passageCount === 1 ? "" : "s"}</span>
        )}
        {totalCitations > 0 && (
          <span>{totalCitations} citation{totalCitations === 1 ? "" : "s"}</span>
        )}
        {invalidCitations.length > 0 && (
          <span className="grounding-stat-warn">Invalid refs: {invalidCitations.map((n) => `S${n}`).join(", ")}</span>
        )}
      </div>

      {warnings.length > 0 && (
        <div className="grounding-warnings">
          {warnings.map((warning) => (
            <span key={warning} className="grounding-warning">
              <AlertTriangle size={14} />
              {formatWarning(warning)}
            </span>
          ))}
        </div>
      )}

      {!compact && unsupportedClaims.length > 0 && (
        <ul className="grounding-unsupported-list">
          {unsupportedClaims.slice(0, 4).map((item, index) => (
            <li key={`${item.citationIndex}-${index}`}>
              <small>[S{item.citationIndex}]</small> {item.claim.slice(0, 160)}{item.claim.length > 160 ? "…" : ""}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

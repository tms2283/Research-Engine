import type { RetrievalAuditRecord } from "../../shared/types";

interface RetrievalAuditsPanelProps {
  audits: RetrievalAuditRecord[];
  compact?: boolean;
}

export function RetrievalAuditsPanel({ audits, compact = false }: RetrievalAuditsPanelProps) {
  if (audits.length === 0) {
    return <p className="empty-state">No retrieval audits yet — run a search or ask a grounded question.</p>;
  }

  return (
    <div className={`retrieval-audits-panel ${compact ? "compact" : ""}`}>
      {audits.slice(0, compact ? 5 : 12).map((audit) => (
        <article key={audit.id} className="audit-card">
          <header>
            <strong>{audit.query}</strong>
            <span>{new Date(audit.createdAt).toLocaleString()}</span>
          </header>
          <p className="audit-reason">{audit.reason}</p>
          {audit.retrievedPassages?.length > 0 && (
            <ul className="audit-passages">
              {audit.retrievedPassages.slice(0, compact ? 2 : 4).map((passage, index) => (
                <li key={`${audit.id}-${index}`}>
                  <span className="audit-passage-title">Passage {passage.passageId.slice(-8)}</span>
                  <span className="audit-passage-score">score {passage.score.toFixed(2)} · {passage.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}

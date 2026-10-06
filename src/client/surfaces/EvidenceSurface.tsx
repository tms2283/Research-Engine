import { Database, FileOutput, GitBranch, Quote, Scale, StickyNote, Activity, Table2 } from "lucide-react";
import { api, type SearchResult, type ProjectSnapshot } from "../api";
import { ArtifactType, CitationRecord, ClaimRecord, EgressControl, SupportStatus, RetrievalAuditRecord } from "../../shared/types";
import { useEffect, useState } from "react";
import { GroundingPanel } from "../components/GroundingPanel";

interface EvidenceSurfaceProps {
  projectId: string;
  snapshot: ProjectSnapshot | null;
  related: SearchResult[];
  resolveEgress: (actionLabel: string) => Promise<EgressControl | undefined>;
  onGenerated: () => void | Promise<void>;
  onChanged: () => void | Promise<void>;
  onOpenOutputs?: (artifactId?: string) => void;
  onError: (message: string) => void;
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="metric">
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

export function EvidenceSurface({
  projectId,
  snapshot,
  related,
  resolveEgress,
  onGenerated,
  onChanged,
  onOpenOutputs,
  onError
}: EvidenceSurfaceProps) {
  const selections = snapshot?.selections ?? [];
  const markups = snapshot?.markups ?? [];
  const sources = snapshot?.sources ?? [];
  const claims = snapshot?.claims ?? [];
  const citations = snapshot?.citations ?? [];
  const artifacts = snapshot?.artifacts ?? [];

  const conflictingClaims = claims.filter((claim) => claim.supportStatus === "conflicting");
  const exportTrail = artifacts.slice(0, 8).map((artifact) => {
    const meta = (artifact.metadataJson || {}) as Record<string, unknown>;
    const trust = (artifact.trustSummaryJson || {}) as Record<string, unknown>;
    return {
      id: artifact.id,
      title: artifact.title,
      type: artifact.type,
      sourceCount: typeof trust.sourceCount === "number" ? trust.sourceCount : undefined,
      groundingScore: typeof trust.groundingScore === "number" ? trust.groundingScore : undefined,
      warnings: Array.isArray(trust.warnings) ? trust.warnings as string[] : [],
      autoResearchRunId: meta.autoResearchRunId
    };
  });

  const [audits, setAudits] = useState<RetrievalAuditRecord[]>([]);
  const [claimMatrix, setClaimMatrix] = useState<{ data?: { rows?: Array<{ claim: string; support: string; sources: string[] }> } } | null>(null);
  const [extractionQuery, setExtractionQuery] = useState("");
  const [extractionBusy, setExtractionBusy] = useState(false);
  const [extractionTable, setExtractionTable] = useState<Awaited<ReturnType<typeof api.buildExtractionTable>> | null>(null);

  useEffect(() => {
    if (projectId) {
      api.listRetrievalAudits(projectId)
        .then(res => setAudits(res.audits))
        .catch(err => onError(err instanceof Error ? err.message : String(err)));
      api.getClaimEvidenceMatrixVisualSpec(projectId)
        .then((spec) => setClaimMatrix(spec as typeof claimMatrix))
        .catch(() => setClaimMatrix(null));
    }
  }, [projectId]);

  async function setClaimStatus(claimId: string, supportStatus: SupportStatus) {
    try {
      await api.updateClaim(claimId, supportStatus);
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function runExtractionTable() {
    if (!projectId) return;
    setExtractionBusy(true);
    try {
      const result = await api.buildExtractionTable({
        projectId,
        query: extractionQuery.trim() || "research evidence",
        sourceIds: sources.map((source) => source.id)
      });
      setExtractionTable(result);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setExtractionBusy(false);
    }
  }

  async function generateEvidenceArtifact(type: ArtifactType) {
    if (!projectId) return;
    try {
      await api.generateArtifact({
        projectId,
        type,
        sourceIds: sources.map((source) => source.id),
        instructions: type === "claim-evidence-tree"
          ? "Create a claim-evidence tree using all imported sources, captured selections, and weak-evidence caveats."
          : "Create an evidence review brief with criteria, included sources, key claims, support levels, and gaps.",
        egress: await resolveEgress(`Generate ${type} artifact`)
      });
      await onGenerated();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }
  return (
    <div className="evidence-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Evidence Board</span>
          <h1>Claims, Sources, Coverage</h1>
          <p>{claims.length} claims - {citations.length} citations - {related.length} current related passages</p>
          <div className="toolbar-actions inline-toolbar">
            <button onClick={() => void generateEvidenceArtifact("briefing")}><FileOutput size={16} /> Evidence Brief</button>
            <button className="primary-button" onClick={() => void generateEvidenceArtifact("claim-evidence-tree")}><GitBranch size={16} /> Claim Tree</button>
          </div>
        </div>
      </div>
      <div className="evidence-summary-grid">
        <Metric label="Sources" value={sources.length} />
        <Metric label="Claims" value={claims.length} />
        <Metric label="Citations" value={citations.length} />
        <Metric label="Markups" value={markups.length} />
      </div>
      {conflictingClaims.length > 0 && (
        <section className="evidence-conflict-grid">
          <div className="section-title"><Scale size={16} /><span>Conflict clusters ({conflictingClaims.length})</span></div>
          {conflictingClaims.map((claim) => {
            const relatedCitations = citations.filter((citation) => citation.claimId === claim.id);
            return (
              <article key={claim.id} className="evidence-conflict-card">
                <strong>{claim.claimText}</strong>
                <p className="chat-hint">Status: conflicting · {relatedCitations.length} linked citation(s)</p>
                <div className="compact-list">
                  {relatedCitations.slice(0, 4).map((citation) => (
                    <span key={citation.id} className="mode-chip">{citation.citationText.slice(0, 120)}</span>
                  ))}
                  {!relatedCitations.length && <span className="muted">No citations linked yet — review source coverage.</span>}
                </div>
              </article>
            );
          })}
        </section>
      )}
      <section className="evidence-export-trail">
        <div className="section-title"><FileOutput size={16} /><span>Export trail</span></div>
        <div className="compact-list">
          {exportTrail.map((entry) => (
            <article key={entry.id} className="mini-item evidence-export-item">
              <div className="evidence-export-header">
                <strong>{entry.title}</strong>
                {onOpenOutputs && (
                  <button type="button" className="link-button" onClick={() => onOpenOutputs(entry.id)}>Open</button>
                )}
              </div>
              <span>{entry.type}{entry.sourceCount != null ? ` · ${entry.sourceCount} source(s)` : ""}{entry.autoResearchRunId ? " · auto-research report" : ""}</span>
              {typeof entry.groundingScore === "number" && (
                <GroundingPanel
                  compact
                  score={entry.groundingScore}
                  warnings={entry.warnings}
                />
              )}
            </article>
          ))}
          {!exportTrail.length && <p className="muted">No generated artifacts yet — exports and reports will appear here.</p>}
        </div>
      </section>
      {claimMatrix?.data?.rows && claimMatrix.data.rows.length > 0 && (
        <section className="evidence-matrix-panel">
          <div className="section-title"><Scale size={16} /><span>Claim–evidence matrix</span></div>
          <div className="evidence-table claim-table">
            <div className="table-head"><span>Claim</span><span>Support</span><span>Sources</span></div>
            {claimMatrix.data.rows.slice(0, 12).map((row, index) => (
              <div key={`${row.claim}-${index}`} className="table-row">
                <span>{row.claim}</span>
                <span className={`status-pill support-${row.support}`}>{row.support}</span>
                <span>{row.sources?.slice(0, 3).join(", ") || "—"}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="evidence-extraction-panel">
        <div className="section-title"><Table2 size={16} /><span>Extraction table</span></div>
        <p className="chat-hint">Pull structured columns (method, sample size, finding, limitation) from passages with citation indices.</p>
        <div className="toolbar-actions inline-toolbar">
          <input
            type="text"
            className="search-input"
            placeholder="Topic or query (optional)"
            value={extractionQuery}
            onChange={(event) => setExtractionQuery(event.target.value)}
          />
          <button type="button" className="primary-button" disabled={extractionBusy || !sources.length} onClick={() => void runExtractionTable()}>
            {extractionBusy ? "Extracting…" : "Build table"}
          </button>
        </div>
        {extractionTable && (
          <>
            <p className="muted">{extractionTable.coverageNote}</p>
            <div className="evidence-table extraction-table">
              <div className="table-head">
                <span>Source</span>
                {extractionTable.columns.map((column) => (
                  <span key={column.id}>{column.label}</span>
                ))}
              </div>
              {extractionTable.rows.slice(0, 20).map((row) => (
                <div key={`${row.passageId}-${row.sourceId}`} className="table-row">
                  <span>{row.sourceTitle}</span>
                  {extractionTable.columns.map((column) => {
                    const cell = row.cells.find((entry) => entry.columnId === column.id);
                    return (
                      <span key={column.id}>
                        {cell ? `${cell.value} [${cell.citationIndex}]` : "—"}
                      </span>
                    );
                  })}
                </div>
              ))}
              {!extractionTable.rows.length && (
                <div className="table-row"><span>No rows matched your corpus.</span></div>
              )}
            </div>
          </>
        )}
      </section>
      <div className="evidence-table claim-table">
        <div className="table-head"><span>Claim</span><span>Status</span><span>Challenge</span></div>
        {claims.map((claim) => (
          <div key={claim.id} className="table-row">
            <span>{claim.claimText}</span>
            <span className={`status-pill support-${claim.supportStatus}`}>{claim.supportStatus.replace(/_/g, " ")}</span>
            <span className="claim-actions">
              {(["supported", "weak", "conflicting", "unsupported"] as SupportStatus[]).map((status) => (
                <button
                  key={status}
                  className={claim.supportStatus === status ? "active" : ""}
                  onClick={() => void setClaimStatus(claim.id, status)}
                >
                  {status === "conflicting" ? "conflict" : status}
                </button>
              ))}
            </span>
          </div>
        ))}
        {!claims.length && <div className="table-row"><span>No generated claims yet.</span><span className="status-pill">empty</span><span>draft output</span></div>}
      </div>
      <div className="evidence-review-grid">
        <section className="evidence-side-panel">
          <div className="section-title"><Database size={16} /><span>Source Coverage</span></div>
          <div className="compact-list">
            {sources.map((source) => (
              <article key={source.id} className="mini-item">
                <strong>{source.title}</strong>
                <span>{source.kind} - {source.trustLabel.replace(/_/g, " ")}</span>
              </article>
            ))}
          </div>
        </section>
        <section className="evidence-side-panel">
          <div className="section-title"><Quote size={16} /><span>Citation Trail</span></div>
          <div className="compact-list">
            {citations.slice(0, 10).map((citation) => (
              <article key={citation.id} className="mini-item">
                <strong>{citation.citationText}</strong>
                <span>{citation.passageId ? `passage ${citation.passageId.slice(-6)}` : "source citation"} - {citation.artifactId ? `artifact ${citation.artifactId.slice(-6)}` : "selection"}</span>
              </article>
            ))}
            {!citations.length && <p className="muted">No citations yet.</p>}
          </div>
        </section>
      </div>
      <div className="evidence-review-grid">
        <section className="evidence-side-panel">
          <div className="section-title"><StickyNote size={16} /><span>Review Markups</span></div>
          <div className="compact-list">
            {markups.slice(0, 8).map((markup) => (
              <article key={markup.id} className="mini-item">
                <strong>{markup.markupType} - {markup.targetKind}</strong>
                <span>{markup.selectedText || markup.body || "No text captured"}</span>
              </article>
            ))}
          </div>
        </section>
        <section className="evidence-side-panel">
          <div className="section-title"><Quote size={16} /><span>Captured Selections</span></div>
          <div className="compact-list">
            {selections.slice(0, 8).map((selection) => (
              <article key={selection.id} className="mini-item">
                <strong>{selection.passageId ? "Anchored span" : "Floating span"}</strong>
                <span>{selection.selectedText}</span>
              </article>
            ))}
          </div>
        </section>
      </div>
      <div className="evidence-review-grid" style={{ marginTop: "1rem" }}>
        <section className="evidence-side-panel" style={{ gridColumn: "1 / -1" }}>
          <div className="section-title"><Activity size={16} /><span>Retrieval Audits</span></div>
          <div className="compact-list">
            {audits.length === 0 && <p className="muted">No retrieval audits found.</p>}
            {audits.map((audit) => (
              <article key={audit.id} className="mini-item" style={{ padding: "0.75rem", borderBottom: "1px solid #eee" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem" }}>
                  <strong>Query: {audit.query || "(broad)"}</strong>
                  <span className="muted">{new Date(audit.createdAt).toLocaleString()}</span>
                </div>
                <div style={{ fontSize: "0.85rem", marginBottom: "0.5rem" }}>
                  <span><strong>Reason:</strong> {audit.reason}</span><br />
                  <span><strong>Passages Retrieved:</strong> {audit.retrievedPassages.length}</span>
                </div>
                {audit.retrievedPassages.length > 0 && (
                  <div style={{ fontSize: "0.8rem", color: "#666" }}>
                    <strong>Top Passages:</strong>
                    <ul style={{ paddingLeft: "1rem", marginTop: "0.25rem" }}>
                      {audit.retrievedPassages.slice(0, 3).map((p, idx) => (
                        <li key={idx}>Passage {p.passageId.slice(-6)} (Score: {p.score.toFixed(3)})</li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

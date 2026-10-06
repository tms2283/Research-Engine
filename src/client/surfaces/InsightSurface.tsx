import { useEffect, useMemo, useState } from "react";
import {
  Brain,
  FileOutput,
  GitBranch,
  Lightbulb,
  Sparkles,
  Target,
  Zap,
  BookOpen,
  Layers
} from "lucide-react";
import { api, type BreakthroughReportPayload, type InsightReportPayload, type MethodRunPayload, type Project } from "../api";
import { EpistemicEnvelope } from "../components/EpistemicEnvelope";
import { MarkdownLite } from "../components/MarkdownLite";
import { GroundingPanel } from "../components/GroundingPanel";
import { ResearchIntegrityLab } from "../components/ResearchIntegrityLab";

type InsightMode = "standard" | "serendipity" | "breakthrough";

interface PanelMemberView {
  methodId: string;
  name?: string;
  status: string;
  markdown?: string;
}

interface PanelView {
  shape: string;
  status: string;
  note?: string;
  members: PanelMemberView[];
  adjudication?: { status?: string; verification?: string };
}

interface Framework {
  id: string;
  name: string;
  category: string;
  description: string;
}

interface InsightReport extends InsightReportPayload {}
type BreakthroughReport = BreakthroughReportPayload;

interface InsightSurfaceProps {
  projectId: string;
  snapshot: import("../../shared/types").ProjectSnapshot | null;
  sourceIds: string[];
  projects?: Project[];
  onGoToSearch?: () => void;
  onGoToCanvas?: (reportId?: string) => void;
  onGoToGraph?: () => void;
  onGoToOutputs?: () => void;
  onError?: (message: string) => void;
  onNotice?: (message: string) => void;
  resolveEgress?: (action: string) => Promise<{ approved: boolean; redaction: "none" | "mask_sensitive" }>;
}

const MODE_HELP: Record<InsightMode, string> = {
  standard: "Rigorous multi-framework synthesis with full citations.",
  serendipity: "Hunt surprising bridges between distant ideas in your corpus.",
  breakthrough: "Generate non-obvious, testable research candidates — novelty × evidence."
};

const CATEGORY_LABELS: Record<string, string> = {
  logic: "Logic",
  systems: "Systems",
  creative: "Creative",
  adversarial: "Adversarial",
  interdisciplinary: "Interdisciplinary"
};

export function InsightSurface({
  projectId,
  snapshot,
  sourceIds,
  projects = [],
  onGoToSearch,
  onGoToCanvas,
  onGoToGraph,
  onGoToOutputs,
  onError,
  onNotice,
  resolveEgress
}: InsightSurfaceProps) {
  const [frameworks, setFrameworks] = useState<Framework[]>([]);
  const [selectedFrameworks, setSelectedFrameworks] = useState<string[]>(["breakthrough_lens", "interdisciplinary_fusion", "dialectical"]);
  const [mode, setMode] = useState<InsightMode>("breakthrough");
  const [prompt, setPrompt] = useState("");
  const [report, setReport] = useState<InsightReport | null>(null);
  const [panel, setPanel] = useState<PanelView | null>(null);
  const [breakthrough, setBreakthrough] = useState<BreakthroughReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [breakthroughBusy, setBreakthroughBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [materializeBusy, setMaterializeBusy] = useState(false);
  const [crossProjectIds, setCrossProjectIds] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ id: string; prompt: string; mode: string; groundingScore: number; createdAt: string }>>([]);
  const [methodRuns, setMethodRuns] = useState<MethodRunPayload[]>([]);
  const [methodAudit, setMethodAudit] = useState<Record<string, unknown> | null>(null);
  const [methodAuditBusy, setMethodAuditBusy] = useState<string | null>(null);

  const sourceCount = snapshot?.sources.length ?? 0;
  const displayReport: InsightReport | null = breakthrough
    ? {
        id: breakthrough.creativeInsightId,
        projectId: breakthrough.projectId,
        prompt: breakthrough.prompt,
        mode: "breakthrough",
        frameworks: breakthrough.methods,
        connections: breakthrough.connections,
        tensions: breakthrough.tensions,
        hypotheses: breakthrough.hypotheses,
        synthesisMarkdown: breakthrough.synthesisMarkdown,
        groundingScore: breakthrough.groundingScore,
        groundingWarnings: breakthrough.groundingWarnings,
        passages: breakthrough.passages,
        createdAt: breakthrough.createdAt
      }
    : report;

  useEffect(() => {
    void api.listSynthesisFrameworks()
      .then((res) => setFrameworks(res.frameworks))
      .catch(() => onError?.("Could not load synthesis frameworks"));
    void api.listInsightHistory(projectId)
      .then((res) => setHistory(res.history))
      .catch(() => undefined);
    void api.listMethodRuns(projectId)
      .then((res) => setMethodRuns(res.runs))
      .catch(() => undefined);
    const prefill = sessionStorage.getItem("insightPrefillPrompt");
    if (prefill) {
      setPrompt(prefill);
      sessionStorage.removeItem("insightPrefillPrompt");
    }
  }, [projectId, onError]);

  const groupedFrameworks = useMemo(() => {
    const groups = new Map<string, Framework[]>();
    for (const framework of frameworks) {
      const list = groups.get(framework.category) || [];
      list.push(framework);
      groups.set(framework.category, list);
    }
    return groups;
  }, [frameworks]);

  function toggleFramework(id: string) {
    setSelectedFrameworks((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(0, 6)
    );
  }

  function toggleCrossProject(id: string) {
    setCrossProjectIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(0, 3)
    );
  }

  async function loadReport(insightId: string) {
    setBusy(true);
    try {
      const result = await api.getInsightReport(insightId);
      setReport(result.report);
      setBreakthrough(null);
      setPrompt(result.report.prompt);
      setMode(result.report.mode);
      setSelectedFrameworks(result.report.frameworks);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Could not load insight report");
    } finally {
      setBusy(false);
    }
  }

  async function materializeToGraph() {
    const insightId = breakthrough?.creativeInsightId || report?.id;
    if (!insightId) return;
    setMaterializeBusy(true);
    try {
      const result = await api.materializeInsightGraph(insightId);
      onNotice?.(`Materialized ${result.materialized.edges} graph edges from insight`);
      onGoToGraph?.();
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Graph materialization failed");
    } finally {
      setMaterializeBusy(false);
    }
  }

  async function exportArtifact() {
    const exportId = breakthrough?.methodRunId || report?.id;
    if (!exportId) return;
    setExportBusy(true);
    try {
      if (breakthrough) {
        await api.exportBreakthroughRunArtifact(breakthrough.methodRunId);
        onNotice?.("Saved combined Breakthrough verification dossier");
      } else {
        await api.exportInsightArtifact(report!.id);
        onNotice?.("Exported insight report artifact");
      }
      onGoToOutputs?.();
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Export failed");
    } finally {
      setExportBusy(false);
    }
  }

  async function runSynthesis() {
    if (!prompt.trim()) return;
    if (sourceCount === 0) {
      onError?.("Add sources first — use Search in Academic mode to find obscure papers.");
      return;
    }
    setBusy(true);
    setBreakthrough(null);
    try {
      if (selectedFrameworks.length === 0) {
        onError?.("Choose one method, or several to run them as separate artifacts.");
        return;
      }
      if (selectedFrameworks.length > 1) {
        const result = await api.runThinkingPanel({
          projectId,
          prompt: prompt.trim(),
          methodIds: selectedFrameworks.slice(0, 6),
          sourceIds: sourceIds.length > 0 ? sourceIds : undefined,
          egress: await resolveEgress?.("Run thinking panel")
        });
        const members = Array.isArray(result.members) ? result.members as PanelMemberView[] : [];
        setPanel({
          shape: String(result.shape ?? ""),
          status: String(result.status ?? ""),
          note: typeof result.note === "string" ? result.note : undefined,
          members,
          adjudication: result.adjudication && typeof result.adjudication === "object"
            ? result.adjudication as PanelView["adjudication"]
            : undefined
        });
        setReport(null);
        onNotice?.("Each method is its own artifact. Adjudication stays unresolved.");
        return;
      }
      setPanel(null);
      const result = await api.runInsightSynthesis({
        projectId,
        prompt: prompt.trim(),
        mode,
        frameworkIds: selectedFrameworks,
        sourceIds: sourceIds.length > 0 ? sourceIds : undefined,
        egress: await resolveEgress?.("Run insight synthesis"),
        crossProjectIds: crossProjectIds.length > 0 ? crossProjectIds : undefined
      });
      setReport(result.report);
      onNotice?.("Insight synthesis complete");
      const hist = await api.listInsightHistory(projectId);
      setHistory(hist.history);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Insight synthesis failed");
    } finally {
      setBusy(false);
    }
  }

  async function runBreakthroughMode() {
    if (!prompt.trim()) return;
    if (sourceCount < 2) {
      onError?.("Breakthrough Mode needs at least 2 sources across domains.");
      return;
    }
    setBreakthroughBusy(true);
    setReport(null);
    setPanel(null);
    try {
      const result = await api.runBreakthroughMode({
        projectId,
        prompt: prompt.trim(),
        sourceIds: sourceIds.length > 0 ? sourceIds : undefined,
        crossProjectIds: crossProjectIds.length > 0 ? crossProjectIds : undefined,
        materializeGraph: true,
        egress: await resolveEgress?.("Run Breakthrough Mode (topology + creative + adversarial)")
      });
      setBreakthrough(result.report);
      onNotice?.(
        `Breakthrough Mode complete · ${result.report.topologySummary.gapCount} gaps · MethodRun ${result.methodRun.id.slice(0, 16)}…`
      );
      const hist = await api.listInsightHistory(projectId);
      setHistory(hist.history);
      const runs = await api.listMethodRuns(projectId);
      setMethodRuns(runs.runs);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Breakthrough Mode failed");
    } finally {
      setBreakthroughBusy(false);
    }
  }

  return (
    <div className="insight-surface flex flex-col h-full">
      <div className="surface-toolbar">
        <div>
          <div className="eyebrow">Insight Lab</div>
          <h1>Breakthrough Workbench</h1>
          <p>
            Generate cross-domain research candidates, expose how they were produced, and make the next falsification step explicit.
            Grounding is visible; no candidate is presented as a verified discovery.
          </p>
        </div>
      </div>

      {sourceCount < 2 && (
        <div className="getting-started-banner">
          <BookOpen size={20} />
          <div>
            <strong>Feed the Insight Lab</strong>
            <p>
              Ingest sources from <em>different domains</em> — obscure papers, preprints, niche theory, technical docs.
              {" "}
              {onGoToSearch && (
                <button type="button" className="link-button" onClick={onGoToSearch}>Open Search</button>
              )}
              {" "}and use Academic + Obscure presets.
            </p>
          </div>
        </div>
      )}

      <div className="insight-layout">
        <aside className="insight-controls">
          <section className="rail-section">
            <div className="section-title"><Target size={16} /><span>Research question</span></div>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                  event.preventDefault();
                  void runBreakthroughMode();
                }
              }}
              placeholder="What breakthrough connection might exist between…?"
              rows={4}
              aria-label="Insight research prompt"
            />
            <p className="chat-hint">Ctrl/⌘ + Enter runs the proof-carrying protocol.</p>
          </section>

          <section className="rail-section">
            <div className="section-title"><Zap size={16} /><span>Custom synthesis mode</span></div>
            {(["standard", "serendipity", "breakthrough"] as InsightMode[]).map((item) => (
              <label key={item} className={`mode-card ${mode === item ? "active" : ""}`}>
                <input type="radio" name="insight-mode" checked={mode === item} onChange={() => setMode(item)} />
                <div>
                  <strong>{item.charAt(0).toUpperCase() + item.slice(1)}</strong>
                  <p>{MODE_HELP[item]}</p>
                </div>
              </label>
            ))}
          </section>

          <section className="rail-section">
            <div className="section-title"><Brain size={16} /><span>Thinking frameworks</span></div>
            <p className="chat-hint">Select up to 6 lenses. They stack — each adds a reasoning discipline.</p>
            {[...groupedFrameworks.entries()].map(([category, items]) => (
              <div key={category} className="framework-group">
                <h4>{CATEGORY_LABELS[category] || category}</h4>
                {items.map((framework) => (
                  <label key={framework.id} className={`framework-chip ${selectedFrameworks.includes(framework.id) ? "active" : ""}`}>
                    <input
                      type="checkbox"
                      checked={selectedFrameworks.includes(framework.id)}
                      onChange={() => toggleFramework(framework.id)}
                    />
                    <span title={framework.description}>{framework.name}</span>
                  </label>
                ))}
              </div>
            ))}
          </section>

          {projects.filter((project) => project.id !== projectId).length > 0 && (
            <section className="rail-section">
              <div className="section-title"><Layers size={16} /><span>Cross-project corpus</span></div>
              <p className="chat-hint">Pull evidence from up to 3 other projects for cross-domain breakthroughs.</p>
              {projects.filter((project) => project.id !== projectId).map((project) => (
                <label key={project.id} className={`framework-chip ${crossProjectIds.includes(project.id) ? "active" : ""}`}>
                  <input
                    type="checkbox"
                    checked={crossProjectIds.includes(project.id)}
                    onChange={() => toggleCrossProject(project.id)}
                  />
                  <span>{project.name}</span>
                </label>
              ))}
            </section>
          )}

          <button
            type="button"
            className="primary-button insight-run"
            onClick={() => void runBreakthroughMode()}
            disabled={breakthroughBusy || busy || !prompt.trim() || sourceCount < 2}
          >
            <Sparkles size={18} />
            {breakthroughBusy ? "Running proof-carrying protocol…" : "Run proof-carrying breakthrough"}
          </button>
          <p className="chat-hint">
            Fixed pathway: topology gaps → serendipity → analogy → breakthrough lens → red team → steel man. Produces a reproducible MethodRun receipt.
          </p>

          <button
            type="button"
            className="secondary-button insight-run"
            onClick={() => void runSynthesis()}
            disabled={busy || breakthroughBusy || !prompt.trim()}
          >
            <Zap size={18} />
            {busy ? "Synthesizing…" : "Custom framework synthesis"}
          </button>

          {methodRuns.length > 0 && (
            <details className="rail-section method-run-history">
              <summary><GitBranch size={16} /><span>Proof receipts ({methodRuns.length})</span></summary>
              <div className="compact-list">
                {methodRuns.slice(0, 5).map((run) => {
                  const envelope = run.outputs.epistemicEnvelope;
                  const score = typeof run.outputs.groundingScore === "number"
                    ? Math.round(run.outputs.groundingScore * 100)
                    : null;
                  return (
                    <article key={run.id} className="method-run-chip">
                      <div>
                        <code>{run.id.slice(0, 18)}…</code>
                        {envelope && <span className={`verification-rung verification-rung-${envelope.primaryRung.toLowerCase()}`}>{envelope.primaryRung}</span>}
                      </div>
                      <small>
                        {run.methods.length} methods · {run.passageIds.length} passages
                        {score !== null ? ` · ${score}% grounded` : ""}
                      </small>
                      <time dateTime={run.createdAt}>{new Date(run.createdAt).toLocaleString()}</time>
                      <div className="method-run-audit-actions">
                        <button type="button" disabled={methodAuditBusy === run.id} onClick={() => {
                          setMethodAuditBusy(run.id);
                          void api.replayMethodRun(projectId, run.id)
                            .then((result) => {
                              setMethodAudit(result);
                              onNotice?.(`Replay ${String(result.status || "complete")}`);
                            })
                            .catch((caught) => onError?.(caught instanceof Error ? caught.message : String(caught)))
                            .finally(() => setMethodAuditBusy(null));
                        }}>Replay</button>
                        {run.methods.length === 1 && run.methods[0] === "meta_analysis" && (
                          <button type="button" disabled={methodAuditBusy === run.id} onClick={() => {
                            setMethodAuditBusy(run.id);
                            void api.ablateMethodRun(projectId, run.id, {
                              componentIds: [run.methods[0]],
                              metrics: [{ id: "primary-output", path: ["pooledEffect"], min: -100, max: 100, direction: "higher_is_better" }],
                              budget: { maxExecutions: 2 }
                            }).then((result) => {
                              setMethodAudit(result);
                              onNotice?.(`Ablation ${String(result.status || "complete")}`);
                            }).catch((caught) => onError?.(caught instanceof Error ? caught.message : String(caught)))
                              .finally(() => setMethodAuditBusy(null));
                          }}>Ablate</button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              {methodAudit && <pre className="integrity-result">{JSON.stringify(methodAudit, null, 2)}</pre>}
            </details>
          )}

          <ResearchIntegrityLab projectId={projectId} onError={onError} onNotice={onNotice} />

          {history.length > 0 && (
            <section className="rail-section">
              <div className="section-title"><GitBranch size={16} /><span>Recent runs</span></div>
              <div className="compact-list">
                {history.slice(0, 5).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="history-chip mini"
                    onClick={() => void loadReport(item.id)}
                  >
                    <span>{item.prompt.slice(0, 60)}{item.prompt.length > 60 ? "…" : ""}</span>
                    <small>{item.mode} · {Math.round(item.groundingScore * 100)}%</small>
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>

        <main className="insight-results">
          {panel && !displayReport && (
            <section className="insight-panel-artifacts" aria-label="Thinking panel">
              <div className="insight-meta">
                <span className="mode-chip">panel · {panel.shape}</span>
                <span>{panel.status}</span>
                <span>adjudication {panel.adjudication?.status ?? "unresolved"} · verification {panel.adjudication?.verification ?? "not_run"}</span>
              </div>
              {panel.note && <p className="chat-hint">{panel.note}</p>}
              {panel.members.map((member) => (
                <article key={member.methodId} className="insight-card">
                  <h3>{member.name || member.methodId} · {member.status}</h3>
                  <MarkdownLite content={member.markdown || "_This angle did not produce a section._"} />
                </article>
              ))}
            </section>
          )}
          {!displayReport && !panel ? (
            <div className="insight-empty">
              <Lightbulb size={56} />
              <h2>A proof-carrying research loop starts here</h2>
              <p>
                The Insight Lab deliberately pulls passages from <strong>different sources</strong> and applies
                multiple reasoning frameworks to surface candidates worth testing—not answers to trust on sight.
              </p>
              <ul>
                <li><strong>Proof-carrying protocol</strong> — topology gaps → creative pack → adversarial pack with MethodRun provenance</li>
                <li><strong>Serendipity</strong> — distant semantic neighbors, not just keyword matches</li>
                <li><strong>Thinking frameworks</strong> — dialectical, systems, inversion, red team, analogical fusion…</li>
                <li><strong>Verification envelope</strong> — evidence, falsification debt, rung, and independent-review status stay visible</li>
              </ul>
            </div>
          ) : displayReport ? (
            <>
              <div className="insight-meta">
                <span className="mode-chip">{breakthrough ? "research candidate" : displayReport.mode}</span>
                <span>{displayReport.passages.length} diverse passages</span>
                {breakthrough && (
                  <span>
                    {breakthrough.topologySummary.gapCount} gaps · {breakthrough.topologySummary.communityCount} communities
                  </span>
                )}
                <div className="insight-actions">
                  <button type="button" className="icon-text-button" onClick={() => void materializeToGraph()} disabled={materializeBusy}>
                    <GitBranch size={16} />
                    {materializeBusy ? "Materializing…" : "Materialize to graph"}
                  </button>
                  <button type="button" className="icon-text-button" onClick={() => void exportArtifact()} disabled={exportBusy}>
                    <FileOutput size={16} />
                    {exportBusy ? "Saving…" : breakthrough ? "Save verification dossier" : "Export artifact"}
                  </button>
                  {onGoToCanvas && (
                    <button type="button" className="icon-text-button" onClick={() => onGoToCanvas(displayReport.id)}>
                      <GitBranch size={16} />
                      Serendipity graph
                    </button>
                  )}
                </div>
              </div>

              {breakthrough && breakthrough.epistemicObjectId && (
                <div className="claim-chip-row" aria-label="Minted Claim">
                  <span className="mode-chip">Claim</span>
                  <span className="muted">Epistemic Object {breakthrough.epistemicObjectId.slice(0, 18)}… · rung {breakthrough.epistemicEnvelope.primaryRung}</span>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void api.getEpistemicAblation(breakthrough.epistemicObjectId!)
                        .then((ablation) => onNotice?.(`Ablation: ${ablation.methods.map((method) => method.id).join(", ") || "none"}`))
                        .catch((caught) => onError?.(caught instanceof Error ? caught.message : String(caught)));
                    }}
                  >
                    View ablation
                  </button>
                </div>
              )}
              {breakthrough && <EpistemicEnvelope envelope={breakthrough.epistemicEnvelope} />}

              <GroundingPanel
                score={displayReport.groundingScore}
                totalCitations={displayReport.groundingDetails?.totalCitations}
                invalidCitations={displayReport.groundingDetails?.invalidCitations}
                unsupportedClaims={displayReport.groundingDetails?.unsupportedClaims}
                warnings={displayReport.groundingWarnings}
                passageCount={displayReport.passages.length}
              />

              {breakthrough && breakthrough.structuralTargets.length > 0 && (
                <section className="insight-cards">
                  <h3>Structural targets (topology)</h3>
                  <ul className="bridge-list">
                    {breakthrough.structuralTargets.map((target, index) => (
                      <li key={index} className="bridge-item">
                        <strong>{target.labelA}</strong> ↔ <strong>{target.labelB}</strong>
                        <small> score {target.bridgeScore.toFixed(3)} · {target.rationale}</small>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {breakthrough && breakthrough.methodProvenance.length > 0 && (
                <section className="insight-cards">
                  <h3>Method provenance</h3>
                  <ul className="bridge-list">
                    {breakthrough.methodProvenance.map((entry) => (
                      <li key={`${entry.methodId}-${entry.role}`}>
                        <span className="novelty-tag">{entry.role}</span> {entry.methodId}
                        {entry.insightReportId ? ` · ${entry.insightReportId}` : ""}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {displayReport.hypotheses.length > 0 && (
                <section className="insight-cards">
                  <h3>Breakthrough hypotheses</h3>
                  <div className="hypothesis-grid">
                    {displayReport.hypotheses.map((hypothesis, index) => {
                      const assessment = breakthrough?.epistemicEnvelope.hypothesisAssessments[index];
                      return (
                        <article key={index} className={`hypothesis-card novelty-${hypothesis.novelty}`}>
                          <div className="hypothesis-card-header">
                            <span className="novelty-tag">{hypothesis.novelty}</span>
                            {assessment && (
                              <span className={`verification-rung verification-rung-${assessment.rung.toLowerCase()}`}>
                                {assessment.rung} · {assessment.status}
                              </span>
                            )}
                          </div>
                          <p>{hypothesis.statement}</p>
                          {hypothesis.falsificationTest ? (
                            <small className="hypothesis-falsifier"><strong>Falsify:</strong> {hypothesis.falsificationTest}</small>
                          ) : assessment ? (
                            <small className="hypothesis-falsifier missing"><strong>Debt:</strong> No falsification test extracted.</small>
                          ) : null}
                          {assessment && <small className="hypothesis-assessment">{assessment.rationale}</small>}
                          {hypothesis.supportingRefs.length > 0 && (
                            <span className="ref-tags">{hypothesis.supportingRefs.join(", ")}</span>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {breakthrough && (breakthrough.survivingClaims.length > 0 || breakthrough.falsification.length > 0) && (
                <section className="insight-cards verification-queue">
                  <div className="verification-queue-header">
                    <div>
                      <span className="eyebrow">Next research move</span>
                      <h3>Verification queue</h3>
                    </div>
                    <span className="verification-pending-chip">Independent check pending</span>
                  </div>
                  <div className="verification-queue-grid">
                    <article>
                      <h4>Claims surviving the internal stress test</h4>
                      {breakthrough.survivingClaims.length > 0 ? (
                        <ol>{breakthrough.survivingClaims.map((claim) => <li key={claim}>{claim}</li>)}</ol>
                      ) : <p className="muted">No surviving claim was extracted.</p>}
                    </article>
                    <article>
                      <h4>Falsification tests to run next</h4>
                      {breakthrough.falsification.length > 0 ? (
                        <ol>{breakthrough.falsification.map((test) => <li key={test}>{test}</li>)}</ol>
                      ) : <p className="muted">No falsifier was extracted; this is blocking verification.</p>}
                    </article>
                  </div>
                </section>
              )}

              {displayReport.connections.length > 0 && (
                <section className="insight-cards">
                  <h3>Cross-domain bridges</h3>
                  <ul className="bridge-list">
                    {displayReport.connections.map((connection, index) => (
                      <li key={index} className={`bridge-item novelty-${connection.novelty}`}>
                        <span className="novelty-tag">{connection.novelty}</span>
                        {connection.bridge}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {displayReport.tensions.length > 0 && (
                <section className="insight-cards">
                  <h3>Tensions & contradictions</h3>
                  <div className="tension-grid">
                    {displayReport.tensions.map((tension, index) => (
                      <div key={index} className="tension-card">
                        <p><strong>A:</strong> {tension.claimA}</p>
                        {tension.claimB && <p><strong>B:</strong> {tension.claimB}</p>}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="insight-synthesis-doc">
                <h3>Full synthesis</h3>
                <MarkdownLite content={displayReport.synthesisMarkdown} />
              </section>

              <section className="insight-evidence">
                <h3>Evidence corpus used (global citation index)</h3>
                <div className="evidence-grid">
                  {displayReport.passages.map((passage, index) => (
                    <article key={passage.passageId} className="evidence-card">
                      <header>
                        <strong>[S{index + 1}] {passage.title}</strong>
                        <span>{passage.reason} · {passage.score.toFixed(2)}</span>
                      </header>
                      <p>{passage.content.slice(0, 220)}…</p>
                    </article>
                  ))}
                </div>
              </section>
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}

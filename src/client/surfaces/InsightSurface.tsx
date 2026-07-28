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
import { api, type InsightReportPayload, type Project } from "../api";
import { MarkdownLite } from "../components/MarkdownLite";
import { GroundingPanel } from "../components/GroundingPanel";

type InsightMode = "standard" | "serendipity" | "breakthrough";

interface Framework {
  id: string;
  name: string;
  category: string;
  description: string;
}

interface InsightReport extends InsightReportPayload {}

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
  breakthrough: "Optimize for field-changing hypotheses — novelty × evidence."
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
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [materializeBusy, setMaterializeBusy] = useState(false);
  const [crossProjectIds, setCrossProjectIds] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ id: string; prompt: string; mode: string; groundingScore: number; createdAt: string }>>([]);

  const sourceCount = snapshot?.sources.length ?? 0;

  useEffect(() => {
    void api.listSynthesisFrameworks()
      .then((res) => setFrameworks(res.frameworks))
      .catch(() => onError?.("Could not load synthesis frameworks"));
    void api.listInsightHistory(projectId)
      .then((res) => setHistory(res.history))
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
    if (!report?.id) return;
    setMaterializeBusy(true);
    try {
      const result = await api.materializeInsightGraph(report.id);
      onNotice?.(`Materialized ${result.materialized.edges} graph edges from insight`);
      onGoToGraph?.();
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : "Graph materialization failed");
    } finally {
      setMaterializeBusy(false);
    }
  }

  async function exportArtifact() {
    if (!report?.id) return;
    setExportBusy(true);
    try {
      await api.exportInsightArtifact(report.id);
      onNotice?.("Exported as Breakthrough Insight Report artifact");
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
    try {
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

  return (
    <div className="insight-surface flex flex-col h-full">
      <div className="surface-toolbar">
        <div>
          <div className="eyebrow">Insight Lab</div>
          <h1>Breakthrough Synthesis</h1>
          <p>
            Cross-domain reasoning engines that combine distant sources, logical frameworks, and adversarial lenses —
            grounded in your evidence, aimed at non-obvious discoveries.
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
              placeholder="What breakthrough connection might exist between…?"
              rows={4}
              aria-label="Insight research prompt"
            />
          </section>

          <section className="rail-section">
            <div className="section-title"><Zap size={16} /><span>Synthesis mode</span></div>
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
            onClick={() => void runSynthesis()}
            disabled={busy || !prompt.trim()}
          >
            <Sparkles size={18} />
            {busy ? "Synthesizing…" : "Generate breakthrough insight"}
          </button>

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
          {!report ? (
            <div className="insight-empty">
              <Lightbulb size={56} />
              <h2>Genius-grade synthesis starts here</h2>
              <p>
                The Insight Lab deliberately pulls passages from <strong>different sources</strong> and applies
                multiple reasoning frameworks to find bridges humans and generic AI miss.
              </p>
              <ul>
                <li><strong>Serendipity</strong> — distant semantic neighbors, not just keyword matches</li>
                <li><strong>Breakthrough</strong> — ranked hypotheses with falsification tests</li>
                <li><strong>14 frameworks</strong> — dialectical, systems, inversion, red team, analogical fusion…</li>
                <li><strong>Grounding panel</strong> — every synthesis shows citation score, invalid refs, and unsupported claims</li>
              </ul>
            </div>
          ) : (
            <>
              <div className="insight-meta">
                <span className="mode-chip">{report.mode}</span>
                <span>{report.passages.length} diverse passages</span>
                <div className="insight-actions">
                  <button type="button" className="icon-text-button" onClick={() => void materializeToGraph()} disabled={materializeBusy}>
                    <GitBranch size={16} />
                    {materializeBusy ? "Materializing…" : "Materialize to graph"}
                  </button>
                  <button type="button" className="icon-text-button" onClick={() => void exportArtifact()} disabled={exportBusy}>
                    <FileOutput size={16} />
                    {exportBusy ? "Exporting…" : "Export artifact"}
                  </button>
                  {onGoToCanvas && (
                    <button type="button" className="icon-text-button" onClick={() => onGoToCanvas(report.id)}>
                      <GitBranch size={16} />
                      Serendipity graph
                    </button>
                  )}
                </div>
              </div>

              <GroundingPanel
                score={report.groundingScore}
                totalCitations={report.groundingDetails?.totalCitations}
                invalidCitations={report.groundingDetails?.invalidCitations}
                unsupportedClaims={report.groundingDetails?.unsupportedClaims}
                warnings={report.groundingWarnings}
                passageCount={report.passages.length}
              />

              {report.hypotheses.length > 0 && (
                <section className="insight-cards">
                  <h3>Breakthrough hypotheses</h3>
                  <div className="hypothesis-grid">
                    {report.hypotheses.map((hypothesis, index) => (
                      <article key={index} className={`hypothesis-card novelty-${hypothesis.novelty}`}>
                        <span className="novelty-tag">{hypothesis.novelty}</span>
                        <p>{hypothesis.statement}</p>
                        {hypothesis.falsificationTest && (
                          <small><strong>Falsify:</strong> {hypothesis.falsificationTest}</small>
                        )}
                        {hypothesis.supportingRefs.length > 0 && (
                          <span className="ref-tags">{hypothesis.supportingRefs.join(", ")}</span>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {report.connections.length > 0 && (
                <section className="insight-cards">
                  <h3>Cross-domain bridges</h3>
                  <ul className="bridge-list">
                    {report.connections.map((connection, index) => (
                      <li key={index} className={`bridge-item novelty-${connection.novelty}`}>
                        <span className="novelty-tag">{connection.novelty}</span>
                        {connection.bridge}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {report.tensions.length > 0 && (
                <section className="insight-cards">
                  <h3>Tensions & contradictions</h3>
                  <div className="tension-grid">
                    {report.tensions.map((tension, index) => (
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
                <MarkdownLite content={report.synthesisMarkdown} />
              </section>

              <section className="insight-evidence">
                <h3>Evidence corpus used</h3>
                <div className="evidence-grid">
                  {report.passages.map((passage, index) => (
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
          )}
        </main>
      </div>
    </div>
  );
}

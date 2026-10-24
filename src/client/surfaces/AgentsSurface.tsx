import { useEffect, useRef, useState } from "react";
import { Bot, Pause, Play, Square } from "lucide-react";
import { api, type AgentRunBundle, type AgentStep } from "../api";
import type { InstrumentReading } from "../../shared/instrument";
import { AutonomyLevel, Project } from "../../shared/types";
import { parseJsonish } from "../utils/appUtils";
import { findAgentRunReportArtifact } from "../utils/agentRunArtifacts";

const autonomyModes: Array<{ id: AutonomyLevel; label: string; detail: string }> = [
  { id: "assistive", label: "Assistive", detail: "User-led calls and edits" },
  { id: "guided", label: "Guided", detail: "Approval gates on major steps" },
  { id: "autonomous", label: "Autonomous", detail: "Runs bounded pipelines" },
  { id: "full", label: "Full", detail: "Requires budget and stop controls" }
];

interface AgentsSurfaceProps {
  project: Project | null;
  runs: AgentRunBundle[];
  artifacts?: Array<{ id: string; title: string; metadataJson?: Record<string, unknown> }>;
  onChanged: () => void | Promise<void>;
  onError: (message: string) => void;
  onOpenOutputs?: (artifactId?: string) => void;
  onOpenInsights?: (topic: string) => void;
  onOpenCanvas?: (insightReportId: string) => void;
  onNotice?: (message: string) => void;
}

export function AgentsSurface({
  project,
  runs,
  artifacts = [],
  onChanged,
  onError,
  onOpenOutputs,
  onOpenInsights,
  onOpenCanvas,
  onNotice
}: AgentsSurfaceProps) {
  const [goal, setGoal] = useState("");
  const [autonomy, setAutonomy] = useState<AutonomyLevel>(project?.autonomyLevel || "guided");
  const [useObscureAcademic, setUseObscureAcademic] = useState(true);
  const [useInsightFrameworks, setUseInsightFrameworks] = useState(true);
  const [workspaceHints, setWorkspaceHints] = useState<string[]>([]);
  const [focusNodes, setFocusNodes] = useState<Array<{ id: string; kind: string; label: string }>>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [completedRun, setCompletedRun] = useState<{ runId: string; goal: string; reportArtifactId?: string } | null>(null);
  const [researchLines, setResearchLines] = useState<Array<{ id: string; title: string; goal: string; status: string; epistemicObjectId?: string | null }>>([]);
  const [lineTitle, setLineTitle] = useState("");
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [lineCompact, setLineCompact] = useState<Record<string, unknown> | null>(null);
  const [todoDraft, setTodoDraft] = useState("");
  const [subscriptionVoice, setSubscriptionVoice] = useState<"grok" | "claude" | "cursor">("grok");
  const [subscriptionQuestion, setSubscriptionQuestion] = useState("");
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [subscriptionReply, setSubscriptionReply] = useState<{ author: string; method: string; body: string } | null>(null);
  const [agentCapNote, setAgentCapNote] = useState("");
  const [instrument, setInstrument] = useState<InstrumentReading | null>(null);
  const [instrumentError, setInstrumentError] = useState("");
  const [lineEvents, setLineEvents] = useState<Array<{ kind: string; message: string; createdAt: string }>>([]);
  const [claimTimeline, setClaimTimeline] = useState<Array<{
    id: string;
    kind: string;
    message: string;
    diff?: Record<string, { before: unknown; after: unknown }>;
    createdAt: string;
  }>>([]);
  const [claimAblation, setClaimAblation] = useState<{
    methods: Array<{ id: string; role: string }>;
    claims: Array<{ text: string; dependsOn: string[]; survivesIfRemoved: Record<string, boolean> }>;
    note: string;
  } | null>(null);
  const closeStreamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!project?.id) return;
    void api.getGraphAgentWorkspace(project.id).then((result) => {
      setWorkspaceHints(result.workspaceHints);
      setFocusNodes(result.focusNodes);
    }).catch(() => {
      setWorkspaceHints([]);
      setFocusNodes([]);
    });
    void api.listResearchLines(project.id)
      .then((result) => setResearchLines(result.lines))
      .catch(() => setResearchLines([]));
    void api.agentCapabilities()
      .then((caps) => setAgentCapNote(`${caps.toolCount} agent tools · cognition ${caps.cognition.activeProviderId} · acquisition ${caps.acquisition.status}`))
      .catch(() => setAgentCapNote(""));
    setInstrument(null);
    setInstrumentError("");
    void api.instrument(project.id)
      .then((reading) => {
        setInstrument(reading);
        setInstrumentError("");
      })
      .catch((caught) => {
        setInstrument(null);
        setInstrumentError(caught instanceof Error ? caught.message : String(caught));
      });
  }, [project?.id, runs.length]);

  useEffect(() => {
    if (!selectedLineId) {
      setLineCompact(null);
      setLineEvents([]);
      setClaimTimeline([]);
      setClaimAblation(null);
      return;
    }
    setClaimTimeline([]);
    setClaimAblation(null);
    void api.getResearchLine(selectedLineId, "compact")
      .then(setLineCompact)
      .catch(() => setLineCompact(null));
    void api.getResearchLine(selectedLineId, "log")
      .then((result) => {
        const events = Array.isArray(result.events) ? result.events as Array<{ kind: string; message: string; createdAt: string }> : [];
        setLineEvents(events);
      })
      .catch(() => setLineEvents([]));
    if (project?.id) sessionStorage.setItem(`activeResearchLine:${project.id}`, selectedLineId);
  }, [selectedLineId, researchLines.length, project?.id]);

  useEffect(() => {
    setGoal("");
  }, [project?.id]);

  useEffect(() => {
    if (project?.autonomyLevel) setAutonomy(project.autonomyLevel);
  }, [project?.autonomyLevel]);

  useEffect(() => {
    return () => closeStreamRef.current?.();
  }, []);

  useEffect(() => {
    if (!activeRunId) {
      closeStreamRef.current?.();
      closeStreamRef.current = null;
      return;
    }
    closeStreamRef.current?.();
    closeStreamRef.current = api.openEventStream(
      api.agentRunStreamUrl(activeRunId),
      {
        run_status: () => void onChanged(),
        node_step: () => void onChanged(),
        run_complete: (data) => {
          const payload = data as { artifactId?: string };
          const run = runs.find((bundle) => bundle.run.id === activeRunId);
          setCompletedRun({
            runId: activeRunId || "",
            goal: run?.run.goal || goal || "Agent run",
            reportArtifactId: payload.artifactId
          });
          setActiveRunId(null);
          void onChanged();
          onNotice?.("Agent pipeline complete — review report in Outputs");
        }
      }
    );
    return () => {
      closeStreamRef.current?.();
      closeStreamRef.current = null;
    };
  }, [activeRunId, onChanged, onNotice, runs, goal]);

  const latestCompletedReport = completedRun?.reportArtifactId
    ? artifacts.find((artifact) => artifact.id === completedRun.reportArtifactId)
    : artifacts.find((artifact) => {
        const meta = artifact.metadataJson || {};
        return meta.agentRunId === completedRun?.runId || meta.reportTier === "agent_pipeline";
      });

  const completedInsightReportId = typeof latestCompletedReport?.metadataJson?.insightReportId === "string"
    ? latestCompletedReport.metadataJson.insightReportId
    : null;

  function findRunArtifact(runId: string, goal?: string) {
    return findAgentRunReportArtifact(artifacts, runId, goal);
  }

  function openRunReport(artifactId?: string) {
    if (!onOpenOutputs) return;
    onOpenOutputs(artifactId);
  }

  async function startRun() {
    if (!project || !goal.trim()) return;
    try {
      const result = await api.createAgentRun({
        projectId: project.id,
        goal,
        autonomyLevel: autonomy,
        budgetJson: {
          maxSteps: 6,
          maxProviderCalls: autonomy === "full" ? 16 : 8,
          requireApprovalForExternalSearch: autonomy !== "full",
          useObscureAcademic,
          frameworkIds: useInsightFrameworks
            ? ["breakthrough_lens", "dialectical", "interdisciplinary_fusion", "serendipity_scan"]
            : []
        }
      });
      setGoal("");
      setActiveRunId(result.run.id);
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function update(runId: string, status: "running" | "paused" | "stopped") {
    try {
      await api.updateAgentRun(runId, status);
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function approve(stepId: string) {
    try {
      await api.approveAgentStep(stepId);
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function createLine() {
    if (!project?.id || !lineTitle.trim()) return;
    try {
      const result = await api.createResearchLine({ projectId: project.id, title: lineTitle.trim(), goal: goal.trim() || undefined });
      setLineTitle("");
      setSelectedLineId(result.line.id);
      const listed = await api.listResearchLines(project.id);
      setResearchLines(listed.lines);
      onNotice?.("Research Line created");
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function askSubscriptionVoice() {
    if (!project?.id || !selectedLineId || !subscriptionQuestion.trim() || subscriptionBusy) return;
    setSubscriptionBusy(true);
    setSubscriptionReply(null);
    try {
      const result = await api.askSubscription({
        projectId: project.id,
        lineId: selectedLineId,
        author: "tim",
        voice: subscriptionVoice,
        question: subscriptionQuestion.trim(),
        approved: true
      });
      setSubscriptionReply({
        author: result.reply.author,
        method: result.reply.method,
        body: result.reply.body
      });
      setSubscriptionQuestion("");
      onNotice?.(result.reply.method === "voice_error"
        ? `${subscriptionVoice} did not answer. The failure is on this line.`
        : `${subscriptionVoice} answered on this line.`);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSubscriptionBusy(false);
    }
  }

  async function addTodo() {
    if (!selectedLineId || !todoDraft.trim()) return;
    try {
      await api.addResearchLineNode(selectedLineId, { kind: "todo", content: todoDraft.trim(), status: "open" });
      setTodoDraft("");
      setLineCompact(await api.getResearchLine(selectedLineId, "compact"));
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  const compactTodos = Array.isArray(lineCompact?.todos) ? lineCompact.todos as Array<{ content: string; status: string }> : [];
  const compactPins = Array.isArray(lineCompact?.pins) ? lineCompact.pins as Array<{ citationLabel: string; anchorHealth: string }> : [];
  const compactGaps = Array.isArray(lineCompact?.gaps) ? lineCompact.gaps as Array<{ content: string }> : [];
  const boundClaim = lineCompact?.claim && typeof lineCompact.claim === "object"
    ? lineCompact.claim as { id: string; displayLabel: string; title: string; rung: string; status: string; thesisText?: string }
    : null;

  return (
    <div className="agents-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Agentic Research Studio</span>
          <h1>Inspectable Pipelines</h1>
          <p>Scout · Structurer · Skeptic · Synthesizer · Explainer · Visualizer</p>
          <p className="chat-hint">
            This screen runs that fixed script. It does not choose tools. An outside agent uses the HTTP catalog and starts with get_instrument.
          </p>
          <p className="chat-hint">Question-only current web checks use a sanitized query. Private passages and learned state stay local; external model use of private text, source ingestion, and durable knowledge updates follow their approval controls. Guided agents propose changes without committing them.</p>
          {agentCapNote && <p className="chat-hint">{agentCapNote}</p>}
        </div>
      </div>

      <section className="research-lines-panel" aria-label="Instrument">
        <div className="section-title"><span>Instrument</span></div>
        {instrumentError && <p className="chat-hint">{instrumentError}</p>}
        {!instrument && !instrumentError && <p className="muted">Reading the project.</p>}
        {instrument && (
          <>
            <p className="chat-hint">{instrument.narration}</p>
            <div className="claim-chip-row">
              <span className="mode-chip">{instrument.move.execution}</span>
              <strong>{instrument.move.label}</strong>
            </div>
            <p>{instrument.move.because}</p>
            <p className="muted">Wrong move if: {instrument.move.undoneIf}</p>
            {instrument.custody.brake && <p className="chat-hint">{instrument.custody.brake}</p>}
            {instrument.focus && (
              <p className="muted">
                {instrument.focus.title} · {instrument.focus.rung}
                {instrument.focus.missing.length ? ` · missing ${instrument.focus.missing.join(", ")}` : ""}
              </p>
            )}
            <ul className="compact-list">
              {instrument.forbidden.map((rule) => <li key={rule} className="muted">{rule}</li>)}
            </ul>
          </>
        )}
      </section>

      <section className="research-lines-panel" aria-label="Research lines">
        <div className="section-title"><Bot size={16} /><span>Research Lines</span></div>
        <p className="chat-hint">Durable working sets for multi-step human+AI research — pins, outline, todos, gaps, glass-box log.</p>
        <div className="toolbar-actions inline-toolbar">
          <input
            type="text"
            value={lineTitle}
            onChange={(event) => setLineTitle(event.target.value)}
            placeholder="New research line title"
          />
          <button type="button" className="primary-button" disabled={!lineTitle.trim() || !project} onClick={() => void createLine()}>
            Create line
          </button>
        </div>
        <div className="compact-list">
          {researchLines.map((line) => (
            <button
              key={line.id}
              type="button"
              className={`mini-item research-line-chip ${selectedLineId === line.id ? "active" : ""}`}
              onClick={() => setSelectedLineId(line.id)}
            >
              <strong>{line.title}</strong>
              <span>{line.status}{line.goal ? ` · ${line.goal.slice(0, 80)}` : ""}</span>
            </button>
          ))}
          {!researchLines.length && <p className="muted">No research lines yet — create one to keep agent work coherent.</p>}
        </div>
        {selectedLineId && (
          <div className="research-line-detail">
            {boundClaim ? (
              <div className="claim-chip-row" aria-label="Bound Claim">
                <span className="mode-chip">{boundClaim.displayLabel}</span>
                <strong>{boundClaim.title}</strong>
                <span className="muted">{boundClaim.rung} · {boundClaim.status}</span>
                {boundClaim.thesisText && <p className="muted">{boundClaim.thesisText.slice(0, 160)}</p>}
                <div className="toolbar-actions inline-toolbar">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void api.getEpistemicTimeline(boundClaim.id)
                        .then((timeline) => {
                          setClaimTimeline(timeline.events);
                          onNotice?.(`Claim timeline · ${timeline.events.length} events`);
                        })
                        .catch((caught) => onError(caught instanceof Error ? caught.message : String(caught)));
                    }}
                  >
                    Timeline
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void api.getEpistemicAblation(boundClaim.id)
                        .then((ablation) => {
                          setClaimAblation(ablation);
                          onNotice?.(ablation.note.slice(0, 80));
                        })
                        .catch((caught) => onError(caught instanceof Error ? caught.message : String(caught)));
                    }}
                  >
                    Ablation
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void api.exportEpistemicObject(boundClaim.id)
                        .then((bundle) => {
                          const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
                          const url = URL.createObjectURL(blob);
                          const anchor = document.createElement("a");
                          anchor.href = url;
                          anchor.download = `${boundClaim.id}.eo.bundle.json`;
                          anchor.click();
                          URL.revokeObjectURL(url);
                          onNotice?.("Claim bundle exported");
                        })
                        .catch((caught) => onError(caught instanceof Error ? caught.message : String(caught)));
                    }}
                  >
                    Export
                  </button>
                </div>
                {claimTimeline.length > 0 && (
                  <div className="claim-timeline" aria-label="Claim timeline">
                    <strong>Claim timeline</strong>
                    {claimTimeline.slice(-8).map((event) => (
                      <p key={event.id} className="muted">
                        <span className="mode-chip">{event.kind}</span> {event.message}
                        {event.diff?.thesisText ? " · thesis changed" : ""}
                      </p>
                    ))}
                  </div>
                )}
                {claimAblation && (
                  <div className="claim-ablation" aria-label="Method ablation">
                    <strong>Ablation</strong>
                    <p className="muted">{claimAblation.note}</p>
                    <p className="muted">Methods: {claimAblation.methods.map((method) => method.id).join(", ") || "none"}</p>
                    {claimAblation.claims.slice(0, 3).map((claim) => (
                      <p key={claim.text} className="muted">
                        {claim.text.slice(0, 100)} · depends on {claim.dependsOn.join(", ") || "—"}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="muted">No Claim bound — run Breakthrough Mode or mint an Epistemic Object for this line.</p>
            )}
            <div className="stats-grid">
              <div className="metric"><small>Pins</small><strong>{compactPins.length}</strong></div>
              <div className="metric"><small>Todos</small><strong>{compactTodos.length}</strong></div>
              <div className="metric"><small>Gaps</small><strong>{compactGaps.length}</strong></div>
            </div>
            {compactPins.slice(0, 4).map((pin, index) => (
              <span key={`${pin.citationLabel}-${index}`} className="mode-chip">{pin.citationLabel} ({pin.anchorHealth})</span>
            ))}
            <div className="toolbar-actions inline-toolbar">
              <input type="text" value={todoDraft} onChange={(event) => setTodoDraft(event.target.value)} placeholder="Add todo to this line" />
              <button type="button" disabled={!todoDraft.trim()} onClick={() => void addTodo()}>Add todo</button>
            </div>
            {compactTodos.slice(0, 5).map((todo, index) => (
              <p key={`${todo.content}-${index}`} className="muted">☐ {todo.content}</p>
            ))}
            <div className="research-line-log" aria-label="Glass-box event log">
              <strong>Glass-box log</strong>
              {lineEvents.slice(0, 12).map((event, index) => (
                <p key={`${event.createdAt}-${index}`} className="muted">
                  <span className="mode-chip">{event.kind}</span> {event.message}
                </p>
              ))}
              {!lineEvents.length && <p className="muted">No events yet — Concierge turns and tool actions will appear here.</p>}
            </div>
            {project?.id && (
              <div className="toolbar-actions inline-toolbar">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    void api.closeStructuralGap({ projectId: project.id, researchLineId: selectedLineId })
                      .then(async () => {
                        setLineCompact(await api.getResearchLine(selectedLineId, "compact"));
                        const log = await api.getResearchLine(selectedLineId, "log");
                        setLineEvents(Array.isArray(log.events) ? log.events as Array<{ kind: string; message: string; createdAt: string }> : []);
                        onNotice?.("Gap-close plan drafted onto this line");
                      })
                      .catch((caught) => onError(caught instanceof Error ? caught.message : String(caught)));
                  }}
                >
                  Close top graph gap
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    void api.memoryExport(project.id, 40)
                      .then((result) => onNotice?.(`Memory export: ${result.count} entries (${result.contract})`))
                      .catch((caught) => onError(caught instanceof Error ? caught.message : String(caught)));
                  }}
                >
                  Export MemoryLog-shaped
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="research-lines-panel" aria-label="Subscription voices">
        <div className="section-title"><span>Subscription voices</span></div>
        <p className="chat-hint">
          One question on the selected research line. The click is the approval. Grok, Claude, and Cursor use the logged-in subscription on this machine, with tools off. This does not spend API credits. A logged-out seat is stored as a failed turn.
        </p>
        {!selectedLineId && <p className="muted">Select a research line first. The line is the topic.</p>}
        {selectedLineId && (
          <>
            <label className="chat-hint" htmlFor="subscription-voice">Voice</label>
            <select
              id="subscription-voice"
              value={subscriptionVoice}
              onChange={(event) => setSubscriptionVoice(event.target.value as "grok" | "claude" | "cursor")}
              disabled={subscriptionBusy}
            >
              <option value="grok">Grok</option>
              <option value="claude">Claude</option>
              <option value="cursor">Cursor</option>
            </select>
            <textarea
              value={subscriptionQuestion}
              onChange={(event) => setSubscriptionQuestion(event.target.value)}
              placeholder="Ask this line, tools off"
              rows={3}
              maxLength={4000}
              disabled={subscriptionBusy}
            />
            <button
              type="button"
              className="primary-button"
              disabled={!subscriptionQuestion.trim() || subscriptionBusy || !project}
              onClick={() => void askSubscriptionVoice()}
            >
              {subscriptionBusy ? "Waiting for the voice" : "Ask subscription"}
            </button>
            {subscriptionReply && (
              <div className="research-line-log" aria-live="polite">
                <strong>{subscriptionReply.author} · {subscriptionReply.method}</strong>
                <p className="subscription-reply">{subscriptionReply.body}</p>
              </div>
            )}
          </>
        )}
      </section>

      <div className="agent-composer">
        <textarea value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="Research goal" rows={4} />
        <div className="mode-row">
          {autonomyModes.map((mode) => (
            <button key={mode.id} className={autonomy === mode.id ? "active" : ""} onClick={() => setAutonomy(mode.id)}>
              <strong>{mode.label}</strong>
              <span>{mode.detail}</span>
            </button>
          ))}
        </div>
        <div className="agent-options">
          <label className="filter-check">
            <input type="checkbox" checked={useObscureAcademic} onChange={(e) => setUseObscureAcademic(e.target.checked)} />
            Scout obscure academic indexes
          </label>
          <label className="filter-check">
            <input type="checkbox" checked={useInsightFrameworks} onChange={(e) => setUseInsightFrameworks(e.target.checked)} />
            Synthesizer uses Insight Lab frameworks
          </label>
        </div>
        <button className="primary-button" onClick={() => void startRun()}><Play size={16} /> Start Run</button>
      </div>

      {completedRun && (
        <section className="auto-research-complete-banner" role="status">
          <div>
            <strong>Agent pipeline complete</strong>
            <p>{completedRun.goal}{latestCompletedReport ? ` · Report: ${latestCompletedReport.title}` : ""}</p>
          </div>
          <div className="insight-actions">
            {onOpenOutputs && (
              <button
                type="button"
                className="primary-button small"
                onClick={() => openRunReport(latestCompletedReport?.id || completedRun.reportArtifactId)}
              >
                View report in Outputs
              </button>
            )}
            {onOpenInsights && (
              <button type="button" className="secondary-button small" onClick={() => onOpenInsights(completedRun.goal)}>
                Open Insight Lab
              </button>
            )}
            {onOpenCanvas && completedInsightReportId && (
              <button type="button" className="secondary-button small" onClick={() => onOpenCanvas(completedInsightReportId)}>
                View serendipity on Canvas
              </button>
            )}
            <button type="button" className="icon-text-button" onClick={() => setCompletedRun(null)}>Dismiss</button>
          </div>
        </section>
      )}

      <section className="agent-graph-workspace">
        <div className="section-title"><Bot size={16} /><span>Graph focus hints</span></div>
        {workspaceHints.length > 0 && (
          <ul className="intel-list">
            {workspaceHints.map((hint) => <li key={hint}>{hint}</li>)}
          </ul>
        )}
        {focusNodes.length > 0 && (
          <div className="focus-node-chips">
            {focusNodes.map((node) => (
              <span key={node.id} className="mode-chip">{node.kind}: {node.label.slice(0, 40)}</span>
            ))}
          </div>
        )}
        {!workspaceHints.length && !focusNodes.length && (
          <p className="chat-hint">Run synthesis or materialize insights to graph — agents will suggest focus nodes here.</p>
        )}
      </section>

      <div className="run-list">
        {runs.filter((bundle) => {
          const budget = parseJsonish((bundle.run as { budgetJson?: Record<string, unknown>; budget_json?: string }).budgetJson
            || (bundle.run as { budget_json?: string }).budget_json);
          return budget?.mode !== "auto_research";
        }).map((bundle) => {
          const run = normalizeRun(bundle);
          const runArtifact = findRunArtifact(run.id, run.goal);
          return (
            <article key={run.id} className="run-item">
              <div className="run-header">
                <div>
                  <strong>{run.goal}</strong>
                  <span>{run.autonomyLevel} · {run.status}</span>
                </div>
                <div className="selection-actions">
                  {(run.status === "completed" || run.status === "stopped") && onOpenOutputs && runArtifact && (
                    <button type="button" className="secondary-button small" onClick={() => openRunReport(runArtifact.id)}>
                      Open report
                    </button>
                  )}
                  <button onClick={() => void update(run.id, "paused")}><Pause size={14} /> Pause</button>
                  <button onClick={() => void update(run.id, "stopped")}><Square size={14} /> Stop</button>
                </div>
              </div>
              <div className="step-grid">
                {bundle.steps.map((step: AgentStep) => {
                  const parsed = normalizeStep(step);
                  return (
                    <div key={parsed.id} className={`step-card ${parsed.status}`}>
                      <strong>{parsed.role}</strong>
                      <span>{parsed.status}</span>
                      <p>{String(parsed.output.summary || parsed.output.nextAction || "Trace pending")}</p>
                      {parsed.status === "waiting_approval" && (
                        <button className="primary-button mini" onClick={() => void approve(parsed.id)}>Approve</button>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function normalizeRun(bundle: AgentRunBundle) {
  const run = bundle.run as {
    id: string;
    goal: string;
    status: string;
    autonomyLevel?: AutonomyLevel;
    autonomy_level?: AutonomyLevel;
  };
  return {
    id: run.id,
    goal: run.goal,
    status: run.status,
    autonomyLevel: run.autonomyLevel || run.autonomy_level || "guided"
  };
}

function normalizeStep(step: AgentStep | { id: string; role: string; status: string; outputJson?: Record<string, unknown>; output_json?: string }) {
  const raw = step as any;
  return {
    id: raw.id,
    role: raw.role,
    status: raw.status,
    output: raw.outputJson || parseJsonish(raw.output_json)
  };
}

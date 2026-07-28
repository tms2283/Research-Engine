import { useEffect, useRef, useState } from "react";
import { Bot, Pause, Play, Square } from "lucide-react";
import { api, type AgentRunBundle, type AgentStep } from "../api";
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
  }, [project?.id, runs.length]);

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

  return (
    <div className="agents-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Agentic Research Studio</span>
          <h1>Inspectable Pipelines</h1>
          <p>Scout · Structurer · Skeptic · Synthesizer · Explainer · Visualizer</p>
        </div>
      </div>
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

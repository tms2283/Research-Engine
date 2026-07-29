import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bot, GripVertical, Loader2, Play } from "lucide-react";
import {
  api,
  type AgentRunBundle,
  type AutoResearchCoverageDetailPayload,
  type AutoResearchOutlinePayload
} from "../api";
import { AutonomyLevel, Project } from "../../shared/types";
import { parseJsonish } from "../utils/appUtils";

const autonomyModes: Array<{ id: AutonomyLevel; label: string; detail: string }> = [
  { id: "assistive", label: "Assistive", detail: "User-led calls and edits" },
  { id: "guided", label: "Guided", detail: "Approval gates on gap-fill steps" },
  { id: "autonomous", label: "Autonomous", detail: "Runs bounded outline pipeline" },
  { id: "full", label: "Full", detail: "No approval gates" }
];

function excludeStorageKey(projectId: string, topic: string) {
  return `autoResearch.excludes.${projectId}.${topic.trim().toLowerCase()}`;
}

interface AutoResearchSurfaceProps {
  project: Project | null;
  runs: AgentRunBundle[];
  artifacts?: Array<{ id: string; title: string; metadataJson?: Record<string, unknown> }>;
  onChanged: () => void | Promise<void>;
  onError: (message: string) => void;
  onOpenOutputs?: () => void;
  onOpenEvidence?: () => void;
  onOpenInsights?: (topic: string) => void;
  onOpenCanvas?: (insightReportId: string) => void;
}

export function AutoResearchSurface({ project, runs, artifacts = [], onChanged, onError, onOpenOutputs, onOpenEvidence, onOpenInsights, onOpenCanvas }: AutoResearchSurfaceProps) {
  const [topic, setTopic] = useState("");
  const [preset, setPreset] = useState<"quick" | "medium" | "full">("medium");
  const [smartMode, setSmartMode] = useState(true);
  const [autonomy, setAutonomy] = useState<AutonomyLevel>(project?.autonomyLevel || "autonomous");
  const [outline, setOutline] = useState<AutoResearchOutlinePayload | null>(null);
  const [coverage, setCoverage] = useState<Record<string, number>>({});
  const [coverageDetails, setCoverageDetails] = useState<Record<string, AutoResearchCoverageDetailPayload>>({});
  const [selectedNodes, setSelectedNodes] = useState<Record<string, boolean>>({});
  const [nodeNotes, setNodeNotes] = useState<Record<string, string>>({});
  const [nodeOrder, setNodeOrder] = useState<string[]>([]);
  const [customNode, setCustomNode] = useState("");
  const [customNodes, setCustomNodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [streamingNodes, setStreamingNodes] = useState<Record<string, number>>({});
  const [runStepEvents, setRunStepEvents] = useState<Array<{ nodeId: string; label: string; action: string; summary: string }>>([]);
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [completedRun, setCompletedRun] = useState<{ runId: string; topic: string; reportArtifactId?: string } | null>(null);
  const closeStreamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (project?.autonomyLevel) setAutonomy(project.autonomyLevel);
  }, [project?.autonomyLevel]);

  useEffect(() => {
    const prefill = sessionStorage.getItem("autoResearchPrefillTopic");
    if (!prefill) return;
    sessionStorage.removeItem("autoResearchPrefillTopic");
    setTopic(prefill);
  }, [project?.id]);

  useEffect(() => {
    if (!project?.id || !topic.trim()) return;
    try {
      const raw = localStorage.getItem(excludeStorageKey(project.id, topic));
      if (!raw) return;
      const excluded = JSON.parse(raw) as string[];
      if (!Array.isArray(excluded) || !outline) return;
      setSelectedNodes(Object.fromEntries(outline.nodes.map((node) => [node.id, !excluded.includes(node.id)])));
    } catch {
      // ignore corrupt storage
    }
  }, [project?.id, topic, outline?.nodes.length]);

  const orderedNodes = useMemo(() => {
    if (!outline) return [];
    if (!nodeOrder.length) return outline.nodes;
    const byId = new Map(outline.nodes.map((node) => [node.id, node]));
    const ordered = nodeOrder.map((id) => byId.get(id)).filter(Boolean) as AutoResearchOutlinePayload["nodes"];
    for (const node of outline.nodes) {
      if (!ordered.some((item) => item.id === node.id)) ordered.push(node);
    }
    return ordered;
  }, [outline, nodeOrder]);

  const autoRuns = useMemo(
    () => runs.filter((bundle) => {
      const budget = parseJsonish((bundle.run as { budgetJson?: Record<string, unknown>; budget_json?: string }).budgetJson
        || (bundle.run as { budget_json?: string }).budget_json);
      return budget?.mode === "auto_research";
    }),
    [runs]
  );

  useEffect(() => {
    return () => {
      closeStreamRef.current?.();
    };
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
        node_start: (data) => {
          const payload = data as { nodeId?: string; label?: string };
          if (!payload.nodeId) return;
          setRunStepEvents((current) => [...current, {
            nodeId: payload.nodeId!,
            label: payload.label || payload.nodeId!,
            action: "running",
            summary: "Processing…"
          }]);
        },
        node_step: (data) => {
          const payload = data as { nodeId?: string; label?: string; action?: string; summary?: string; output?: { label?: string; action?: string; summary?: string } };
          const nodeId = payload.nodeId || "";
          const label = payload.label || payload.output?.label || nodeId;
          const action = payload.action || payload.output?.action || "step";
          const summary = payload.summary || payload.output?.summary || "";
          setRunStepEvents((current) => {
            const without = current.filter((item) => item.nodeId !== nodeId);
            return [...without, { nodeId, label, action, summary }];
          });
          void onChanged();
        },
        run_complete: () => {
          const finishedTopic = topic.trim() || outline?.topic || "Auto Research";
          const reportArtifact = artifacts.find((artifact) => {
            const meta = artifact.metadataJson || {};
            return meta.autoResearchRunId === activeRunId || artifact.title.toLowerCase().includes("auto research");
          });
          setCompletedRun({
            runId: activeRunId || "",
            topic: finishedTopic,
            reportArtifactId: reportArtifact?.id
          });
          setActiveRunId(null);
          void onChanged();
        }
      }
    );
    return () => {
      closeStreamRef.current?.();
      closeStreamRef.current = null;
    };
  }, [activeRunId, onChanged, topic, outline?.topic, artifacts]);

  const latestCompletedReport = useMemo(() => {
    if (completedRun?.reportArtifactId) {
      return artifacts.find((artifact) => artifact.id === completedRun.reportArtifactId);
    }
    return artifacts.find((artifact) => {
      const meta = artifact.metadataJson || {};
      return meta.reportTier === "goat" || String(artifact.title).toLowerCase().includes("auto research");
    });
  }, [artifacts, completedRun]);

  const completedInsightReportId = useMemo(() => {
    const meta = latestCompletedReport?.metadataJson || {};
    return typeof meta.insightReportId === "string" ? meta.insightReportId : null;
  }, [latestCompletedReport]);

  async function generateOutline() {
    if (!project || !topic.trim()) return;
    setBusy(true);
    setStreamingNodes({});
    setOutline(null);
    setCoverage({});
    setCoverageDetails({});

    const applyComplete = (result: {
      outline: AutoResearchOutlinePayload;
      coverage: Record<string, number>;
      coverageDetails?: Record<string, AutoResearchCoverageDetailPayload>;
    }) => {
      setOutline(result.outline);
      setCoverage(result.coverage);
      setCoverageDetails(result.coverageDetails || {});
      const excludedRaw = localStorage.getItem(excludeStorageKey(project.id, topic));
      const excluded = excludedRaw ? (JSON.parse(excludedRaw) as string[]) : [];
      setSelectedNodes(Object.fromEntries(result.outline.nodes.map((node) => [node.id, !excluded.includes(node.id)])));
      setNodeOrder(result.outline.nodes.map((node) => node.id));
      setNodeNotes({});
    };

    try {
      if (typeof EventSource !== "undefined") {
        await new Promise<void>((resolve, reject) => {
          let partialOutline: AutoResearchOutlinePayload | null = null;
          const partialCoverage: Record<string, number> = {};
          const partialDetails: Record<string, AutoResearchCoverageDetailPayload> = {};
          const close = api.openEventStream(
            api.autoResearchOutlineStreamUrl({
              projectId: project.id,
              topic: topic.trim(),
              preset,
              smartMode
            }),
            {
              outline_start: (data) => {
                const payload = data as { topic?: string; preset?: string; nodeCount?: number };
                partialOutline = {
                  topic: payload.topic || topic.trim(),
                  preset: (payload.preset as AutoResearchOutlinePayload["preset"]) || preset,
                  generatedAt: new Date().toISOString(),
                  nodes: []
                };
                setOutline(partialOutline);
              },
              outline_node: (data) => {
                const payload = data as {
                  nodeId: string;
                  node: AutoResearchOutlinePayload["nodes"][number];
                  coverage: number;
                  coverageDetail: AutoResearchCoverageDetailPayload;
                };
                partialCoverage[payload.nodeId] = payload.coverage;
                partialDetails[payload.nodeId] = payload.coverageDetail;
                setStreamingNodes((current) => ({ ...current, [payload.nodeId]: payload.coverage }));
                setCoverage({ ...partialCoverage });
                setCoverageDetails({ ...partialDetails });
                if (partialOutline) {
                  partialOutline = {
                    ...partialOutline,
                    nodes: [...partialOutline.nodes.filter((node) => node.id !== payload.nodeId), payload.node]
                  };
                  setOutline({ ...partialOutline });
                  setNodeOrder(partialOutline.nodes.map((node) => node.id));
                }
              },
              outline_complete: (data) => {
                const payload = data as {
                  outline: AutoResearchOutlinePayload;
                  coverage: Record<string, number>;
                  coverageDetails: Record<string, AutoResearchCoverageDetailPayload>;
                };
                applyComplete(payload);
                close();
                resolve();
              },
              error: (data) => {
                close();
                reject(new Error(String((data as { message?: string }).message || "Outline stream failed")));
              }
            },
            () => {
              reject(new Error("Outline stream connection failed"));
            }
          );
        });
      } else {
        const result = await api.generateAutoResearchOutline({
          projectId: project.id,
          topic: topic.trim(),
          preset,
          smartMode
        });
        applyComplete(result);
      }
    } catch (caught) {
      try {
        const result = await api.generateAutoResearchOutline({
          projectId: project.id,
          topic: topic.trim(),
          preset,
          smartMode
        });
        applyComplete(result);
      } catch (fallbackError) {
        onError(fallbackError instanceof Error ? fallbackError.message : String(fallbackError));
      }
    } finally {
      setBusy(false);
      setStreamingNodes({});
    }
  }

  function persistExcludes(nextSelected: Record<string, boolean>) {
    if (!project || !topic.trim()) return;
    const excluded = Object.entries(nextSelected).filter(([, selected]) => !selected).map(([nodeId]) => nodeId);
    localStorage.setItem(excludeStorageKey(project.id, topic), JSON.stringify(excluded));
  }

  function moveNode(nodeId: string, direction: -1 | 1) {
    const ids = orderedNodes.map((node) => node.id);
    const index = ids.indexOf(nodeId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setNodeOrder(ids);
  }

  function reorderByDrag(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    const ids = orderedNodes.map((node) => node.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, sourceId);
    setNodeOrder(ids);
  }

  async function startRun() {
    if (!project || !topic.trim() || !outline) return;
    const includeNodeIds = orderedNodes.filter((node) => selectedNodes[node.id]).map((node) => node.id);
    const excludeNodeIds = orderedNodes.filter((node) => !selectedNodes[node.id]).map((node) => node.id);
    persistExcludes(selectedNodes);
    setBusy(true);
    setRunStepEvents([]);
    try {
      const result = await api.startAutoResearchRun({
        projectId: project.id,
        topic: topic.trim(),
        preset,
        smartMode,
        autonomyLevel: autonomy,
        includeNodeIds,
        excludeNodeIds,
        customNodes,
        nodeOrder: orderedNodes.map((node) => node.id),
        nodeNotes,
        advanced: {
          depth: preset === "quick" ? 1 : preset === "medium" ? 2 : 4,
          breadth: preset === "quick" ? 3 : preset === "medium" ? 5 : 8,
          includeMedia: true,
          mediaTypes: ["images", "videos", "documents"],
          sourceMode: "mixed",
          specificSites: [],
          informativeStyle: "informative",
          coverageThreshold: 0.7
        }
      });
      setActiveRunId(result.run.run.id);
      await onChanged();
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="agents-surface auto-research-surface">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Auto Research</span>
          <h1>Outline-first topic runs</h1>
          <p>Generate a coverage outline, curate branches, then launch a smart library-aware run.</p>
        </div>
      </div>

      <section className="agent-graph-workspace">
        <div className="section-title"><Bot size={16} /><span>Topic & preset</span></div>
        <div className="agent-options">
          <input value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Topic, e.g. Brown Sugar Flavored Oreos" />
          <label className="filter-check">
            Preset
            <select value={preset} onChange={(event) => setPreset(event.target.value as "quick" | "medium" | "full")}>
              <option value="quick">Quick</option>
              <option value="medium">Medium</option>
              <option value="full">Full</option>
            </select>
          </label>
          <label className="filter-check">
            <input type="checkbox" checked={smartMode} onChange={(event) => setSmartMode(event.target.checked)} />
            Smart coverage mode
          </label>
        </div>
        <div className="mode-row">
          {autonomyModes.map((mode) => (
            <button key={mode.id} className={autonomy === mode.id ? "active" : ""} onClick={() => setAutonomy(mode.id)}>
              <strong>{mode.label}</strong>
              <span>{mode.detail}</span>
            </button>
          ))}
        </div>
        <div className="selection-actions">
          <button className="secondary-button small" onClick={() => void generateOutline()} disabled={busy || !topic.trim()}>
            {busy && !outline ? <Loader2 size={14} className="spin" /> : null}
            Generate Outline
          </button>
          <button className="primary-button small" onClick={() => void startRun()} disabled={!outline || busy}>
            <Play size={14} /> Start Auto Research
          </button>
        </div>
      </section>

      {outline && (
        <section className="agent-graph-workspace">
          <div className="section-title"><span>Outline editor</span></div>
          <p className="chat-hint">Reorder branches (drag handle or arrows), add notes, include/exclude nodes. Excludes persist per topic.</p>
          {busy && Object.keys(streamingNodes).length > 0 && (
            <p className="chat-hint">Streaming coverage… {Object.keys(streamingNodes).length} node(s) scored</p>
          )}
          <ul className="intel-list auto-research-outline-list">
            {orderedNodes.map((node) => {
              const nodeCoverage = coverage[node.id] ?? streamingNodes[node.id] ?? 0;
              const detail = coverageDetails[node.id];
              const isDragging = draggedNodeId === node.id;
              return (
                <li
                  key={node.id}
                  className={`auto-research-node-row${isDragging ? " dragging" : ""}${draggedNodeId && draggedNodeId !== node.id ? " drop-target" : ""}`}
                  draggable
                  onDragStart={() => setDraggedNodeId(node.id)}
                  onDragEnd={() => setDraggedNodeId(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => {
                    if (draggedNodeId) reorderByDrag(draggedNodeId, node.id);
                    setDraggedNodeId(null);
                  }}
                >
                  <div className="auto-research-node-head">
                    <button type="button" className="icon-button drag-handle" aria-label="Drag to reorder" draggable onDragStart={() => setDraggedNodeId(node.id)}>
                      <GripVertical size={14} />
                    </button>
                    <label className="filter-check">
                      <input
                        type="checkbox"
                        checked={!!selectedNodes[node.id]}
                        onChange={(event) => {
                          const next = { ...selectedNodes, [node.id]: event.target.checked };
                          setSelectedNodes(next);
                          persistExcludes(next);
                        }}
                      />
                      <span><strong>{node.label}</strong> ({node.category})</span>
                    </label>
                    <div className="selection-actions">
                      <button className="icon-button" aria-label="Move up" onClick={() => moveNode(node.id, -1)}><ArrowUp size={14} /></button>
                      <button className="icon-button" aria-label="Move down" onClick={() => moveNode(node.id, 1)}><ArrowDown size={14} /></button>
                    </div>
                  </div>
                  <small className="chat-hint">
                    Library coverage: {Math.round(nodeCoverage * 100)}%
                    {detail?.workspaceProjects ? ` · ${detail.workspaceProjects} library project(s)` : ""}
                    {detail?.hits?.length ? ` · ${detail.hits.length} passage hit(s)` : ""}
                  </small>
                  <input
                    className="auto-research-note-input"
                    value={nodeNotes[node.id] || ""}
                    onChange={(event) => setNodeNotes((current) => ({ ...current, [node.id]: event.target.value }))}
                    placeholder="Why include this branch?"
                  />
                </li>
              );
            })}
          </ul>
          <div className="agent-options">
            <input value={customNode} onChange={(event) => setCustomNode(event.target.value)} placeholder="Add custom subtopic" />
            <button
              className="secondary-button small"
              onClick={() => {
                const value = customNode.trim();
                if (!value) return;
                setCustomNodes((current) => [...current, value].slice(0, 30));
                setCustomNode("");
              }}
            >
              Add
            </button>
          </div>
          {customNodes.length > 0 && (
            <div className="focus-node-chips">
              {customNodes.map((node, idx) => <span key={`${node}_${idx}`} className="mode-chip">{node}</span>)}
            </div>
          )}
        </section>
      )}

      {completedRun && (
        <section className="auto-research-complete-banner" role="status">
          <div>
            <strong>Research run complete</strong>
            <p>Topic: {completedRun.topic}{latestCompletedReport ? ` · Report: ${latestCompletedReport.title}` : ""}</p>
          </div>
          <div className="insight-actions">
            {onOpenOutputs && (
              <button type="button" className="primary-button small" onClick={onOpenOutputs}>View report in Outputs</button>
            )}
            {onOpenEvidence && (
              <button type="button" className="secondary-button small" onClick={onOpenEvidence}>Review in Evidence</button>
            )}
            {onOpenInsights && (
              <button type="button" className="secondary-button small" onClick={() => onOpenInsights(completedRun.topic)}>
                Run Insight Lab on findings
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

      {autoRuns.length > 0 && (
        <section className="agent-graph-workspace">
          <div className="section-title"><span>Run progress</span></div>
          {runStepEvents.length > 0 && (
            <div className="step-grid">
              {runStepEvents.map((step) => (
                <div key={step.nodeId} className="step-card completed">
                  <strong>{step.label}</strong>
                  <span>{step.action}</span>
                  <p>{step.summary}</p>
                </div>
              ))}
            </div>
          )}
          {autoRuns.slice(0, 5).map((bundle) => {
            const run = bundle.run;
            const nodeSteps = bundle.steps.filter((step) => step.role.startsWith("auto_node:"));
            return (
              <article key={run.id} className="run-item">
                <div className="run-header">
                  <strong>{run.goal}</strong>
                  <span>{run.status}{activeRunId === run.id ? " · polling" : ""}</span>
                </div>
                <div className="step-grid">
                  {nodeSteps.map((step) => {
                    const output = parseJsonish((step as { outputJson?: Record<string, unknown>; output_json?: string }).outputJson
                      || (step as { output_json?: string }).output_json);
                    return (
                      <div key={step.id} className={`step-card ${step.status}`}>
                        <strong>{String(output.label || step.role.replace("auto_node:", ""))}</strong>
                        <span>{String(output.action || step.status)}</span>
                        <p>{String(output.summary || "Pending")}</p>
                      </div>
                    );
                  })}
                  {!nodeSteps.length && <p className="chat-hint">Run initializing…</p>}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

import { CalendarRange, Database, FileOutput, GitBranch, Quote, Scale, StickyNote, Sparkles } from "lucide-react";
import { api, type SearchResult, type ProjectSnapshot, type SerendipityGraphVisualSpecPayload } from "../api";
import { ArtifactType, CitationRecord, ClaimRecord, EgressControl, SelectionRecord } from "../../shared/types";
import { useApp } from "../contexts/AppContext";
import { useProject } from "../contexts/ProjectContext";
import { useEffect, useMemo, useState } from "react";
import { stripHtml } from "../utils/appUtils";

interface VisualSpec {
  visualType: string;
  label: string;
  description: string;
}

export function CanvasSurface({
  snapshot,
  activeSelection,
  onError,
  onOpenSource
}: {
  snapshot: ProjectSnapshot | null;
  activeSelection: SelectionRecord | null;
  onError: (message: string) => void;
  onOpenSource?: (sourceId: string, passageId?: string) => void;
}) {
  const { activeProjectId } = useProject();
  const { setBusy } = useApp();

  const [canvasMode, setCanvasMode] = useState<"all" | "concepts" | "sources" | "serendipity" | "sankey" | "argument">("all");
  const [definitions, setDefinitions] = useState<VisualSpec[]>([]);
  const [conceptMap, setConceptMap] = useState<any>(null);
  const [coverageMap, setCoverageMap] = useState<any>(null);
  const [claimMatrix, setClaimMatrix] = useState<any>(null);
  const [learningPath, setLearningPath] = useState<any>(null);
  const [sourceComparison, setSourceComparison] = useState<any>(null);
  const [sourceTimeline, setSourceTimeline] = useState<any>(null);
  const [serendipityGraph, setSerendipityGraph] = useState<SerendipityGraphVisualSpecPayload | null>(null);
  const [graphSankey, setGraphSankey] = useState<import("../api").GraphQueryPayload["sankey"] | null>(null);
  const [graphArgument, setGraphArgument] = useState<import("../api").GraphQueryPayload["argumentMap"] | null>(null);

  useEffect(() => {
    async function load() {
      if (!activeProjectId) return;
      setBusy("canvas");
      const hash = window.location.hash;
      const reportFromUrl = hash.includes("reportId=")
        ? decodeURIComponent(hash.split("reportId=")[1]?.split("&")[0] || "")
        : "";
      const reportId = reportFromUrl || sessionStorage.getItem("serendipityReportId") || undefined;
      try {
        const [defs, concepts, coverage, matrix, path, comparison, timeline, serendipity, sankeyGraph, argumentGraph] = await Promise.all([
          api.getVisualSpecDefinitions(),
          api.getConceptMapVisualSpec(activeProjectId),
          api.getSourceCoverageVisualSpec(activeProjectId),
          api.getClaimEvidenceMatrixVisualSpec(activeProjectId),
          api.getLearningPathVisualSpec(activeProjectId),
          api.getSourceComparisonVisualSpec(activeProjectId),
          api.getSourceTimelineVisualSpec(activeProjectId),
          api.getSerendipityGraphVisualSpec(activeProjectId, reportId),
          api.graph(activeProjectId, { viewMode: "sankey_provenance", sync: true, limit: 120 }),
          api.graph(activeProjectId, { viewMode: "argument_map", sync: true, limit: 120 })
        ]);
        setDefinitions(defs.visualSpecs as any);
        setConceptMap(concepts);
        setCoverageMap(coverage);
        setClaimMatrix(matrix);
        setLearningPath(path);
        setSourceComparison(comparison);
        setSourceTimeline(timeline);
        setSerendipityGraph(serendipity);
        setGraphSankey(sankeyGraph.sankey || null);
        setGraphArgument(argumentGraph.argumentMap || null);
        if (reportId) {
          setCanvasMode("serendipity");
          sessionStorage.removeItem("serendipityReportId");
        }
      } catch (caught) {
        onError(caught instanceof Error ? caught.message : String(caught));
      } finally {
        setBusy("");
      }
    }
    void load();
  }, [activeProjectId, onError, setBusy]);

  const conceptNodes = useMemo(() => (conceptMap?.nodes?.filter((node: any) => node.kind === "concept").slice(0, 8) ?? []).map((node: any, index: number) => ({
    ...node,
    x: 100 + (index % 3) * 180,
    y: 100 + Math.floor(index / 3) * 120,
    sourceRefs: (conceptMap?.edges ?? [])
      .filter((edge: any) => edge.source === node.id || edge.target === node.id)
      .map((edge: any) => conceptMap?.nodes?.find((candidate: any) => candidate.id === (edge.source === node.id ? edge.target : edge.source)))
      .map((candidate: any) => candidate?.sourceRef)
      .filter((value: any): value is string => Boolean(value))
  })), [conceptMap]);

  const sourceNodes = useMemo(() => (coverageMap?.nodes?.filter((node: any) => node.kind === "source").slice(0, 4) ?? []).map((node: any, index: number) => ({
    ...node,
    x: 600,
    y: 100 + index * 100
  })), [coverageMap]);

  const conceptEdges = useMemo(() => conceptMap?.edges?.slice(0, 6).map((edge: any) => {
    const sourceNode = conceptMap?.nodes?.find((node: any) => node.id === edge.source);
    const targetNode = conceptMap?.nodes?.find((node: any) => node.id === edge.target);
    return { ...edge, sourceNode, targetNode };
  }) ?? [], [conceptMap]);

  const serendipityNodes = useMemo(() => {
    if (!serendipityGraph?.nodes?.length) return [];
    return serendipityGraph.nodes.map((node, index) => ({
      ...node,
      x: 120 + (index % 4) * 200,
      y: 80 + Math.floor(index / 4) * 130
    }));
  }, [serendipityGraph]);

  const serendipityEdges = useMemo(() => serendipityGraph?.edges ?? [], [serendipityGraph]);

  const visibleConceptNodes = canvasMode === "all" || canvasMode === "concepts" ? conceptNodes : [];
  const visibleSourceNodes = canvasMode === "all" || canvasMode === "sources" ? sourceNodes : [];
  const showSerendipity = canvasMode === "all" || canvasMode === "serendipity";

  const visibleMatrixRows = useMemo(() => (claimMatrix?.data?.rows ?? []).slice(0, 5), [claimMatrix]);
  const learningSteps = useMemo(() => (learningPath?.data?.steps ?? []).slice(0, 4), [learningPath]);
  const comparisonRows = useMemo(() => (sourceComparison?.data?.rows ?? []).slice(0, 3), [sourceComparison]);
  const timelineEvents = useMemo(() => (sourceTimeline?.data?.events ?? []).slice(0, 6), [sourceTimeline]);

  function openSource(sourceRef?: string, passageId?: string) {
    if (!sourceRef || !onOpenSource) return;
    onOpenSource(sourceRef, passageId);
  }

  function openPassageNode(node: { id: string; sourceRef?: string; metadata?: Record<string, unknown> }) {
    if (!node.sourceRef) return;
    const isPassage = node.metadata?.nodeKind === "passage";
    openSource(node.sourceRef, isPassage ? node.id : undefined);
  }

  return (
    <div className="canvas-surface">
      <div className="surface-toolbar canvas-surface-header">
        <div>
          <span className="eyebrow">Visual Research Canvas</span>
          <h1>Research Canvas</h1>
          <p className="chat-hint">Concept maps, provenance flows, serendipity bridges, and argument structure for {snapshot?.project.name ?? "your project"}.</p>
        </div>
      </div>
      <div className="canvas-toolbar">
        <div className="canvas-tabs">
          <button className={canvasMode === "all" ? "active" : ""} onClick={() => setCanvasMode("all")}>Full Map</button>
          <button className={canvasMode === "concepts" ? "active" : ""} onClick={() => setCanvasMode("concepts")}>Concepts</button>
          <button className={canvasMode === "sources" ? "active" : ""} onClick={() => setCanvasMode("sources")}>Provenance</button>
          <button className={canvasMode === "serendipity" ? "active" : ""} onClick={() => setCanvasMode("serendipity")}>
            <Sparkles size={14} /> Serendipity
          </button>
          <button className={canvasMode === "sankey" ? "active" : ""} onClick={() => setCanvasMode("sankey")}>Sankey flow</button>
          <button className={canvasMode === "argument" ? "active" : ""} onClick={() => setCanvasMode("argument")}>Argument map</button>
        </div>
        <div className="canvas-stats">
          <span>{conceptNodes.length} Concepts</span>
          <span>{sourceNodes.length} Sources</span>
          <span>{serendipityGraph?.data?.pairCount ?? 0} Bridges</span>
        </div>
      </div>

      <div className="canvas-viewport">
        <svg className="canvas-svg" viewBox="0 0 1000 600">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
            </marker>
          </defs>

          {/* Links */}
          {conceptEdges.map((edge: any, index: number) => {
            const start = conceptNodes.find((n: any) => n.id === edge.source) || sourceNodes.find((n: any) => n.id === edge.source);
            const end = conceptNodes.find((n: any) => n.id === edge.target) || sourceNodes.find((n: any) => n.id === edge.target);
            if (!start || !end) return null;
            return (
              <line 
                key={`edge-${index}`}
                x1={start.x} y1={start.y} 
                x2={end.x} y2={end.y} 
                className="canvas-edge"
                markerEnd="url(#arrow)"
              />
            );
          })}

          {showSerendipity && serendipityEdges.map((edge, index) => {
            const start = serendipityNodes.find((node) => node.id === edge.source);
            const end = serendipityNodes.find((node) => node.id === edge.target);
            if (!start || !end) return null;
            return (
              <g key={`serendipity-edge-${index}`}>
                <line
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  className="canvas-edge serendipity-edge"
                  strokeWidth={2 + edge.weight}
                  markerEnd="url(#arrow)"
                />
                {edge.label && (
                  <text x={(start.x + end.x) / 2} y={(start.y + end.y) / 2 - 6} className="serendipity-edge-label" textAnchor="middle">
                    {edge.label.slice(0, 28)}
                  </text>
                )}
              </g>
            );
          })}

          {showSerendipity && serendipityNodes.map((node) => (
            <g
              key={`serendipity-${node.id}`}
              transform={`translate(${node.x},${node.y})`}
              className={`canvas-node serendipity${onOpenSource && node.sourceRef ? " clickable" : ""}`}
              role={onOpenSource && node.sourceRef ? "button" : undefined}
              tabIndex={onOpenSource && node.sourceRef ? 0 : undefined}
              onClick={() => openPassageNode(node)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openPassageNode(node);
                }
              }}
            >
              <rect x="-80" y="-34" width="160" height="68" rx="10" />
              <text textAnchor="middle" dy="-8" fontSize="11">{node.citationHandle}</text>
              <text textAnchor="middle" dy="10" fontSize="10">{node.label}</text>
            </g>
          ))}

          {/* Concept Nodes */}
          {visibleConceptNodes.map((node: any) => (
            <g
              key={node.id}
              transform={`translate(${node.x},${node.y})`}
              className={`canvas-node concept${onOpenSource && node.sourceRefs?.[0] ? " clickable" : ""}`}
              role={onOpenSource && node.sourceRefs?.[0] ? "button" : undefined}
              tabIndex={onOpenSource && node.sourceRefs?.[0] ? 0 : undefined}
              onClick={() => openSource(node.sourceRefs?.[0])}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openSource(node.sourceRefs?.[0]);
                }
              }}
            >
              <rect x="-70" y="-30" width="140" height="60" rx="8" />
              <text textAnchor="middle" dy="5">{node.label}</text>
              <circle cx="60" cy="-20" r="10" className="node-badge" />
              <text x="60" y="-17" textAnchor="middle" fontSize="10" fill="white">{node.sourceRefs?.length || 0}</text>
            </g>
          ))}

          {/* Source Nodes */}
          {visibleSourceNodes.map((node: any) => (
            <g
              key={node.id}
              transform={`translate(${node.x},${node.y})`}
              className={`canvas-node source${onOpenSource && node.sourceRef ? " clickable" : ""}`}
              role={onOpenSource && node.sourceRef ? "button" : undefined}
              tabIndex={onOpenSource && node.sourceRef ? 0 : undefined}
              onClick={() => openSource(node.sourceRef)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openSource(node.sourceRef);
                }
              }}
            >
              <circle r="40" />
              <Database size={20} x="-10" y="-20" color="white" />
              <text textAnchor="middle" dy="15" fontSize="10" fill="white">{node.label?.slice(0, 15)}</text>
            </g>
          ))}
        </svg>

        <div className="canvas-overlay">
          <section className="canvas-card serendipity-panel">
            <div className="section-title"><Sparkles size={16} /><span>Serendipity Graph</span></div>
            {serendipityGraph?.data?.pairCount ? (
              <div className="serendipity-pair-list">
                {(serendipityGraph?.data?.pairs ?? []).map((pair, index) => (
                  <div key={`${pair.fromId}-${pair.toId}-${index}`} className="serendipity-pair">
                    <strong>{pair.fromLabel}</strong>
                    <span className="distance-chip">d={pair.semanticDistance.toFixed(2)}</span>
                    <strong>{pair.toLabel}</strong>
                    {pair.bridge && <p>{pair.bridge}</p>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="chat-hint">Run Insight Lab in Serendipity or Breakthrough mode to populate distant passage bridges.</p>
            )}
          </section>

          {(canvasMode === "all" || canvasMode === "sankey") && (
            <section className="canvas-card">
              <div className="section-title"><GitBranch size={16} /><span>Sankey Provenance</span></div>
              {graphSankey?.links?.length ? (
                <ul className="sankey-link-list">
                  {graphSankey.links.slice(0, 8).map((link, index) => (
                    <li key={`${link.source}-${index}`}>
                      {graphSankey.nodeLabels[link.source] || link.source} → {graphSankey.nodeLabels[link.target] || link.target}
                      <span className="distance-chip">{link.kind}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="chat-hint">Ingest sources to build provenance flow.</p>
              )}
            </section>
          )}

          {(canvasMode === "all" || canvasMode === "argument") && (
            <section className="canvas-card">
              <div className="section-title"><Scale size={16} /><span>Argument Map</span></div>
              {graphArgument?.arguments?.length ? (
                graphArgument.arguments.slice(0, 4).map((arg) => (
                  <div key={String(arg.claimId)} className="argument-card">
                    <strong>{String(arg.claim)}</strong>
                    <p>{((arg.grounds as Array<{ label: string }> | undefined) ?? []).map((g) => g.label).join("; ")}</p>
                  </div>
                ))
              ) : (
                <p className="chat-hint">Add claims and evidence to populate Toulmin argument structure.</p>
              )}
            </section>
          )}

          <section className="canvas-card definitions">
            <div className="section-title"><GitBranch size={16} /><span>Available Visualizations</span></div>
            <div className="spec-list">
              {(definitions ?? []).map((definition: any) => (
                <div key={definition.visualType} className="spec-item">
                  <strong>{definition.label}</strong>
                  <p>{definition.description}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="canvas-card matrix">
            <div className="section-title"><Quote size={16} /><span>Claim-Evidence Matrix</span></div>
            <table className="matrix-table">
              <thead>
                <tr>
                  <th>Claim</th>
                  {(claimMatrix?.data?.statusColumns ?? []).map((column: any) => (
                    <th key={column}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleMatrixRows.map((row: any) => (
                  <tr key={row.claimId}>
                    <td>{row.claimText}</td>
                    {(row.cells || []).map((cell: any, i: number) => (
                      <td key={i} className={`matrix-cell ${cell.status}`}>
                        {cell.count > 0 && <Scale size={12} />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="canvas-card learning">
            <div className="section-title"><StickyNote size={16} /><span>Generated Learning Path</span></div>
            <div className="path-steps">
              {learningSteps.map((step: any, index: number) => (
                <div key={index} className="path-step">
                  <div className="step-number">{index + 1}</div>
                  <div className="step-content">
                    <strong>{step.title}</strong>
                    <p>{step.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="canvas-card comparison">
            <div className="section-title"><FileOutput size={16} /><span>Cross-Source Comparison</span></div>
            <div className="comparison-grid">
              {comparisonRows.map((row: any) => (
                <div key={row.sourceId} className="comparison-row">
                  <strong>{row.title}</strong>
                  <div className="metrics">
                    {(row.metrics ?? []).map((m: any) => <span key={m.label}>{m.label}: {m.value}</span>)}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="canvas-card timeline">
            <div className="section-title"><CalendarRange size={16} /><span>Source Timeline</span></div>
            <div className="timeline-items">
              {timelineEvents.map((event: any, index: number) => (
                <div key={index} className="timeline-item">
                  <span className="event-date">{event.date}</span>
                  <div className="event-details">
                    <strong>{event.title}</strong>
                    <p>{event.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

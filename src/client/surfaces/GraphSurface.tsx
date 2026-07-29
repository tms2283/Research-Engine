import { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import {
  Filter,
  Focus,
  GitBranch,
  Link2,
  Palette,
  RefreshCw,
  Trash2,
  Unlink,
  Wand2,
  ZoomIn,
  LayoutGrid,
  Clock,
  Camera
} from "lucide-react";
import { GraphEdge, GraphNode, Project, ProjectSnapshot } from "../../shared/types";
import { GraphIntelligencePanel } from "../components/GraphIntelligencePanel";
import type { GraphQueryPayload } from "../api";
import type { GraphColorScheme, GraphLayoutName, GraphViewMode } from "../utils/graphVisuals";
import {
  GRAPH_COLOR_SCHEMES,
  GRAPH_EDGE_KINDS,
  GRAPH_LAYOUTS,
  GRAPH_NODE_KINDS,
  GRAPH_VIEW_MODES,
  KIND_COLORS,
  cytoscapeStyles,
  layoutConfig,
  nodeColor
} from "../utils/graphVisuals";
import { useTheme } from "../hooks/useTheme";
import type { GraphQueryState } from "../hooks/useGraph";
import { canOpenGraphNodeInReader } from "../utils/graphNavigation";

interface GraphSurfaceProps {
  projectId: string;
  projects?: Project[];
  graph: GraphQueryPayload;
  snapshot: ProjectSnapshot | null;
  query: GraphQueryState;
  busy?: boolean;
  selectedNode: GraphNode | null;
  selectedEdge: GraphEdge | null;
  onRefresh: (overrides?: Partial<GraphQueryState>) => void | Promise<void>;
  onFocus: (node: GraphNode) => void | Promise<void>;
  onClearFocus: () => void | Promise<void>;
  onQueryChange: (patch: Partial<GraphQueryState>) => void;
  onSelectNode: (node: GraphNode | null) => void;
  onSelectEdge: (edge: GraphEdge | null) => void;
  onCreateEdge: (sourceId: string, targetId: string, kind: string) => Promise<void>;
  onDeleteEdge: (edgeId: string) => Promise<void>;
  onDeleteNode: (nodeId: string) => Promise<void>;
  onNotice?: (message: string) => void;
  onOpenInReader?: (node: GraphNode) => void;
  onNavigate?: (surface: "auto-research" | "concierge" | "insights") => void;
}

export function GraphSurface(props: GraphSurfaceProps) {
  const {
    projectId,
    projects = [],
    graph,
    snapshot,
    query,
    busy,
    selectedNode,
    selectedEdge,
    onRefresh,
    onFocus,
    onClearFocus,
    onQueryChange,
    onSelectNode,
    onSelectEdge,
    onCreateEdge,
    onDeleteEdge,
    onDeleteNode,
    onNotice,
    onOpenInReader,
    onNavigate
  } = props;

  const [linkMode, setLinkMode] = useState(false);
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);
  const [edgeKind, setEdgeKind] = useState<string>("related");
  const [showFilters, setShowFilters] = useState(true);
  const [suggestNote, setSuggestNote] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<{
    communityCount: number;
    modularityApprox: number;
    topicalDiversity: number;
    topBridges: Array<{ nodeId: string; label: string; betweenness: number; communityId: number }>;
    structuralGaps: Array<{ labelA: string; labelB: string; bridgeScore: number; rationale: string }>;
  } | null>(null);
  const [metricsError, setMetricsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { api } = await import("../api");
        const payload = await api.graphMetrics(projectId);
        if (!cancelled) {
          setMetrics(payload.metrics);
          setMetricsError(null);
        }
      } catch (caught) {
        if (!cancelled) {
          setMetrics(null);
          setMetricsError(caught instanceof Error ? caught.message : "Could not load graph metrics");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, graph.nodes.length, graph.edges.length]);

  async function handleSuggestView() {
    const { api } = await import("../api");
    const suggestion = await api.suggestGraphView(projectId, query.search || undefined);
    onQueryChange({ viewMode: suggestion.viewMode as GraphViewMode });
    await onRefresh({ viewMode: suggestion.viewMode as GraphViewMode });
    setSuggestNote(`${suggestion.rationale} (${Math.round(suggestion.confidence * 100)}% confidence)`);
  }

  async function handleSnapshot() {
    const { api } = await import("../api");
    const snap = await api.saveGraphSnapshot(projectId);
    setSuggestNote(`Snapshot saved — ${snap.nodeCount} nodes, ${snap.edgeCount} edges`);
  }

  const legend = useMemo(() => {
    if (query.colorScheme === "by_kind") {
      return Object.entries(KIND_COLORS).map(([kind, color]) => ({ label: kind, color }));
    }
    return GRAPH_COLOR_SCHEMES.filter((scheme) => scheme.id === query.colorScheme);
  }, [query.colorScheme]);

  async function handleLinkTarget(targetId: string) {
    if (!linkSourceId) {
      setLinkSourceId(targetId);
      return;
    }
    if (linkSourceId === targetId) {
      setLinkSourceId(null);
      return;
    }
    await onCreateEdge(linkSourceId, targetId, edgeKind);
    setLinkSourceId(null);
    setLinkMode(false);
  }

  return (
    <div className="graph-surface graph-surface-pro">
      <div className="surface-toolbar graph-toolbar">
        <div>
          <span className="eyebrow">Knowledge Graph</span>
          <h1>{snapshot?.project.name || "Graph"}</h1>
          <p>
            {graph.stats.nodeCount} nodes · {graph.stats.edgeCount} edges · {GRAPH_VIEW_MODES.find((mode) => mode.id === query.viewMode)?.label}
          </p>
        </div>
        <div className="graph-toolbar-actions">
          <button type="button" className="icon-text-button" onClick={() => void handleSuggestView()} title="Diagram grammar router">
            <Wand2 size={16} /> Suggest view
          </button>
          <button type="button" className="icon-text-button" onClick={() => void handleSnapshot()} title="Save epistemic snapshot for diff">
            <Camera size={16} /> Snapshot
          </button>
          <button type="button" className="icon-text-button" onClick={() => setShowFilters((value) => !value)}>
            <Filter size={16} /> Filters
          </button>
          <button type="button" className={`icon-text-button ${linkMode ? "active" : ""}`} onClick={() => { setLinkMode((value) => !value); setLinkSourceId(null); }}>
            <Link2 size={16} /> {linkMode ? "Linking…" : "Link nodes"}
          </button>
          <button type="button" className="primary-button" disabled={busy} onClick={() => void onRefresh()}>
            <RefreshCw size={16} /> {busy ? "Syncing…" : "Sync & refresh"}
          </button>
        </div>
      </div>

      {suggestNote && <div className="graph-suggest-banner">{suggestNote}</div>}

      {query.viewMode === "constellation" && (
        <div
          className={`graph-constellation-banner${
            (graph.constellation?.bridgeCount ?? 0) === 0 && !(query.constellationProjectIds?.length ?? 0)
              ? " graph-constellation-banner-empty"
              : ""
          }`}
          role="status"
        >
          <strong>Cross-project constellation</strong>
          <span>
            {graph.constellation?.bridgeCount ?? 0} cross-project bridges · {graph.stats.nodeCount} nodes · {graph.stats.edgeCount} edges
            {(query.constellationProjectIds?.length ?? 0) > 0
              ? ` · ${(query.constellationProjectIds?.length ?? 0) + 1} projects linked`
              : " · select projects in Graph intelligence panel"}
          </span>
          {(graph.constellation?.bridgeCount ?? 0) === 0 && !(query.constellationProjectIds?.length ?? 0) && (
            <span className="graph-constellation-cta">
              Check a project in Graph intelligence panel below to link cross-project bridges.
            </span>
          )}
        </div>
      )}

      <div className="graph-control-bar">
        <label>
          <GitBranch size={14} />
          <span>View</span>
          <select
            value={query.viewMode}
            onChange={(e) => {
              const viewMode = e.target.value as GraphViewMode;
              onQueryChange({ viewMode });
              void onRefresh({ viewMode, layout: viewMode === "timeline" ? "breadthfirst" : viewMode === "source_clusters" ? "grid" : query.layout });
            }}
          >
            {GRAPH_VIEW_MODES.map((mode) => (
              <option key={mode.id} value={mode.id}>{mode.label}</option>
            ))}
          </select>
        </label>
        <label>
          <Palette size={14} />
          <span>Color</span>
          <select value={query.colorScheme} onChange={(e) => onQueryChange({ colorScheme: e.target.value as GraphColorScheme })}>
            {GRAPH_COLOR_SCHEMES.map((scheme) => (
              <option key={scheme.id} value={scheme.id}>{scheme.label}</option>
            ))}
          </select>
        </label>
        <label>
          <LayoutGrid size={14} />
          <span>Layout</span>
          <select
            value={query.layout}
            onChange={(e) => onQueryChange({ layout: e.target.value as GraphLayoutName })}
          >
            {GRAPH_LAYOUTS.map((layout) => (
              <option key={layout.id} value={layout.id}>{layout.label}</option>
            ))}
          </select>
        </label>
        {linkMode && (
          <label>
            <span>Edge type</span>
            <select value={edgeKind} onChange={(e) => setEdgeKind(e.target.value)}>
              {GRAPH_EDGE_KINDS.map((kind) => (
                <option key={kind} value={kind}>{kind}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className={`graph-layout graph-layout-pro ${showFilters ? "" : "filters-collapsed"}`}>
        {showFilters && (
          <aside className="graph-filters">
            <section>
              <h3>Search & threshold</h3>
              <input
                type="search"
                placeholder="Filter labels…"
                value={query.search}
                onChange={(e) => onQueryChange({ search: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && void onRefresh({ search: (e.target as HTMLInputElement).value })}
              />
              <label className="slider-label">
                Min confidence: {Math.round(query.minConfidence * 100)}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(query.minConfidence * 100)}
                  onChange={(e) => onQueryChange({ minConfidence: Number(e.target.value) / 100 })}
                  onMouseUp={() => void onRefresh()}
                  onTouchEnd={() => void onRefresh()}
                />
              </label>
              <label className="slider-label">
                <Clock size={12} /> Time-travel (as of)
                <input
                  type="datetime-local"
                  value={query.asOf ? query.asOf.slice(0, 16) : ""}
                  onChange={(e) => {
                    const asOf = e.target.value ? new Date(e.target.value).toISOString() : undefined;
                    onQueryChange({ asOf });
                    void onRefresh({ asOf });
                  }}
                />
              </label>
              <button type="button" className="secondary-button small" onClick={() => { onQueryChange({ asOf: undefined }); void onRefresh({ asOf: undefined }); }}>Clear time filter</button>
              <button type="button" className="secondary-button small" onClick={() => void onRefresh()}>Apply filters</button>
            </section>

            <section>
              <h3>Entity types</h3>
              <div className="kind-filter-grid">
                {GRAPH_NODE_KINDS.map((kind) => (
                  <label key={kind} className="filter-check">
                    <input
                      type="checkbox"
                      checked={query.kinds.includes(kind)}
                      onChange={() => {
                        const kinds = query.kinds.includes(kind)
                          ? query.kinds.filter((item) => item !== kind)
                          : [...query.kinds, kind];
                        onQueryChange({ kinds });
                        void onRefresh({ kinds });
                      }}
                    />
                    <span className={`node-dot ${kind}`} />
                    {kind}
                    <small>{graph.stats.kindCounts[kind] || 0}</small>
                  </label>
                ))}
              </div>
            </section>

            <section className="graph-legend">
              <h3>Legend</h3>
              <div className="legend-items">
                {legend.map((item) => (
                  <div key={item.label} className="legend-item">
                    <span className="legend-swatch" style={{ background: "color" in item ? item.color : "#64748b" }} />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="graph-stats-panel">
              <h3>Edge types</h3>
              {Object.entries(graph.stats.edgeKindCounts).map(([kind, count]) => (
                <div key={kind} className="stat-row"><span>{kind}</span><strong>{count}</strong></div>
              ))}
            </section>

            <section className="graph-metrics-panel" aria-label="Gaps and bridges">
              <h3>Gaps &amp; bridges</h3>
              {metricsError && <p className="muted small">{metricsError}</p>}
              {!metrics && !metricsError && <p className="muted small">Loading network metrics…</p>}
              {metrics && (
                <>
                  <div className="stat-row"><span>Communities</span><strong>{metrics.communityCount}</strong></div>
                  <div className="stat-row"><span>Modularity</span><strong>{metrics.modularityApprox.toFixed(2)}</strong></div>
                  <div className="stat-row"><span>Diversity</span><strong>{metrics.topicalDiversity.toFixed(2)}</strong></div>
                  <h4 className="graph-metrics-subhead">Top bridges</h4>
                  {metrics.topBridges.length === 0 ? (
                    <p className="muted small">No bridge nodes yet — ingest more linked sources.</p>
                  ) : (
                    <ul className="graph-metrics-list">
                      {metrics.topBridges.slice(0, 5).map((bridge) => (
                        <li key={bridge.nodeId}>
                          <button
                            type="button"
                            className="linkish"
                            onClick={() => {
                              const node = graph.nodes.find((item) => item.id === bridge.nodeId);
                              if (node) onSelectNode(node);
                            }}
                          >
                            {bridge.label}
                          </button>
                          <small>betweenness {bridge.betweenness.toFixed(3)} · c{bridge.communityId}</small>
                        </li>
                      ))}
                    </ul>
                  )}
                  <h4 className="graph-metrics-subhead">Structural gaps</h4>
                  {metrics.structuralGaps.length === 0 ? (
                    <p className="muted small">No cross-community gaps detected.</p>
                  ) : (
                    <ul className="graph-metrics-list">
                      {metrics.structuralGaps.slice(0, 5).map((gap) => (
                        <li key={`${gap.labelA}-${gap.labelB}`}>
                          <strong>{gap.labelA}</strong>
                          <span> ↔ </span>
                          <strong>{gap.labelB}</strong>
                          <small title={gap.rationale}>score {gap.bridgeScore.toFixed(3)}</small>
                          {onNavigate && (
                            <button
                              type="button"
                              className="secondary-button small"
                              onClick={() => {
                                const topic = `Bridge the gap between ${gap.labelA} and ${gap.labelB}`;
                                sessionStorage.setItem("autoResearchPrefillTopic", topic);
                                sessionStorage.setItem("insightPrefillPrompt", topic);
                                onNavigate("auto-research");
                                onNotice?.(`Queued Auto Research for gap: ${gap.labelA} ↔ ${gap.labelB}`);
                              }}
                            >
                              Research this gap
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>

            <GraphIntelligencePanel
              projectId={projectId}
              projects={projects}
              query={query}
              constellationBridgeCount={graph.constellation?.bridgeCount ?? 0}
              linkSourceId={linkSourceId}
              selectedEdgeId={selectedEdge?.id}
              onQueryChange={onQueryChange}
              onRefresh={onRefresh}
              onNotice={(message) => onNotice?.(message)}
            />
          </aside>
        )}

        <div className="graph-main">
          <GraphCanvas
            projectId={projectId}
            graph={graph}
            query={query}
            linkMode={linkMode}
            linkSourceId={linkSourceId}
            selectedNodeId={selectedNode?.id}
            onNodeSelect={onSelectNode}
            onEdgeSelect={onSelectEdge}
            onLinkTarget={handleLinkTarget}
            onOpenInReader={onOpenInReader}
          />
        </div>

        <aside className="graph-inspector">
          {selectedNode ? (
            <NodeInspector
              node={selectedNode}
              edges={graph.edges}
              nodes={graph.nodes}
              onFocus={() => void onFocus(selectedNode)}
              onClearFocus={() => void onClearFocus()}
              onDelete={() => void onDeleteNode(selectedNode.id)}
              onOpenInReader={onOpenInReader ? () => onOpenInReader(selectedNode) : undefined}
            />
          ) : selectedEdge ? (
            <EdgeInspector edge={selectedEdge} projectId={projectId} onDelete={() => void onDeleteEdge(selectedEdge.id)} />
          ) : (
            <div className="graph-inspector-empty">
              <Focus size={32} />
              <h3>Inspect & connect</h3>
              <p>Select a node to focus neighborhood, view metadata, open in Reader (double-click), or delete. Enable <strong>Link nodes</strong> to draw custom relationships.</p>
              <ul className="graph-mode-hints">
                {GRAPH_VIEW_MODES.map((mode) => (
                  <li key={mode.id}><strong>{mode.label}</strong> — {mode.description}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {query.viewMode === "sankey_provenance" && graph.sankey && (
        <section className="graph-aux-panel">
          <h3>Provenance flow ({graph.sankey.links.length} links)</h3>
          <ul className="sankey-link-list">
            {graph.sankey.links.slice(0, 12).map((link, index) => (
              <li key={`${link.source}-${link.target}-${index}`}>
                <span>{graph.sankey!.nodeLabels[link.source] || link.source}</span>
                <span className="edge-kind-chip">{link.kind}</span>
                <span>{graph.sankey!.nodeLabels[link.target] || link.target}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {query.viewMode === "argument_map" && graph.argumentMap && (
        <section className="graph-aux-panel">
          <h3>Argument map (Toulmin)</h3>
          {graph.argumentMap.arguments.slice(0, 6).map((arg) => (
            <article key={String(arg.claimId)} className="argument-card">
              <strong>{String(arg.claim)}</strong>
              <p><em>Grounds:</em> {(arg.grounds as Array<{ label: string }>).map((g) => g.label).join("; ") || "—"}</p>
              <p><em>Rebuttals:</em> {(arg.rebuttals as Array<{ label: string }>).map((g) => g.label).join("; ") || "—"}</p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}

function NodeInspector({
  node,
  edges,
  nodes,
  onFocus,
  onClearFocus,
  onDelete,
  onOpenInReader
}: {
  node: GraphNode;
  edges: GraphEdge[];
  nodes: GraphNode[];
  onFocus: () => void;
  onClearFocus: () => void;
  onDelete: () => void;
  onOpenInReader?: () => void;
}) {
  const neighbors = edges
    .filter((edge) => edge.sourceNodeId === node.id || edge.targetNodeId === node.id)
    .map((edge) => {
      const otherId = edge.sourceNodeId === node.id ? edge.targetNodeId : edge.sourceNodeId;
      return { edge, node: nodes.find((item) => item.id === otherId) };
    })
    .filter((item): item is { edge: GraphEdge; node: GraphNode } => Boolean(item.node));

  return (
    <div className="graph-inspector-card">
      <header>
        <span className={`node-dot ${node.kind}`} />
        <div>
          <strong>{node.label}</strong>
          <small>{node.kind} · {Math.round(node.confidence * 100)}%</small>
        </div>
      </header>
      <div className="inspector-actions">
        {onOpenInReader && canOpenGraphNodeInReader(node) && (
          <button type="button" className="primary-button small" onClick={onOpenInReader}>Open in Reader</button>
        )}
        <button type="button" className="secondary-button small" onClick={onFocus}><ZoomIn size={14} /> Focus neighborhood</button>
        <button type="button" className="secondary-button small" onClick={onClearFocus}>Show all</button>
        {node.kind !== "project" && (
          <button type="button" className="danger-button small" onClick={onDelete}><Trash2 size={14} /> Remove node</button>
        )}
      </div>
      {node.refId && <p className="inspector-meta"><strong>Ref:</strong> {node.refId}</p>}
      {Object.keys(node.metadata).length > 0 && (
        <div className="inspector-meta-block">
          <strong>Metadata</strong>
          <pre>{JSON.stringify(node.metadata, null, 2)}</pre>
        </div>
      )}
      <section>
        <h4>Connections ({neighbors.length})</h4>
        <ul className="neighbor-list">
          {neighbors.map(({ edge, node: neighbor }) => (
            <li key={edge.id}>
              <span className="edge-kind-chip">{edge.kind}</span>
              <span>{neighbor.label}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function EdgeInspector({ edge, projectId, onDelete }: { edge: GraphEdge; projectId: string; onDelete: () => void }) {
  const [explanation, setExplanation] = useState<{
    provenance: string;
    confidence: string;
    inspectHints: string[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { api } = await import("../api");
      try {
        const result = await api.explainGraphEdge(projectId, edge.id);
        if (!cancelled) setExplanation(result);
      } catch {
        if (!cancelled) setExplanation(null);
      }
    })();
    return () => { cancelled = true; };
  }, [edge.id, projectId]);

  return (
    <div className="graph-inspector-card">
      <header>
        <Unlink size={18} />
        <div>
          <strong>{edge.kind}</strong>
          <small>weight {edge.weight.toFixed(2)}</small>
        </div>
      </header>
      {explanation && (
        <div className="inspector-meta-block">
          <p><strong>Why is this edge here?</strong></p>
          <p>{explanation.provenance}</p>
          <p><small>Confidence: {explanation.confidence}</small></p>
          <ul>{explanation.inspectHints.map((hint) => <li key={hint}>{hint}</li>)}</ul>
        </div>
      )}
      <button type="button" className="danger-button small" onClick={onDelete}><Trash2 size={14} /> Delete edge</button>
      {Object.keys(edge.evidenceJson).length > 0 && (
        <pre className="inspector-meta-block">{JSON.stringify(edge.evidenceJson, null, 2)}</pre>
      )}
    </div>
  );
}

function GraphCanvas({
  projectId,
  graph,
  query,
  linkMode,
  linkSourceId,
  selectedNodeId,
  onNodeSelect,
  onEdgeSelect,
  onLinkTarget,
  onOpenInReader
}: {
  projectId: string;
  graph: GraphQueryPayload;
  query: GraphQueryState;
  linkMode: boolean;
  linkSourceId: string | null;
  selectedNodeId?: string;
  onNodeSelect: (node: GraphNode | null) => void;
  onEdgeSelect: (edge: GraphEdge | null) => void;
  onLinkTarget: (targetId: string) => void;
  onOpenInReader?: (node: GraphNode) => void;
}) {
  const { resolved: resolvedTheme } = useTheme();
  const container = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<Core | null>(null);
  const saveTimer = useRef<number | null>(null);
  const nodeById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes]);

  useEffect(() => {
    if (!container.current) return;
    let disposed = false;

    async function init() {
      const saved = query.layout === "preset"
        ? await apiGetLayout(projectId)
        : { layout: {} as Record<string, { x: number; y: number }> };

      if (disposed || !container.current) return;

      const elements: cytoscape.ElementDefinition[] = [];
      const clusterParents = new Map<string, string>();

      if (query.viewMode === "source_clusters" && graph.clusters?.length) {
        for (const cluster of graph.clusters) {
          const parentId = `cluster_${cluster.sourceId}`;
          clusterParents.set(cluster.sourceId, parentId);
          elements.push({
            data: { id: parentId, label: cluster.label, kind: "cluster" },
            classes: "cluster"
          });
        }
      }

      for (const node of graph.nodes) {
        const color = nodeColor(query.colorScheme, node.kind, node.metadata, node.confidence);
        const parent = query.viewMode === "source_clusters"
          ? graph.clusters?.find((cluster) => cluster.childNodeIds.includes(node.id))
            ? clusterParents.get(graph.clusters!.find((c) => c.childNodeIds.includes(node.id))!.sourceId)
            : undefined
          : undefined;

        elements.push({
          data: {
            id: node.id,
            label: node.label,
            kind: node.kind,
            color,
            weight: node.confidence,
            parent
          }
        });
      }

      for (const edge of graph.edges) {
        elements.push({
          data: {
            id: edge.id,
            source: edge.sourceNodeId,
            target: edge.targetNodeId,
            label: edge.kind,
            kind: edge.kind,
            weight: edge.weight
          }
        });
      }

      instanceRef.current?.destroy();
      const instance = cytoscape({
        container: container.current,
        elements,
        style: cytoscapeStyles(query.colorScheme),
        layout: { name: "preset" },
        wheelSensitivity: 0.2
      });

      const layoutMap = saved.layout || {};
      if (query.layout === "preset" && Object.keys(layoutMap).length > 0) {
        instance.nodes().positions((element) => {
          const savedPos = layoutMap[element.id()];
          return savedPos ? { x: savedPos.x, y: savedPos.y } : { x: 0, y: 0 };
        });
        instance.fit(undefined, 40);
      } else {
        const roots = graph.nodes.filter((node) => node.kind === "project").map((node) => node.id);
        instance.layout(layoutConfig(query.layout, roots) as cytoscape.LayoutOptions).run();
      }

      instance.on("tap", "node", (event) => {
        const nodeId = event.target.id();
        if (linkMode) {
          void onLinkTarget(nodeId);
          return;
        }
        onNodeSelect(nodeById.get(nodeId) || null);
        onEdgeSelect(null);
      });

      instance.on("dbltap", "node", (event) => {
        if (linkMode || !onOpenInReader) return;
        const node = nodeById.get(event.target.id());
        if (node && canOpenGraphNodeInReader(node)) {
          onOpenInReader(node);
        }
      });

      instance.on("tap", "edge", (event) => {
        if (linkMode) return;
        const edgeId = event.target.id();
        onEdgeSelect(graph.edges.find((edge) => edge.id === edgeId) || null);
        onNodeSelect(null);
      });

      instance.on("tap", (event) => {
        if (event.target === instance) {
          onNodeSelect(null);
          onEdgeSelect(null);
        }
      });

      const persistLayout = () => {
        if (query.layout !== "preset") return;
        const layout: Record<string, { x: number; y: number }> = {};
        instance.nodes().forEach((node) => {
          const pos = node.position();
          layout[node.id()] = { x: pos.x, y: pos.y };
        });
        void apiSaveLayout(projectId, layout);
      };

      instance.on("dragfree", "node", () => {
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(persistLayout, 500);
      });

      if (selectedNodeId) {
        instance.$id(selectedNodeId).select();
      }

      if (linkSourceId) {
        instance.$id(linkSourceId).addClass("link-source");
      }

      instanceRef.current = instance;
    }

    void init();
    return () => {
      disposed = true;
      instanceRef.current?.destroy();
      instanceRef.current = null;
    };
  }, [graph, projectId, query.colorScheme, query.layout, query.viewMode, linkMode, linkSourceId, selectedNodeId, nodeById, resolvedTheme, onEdgeSelect, onLinkTarget, onNodeSelect, onOpenInReader]);

  return (
    <div className="graph-canvas-wrap">
      {linkMode && (
        <div className="graph-link-banner">
          {linkSourceId ? "Click target node to complete link" : "Click source node, then target node"}
        </div>
      )}
      <div ref={container} className="graph-canvas" />
    </div>
  );
}

async function apiGetLayout(projectId: string): Promise<{ layout: Record<string, { x: number; y: number }> }> {
  const { api } = await import("../api");
  return api.getGraphLayout(projectId).catch(() => ({ layout: {} as Record<string, { x: number; y: number }> }));
}

async function apiSaveLayout(projectId: string, layout: Record<string, { x: number; y: number }>) {
  const { api } = await import("../api");
  await api.saveGraphLayout(projectId, layout);
}

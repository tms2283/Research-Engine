import { useCallback, useEffect, useRef, useState } from "react";
import { api, type GraphQueryPayload } from "../api";
import { GraphNode, GraphEdge } from "../../shared/types";
import { useApp } from "../contexts/AppContext";
import { useProject } from "../contexts/ProjectContext";
import type { GraphColorScheme, GraphLayoutName, GraphViewMode } from "../utils/graphVisuals";
import { GRAPH_NODE_KINDS } from "../utils/graphVisuals";

export interface GraphQueryState {
  viewMode: GraphViewMode;
  colorScheme: GraphColorScheme;
  layout: GraphLayoutName;
  kinds: string[];
  minConfidence: number;
  search: string;
  centerNodeId?: string;
  depth: number;
  asOf?: string;
  constellationProjectIds?: string[];
}

const DEFAULT_QUERY: GraphQueryState = {
  viewMode: "full_network",
  colorScheme: "by_kind",
  layout: "cose",
  kinds: [...GRAPH_NODE_KINDS],
  minConfidence: 0,
  search: "",
  depth: 2
};

export function useGraph() {
  const { activeProjectId } = useProject();
  const { setError } = useApp();
  const [graph, setGraph] = useState<GraphQueryPayload>({
    nodes: [],
    edges: [],
    stats: { nodeCount: 0, edgeCount: 0, kindCounts: {}, edgeKindCounts: {}, viewMode: "full_network" }
  });
  const [query, setQuery] = useState<GraphQueryState>(DEFAULT_QUERY);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<GraphEdge | null>(null);
  const [busy, setBusy] = useState(false);
  const queryRef = useRef(query);
  queryRef.current = query;

  const loadGraph = useCallback(async (overrides?: Partial<GraphQueryState> | string) => {
    if (!activeProjectId) return;
    const patch = typeof overrides === "string" ? { refId: overrides } as Partial<GraphQueryState> & { refId?: string } : (overrides || {});
    const nextQuery = { ...queryRef.current, ...patch };
    const constellationView = nextQuery.viewMode === "constellation" && (nextQuery.constellationProjectIds?.length ?? 0) > 0;
    setBusy(true);
    try {
      const data = await api.graph(activeProjectId, {
        viewMode: nextQuery.viewMode,
        kinds: constellationView ? undefined : nextQuery.kinds,
        minConfidence: constellationView ? undefined : nextQuery.minConfidence,
        search: constellationView ? undefined : (nextQuery.search || undefined),
        refId: constellationView ? undefined : (patch as { refId?: string }).refId,
        centerNodeId: constellationView ? undefined : nextQuery.centerNodeId,
        depth: constellationView
          ? undefined
          : (nextQuery.centerNodeId || (patch as { refId?: string }).refId ? nextQuery.depth : undefined),
        sync: !constellationView,
        limit: 240,
        asOf: constellationView ? undefined : nextQuery.asOf,
        constellationProjectIds: nextQuery.constellationProjectIds
      });
      setGraph(data);
      setQuery(nextQuery);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }, [activeProjectId, setError]);

  useEffect(() => {
    if (activeProjectId) {
      setQuery(DEFAULT_QUERY);
      void loadGraph({ ...DEFAULT_QUERY });
    } else {
      setGraph({ nodes: [], edges: [], stats: { nodeCount: 0, edgeCount: 0, kindCounts: {}, edgeKindCounts: {}, viewMode: "full_network" } });
      setSelectedNode(null);
      setSelectedEdge(null);
    }
  }, [activeProjectId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!activeProjectId) return;
    let cancelled = false;
    try {
      const raw = sessionStorage.getItem("constellationAutoLink");
      if (!raw) return;
      const parsed = JSON.parse(raw) as { projectId?: string; partnerIds?: string[] };
      if (parsed.projectId !== activeProjectId || !Array.isArray(parsed.partnerIds) || parsed.partnerIds.length === 0) {
        return;
      }
      const partnerIds = parsed.partnerIds.filter((id): id is string => typeof id === "string");
      sessionStorage.removeItem("constellationAutoLink");
      const timer = window.setTimeout(() => {
        if (!cancelled) {
          void loadGraph({
            ...DEFAULT_QUERY,
            viewMode: "constellation",
            constellationProjectIds: partnerIds
          });
        }
      }, 400);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    } catch {
      // ignore corrupt storage
    }
  }, [activeProjectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusNode = useCallback(async (node: GraphNode) => {
    setSelectedNode(node);
    await loadGraph({ centerNodeId: node.id, depth: 2 });
  }, [loadGraph]);

  const clearFocus = useCallback(async () => {
    setSelectedNode(null);
    await loadGraph({ centerNodeId: undefined });
  }, [loadGraph]);

  const createEdge = useCallback(async (sourceNodeId: string, targetNodeId: string, kind: string) => {
    if (!activeProjectId) return;
    await api.createGraphEdge({ projectId: activeProjectId, sourceNodeId, targetNodeId, kind });
    await loadGraph();
  }, [activeProjectId, loadGraph]);

  const removeEdge = useCallback(async (edgeId: string) => {
    if (!activeProjectId) return;
    await api.deleteGraphEdge(activeProjectId, edgeId);
    setSelectedEdge(null);
    await loadGraph();
  }, [activeProjectId, loadGraph]);

  const removeNode = useCallback(async (nodeId: string) => {
    if (!activeProjectId) return;
    await api.deleteGraphNode(activeProjectId, nodeId);
    setSelectedNode(null);
    await loadGraph();
  }, [activeProjectId, loadGraph]);

  return {
    graph,
    query,
    setQuery,
    loadGraph,
    focusNode,
    clearFocus,
    createEdge,
    removeEdge,
    removeNode,
    selectedNode,
    setSelectedNode,
    selectedEdge,
    setSelectedEdge,
    busy
  };
}

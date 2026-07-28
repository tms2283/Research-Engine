import { getDb, json, nowIso, parseJson } from "../db/index";
import { GraphNode, GraphEdge } from "../../shared/types";
import { id, rowGraphNode, rowGraphEdge, Row } from "./common";
import { syncProjectGraph } from "./graphSync";
import { filterGraphByAsOf } from "./graphTimeTravel";
import { buildArgumentMap, buildSankeyProvenance } from "./graphSankey";
import { buildCrossProjectConstellation } from "./graphConstellation";

export type GraphViewMode =
  | "full_network"
  | "provenance_chain"
  | "claims_evidence"
  | "concept_map"
  | "contradictions"
  | "timeline"
  | "source_clusters"
  | "argument_map"
  | "sankey_provenance"
  | "adversarial"
  | "constellation";

export interface GraphQueryOptions {
  viewMode?: GraphViewMode;
  kinds?: string[];
  minConfidence?: number;
  search?: string;
  refId?: string;
  centerNodeId?: string;
  depth?: number;
  sync?: boolean;
  limit?: number;
  asOf?: string;
  constellationProjectIds?: string[];
}

export const GRAPH_VIEW_MODES = [
  { id: "full_network", label: "Full network", description: "Complete epistemic network" },
  { id: "provenance_chain", label: "Provenance chain", description: "Source → document → passage lineage" },
  { id: "claims_evidence", label: "Claims & evidence", description: "Claims linked to supporting passages" },
  { id: "concept_map", label: "Concept map", description: "Concepts and their source bridges" },
  { id: "contradictions", label: "Contradictions", description: "Conflicts and refutations" },
  { id: "timeline", label: "Timeline", description: "Chronological entity flow" },
  { id: "source_clusters", label: "Source clusters", description: "Grouped by source" },
  { id: "argument_map", label: "Argument map", description: "Toulmin claim–grounds–warrant structure" },
  { id: "sankey_provenance", label: "Sankey provenance", description: "Flow from sources to outputs" },
  { id: "adversarial", label: "Adversarial overlay", description: "Red-team contradictions and refutations" },
  { id: "constellation", label: "Cross-project constellation", description: "Bridges across projects" }
] as const;

export function listGraphNodes(projectId: string) {
  return getDb().prepare("select * from graph_nodes where project_id = ?").all(projectId).map((row) => rowGraphNode(row as Row));
}

export function listGraphEdges(projectId: string) {
  return getDb().prepare("select * from graph_edges where project_id = ?").all(projectId).map((row) => rowGraphEdge(row as Row));
}

export function ensureGraphNode(projectId: string, input: { kind: string; label: string; refId?: string | null; confidence?: number; metadata?: Record<string, unknown> }) {
  const db = getDb();
  const timestamp = nowIso();
  const existing = input.refId 
    ? db.prepare("select id from graph_nodes where project_id = ? and ref_id = ?").get(projectId, input.refId) as { id: string } | undefined
    : db.prepare("select id from graph_nodes where project_id = ? and kind = ? and label = ?").get(projectId, input.kind, input.label) as { id: string } | undefined;

  if (existing) {
    db.prepare(`
      update graph_nodes
      set label = ?, confidence = ?, metadata_json = ?
      where id = ?
    `).run(input.label, input.confidence ?? 1.0, json(input.metadata || {}), existing.id);
    return rowGraphNode(db.prepare("select * from graph_nodes where id = ?").get(existing.id) as Row);
  }

  const nodeId = id("gnd");
  db.prepare(`
    insert into graph_nodes (id, project_id, kind, label, ref_id, confidence, metadata_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    nodeId,
    projectId,
    input.kind,
    input.label,
    input.refId ?? null,
    input.confidence ?? 1.0,
    json(input.metadata || {}),
    timestamp
  );

  return rowGraphNode(db.prepare("select * from graph_nodes where id = ?").get(nodeId) as Row);
}

export function ensureGraphEdge(projectId: string, sourceNodeId: string, targetNodeId: string, kind: GraphEdge["kind"], weight = 1.0, evidence: Record<string, unknown> = {}) {
  const db = getDb();
  const timestamp = nowIso();
  const existing = db.prepare("select id from graph_edges where project_id = ? and source_node_id = ? and target_node_id = ? and kind = ?").get(projectId, sourceNodeId, targetNodeId, kind) as { id: string } | undefined;

  if (existing) {
    db.prepare("update graph_edges set weight = ?, evidence_json = ? where id = ?").run(weight, json(evidence), existing.id);
    return rowGraphEdge(db.prepare("select * from graph_edges where id = ?").get(existing.id) as Row);
  }

  const edgeId = id("ged");
  db.prepare(`
    insert into graph_edges (id, project_id, source_node_id, target_node_id, kind, weight, evidence_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(edgeId, projectId, sourceNodeId, targetNodeId, kind, weight, json(evidence), timestamp);

  return rowGraphEdge(db.prepare("select * from graph_edges where id = ?").get(edgeId) as Row);
}

export function graphNeighborhood(projectId: string, centerNodeId?: string, limit = 200) {
  return queryProjectGraph(projectId, { centerNodeId, depth: centerNodeId ? 2 : undefined, limit, sync: true });
}

function filterByViewMode(
  viewMode: GraphViewMode,
  nodes: GraphNode[],
  edges: GraphEdge[]
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const keepNode = (nodeId: string) => nodeMap.has(nodeId);

  switch (viewMode) {
    case "provenance_chain": {
      const kinds = new Set(["project", "source", "document", "passage"]);
      const filteredNodes = nodes.filter((node) => kinds.has(node.kind));
      const ids = new Set(filteredNodes.map((node) => node.id));
      const filteredEdges = edges.filter((edge) =>
        ids.has(edge.sourceNodeId) && ids.has(edge.targetNodeId) &&
        (edge.kind === "appears_in" || edge.kind === "created_from")
      );
      return { nodes: filteredNodes, edges: filteredEdges };
    }
    case "claims_evidence": {
      const kinds = new Set(["claim", "passage", "source", "citation", "project"]);
      const filteredNodes = nodes.filter((node) => kinds.has(node.kind));
      const ids = new Set(filteredNodes.map((node) => node.id));
      const filteredEdges = edges.filter((edge) =>
        ids.has(edge.sourceNodeId) && ids.has(edge.targetNodeId) &&
        ["supports", "refutes", "citation", "appears_in", "created_from"].includes(edge.kind)
      );
      return { nodes: filteredNodes, edges: filteredEdges };
    }
    case "concept_map": {
      const kinds = new Set(["concept", "source", "passage", "project"]);
      const filteredNodes = nodes.filter((node) => kinds.has(node.kind));
      const ids = new Set(filteredNodes.map((node) => node.id));
      const filteredEdges = edges.filter((edge) =>
        ids.has(edge.sourceNodeId) && ids.has(edge.targetNodeId) &&
        ["mentioned_with", "elaboration", "semantic_similarity", "related"].includes(edge.kind)
      );
      return { nodes: filteredNodes, edges: filteredEdges };
    }
    case "contradictions": {
      const tensionEdges = edges.filter((edge) => edge.kind === "contradiction" || edge.kind === "refutes");
      const ids = new Set<string>();
      for (const edge of tensionEdges) {
        ids.add(edge.sourceNodeId);
        ids.add(edge.targetNodeId);
      }
      for (const node of nodes) {
        if (node.kind === "claim" && node.metadata.supportStatus === "conflicting") ids.add(node.id);
      }
      const filteredNodes = nodes.filter((node) => ids.has(node.id));
      const filteredEdges = tensionEdges.filter((edge) => keepNode(edge.sourceNodeId) && keepNode(edge.targetNodeId));
      return { nodes: filteredNodes, edges: filteredEdges };
    }
    case "timeline": {
      const sorted = [...nodes].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
      return { nodes: sorted, edges };
    }
    case "argument_map": {
      const kinds = new Set(["claim", "hypothesis", "passage", "source", "citation", "concept"]);
      const filteredNodes = nodes.filter((node) => kinds.has(node.kind));
      const ids = new Set(filteredNodes.map((node) => node.id));
      const filteredEdges = edges.filter((edge) =>
        ids.has(edge.sourceNodeId) && ids.has(edge.targetNodeId) &&
        ["supports", "refutes", "contradiction", "elaboration", "citation", "related"].includes(edge.kind)
      );
      return { nodes: filteredNodes, edges: filteredEdges };
    }
    case "sankey_provenance": {
      const kinds = new Set(["source", "document", "passage", "claim", "hypothesis", "artifact", "project"]);
      const filteredNodes = nodes.filter((node) => kinds.has(node.kind));
      const ids = new Set(filteredNodes.map((node) => node.id));
      const filteredEdges = edges.filter((edge) =>
        ids.has(edge.sourceNodeId) && ids.has(edge.targetNodeId) &&
        ["appears_in", "created_from", "supports", "citation", "elaboration"].includes(edge.kind)
      );
      return { nodes: filteredNodes, edges: filteredEdges };
    }
    case "adversarial": {
      const tensionEdges = edges.filter((edge) =>
        edge.kind === "contradiction" || edge.kind === "refutes" ||
        (edge.evidenceJson as Record<string, unknown>)?.tentative === true
      );
      const ids = new Set<string>();
      for (const edge of tensionEdges) {
        ids.add(edge.sourceNodeId);
        ids.add(edge.targetNodeId);
      }
      for (const node of nodes) {
        if (node.kind === "claim" && node.metadata.supportStatus === "conflicting") ids.add(node.id);
        if (node.kind === "hypothesis") ids.add(node.id);
      }
      const filteredNodes = nodes.filter((node) => ids.has(node.id));
      return { nodes: filteredNodes, edges: tensionEdges.filter((edge) => ids.has(edge.sourceNodeId) && ids.has(edge.targetNodeId)) };
    }
    case "constellation":
    case "source_clusters":
    case "full_network":
    default:
      return { nodes, edges };
  }
}

function expandNeighborhood(
  nodes: GraphNode[],
  edges: GraphEdge[],
  centerNodeId: string,
  depth: number
) {
  const adjacency = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (!adjacency.has(edge.sourceNodeId)) adjacency.set(edge.sourceNodeId, new Set());
    if (!adjacency.has(edge.targetNodeId)) adjacency.set(edge.targetNodeId, new Set());
    adjacency.get(edge.sourceNodeId)!.add(edge.targetNodeId);
    adjacency.get(edge.targetNodeId)!.add(edge.sourceNodeId);
  }

  const visited = new Set<string>([centerNodeId]);
  let frontier = [centerNodeId];
  for (let hop = 0; hop < depth; hop += 1) {
    const next: string[] = [];
    for (const nodeId of frontier) {
      for (const neighbor of adjacency.get(nodeId) || []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          next.push(neighbor);
        }
      }
    }
    frontier = next;
  }

  const nodeIds = visited;
  return {
    nodes: nodes.filter((node) => nodeIds.has(node.id)),
    edges: edges.filter((edge) => nodeIds.has(edge.sourceNodeId) && nodeIds.has(edge.targetNodeId))
  };
}

export function queryProjectGraph(projectId: string, options: GraphQueryOptions = {}) {
  if (options.viewMode === "constellation" && options.constellationProjectIds?.length) {
    const constellation = buildCrossProjectConstellation([projectId, ...options.constellationProjectIds]);
    return {
      nodes: constellation.nodes as GraphNode[],
      edges: constellation.edges as GraphEdge[],
      stats: {
        nodeCount: constellation.stats.nodeCount,
        edgeCount: constellation.stats.edgeCount,
        kindCounts: constellation.nodes.reduce<Record<string, number>>((counts, node) => {
          counts[node.kind] = (counts[node.kind] || 0) + 1;
          return counts;
        }, {}),
        edgeKindCounts: constellation.edges.reduce<Record<string, number>>((counts, edge) => {
          counts[edge.kind] = (counts[edge.kind] || 0) + 1;
          return counts;
        }, {}),
        viewMode: "constellation" as GraphViewMode
      },
      constellation: constellation.stats
    };
  }

  if (options.sync !== false) {
    syncProjectGraph(projectId);
  }

  const limit = options.limit ?? 200;
  let nodes: GraphNode[];
  let edges: GraphEdge[];

  if (options.asOf) {
    const filtered = filterGraphByAsOf(projectId, options.asOf);
    nodes = filtered.nodes;
    edges = filtered.edges;
  } else {
    nodes = listGraphNodes(projectId);
    edges = listGraphEdges(projectId);
  }

  const viewMode = options.viewMode ?? "full_network";
  ({ nodes, edges } = filterByViewMode(viewMode, nodes, edges));

  if (options.kinds?.length) {
    const allowed = new Set(options.kinds);
    nodes = nodes.filter((node) => allowed.has(node.kind));
  }

  if (typeof options.minConfidence === "number") {
    nodes = nodes.filter((node) => node.confidence >= options.minConfidence!);
  }

  if (options.search?.trim()) {
    const needle = options.search.trim().toLowerCase();
    nodes = nodes.filter((node) => node.label.toLowerCase().includes(needle));
  }

  const nodeIds = new Set(nodes.map((node) => node.id));
  edges = edges.filter((edge) => nodeIds.has(edge.sourceNodeId) && nodeIds.has(edge.targetNodeId));

  if (options.refId && !options.centerNodeId) {
    const match = nodes.find((node) => node.refId === options.refId);
    if (match) options.centerNodeId = match.id;
  }

  if (options.centerNodeId && options.depth) {
    if (nodeIds.has(options.centerNodeId)) {
      ({ nodes, edges } = expandNeighborhood(nodes, edges, options.centerNodeId, options.depth));
    }
  }

  nodes = nodes.slice(0, limit);
  const finalIds = new Set(nodes.map((node) => node.id));
  edges = edges.filter((edge) => finalIds.has(edge.sourceNodeId) && finalIds.has(edge.targetNodeId));

  const kindCounts = nodes.reduce<Record<string, number>>((counts, node) => {
    counts[node.kind] = (counts[node.kind] || 0) + 1;
    return counts;
  }, {});

  const edgeKindCounts = edges.reduce<Record<string, number>>((counts, edge) => {
    counts[edge.kind] = (counts[edge.kind] || 0) + 1;
    return counts;
  }, {});

  return {
    nodes,
    edges,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      kindCounts,
      edgeKindCounts,
      viewMode
    },
    clusters: viewMode === "source_clusters" ? buildSourceClusters(nodes, edges) : undefined,
    sankey: viewMode === "sankey_provenance" ? buildSankeyProvenance(nodes, edges) : undefined,
    argumentMap: viewMode === "argument_map" ? buildArgumentMap(nodes, edges) : undefined
  };
}

function buildSourceClusters(nodes: GraphNode[], edges: GraphEdge[]) {
  const sources = nodes.filter((node) => node.kind === "source");
  return sources.map((source) => {
    const childEdges = edges.filter((edge) => edge.sourceNodeId === source.id && edge.kind === "appears_in");
    const childIds = childEdges.map((edge) => edge.targetNodeId);
    const descendants = new Set<string>(childIds);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const edge of edges) {
        if (descendants.has(edge.sourceNodeId) && edge.kind === "appears_in" && !descendants.has(edge.targetNodeId)) {
          descendants.add(edge.targetNodeId);
          expanded = true;
        }
      }
    }
    return {
      sourceId: source.id,
      label: source.label,
      childNodeIds: [...descendants]
    };
  });
}

export function deleteGraphEdge(edgeId: string) {
  const db = getDb();
  const row = db.prepare("select id from graph_edges where id = ?").get(edgeId) as { id: string } | undefined;
  if (!row) throw new Error("Graph edge not found");
  db.prepare("delete from graph_edges where id = ?").run(edgeId);
  return { deleted: true, id: edgeId };
}

export function deleteGraphNode(nodeId: string) {
  const db = getDb();
  const row = db.prepare("select id, kind from graph_nodes where id = ?").get(nodeId) as { id: string; kind: string } | undefined;
  if (!row) throw new Error("Graph node not found");
  if (row.kind === "project") throw new Error("Cannot delete project root node");
  db.prepare("delete from graph_edges where source_node_id = ? or target_node_id = ?").run(nodeId, nodeId);
  db.prepare("delete from graph_nodes where id = ?").run(nodeId);
  return { deleted: true, id: nodeId };
}

export function updateGraphNode(
  nodeId: string,
  patch: { label?: string; confidence?: number; metadata?: Record<string, unknown> }
) {
  const db = getDb();
  const current = db.prepare("select * from graph_nodes where id = ?").get(nodeId) as Row | undefined;
  if (!current) throw new Error("Graph node not found");
  const parsed = rowGraphNode(current);
  const metadata = { ...parsed.metadata, ...(patch.metadata || {}) };
  db.prepare(`
    update graph_nodes
    set label = ?, confidence = ?, metadata_json = ?
    where id = ?
  `).run(
    patch.label ?? parsed.label,
    patch.confidence ?? parsed.confidence,
    json(metadata),
    nodeId
  );
  return rowGraphNode(db.prepare("select * from graph_nodes where id = ?").get(nodeId) as Row);
}

export function createManualGraphEdge(input: {
  projectId: string;
  sourceNodeId: string;
  targetNodeId: string;
  kind: GraphEdge["kind"];
  weight?: number;
  evidence?: Record<string, unknown>;
}) {
  if (input.sourceNodeId === input.targetNodeId) {
    throw new Error("Cannot link a node to itself");
  }
  const edge = ensureGraphEdge(
    input.projectId,
    input.sourceNodeId,
    input.targetNodeId,
    input.kind,
    input.weight ?? 0.8,
    { ...(input.evidence || {}), manual: true }
  );
  return { edge };
}

export function listGraphViewModes() {
  return { viewModes: GRAPH_VIEW_MODES };
}

export type GraphLayout = Record<string, { x: number; y: number }>;

export function getGraphLayout(projectId: string): GraphLayout {
  const db = getDb();
  const row = db.prepare("select metadata_json from graph_nodes where project_id = ? and kind = 'project' limit 1").get(projectId) as { metadata_json: string } | undefined;
  if (!row) return {};
  const metadata = parseJson(row.metadata_json, {}) as Record<string, unknown>;
  const layout = metadata.layout;
  return layout && typeof layout === "object" ? layout as GraphLayout : {};
}

export function saveGraphLayout(projectId: string, layout: GraphLayout) {
  const db = getDb();
  const row = db.prepare("select id, metadata_json from graph_nodes where project_id = ? and kind = 'project' limit 1").get(projectId) as { id: string; metadata_json: string } | undefined;
  if (!row) throw new Error("Project graph node not found");
  const metadata = { ...parseJson(row.metadata_json, {}), layout };
  db.prepare("update graph_nodes set metadata_json = ? where id = ?").run(json(metadata), row.id);
  return { layout };
}

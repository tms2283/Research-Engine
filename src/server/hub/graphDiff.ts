import type { GraphEdge, GraphNode } from "../../shared/types";
import { getGraphSnapshot } from "./graphTimeTravel";
import { listGraphEdges, listGraphNodes } from "./graph";

function edgeKey(edge: GraphEdge) {
  return `${edge.sourceNodeId}|${edge.kind}|${edge.targetNodeId}`;
}

function nodeKey(node: GraphNode) {
  return `${node.kind}|${node.refId || node.label}`;
}

export function diffProjectGraph(projectId: string, baselineSnapshotId?: string) {
  const currentNodes = listGraphNodes(projectId);
  const currentEdges = listGraphEdges(projectId);

  let baselineNodes: GraphNode[] = [];
  let baselineEdges: GraphEdge[] = [];
  let baselineLabel = "empty";

  if (baselineSnapshotId) {
    const snapshot = getGraphSnapshot(baselineSnapshotId);
    if (snapshot.projectId !== projectId) throw new Error("Snapshot project mismatch");
    baselineNodes = snapshot.nodes as GraphNode[];
    baselineEdges = snapshot.edges as GraphEdge[];
    baselineLabel = snapshot.label;
  }

  const baseNodeKeys = new Map(baselineNodes.map((node) => [nodeKey(node), node]));
  const currNodeKeys = new Map(currentNodes.map((node) => [nodeKey(node), node]));
  const baseEdgeKeys = new Set(baselineEdges.map(edgeKey));
  const currEdgeKeys = new Set(currentEdges.map(edgeKey));

  const addedNodes = currentNodes.filter((node) => !baseNodeKeys.has(nodeKey(node)));
  const removedNodes = baselineNodes.filter((node) => !currNodeKeys.has(nodeKey(node)));
  const addedEdges = currentEdges.filter((edge) => !baseEdgeKeys.has(edgeKey(edge)));
  const removedEdges = baselineEdges.filter((edge) => !currEdgeKeys.has(edgeKey(edge)));

  return {
    baseline: baselineLabel,
    summary: {
      nodesAdded: addedNodes.length,
      nodesRemoved: removedNodes.length,
      edgesAdded: addedEdges.length,
      edgesRemoved: removedEdges.length
    },
    addedNodes: addedNodes.map((node) => ({ id: node.id, kind: node.kind, label: node.label })),
    removedNodes: removedNodes.map((node) => ({ id: node.id, kind: node.kind, label: node.label })),
    addedEdges: addedEdges.map((edge) => ({ id: edge.id, kind: edge.kind, source: edge.sourceNodeId, target: edge.targetNodeId })),
    removedEdges: removedEdges.map((edge) => ({ id: edge.id, kind: edge.kind, source: edge.sourceNodeId, target: edge.targetNodeId }))
  };
}

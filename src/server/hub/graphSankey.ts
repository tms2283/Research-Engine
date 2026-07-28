import type { GraphEdge, GraphNode } from "../../shared/types";

export interface SankeyLink {
  source: string;
  target: string;
  value: number;
  kind: string;
}

export interface SankeyStage {
  id: string;
  label: string;
  kind: string;
}

export function buildSankeyProvenance(nodes: GraphNode[], edges: GraphEdge[]) {
  const stageOrder = ["source", "document", "passage", "claim", "hypothesis", "artifact"];
  const stages: SankeyStage[] = stageOrder
    .filter((kind) => nodes.some((node) => node.kind === kind))
    .map((kind) => ({ id: kind, label: kind.replace("_", " "), kind }));

  const links: SankeyLink[] = [];
  const flowKinds = new Set(["appears_in", "created_from", "supports", "citation", "elaboration"]);

  for (const edge of edges) {
    if (!flowKinds.has(edge.kind)) continue;
    const sourceNode = nodes.find((node) => node.id === edge.sourceNodeId);
    const targetNode = nodes.find((node) => node.id === edge.targetNodeId);
    if (!sourceNode || !targetNode) continue;
    if (sourceNode.kind === targetNode.kind && sourceNode.kind === "passage") continue;
    links.push({
      source: `${sourceNode.kind}:${sourceNode.id}`,
      target: `${targetNode.kind}:${targetNode.id}`,
      value: Math.max(0.3, edge.weight),
      kind: edge.kind
    });
  }

  return { stages, links, nodeLabels: Object.fromEntries(nodes.map((node) => [`${node.kind}:${node.id}`, node.label])) };
}

export function buildArgumentMap(nodes: GraphNode[], edges: GraphEdge[]) {
  const claims = nodes.filter((node) => node.kind === "claim" || node.kind === "hypothesis");
  const arguments_ = claims.map((claim) => {
    const grounds = edges
      .filter((edge) => edge.targetNodeId === claim.id && edge.kind === "supports")
      .map((edge) => nodes.find((node) => node.id === edge.sourceNodeId))
      .filter((node): node is GraphNode => Boolean(node));
    const rebuttals = edges
      .filter((edge) => edge.targetNodeId === claim.id && (edge.kind === "refutes" || edge.kind === "contradiction"))
      .map((edge) => nodes.find((node) => node.id === edge.sourceNodeId))
      .filter((node): node is GraphNode => Boolean(node));
    const warrants = edges
      .filter((edge) => edge.sourceNodeId === claim.id && edge.kind === "elaboration")
      .map((edge) => nodes.find((node) => node.id === edge.targetNodeId))
      .filter((node): node is GraphNode => Boolean(node));

    return {
      claimId: claim.id,
      claim: claim.label,
      kind: claim.kind,
      grounds: grounds.map((node) => ({ id: node.id, label: node.label, kind: node.kind })),
      warrants: warrants.map((node) => ({ id: node.id, label: node.label, kind: node.kind })),
      rebuttals: rebuttals.map((node) => ({ id: node.id, label: node.label, kind: node.kind })),
      backing: grounds.filter((node) => node.kind === "citation" || node.kind === "source"),
      metadata: claim.metadata
    };
  });

  return { arguments: arguments_, toulminLegend: ["claim", "grounds", "warrant", "backing", "rebuttal"] };
}

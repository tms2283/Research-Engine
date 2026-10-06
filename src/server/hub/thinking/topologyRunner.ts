/**
 * Deterministic topology runner for the Thinking Methods Substrate.
 */
import { computeGraphNetworkMetrics, type GraphNetworkMetrics, type StructuralGap, type NodeMetrics } from "../graphMetrics";
import { listGraphEdges, listGraphNodes } from "../graph";

export interface TopologyTargets {
  projectId: string;
  metrics: GraphNetworkMetrics;
  gaps: StructuralGap[];
  bridges: NodeMetrics[];
  /** Human-readable targets for LLM prompts (top gaps). */
  structuralTargets: Array<{
    labelA: string;
    labelB: string;
    communityA: number;
    communityB: number;
    bridgeScore: number;
    rationale: string;
  }>;
  /** Search phrases derived from gap pairs for passage selection. */
  gapQueries: string[];
}

export function runTopologyScan(
  projectId: string,
  options?: { gapLimit?: number; bridgeLimit?: number }
): TopologyTargets {
  const nodes = listGraphNodes(projectId).map((node) => ({
    id: node.id,
    label: node.label,
    kind: node.kind
  }));
  const edges = listGraphEdges(projectId).map((edge) => ({
    id: edge.id,
    sourceId: edge.sourceNodeId,
    targetId: edge.targetNodeId,
    kind: edge.kind
  }));

  const metrics = computeGraphNetworkMetrics(nodes, edges, {
    gapLimit: options?.gapLimit ?? 12,
    bridgeLimit: options?.bridgeLimit ?? 10
  });

  const gaps = metrics.structuralGaps.slice(0, options?.gapLimit ?? 3);
  const bridges = metrics.topBridges.slice(0, options?.bridgeLimit ?? 8);

  const structuralTargets = gaps.map((gap) => ({
    labelA: gap.labelA,
    labelB: gap.labelB,
    communityA: gap.communityA,
    communityB: gap.communityB,
    bridgeScore: gap.bridgeScore,
    rationale: gap.rationale
  }));

  const gapQueries = gaps.map((gap) => `${gap.labelA} ${gap.labelB}`);
  if (gapQueries.length === 0 && bridges.length > 0) {
    gapQueries.push(bridges.slice(0, 3).map((bridge) => bridge.label).join(" "));
  }

  return {
    projectId,
    metrics,
    gaps,
    bridges,
    structuralTargets,
    gapQueries
  };
}

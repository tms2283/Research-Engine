import type { GraphViewMode } from "./graph";
import { listGraphEdges, listGraphNodes } from "./graph";

export interface ViewModeSuggestion {
  viewMode: GraphViewMode;
  diagramType: string;
  confidence: number;
  rationale: string;
  alternatives: Array<{ viewMode: GraphViewMode; rationale: string }>;
}

const DIAGRAM_TYPES: Record<GraphViewMode, string> = {
  full_network: "network_graph",
  provenance_chain: "hierarchy_tree",
  claims_evidence: "bipartite_graph",
  concept_map: "concept_map",
  contradictions: "conflict_diagram",
  timeline: "timeline",
  source_clusters: "clustered_network",
  argument_map: "argument_map",
  sankey_provenance: "sankey",
  adversarial: "conflict_diagram",
  constellation: "constellation"
};

export function suggestGraphViewMode(projectId: string, intent?: string): ViewModeSuggestion {
  const nodes = listGraphNodes(projectId);
  const edges = listGraphEdges(projectId);

  const kindCounts = nodes.reduce<Record<string, number>>((acc, node) => {
    acc[node.kind] = (acc[node.kind] || 0) + 1;
    return acc;
  }, {});

  const edgeKindCounts = edges.reduce<Record<string, number>>((acc, edge) => {
    acc[edge.kind] = (acc[edge.kind] || 0) + 1;
    return acc;
  }, {});

  const claimCount = kindCounts.claim || 0;
  const conceptCount = kindCounts.concept || 0;
  const hypothesisCount = kindCounts.hypothesis || 0;
  const sourceCount = kindCounts.source || 0;
  const passageCount = kindCounts.passage || 0;
  const contradictionEdges = (edgeKindCounts.contradiction || 0) + (edgeKindCounts.refutes || 0);
  const supportEdges = edgeKindCounts.supports || 0;

  const intentLower = (intent || "").toLowerCase();
  if (intentLower.includes("provenance") || intentLower.includes("lineage")) {
    return pack("provenance_chain", 0.92, "Intent targets source lineage", projectId, [
      { viewMode: "sankey_provenance", rationale: "Flow-weighted provenance" }
    ]);
  }
  if (intentLower.includes("argument") || intentLower.includes("toulmin")) {
    return pack("argument_map", 0.9, "Intent targets structured argumentation", projectId, [
      { viewMode: "claims_evidence", rationale: "Evidence bipartite view" }
    ]);
  }
  if (intentLower.includes("contradict") || intentLower.includes("adversar") || intentLower.includes("red team")) {
    return pack("adversarial", 0.88, "Intent targets skeptical review", projectId, [
      { viewMode: "contradictions", rationale: "Conflict-only subgraph" }
    ]);
  }

  const scores: Array<{ viewMode: GraphViewMode; score: number; rationale: string }> = [
    {
      viewMode: "claims_evidence",
      score: claimCount * 2 + supportEdges * 1.5,
      rationale: `${claimCount} claims with ${supportEdges} support edges`
    },
    {
      viewMode: "concept_map",
      score: conceptCount * 2.5 + (edgeKindCounts.mentioned_with || 0),
      rationale: `${conceptCount} concepts with semantic bridges`
    },
    {
      viewMode: "provenance_chain",
      score: sourceCount + passageCount * 0.5,
      rationale: `${sourceCount} sources feeding ${passageCount} passages`
    },
    {
      viewMode: "contradictions",
      score: contradictionEdges * 3,
      rationale: `${contradictionEdges} tension edges detected`
    },
    {
      viewMode: "argument_map",
      score: claimCount * 1.5 + hypothesisCount * 2,
      rationale: `${claimCount} claims and ${hypothesisCount} hypotheses for Toulmin mapping`
    },
    {
      viewMode: "sankey_provenance",
      score: sourceCount * 1.2 + (kindCounts.artifact || 0),
      rationale: "Multi-stage flow from sources to outputs"
    },
    {
      viewMode: "timeline",
      score: nodes.length > 8 ? 1.5 : 0.5,
      rationale: "Chronological layout for temporal review"
    },
    {
      viewMode: "source_clusters",
      score: sourceCount >= 3 ? sourceCount : 0,
      rationale: `${sourceCount} sources benefit from clustering`
    },
    {
      viewMode: "full_network",
      score: nodes.length * 0.3,
      rationale: "Default discovery-oriented network"
    }
  ];

  scores.sort((left, right) => right.score - left.score);
  const best = scores[0];
  const alts = scores.slice(1, 4).filter((item) => item.score > 0).map((item) => ({
    viewMode: item.viewMode,
    rationale: item.rationale
  }));

  const confidence = Math.min(0.95, 0.45 + (best.score / Math.max(1, scores[1]?.score || 1)) * 0.2);
  return pack(best.viewMode, confidence, best.rationale, projectId, alts);
}

function pack(
  viewMode: GraphViewMode,
  confidence: number,
  rationale: string,
  _projectId: string,
  alternatives: Array<{ viewMode: GraphViewMode; rationale: string }>
): ViewModeSuggestion {
  return {
    viewMode,
    diagramType: DIAGRAM_TYPES[viewMode],
    confidence: Math.round(confidence * 100) / 100,
    rationale,
    alternatives
  };
}

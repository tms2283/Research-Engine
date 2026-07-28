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

export type GraphColorScheme =
  | "by_kind"
  | "by_confidence"
  | "by_trust"
  | "by_support"
  | "monochrome";

export type GraphLayoutName =
  | "cose"
  | "circle"
  | "grid"
  | "breadthfirst"
  | "concentric"
  | "preset";

export const GRAPH_VIEW_MODES: Array<{
  id: GraphViewMode;
  label: string;
  description: string;
  diagramType: string;
}> = [
  {
    id: "full_network",
    label: "Full network",
    description: "Force-directed epistemic network of all entities and links.",
    diagramType: "network_graph"
  },
  {
    id: "provenance_chain",
    label: "Provenance chain",
    description: "Hierarchical source → document → passage lineage (sankey-style chain).",
    diagramType: "hierarchy_tree"
  },
  {
    id: "claims_evidence",
    label: "Claims & evidence",
    description: "Claim–citation–passage matrix as an evidence graph.",
    diagramType: "bipartite_graph"
  },
  {
    id: "concept_map",
    label: "Concept map",
    description: "Concepts bridged to sources and passages (concept map / mind map).",
    diagramType: "concept_map"
  },
  {
    id: "contradictions",
    label: "Contradictions",
    description: "Conflict edges and tension nodes for skeptical review.",
    diagramType: "conflict_diagram"
  },
  {
    id: "timeline",
    label: "Timeline",
    description: "Chronological breadth-first layout by ingestion and creation dates.",
    diagramType: "timeline"
  },
  {
    id: "source_clusters",
    label: "Source clusters",
    description: "Compound grouping: each source as a cluster containing its passages.",
    diagramType: "clustered_network"
  },
  {
    id: "argument_map",
    label: "Argument map",
    description: "Toulmin-style claim, grounds, warrant, backing, rebuttal structure.",
    diagramType: "argument_map"
  },
  {
    id: "sankey_provenance",
    label: "Sankey provenance",
    description: "Flow view from sources through documents to claims and artifacts.",
    diagramType: "sankey"
  },
  {
    id: "adversarial",
    label: "Adversarial overlay",
    description: "Red-team view: refutations, contradictions, and weak support highlighted.",
    diagramType: "conflict_diagram"
  },
  {
    id: "constellation",
    label: "Cross-project constellation",
    description: "Galaxy view linking concepts and bridges across multiple projects.",
    diagramType: "constellation"
  }
];

export const GRAPH_COLOR_SCHEMES: Array<{ id: GraphColorScheme; label: string; description: string }> = [
  { id: "by_kind", label: "By entity type", description: "Color nodes by kind (source, passage, claim…)" },
  { id: "by_confidence", label: "By confidence", description: "Green (high) → amber → red (low confidence)" },
  { id: "by_trust", label: "By trust", description: "Primary sources vs secondary vs inferred" },
  { id: "by_support", label: "By support status", description: "Claims colored by supported / conflicting / weak" },
  { id: "monochrome", label: "Monochrome", description: "Professional neutral palette for export" }
];

export const GRAPH_LAYOUTS: Array<{ id: GraphLayoutName; label: string; description: string }> = [
  { id: "cose", label: "Force-directed", description: "Organic layout — best for discovery" },
  { id: "circle", label: "Radial ring", description: "Circular layout for overview" },
  { id: "grid", label: "Grid", description: "Structured grid for comparison" },
  { id: "breadthfirst", label: "Hierarchy", description: "Top-down tree / timeline flow" },
  { id: "concentric", label: "Concentric", description: "Hub-and-spoke by node degree" },
  { id: "preset", label: "Saved positions", description: "Your manually arranged layout" }
];

export const GRAPH_EDGE_KINDS = [
  "related",
  "supports",
  "refutes",
  "contradiction",
  "citation",
  "semantic_similarity",
  "appears_in",
  "mentioned_with",
  "elaboration",
  "created_from",
  "prerequisite"
] as const;

export const GRAPH_NODE_KINDS = [
  "project",
  "source",
  "document",
  "passage",
  "selection",
  "note",
  "concept",
  "claim",
  "hypothesis",
  "artifact",
  "task",
  "entity"
] as const;

const KIND_COLORS: Record<string, string> = {
  project: "#0f766e",
  source: "#2563eb",
  document: "#0891b2",
  passage: "#1f9d8a",
  selection: "#e6aa24",
  note: "#ca8a04",
  concept: "#d46c52",
  claim: "#7c3aed",
  hypothesis: "#be185d",
  artifact: "#6c7ee1",
  task: "#64748b",
  entity: "#94a3b8"
};

const TRUST_COLORS: Record<string, string> = {
  primary_source: "#15803d",
  web_secondary: "#2563eb",
  derived_summary: "#7c3aed",
  user_note: "#ca8a04",
  model_inference: "#d97706",
  unverified_claim: "#dc2626"
};

const SUPPORT_COLORS: Record<string, string> = {
  supported: "#15803d",
  weak: "#d97706",
  unsupported: "#dc2626",
  conflicting: "#be123c",
  needs_verification: "#64748b"
};

export function confidenceColor(confidence: number): string {
  if (confidence >= 0.8) return "#15803d";
  if (confidence >= 0.6) return "#1f9d8a";
  if (confidence >= 0.4) return "#d97706";
  return "#dc2626";
}

export function nodeColor(
  scheme: GraphColorScheme,
  kind: string,
  metadata: Record<string, unknown>,
  confidence: number
): string {
  if (scheme === "monochrome") return "#475569";
  if (scheme === "by_confidence") return confidenceColor(confidence);
  if (scheme === "by_trust" && typeof metadata.trustLabel === "string") {
    return TRUST_COLORS[metadata.trustLabel] || KIND_COLORS[kind] || "#64748b";
  }
  if (scheme === "by_support" && kind === "claim" && typeof metadata.supportStatus === "string") {
    return SUPPORT_COLORS[metadata.supportStatus] || "#7c3aed";
  }
  return KIND_COLORS[kind] || "#64748b";
}

import type { StylesheetJson } from "cytoscape";

export function cytoscapeStyles(colorScheme: GraphColorScheme): StylesheetJson {
  void colorScheme;
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const labelColor = dark ? "#e6ede9" : "#18211f";
  const nodeBorder = dark ? "#2b3531" : "#ffffff";
  const edgeColor = dark ? "#6b7f76" : "#94a3b8";
  const compoundBg = dark ? "#3d4a44" : "#cbd5e1";
  return [
    {
      selector: "node",
      style: {
        label: "data(label)",
        color: labelColor,
        "font-size": 10,
        "text-valign": "bottom",
        "text-halign": "center",
        "text-margin-y": 6,
        "text-max-width": 90,
        "text-wrap": "ellipsis" as const,
        width: "mapData(weight, 0.5, 1, 22, 42)",
        height: "mapData(weight, 0.5, 1, 22, 42)",
        "background-color": "data(color)",
        "border-width": 2,
        "border-color": nodeBorder
      }
    },
    {
      selector: "node:selected",
      style: {
        "border-color": "#7c3aed",
        "border-width": 3
      }
    },
    {
      selector: "node[kind = 'project']",
      style: { shape: "round-rectangle", width: 48, height: 36 }
    },
    {
      selector: "node[kind = 'concept']",
      style: { shape: "hexagon" }
    },
    {
      selector: "node[kind = 'claim']",
      style: { shape: "diamond" }
    },
    {
      selector: "node[kind = 'hypothesis']",
      style: { shape: "octagon", "border-color": "#be185d" }
    },
    {
      selector: "node[kind = 'artifact']",
      style: { shape: "round-rectangle" }
    },
    {
      selector: "node[kind = 'source']",
      style: { shape: "ellipse", width: 40, height: 40 }
    },
    {
      selector: "$node > node",
      style: {
        "background-opacity": 0.12,
        "background-color": compoundBg,
        label: "data(label)",
        "text-valign": "top",
        "font-size": 11,
        "font-weight": "bold"
      }
    },
    {
      selector: "edge",
      style: {
        width: "mapData(weight, 0.3, 1, 1.5, 4)",
        "line-color": edgeColor,
        "target-arrow-color": edgeColor,
        "target-arrow-shape": "triangle",
        "curve-style": "bezier",
        opacity: 0.72,
        label: "data(label)",
        "font-size": 8,
        "text-rotation": "autorotate",
        "text-margin-y": -8
      }
    },
    {
      selector: "edge[kind = 'contradiction'], edge[kind = 'refutes']",
      style: {
        "line-color": "#dc2626",
        "target-arrow-color": "#dc2626",
        "line-style": "dashed"
      }
    },
    {
      selector: "edge[kind = 'supports']",
      style: {
        "line-color": "#15803d",
        "target-arrow-color": "#15803d"
      }
    },
    {
      selector: "edge[kind = 'semantic_similarity']",
      style: {
        "line-color": "#7c3aed",
        "target-arrow-color": "#7c3aed",
        "line-style": "dotted"
      }
    },
    {
      selector: "edge[kind = 'appears_in'], edge[kind = 'created_from']",
      style: {
        "line-color": "#94a3b8",
        opacity: 0.45
      }
    },
    {
      selector: "edge:selected",
      style: {
        width: 4,
        opacity: 1
      }
    }
  ] as StylesheetJson;
}

export function layoutConfig(name: GraphLayoutName, roots?: string[]) {
  switch (name) {
    case "circle":
      return { name: "circle", animate: true, fit: true, padding: 48 };
    case "grid":
      return { name: "grid", animate: true, fit: true, padding: 48 };
    case "breadthfirst":
      return { name: "breadthfirst", directed: true, animate: true, fit: true, padding: 48, roots: roots?.length ? roots : undefined };
    case "concentric":
      return { name: "concentric", animate: true, fit: true, padding: 48, concentric: (node: { degree: () => number }) => node.degree() };
    case "preset":
      return { name: "preset" };
    default:
      return { name: "cose", animate: true, fit: true, padding: 48, nodeRepulsion: 8000, idealEdgeLength: 90 };
  }
}

export { KIND_COLORS, TRUST_COLORS, SUPPORT_COLORS };

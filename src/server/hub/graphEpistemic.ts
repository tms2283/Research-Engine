import { getDb } from "../db/index";
import { rowGraphEdge, rowGraphNode, Row } from "./common";

export interface EdgeExplanation {
  edgeId: string;
  kind: string;
  summary: string;
  provenance: string;
  evidence: Record<string, unknown>;
  sourceLabel?: string;
  targetLabel?: string;
  confidence: "high" | "medium" | "low" | "manual";
  inspectHints: string[];
}

export function explainGraphEdge(edgeId: string): EdgeExplanation {
  const db = getDb();
  const edgeRow = db.prepare("select * from graph_edges where id = ?").get(edgeId) as Row | undefined;
  if (!edgeRow) throw new Error("Graph edge not found");

  const edge = rowGraphEdge(edgeRow);
  const source = rowGraphNode(db.prepare("select * from graph_nodes where id = ?").get(edge.sourceNodeId) as Row);
  const target = rowGraphNode(db.prepare("select * from graph_nodes where id = ?").get(edge.targetNodeId) as Row);
  const evidence = edge.evidenceJson || {};

  const manual = Boolean(evidence.manual);
  const syncOrigin = typeof evidence.syncOrigin === "string" ? evidence.syncOrigin : null;
  const insightId = typeof evidence.insightId === "string" ? evidence.insightId : null;
  const passageId = typeof evidence.passageId === "string" ? evidence.passageId : null;
  const claimId = typeof evidence.claimId === "string" ? evidence.claimId : null;

  let provenance = "Derived from project graph sync.";
  let confidence: EdgeExplanation["confidence"] = "medium";
  const inspectHints: string[] = [];

  if (manual) {
    provenance = "User-created manual link in Knowledge Graph.";
    confidence = "manual";
    inspectHints.push("This edge was asserted by you — verify against sources if used in synthesis.");
  } else if (insightId) {
    provenance = `Materialized from Insight Lab report ${insightId}.`;
    confidence = "medium";
    inspectHints.push("Open Insight Lab history to review the synthesis that created this bridge.");
  } else if (syncOrigin) {
    provenance = `Auto-synced via ${syncOrigin}.`;
    confidence = "high";
  }

  switch (edge.kind) {
    case "supports":
      provenance = passageId
        ? `${provenance} Passage ${passageId} supports claim.`
        : `${provenance} Evidence supports target claim.`;
      inspectHints.push("Open Reader on the supporting passage to verify wording.");
      break;
    case "refutes":
    case "contradiction":
      provenance = `${provenance} Tension edge — skeptical review recommended.`;
      confidence = "medium";
      inspectHints.push("Compare both nodes in Reader; check support status on claims.");
      break;
    case "semantic_similarity":
      provenance = `${provenance} Embedding similarity bridge (non-causal).`;
      confidence = "low";
      inspectHints.push("Similarity ≠ causation — confirm relevance before citing.");
      break;
    case "appears_in":
    case "created_from":
      provenance = `${provenance} Structural containment / derivation.`;
      confidence = "high";
      break;
    case "citation":
      provenance = claimId
        ? `${provenance} Citation link for claim ${claimId}.`
        : `${provenance} Bibliographic citation edge.`;
      break;
    default:
      break;
  }

  const summary = `${source.label} —[${edge.kind}]→ ${target.label} (weight ${edge.weight.toFixed(2)})`;

  return {
    edgeId: edge.id,
    kind: edge.kind,
    summary,
    provenance,
    evidence,
    sourceLabel: source.label,
    targetLabel: target.label,
    confidence,
    inspectHints
  };
}

export function explainGraphEdgeBatch(projectId: string, edgeIds?: string[]) {
  const db = getDb();
  const rows = edgeIds?.length
    ? edgeIds.map((id) => db.prepare("select id from graph_edges where id = ? and project_id = ?").get(id, projectId)).filter(Boolean)
    : db.prepare("select id from graph_edges where project_id = ? limit 50").all(projectId);

  return {
    explanations: (rows as Array<{ id: string }>).map((row) => explainGraphEdge(row.id))
  };
}

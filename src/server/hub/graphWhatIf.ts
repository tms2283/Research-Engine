import { getDb, json } from "../db/index";
import { hybridSearch } from "./retrieval";
import { ensureGraphEdge } from "./graph";

export async function validateWhatIfEdge(input: {
  projectId: string;
  sourceNodeId: string;
  targetNodeId: string;
  kind: string;
  hypothesis?: string;
}) {
  const query = input.hypothesis || "relationship between selected graph nodes";
  const passages = await hybridSearch({ projectId: input.projectId, query, limit: 6 });
  const topScore = passages[0]?.score ?? 0;
  const tentative = ensureGraphEdge(
    input.projectId,
    input.sourceNodeId,
    input.targetNodeId,
    input.kind as "related",
    Math.min(0.55, topScore),
    {
      tentative: true,
      whatIf: true,
      validationQuery: query,
      retrievalHits: passages.length,
      topScore,
      passageIds: passages.map((item) => item.passageId)
    }
  );

  return {
    edge: tentative,
    validation: {
      supported: topScore >= 0.35,
      confidence: topScore,
      passages: passages.slice(0, 4),
      recommendation: topScore >= 0.5
        ? "Retrieval supports this link — consider confirming as manual edge."
        : topScore >= 0.35
          ? "Weak retrieval signal — treat as speculative."
          : "No retrieval support — link remains tentative only."
    }
  };
}

export function confirmWhatIfEdge(projectId: string, edgeId: string) {
  const db = getDb();
  const row = db.prepare("select * from graph_edges where id = ? and project_id = ?").get(edgeId, projectId) as Record<string, unknown> | undefined;
  if (!row) throw new Error("Edge not found");
  const evidence = JSON.parse(String(row.evidence_json || "{}")) as Record<string, unknown>;
  if (!evidence.whatIf) throw new Error("Edge is not a what-if tentative link");
  const updated = { ...evidence, tentative: false, whatIf: false, confirmedAt: new Date().toISOString(), manual: true };
  db.prepare("update graph_edges set weight = ?, evidence_json = ? where id = ?").run(0.85, json(updated), edgeId);
  return { confirmed: true, edgeId };
}

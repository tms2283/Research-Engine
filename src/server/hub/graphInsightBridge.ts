import { ensureGraphEdge, ensureGraphNode } from "./graph";
import { getInsightReport } from "./insightPersistence";
import { syncProjectGraph } from "./graphSync";

function resolveRefNode(projectId: string, ref: string) {
  const normalized = ref.replace(/^\[|\]$/g, "").trim();
  const byPassage = ensureGraphNode(projectId, {
    kind: "passage",
    label: `Passage ${normalized}`,
    refId: normalized.startsWith("psg_") ? normalized : undefined,
    metadata: { insightRef: ref }
  });
  if (byPassage.refId) return byPassage;

  return ensureGraphNode(projectId, {
    kind: "concept",
    label: normalized,
    metadata: { insightRef: ref, bridgeConcept: true }
  });
}

export function materializeInsightToGraph(insightId: string) {
  const report = getInsightReport(insightId);
  const projectId = report.projectId;
  const created: { nodes: number; edges: number } = { nodes: 0, edges: 0 };

  const insightNode = ensureGraphNode(projectId, {
    kind: "artifact",
    label: `Insight: ${report.prompt.slice(0, 60)}${report.prompt.length > 60 ? "…" : ""}`,
    refId: report.id,
    metadata: {
      type: "insight_report",
      mode: report.mode,
      groundingScore: report.groundingScore,
      frameworks: report.frameworks
    }
  });
  created.nodes += 1;

  for (const connection of report.connections) {
    const fromNode = resolveRefNode(projectId, connection.fromRef);
    const toNode = resolveRefNode(projectId, connection.toRef);
    ensureGraphEdge(projectId, fromNode.id, toNode.id, "related", connection.novelty === "breakthrough" ? 0.95 : connection.novelty === "surprising" ? 0.8 : 0.65, {
      insightId: report.id,
      bridge: connection.bridge,
      novelty: connection.novelty,
      syncOrigin: "insight_materialize"
    });
    ensureGraphEdge(projectId, insightNode.id, fromNode.id, "created_from", 0.7, { insightId: report.id });
    ensureGraphEdge(projectId, insightNode.id, toNode.id, "created_from", 0.7, { insightId: report.id });
    created.edges += 3;
  }

  for (const hypothesis of report.hypotheses) {
    const hypNode = ensureGraphNode(projectId, {
      kind: "hypothesis",
      label: hypothesis.statement.slice(0, 120),
      metadata: {
        falsificationTest: hypothesis.falsificationTest,
        novelty: hypothesis.novelty,
        supportingRefs: hypothesis.supportingRefs,
        contraryRefs: hypothesis.contraryRefs,
        insightId: report.id
      },
      confidence: hypothesis.novelty === "breakthrough" ? 0.75 : 0.6
    });
    created.nodes += 1;
    ensureGraphEdge(projectId, insightNode.id, hypNode.id, "elaboration", 0.85, {
      insightId: report.id,
      syncOrigin: "insight_hypothesis"
    });
    created.edges += 1;

    for (const ref of hypothesis.supportingRefs) {
      const supportNode = resolveRefNode(projectId, ref);
      ensureGraphEdge(projectId, supportNode.id, hypNode.id, "supports", 0.7, {
        insightId: report.id,
        syncOrigin: "insight_hypothesis_support"
      });
      created.edges += 1;
    }
    for (const ref of hypothesis.contraryRefs) {
      const contraNode = resolveRefNode(projectId, ref);
      ensureGraphEdge(projectId, contraNode.id, hypNode.id, "refutes", 0.65, {
        insightId: report.id,
        syncOrigin: "insight_hypothesis_contra"
      });
      created.edges += 1;
    }
  }

  syncProjectGraph(projectId);
  return { insightId, projectId, materialized: created };
}

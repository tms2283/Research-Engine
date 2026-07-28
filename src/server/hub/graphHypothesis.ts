import { ensureGraphEdge, ensureGraphNode, listGraphNodes } from "./graph";

export function createHypothesisNode(input: {
  projectId: string;
  statement: string;
  falsificationTest?: string;
  supportingNodeIds?: string[];
  contraryNodeIds?: string[];
  novelty?: "incremental" | "surprising" | "breakthrough";
}) {
  const node = ensureGraphNode(input.projectId, {
    kind: "hypothesis",
    label: input.statement.slice(0, 200),
    metadata: {
      falsificationTest: input.falsificationTest,
      novelty: input.novelty || "incremental",
      userAuthored: true
    },
    confidence: input.novelty === "breakthrough" ? 0.7 : 0.55
  });

  for (const supportId of input.supportingNodeIds || []) {
    ensureGraphEdge(input.projectId, supportId, node.id, "supports", 0.75, {
      manual: false,
      syncOrigin: "hypothesis_create"
    });
  }
  for (const contraId of input.contraryNodeIds || []) {
    ensureGraphEdge(input.projectId, contraId, node.id, "refutes", 0.7, {
      manual: false,
      syncOrigin: "hypothesis_create"
    });
  }

  return { node };
}

export function listHypothesisNodes(projectId: string) {
  return {
    hypotheses: listGraphNodes(projectId).filter((node) => node.kind === "hypothesis")
  };
}

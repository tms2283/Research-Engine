import { z } from "zod";
import { generateAutoResearchOutline } from "./autoResearch";
import { computeGraphNetworkMetrics } from "./graphMetrics";
import { listGraphNodes, listGraphEdges } from "./graph";
import { addResearchLineNode, createResearchLine, pinToResearchLine, resolveActiveResearchLineId } from "./researchLines";
import { agentBudgetSchema } from "../../shared/contracts";

export const gapCloseSchema = z.object({
  projectId: z.string().min(1),
  /** Prefer an explicit structural gap pair; otherwise use top graph gap. */
  labelA: z.string().min(1).max(200).optional(),
  labelB: z.string().min(1).max(200).optional(),
  researchLineId: z.string().min(1).optional(),
  createLineIfMissing: z.boolean().default(true),
  budget: agentBudgetSchema.optional(),
  clientOpId: z.string().min(4).max(120).optional()
});

/**
 * Gap → Auto Research outline closed loop (invention from ultimate-app plan).
 * Does not claim sources were gathered — returns a plan + line updates.
 */
export async function closeStructuralGap(input: unknown) {
  const parsed = gapCloseSchema.parse(input);
  const nodes = listGraphNodes(parsed.projectId).map((node) => ({ id: node.id, label: node.label, kind: node.kind }));
  const edges = listGraphEdges(parsed.projectId).map((edge) => ({
    id: edge.id,
    sourceId: edge.sourceNodeId,
    targetId: edge.targetNodeId,
    kind: edge.kind
  }));
  const metrics = computeGraphNetworkMetrics(nodes, edges);
  const gap = parsed.labelA && parsed.labelB
    ? metrics.structuralGaps.find((item) =>
      (item.labelA === parsed.labelA && item.labelB === parsed.labelB)
      || (item.labelA === parsed.labelB && item.labelB === parsed.labelA)
    ) ?? {
      labelA: parsed.labelA,
      labelB: parsed.labelB,
      rationale: `User-specified gap between ${parsed.labelA} and ${parsed.labelB}`,
      bridgeScore: 0,
      nodeAId: "",
      nodeBId: "",
      communityA: 0,
      communityB: 0
    }
    : metrics.structuralGaps[0];

  if (!gap) {
    return {
      status: "no_gap" as const,
      message: "No structural gaps detected in the project graph. Add more concept/claim nodes or run Insight synthesis first.",
      outline: null,
      researchLineId: null,
      delta: { nodesAdded: 0, pinsAdded: 0 }
    };
  }

  const topic = `Bridge: ${gap.labelA} ↔ ${gap.labelB}`;
  const generated = await generateAutoResearchOutline({
    projectId: parsed.projectId,
    topic,
    preset: "medium"
  });

  let lineId = resolveActiveResearchLineId(parsed.projectId, parsed.researchLineId);
  let nodesAdded = 0;
  if (!lineId && parsed.createLineIfMissing) {
    const created = createResearchLine({
      projectId: parsed.projectId,
      title: topic.slice(0, 120),
      goal: gap.rationale,
      budget: parsed.budget
    });
    lineId = created.line.id;
  }

  if (lineId) {
    const gapNode = addResearchLineNode(lineId, {
      kind: "gap",
      content: `${gap.rationale} (bridge score ${gap.bridgeScore.toFixed(3)})`,
      source: "tool",
      status: "open",
      clientOpId: parsed.clientOpId ? `${parsed.clientOpId}-gap` : undefined
    });
    if (gapNode.created) nodesAdded += 1;
    for (const [index, node] of generated.outline.nodes.slice(0, 8).entries()) {
      const added = addResearchLineNode(lineId, {
        kind: "outline_item",
        content: node.label,
        source: "tool",
        status: "pending",
        clientOpId: parsed.clientOpId ? `${parsed.clientOpId}-out-${index}` : undefined
      });
      if (added.created) nodesAdded += 1;
    }
    if (gap.nodeAId) {
      pinToResearchLine(lineId, { refKind: "graph_node", refId: gap.nodeAId, pinnedBy: "tool", clientOpId: parsed.clientOpId ? `${parsed.clientOpId}-a` : undefined });
    }
    if (gap.nodeBId) {
      pinToResearchLine(lineId, { refKind: "graph_node", refId: gap.nodeBId, pinnedBy: "tool", clientOpId: parsed.clientOpId ? `${parsed.clientOpId}-b` : undefined });
    }
  }

  return {
    status: "planned" as const,
    message: "Drafted Auto Research outline for the structural gap. Start the run from Auto Research to gather sources — coverage tiers were not searched yet.",
    gap: {
      labelA: gap.labelA,
      labelB: gap.labelB,
      rationale: gap.rationale,
      bridgeScore: gap.bridgeScore
    },
    topic,
    outline: generated.outline,
    outlineCoverage: generated.coverage,
    researchLineId: lineId,
    delta: { nodesAdded, pinsAdded: gap.nodeAId && gap.nodeBId ? 2 : 0 },
    next: {
      surface: "auto-research",
      prefillTopic: topic
    }
  };
}

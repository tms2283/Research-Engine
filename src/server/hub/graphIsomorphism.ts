import { listGraphNodes } from "./graph";
import { buildCrossProjectConstellation } from "./graphConstellation";

export interface IsomorphismMatch {
  pattern: string;
  projectIds: string[];
  sharedLabels: string[];
  confidence: number;
  rationale: string;
}

export function scoutCrossProjectIsomorphisms(projectIds: string[]) {
  const constellation = buildCrossProjectConstellation(projectIds);
  const bridgeEdges = constellation.edges.filter((edge) => edge.kind === "semantic_similarity");

  const byLabel = new Map<string, Set<string>>();
  for (const node of constellation.nodes) {
    if (node.kind === "project") continue;
    const key = node.label.trim().toLowerCase();
    if (!byLabel.has(key)) byLabel.set(key, new Set());
    byLabel.get(key)!.add(node.projectId);
  }

  const matches: IsomorphismMatch[] = [];
  for (const [label, projects] of byLabel) {
    if (projects.size < 2) continue;
    matches.push({
      pattern: `shared_concept:${label}`,
      projectIds: [...projects],
      sharedLabels: [label],
      confidence: Math.min(0.95, 0.5 + projects.size * 0.15),
      rationale: `Concept "${label}" appears across ${projects.size} projects — potential structural isomorphism.`
    });
  }

  const hypothesisCounts = projectIds.map((projectId) => ({
    projectId,
    count: listGraphNodes(projectId).filter((node) => node.kind === "hypothesis").length
  }));
  const activeHyp = hypothesisCounts.filter((item) => item.count >= 2);
  if (activeHyp.length >= 2) {
    matches.push({
      pattern: "parallel_hypothesis_work",
      projectIds: activeHyp.map((item) => item.projectId),
      sharedLabels: [],
      confidence: 0.65,
      rationale: "Multiple projects contain active hypothesis nodes — compare falsification tests."
    });
  }

  return {
    matches: matches.sort((left, right) => right.confidence - left.confidence),
    bridgeCount: bridgeEdges.length,
    scannedProjects: projectIds.length
  };
}

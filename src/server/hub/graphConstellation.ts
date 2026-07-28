import { listGraphEdges, listGraphNodes } from "./graph";
import { listProjects } from "./projects";

export async function suggestConstellationProjects(projectId: string, limit = 4) {
  const allProjects = await listProjects();
  const others = allProjects.filter((project) => project.id !== projectId && !project.archivedAt);
  const scored = others.map((project) => {
    const constellation = buildCrossProjectConstellation([projectId, project.id]);
    return {
      projectId: project.id,
      name: project.name,
      bridgeCount: constellation.stats.bridgeCount
    };
  }).filter((item) => item.bridgeCount > 0)
    .sort((left, right) => right.bridgeCount - left.bridgeCount);

  if (scored.length > 0) {
    return { suggestions: scored.slice(0, limit) };
  }

  return {
    suggestions: others.slice(0, Math.min(2, limit)).map((project) => ({
      projectId: project.id,
      name: project.name,
      bridgeCount: 0,
      reason: "Ingest sources in both projects to discover cross-project bridges"
    }))
  };
}

export function buildCrossProjectConstellation(projectIds: string[]) {
  const projects = projectIds.slice(0, 8);
  const nodes: Array<{
    id: string;
    label: string;
    kind: string;
    projectId: string;
    confidence: number;
    metadata: Record<string, unknown>;
  }> = [];
  const edges: Array<{
    id: string;
    sourceNodeId: string;
    targetNodeId: string;
    kind: string;
    weight: number;
    evidenceJson: Record<string, unknown>;
  }> = [];

  const conceptIndex = new Map<string, string[]>();

  for (const projectId of projects) {
    const projectNodes = listGraphNodes(projectId);
    const projectNode = projectNodes.find((node) => node.kind === "project");
    if (projectNode) {
      nodes.push({
        id: `const_${projectNode.id}`,
        label: projectNode.label,
        kind: "project",
        projectId,
        confidence: 1,
        metadata: { constellationHub: true }
      });
    }

    for (const node of projectNodes) {
      if (!["concept", "hypothesis", "claim"].includes(node.kind)) continue;
      const globalId = `const_${projectId}_${node.id}`;
      nodes.push({
        id: globalId,
        label: node.label,
        kind: node.kind,
        projectId,
        confidence: node.confidence,
        metadata: { ...node.metadata, originalNodeId: node.id }
      });

      const key = node.label.trim().toLowerCase();
      if (!conceptIndex.has(key)) conceptIndex.set(key, []);
      conceptIndex.get(key)!.push(globalId);

      if (projectNode) {
        edges.push({
          id: `const_edge_${globalId}_hub`,
          sourceNodeId: `const_${projectNode.id}`,
          targetNodeId: globalId,
          kind: "appears_in",
          weight: 0.5,
          evidenceJson: { constellation: true }
        });
      }
    }
  }

  for (const [, ids] of conceptIndex) {
    if (ids.length < 2) continue;
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        edges.push({
          id: `const_bridge_${ids[i]}_${ids[j]}`,
          sourceNodeId: ids[i],
          targetNodeId: ids[j],
          kind: "semantic_similarity",
          weight: 0.85,
          evidenceJson: { constellation: true, bridge: "cross_project_label_match" }
        });
      }
    }
  }

  return {
    projectIds: projects,
    nodes,
    edges,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      bridgeCount: edges.filter((edge) => edge.kind === "semantic_similarity").length
    }
  };
}

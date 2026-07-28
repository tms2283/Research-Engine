import { getDb, parseJson } from "../db/index";
import { listGraphEdges, listGraphNodes } from "./graph";

export function getGraphAgentWorkspace(projectId: string) {
  const db = getDb();
  const runs = db.prepare(`
    select id, goal, status, budget_json, created_at
    from agent_runs
    where project_id = ?
    order by created_at desc
    limit 12
  `).all(projectId) as Array<Record<string, unknown>>;

  const nodes = listGraphNodes(projectId);
  const edges = listGraphEdges(projectId);
  const insightNodes = nodes.filter((node) => node.metadata.type === "insight_report" || node.kind === "hypothesis");
  const agentAnnotations = runs.map((run) => {
    const budget = parseJson(String(run.budget_json || "{}"), {}) as Record<string, unknown>;
    const frameworks = Array.isArray(budget.frameworks) ? budget.frameworks : [];
    const focus = typeof budget.focus === "string" ? budget.focus : null;
    return {
      runId: String(run.id),
      agentType: "pipeline",
      status: String(run.status),
      createdAt: String(run.created_at),
      goal: typeof run.goal === "string" ? run.goal : "",
      frameworks,
      focus,
      suggestedNodeIds: insightNodes.slice(0, 5).map((node) => node.id)
    };
  });

  const openTasks = nodes.filter((node) => node.kind === "task");
  const tensionEdges = edges.filter((edge) => edge.kind === "contradiction" || edge.kind === "refutes");

  return {
    projectId,
    agentAnnotations,
    workspaceHints: [
      tensionEdges.length > 0 ? `${tensionEdges.length} tension edges — assign adversarial agent` : null,
      insightNodes.length > 0 ? `${insightNodes.length} insight/hypothesis nodes — assign synthesizer` : null,
      openTasks.length > 0 ? `${openTasks.length} task nodes in graph` : null
    ].filter(Boolean),
    focusNodes: insightNodes.slice(0, 8).map((node) => ({
      id: node.id,
      kind: node.kind,
      label: node.label
    }))
  };
}

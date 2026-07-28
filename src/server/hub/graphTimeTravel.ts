import { getDb, json, nowIso, parseJson } from "../db/index";
import { id, Row } from "./common";
import { listGraphEdges, listGraphNodes } from "./graph";

export function filterGraphByAsOf(projectId: string, asOf: string) {
  const cutoff = new Date(asOf).toISOString();
  const nodes = listGraphNodes(projectId).filter((node) => node.createdAt <= cutoff);
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = listGraphEdges(projectId).filter(
    (edge) => edge.createdAt <= cutoff && nodeIds.has(edge.sourceNodeId) && nodeIds.has(edge.targetNodeId)
  );
  return { asOf: cutoff, nodes, edges, nodeCount: nodes.length, edgeCount: edges.length };
}

export function saveGraphSnapshot(projectId: string, label?: string) {
  const db = getDb();
  const snapshotId = id("gsn");
  const timestamp = nowIso();
  const nodes = listGraphNodes(projectId);
  const edges = listGraphEdges(projectId);
  db.prepare(`
    insert into graph_snapshots (id, project_id, label, nodes_json, edges_json, created_at)
    values (?, ?, ?, ?, ?, ?)
  `).run(snapshotId, projectId, label || `Snapshot ${timestamp}`, json(nodes), json(edges), timestamp);
  return { snapshotId, createdAt: timestamp, nodeCount: nodes.length, edgeCount: edges.length };
}

export function listGraphSnapshots(projectId: string) {
  const db = getDb();
  const rows = db.prepare(`
    select id, label, created_at,
      json_array_length(nodes_json) as node_count,
      json_array_length(edges_json) as edge_count
    from graph_snapshots
    where project_id = ?
    order by created_at desc
    limit 30
  `).all(projectId) as Array<Record<string, unknown>>;
  return {
    snapshots: rows.map((row) => ({
      id: String(row.id),
      label: String(row.label),
      createdAt: String(row.created_at),
      nodeCount: Number(row.node_count || 0),
      edgeCount: Number(row.edge_count || 0)
    }))
  };
}

export function getGraphSnapshot(snapshotId: string) {
  const db = getDb();
  const row = db.prepare("select * from graph_snapshots where id = ?").get(snapshotId) as Row | undefined;
  if (!row) throw new Error("Graph snapshot not found");
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    label: String(r.label),
    createdAt: String(r.created_at),
    nodes: parseJson(String(r.nodes_json), []),
    edges: parseJson(String(r.edges_json), [])
  };
}

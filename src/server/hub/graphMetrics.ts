/**
 * Epistemic graph network metrics (InfraNodus-inspired, Tier B).
 *
 * Pure TypeScript — no graphology dependency. Computes:
 * - degree + Brandes betweenness centrality (bridge nodes)
 * - label-propagation communities (topical clusters)
 * - structural gaps: high-betweenness pairs in different communities with no edge
 *
 * These replace label-match "bridges" with topology-derived signals the Concierge
 * and Graph surface can cite honestly.
 */

export interface MetricNode {
  id: string;
  label: string;
  kind?: string;
}

export interface MetricEdge {
  id: string;
  sourceId: string;
  targetId: string;
  kind?: string;
}

export interface NodeMetrics {
  nodeId: string;
  label: string;
  kind?: string;
  degree: number;
  betweenness: number;
  communityId: number;
}

export interface StructuralGap {
  nodeAId: string;
  nodeBId: string;
  labelA: string;
  labelB: string;
  communityA: number;
  communityB: number;
  /** Combined betweenness — higher = more valuable bridge to investigate. */
  bridgeScore: number;
  rationale: string;
}

export interface GraphNetworkMetrics {
  nodeCount: number;
  edgeCount: number;
  communityCount: number;
  modularityApprox: number;
  topicalDiversity: number;
  nodes: NodeMetrics[];
  topBridges: NodeMetrics[];
  structuralGaps: StructuralGap[];
}

function buildAdjacency(nodes: MetricNode[], edges: MetricEdge[]): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const node of nodes) adj.set(node.id, new Set());
  for (const edge of edges) {
    if (!adj.has(edge.sourceId) || !adj.has(edge.targetId)) continue;
    if (edge.sourceId === edge.targetId) continue;
    adj.get(edge.sourceId)!.add(edge.targetId);
    adj.get(edge.targetId)!.add(edge.sourceId);
  }
  return adj;
}

/** Brandes betweenness for undirected graphs; normalized by (n-1)(n-2). */
export function betweennessCentrality(adj: Map<string, Set<string>>): Map<string, number> {
  const nodes = [...adj.keys()];
  const cb = new Map<string, number>();
  for (const v of nodes) cb.set(v, 0);

  for (const s of nodes) {
    const stack: string[] = [];
    const pred = new Map<string, string[]>();
    const sigma = new Map<string, number>();
    const dist = new Map<string, number>();
    for (const v of nodes) {
      pred.set(v, []);
      sigma.set(v, 0);
      dist.set(v, -1);
    }
    sigma.set(s, 1);
    dist.set(s, 0);
    const queue: string[] = [s];

    while (queue.length) {
      const v = queue.shift()!;
      stack.push(v);
      for (const w of adj.get(v) || []) {
        if (dist.get(w)! < 0) {
          dist.set(w, dist.get(v)! + 1);
          queue.push(w);
        }
        if (dist.get(w) === dist.get(v)! + 1) {
          sigma.set(w, sigma.get(w)! + sigma.get(v)!);
          pred.get(w)!.push(v);
        }
      }
    }

    const delta = new Map<string, number>();
    for (const v of nodes) delta.set(v, 0);
    while (stack.length) {
      const w = stack.pop()!;
      for (const v of pred.get(w)!) {
        const share = (sigma.get(v)! / sigma.get(w)!) * (1 + delta.get(w)!);
        delta.set(v, delta.get(v)! + share);
      }
      if (w !== s) cb.set(w, cb.get(w)! + delta.get(w)!);
    }
  }

  const n = nodes.length;
  const norm = n > 2 ? (n - 1) * (n - 2) : 1;
  for (const v of nodes) cb.set(v, cb.get(v)! / norm);
  return cb;
}

/** Asynchronous label propagation; deterministic given stable node order. */
export function labelPropagationCommunities(
  adj: Map<string, Set<string>>,
  maxIterations = 20
): Map<string, number> {
  const nodes = [...adj.keys()].sort();
  const labels = new Map<string, number>();
  nodes.forEach((id, index) => labels.set(id, index));

  for (let iter = 0; iter < maxIterations; iter += 1) {
    let changed = false;
    // Deterministic shuffle via round-robin rotation keyed by iteration.
    const order = nodes.map((_, i) => nodes[(i + iter) % nodes.length]!);
    for (const node of order) {
      const counts = new Map<number, number>();
      for (const neighbor of adj.get(node) || []) {
        const label = labels.get(neighbor)!;
        counts.set(label, (counts.get(label) || 0) + 1);
      }
      if (counts.size === 0) continue;
      let bestLabel = labels.get(node)!;
      let bestCount = -1;
      for (const [label, count] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
        if (count > bestCount) {
          bestCount = count;
          bestLabel = label;
        }
      }
      if (bestLabel !== labels.get(node)) {
        labels.set(node, bestLabel);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Compact community ids to 0..k-1
  const unique = [...new Set(labels.values())].sort((a, b) => a - b);
  const remap = new Map(unique.map((id, index) => [id, index]));
  for (const [node, label] of labels) labels.set(node, remap.get(label)!);
  return labels;
}

/** Newman modularity for undirected unweighted graphs (approximate quality signal). */
export function modularity(
  adj: Map<string, Set<string>>,
  communities: Map<string, number>
): number {
  const nodes = [...adj.keys()];
  let m = 0;
  for (const neighbors of adj.values()) m += neighbors.size;
  m /= 2;
  if (m === 0) return 0;

  let q = 0;
  for (const i of nodes) {
    const ki = adj.get(i)?.size || 0;
    for (const j of nodes) {
      if (communities.get(i) !== communities.get(j)) continue;
      const aij = adj.get(i)?.has(j) ? 1 : 0;
      const kj = adj.get(j)?.size || 0;
      q += aij - (ki * kj) / (2 * m);
    }
  }
  return q / (2 * m);
}

export function findStructuralGaps(
  nodes: MetricNode[],
  adj: Map<string, Set<string>>,
  betweenness: Map<string, number>,
  communities: Map<string, number>,
  limit = 12
): StructuralGap[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const candidates: StructuralGap[] = [];
  const ranked = [...nodes].sort(
    (a, b) => (betweenness.get(b.id) || 0) - (betweenness.get(a.id) || 0)
  );
  const top = ranked.slice(0, Math.min(40, ranked.length));

  for (let i = 0; i < top.length; i += 1) {
    for (let j = i + 1; j < top.length; j += 1) {
      const a = top[i]!;
      const b = top[j]!;
      const ca = communities.get(a.id) ?? -1;
      const cb = communities.get(b.id) ?? -1;
      if (ca < 0 || cb < 0 || ca === cb) continue;
      if (adj.get(a.id)?.has(b.id)) continue;
      const bridgeScore = (betweenness.get(a.id) || 0) + (betweenness.get(b.id) || 0);
      candidates.push({
        nodeAId: a.id,
        nodeBId: b.id,
        labelA: byId.get(a.id)?.label || a.id,
        labelB: byId.get(b.id)?.label || b.id,
        communityA: ca,
        communityB: cb,
        bridgeScore,
        rationale: `High-centrality nodes in communities ${ca} and ${cb} share no edge — a structural gap worth researching.`
      });
    }
  }

  return candidates.sort((a, b) => b.bridgeScore - a.bridgeScore).slice(0, limit);
}

export function computeGraphNetworkMetrics(
  nodes: MetricNode[],
  edges: MetricEdge[],
  options?: { gapLimit?: number; bridgeLimit?: number }
): GraphNetworkMetrics {
  const adj = buildAdjacency(nodes, edges);
  const betweenness = betweennessCentrality(adj);
  const communities = labelPropagationCommunities(adj);
  const communityIds = new Set(communities.values());
  const mod = modularity(adj, communities);
  const diversity = nodes.length ? communityIds.size / nodes.length : 0;

  const nodeMetrics: NodeMetrics[] = nodes.map((node) => ({
    nodeId: node.id,
    label: node.label,
    kind: node.kind,
    degree: adj.get(node.id)?.size || 0,
    betweenness: betweenness.get(node.id) || 0,
    communityId: communities.get(node.id) ?? 0
  }));

  const bridgeLimit = options?.bridgeLimit ?? 10;
  const topBridges = [...nodeMetrics]
    .sort((a, b) => b.betweenness - a.betweenness)
    .slice(0, bridgeLimit);

  const structuralGaps = findStructuralGaps(
    nodes,
    adj,
    betweenness,
    communities,
    options?.gapLimit ?? 12
  );

  return {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    communityCount: communityIds.size,
    modularityApprox: mod,
    topicalDiversity: diversity,
    nodes: nodeMetrics,
    topBridges,
    structuralGaps
  };
}

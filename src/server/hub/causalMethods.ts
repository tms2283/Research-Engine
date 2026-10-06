import { createHash } from "node:crypto";

export interface CausalNode {
  id: string;
  label: string;
  /** False means the variable is represented in the causal model but unavailable for adjustment. */
  observed: boolean;
  /** Caller-defined ordinal time; causes cannot point backward when both endpoints declare it. */
  temporalOrder?: number;
}

export interface CausalEdge {
  from: string;
  to: string;
}

export interface CausalDagInput {
  nodes: CausalNode[];
  edges: CausalEdge[];
  exposureId: string;
  outcomeId: string;
}

export interface CausalDagAnalysis {
  validDag: true;
  exposureId: string;
  outcomeId: string;
  estimand: string;
  topologicalOrder: string[];
  directedCausalPaths: string[][];
  candidateConfounders: string[];
  colliders: string[];
  mediators: string[];
  forbiddenAdjustmentNodes: string[];
  identification: {
    criterion: "backdoor";
    identifiable: boolean;
    minimalAdjustmentSets: string[][];
    unobservedBlockers: string[];
  };
  assumptions: string[];
  warnings: string[];
  receipt: {
    method: "dag_backdoor_identification";
    methodVersion: 1;
    digest: string;
  };
}

interface Graph {
  nodes: string[];
  parents: Map<string, Set<string>>;
  children: Map<string, Set<string>>;
}

const MAX_ADJUSTMENT_CANDIDATES = 16;
const MAX_REPORTED_CAUSAL_PATHS = 1_000;

function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function buildGraph(nodes: string[], edges: CausalEdge[]): Graph {
  const parents = new Map(nodes.map((node) => [node, new Set<string>()]));
  const children = new Map(nodes.map((node) => [node, new Set<string>()]));
  for (const edge of edges) {
    parents.get(edge.to)!.add(edge.from);
    children.get(edge.from)!.add(edge.to);
  }
  return { nodes, parents, children };
}

function topologicalOrder(graph: Graph): string[] {
  const indegree = new Map(graph.nodes.map((node) => [node, graph.parents.get(node)!.size]));
  const ready = graph.nodes.filter((node) => indegree.get(node) === 0).sort();
  const ordered: string[] = [];
  while (ready.length > 0) {
    const node = ready.shift()!;
    ordered.push(node);
    for (const child of [...graph.children.get(node)!].sort()) {
      const next = indegree.get(child)! - 1;
      indegree.set(child, next);
      if (next === 0) {
        ready.push(child);
        ready.sort();
      }
    }
  }
  if (ordered.length !== graph.nodes.length) throw new Error("Causal graph must be acyclic.");
  return ordered;
}

function ancestors(graph: Graph, seeds: Iterable<string>): Set<string> {
  const found = new Set<string>();
  const pending = [...seeds];
  while (pending.length > 0) {
    const node = pending.pop()!;
    for (const parent of graph.parents.get(node) ?? []) {
      if (found.has(parent)) continue;
      found.add(parent);
      pending.push(parent);
    }
  }
  return found;
}

function descendants(graph: Graph, seeds: Iterable<string>): Set<string> {
  const found = new Set<string>();
  const pending = [...seeds];
  while (pending.length > 0) {
    const node = pending.pop()!;
    for (const child of graph.children.get(node) ?? []) {
      if (found.has(child)) continue;
      found.add(child);
      pending.push(child);
    }
  }
  return found;
}

function directedPaths(graph: Graph, start: string, end: string): { paths: string[][]; truncated: boolean } {
  const paths: string[][] = [];
  let truncated = false;
  const visit = (node: string, path: string[], seen: Set<string>) => {
    if (paths.length >= MAX_REPORTED_CAUSAL_PATHS) {
      truncated = true;
      return;
    }
    if (node === end) {
      paths.push(path);
      return;
    }
    for (const child of [...graph.children.get(node)!].sort()) {
      if (seen.has(child)) continue;
      visit(child, [...path, child], new Set([...seen, child]));
    }
  };
  visit(start, [start], new Set([start]));
  return { paths, truncated };
}

function withoutExposureOutgoingEdges(graph: Graph, exposureId: string): Graph {
  const edges: CausalEdge[] = [];
  for (const from of graph.nodes) {
    if (from === exposureId) continue;
    for (const to of graph.children.get(from)!) edges.push({ from, to });
  }
  return buildGraph([...graph.nodes], edges);
}

/**
 * Tests d-separation through the ancestral moral graph. This avoids the common
 * mistake of treating colliders like ordinary undirected path nodes.
 */
function dSeparated(graph: Graph, left: string, right: string, conditioned: Set<string>): boolean {
  const relevant = new Set([left, right, ...conditioned]);
  for (const ancestor of ancestors(graph, relevant)) relevant.add(ancestor);

  const undirected = new Map([...relevant].map((node) => [node, new Set<string>()]));
  const connect = (a: string, b: string) => {
    if (!undirected.has(a) || !undirected.has(b)) return;
    undirected.get(a)!.add(b);
    undirected.get(b)!.add(a);
  };
  for (const child of relevant) {
    const relevantParents = [...(graph.parents.get(child) ?? [])].filter((parent) => relevant.has(parent));
    for (const parent of relevantParents) connect(parent, child);
    for (let leftIndex = 0; leftIndex < relevantParents.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < relevantParents.length; rightIndex += 1) {
        connect(relevantParents[leftIndex], relevantParents[rightIndex]);
      }
    }
  }

  if (conditioned.has(left) || conditioned.has(right)) return true;
  const visited = new Set([left]);
  const pending = [left];
  while (pending.length > 0) {
    const node = pending.shift()!;
    for (const neighbor of undirected.get(node) ?? []) {
      if (conditioned.has(neighbor) || visited.has(neighbor)) continue;
      if (neighbor === right) return false;
      visited.add(neighbor);
      pending.push(neighbor);
    }
  }
  return true;
}

function subsetsByIncreasingSize(values: string[]): string[][] {
  const subsets: string[][] = [];
  const visit = (start: number, remaining: number, chosen: string[]) => {
    if (remaining === 0) {
      subsets.push(chosen);
      return;
    }
    for (let index = start; index <= values.length - remaining; index += 1) {
      visit(index + 1, remaining - 1, [...chosen, values[index]]);
    }
  };
  for (let size = 0; size <= values.length; size += 1) visit(0, size, []);
  return subsets;
}

function includesSet(superset: string[], subset: string[]): boolean {
  const values = new Set(superset);
  return subset.every((item) => values.has(item));
}

function stableDigest(input: CausalDagInput): string {
  const payload = {
    method: "dag_backdoor_identification",
    methodVersion: 1,
    exposureId: input.exposureId,
    outcomeId: input.outcomeId,
    nodes: [...input.nodes]
      .map((node) => ({
        id: node.id,
        label: node.label,
        observed: node.observed,
        ...(node.temporalOrder === undefined ? {} : { temporalOrder: node.temporalOrder })
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    edges: [...input.edges]
      .map((edge) => ({ ...edge }))
      .sort((left, right) => `${left.from}\u0000${left.to}`.localeCompare(`${right.from}\u0000${right.to}`))
  };
  return `sha256:${createHash("sha256").update(JSON.stringify(payload)).digest("hex")}`;
}

function validate(input: CausalDagInput): { graph: Graph; nodeById: Map<string, CausalNode>; order: string[] } {
  if (!Array.isArray(input?.nodes) || input.nodes.length < 2) throw new Error("Causal DAG requires at least two nodes.");
  if (!Array.isArray(input?.edges)) throw new Error("Causal DAG edges must be an array.");
  if (!nonBlank(input.exposureId) || !nonBlank(input.outcomeId) || input.exposureId === input.outcomeId) {
    throw new Error("Exposure and outcome must be distinct declared nodes.");
  }
  const nodeById = new Map<string, CausalNode>();
  for (const node of input.nodes) {
    if (!nonBlank(node?.id) || !nonBlank(node?.label) || typeof node.observed !== "boolean") {
      throw new Error("Every causal node requires a unique id, label, and observed flag.");
    }
    if (node.temporalOrder !== undefined && !Number.isFinite(node.temporalOrder)) {
      throw new Error(`Node ${node.id} has invalid temporal order.`);
    }
    if (nodeById.has(node.id)) throw new Error(`Duplicate causal node: ${node.id}`);
    nodeById.set(node.id, node);
  }
  if (!nodeById.has(input.exposureId) || !nodeById.has(input.outcomeId)) {
    throw new Error("Exposure and outcome must reference known nodes.");
  }
  const edgeKeys = new Set<string>();
  for (const edge of input.edges) {
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to)) throw new Error("Causal edge references an unknown node.");
    if (edge.from === edge.to) throw new Error("Causal DAG cannot contain a self edge.");
    const key = `${edge.from}\u0000${edge.to}`;
    if (edgeKeys.has(key)) throw new Error(`Duplicate edge: ${edge.from} -> ${edge.to}`);
    edgeKeys.add(key);
    const fromTime = nodeById.get(edge.from)!.temporalOrder;
    const toTime = nodeById.get(edge.to)!.temporalOrder;
    if (fromTime !== undefined && toTime !== undefined && fromTime > toTime) {
      throw new Error(`Edge ${edge.from} -> ${edge.to} violates declared temporal order.`);
    }
  }
  const graph = buildGraph([...nodeById.keys()].sort(), input.edges);
  return { graph, nodeById, order: topologicalOrder(graph) };
}

/**
 * Validates a caller-declared causal DAG and tests nonparametric back-door
 * identifiability. It does not estimate an effect and does not claim that the
 * declared arrows or "no omitted common cause" assumption are true.
 */
export function analyzeCausalDag(input: CausalDagInput): CausalDagAnalysis {
  const { graph, nodeById, order } = validate(input);
  const warnings: string[] = [];
  const causalPaths = directedPaths(graph, input.exposureId, input.outcomeId);
  if (causalPaths.truncated) warnings.push(`Directed causal paths exceeded ${MAX_REPORTED_CAUSAL_PATHS}; reported paths are truncated.`);
  if (causalPaths.paths.length === 0) warnings.push("The declared DAG contains no directed path from exposure to outcome.");

  const exposureDescendants = descendants(graph, [input.exposureId]);
  const mediators = [...new Set(causalPaths.paths.flatMap((path) => path.slice(1, -1)))].sort();
  const colliders = graph.nodes.filter((node) => graph.parents.get(node)!.size >= 2).sort();
  const forbiddenAdjustmentNodes = [...exposureDescendants].sort();

  const backdoorGraph = withoutExposureOutgoingEdges(graph, input.exposureId);
  const relevantAncestors = new Set([
    ...ancestors(backdoorGraph, [input.exposureId]),
    ...ancestors(backdoorGraph, [input.outcomeId])
  ]);
  const eligible = graph.nodes
    .filter((node) => node !== input.exposureId && node !== input.outcomeId)
    .filter((node) => relevantAncestors.has(node))
    .filter((node) => !exposureDescendants.has(node));
  const observedCandidates = eligible.filter((node) => nodeById.get(node)!.observed).sort();
  if (observedCandidates.length > MAX_ADJUSTMENT_CANDIDATES) {
    throw new Error(
      `Back-door adjustment search limit exceeded: ${observedCandidates.length} relevant observed candidates; maximum is ${MAX_ADJUSTMENT_CANDIDATES}.`
    );
  }

  const minimalAdjustmentSets: string[][] = [];
  for (const candidateSet of subsetsByIncreasingSize(observedCandidates)) {
    if (minimalAdjustmentSets.some((minimal) => includesSet(candidateSet, minimal))) continue;
    if (dSeparated(backdoorGraph, input.exposureId, input.outcomeId, new Set(candidateSet))) {
      minimalAdjustmentSets.push(candidateSet);
    }
  }

  const commonAncestors = [...ancestors(graph, [input.exposureId])]
    .filter((node) => ancestors(graph, [input.outcomeId]).has(node))
    .filter((node) => !exposureDescendants.has(node))
    .sort();
  const unobservedBlockers = minimalAdjustmentSets.length === 0
    ? commonAncestors.filter((node) => !nodeById.get(node)!.observed)
    : [];
  if (unobservedBlockers.length > 0) {
    warnings.push(`No observed back-door adjustment set closes paths through unobserved common cause(s): ${unobservedBlockers.join(", ")}.`);
  }
  if (minimalAdjustmentSets.length === 0 && unobservedBlockers.length === 0) {
    warnings.push("No sufficient observed back-door adjustment set was found under the declared DAG.");
  }

  return {
    validDag: true,
    exposureId: input.exposureId,
    outcomeId: input.outcomeId,
    estimand: `Total causal effect of ${input.exposureId} on ${input.outcomeId}`,
    topologicalOrder: order,
    directedCausalPaths: causalPaths.paths,
    candidateConfounders: commonAncestors,
    colliders,
    mediators,
    forbiddenAdjustmentNodes,
    identification: {
      criterion: "backdoor",
      identifiable: minimalAdjustmentSets.length > 0,
      minimalAdjustmentSets,
      unobservedBlockers
    },
    assumptions: [
      "The supplied directed edges are a substantively correct causal DAG, not correlations inferred by this method.",
      "All common causes needed for the reported back-door identification are represented and correctly marked observed or unobserved.",
      "Consistency, positivity, no interference, and adequate measurement hold for the intended total causal effect."
    ],
    warnings,
    receipt: {
      method: "dag_backdoor_identification",
      methodVersion: 1,
      digest: stableDigest(input)
    }
  };
}

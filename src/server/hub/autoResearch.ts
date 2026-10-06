import { generateAutoResearchOutlineSchema, startAutoResearchRunSchema } from "../../shared/contracts";
import type {
  AutoResearchCoverageDetail,
  AutoResearchLibraryHit,
  AutoResearchOutline,
  AutoResearchOutlineNode
} from "../../shared/types";
import { getDb } from "../db/index";
import { createAgentRun } from "./agents";
import { selectDiversePassages, selectDiversePassagesAcrossProjects } from "./insightEngine";
import { buildDomainOutline, buildSemanticBranchNodes } from "./autoResearchTemplates";
import { createCoverageLedger } from "./coverageLedger";

function topicTokens(topic: string): string[] {
  return topic
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter((token) => token.length > 2)
    .slice(0, 10);
}

function buildBaseOutline(topic: string, preset: "quick" | "medium" | "full"): AutoResearchOutlineNode[] {
  return buildDomainOutline(topic, preset);
}

function localProjectCoverage(projectId: string, nodeLabel: string): number {
  const db = getDb();
  const needle = `%${nodeLabel.split(" ")[0]}%`;
  const sourceHits = db.prepare("select count(*) as c from sources where project_id = ? and (title like ? or summary like ?)").get(projectId, needle, needle) as { c: number };
  const artifactHits = db.prepare("select count(*) as c from artifacts where project_id = ? and (title like ? or content like ?)").get(projectId, needle, needle) as { c: number };
  const graphHits = db.prepare("select count(*) as c from graph_nodes where project_id = ? and label like ?").get(projectId, needle) as { c: number };
  const raw = sourceHits.c * 0.25 + artifactHits.c * 0.5 + graphHits.c * 0.25;
  return Math.max(0, Math.min(1, raw / 6));
}

async function workspaceProjectIds(primaryProjectId: string): Promise<string[]> {
  const db = getDb();
  const rows = db.prepare(`
    select distinct project_id from passages
    where project_id != ?
    order by project_id asc
    limit 3
  `).all(primaryProjectId) as Array<{ project_id: string }>;
  return rows.map((row) => String(row.project_id));
}

async function scoreCoverageWorkspace(projectId: string, nodeLabel: string): Promise<AutoResearchCoverageDetail> {
  const crossProjectIds = await workspaceProjectIds(projectId);
  const query = nodeLabel.split(":").pop()?.trim() || nodeLabel;
  const hits: AutoResearchLibraryHit[] = [];

  const localPassages = await selectDiversePassages(projectId, query, 4, "standard");
  for (const passage of localPassages) {
    hits.push({
      projectId,
      passageId: passage.passageId,
      sourceId: passage.sourceId,
      title: passage.title,
      score: passage.score
    });
  }

  if (crossProjectIds.length > 0) {
    const crossPassages = await selectDiversePassagesAcrossProjects(projectId, crossProjectIds, query, 6, "standard");
    for (const passage of crossPassages) {
      if (hits.some((hit) => hit.passageId === passage.passageId)) continue;
      const hitProjectId = crossProjectIds.find((pid) => pid !== projectId) ?? projectId;
      hits.push({
        projectId: hitProjectId,
        passageId: passage.passageId,
        sourceId: passage.sourceId,
        title: passage.title,
        score: passage.score
      });
    }
  }

  const passageScore = hits.length === 0 ? 0 : Math.min(1, hits.length / 6) * (0.5 + hits.reduce((sum, hit) => sum + hit.score, 0) / hits.length / 2);
  const localScore = localProjectCoverage(projectId, nodeLabel);
  const score = Math.max(0, Math.min(1, passageScore * 0.75 + localScore * 0.25));

  return {
    score,
    hits: hits.slice(0, 8),
    workspaceProjects: 1 + crossProjectIds.length
  };
}

export async function generateAutoResearchOutline(input: unknown): Promise<{
  outline: AutoResearchOutline;
  coverage: Record<string, number>;
  coverageDetails: Record<string, AutoResearchCoverageDetail>;
}> {
  const parsed = generateAutoResearchOutlineSchema.parse(input);
  const merged = buildOutlineNodes(parsed.topic, parsed.preset);
  const coverageDetailsEntries = await Promise.all(
    merged.map(async (node) => [node.id, await scoreCoverageWorkspace(parsed.projectId, node.label)] as const)
  );
  const coverageDetails = Object.fromEntries(coverageDetailsEntries);
  const coverage = Object.fromEntries(Object.entries(coverageDetails).map(([nodeId, detail]) => [nodeId, detail.score]));

  return {
    outline: {
      topic: parsed.topic,
      preset: parsed.preset,
      generatedAt: new Date().toISOString(),
      nodes: merged
    },
    coverage,
    coverageDetails
  };
}

function applyNodeEdits(
  nodes: AutoResearchOutlineNode[],
  nodeOrder?: string[],
  nodeNotes?: Record<string, string>
): AutoResearchOutlineNode[] {
  let ordered = nodes;
  if (nodeOrder?.length) {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    ordered = nodeOrder.map((nodeId) => byId.get(nodeId)).filter((node): node is AutoResearchOutlineNode => Boolean(node));
    for (const node of nodes) {
      if (!ordered.some((item) => item.id === node.id)) ordered.push(node);
    }
  }
  return ordered.map((node, index) => ({
    ...node,
    order: index,
    note: nodeNotes?.[node.id] || node.note
  }));
}

export async function startAutoResearchRun(input: unknown) {
  const parsed = startAutoResearchRunSchema.parse(input);
  const generated = await generateAutoResearchOutline({
    projectId: parsed.projectId,
    topic: parsed.topic,
    preset: parsed.preset,
    smartMode: parsed.smartMode
  });

  let selected = generated.outline.nodes.filter((node) =>
    (parsed.includeNodeIds.length === 0 || parsed.includeNodeIds.includes(node.id)) &&
    !parsed.excludeNodeIds.includes(node.id)
  );
  selected = applyNodeEdits(selected, parsed.nodeOrder, parsed.nodeNotes);

  const appendedCustom: AutoResearchOutlineNode[] = parsed.customNodes.map((label, idx) => ({
    id: `custom_${idx + 1}`,
    label,
    category: "custom",
    rationale: "User-added coverage requirement.",
    suggestedDepth: parsed.advanced.depth,
    order: selected.length + idx,
    note: parsed.nodeNotes?.[`custom_${idx + 1}`]
  }));

  const finalOutline = [...selected, ...appendedCustom];
  const goal = `Auto research run: ${parsed.topic}. Outline-first coverage execution with ${finalOutline.length} selected branches.`;
  const maxProviderCalls = parsed.preset === "quick" ? 8 : parsed.preset === "medium" ? 14 : 24;
  // Coverage Ledger attempts are provider diagnostics. One source-discovery query
  // can atomically report several provider attempts, so the final batch may exceed
  // this ceiling; the scheduler records that batch, then stops before another call.
  const maximumProviderAttempts = maxProviderCalls;
  const maximumAcquisitionAttempts = Math.min(maxProviderCalls, Math.max(1, parsed.advanced.breadth));
  const coverageLedger = createCoverageLedger({
    declaredSourceUniverses: [
      { id: "web", sourceClass: "web", sourceIds: [] },
      { id: "academic", sourceClass: "academic", sourceIds: [] }
    ],
    queryFamilies: finalOutline.map((node) => ({ id: node.id, label: node.label })),
    maximumAttempts: maximumProviderAttempts,
    citationSnowballRequired: parsed.autonomyLevel === "full" && parsed.advanced.sourceMode !== "internal_only"
  });
  const externalDiscoveryPlan = {
    status: parsed.advanced.sourceMode === "internal_only"
      ? "not_requested"
      : parsed.autonomyLevel === "full" ? "ready" : "proposed_not_attempted",
    providerClasses: ["web", "academic"],
    budgetUnit: "provider_attempt",
    maximumProviderAttempts,
    atomicBatchOverrunPolicy: "record_batch_then_stop",
    maximumRefinementQueries: parsed.advanced.breadth,
    acquisitionBudgetUnit: "url_candidate_attempt",
    maximumAcquisitionAttempts,
    acquisitionStatus: parsed.advanced.sourceMode === "internal_only"
      ? "not_requested"
      : parsed.autonomyLevel === "full" ? "ready" : "proposed_not_attempted",
    queryFamilyIds: finalOutline.map((node) => node.id)
  };

  const run = await createAgentRun({
    projectId: parsed.projectId,
    goal,
    autonomyLevel: parsed.autonomyLevel,
    budgetJson: {
      mode: "auto_research",
      preset: parsed.preset,
      smartMode: parsed.smartMode,
      topic: parsed.topic,
      outlineGeneratedAt: generated.outline.generatedAt,
      selectedOutline: finalOutline,
      coverageDetails: generated.coverageDetails,
      includeNodeIds: parsed.includeNodeIds,
      excludeNodeIds: parsed.excludeNodeIds,
      customNodes: parsed.customNodes,
      nodeOrder: parsed.nodeOrder,
      nodeNotes: parsed.nodeNotes,
      advanced: parsed.advanced,
      maxSteps: parsed.preset === "quick" ? 4 : parsed.preset === "medium" ? 6 : 10,
      maxProviderCalls,
      maxAcquisitionAttempts: maximumAcquisitionAttempts,
      requireApprovalForExternalSearch: parsed.autonomyLevel !== "full",
      // Full autonomy plus a non-internal source mode is the explicit run-level
      // authorization. The project egress policy is still enforced at runtime.
      externalEgressApproved: parsed.autonomyLevel === "full" && parsed.advanced.sourceMode !== "internal_only",
      coverageLedger,
      externalDiscoveryPlan,
      externalDiscoveryCandidates: []
    }
  });

  return {
    run,
    outline: {
      ...generated.outline,
      nodes: finalOutline
    },
    coverage: generated.coverage,
    coverageDetails: generated.coverageDetails,
    selectionSummary: {
      selectedCount: finalOutline.length,
      excludedCount: parsed.excludeNodeIds.length,
      customCount: parsed.customNodes.length
    }
  };
}

function buildOutlineNodes(topic: string, preset: "quick" | "medium" | "full"): AutoResearchOutlineNode[] {
  const tokens = topicTokens(topic);
  const nodes = buildBaseOutline(topic, preset);
  const dynamicNodes = buildSemanticBranchNodes(topic, preset, tokens);
  return [...nodes, ...dynamicNodes];
}

export async function streamAutoResearchOutline(
  input: unknown,
  emit: (event: string, data: Record<string, unknown>) => void
): Promise<{
  outline: AutoResearchOutline;
  coverage: Record<string, number>;
  coverageDetails: Record<string, AutoResearchCoverageDetail>;
}> {
  const parsed = generateAutoResearchOutlineSchema.parse(input);
  const merged = buildOutlineNodes(parsed.topic, parsed.preset);
  const coverageDetails: Record<string, AutoResearchCoverageDetail> = {};

  emit("outline_start", { topic: parsed.topic, preset: parsed.preset, nodeCount: merged.length });

  for (const node of merged) {
    const detail = await scoreCoverageWorkspace(parsed.projectId, node.label);
    coverageDetails[node.id] = detail;
    emit("outline_node", {
      nodeId: node.id,
      node,
      coverage: detail.score,
      coverageDetail: detail
    });
  }

  const coverage = Object.fromEntries(Object.entries(coverageDetails).map(([nodeId, detail]) => [nodeId, detail.score]));
  const outline: AutoResearchOutline = {
    topic: parsed.topic,
    preset: parsed.preset,
    generatedAt: new Date().toISOString(),
    nodes: merged
  };

  emit("outline_complete", { outline, coverage, coverageDetails });
  return { outline, coverage, coverageDetails };
}

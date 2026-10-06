import { getDb } from "../db/index";
import { listResearchLines, getResearchLine } from "./researchLines";
import { getFlashcardScheduleSummary } from "./learningReview";
import { computeGraphNetworkMetrics } from "./graphMetrics";
import { listGraphNodes, listGraphEdges } from "./graph";
import { listEpistemicObjects } from "./epistemicObjects";
import { buildInstrumentReading } from "./instrument";

/**
 * Compact briefing pack for external agents. Prefer this over dumping the
 * whole project snapshot into a prompt.
 */
export async function buildAgentContext(projectId: string) {
  const db = getDb();
  const project = db.prepare("select id, name, description, default_depth, autonomy_level, egress_mode from projects where id = ?").get(projectId) as
    | { id: string; name: string; description: string | null; default_depth: string; autonomy_level: string; egress_mode: string }
    | undefined;
  if (!project) throw new Error("Project not found");

  const sourceCount = (db.prepare("select count(*) as c from sources where project_id = ?").get(projectId) as { c: number }).c;
  const passageCount = (db.prepare("select count(*) as c from passages where project_id = ?").get(projectId) as { c: number }).c;
  const claimCount = (db.prepare("select count(*) as c from claims where project_id = ?").get(projectId) as { c: number }).c;
  const artifactCount = (db.prepare("select count(*) as c from artifacts where project_id = ?").get(projectId) as { c: number }).c;

  const recentSources = db.prepare(`
    select id, title, kind, trust_label, status from sources
    where project_id = ? order by updated_at desc limit 8
  `).all(projectId) as Array<{ id: string; title: string; kind: string; trust_label: string; status: string }>;

  const openClaims = db.prepare(`
    select id, claim_text, support_status from claims
    where project_id = ? and support_status in ('weak', 'conflicting', 'unsupported')
    order by updated_at desc limit 8
  `).all(projectId) as Array<{ id: string; claim_text: string; support_status: string }>;

  let schedule = { totalCards: 0, dueNow: 0, dueTomorrow: 0, nextDueAt: null as string | null };
  try {
    schedule = getFlashcardScheduleSummary(projectId);
  } catch {
    // learning tables may be empty
  }

  const { lines } = listResearchLines(projectId);
  const activeLines = lines.filter((line) => line.status === "active").slice(0, 5);
  const lineCompacts = activeLines.map((line) => getResearchLine(line.id, "compact"));
  const instrument = buildInstrumentReading(projectId);

  const epistemicObjects = listEpistemicObjects(projectId).objects.slice(0, 8).map((eo) => ({
    id: eo.id,
    displayLabel: eo.displayLabel,
    title: eo.title,
    thesisText: eo.thesisText.slice(0, 180),
    rung: eo.rung,
    status: eo.status,
    researchLineId: eo.researchLineId,
    methodRunId: eo.methodRunId
  }));

  let graphSummary: {
    nodeCount: number;
    edgeCount: number;
    structuralGaps: Array<{ labelA: string; labelB: string; rationale: string }>;
  } | null = null;
  try {
    const nodes = listGraphNodes(projectId).map((node) => ({ id: node.id, label: node.label, kind: node.kind }));
    const edges = listGraphEdges(projectId).map((edge) => ({
      id: edge.id,
      sourceId: edge.sourceNodeId,
      targetId: edge.targetNodeId,
      kind: edge.kind
    }));
    const metrics = computeGraphNetworkMetrics(nodes, edges);
    graphSummary = {
      nodeCount: metrics.nodeCount,
      edgeCount: metrics.edgeCount,
      structuralGaps: metrics.structuralGaps.slice(0, 5).map((gap) => ({
        labelA: gap.labelA,
        labelB: gap.labelB,
        rationale: gap.rationale
      }))
    };
  } catch {
    graphSummary = null;
  }

  return {
    projectId: project.id,
    name: project.name,
    description: project.description,
    defaults: {
      depth: project.default_depth,
      autonomy: project.autonomy_level,
      egressMode: project.egress_mode
    },
    library: {
      sources: sourceCount,
      passages: passageCount,
      claims: claimCount,
      artifacts: artifactCount,
      recentSources: recentSources.map((source) => ({
        id: source.id,
        title: source.title,
        kind: source.kind,
        trust: source.trust_label,
        status: source.status
      }))
    },
    openClaims: openClaims.map((claim) => ({
      id: claim.id,
      text: claim.claim_text.slice(0, 180),
      support: claim.support_status
    })),
    learning: {
      totalCards: schedule.totalCards,
      dueNow: schedule.dueNow,
      dueTomorrow: schedule.dueTomorrow,
      nextDueAt: schedule.nextDueAt
    },
    graph: graphSummary,
    researchLines: lineCompacts,
    epistemicObjects,
    instrument,
    recommendedNext: [instrument.move.because, ...instrument.queue.map((item) => item.because)]
  };
}

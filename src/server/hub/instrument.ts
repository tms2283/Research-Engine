/**
 * Gathers a project snapshot and delegates the move to the pure Instrument.
 * This file does not decide priority and does not call a model.
 */
import { getDb } from "../db/index";
import { deriveInstrumentReading, type InstrumentReading, type InstrumentSnapshot } from "../../shared/instrument";
import { listEpistemicObjects } from "./epistemicObjects";
import { listGraphEdges, listGraphNodes } from "./graph";
import { computeGraphNetworkMetrics } from "./graphMetrics";
import { getFlashcardScheduleSummary } from "./learningReview";

export function buildInstrumentReading(projectId: string): InstrumentReading {
  const db = getDb();
  const project = db.prepare(
    "select id, autonomy_level, egress_mode from projects where id = ?"
  ).get(projectId) as { id: string; autonomy_level: string; egress_mode: string } | undefined;
  if (!project) throw new Error("Project not found");

  const sourceCount = (db.prepare("select count(*) as c from sources where project_id = ?").get(projectId) as { c: number }).c;
  const passageCount = (db.prepare("select count(*) as c from passages where project_id = ?").get(projectId) as { c: number }).c;
  const openClaimCount = (db.prepare(
    "select count(*) as c from claims where project_id = ? and support_status in ('weak', 'conflicting', 'unsupported')"
  ).get(projectId) as { c: number }).c;
  const activeLineCount = (db.prepare(
    "select count(*) as c from research_lines where project_id = ? and status = 'active'"
  ).get(projectId) as { c: number }).c;
  const refutedClaimCount = (db.prepare(
    "select count(*) as c from epistemic_objects where project_id = ? and status = 'refuted'"
  ).get(projectId) as { c: number }).c;

  const living = listEpistemicObjects(projectId).objects.find((item) => item.status !== "refuted") ?? null;

  let graphStatus: InstrumentSnapshot["graphStatus"] = "ok";
  let structuralGapCount = 0;
  try {
    const nodes = listGraphNodes(projectId).map((node) => ({ id: node.id, label: node.label, kind: node.kind }));
    const edges = listGraphEdges(projectId).map((edge) => ({
      id: edge.id,
      sourceId: edge.sourceNodeId,
      targetId: edge.targetNodeId,
      kind: edge.kind
    }));
    structuralGapCount = computeGraphNetworkMetrics(nodes, edges).structuralGaps.length;
  } catch {
    graphStatus = "unavailable";
    structuralGapCount = 0;
  }

  let dueCardCount = 0;
  try {
    dueCardCount = getFlashcardScheduleSummary(projectId).dueNow;
  } catch {
    dueCardCount = 0;
  }

  return deriveInstrumentReading({
    projectId: project.id,
    egressMode: project.egress_mode,
    autonomyLevel: project.autonomy_level,
    sourceCount,
    passageCount,
    openClaimCount,
    activeLineCount,
    structuralGapCount,
    graphStatus,
    dueCardCount,
    refutedClaimCount,
    focus: living
      ? {
          id: living.id,
          title: living.title,
          thesisText: living.thesisText,
          rung: living.rung,
          status: living.status,
          falsifiers: living.falsifiers,
          methodRunId: living.methodRunId,
          researchLineId: living.researchLineId
        }
      : null
  });
}

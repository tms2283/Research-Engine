import { getDb, json, nowIso } from "../db/index";
import type { AutoResearchOutlineNode } from "../../shared/types";
import { id } from "./common";
import { recordActivity } from "./activity";
import { buildGoatAutoResearchReport, type AutoResearchNodeResult } from "./autoResearchSynthesis";

export async function createAutoResearchReportArtifact(
  projectId: string,
  runId: string,
  topic: string,
  outline: AutoResearchOutlineNode[],
  nodeResults: Array<Record<string, unknown>>
) {
  const db = getDb();
  const timestamp = nowIso();
  const artifactId = id("art");

  const report = await buildGoatAutoResearchReport({
    topic,
    runId,
    timestamp,
    outline,
    nodeResults: nodeResults as AutoResearchNodeResult[]
  });

  const metadata: Record<string, unknown> = { autoResearchRunId: runId, topic, nodeCount: outline.length, reportTier: "goat" };

  db.prepare(`
    insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    artifactId,
    projectId,
    "report",
    `Auto Research: ${topic}`,
    report.content,
    1,
    json(metadata),
    json({ provider: report.provider, sourceCount: report.sourceCount }),
    timestamp,
    timestamp
  );

  const versionId = id("arv");
  db.prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    versionId,
    projectId,
    artifactId,
    1,
    report.content,
    json({ mode: "auto_research", runId, topic, reportTier: "goat" }),
    json({ provider: report.provider }),
    json({ sourceCount: report.sourceCount, runId }),
    timestamp
  );

  recordActivity(projectId, "auto_research_report_created", `Auto research report for "${topic}"`, "artifact", artifactId, { runId });

  let insightReportId: string | null = null;
  try {
    const { runInsightSynthesis } = await import("./insightEngine");
    const insight = await runInsightSynthesis({
      projectId,
      prompt: `Serendipity bridges across auto-research findings on: ${topic}`,
      mode: "serendipity",
      frameworkIds: ["serendipity_scan", "breakthrough_lens"],
      maxPassages: 14
    });
    insightReportId = insight.id;
    metadata.insightReportId = insightReportId;
    db.prepare(`
      update artifacts set metadata_json = ?, updated_at = ? where id = ?
    `).run(json(metadata), nowIso(), artifactId);
  } catch {
    // Serendipity insight is best-effort for Canvas deep-linking.
  }

  recordActivity(projectId, "auto_research_serendipity", `Serendipity insight for "${topic}"`, "insight", insightReportId || artifactId, { runId, insightReportId });
  return { artifactId, insightReportId };
}

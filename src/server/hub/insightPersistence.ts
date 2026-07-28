import { getDb, json, nowIso, parseJson } from "../db/index";
import { id, Row } from "./common";
import type { InsightReport } from "./insightEngine";
import { getArtifact, getArtifactVersions } from "./artifacts";
import { getArtifactTemplate } from "./artifactTemplates";

export function persistInsightReport(
  report: InsightReport,
  crossProjectIds: string[] = []
): void {
  getDb().prepare(`
    insert into insight_reports (id, project_id, cross_project_ids_json, prompt, mode, frameworks_json, report_json, grounding_score, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    report.id,
    report.projectId,
    json(crossProjectIds),
    report.prompt,
    report.mode,
    json(report.frameworks),
    json(report),
    report.groundingScore,
    report.createdAt
  );
}

export function getInsightReport(insightId: string): InsightReport {
  const row = getDb().prepare("select report_json from insight_reports where id = ?").get(insightId) as Row | undefined;
  if (!row) throw new Error("Insight report not found");
  const parsed = parseJson(String((row as Record<string, unknown>).report_json), null) as InsightReport | null;
  if (!parsed?.id) throw new Error("Insight report data is corrupt");
  return parsed;
}

export function getLatestInsightReport(projectId: string): InsightReport | null {
  const row = getDb().prepare(`
    select report_json from insight_reports
    where project_id = ?
    order by created_at desc
    limit 1
  `).get(projectId) as Row | undefined;
  if (!row) return null;
  return parseJson(String((row as Record<string, unknown>).report_json), null) as InsightReport | null;
}

export function exportInsightAsArtifact(insightId: string) {
  const report = getInsightReport(insightId);
  const template = getArtifactTemplate("breakthrough-report");
  const db = getDb();
  const timestamp = nowIso();
  const artifactId = id("art");
  const title = `Breakthrough: ${report.prompt.slice(0, 80)}${report.prompt.length > 80 ? "…" : ""}`;

  const hypothesisBlock = report.hypotheses.length
    ? report.hypotheses.map((hypothesis, index) =>
        `${index + 1}. **(${hypothesis.novelty})** ${hypothesis.statement}${hypothesis.falsificationTest ? `\n   - Falsify: ${hypothesis.falsificationTest}` : ""}`
      ).join("\n")
    : "_No structured hypotheses extracted._";

  const bridgeBlock = report.connections.length
    ? report.connections.map((connection) => `- (${connection.novelty}) ${connection.bridge}`).join("\n")
    : "_No bridges extracted._";

  const content = [
    `# ${title}`,
    "",
    `> Mode: **${report.mode}** · Grounding: **${Math.round(report.groundingScore * 100)}%** · Frameworks: ${report.frameworks.join(", ")}`,
    "",
    report.synthesisMarkdown,
    "",
    "## Structured hypotheses",
    hypothesisBlock,
    "",
    "## Cross-domain bridges",
    bridgeBlock,
    "",
    "## Evidence passages",
    ...report.passages.map((passage, index) => `### [S${index + 1}] ${passage.title}\n${passage.content.slice(0, 600)}…`)
  ].join("\n");

  const sourceIds = [...new Set(report.passages.map((passage) => passage.sourceId))];
  const passageIds = report.passages.map((passage) => passage.passageId);
  const citationRefs = report.passages.map((passage, index) => ({
    index: index + 1,
    passageId: passage.passageId,
    sourceId: passage.sourceId,
    documentId: passage.documentId
  }));
  const trustSummary = {
    provider: "insight-engine",
    groundingScore: report.groundingScore,
    insightId: report.id,
    mode: report.mode,
    passed: report.groundingScore >= 0.5
  };

  db.prepare(`
    insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    artifactId,
    report.projectId,
    "report",
    title,
    content,
    1,
    json({
      templateId: template?.id ?? "breakthrough-report",
      templateVersion: template?.version ?? "1.0",
      insightId: report.id,
      mode: report.mode,
      frameworks: report.frameworks
    }),
    json(trustSummary),
    timestamp,
    timestamp
  );

  const versionId = id("arv");
  db.prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    versionId,
    report.projectId,
    artifactId,
    1,
    content,
    json({ type: "report", templateId: template?.id, instructions: template?.defaultInstructions, insightPrompt: report.prompt }),
    json({ provider: "insight-engine", insightId: report.id }),
    json({ sourceIds, passageIds, citationRefs }),
    timestamp
  );

  return { artifact: getArtifact(artifactId), version: getArtifactVersions(artifactId)[0] };
}

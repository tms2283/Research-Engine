import { getDb, json, nowIso, parseJson } from "../db/index";
import { id } from "./common";
import { recordActivity } from "./activity";
import type { AgentStep } from "../../shared/types";

function stepOutput(step: AgentStep): Record<string, unknown> {
  return (step.outputJson && typeof step.outputJson === "object" ? step.outputJson : parseJson(String((step as { output_json?: string }).output_json || "{}"), {})) as Record<string, unknown>;
}

export async function createAgentRunReportArtifact(
  projectId: string,
  runId: string,
  goal: string,
  steps: AgentStep[]
) {
  const db = getDb();
  const timestamp = nowIso();
  const artifactId = id("art");

  const synthesizerStep = steps.find((step) => step.role === "synthesizer");
  const synthesizerOutput = synthesizerStep ? stepOutput(synthesizerStep) : {};
  const insightReportId = typeof synthesizerOutput.insightReportId === "string"
    ? synthesizerOutput.insightReportId
    : null;

  const sections = steps
    .filter((step) => step.status === "completed" || step.status === "waiting_approval")
    .map((step) => {
      const output = stepOutput(step);
      const findings = String(output.findings || "").trim();
      const summary = String(output.summary || "").trim();
      const body = findings || summary || "_No output recorded._";
      return `## ${step.role.charAt(0).toUpperCase()}${step.role.slice(1)}\n\n${summary ? `${summary}\n\n` : ""}${body}`;
    });

  const content = [
    `# Agent Pipeline Report: ${goal}`,
    "",
    `> Run \`${runId}\` · ${steps.length} stages · ${timestamp.slice(0, 10)}`,
    "",
    ...sections,
    "",
    "## Pipeline trace",
    ...steps.map((step) => `- **${step.role}**: ${step.status}`)
  ].join("\n");

  const sourceIds = [...new Set(steps.flatMap((step) => {
    const output = stepOutput(step);
    return Array.isArray(output.sourcesUsed) ? output.sourcesUsed.filter((item): item is string => typeof item === "string") : [];
  }))];

  const metadata: Record<string, unknown> = {
    agentRunId: runId,
    goal,
    stageCount: steps.length,
    reportTier: "agent_pipeline",
    ...(insightReportId ? { insightReportId } : {})
  };

  db.prepare(`
    insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    artifactId,
    projectId,
    "report",
    `Agent Report: ${goal.slice(0, 72)}${goal.length > 72 ? "…" : ""}`,
    content,
    1,
    json(metadata),
    json({ provider: insightReportId ? "insight-engine" : "agent-pipeline", sourceCount: sourceIds.length }),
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
    content,
    json({ mode: "agent_pipeline", runId, goal }),
    json({ insightReportId }),
    json({ sourceIds, runId }),
    timestamp
  );

  recordActivity(projectId, "agent_run_report_created", `Agent pipeline report for "${goal.slice(0, 80)}"`, "artifact", artifactId, { runId, insightReportId });
  return { artifactId, insightReportId };
}

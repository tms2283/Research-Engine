export interface AgentRunArtifactCandidate {
  id: string;
  title: string;
  content?: string;
  metadataJson?: Record<string, unknown>;
}

export function findAgentRunReportArtifact(
  artifacts: AgentRunArtifactCandidate[],
  runId: string,
  goal?: string
): AgentRunArtifactCandidate | undefined {
  const byRunId = artifacts.find((artifact) => artifact.metadataJson?.agentRunId === runId);
  if (byRunId) return byRunId;

  const byContent = artifacts.find(
    (artifact) => typeof artifact.content === "string" && artifact.content.includes(`\`${runId}\``)
  );
  if (byContent) return byContent;

  const normalizedGoal = goal?.trim();
  if (!normalizedGoal) return undefined;

  const exactTitle = `Agent Report: ${normalizedGoal.slice(0, 72)}${normalizedGoal.length > 72 ? "…" : ""}`;
  const byTitle = artifacts.find((artifact) => artifact.title === exactTitle);
  if (byTitle) return byTitle;

  const goalPrefix = normalizedGoal.slice(0, 40);
  return artifacts.find(
    (artifact) =>
      artifact.title.startsWith("Agent Report:") &&
      (artifact.title.includes(goalPrefix) || artifact.metadataJson?.goal === normalizedGoal)
  );
}

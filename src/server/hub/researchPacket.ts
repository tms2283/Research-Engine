/**
 * A local research packet. No model is called. The artifact is a briefing.
 */
import { getDb, json, nowIso } from "../db/index";
import { id } from "./common";

export interface ResearchPacketInput {
  projectId: string;
  question: string;
  answer: string;
  auditId?: string | null;
  passageIds?: string[];
}

export function buildResearchPacket(input: ResearchPacketInput): { artifactId: string; markdown: string } {
  const question = input.question.trim();
  const answer = input.answer.trim();
  if (question.length < 2 || answer.length < 2) {
    throw new Error("A packet needs the question and the answer.");
  }
  const passageIds = input.passageIds ?? [];
  const markdown = [
    "# Research packet",
    "",
    "This packet was written on this machine. No provider was called.",
    "",
    `**Question:** ${question}`,
    "",
    answer,
    "",
    `**Audit:** ${input.auditId || "none"}`,
    `**Passages:** ${passageIds.length ? passageIds.join(", ") : "none"}`,
    "",
    "_Provider: heuristic. A named model did not run._"
  ].join("\n");

  const timestamp = nowIso();
  const artifactId = id("art");
  const metadata = {
    packet: "research_packet",
    local: true,
    provider: "heuristic",
    auditId: input.auditId ?? null,
    passageIds
  };
  const db = getDb();
  db.prepare(`
    insert into artifacts (id, project_id, type, title, content, current_version, metadata_json, trust_summary_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    artifactId,
    input.projectId,
    "briefing",
    `Packet: ${question.slice(0, 72)}`,
    markdown,
    1,
    json(metadata),
    json({ provider: "heuristic", sourceCount: passageIds.length }),
    timestamp,
    timestamp
  );
  db.prepare(`
    insert into artifact_versions (id, project_id, artifact_id, version_number, content, prompt_json, provider_json, source_coverage_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id("arv"),
    input.projectId,
    artifactId,
    1,
    markdown,
    json({ mode: "research_packet", question }),
    json({ provider: "heuristic" }),
    json({ passageIds, auditId: input.auditId ?? null }),
    timestamp
  );
  return { artifactId, markdown };
}

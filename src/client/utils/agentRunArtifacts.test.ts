import { describe, expect, it } from "vitest";
import { findAgentRunReportArtifact } from "./agentRunArtifacts";

describe("findAgentRunReportArtifact", () => {
  const artifacts = [
    {
      id: "art_meta",
      title: "Agent Report: climate policy",
      metadataJson: { agentRunId: "run_meta" }
    },
    {
      id: "art_title",
      title: "Agent Report: brown sugar oreos market scan",
      metadataJson: {}
    },
    {
      id: "art_content",
      title: "Agent Report: legacy export",
      content: "Run `run_content` · 6 stages",
      metadataJson: {}
    }
  ];

  it("prefers metadata agentRunId match", () => {
    expect(findAgentRunReportArtifact(artifacts, "run_meta", "ignored")?.id).toBe("art_meta");
  });

  it("falls back to content run id when metadata is missing", () => {
    expect(findAgentRunReportArtifact(artifacts, "run_content")?.id).toBe("art_content");
  });

  it("falls back to title match from goal", () => {
    expect(
      findAgentRunReportArtifact(artifacts, "run_missing", "brown sugar oreos market scan")?.id
    ).toBe("art_title");
  });
});

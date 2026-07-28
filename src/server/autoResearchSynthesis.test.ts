import { describe, expect, it } from "vitest";
import { buildGoatAutoResearchReport, formatNodeFindingsDeterministic } from "./hub/autoResearchSynthesis";

describe("autoResearchSynthesis", () => {
  it("formats node findings with confidence and excerpts", () => {
    const text = formatNodeFindingsDeterministic({
      label: "Policy frameworks",
      action: "link",
      coverageScore: 0.62,
      summary: "Linked 2 workspace passages.",
      linkedHits: [
        { title: "Renewable targets", content: "Countries adopted renewable portfolio standards with measurable outcomes." }
      ]
    });
    expect(text).toMatch(/Confidence: Medium/);
    expect(text).toMatch(/Renewable targets/);
  });

  it("builds GOAT report with executive summary fallback", async () => {
    const report = await buildGoatAutoResearchReport({
      topic: "renewable energy policy",
      runId: "run_test",
      timestamp: new Date().toISOString(),
      outline: [{ id: "a", label: "Scope", category: "core", rationale: "", suggestedDepth: 1 }],
      nodeResults: [{
        nodeId: "a",
        label: "Scope",
        action: "skip",
        coverageScore: 0.8,
        summary: "Library coverage sufficient.",
        linkedHits: []
      }]
    });
    expect(report.content).toMatch(/Executive Summary/);
    expect(report.content).toMatch(/Recommended Next Steps/);
    expect(report.content).toMatch(/Auto Research Report: renewable energy policy/);
  });
});

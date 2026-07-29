import { describe, expect, it } from "vitest";
import {
  buildCoverageHonestySection,
  buildGoatAutoResearchReport,
  formatNodeFindingsDeterministic
} from "./hub/autoResearchSynthesis";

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
    expect(report.content).toMatch(/Coverage Honesty/);
    expect(report.content).toMatch(/omnidl/);
    expect(report.content).toMatch(/Recommended Next Steps/);
    expect(report.content).toMatch(/Auto Research Report: renewable energy policy/);
  });

  it("builds an honest coverage section without claiming unsearched tiers", () => {
    const lines = buildCoverageHonestySection({
      localHits: 2,
      linkedBranches: 1,
      skippedBranches: 1,
      gapBranches: 1,
      gapFillBranches: 1
    });
    const text = lines.join("\n");
    expect(text).toMatch(/local \| searched/);
    expect(text).toMatch(/academic \| not attempted/);
    expect(text).toMatch(/web \| not attempted/);
    expect(text).toMatch(/omnidl \| not attempted/);
  });
});

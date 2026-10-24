import { describe, expect, it } from "vitest";
import { listSynthesisFrameworks, resolveFrameworkDirectives } from "./synthesisFrameworks";
import { extractHypotheses, selectDiversePassages, runInsightSynthesis } from "./insightEngine";
import { getInsightReport } from "./insightPersistence";
import { setupTestDb } from "../db/test-harness";
import { ingestSource } from "./ingestion";

describe("synthesis frameworks", () => {
  it("lists at least 10 frameworks including breakthrough lens", () => {
    const frameworks = listSynthesisFrameworks();
    expect(frameworks.length).toBeGreaterThanOrEqual(10);
    expect(frameworks.some((framework) => framework.id === "breakthrough_lens")).toBe(true);
  });

  it("defaults to breakthrough lens when none selected", () => {
    const resolved = resolveFrameworkDirectives([]);
    expect(resolved[0]?.id).toBe("breakthrough_lens");
  });
});

describe("breakthrough hypothesis extraction", () => {
  const hypothesis = "1. **Hypothesis (surprising):** A public permit list can be sold as a weekly brief [S1]. Falsification: the buyer is the compiler.";

  it("reads a heading that omits the digit 5", () => {
    const markdown = [
      "## Breakthrough Hypotheses",
      hypothesis,
      "",
      "## Evidence Gaps",
      "More sources."
    ].join("\n");
    const hypotheses = extractHypotheses(markdown);
    expect(hypotheses.length).toBeGreaterThan(0);
    expect(hypotheses[0]?.falsificationTest).toContain("buyer is the compiler");
  });

  it("reads a numbered line without a markdown heading", () => {
    const markdown = ["5. Breakthrough Hypotheses", hypothesis].join("\n");
    expect(extractHypotheses(markdown).length).toBeGreaterThan(0);
  });
});

describe("insight engine diverse retrieval", { timeout: 30000 }, () => {
  it("selects passages from multiple sources", async () => {
    const handle = setupTestDb();
    try {
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Domain A",
        content: "Quantum coherence in biological microtubules remains controversial."
      });
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Domain B",
        content: "Urban heat island mitigation through reflective roofing materials."
      });
      const passages = await selectDiversePassages(handle.projectId, "cross domain synthesis", 6, "breakthrough");
      const uniqueSources = new Set(passages.map((passage) => passage.sourceId));
      expect(passages.length).toBeGreaterThanOrEqual(2);
      expect(uniqueSources.size).toBeGreaterThanOrEqual(2);
    } finally {
      handle.cleanup();
    }
  });

  it("persists full insight reports for replay", async () => {
    const handle = setupTestDb();
    try {
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Alpha",
        content: "Alpha domain evidence about quantum effects in materials."
      });
      await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Beta",
        content: "Beta domain evidence about urban ecology and heat islands."
      });
      const report = await runInsightSynthesis({
        projectId: handle.projectId,
        prompt: "What hidden bridge might connect these domains?",
        mode: "breakthrough",
        frameworkIds: ["breakthrough_lens"]
      });
      const loaded = getInsightReport(report.id);
      expect(loaded.id).toBe(report.id);
      expect(loaded.synthesisMarkdown.length).toBeGreaterThan(20);
      expect(loaded.passages.length).toBeGreaterThan(0);
    } finally {
      handle.cleanup();
    }
  });
});

import { describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { suggestGraphViewMode } from "./graphGrammar";
import { materializeInsightToGraph } from "./graphInsightBridge";
import { queryProjectGraph } from "./graph";
import { getDb, json } from "../db/index";
import { id } from "./common";

describe("graph intelligence", () => {
  it("suggests a view mode from graph shape", () => {
    const handle = setupTestDb();
    try {
      const suggestion = suggestGraphViewMode(handle.projectId);
      expect(suggestion.viewMode).toBeTruthy();
      expect(suggestion.confidence).toBeGreaterThan(0);
      expect(suggestion.diagramType).toBeTruthy();
    } finally {
      handle.cleanup();
    }
  });

  it("materializes insight connections into graph edges", () => {
    const handle = setupTestDb();
    try {
      const insightId = id("ins");
      const report = {
        id: insightId,
        projectId: handle.projectId,
        prompt: "Test bridge synthesis",
        mode: "serendipity" as const,
        frameworks: ["dialectical"],
        connections: [{ fromRef: "[S1]", toRef: "[S2]", bridge: "unexpected link", novelty: "surprising" as const }],
        tensions: [],
        hypotheses: [{
          statement: "Hypothesis A changes the field",
          supportingRefs: ["[S1]"],
          contraryRefs: [],
          falsificationTest: "If X then false",
          novelty: "breakthrough" as const
        }],
        synthesisMarkdown: "# Test",
        groundingScore: 0.8,
        groundingWarnings: [],
        passages: [],
        createdAt: new Date().toISOString()
      };

      getDb().prepare(`
        insert into insight_reports (id, project_id, cross_project_ids_json, prompt, mode, frameworks_json, report_json, grounding_score, created_at)
        values (?, ?, '[]', ?, ?, '[]', ?, 0.8, ?)
      `).run(insightId, handle.projectId, report.prompt, report.mode, json(report), report.createdAt);

      const result = materializeInsightToGraph(insightId);
      expect(result.materialized.edges).toBeGreaterThan(0);

      const graph = queryProjectGraph(handle.projectId, { sync: false, viewMode: "argument_map" });
      expect(graph.argumentMap?.arguments.length).toBeGreaterThan(0);
    } finally {
      handle.cleanup();
    }
  });
});

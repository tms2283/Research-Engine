import { describe, expect, it } from "vitest";
import { createCoverageLedger, recordCoverageAttempt } from "./coverageLedger";

const startedAt = "2026-08-13T10:00:00.000Z";
const completedAt = "2026-08-13T10:00:01.000Z";

describe("coverageLedger", () => {
  it("keeps an empty ledger explicitly incomplete and serializable", () => {
    const ledger = createCoverageLedger({
      declaredSourceUniverses: [{ id: "archives", sourceClass: "archive", sourceIds: ["a", "b"] }],
      queryFamilies: [{ id: "history" }],
      citationSnowballRequired: true
    });

    expect(ledger.assessment.gaps.unsearchedSourceIds).toEqual(["a", "b"]);
    expect(ledger.assessment.gaps.unsearchedQueryFamilyIds).toEqual(["history"]);
    expect(ledger.assessment.estimatedRecall).toBeNull();
    expect(ledger.assessment.decision).toEqual({ action: "continue", reasons: ["continue"] });
    expect(JSON.parse(JSON.stringify(ledger))).toEqual(ledger);
  });

  it("preserves failed and inaccessible provider work as gaps instead of allowing saturation", () => {
    let ledger = createCoverageLedger({
      declaredSourceUniverses: [{ id: "catalog", sourceClass: "catalog", sourceIds: ["one", "two"] }],
      queryFamilies: [{ id: "core" }],
      saturation: { recentAttemptCount: 1, maximumNewUniqueResults: 0 }
    });
    ledger = recordCoverageAttempt(ledger, {
      id: "failed-provider", provider: "Open Search", query: "  Topic  ", queryFamilyId: "core", status: "failed",
      startedAt, completedAt, targetSourceIds: ["one"], failureCount: 2
    });
    ledger = recordCoverageAttempt(ledger, {
      id: "blocked-provider", provider: "Archive", query: "topic", queryFamilyId: "core", status: "inaccessible",
      startedAt: "2026-08-13T10:01:00Z", completedAt: "2026-08-13T10:01:01Z", inaccessibleSourceIds: ["two"]
    });

    expect(ledger.attempts[0]).toMatchObject({ provider: "open search", query: "topic", resultCount: 0, uniqueResultCount: 0, duplicateResultCount: 0, failureCount: 2 });
    expect(ledger.assessment.gaps.failedSourceIds).toEqual(["one"]);
    expect(ledger.assessment.gaps.inaccessibleSourceIds).toEqual(["two"]);
    expect(ledger.assessment.gaps.failedAttemptIds).toEqual(["failed-provider"]);
    expect(ledger.assessment.decision.action).toBe("continue");
  });

  it("counts only newly discovered results as unique and records duplicates deterministically", () => {
    let ledger = createCoverageLedger({ declaredSourceUniverses: [] });
    ledger = recordCoverageAttempt(ledger, {
      id: "first", provider: "p", query: "topic", status: "succeeded", startedAt, completedAt,
      resultSourceIds: ["source-1", "source-1", "source-2"]
    });
    ledger = recordCoverageAttempt(ledger, {
      id: "second", provider: "p", query: "topic", status: "succeeded", startedAt: "2026-08-13T10:01:00Z", completedAt: "2026-08-13T10:01:01Z",
      resultSourceIds: ["source-2", "source-3"]
    });

    expect(ledger.attempts[0]).toMatchObject({ resultCount: 3, uniqueResultCount: 2, duplicateResultCount: 1 });
    expect(ledger.attempts[1]).toMatchObject({ resultCount: 2, uniqueResultCount: 1, duplicateResultCount: 1 });
  });

  it("detects saturation only after observed results and a recent low-yield window", () => {
    let ledger = createCoverageLedger({
      declaredSourceUniverses: [],
      saturation: { recentAttemptCount: 2, maximumNewUniqueResults: 0, minimumObservedResults: 2 }
    });
    for (const [id, results] of [["seed", ["a", "b"]], ["repeat-1", ["a"]], ["repeat-2", ["b"]]] as const) {
      const minute = ledger.attempts.length;
      ledger = recordCoverageAttempt(ledger, {
        id, provider: "p", query: "topic", status: "succeeded",
        startedAt: `2026-08-13T10:0${minute}:00Z`, completedAt: `2026-08-13T10:0${minute}:01Z`, resultSourceIds: results
      });
    }
    expect(ledger.assessment.saturation).toMatchObject({ saturated: true, recentAttemptIds: ["repeat-1", "repeat-2"], recentNewUniqueResultCount: 0 });
    expect(ledger.assessment.decision).toEqual({ action: "stop", reasons: ["saturation"] });
  });

  it("stops for a finite declared universe only after every target was successfully checked", () => {
    let ledger = createCoverageLedger({
      declaredSourceUniverses: [{ id: "corpus", sourceClass: "case", sourceIds: ["case-a", "case-b"] }],
      citationSnowballRequired: true
    });
    ledger = recordCoverageAttempt(ledger, {
      id: "check-all", provider: "catalog", query: "cases", status: "succeeded", startedAt, completedAt,
      targetSourceIds: ["case-a", "case-b"], citationSnowball: { direction: "backward", depth: 2, expandedCitationCount: 4 }
    });

    expect(ledger.assessment.sourceUniverses[0].successfullySearchedSourceIds).toEqual(["case-a", "case-b"]);
    expect(ledger.assessment.estimatedRecall).toBe(1);
    expect(ledger.assessment.estimatedRecallBasis).toBe("declared_universe_successfully_searched");
    expect(ledger.assessment.citationSnowball).toMatchObject({ required: true, backwardAttemptCount: 1, maximumDepth: 2, expandedCitationCount: 4, missingDirections: ["forward"] });
    expect(ledger.assessment.decision).toEqual({ action: "stop", reasons: ["declared_universe_exhausted"] });
  });

  it("stops on an explicit attempt budget without converting an empty result into completeness", () => {
    let ledger = createCoverageLedger({ declaredSourceUniverses: [], maximumAttempts: 1 });
    ledger = recordCoverageAttempt(ledger, {
      id: "empty", provider: "p", query: "topic", status: "succeeded", startedAt, completedAt, resultSourceIds: []
    });

    expect(ledger.assessment.estimatedRecall).toBeNull();
    expect(ledger.assessment.saturation.saturated).toBe(false);
    expect(ledger.assessment.decision).toEqual({ action: "stop", reasons: ["budget_exhausted"] });
  });
});

import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import {
  applyReviewRating,
  getFlashcardScheduleSummary,
  importFlashcards,
  listDueFlashcards,
  parseFlashcardsFromMarkdown,
  reviewFlashcard
} from "./learningReview";

describe("learningReview", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("parses flashcards from markdown", () => {
    const cards = parseFlashcardsFromMarkdown("**Front:** Term\n**Back:** Definition");
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toContain("Term");
  });

  it("imports and schedules flashcards as due", () => {
    const result = importFlashcards(handle.projectId, [
      { front: "Q1", back: "A1" },
      { front: "Q2", back: "A2" }
    ]);
    expect(result.imported).toBe(2);
    const due = listDueFlashcards(handle.projectId);
    expect(due.dueCount).toBe(2);
  });

  it("advances scheduling on good rating", () => {
    const { ids } = importFlashcards(handle.projectId, [{ front: "Q", back: "A" }]);
    const updated = reviewFlashcard(ids[0], "good");
    expect(updated.scheduling.repetitions).toBe(1);
    expect(updated.scheduling.intervalDays).toBeGreaterThanOrEqual(1);
  });

  it("resets on again rating", () => {
    const scheduling = applyReviewRating({
      intervalDays: 5,
      easeFactor: 2.5,
      repetitions: 3,
      dueAt: new Date().toISOString(),
      lastReviewedAt: new Date().toISOString()
    }, "again");
    expect(scheduling.repetitions).toBe(0);
    expect(scheduling.intervalDays).toBe(1);
  });

  it("summarizes due now and due tomorrow counts", () => {
    importFlashcards(handle.projectId, [{ front: "Now", back: "A" }]);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    const { ids } = importFlashcards(handle.projectId, [{ front: "Later", back: "B" }]);
    const db = handle.db;
    db.prepare(`
      update flashcards
      set scheduling_json = ?
      where id = ?
    `).run(JSON.stringify({
      intervalDays: 1,
      easeFactor: 2.5,
      repetitions: 1,
      dueAt: tomorrow.toISOString(),
      lastReviewedAt: new Date().toISOString()
    }), ids[0]);

    const summary = getFlashcardScheduleSummary(handle.projectId);
    expect(summary.totalCards).toBeGreaterThanOrEqual(2);
    expect(summary.dueNow).toBeGreaterThanOrEqual(1);
    expect(summary.dueTomorrow).toBeGreaterThanOrEqual(1);
  });
});

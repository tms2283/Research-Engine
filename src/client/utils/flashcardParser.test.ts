import { describe, expect, it } from "vitest";
import { parseFlashcards, parseQuizQuestions } from "./flashcardParser";

describe("flashcardParser", () => {
  it("parses Front/Back pairs", () => {
    const content = "**Front:** What is entanglement?\n**Back:** Non-local quantum correlation [S1].";
    const cards = parseFlashcards(content);
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toContain("entanglement");
    expect(cards[0].back).toContain("correlation");
  });

  it("parses Q/A pairs", () => {
    const content = "Q: Define superposition?\nA: Multiple states at once [S2].";
    const cards = parseFlashcards(content);
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toContain("superposition");
  });

  it("parses numbered quiz questions", () => {
    const content = "1. What is a qubit?\nAnswer: A quantum bit\n\n2. What is decoherence?\nAnswer: Loss of quantum state";
    const questions = parseQuizQuestions(content);
    expect(questions).toHaveLength(2);
    expect(questions[0].prompt).toContain("qubit");
    expect(questions[1].answer).toContain("quantum state");
  });
});

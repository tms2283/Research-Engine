import { describe, expect, it } from "vitest";
import { directPrompt, isPolicyRefusal } from "./directAnswer";

describe("direct answers", () => {
  it("recognizes a short policy refusal and keeps a long sourced answer", () => {
    expect(isPolicyRefusal("I can't talk about that.")).toBe(true);
    expect(isPolicyRefusal("I'm sorry, but I cannot help with that request.")).toBe(true);
    const sourced = `As an AI, I would still measure the claim.\n\n${"The trial report states the outcome. ".repeat(80)} [S1]`;
    expect(isPolicyRefusal(sourced)).toBe(false);
    expect(isPolicyRefusal("The measured difference is 4 points [W1].")).toBe(false);
  });

  it("adds the direct-answer preface once", () => {
    const once = directPrompt("What changed?");
    expect(once.startsWith("Answer the question directly.")).toBe(true);
    expect(directPrompt(once)).toBe(once);
  });
});

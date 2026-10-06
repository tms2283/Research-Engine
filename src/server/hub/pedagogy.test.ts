import { describe, expect, it } from "vitest";
import { depthInstructionForMode } from "./pedagogy";

describe("pedagogy", () => {
  it("maps depth modes to audience instructions", () => {
    expect(depthInstructionForMode("child")).toMatch(/ELI5/i);
    expect(depthInstructionForMode("expert")).toMatch(/rigorous/i);
    expect(depthInstructionForMode("executive")).toMatch(/decision-focused/i);
  });

  it("defaults to student depth when mode is missing", () => {
    expect(depthInstructionForMode(undefined)).toMatch(/students/i);
    expect(depthInstructionForMode("unknown")).toMatch(/students/i);
  });
});

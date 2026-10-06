import type { DepthMode } from "../../shared/types";

const DEPTH_INSTRUCTIONS: Record<DepthMode, string> = {
  child: "simple language, basic analogies, fun and short (ELI5)",
  student: "clear explanations, some analogies, accessible to students",
  practitioner: "applied, practical implications for working professionals",
  expert: "rigorous, nuanced, citations, counter-arguments, expert level",
  socratic: "question-driven exploration that prompts the reader to think",
  analogy: "explain through concrete analogies and metaphors",
  executive: "concise decision-focused summary for busy leaders"
};

export function depthInstructionForMode(mode?: DepthMode | string | null): string {
  if (mode && mode in DEPTH_INSTRUCTIONS) {
    return DEPTH_INSTRUCTIONS[mode as DepthMode];
  }
  return DEPTH_INSTRUCTIONS.student;
}

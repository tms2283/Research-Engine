import type { DepthMode } from "./types";

export const DEPTH_MODES: Array<{ id: DepthMode; label: string }> = [
  { id: "child", label: "Simple" },
  { id: "student", label: "Study" },
  { id: "practitioner", label: "Applied" },
  { id: "expert", label: "Expert" },
  { id: "socratic", label: "Questions" },
  { id: "analogy", label: "Analogy" },
  { id: "executive", label: "Exec" }
];

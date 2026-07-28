export type FrameworkCategory = "logic" | "systems" | "creative" | "adversarial" | "interdisciplinary";

export interface SynthesisFramework {
  id: string;
  name: string;
  category: FrameworkCategory;
  description: string;
  promptDirective: string;
  outputSections: string[];
}

export const SYNTHESIS_FRAMEWORKS: SynthesisFramework[] = [
  {
    id: "first_principles",
    name: "First Principles",
    category: "logic",
    description: "Strip assumptions to fundamentals, then rebuild explanations from evidence only.",
    promptDirective: "Decompose claims into primitives supported by passages. Rebuild a chain of reasoning from [S#] citations only. Flag every assumption not directly evidenced.",
    outputSections: ["Fundamentals", "Rebuilt Model", "Hidden Assumptions"]
  },
  {
    id: "dialectical",
    name: "Dialectical Tension",
    category: "logic",
    description: "Thesis / antithesis / synthesis across conflicting sources.",
    promptDirective: "Identify the strongest thesis and antithesis in the sources. Surface contradictions explicitly. Propose a synthesis that respects both sides or explains which evidence dominates.",
    outputSections: ["Thesis", "Antithesis", "Synthesis", "Residual Uncertainty"]
  },
  {
    id: "bayesian",
    name: "Bayesian Updating",
    category: "logic",
    description: "Prior beliefs vs new evidence; how passages should shift confidence.",
    promptDirective: "State implicit priors in the literature. For each major claim, describe how cited evidence should raise or lower confidence. Never invent numeric probabilities without labeling them as illustrative.",
    outputSections: ["Priors", "Evidence Shifts", "Posterior View"]
  },
  {
    id: "systems_thinking",
    name: "Systems Thinking",
    category: "systems",
    description: "Feedback loops, leverage points, and emergent behavior across sources.",
    promptDirective: "Map actors, stocks, flows, and feedback loops implied by the sources. Identify leverage points and second-order effects. Cite [S#] for each link.",
    outputSections: ["System Map", "Feedback Loops", "Leverage Points", "Emergent Effects"]
  },
  {
    id: "causal_chain",
    name: "Causal Chain Analysis",
    category: "systems",
    description: "Trace multi-hop cause → effect paths with evidence at each hop.",
    promptDirective: "Build causal chains (A→B→C) where each hop is grounded in a passage. Mark weak hops and alternative causal paths.",
    outputSections: ["Primary Chains", "Alternative Paths", "Weakest Links"]
  },
  {
    id: "analogical_bridge",
    name: "Analogical Bridge",
    category: "creative",
    description: "Map structure from one domain onto another when sources span disciplines.",
    promptDirective: "Find structural similarities between ideas in different sources. Propose analogies that illuminate — but label where the analogy breaks down. Cite both sides with [S#].",
    outputSections: ["Source Domains", "Structural Mapping", "Where Analogy Fails", "Illumination"]
  },
  {
    id: "interdisciplinary_fusion",
    name: "Interdisciplinary Fusion",
    category: "interdisciplinary",
    description: "Combine methods or theories from unlike fields into a unified frame.",
    promptDirective: "Identify methods/theories from different disciplines in the sources. Propose a fusion framework that is more than a list — show how concepts constrain each other. Cite all building blocks.",
    outputSections: ["Disciplines Present", "Fusion Framework", "Cross-Constraints", "Novel Implications"]
  },
  {
    id: "serendipity_scan",
    name: "Serendipity Scan",
    category: "creative",
    description: "Hunt non-obvious connections between distant passages.",
    promptDirective: "Prioritize surprising connections between passages that were not written to relate. For each bridge, explain why a typical researcher would miss it and why it might matter.",
    outputSections: ["Unexpected Bridges", "Why It Was Missed", "Research Opportunity"]
  },
  {
    id: "inversion",
    name: "Inversion",
    category: "adversarial",
    description: "Invert the dominant narrative; what if the opposite were true?",
    promptDirective: "State the dominant view in the sources. Invert it rigorously. Find evidence that supports the inversion or explain why inversion fails. Cite [S#].",
    outputSections: ["Dominant View", "Inversion", "Evidence For/Against", "Verdict"]
  },
  {
    id: "red_team",
    name: "Red Team",
    category: "adversarial",
    description: "Attack the strongest claims; find failure modes and blind spots.",
    promptDirective: "Act as a hostile reviewer. Attack the strongest claims using only the provided sources plus explicit identification of evidence gaps. No strawmen.",
    outputSections: ["Target Claims", "Attacks", "Surviving Claims", "Critical Gaps"]
  },
  {
    id: "steel_man",
    name: "Steel Man",
    category: "adversarial",
    description: "Strengthen the weakest opposing view before judging it.",
    promptDirective: "Take the least popular or weakest position in the sources and steel-man it — make it as strong as possible using all available evidence, then evaluate fairly.",
    outputSections: ["Weak Position", "Steel-Manned Version", "Evaluation"]
  },
  {
    id: "breakthrough_lens",
    name: "Breakthrough Lens",
    category: "creative",
    description: "Explicit hunt for hypotheses that would change the field if true.",
    promptDirective: "Your primary job is breakthrough hypotheses: ideas that are (a) grounded in at least two distant passages, (b) non-obvious, (c) testable or falsifiable, (d) potentially field-changing. Rank by novelty × plausibility. Mark speculation clearly.",
    outputSections: ["Breakthrough Hypotheses", "Evidence Web", "Falsification Tests", "If True, What Changes"]
  },
  {
    id: "socratic",
    name: "Socratic Depth",
    category: "logic",
    description: "Question-driven excavation of what we really know vs assume.",
    promptDirective: "Use a sequence of probing questions to expose hidden definitions, scope conditions, and unjustified leaps. Answer each from sources only.",
    outputSections: ["Key Questions", "Answers from Evidence", "Still Open"]
  },
  {
    id: "temporal_layers",
    name: "Temporal Layers",
    category: "systems",
    description: "How understanding evolved across time in the sources.",
    promptDirective: "Layer findings by era or publication context when available. Show paradigm shifts, recurring debates, and what changed minds. Cite [S#].",
    outputSections: ["Timeline", "Paradigm Shifts", "Persistent Debates", "Forecast"]
  }
];

export function listSynthesisFrameworks(): SynthesisFramework[] {
  return SYNTHESIS_FRAMEWORKS;
}

export function getSynthesisFramework(id: string): SynthesisFramework | undefined {
  return SYNTHESIS_FRAMEWORKS.find((framework) => framework.id === id);
}

export function resolveFrameworkDirectives(ids: string[]): SynthesisFramework[] {
  const resolved = ids
    .map((frameworkId) => getSynthesisFramework(frameworkId))
    .filter((framework): framework is SynthesisFramework => Boolean(framework));
  return resolved.length > 0 ? resolved : [getSynthesisFramework("breakthrough_lens")!];
}

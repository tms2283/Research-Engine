/**
 * Thinking Methods Substrate — Method catalog.
 * Lifts synthesis frameworks into first-class MethodDescriptors
 * (prompt | topology | protocol) for Breakthrough Mode and future WEAVER pages.
 */
import {
  SYNTHESIS_FRAMEWORKS,
  type FrameworkCategory,
  type SynthesisFramework
} from "../synthesisFrameworks";

export type MethodKind = "prompt" | "topology" | "protocol" | "native";
export type MethodCategory = FrameworkCategory | "topology" | "scientific";

export interface MethodDescriptor {
  id: string;
  name: string;
  kind: MethodKind;
  category: MethodCategory;
  description: string;
  /** For prompt methods: injected into synthesis. */
  promptDirective?: string;
  outputSections: string[];
  /** Relative cost hint for orchestrators (1 = cheap deterministic, 5 = multi-pass LLM). */
  cost: 1 | 2 | 3 | 4 | 5;
  /** Whether the method is expected to propose falsifiable claims. */
  falsifiability: "required" | "encouraged" | "n/a";
  /** Protocol step method ids (kind === "protocol" only). */
  steps?: string[];
}

function fromFramework(framework: SynthesisFramework): MethodDescriptor {
  const adversarial = framework.category === "adversarial";
  const creative = framework.category === "creative";
  return {
    id: framework.id,
    name: framework.name,
    kind: "prompt",
    category: framework.category,
    description: framework.description,
    promptDirective: framework.promptDirective,
    outputSections: framework.outputSections,
    cost: adversarial || creative ? 3 : 2,
    falsifiability: adversarial || framework.id === "breakthrough_lens" ? "required" : "encouraged"
  };
}

const TOPOLOGY_METHODS: MethodDescriptor[] = [
  {
    id: "structural_gap_scan",
    name: "Structural Gap Scan",
    kind: "topology",
    category: "topology",
    description: "Deterministic InfraNodus-style gaps: high-betweenness nodes in different communities with no edge.",
    outputSections: ["Structural Gaps", "Top Bridges", "Communities"],
    cost: 1,
    falsifiability: "n/a"
  },
  {
    id: "bridge_centrality",
    name: "Bridge Centrality",
    kind: "topology",
    category: "topology",
    description: "Rank graph nodes by betweenness centrality as research leverage points.",
    outputSections: ["Top Bridges"],
    cost: 1,
    falsifiability: "n/a"
  }
];

const PROTOCOL_METHODS: MethodDescriptor[] = [
  {
    id: "adversarial_pack",
    name: "Adversarial Pack",
    kind: "protocol",
    category: "adversarial",
    description: "Red-team the strongest claim, then steel-man the opposing view before judging.",
    outputSections: ["Target Claims", "Attacks", "Steel-Man", "Surviving Claims"],
    cost: 4,
    falsifiability: "required",
    steps: ["red_team", "steel_man"]
  },
  {
    id: "breakthrough_mode",
    name: "Breakthrough Mode",
    kind: "protocol",
    category: "creative",
    description:
      "Composed pathway: topology gaps → serendipity → analogical bridge → breakthrough lens → adversarial pack. Always includes method provenance.",
    outputSections: [
      "Structural Targets",
      "Hypotheses",
      "Evidence Web",
      "Falsification",
      "Surviving Claims",
      "Method Provenance"
    ],
    cost: 5,
    falsifiability: "required",
    steps: [
      "structural_gap_scan",
      "serendipity_scan",
      "analogical_bridge",
      "breakthrough_lens",
      "adversarial_pack"
    ]
  },
  {
    id: "dialectic_protocol",
    name: "Dialectic Protocol",
    kind: "protocol",
    category: "logic",
    description: "Three passes on the same passages: thesis, then antithesis, then a synthesis that quotes both and keeps residual uncertainty.",
    outputSections: ["Thesis", "Antithesis", "Synthesis", "Residual Uncertainty"],
    cost: 4,
    falsifiability: "encouraged",
    steps: ["dialectic_thesis", "dialectic_antithesis", "dialectic_synthesis"]
  }
];

const NATIVE_SCIENTIFIC_METHODS: MethodDescriptor[] = [
  {
    id: "systematic_review_screening",
    name: "Systematic Review Screening",
    kind: "native",
    category: "scientific",
    description: "Deterministic deduplication and declared inclusion/exclusion screening with a PRISMA-like flow receipt.",
    outputSections: ["Included", "Excluded with Reasons", "Flow", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "risk_of_bias",
    name: "Risk-of-Bias Assessment",
    kind: "native",
    category: "scientific",
    description: "Structures explicit reviewer signalling answers into design-specific domain and overall judgments without prestige inference.",
    outputSections: ["Domain Judgments", "Overall Judgment", "Missing Information Debt", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "evidence_certainty",
    name: "Evidence Certainty (GRADE-inspired)",
    kind: "native",
    category: "scientific",
    description: "Applies explicit reviewer judgments to a declared evidence body without prestige inference; this is not formal GRADE certification.",
    outputSections: ["Baseline", "Adjustments", "Certainty", "Debt", "Retained Negative Results", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "meta_analysis",
    name: "Meta-Analysis",
    kind: "native",
    category: "scientific",
    description: "Fixed inverse-variance or DerSimonian-Laird random-effects pooling with heterogeneity and assumptions.",
    outputSections: ["Pooled Effect", "Confidence Interval", "Heterogeneity", "Study Weights", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "bayesian_update",
    name: "Bayesian Evidence Update",
    kind: "native",
    category: "scientific",
    description: "Transparent odds-form sequential update using caller-supplied priors and likelihood ratios.",
    outputSections: ["Prior", "Evidence Trajectory", "Posterior", "Assumptions"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "causal_dag_analysis",
    name: "Causal DAG Identification",
    kind: "native",
    category: "scientific",
    description: "Cycle-safe, collider-aware back-door identification and minimal adjustment sets under declared causal assumptions.",
    outputSections: ["Causal Paths", "Adjustment Sets", "Unobserved Blockers", "Assumptions", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "meta_sensitivity",
    name: "Meta-Analysis Sensitivity",
    kind: "native",
    category: "scientific",
    description: "Leave-one-out influence, prediction intervals, declared-order cumulative analysis, and bounded exploratory Egger diagnostics.",
    outputSections: ["Fixed and Random Effects", "Influence", "Prediction Interval", "Funnel Asymmetry", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "causal_effect_estimation",
    name: "Causal Effect Estimation",
    kind: "native",
    category: "scientific",
    description: "Bounded difference-in-means, stabilized IPTW, and 2x2 difference-in-differences with overlap diagnostics and assumption-conditional interpretation.",
    outputSections: ["Estimand", "Effect and Uncertainty", "Overlap and ESS", "Sensitivity", "Assumption Debt", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "study_identity_resolution",
    name: "Study Identity Resolution",
    kind: "native",
    category: "scientific",
    description: "Conservatively clusters publications, preprints, registrations, datasets, corrections, and retractions into auditable study entities.",
    outputSections: ["Study Clusters", "Merge and Conflict Edges", "Retraction Inheritance", "Unresolved Debt", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  },
  {
    id: "formal_argument_analysis",
    name: "Formal Argument Analysis",
    kind: "native",
    category: "scientific",
    description: "Bounded propositional truth tables and structural argument maps with counterexamples, inconsistency checks, and explicit refusal above safe limits.",
    outputSections: ["Validity", "Counterexamples", "Rule Diagnostics", "Argument Map", "Method Receipt"],
    cost: 1,
    falsifiability: "required"
  }
];

const PROMPT_METHODS: MethodDescriptor[] = SYNTHESIS_FRAMEWORKS.map(fromFramework);

const ALL_METHODS: MethodDescriptor[] = [...PROMPT_METHODS, ...TOPOLOGY_METHODS, ...PROTOCOL_METHODS, ...NATIVE_SCIENTIFIC_METHODS];

const BY_ID = new Map(ALL_METHODS.map((method) => [method.id, method]));

export function listMethodDescriptors(filter?: {
  kind?: MethodKind;
  category?: MethodCategory;
}): MethodDescriptor[] {
  return ALL_METHODS.filter((method) => {
    if (filter?.kind && method.kind !== filter.kind) return false;
    if (filter?.category && method.category !== filter.category) return false;
    return true;
  });
}

export function getMethodDescriptor(id: string): MethodDescriptor | undefined {
  return BY_ID.get(id);
}

export function resolveMethodDescriptors(ids: string[]): MethodDescriptor[] {
  return ids
    .map((methodId) => getMethodDescriptor(methodId))
    .filter((method): method is MethodDescriptor => Boolean(method));
}

/** Prompt methods used inside Breakthrough Mode creative pack (fixed order). */
export const BREAKTHROUGH_PROMPT_PACK = ["serendipity_scan", "analogical_bridge", "breakthrough_lens"] as const;

/** Adversarial pack step ids. */
export const ADVERSARIAL_PACK_STEPS = ["red_team", "steel_man"] as const;

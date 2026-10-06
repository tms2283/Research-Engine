/**
 * The Instrument. One deterministic reading of a project.
 * A model may explain this object. It may not choose the move.
 * This module has no database and no model client.
 */

export const INSTRUMENT_VERSION = 1 as const;

export const RESEARCH_MOVES = [
  "reconcile_egress",
  "ingest_sources",
  "close_verification",
  "mint_claim",
  "open_research_line",
  "inspect_gap",
  "review_memory",
  "ask_within_library"
] as const;

export type ResearchMove = (typeof RESEARCH_MOVES)[number];
export type MoveExecution = "human" | "propose" | "run";
export type GraphAvailability = "ok" | "unavailable";

const NARRATION =
  "A model may explain this reading in the researcher's words. It may not change the move, the brake, or the missing list.";

const SELF_VERIFICATION = "Do not mark a Claim verified from the run that minted it.";
const SEARCH_NOT_COMPLETE = "Do not describe this reading as a completed search.";
const NO_EGRESS = "Do not send source text to a provider.";
const NO_FETCH = "Do not acquire a remote source.";

const SAFE_EGRESS = new Set(["local_only", "allow_configured_providers"]);
const RUN_AUTONOMY = new Set(["autonomous", "full"]);
const KNOWN_AUTONOMY = new Set(["assistive", "guided", "autonomous", "full"]);
const LIVING_STATUS = new Set(["speculative", "testable", "surviving"]);
const RUNGS = new Set(["V0", "V1", "V2", "V3", "V4"]);

export interface InstrumentFocusInput {
  id: string;
  title: string;
  thesisText: string;
  rung: string;
  status: string;
  falsifiers: readonly string[];
  methodRunId: string | null;
  researchLineId: string | null;
}

export interface InstrumentSnapshot {
  projectId: string;
  egressMode: string;
  autonomyLevel: string;
  sourceCount: number;
  passageCount: number;
  openClaimCount: number;
  activeLineCount: number;
  structuralGapCount: number;
  graphStatus: GraphAvailability;
  dueCardCount: number;
  refutedClaimCount: number;
  focus: InstrumentFocusInput | null;
}

export interface InstrumentMove {
  id: ResearchMove;
  label: string;
  because: string;
  undoneIf: string;
  execution: MoveExecution;
}

export interface InstrumentFocusView {
  claimId: string;
  title: string;
  thesis: string;
  rung: "V0" | "V1" | "V2" | "V3" | "V4";
  status: "speculative" | "testable" | "surviving";
  falsifiers: string[];
  missing: Array<"falsifiers" | "method_run" | "research_line">;
}

export interface InstrumentReading {
  version: typeof INSTRUMENT_VERSION;
  projectId: string;
  authority: "instrument";
  generatedBy: "deterministic";
  narration: typeof NARRATION;
  custody: {
    egressMode: string;
    autonomy: string;
    agentMayFetch: boolean;
    agentMayEgress: boolean;
    brake: string | null;
  };
  focus: InstrumentFocusView | null;
  library: {
    sources: number;
    passages: number;
    openClaims: number;
    structuralGaps: number;
    graph: GraphAvailability;
    dueCards: number;
    activeLines: number;
    refutedClaims: number;
    searchComplete: false;
  };
  move: InstrumentMove;
  queue: Array<Pick<InstrumentMove, "id" | "label" | "because">>;
  forbidden: string[];
}

interface Normalized {
  projectId: string;
  egressMode: string;
  autonomy: string;
  sources: number;
  passages: number;
  openClaims: number;
  activeLines: number;
  gaps: number;
  graph: GraphAvailability;
  dueCards: number;
  refutedClaims: number;
  focus: InstrumentFocusView | null;
  egressSafe: boolean;
  mayRun: boolean;
  mayNetwork: boolean;
  brake: string | null;
  verificationDebt: boolean;
}

function countOf(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

function cleanList(values: readonly string[] | null | undefined): string[] {
  if (!values) return [];
  return values.map((item) => item.trim()).filter((item) => item.length > 0);
}

function normalize(snapshot: InstrumentSnapshot): Normalized {
  const egressMode = String(snapshot.egressMode || "").trim();
  const rawAutonomy = String(snapshot.autonomyLevel || "").trim();
  const autonomyKnown = KNOWN_AUTONOMY.has(rawAutonomy);
  const autonomy = autonomyKnown ? rawAutonomy : "assistive";
  const egressSafe = SAFE_EGRESS.has(egressMode);
  const mayRun = RUN_AUTONOMY.has(autonomy);
  const mayNetwork = egressSafe && egressMode === "allow_configured_providers" && mayRun;

  let brake: string | null = null;
  if (!egressMode || egressMode === "unrestricted" || !egressSafe) {
    brake = egressMode === "unrestricted"
      ? "Unrestricted egress is not a decision. The instrument authorizes neither fetch nor egress until the project is local-only or limited to configured providers."
      : "Egress mode is not a recognized value. The instrument fails closed.";
  } else if (!autonomyKnown) {
    brake = "Autonomy is not a recognized value. The instrument treats it as assistive.";
  } else if (!mayRun) {
    brake = "This autonomy may propose. It does not fetch, and it does not send source text out.";
  } else if (egressMode === "local_only") {
    brake = "Egress is closed. The agent may run local moves. It may not open the network.";
  } else {
    brake = "Network calls are limited to configured providers. Each call still needs an authorization record.";
  }

  const focusInput = snapshot.focus;
  const status = String(focusInput?.status || "").trim();
  const living = focusInput && LIVING_STATUS.has(status) ? focusInput : null;
  const falsifiers = cleanList(living?.falsifiers);
  const missing: InstrumentFocusView["missing"] = [];
  if (living && falsifiers.length === 0) missing.push("falsifiers");
  if (living && !String(living.methodRunId || "").trim()) missing.push("method_run");
  if (living && !String(living.researchLineId || "").trim()) missing.push("research_line");
  const rung = RUNGS.has(String(living?.rung)) ? living!.rung as InstrumentFocusView["rung"] : "V4";

  const focus: InstrumentFocusView | null = living
    ? {
        claimId: String(living.id),
        title: String(living.title || "").trim(),
        thesis: String(living.thesisText || "").trim(),
        rung,
        status: status as InstrumentFocusView["status"],
        falsifiers,
        missing
      }
    : null;

  const graph: GraphAvailability = snapshot.graphStatus === "ok" ? "ok" : "unavailable";
  const gaps = graph === "ok" ? countOf(snapshot.structuralGapCount) : 0;

  return {
    projectId: String(snapshot.projectId || ""),
    egressMode,
    autonomy,
    sources: countOf(snapshot.sourceCount),
    passages: countOf(snapshot.passageCount),
    openClaims: countOf(snapshot.openClaimCount),
    activeLines: countOf(snapshot.activeLineCount),
    gaps,
    graph,
    dueCards: countOf(snapshot.dueCardCount),
    refutedClaims: countOf(snapshot.refutedClaimCount),
    focus,
    egressSafe,
    mayRun,
    mayNetwork,
    brake,
    verificationDebt: Boolean(focus && (missing.includes("falsifiers") || missing.includes("method_run"))) || countOf(snapshot.openClaimCount) > 0
  };
}

function executionFor(move: ResearchMove, state: Normalized): MoveExecution {
  if (move === "reconcile_egress") return "human";
  if (move === "ingest_sources") return state.mayNetwork ? "run" : "human";
  if (!state.mayRun) return "propose";
  return "run";
}

function describe(id: ResearchMove, state: Normalized): Omit<InstrumentMove, "execution"> {
  switch (id) {
    case "reconcile_egress":
      return {
        id,
        label: "Reconcile egress",
        because: "The project is not in a mode that can authorize a network call.",
        undoneIf: "Egress is local-only or limited to configured providers."
      };
    case "ingest_sources":
      return {
        id,
        label: "Ingest a source",
        because: "The library has no sources, so a question would have nothing to cite.",
        undoneIf: "At least one source is stored on the project."
      };
    case "close_verification":
      return {
        id,
        label: "Close verification debt",
        because: state.focus && (state.focus.missing.includes("falsifiers") || state.focus.missing.includes("method_run"))
          ? "The living Claim is missing a falsifier or a method receipt."
          : "Weak, conflicting, or unsupported claims are still open.",
        undoneIf: "The living Claim has a falsifier and a method receipt, and no weak, conflicting, or unsupported claim remains."
      };
    case "mint_claim":
      return {
        id,
        label: "Mint a Claim",
        because: state.refutedClaims > 0
          ? "Sources exist and no living Claim does. Refuted Claims stay on the record and are not the focus."
          : "Sources exist and the project has no living Claim.",
        undoneIf: "A living Claim is the focus."
      };
    case "open_research_line":
      return {
        id,
        label: "Open a research line",
        because: "Sources exist and no research line is active, so multi-step work has nowhere to stay.",
        undoneIf: "An active research line exists."
      };
    case "inspect_gap":
      return {
        id,
        label: "Inspect a structural gap",
        because: "The graph names a gap between concepts that are otherwise present.",
        undoneIf: "The graph reports no structural gap."
      };
    case "review_memory":
      return {
        id,
        label: "Review due cards",
        because: "Memory cards are due, and forgetting is part of the library going stale.",
        undoneIf: "No card is due."
      };
    case "ask_within_library":
      return {
        id,
        label: "Ask inside the library",
        because: "Custody, the Claim, and the queue are quiet enough for a question against sources already held.",
        undoneIf: "A higher-priority condition becomes true, or the question is not in the sources."
      };
  }
}

function applicable(state: Normalized): ResearchMove[] {
  const moves: ResearchMove[] = [];
  if (!state.egressSafe) moves.push("reconcile_egress");
  if (state.sources === 0) moves.push("ingest_sources");
  if (state.verificationDebt) moves.push("close_verification");
  if (!state.focus && state.sources > 0) moves.push("mint_claim");
  if (state.activeLines === 0 && state.sources > 0) moves.push("open_research_line");
  if (state.graph === "ok" && state.gaps > 0) moves.push("inspect_gap");
  if (state.dueCards > 0) moves.push("review_memory");
  if (moves.length === 0) moves.push("ask_within_library");
  return moves;
}

export function deriveInstrumentReading(snapshot: InstrumentSnapshot): InstrumentReading {
  const state = normalize(snapshot);
  const ids = applicable(state);
  const moveBody = describe(ids[0], state);
  const move: InstrumentMove = { ...moveBody, execution: executionFor(moveBody.id, state) };
  const forbidden = [SELF_VERIFICATION, SEARCH_NOT_COMPLETE];
  if (!state.mayNetwork) {
    forbidden.push(NO_EGRESS, NO_FETCH);
  }

  return {
    version: INSTRUMENT_VERSION,
    projectId: state.projectId,
    authority: "instrument",
    generatedBy: "deterministic",
    narration: NARRATION,
    custody: {
      egressMode: state.egressMode,
      autonomy: state.autonomy,
      agentMayFetch: state.mayNetwork,
      agentMayEgress: state.mayNetwork,
      brake: state.brake
    },
    focus: state.focus,
    library: {
      sources: state.sources,
      passages: state.passages,
      openClaims: state.openClaims,
      structuralGaps: state.gaps,
      graph: state.graph,
      dueCards: state.dueCards,
      activeLines: state.activeLines,
      refutedClaims: state.refutedClaims,
      searchComplete: false
    },
    move,
    queue: ids.slice(1, 6).map((id) => {
      const item = describe(id, state);
      return { id: item.id, label: item.label, because: item.because };
    }),
    forbidden
  };
}

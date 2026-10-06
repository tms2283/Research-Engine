import { describe, expect, it } from "vitest";
import { deriveInstrumentReading, type InstrumentSnapshot } from "./instrument";

function snapshot(overrides: Partial<InstrumentSnapshot> = {}): InstrumentSnapshot {
  return {
    projectId: "prj_test",
    egressMode: "local_only",
    autonomyLevel: "guided",
    sourceCount: 0,
    passageCount: 0,
    openClaimCount: 0,
    activeLineCount: 0,
    structuralGapCount: 0,
    graphStatus: "ok",
    dueCardCount: 0,
    refutedClaimCount: 0,
    focus: null,
    ...overrides
  };
}

const quietLibrary = {
  sourceCount: 3,
  passageCount: 12,
  activeLineCount: 1,
  focus: {
    id: "eo_1",
    title: "Cold exposure",
    thesisText: "Cold exposure raises brown-fat activity in adults.",
    rung: "V1",
    status: "testable",
    falsifiers: ["A preregistered trial finds no increase."],
    methodRunId: "mr_1",
    researchLineId: "ln_1"
  }
};

describe("deriveInstrumentReading", () => {
  it("sends an empty local project to the human to ingest, and never marks the search complete", () => {
    const reading = deriveInstrumentReading(snapshot());
    expect(reading.move.id).toBe("ingest_sources");
    expect(reading.move.execution).toBe("human");
    expect(reading.custody.agentMayFetch).toBe(false);
    expect(reading.custody.agentMayEgress).toBe(false);
    expect(reading.library.searchComplete).toBe(false);
    expect(reading.forbidden).toContain("Do not describe this reading as a completed search.");
    expect(reading.authority).toBe("instrument");
  });

  it("fails closed on unrestricted egress even when the library looks ready", () => {
    const reading = deriveInstrumentReading(snapshot({
      ...quietLibrary,
      egressMode: "unrestricted",
      autonomyLevel: "full"
    }));
    expect(reading.move.id).toBe("reconcile_egress");
    expect(reading.move.execution).toBe("human");
    expect(reading.custody.agentMayFetch).toBe(false);
    expect(reading.custody.agentMayEgress).toBe(false);
    expect(reading.custody.brake).toMatch(/not a decision/i);
    expect(reading.queue.map((item) => item.id)).not.toContain("reconcile_egress");
  });

  it("treats an unknown egress mode as closed and an unknown autonomy as assistive", () => {
    const reading = deriveInstrumentReading(snapshot({
      egressMode: "ask_each_time",
      autonomyLevel: "yolo",
      sourceCount: 2
    }));
    expect(reading.move.id).toBe("reconcile_egress");
    expect(reading.custody.autonomy).toBe("assistive");
    expect(reading.custody.agentMayEgress).toBe(false);
  });

  it("lets a configured autonomous project open the network and no one else", () => {
    const allowed = deriveInstrumentReading(snapshot({
      ...quietLibrary,
      egressMode: "allow_configured_providers",
      autonomyLevel: "autonomous"
    }));
    expect(allowed.custody.agentMayFetch).toBe(true);
    expect(allowed.custody.agentMayEgress).toBe(true);
    expect(allowed.move.id).toBe("ask_within_library");
    expect(allowed.move.execution).toBe("run");

    const guided = deriveInstrumentReading(snapshot({
      ...quietLibrary,
      egressMode: "allow_configured_providers",
      autonomyLevel: "guided"
    }));
    expect(guided.custody.agentMayFetch).toBe(false);
    expect(guided.move.execution).toBe("propose");
  });

  it("puts a Claim that cannot be killed ahead of minting and ahead of gaps", () => {
    const reading = deriveInstrumentReading(snapshot({
      sourceCount: 4,
      activeLineCount: 1,
      structuralGapCount: 3,
      focus: {
        id: "eo_2",
        title: "Bare thesis",
        thesisText: "The effect is real.",
        rung: "V4",
        status: "speculative",
        falsifiers: ["  "],
        methodRunId: null,
        researchLineId: "ln_2"
      }
    }));
    expect(reading.move.id).toBe("close_verification");
    expect(reading.focus?.missing).toEqual(["falsifiers", "method_run"]);
    expect(reading.move.execution).toBe("propose");
    expect(reading.queue.map((item) => item.id)).toContain("inspect_gap");
  });

  it("does not let a refuted Claim occupy the focus", () => {
    const reading = deriveInstrumentReading(snapshot({
      sourceCount: 2,
      refutedClaimCount: 1,
      focus: {
        id: "eo_dead",
        title: "Retired",
        thesisText: "This was wrong.",
        rung: "V0",
        status: "refuted",
        falsifiers: ["It failed."],
        methodRunId: "mr_9",
        researchLineId: null
      }
    }));
    expect(reading.focus).toBeNull();
    expect(reading.move.id).toBe("mint_claim");
    expect(reading.library.refutedClaims).toBe(1);
    expect(reading.move.because).toMatch(/Refuted/);
  });

  it("does not treat an unavailable graph as zero gaps worth inspecting", () => {
    const reading = deriveInstrumentReading(snapshot({
      ...quietLibrary,
      graphStatus: "unavailable",
      structuralGapCount: 9,
      autonomyLevel: "autonomous"
    }));
    expect(reading.library.graph).toBe("unavailable");
    expect(reading.library.structuralGaps).toBe(0);
    expect(reading.move.id).toBe("ask_within_library");
    expect(reading.queue.map((item) => item.id)).not.toContain("inspect_gap");
  });

  it("coerces nonsense counts to empty and still returns one move", () => {
    const reading = deriveInstrumentReading(snapshot({
      sourceCount: Number.NaN,
      passageCount: -3,
      dueCardCount: 1.8
    }));
    expect(reading.library.sources).toBe(0);
    expect(reading.library.passages).toBe(0);
    expect(reading.move.id).toBe("ingest_sources");
    expect(reading.queue[0]?.id).toBe("review_memory");
  });

  it("asks inside a quiet library without calling the search finished", () => {
    const reading = deriveInstrumentReading(snapshot(quietLibrary));
    expect(reading.move.id).toBe("ask_within_library");
    expect(reading.library.searchComplete).toBe(false);
    expect(reading.queue).toEqual([]);
    expect(reading.forbidden[0]).toMatch(/verified from the run that minted it/);
  });
});

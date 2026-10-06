import { afterEach, describe, expect, it } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import {
  bindClaimDependency,
  claimStaleness,
  knowledgeDelta,
  markClaimVerified,
  mintClaim,
  recordCounterArgument,
  recordPreregistration,
  regenerateClaimBriefing,
  verificationQueue
} from "./claimWeek";
import { appendEpistemicEvent, createEpistemicObject, getEpistemicObject } from "./epistemicObjects";
import { evaluateIndependentVerification, type IndependentVerificationInput } from "./independentVerification";
import { persistMethodRun } from "./thinking/methodRunLedger";

function prereg(afterProse?: boolean) {
  return {
    hypothesis: "Cold pressure changes the binding rate.",
    arms: ["pressure", "control"],
    metric: "binding rate",
    gate: "rate differs by more than the pre-set margin",
    falsifiers: ["The arms do not separate."],
    exclusions: ["runs with a broken seal"],
    dataHash: "sha256:abc123",
    afterProse
  };
}

describe("claim week", () => {
  let handle: TestDbHandle | null = null;

  afterEach(() => {
    handle?.cleanup();
    handle = null;
  });

  it("mints only a pinned run, queues the gaps, and keeps verification from flipping", () => {
    handle = setupTestDb();
    const pinned = persistMethodRun({
      projectId: handle.projectId,
      methods: ["formal_argument_analysis"],
      inputs: {},
      outputs: {},
      passageIds: ["psg_pin_1"]
    });
    const generating = persistMethodRun({
      projectId: handle.projectId,
      methods: ["formal_argument_analysis"],
      inputs: {},
      outputs: { status: "generating" },
      passageIds: ["psg_pin_1"]
    });

    const unpinned = mintClaim({
      projectId: handle.projectId,
      title: "Loose thesis",
      thesisText: "A thesis with no method run and no pins."
    });
    expect(unpinned.minted).toBe(false);
    expect(unpinned.refusal).toContain("Unpinned thesis refused");

    const minted = mintClaim({
      projectId: handle.projectId,
      title: "Pinned claim",
      thesisText: "Cold pressure binding is recorded in the pinned passage.",
      methodRunId: pinned.id,
      falsifiers: ["A later passage contradicts the binding."]
    });
    expect(minted.minted).toBe(true);
    expect(minted.object?.status).toBe("testable");
    expect(minted.object?.methodRunId).toBe(pinned.id);

    createEpistemicObject({
      projectId: handle.projectId,
      title: "Open speculation",
      thesisText: "This thesis has no pins and no falsifiers.",
      status: "speculative"
    });
    const queue = verificationQueue(handle.projectId);
    expect(queue.rows.some((row) => row.id === minted.object?.id)).toBe(false);
    const open = queue.rows.find((row) => row.title === "Open speculation");
    expect(open?.reasons).toEqual(expect.arrayContaining(["missing_falsifiers", "missing_pins"]));

    const selfCheck = markClaimVerified(minted.object!.id, { runId: pinned.id });
    expect(selfCheck.accepted).toBe(false);
    expect(selfCheck.reason).toContain("minted it");
    expect(selfCheck.status).toBe("testable");

    const generatingCheck = markClaimVerified(minted.object!.id, { runId: generating.id });
    expect(generatingCheck.accepted).toBe(false);
    expect(generatingCheck.reason).toContain("generating run cannot mark");
    expect(getEpistemicObject(minted.object!.id).rung).toBe(minted.object!.rung);

    const sameRun = evaluateIndependentVerification(verificationInput({
      verifiedBy: {
        runId: "generation-run",
        executionBoundaryId: "boundary-a",
        providerId: "provider-b",
        modelId: "model-b"
      }
    }));
    expect(sameRun.accepted).toBe(false);
    expect(sameRun.verificationDebt).toContain("same_run_as_generator");

    const before = getEpistemicObject(minted.object!.id);
    const countered = recordCounterArgument(before.id, { text: "The chamber seal may explain the binding." });
    expect(countered.status).toBe(before.status);
    expect(countered.rung).toBe(before.rung);
    const events = handle.db.prepare(
      "select kind, payload_json from epistemic_object_events where epistemic_object_id = ? and kind = 'counter_argument'"
    ).all(before.id) as Array<{ kind: string; payload_json: string }>;
    expect(events).toHaveLength(1);
    expect(events[0]?.payload_json).toContain("counter_argument");

    const prospective = recordPreregistration(before.id, prereg());
    expect(prospective.timing).toBe("prospective");
    appendEpistemicEvent(before.id, "result_prose", "Results were written.", { resultProse: "The arms did not separate." });
    const retrospective = recordPreregistration(before.id, prereg());
    expect(retrospective.timing).toBe("retrospective");

    const delta = knowledgeDelta(handle.projectId, "1970-01-01T00:00:00.000Z", "2999-01-01T00:00:00.000Z");
    expect(delta.eventCount).toBeGreaterThan(0);
    expect(delta.markdown).toContain("Knowledge delta");
    expect(delta.markdown).not.toContain("graph animation");
    const artifact = handle.db.prepare("select type from artifacts where id = ?").get(delta.artifactId) as { type: string };
    expect(artifact.type).toBe("briefing");
    const empty = knowledgeDelta(handle.projectId, "1970-01-01T00:00:00.000Z", "1970-01-02T00:00:00.000Z");
    expect(empty.eventCount).toBe(0);

    const bound = bindClaimDependency(before.id);
    expect(claimStaleness(before.id).stale).toBe(false);
    handle.db.prepare("update epistemic_objects set rung = 'V3' where id = ?").run(before.id);
    expect(claimStaleness(before.id).stale).toBe(true);
    const regenerated = regenerateClaimBriefing(before.id);
    expect(regenerated.version).toBe(bound.version + 1);
    expect(regenerated.fingerprint).not.toBe(bound.fingerprint);
    expect(claimStaleness(before.id).stale).toBe(false);
    const versions = handle.db.prepare("select count(*) as count from artifact_versions where artifact_id = ?").get(bound.artifactId) as { count: number };
    expect(versions.count).toBe(2);
  });
});

function verificationInput(overrides: Partial<IndependentVerificationInput> = {}): IndependentVerificationInput {
  const claim = { claimId: "claim-1", versionId: "version-3", text: "The intervention reduces mortality." };
  return {
    assignmentId: "verify-1",
    claims: [claim],
    allowedEvidence: [{ passageId: "passage-1", digest: "sha256:evidence-1" }],
    generatedBy: {
      runId: "generation-run",
      executionBoundaryId: "boundary-a",
      providerId: "provider-a",
      modelId: "model-a"
    },
    verifiedBy: {
      runId: "verification-run",
      executionBoundaryId: "boundary-b",
      providerId: "provider-b",
      modelId: "model-b"
    },
    isolation: {
      generatorTranscriptIncluded: false,
      generatorRationaleIncluded: false,
      evidenceSetLockedBeforeVerification: true
    },
    decisions: [{
      claim: { claimId: claim.claimId, versionId: claim.versionId },
      verdict: "supported",
      citedPassageIds: ["passage-1"],
      rationale: "The assigned passage directly reports lower mortality.",
      grounding: { supported: true, invalidCitationIds: [], contradictionWarnings: [] }
    }],
    completedAt: "2026-08-13T12:00:00.000Z",
    ...overrides
  };
}

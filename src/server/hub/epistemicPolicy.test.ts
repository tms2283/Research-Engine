import { describe, expect, it } from "vitest";
import {
  decideEpistemicTransition,
  type EpistemicReceipt,
  type EpistemicState,
  type ProposedEpistemicState
} from "./epistemicPolicy";

const claim = { claimId: "claim-1", versionId: "version-1" };
const evaluationAt = "2030-01-01T00:00:00.000Z";
const current = (rung: EpistemicState["rung"], status: EpistemicState["status"] = "speculative"): EpistemicState => ({
  claim,
  rung,
  status
});
const provenance = { origin: "external" as const, locator: "ledger://receipt" };

function decide(from: EpistemicState, proposal: Partial<ProposedEpistemicState> & Pick<ProposedEpistemicState, "rung">) {
  return decideEpistemicTransition({
    current: from,
    proposal: { claim, status: "testable", receipts: [], ...proposal },
    evaluationAt
  });
}

const v1Receipts: EpistemicReceipt[] = [
  { kind: "evidence_link", id: "evidence-1", claim, provenance, evidenceIds: ["passage-7"] },
  { kind: "falsifier_method", id: "method-1", claim, provenance, falsifier: "A failed replication", methodId: "replication-v2" }
];

describe("decideEpistemicTransition", () => {
  it("rejects an illegal V4 to V0 rung jump even when a machine receipt exists", () => {
    const result = decide(current("V4"), {
      rung: "V0",
      receipts: [{
        kind: "machine_verification", id: "verify-1", claim, provenance,
        verifierId: "proof-checker", verificationDigest: "sha256:abc", outcome: "passed"
      }]
    });
    expect(result.accepted).toBe(false);
    expect(result.verificationDebt).toContain("illegal_rung_jump");
  });

  it("fails closed for V1 when evidence is not paired with a falsifier/method receipt", () => {
    const result = decide(current("V2"), {
      rung: "V1",
      receipts: [v1Receipts[0]]
    });
    expect(result.accepted).toBe(false);
    expect(result.verificationDebt).toEqual(["v1_requires_falsifier_method"]);
  });

  it("accepts V1 only with claim-linked evidence and an explicit falsifier/method", () => {
    const result = decide(current("V2"), { rung: "V1", receipts: v1Receipts });
    expect(result).toMatchObject({ accepted: true, verificationDebt: [] });
  });

  it("requires a current, resolvable, non-counterfactual V2 forecast shadow", () => {
    const valid = decide(current("V3"), {
      rung: "V2",
      receipts: [{
        kind: "forecast_shadow", id: "shadow-1", claim, provenance,
        resolverUri: "https://resolver.example/outcome", resolvesAt: "2030-06-01T00:00:00.000Z", probability: 0.65
      }]
    });
    const expired = decide(current("V3"), {
      rung: "V2",
      receipts: [{
        kind: "forecast_shadow", id: "shadow-2", claim, provenance,
        resolverUri: "https://resolver.example/outcome", resolvesAt: "2029-12-31T00:00:00.000Z", probability: 0.65
      }]
    });
    expect(valid.accepted).toBe(true);
    expect(expired).toMatchObject({ accepted: false, verificationDebt: ["v2_requires_resolvable_forecast_shadow"] });
  });

  it("rejects an owner preference as V3 evidence but accepts an adjudication outcome", () => {
    const preference = decide(current("V4"), {
      rung: "V3",
      receipts: [{
        kind: "owner_adjudication", id: "owner-1", claim, provenance: { origin: "owner", locator: "task://review-1" },
        ownerId: "owner-a", taskClass: "owner_adjudication", decisionKind: "preference"
      }]
    });
    const outcome = decide(current("V4"), {
      rung: "V3",
      receipts: [{
        kind: "owner_adjudication", id: "owner-2", claim, provenance: { origin: "owner", locator: "task://review-2" },
        ownerId: "owner-a", taskClass: "owner_adjudication", decisionKind: "outcome", outcome: "accepted"
      }]
    });
    expect(preference).toMatchObject({ accepted: false, verificationDebt: ["v3_requires_owner_adjudication_outcome"] });
    expect(outcome.accepted).toBe(true);
  });

  it("rejects a V0 machine receipt tied to another claim version", () => {
    const result = decide(current("V1"), {
      rung: "V0",
      receipts: [{
        kind: "machine_verification", id: "verify-stale", claim: { ...claim, versionId: "version-0" }, provenance,
        verifierId: "proof-checker", verificationDigest: "sha256:abc", outcome: "passed"
      }]
    });
    expect(result).toMatchObject({ accepted: false, verificationDebt: ["v0_requires_exact_machine_verification"] });
  });

  it("rejects a transition proposal bound to a different current claim version", () => {
    const staleCurrent: EpistemicState = {
      ...current("V1"),
      claim: { ...claim, versionId: "version-0" }
    };
    const result = decide(staleCurrent, {
      rung: "V0",
      receipts: [{
        kind: "machine_verification",
        id: "verify-current",
        claim,
        provenance,
        verifierId: "proof-checker",
        verificationDigest: "sha256:current",
        outcome: "passed"
      }]
    });
    expect(result).toMatchObject({ accepted: false, verificationDebt: ["claim_version_mismatch"] });
  });

  it("does not attach derived confidence to V4 or promote on internal red-team material alone", () => {
    const v4 = decide(current("V4"), { rung: "V4", derivedConfidence: 0.91 });
    const redTeamOnly = decide(current("V2"), {
      rung: "V1",
      receipts: v1Receipts.map((receipt) => ({
        ...receipt,
        provenance: { origin: "internal_red_team" as const, locator: "run://red-team-9" }
      }))
    });
    expect(v4).toMatchObject({ accepted: false, verificationDebt: ["v4_cannot_carry_derived_confidence"] });
    expect(redTeamOnly.accepted).toBe(false);
    expect(redTeamOnly.verificationDebt).toContain("promotion_cannot_rely_on_internal_red_team_alone");
  });

  it("always permits a demotion or refutation when a negative result is preserved with provenance", () => {
    const negative: EpistemicReceipt = {
      kind: "negative_result", id: "negative-1", claim, provenance,
      observedAt: "2029-12-15T00:00:00.000Z", result: "Replication did not reproduce the effect"
    };
    const demotion = decide(current("V0", "surviving"), { rung: "V4", receipts: [negative] });
    const refutation = decide(current("V0", "surviving"), { rung: "V0", status: "refuted", receipts: [negative] });
    expect(demotion.accepted).toBe(true);
    expect(refutation.accepted).toBe(true);
    expect(demotion.retainedNegativeResults).toEqual([expect.objectContaining({ receiptId: "negative-1", result: "Replication did not reproduce the effect" })]);
  });
});

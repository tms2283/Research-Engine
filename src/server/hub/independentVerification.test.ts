import { describe, expect, it } from "vitest";
import {
  evaluateIndependentVerification,
  type IndependentVerificationInput
} from "./independentVerification";

const claim = {
  claimId: "claim-1",
  versionId: "version-3",
  text: "The intervention reduces mortality."
};

function input(overrides: Partial<IndependentVerificationInput> = {}): IndependentVerificationInput {
  return {
    assignmentId: "verify-1",
    claims: [claim],
    allowedEvidence: [
      { passageId: "passage-1", digest: "sha256:evidence-1" },
      { passageId: "passage-2", digest: "sha256:evidence-2" }
    ],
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
      grounding: {
        supported: true,
        invalidCitationIds: [],
        contradictionWarnings: []
      }
    }],
    completedAt: "2026-08-13T12:00:00.000Z",
    ...overrides
  };
}

describe("independent verification", () => {
  it("issues an exact-version machine receipt only for independently grounded support", () => {
    const result = evaluateIndependentVerification(input());

    expect(result.accepted).toBe(true);
    expect(result.independenceLevel).toBe("provider_diverse");
    expect(result.claimResults).toEqual([
      expect.objectContaining({
        claim: { claimId: "claim-1", versionId: "version-3" },
        accepted: true,
        verificationDebt: []
      })
    ]);
    expect(result.machineVerificationReceipts).toEqual([
      expect.objectContaining({
        kind: "machine_verification",
        claim: { claimId: "claim-1", versionId: "version-3" },
        outcome: "passed",
        provenance: expect.objectContaining({ origin: "machine" })
      })
    ]);
    expect(result.receiptDigest).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it("rejects self-verification in the same run or execution boundary", () => {
    const result = evaluateIndependentVerification(input({
      verifiedBy: {
        runId: "generation-run",
        executionBoundaryId: "boundary-a",
        providerId: "provider-b",
        modelId: "model-b"
      }
    }));

    expect(result.accepted).toBe(false);
    expect(result.verificationDebt).toEqual(expect.arrayContaining([
      "same_run_as_generator",
      "same_execution_boundary_as_generator"
    ]));
    expect(result.machineVerificationReceipts).toEqual([]);
  });

  it("invalidates every receipt when generator reasoning leaks into the verifier context", () => {
    const result = evaluateIndependentVerification(input({
      isolation: {
        generatorTranscriptIncluded: true,
        generatorRationaleIncluded: true,
        evidenceSetLockedBeforeVerification: true
      }
    }));

    expect(result.verificationDebt).toEqual(expect.arrayContaining([
      "generator_transcript_exposed",
      "generator_rationale_exposed"
    ]));
    expect(result.machineVerificationReceipts).toEqual([]);
  });

  it("fails closed on stale claim versions", () => {
    const result = evaluateIndependentVerification(input({
      decisions: [{
        claim: { claimId: "claim-1", versionId: "version-2" },
        verdict: "supported",
        citedPassageIds: ["passage-1"],
        rationale: "A decision about an obsolete version.",
        grounding: { supported: true, invalidCitationIds: [], contradictionWarnings: [] }
      }]
    }));

    expect(result.accepted).toBe(false);
    expect(result.claimResults[0].verificationDebt).toContain("missing_exact_claim_decision");
    expect(result.verificationDebt).toContain("decision_for_unassigned_claim_version");
  });

  it("does not certify uncited, invalidly cited, contradicted, or ambiguous support", () => {
    for (const decision of [
      {
        verdict: "supported" as const,
        citedPassageIds: [] as string[],
        grounding: { supported: true, invalidCitationIds: [], contradictionWarnings: [] }
      },
      {
        verdict: "supported" as const,
        citedPassageIds: ["not-assigned"],
        grounding: { supported: true, invalidCitationIds: ["not-assigned"], contradictionWarnings: [] }
      },
      {
        verdict: "supported" as const,
        citedPassageIds: ["passage-1"],
        grounding: { supported: false, invalidCitationIds: [], contradictionWarnings: ["directional contradiction"] }
      },
      {
        verdict: "uncertain" as const,
        citedPassageIds: ["passage-1"],
        grounding: { supported: true, invalidCitationIds: [], contradictionWarnings: [] }
      }
    ]) {
      const result = evaluateIndependentVerification(input({
        decisions: [{
          claim: { claimId: claim.claimId, versionId: claim.versionId },
          rationale: "Deliberately insufficient verification.",
          ...decision
        }]
      }));

      expect(result.accepted).toBe(false);
      expect(result.machineVerificationReceipts).toEqual([]);
      expect(result.claimResults[0].verificationDebt.length).toBeGreaterThan(0);
    }
  });

  it("retains a contradiction as a negative result instead of converting it to confidence", () => {
    const result = evaluateIndependentVerification(input({
      decisions: [{
        claim: { claimId: claim.claimId, versionId: claim.versionId },
        verdict: "contradicted",
        citedPassageIds: ["passage-2"],
        rationale: "The assigned passage reports increased mortality.",
        grounding: {
          supported: false,
          invalidCitationIds: [],
          contradictionWarnings: ["Evidence reverses the claim direction."]
        }
      }]
    }));

    expect(result.claimResults[0]).toMatchObject({ accepted: false, verdict: "contradicted" });
    expect(result.negativeResults).toEqual([
      expect.objectContaining({
        claim: { claimId: "claim-1", versionId: "version-3" },
        citedPassageIds: ["passage-2"]
      })
    ]);
    expect(result.machineVerificationReceipts).toEqual([]);
  });

  it("requires one and only one decision for every assigned claim version", () => {
    const duplicate = input().decisions[0];
    const result = evaluateIndependentVerification(input({ decisions: [duplicate, duplicate] }));

    expect(result.accepted).toBe(false);
    expect(result.verificationDebt).toContain("duplicate_claim_decision");
    expect(result.machineVerificationReceipts).toEqual([]);
  });

  it("recognizes procedural independence without overstating model diversity", () => {
    const result = evaluateIndependentVerification(input({
      verifiedBy: {
        runId: "verification-run",
        executionBoundaryId: "boundary-b",
        providerId: "provider-a",
        modelId: "model-a"
      }
    }));

    expect(result.accepted).toBe(true);
    expect(result.independenceLevel).toBe("procedural");
  });
});

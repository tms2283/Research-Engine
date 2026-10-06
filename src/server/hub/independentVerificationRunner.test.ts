import { describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { ingestSource } from "./ingestion";
import { createEpistemicObject } from "./epistemicObjects";
import { submitIndependentVerification } from "./independentVerificationRunner";
import { getMethodRun } from "./thinking/methodRunLedger";

function identities() {
  return {
    generatedBy: {
      runId: "generation-run",
      executionBoundaryId: "generation-boundary",
      providerId: "provider-a",
      modelId: "model-a"
    },
    verifiedBy: {
      runId: "verification-run",
      executionBoundaryId: "verification-boundary",
      providerId: "provider-b",
      modelId: "model-b"
    }
  };
}

describe("independent verification runner", () => {
  it("server-binds evidence and exact EO claim version but refuses a promotable receipt from caller-asserted identities", async () => {
    const handle = setupTestDb();
    try {
      const ingested = await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Trial report",
        content: "The intervention reduces mortality in the randomized study population."
      });
      const passage = handle.db.prepare("select id from passages where source_id = ? limit 1")
        .get(ingested.source.id) as { id: string };
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Mortality claim",
        thesisText: "The intervention reduces mortality in the randomized study population.",
        status: "speculative"
      });

      const result = submitIndependentVerification({
        projectId: handle.projectId,
        assignmentId: "assignment-1",
        epistemicObjectId: eo.id,
        passageIds: [passage.id],
        ...identities(),
        isolation: {
          generatorTranscriptIncluded: false,
          generatorRationaleIncluded: false,
          evidenceSetLockedBeforeVerification: true
        },
        decision: {
          verdict: "supported",
          citedPassageIds: [passage.id],
          rationale: "The locked passage directly states the asserted effect."
        },
        completedAt: "2026-08-13T18:00:00.000Z"
      });

      expect(result.verification).toMatchObject({
        accepted: false,
        independenceLevel: "provider_diverse",
        verificationDebt: expect.arrayContaining(["caller_asserted_identity_untrusted"]),
        claimResults: [expect.objectContaining({
          accepted: false,
          verificationDebt: expect.arrayContaining(["trusted_verifier_identity_required"])
        })]
      });
      expect(result.verification.machineVerificationReceipts).toEqual([]);
      expect(result.lockedEvidence[0].digest).toMatch(/^sha256:[a-f0-9]{64}$/);
      expect(getMethodRun(result.methodRunId)).toMatchObject({
        projectId: handle.projectId,
        methods: ["independent_verification"],
        passageIds: [passage.id],
        outputs: {
          accepted: false,
          verificationDebt: expect.arrayContaining(["caller_asserted_identity_untrusted"])
        }
      });
    } finally {
      handle.cleanup();
    }
  });

  it("rejects self-verification but durably records the failed attempt", async () => {
    const handle = setupTestDb();
    try {
      const ingested = await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Evidence",
        content: "A measurable outcome is present in this exact source passage."
      });
      const passage = handle.db.prepare("select id from passages where source_id = ? limit 1")
        .get(ingested.source.id) as { id: string };
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Measured outcome",
        thesisText: "A measurable outcome is present in this exact source passage.",
        status: "speculative"
      });
      const same = identities().generatedBy;
      const result = submitIndependentVerification({
        projectId: handle.projectId,
        assignmentId: "assignment-self",
        epistemicObjectId: eo.id,
        passageIds: [passage.id],
        generatedBy: same,
        verifiedBy: same,
        isolation: {
          generatorTranscriptIncluded: false,
          generatorRationaleIncluded: false,
          evidenceSetLockedBeforeVerification: true
        },
        decision: { verdict: "supported", citedPassageIds: [passage.id], rationale: "Self-grade." },
        completedAt: "2026-08-13T18:00:00.000Z"
      });
      expect(result.verification.accepted).toBe(false);
      expect(result.verification.verificationDebt).toEqual(expect.arrayContaining([
        "same_run_as_generator",
        "same_execution_boundary_as_generator"
      ]));
      expect(result.verification.machineVerificationReceipts).toEqual([]);
      expect(getMethodRun(result.methodRunId).outputs).toMatchObject({ accepted: false });
    } finally {
      handle.cleanup();
    }
  });

  it("derives contradiction grounding and preserves a negative result", async () => {
    const handle = setupTestDb();
    try {
      const ingested = await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Contrary trial",
        content: "The intervention increases mortality in the randomized study population."
      });
      const passage = handle.db.prepare("select id from passages where source_id = ? limit 1")
        .get(ingested.source.id) as { id: string };
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Mortality reduction",
        thesisText: "The intervention decreases mortality in the randomized study population.",
        status: "speculative"
      });
      const result = submitIndependentVerification({
        projectId: handle.projectId,
        assignmentId: "assignment-negative",
        epistemicObjectId: eo.id,
        passageIds: [passage.id],
        ...identities(),
        isolation: {
          generatorTranscriptIncluded: false,
          generatorRationaleIncluded: false,
          evidenceSetLockedBeforeVerification: true
        },
        decision: {
          verdict: "contradicted",
          citedPassageIds: [passage.id],
          rationale: "The locked passage reports the opposite direction."
        },
        completedAt: "2026-08-13T18:00:00.000Z"
      });
      expect(result.verification.accepted).toBe(false);
      expect(result.verification.negativeResults).toHaveLength(1);
      expect(result.verification.claimResults[0].verificationDebt).toContain("grounding_reported_contradiction");
    } finally {
      handle.cleanup();
    }
  });

  it("fails before persistence for cross-project or duplicate locked evidence", async () => {
    const handle = setupTestDb();
    try {
      const ingested = await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Evidence",
        content: "Evidence that belongs only to this project."
      });
      const passage = handle.db.prepare("select id from passages where source_id = ? limit 1")
        .get(ingested.source.id) as { id: string };
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Claim",
        thesisText: "Evidence that belongs only to this project.",
        status: "speculative"
      });
      const base = {
        projectId: handle.projectId,
        assignmentId: "assignment-invalid",
        epistemicObjectId: eo.id,
        ...identities(),
        isolation: {
          generatorTranscriptIncluded: false,
          generatorRationaleIncluded: false,
          evidenceSetLockedBeforeVerification: true
        },
        decision: { verdict: "supported" as const, citedPassageIds: [passage.id], rationale: "Evidence." },
        completedAt: "2026-08-13T18:00:00.000Z"
      };
      expect(() => submitIndependentVerification({ ...base, passageIds: [passage.id, passage.id] })).toThrow(/unique/i);
      expect(() => submitIndependentVerification({ ...base, passageIds: ["missing-passage"] })).toThrow(/do not belong/i);
      const count = handle.db.prepare("select count(*) as count from method_runs where project_id = ?").get(handle.projectId) as { count: number };
      expect(count.count).toBe(0);
    } finally {
      handle.cleanup();
    }
  });
});

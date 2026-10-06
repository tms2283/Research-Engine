import { describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { createEpistemicObject } from "./epistemicObjects";
import { ingestSource } from "./ingestion";
import { orchestrateIndependentVerification } from "./independentVerificationOrchestrator";
import { runScientificMethod } from "./scientificMethodRunner";
import { getMethodRun, persistMethodRun } from "./thinking/methodRunLedger";

async function nativeClaim() {
  const handle = setupTestDb();
  const source = await ingestSource({
    projectId: handle.projectId,
    kind: "text",
    title: "Mortality finding",
    content: "The intervention reduces mortality."
  });
  const passageId = String((handle.db.prepare(
    "select id from passages where source_id = ? order by ordinal limit 1"
  ).get(source.source.id) as { id: string }).id);
  const generator = runScientificMethod({
    projectId: handle.projectId,
    method: "meta_analysis",
    passageIds: [passageId],
    input: {
      model: "fixed",
      estimates: [
        { id: "s1", effect: 0.2, standardError: 0.1 },
        { id: "s2", effect: 0.3, standardError: 0.1 }
      ]
    }
  });
  const claim = createEpistemicObject({
    projectId: handle.projectId,
    title: "Mortality claim",
    thesisText: "The intervention reduces mortality.",
    methodRunId: generator.methodRunId,
    falsifiers: ["A well-powered replication finds no reduction"],
    rung: "V1"
  });
  return { handle, passageId, claim, generator };
}

describe("server-orchestrated independent verification", () => {
  it("locks exact evidence, records the actual verifier identity, and issues an exact-version receipt", async () => {
    const { handle, passageId, claim } = await nativeClaim();
    try {
      const complete = vi.fn(async (_prompt: string) => ({
        text: JSON.stringify({
          verdict: "supported",
          citedPassageIds: [passageId],
          rationale: "The locked passage directly states the exact mortality reduction Claim."
        }),
        provider: "independent-provider",
        model: "independent-model-v3"
      }));
      const result = await orchestrateIndependentVerification({
        projectId: handle.projectId,
        epistemicObjectId: claim.id,
        passageIds: [passageId]
      }, {
        complete,
        activeProvider: () => ({ id: "local-verifier", egress: false, configured: () => true }),
        assignmentId: () => "verify-server-boundary",
        now: () => "2026-08-13T12:00:00.000Z"
      });

      expect(result).toMatchObject({
        status: "completed",
        claimVersionId: claim.claimVersionId,
        verifierIdentity: {
          runId: "verify-server-boundary",
          providerId: "independent-provider",
          modelId: "independent-model-v3"
        },
        verification: {
          accepted: true,
          independenceLevel: "provider_diverse",
          machineVerificationReceipts: [expect.objectContaining({
            claim: { claimId: claim.id, versionId: claim.claimVersionId },
            outcome: "passed"
          })]
        }
      });
      expect(result.lockedEvidence).toEqual([{ passageId, digest: expect.stringMatching(/^sha256:/) }]);
      expect(complete).toHaveBeenCalledOnce();
      const prompt = String(complete.mock.calls[0]?.[0]);
      expect(prompt).toContain("The intervention reduces mortality.");
      expect(prompt).not.toContain("pooledEffect");
      expect(getMethodRun(result.methodRunId)).toMatchObject({
        methods: ["independent_verification_orchestrated"],
        passageIds: [passageId],
        outputs: {
          status: "completed",
          verifierIdentity: { providerId: "independent-provider", modelId: "independent-model-v3" }
        }
      });
    } finally {
      handle.cleanup();
    }
  });

  it("durably retains malformed provider output without inventing a verdict", async () => {
    const { handle, passageId, claim } = await nativeClaim();
    try {
      const result = await orchestrateIndependentVerification({
        projectId: handle.projectId,
        epistemicObjectId: claim.id,
        passageIds: [passageId]
      }, {
        complete: async () => ({ text: "I think it is supported.", provider: "test-provider", model: "test-model" }),
        activeProvider: () => ({ id: "local-verifier", egress: false, configured: () => true })
      });
      expect(result).toMatchObject({
        status: "malformed",
        verification: null,
        debt: ["verifier_response_malformed"]
      });
      expect(getMethodRun(result.methodRunId).outputs).toMatchObject({
        status: "malformed",
        responseText: "I think it is supported.",
        verification: null
      });
    } finally {
      handle.cleanup();
    }
  });

  it("redacts both the exact Claim and evidence before approved cloud egress", async () => {
    const handle = setupTestDb();
    try {
      handle.db.prepare("update projects set egress_mode = 'allow_configured_providers' where id = ?")
        .run(handle.projectId);
      const source = await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Sensitive evidence",
        content: "The participant contact alice@example.com reports lower mortality."
      });
      const passageId = String((handle.db.prepare(
        "select id from passages where source_id = ? order by ordinal limit 1"
      ).get(source.source.id) as { id: string }).id);
      const generator = runScientificMethod({
        projectId: handle.projectId,
        method: "meta_analysis",
        passageIds: [passageId],
        input: {
          model: "fixed",
          estimates: [
            { id: "s1", effect: 0.2, standardError: 0.1 },
            { id: "s2", effect: 0.3, standardError: 0.1 }
          ]
        }
      });
      const claim = createEpistemicObject({
        projectId: handle.projectId,
        title: "Sensitive Claim",
        thesisText: "Contact alice@example.com reports lower mortality.",
        methodRunId: generator.methodRunId,
        falsifiers: ["A contrary report"],
        rung: "V1"
      });
      const complete = vi.fn(async (prompt: string) => ({
        text: JSON.stringify({ verdict: "uncertain", citedPassageIds: [passageId], rationale: "Redacted identity prevents exact attribution." }),
        provider: "gemini",
        model: "gemini-test"
      }));
      const result = await orchestrateIndependentVerification({
        projectId: handle.projectId,
        epistemicObjectId: claim.id,
        passageIds: [passageId],
        egress: { approved: true, redaction: "mask_sensitive" }
      }, {
        complete,
        activeProvider: () => ({ id: "gemini", egress: true, configured: () => true })
      });
      expect(result.status).toBe("completed");
      const prompt = String(complete.mock.calls[0]?.[0]);
      expect(prompt).not.toContain("alice@example.com");
      expect(prompt).toContain("[redacted-email]");
    } finally {
      handle.cleanup();
    }
  });

  it("fails closed and records debt when the generator identity is not server-attested", async () => {
    const handle = setupTestDb();
    try {
      const legacy = persistMethodRun({
        projectId: handle.projectId,
        methods: ["legacy_prompt"],
        inputs: { prompt: "Hidden generator reasoning" },
        outputs: { prose: "A Claim" },
        passageIds: []
      });
      const claim = createEpistemicObject({
        projectId: handle.projectId,
        title: "Legacy Claim",
        thesisText: "A legacy Claim needs verification.",
        methodRunId: legacy.id,
        falsifiers: ["Contrary evidence"],
        rung: "V1"
      });
      const source = await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Evidence",
        content: "A legacy Claim needs verification."
      });
      const passageId = String((handle.db.prepare(
        "select id from passages where source_id = ? order by ordinal limit 1"
      ).get(source.source.id) as { id: string }).id);
      const complete = vi.fn();
      const result = await orchestrateIndependentVerification({
        projectId: handle.projectId,
        epistemicObjectId: claim.id,
        passageIds: [passageId]
      }, {
        complete,
        activeProvider: () => ({ id: "local-verifier", egress: false, configured: () => true })
      });
      expect(result).toMatchObject({
        status: "unavailable",
        generatorIdentity: null,
        verification: null,
        debt: ["generator_identity_unavailable"]
      });
      expect(complete).not.toHaveBeenCalled();
      expect(getMethodRun(result.methodRunId).outputs).toMatchObject({ status: "unavailable" });
    } finally {
      handle.cleanup();
    }
  });
});

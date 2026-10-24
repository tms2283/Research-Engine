import { verifyDraftSchema } from "../../shared/contracts";
import { validateGrounding, verifyGroundingEntailment } from "../grounding";
import { hybridSearch } from "./retrieval";
import { getDb, json, nowIso } from "../db/index";
import { callGemini } from "./providers";
import { getProject } from "./projects";
import {
  approximateBytesForPrompt,
  canUseProviderEgress,
  makeEgressDecision,
  prepareTextForEgress,
  resolveEgressControl
} from "./egress";

/**
 * Trust gate for external AI drafts: retrieve project passages, validate
 * citations / support, and return ship | revise | refuse — never invents
 * supporting evidence that is not in the library.
 */
export async function verifyDraft(input: unknown) {
  const parsed = verifyDraftSchema.parse(input);

  if (parsed.clientOpId) {
    const prior = getDb().prepare("select result_json from agent_idempotency where client_op_id = ?").get(parsed.clientOpId) as { result_json: string } | undefined;
    if (prior) return JSON.parse(prior.result_json);
  }

  const query = parsed.query?.trim() || parsed.draft.slice(0, 240);
  const passages = await hybridSearch({
    projectId: parsed.projectId,
    query,
    limit: 20,
    sourceIds: parsed.sourceIds
  });

  if (!passages.length) {
    const result = {
      verdict: "refuse" as const,
      reason: "No project evidence found to verify this draft against.",
      epistemicObjectId: parsed.epistemicObjectId ?? null,
      grounding: {
        isGrounded: false,
        totalCitations: 0,
        invalidCitations: [] as number[],
        unsupportedClaims: [] as Array<{ claim: string; citationIndex: number }>,
        score: 0,
        warnings: ["answer_no_evidence"]
      },
      passageHandles: [] as Array<{ passageId: string; sourceId: string; title: string; score: number }>,
      suggestions: [
        "Ingest sources via Search or Acquisition Broker first.",
        "Narrow the draft to a topic already in the library."
      ]
    };
    persistIdempotent(parsed.clientOpId, parsed.projectId, "verify_draft", result);
    return result;
  }

  const groundingHeuristic = validateGrounding(parsed.draft, passages);
  const control = resolveEgressControl(parsed.egress);
  const egressDecision = makeEgressDecision(
    getProject(parsed.projectId),
    "gemini",
    "verification.gemini.draft.v1",
    "generativelanguage.googleapis.com",
    [...new Set(passages.map((passage) => passage.sourceId))],
    passages.map((passage) => passage.passageId),
    approximateBytesForPrompt([parsed.draft, ...passages.map((passage) => passage.content)]),
    control
  );
  const semanticVerificationAllowed = canUseProviderEgress(egressDecision, control);
  const semanticGrounding = semanticVerificationAllowed
    ? await verifyGroundingEntailment(parsed.draft, passages, {
        llmVerify: async (verificationPrompt) => callGemini(
          prepareTextForEgress(verificationPrompt, control),
          { temperature: 0, maxOutputTokens: 12 },
          { allowed: true, remoteAllowed: false, externalRedaction: control.redaction }
        ),
        maximumClaims: 20
      })
    : null;
  const grounding = semanticGrounding
    ? {
        ...semanticGrounding,
        warnings: [...(semanticGrounding.warnings ?? []), "semantic_verifier_identity_unproven"]
      }
    : {
        ...groundingHeuristic,
        isGrounded: false,
        warnings: [...(groundingHeuristic.warnings ?? []), "semantic_verification_not_run"]
      };
  const score = grounding.score;
  const hasInvalid = grounding.invalidCitations.length > 0;
  const unsupported = grounding.unsupportedClaims.length;
  const noCitations = grounding.totalCitations === 0;

  let verdict: "ship" | "revise" | "refuse" = "revise";
  let reason = "Draft needs revision before it can be treated as grounded.";
  if (score >= 0.7 && !hasInvalid && unsupported === 0 && !noCitations) {
    verdict = "ship";
    reason = "Draft is adequately grounded in retrieved project passages.";
  } else if (score < 0.35 || (noCitations && unsupported > 2) || hasInvalid) {
    verdict = "refuse";
    reason = hasInvalid
      ? "Draft cites passages that do not exist in the retrieved set."
      : "Draft is not sufficiently grounded in project evidence.";
  }

  const result = {
    verdict,
    reason,
    epistemicObjectId: parsed.epistemicObjectId ?? null,
    grounding,
    passageHandles: passages.map((passage) => ({
      passageId: passage.passageId,
      sourceId: passage.sourceId,
      title: passage.title,
      score: passage.score
    })),
    suggestions: verdict === "ship"
      ? ["Persist as an artifact or pin key passages to a Research Line."]
      : [
          "Add inline [S#] citations that match retrieved passages.",
          "Remove claims not supported by the evidence handles below.",
          "Run Concierge explain or Auto Research to gather more coverage."
        ]
  };

  persistIdempotent(parsed.clientOpId, parsed.projectId, "verify_draft", result);
  return result;
}

function persistIdempotent(clientOpId: string | undefined, projectId: string, operation: string, result: unknown) {
  if (!clientOpId) return;
  getDb().prepare(`
    insert or ignore into agent_idempotency (client_op_id, project_id, operation, result_json, created_at)
    values (?, ?, ?, ?, ?)
  `).run(clientOpId, projectId, operation, json(result), nowIso());
}

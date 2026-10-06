import { createHash } from "node:crypto";
import {
  submitIndependentVerificationSchema,
  type SubmitIndependentVerificationInput
} from "../../shared/contracts";
import type { SearchResult } from "../../shared/types";
import { validateGrounding } from "../grounding";
import { getDb } from "../db/index";
import { getEpistemicObject } from "./epistemicObjects";
import {
  evaluateIndependentVerification,
  type IndependentVerificationResult,
  type LockedEvidenceReference
} from "./independentVerification";
import { persistMethodRun } from "./thinking/methodRunLedger";

export interface PassageRow {
  id: string;
  source_id: string;
  document_id: string;
  heading: string | null;
  content: string;
}

export interface IndependentVerificationSubmissionResult {
  methodRunId: string;
  epistemicObjectId: string;
  claimVersionId: string;
  lockedEvidence: LockedEvidenceReference[];
  verification: IndependentVerificationResult;
}

function sha256(content: string): string {
  return `sha256:${createHash("sha256").update(content).digest("hex")}`;
}

function uniqueOrThrow(values: string[], label: string): void {
  if (new Set(values).size !== values.length) throw new Error(`${label} must be unique.`);
}

export function loadLockedPassages(projectId: string, passageIds: string[]): PassageRow[] {
  uniqueOrThrow(passageIds, "passageIds");
  if (passageIds.length === 0) throw new Error("Independent verification requires locked evidence.");
  const placeholders = passageIds.map(() => "?").join(", ");
  const rows = getDb().prepare(
    `select id, source_id, document_id, heading, content
     from passages where project_id = ? and id in (${placeholders})`
  ).all(projectId, ...passageIds) as PassageRow[];
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const missing = passageIds.filter((passageId) => !byId.has(passageId));
  if (missing.length > 0) throw new Error(`Passage references do not belong to this project: ${missing.join(", ")}`);
  return passageIds.map((passageId) => byId.get(passageId)!);
}

function asSearchResult(row: PassageRow): SearchResult {
  return {
    passageId: row.id,
    sourceId: row.source_id,
    documentId: row.document_id,
    title: row.heading ?? row.id,
    content: row.content,
    score: 1,
    reason: "hybrid"
  };
}

export function deriveGrounding(
  claimText: string,
  citedPassageIds: string[],
  passageById: Map<string, PassageRow>
) {
  uniqueOrThrow(citedPassageIds, "decision.citedPassageIds");
  const invalidCitationIds = citedPassageIds.filter((passageId) => !passageById.has(passageId));
  const reports = citedPassageIds
    .map((passageId) => passageById.get(passageId))
    .filter((row): row is PassageRow => Boolean(row))
    .map((row) => validateGrounding(`${claimText.replace(/[.!?]+\s*$/, "")} [S1].`, [asSearchResult(row)]));
  const contradictionWarnings = reports.flatMap((report) => report.unsupportedClaims
    .filter((unsupported) => unsupported.reason === "contradiction")
    .map((unsupported) => `Passage ${unsupported.citationIndex} contradicts the exact claim version.`));
  return {
    supported: citedPassageIds.length > 0
      && invalidCitationIds.length === 0
      && reports.length === citedPassageIds.length
      && reports.every((report) => report.isGrounded),
    invalidCitationIds,
    contradictionWarnings
  };
}

/**
 * Accepts an independently produced decision, reconstructs the verifier's
 * locked evidence and exact EO version from server state, then persists both
 * passing and failing verification receipts for audit/replay.
 */
export function submitIndependentVerification(
  input: SubmitIndependentVerificationInput
): IndependentVerificationSubmissionResult {
  const parsed = submitIndependentVerificationSchema.parse(input);
  const eo = getEpistemicObject(parsed.epistemicObjectId);
  if (eo.projectId !== parsed.projectId) throw new Error("Epistemic Object does not belong to this project.");
  const passageRows = loadLockedPassages(parsed.projectId, parsed.passageIds);
  const passageById = new Map(passageRows.map((row) => [row.id, row]));
  const lockedEvidence = passageRows.map((row) => ({ passageId: row.id, digest: sha256(row.content) }));
  const grounding = deriveGrounding(eo.thesisText, parsed.decision.citedPassageIds, passageById);

  const evaluated = evaluateIndependentVerification({
    assignmentId: parsed.assignmentId,
    claims: [{ claimId: eo.id, versionId: eo.claimVersionId, text: eo.thesisText }],
    allowedEvidence: lockedEvidence,
    generatedBy: parsed.generatedBy,
    verifiedBy: parsed.verifiedBy,
    isolation: parsed.isolation,
    decisions: [{
      claim: { claimId: eo.id, versionId: eo.claimVersionId },
      verdict: parsed.decision.verdict,
      citedPassageIds: parsed.decision.citedPassageIds,
      rationale: parsed.decision.rationale,
      grounding
    }],
    completedAt: parsed.completedAt
  });
  // This intake accepts caller-supplied execution identities. Preserve the
  // assessment and negative results, but never let an unauthenticated caller
  // mint a V0-compatible machine-verification receipt. The server-orchestrated
  // path observes the verifier boundary and is the promotable route.
  const verification: IndependentVerificationResult = {
    ...evaluated,
    accepted: false,
    verificationDebt: [...new Set([
      ...evaluated.verificationDebt,
      "caller_asserted_identity_untrusted" as const
    ])],
    claimResults: evaluated.claimResults.map((result) => ({
      ...result,
      accepted: false,
      verificationDebt: [...new Set([
        ...result.verificationDebt,
        "trusted_verifier_identity_required" as const
      ])]
    })),
    machineVerificationReceipts: [],
    receiptDigest: sha256(JSON.stringify({
      evaluatedReceiptDigest: evaluated.receiptDigest,
      attestation: "caller_asserted_non_promotable"
    }))
  };

  const methodRun = persistMethodRun({
    projectId: parsed.projectId,
    methods: ["independent_verification"],
    inputs: {
      assignmentId: parsed.assignmentId,
      epistemicObjectId: eo.id,
      claimVersionId: eo.claimVersionId,
      claimText: eo.thesisText,
      lockedEvidence,
      generatedBy: parsed.generatedBy,
      verifiedBy: parsed.verifiedBy,
      isolation: parsed.isolation,
      decision: parsed.decision
    },
    outputs: verification as unknown as Record<string, unknown>,
    passageIds: parsed.passageIds
  });

  return {
    methodRunId: methodRun.id,
    epistemicObjectId: eo.id,
    claimVersionId: eo.claimVersionId,
    lockedEvidence,
    verification
  };
}

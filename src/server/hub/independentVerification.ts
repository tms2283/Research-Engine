import { createHash } from "node:crypto";
import type {
  ClaimVersion,
  MachineVerificationReceipt,
  NegativeResultReceipt
} from "./epistemicPolicy";

export interface VerifiableClaim extends ClaimVersion {
  text: string;
}

export interface LockedEvidenceReference {
  passageId: string;
  /** Content-addressed digest captured before the verifier starts. */
  digest: string;
}

export interface VerificationRunIdentity {
  runId: string;
  /** Process, agent context, or sandbox boundary identifier. */
  executionBoundaryId: string;
  providerId: string;
  modelId: string;
}

export interface VerificationIsolationDeclaration {
  generatorTranscriptIncluded: boolean;
  generatorRationaleIncluded: boolean;
  evidenceSetLockedBeforeVerification: boolean;
}

export interface VerificationGroundingDecision {
  supported: boolean;
  invalidCitationIds: string[];
  contradictionWarnings: string[];
}

export interface IndependentClaimDecision {
  claim: ClaimVersion;
  verdict: "supported" | "contradicted" | "uncertain";
  citedPassageIds: string[];
  rationale: string;
  grounding: VerificationGroundingDecision;
}

export interface IndependentVerificationInput {
  assignmentId: string;
  claims: VerifiableClaim[];
  allowedEvidence: LockedEvidenceReference[];
  generatedBy: VerificationRunIdentity;
  verifiedBy: VerificationRunIdentity;
  isolation: VerificationIsolationDeclaration;
  decisions: IndependentClaimDecision[];
  completedAt: string;
}

export type IndependentVerificationDebt =
  | "invalid_assignment"
  | "invalid_completed_time"
  | "duplicate_claim_assignment"
  | "duplicate_evidence_reference"
  | "same_run_as_generator"
  | "same_execution_boundary_as_generator"
  | "generator_transcript_exposed"
  | "generator_rationale_exposed"
  | "evidence_set_not_locked"
  | "caller_asserted_identity_untrusted"
  | "duplicate_claim_decision"
  | "decision_for_unassigned_claim_version";

export type ClaimVerificationDebt =
  | "missing_exact_claim_decision"
  | "duplicate_claim_decision"
  | "verifier_rationale_missing"
  | "verifier_did_not_support"
  | "cited_evidence_required"
  | "citation_outside_locked_evidence"
  | "grounding_rejected_support"
  | "grounding_reported_invalid_citation"
  | "grounding_reported_contradiction"
  | "trusted_verifier_identity_required";

export interface IndependentClaimResult {
  claim: ClaimVersion;
  verdict: IndependentClaimDecision["verdict"] | "missing";
  accepted: boolean;
  citedPassageIds: string[];
  verificationDebt: ClaimVerificationDebt[];
}

export interface IndependentNegativeResult {
  claim: ClaimVersion;
  observedAt: string;
  result: string;
  citedPassageIds: string[];
  receipt: NegativeResultReceipt;
}

export interface IndependentVerificationResult {
  accepted: boolean;
  independenceLevel: "procedural" | "model_diverse" | "provider_diverse";
  verificationDebt: IndependentVerificationDebt[];
  claimResults: IndependentClaimResult[];
  negativeResults: IndependentNegativeResult[];
  machineVerificationReceipts: MachineVerificationReceipt[];
  receiptDigest: string;
}

function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validTime(value: unknown): value is string {
  return nonBlank(value) && !Number.isNaN(Date.parse(value));
}

function claimKey(claim: ClaimVersion): string {
  return `${claim.claimId}\u0000${claim.versionId}`;
}

function validClaim(claim: ClaimVersion | undefined): claim is ClaimVersion {
  return Boolean(claim && nonBlank(claim.claimId) && nonBlank(claim.versionId));
}

function validRunIdentity(identity: VerificationRunIdentity | undefined): identity is VerificationRunIdentity {
  return Boolean(identity
    && nonBlank(identity.runId)
    && nonBlank(identity.executionBoundaryId)
    && nonBlank(identity.providerId)
    && nonBlank(identity.modelId));
}

function unique<T extends string>(values: T[]): T[] {
  return [...new Set(values)];
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, stableValue(item)])
    );
  }
  return value;
}

function digest(value: unknown): string {
  const serialized = JSON.stringify(stableValue(value));
  return `sha256:${createHash("sha256").update(serialized).digest("hex")}`;
}

function independenceLevel(input: IndependentVerificationInput): IndependentVerificationResult["independenceLevel"] {
  if (input.generatedBy.providerId !== input.verifiedBy.providerId) return "provider_diverse";
  if (input.generatedBy.modelId !== input.verifiedBy.modelId) return "model_diverse";
  return "procedural";
}

function normalizedReceiptPayload(input: IndependentVerificationInput) {
  return {
    assignmentId: input.assignmentId,
    claims: input.claims
      .map((claim) => ({ ...claim }))
      .sort((left, right) => claimKey(left).localeCompare(claimKey(right))),
    allowedEvidence: input.allowedEvidence
      .map((evidence) => ({ ...evidence }))
      .sort((left, right) => left.passageId.localeCompare(right.passageId)),
    generatedBy: { ...input.generatedBy },
    verifiedBy: { ...input.verifiedBy },
    isolation: { ...input.isolation },
    decisions: input.decisions
      .map((decision) => ({
        ...decision,
        claim: { ...decision.claim },
        citedPassageIds: [...decision.citedPassageIds].sort(),
        grounding: {
          ...decision.grounding,
          invalidCitationIds: [...decision.grounding.invalidCitationIds].sort(),
          contradictionWarnings: [...decision.grounding.contradictionWarnings].sort()
        }
      }))
      .sort((left, right) => claimKey(left.claim).localeCompare(claimKey(right.claim))),
    completedAt: input.completedAt
  };
}

/**
 * Evaluates an already-completed verifier run. This boundary never asks the
 * generator to grade itself and never infers support from prose confidence.
 * Orchestration is responsible for constructing the isolated context; this
 * function makes that isolation and every accepted citation auditable.
 */
export function evaluateIndependentVerification(input: IndependentVerificationInput): IndependentVerificationResult {
  const globalDebt: IndependentVerificationDebt[] = [];
  const claims = Array.isArray(input?.claims) ? input.claims : [];
  const evidence = Array.isArray(input?.allowedEvidence) ? input.allowedEvidence : [];
  const decisions = Array.isArray(input?.decisions) ? input.decisions : [];

  if (!nonBlank(input?.assignmentId)
    || claims.length === 0
    || claims.some((claim) => !validClaim(claim) || !nonBlank(claim.text))
    || evidence.some((item) => !nonBlank(item?.passageId) || !nonBlank(item?.digest))
    || !validRunIdentity(input?.generatedBy)
    || !validRunIdentity(input?.verifiedBy)) {
    globalDebt.push("invalid_assignment");
  }
  if (!validTime(input?.completedAt)) globalDebt.push("invalid_completed_time");

  const claimKeys = claims.map(claimKey);
  if (new Set(claimKeys).size !== claimKeys.length) globalDebt.push("duplicate_claim_assignment");
  const evidenceIds = evidence.map((item) => item.passageId);
  if (new Set(evidenceIds).size !== evidenceIds.length) globalDebt.push("duplicate_evidence_reference");

  if (input?.generatedBy?.runId === input?.verifiedBy?.runId) globalDebt.push("same_run_as_generator");
  if (input?.generatedBy?.executionBoundaryId === input?.verifiedBy?.executionBoundaryId) {
    globalDebt.push("same_execution_boundary_as_generator");
  }
  if (input?.isolation?.generatorTranscriptIncluded) globalDebt.push("generator_transcript_exposed");
  if (input?.isolation?.generatorRationaleIncluded) globalDebt.push("generator_rationale_exposed");
  if (input?.isolation?.evidenceSetLockedBeforeVerification !== true) globalDebt.push("evidence_set_not_locked");

  const decisionsByClaim = new Map<string, IndependentClaimDecision[]>();
  for (const decision of decisions) {
    if (!validClaim(decision?.claim)) {
      globalDebt.push("decision_for_unassigned_claim_version");
      continue;
    }
    const key = claimKey(decision.claim);
    const matches = decisionsByClaim.get(key) ?? [];
    matches.push(decision);
    decisionsByClaim.set(key, matches);
    if (!claimKeys.includes(key)) globalDebt.push("decision_for_unassigned_claim_version");
  }
  if ([...decisionsByClaim.values()].some((matches) => matches.length > 1)) {
    globalDebt.push("duplicate_claim_decision");
  }

  const lockedEvidenceIds = new Set(evidenceIds);
  const hasGlobalDebt = unique(globalDebt).length > 0;
  const claimResults: IndependentClaimResult[] = claims.map((assignedClaim) => {
    const matches = decisionsByClaim.get(claimKey(assignedClaim)) ?? [];
    const decision = matches[0];
    const debt: ClaimVerificationDebt[] = [];
    if (!decision) debt.push("missing_exact_claim_decision");
    if (matches.length > 1) debt.push("duplicate_claim_decision");
    if (decision) {
      if (!nonBlank(decision.rationale)) debt.push("verifier_rationale_missing");
      if (decision.verdict !== "supported") debt.push("verifier_did_not_support");
      if (!Array.isArray(decision.citedPassageIds) || decision.citedPassageIds.length === 0) {
        debt.push("cited_evidence_required");
      }
      if ((decision.citedPassageIds ?? []).some((passageId) => !lockedEvidenceIds.has(passageId))) {
        debt.push("citation_outside_locked_evidence");
      }
      if (decision.grounding?.supported !== true) debt.push("grounding_rejected_support");
      if ((decision.grounding?.invalidCitationIds?.length ?? 0) > 0) debt.push("grounding_reported_invalid_citation");
      if ((decision.grounding?.contradictionWarnings?.length ?? 0) > 0) debt.push("grounding_reported_contradiction");
    }
    const verificationDebt = unique(debt);
    return {
      claim: { claimId: assignedClaim.claimId, versionId: assignedClaim.versionId },
      verdict: decision?.verdict ?? "missing",
      accepted: !hasGlobalDebt && verificationDebt.length === 0,
      citedPassageIds: [...(decision?.citedPassageIds ?? [])],
      verificationDebt
    };
  });

  const receiptDigest = digest(normalizedReceiptPayload(input));
  const verifierId = `${input?.verifiedBy?.providerId ?? "invalid"}/${input?.verifiedBy?.modelId ?? "invalid"}`;
  const machineVerificationReceipts: MachineVerificationReceipt[] = claimResults
    .filter((result) => result.accepted)
    .map((result) => {
      const claimDigest = digest({ receiptDigest, claim: result.claim, citedPassageIds: result.citedPassageIds });
      return {
        kind: "machine_verification",
        id: `machine-${claimDigest.slice("sha256:".length, "sha256:".length + 24)}`,
        claim: { ...result.claim },
        provenance: {
          origin: "machine",
          locator: `verification://${encodeURIComponent(input.assignmentId)}#${encodeURIComponent(result.claim.claimId)}@${encodeURIComponent(result.claim.versionId)}`
        },
        verifierId,
        verificationDigest: claimDigest,
        outcome: "passed"
      };
    });

  const negativeResults: IndependentNegativeResult[] = decisions
    .filter((decision) => decision.verdict === "contradicted" && validClaim(decision.claim))
    .map((decision) => {
      const negativeDigest = digest({
        assignmentId: input.assignmentId,
        claim: decision.claim,
        rationale: decision.rationale,
        citedPassageIds: decision.citedPassageIds,
        completedAt: input.completedAt
      });
      const receipt: NegativeResultReceipt = {
        kind: "negative_result",
        id: `negative-${negativeDigest.slice("sha256:".length, "sha256:".length + 24)}`,
        claim: { ...decision.claim },
        provenance: {
          origin: "machine",
          locator: `verification://${encodeURIComponent(input.assignmentId)}#negative`
        },
        observedAt: input.completedAt,
        result: decision.rationale
      };
      return {
        claim: { ...decision.claim },
        observedAt: input.completedAt,
        result: decision.rationale,
        citedPassageIds: [...decision.citedPassageIds],
        receipt
      };
    });

  return {
    accepted: unique(globalDebt).length === 0
      && claimResults.length > 0
      && claimResults.every((result) => result.accepted),
    independenceLevel: independenceLevel(input),
    verificationDebt: unique(globalDebt),
    claimResults,
    negativeResults,
    machineVerificationReceipts,
    receiptDigest
  };
}

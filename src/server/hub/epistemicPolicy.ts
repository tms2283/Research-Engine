/**
 * A pure policy boundary for epistemic transitions.  This module deliberately
 * knows nothing about storage, users, or clocks: callers supply the proposed
 * claim version and the time at which a forecast is being evaluated.
 */

export type VerificationRung = "V0" | "V1" | "V2" | "V3" | "V4";
export type EpistemicStatus = "speculative" | "testable" | "surviving" | "refuted";

export interface ClaimVersion {
  claimId: string;
  versionId: string;
}

export interface Provenance {
  /** `internal_red_team` may find defects, but cannot alone support promotion. */
  origin: "external" | "machine" | "owner" | "internal_red_team" | "other";
  /** A durable, resolvable receipt location or identifier. */
  locator: string;
}

interface ReceiptBase {
  id: string;
  claim: ClaimVersion;
  provenance: Provenance;
}

export interface EvidenceLinkReceipt extends ReceiptBase {
  kind: "evidence_link";
  evidenceIds: string[];
}

export interface FalsifierMethodReceipt extends ReceiptBase {
  kind: "falsifier_method";
  falsifier: string;
  methodId: string;
}

export interface MachineVerificationReceipt extends ReceiptBase {
  kind: "machine_verification";
  verifierId: string;
  verificationDigest: string;
  outcome: "passed";
}

export interface ForecastShadowReceipt extends ReceiptBase {
  kind: "forecast_shadow";
  resolverUri: string;
  resolvesAt: string;
  probability: number;
  isCounterfactual?: boolean;
}

export interface OwnerAdjudicationReceipt extends ReceiptBase {
  kind: "owner_adjudication";
  ownerId: string;
  taskClass: "owner_adjudication";
  /** Preference is intentionally not an adjudicated result. */
  decisionKind: "outcome" | "preference";
  outcome?: "accepted" | "rejected" | "needs_revision";
}

export interface NegativeResultReceipt extends ReceiptBase {
  kind: "negative_result";
  observedAt: string;
  result: string;
}

export type EpistemicReceipt =
  | EvidenceLinkReceipt
  | FalsifierMethodReceipt
  | MachineVerificationReceipt
  | ForecastShadowReceipt
  | OwnerAdjudicationReceipt
  | NegativeResultReceipt;

export interface NegativeResult {
  receiptId: string;
  claim: ClaimVersion;
  observedAt: string;
  result: string;
  provenance: Provenance;
}

export interface EpistemicState {
  claim: ClaimVersion;
  rung: VerificationRung;
  status: EpistemicStatus;
  negativeResults?: NegativeResult[];
}

export interface ProposedEpistemicState {
  claim: ClaimVersion;
  rung: VerificationRung;
  status: EpistemicStatus;
  /** V4 represents an unverified conjecture and therefore has no derived confidence. */
  derivedConfidence?: number | null;
  receipts: EpistemicReceipt[];
}

export interface EpistemicTransitionRequest {
  current: EpistemicState;
  proposal: ProposedEpistemicState;
  /** An ISO timestamp supplied by the caller, never read from the system clock. */
  evaluationAt: string;
}

export type VerificationDebt =
  | "invalid_request_shape"
  | "invalid_evaluation_time"
  | "claim_version_mismatch"
  | "illegal_rung_jump"
  | "v4_cannot_carry_derived_confidence"
  | "promotion_cannot_rely_on_internal_red_team_alone"
  | "v0_requires_exact_machine_verification"
  | "v1_requires_evidence_link"
  | "v1_requires_falsifier_method"
  | "v2_requires_resolvable_forecast_shadow"
  | "v3_requires_owner_adjudication_outcome"
  | "demotion_or_refutation_requires_negative_provenance";

export interface EpistemicTransitionDecision {
  accepted: boolean;
  verificationDebt: VerificationDebt[];
  /** Never discard recorded negative results, including the provenance that triggered this transition. */
  retainedNegativeResults: NegativeResult[];
}

const RUNG_STRENGTH: Record<VerificationRung, number> = { V0: 0, V1: 1, V2: 2, V3: 3, V4: 4 };

function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validIsoTime(value: unknown): value is string {
  return nonBlank(value) && !Number.isNaN(Date.parse(value));
}

function validClaim(claim: ClaimVersion | undefined): claim is ClaimVersion {
  return Boolean(claim && nonBlank(claim.claimId) && nonBlank(claim.versionId));
}

function sameClaim(left: ClaimVersion | undefined, right: ClaimVersion | undefined): boolean {
  return validClaim(left) && validClaim(right)
    && left.claimId === right.claimId && left.versionId === right.versionId;
}

function validProvenance(value: Provenance | undefined): value is Provenance {
  return Boolean(value && nonBlank(value.locator) && nonBlank(value.origin));
}

function receiptForClaim(receipt: EpistemicReceipt, claim: ClaimVersion): boolean {
  return sameClaim(receipt.claim, claim) && nonBlank(receipt.id) && validProvenance(receipt.provenance);
}

function isNegativeReceipt(receipt: EpistemicReceipt, claim: ClaimVersion): receipt is NegativeResultReceipt {
  return receipt.kind === "negative_result"
    && receiptForClaim(receipt, claim)
    && validIsoTime(receipt.observedAt)
    && nonBlank(receipt.result);
}

function normalizeNegativeResults(current: EpistemicState, receipts: EpistemicReceipt[], claim: ClaimVersion): NegativeResult[] {
  // This is an append-only record. A later transition must never erase a
  // previously recorded negative result merely because it is inconvenient.
  const existing = (current.negativeResults ?? []).map((result) => ({
    ...result,
    claim: { ...result.claim },
    provenance: { ...result.provenance }
  }));
  const introduced = receipts.filter((receipt): receipt is NegativeResultReceipt => isNegativeReceipt(receipt, claim))
    .map((receipt) => ({
      receiptId: receipt.id,
      claim: { ...receipt.claim },
      observedAt: receipt.observedAt,
      result: receipt.result,
      provenance: { ...receipt.provenance }
    }));
  const seen = new Set<string>();
  return [...existing, ...introduced].filter((result) => {
    if (seen.has(result.receiptId)) return false;
    seen.add(result.receiptId);
    return true;
  });
}

function isPromotion(current: VerificationRung, proposed: VerificationRung): boolean {
  return RUNG_STRENGTH[proposed] < RUNG_STRENGTH[current];
}

function isDemotion(current: VerificationRung, proposed: VerificationRung): boolean {
  return RUNG_STRENGTH[proposed] > RUNG_STRENGTH[current];
}

function debtForRung(proposal: ProposedEpistemicState, evaluationAt: string): VerificationDebt | null {
  const receipts = proposal.receipts;
  const claim = proposal.claim;
  if (proposal.rung === "V0") {
    const valid = receipts.some((receipt) => receipt.kind === "machine_verification"
      && receiptForClaim(receipt, claim)
      && nonBlank(receipt.verifierId)
      && nonBlank(receipt.verificationDigest)
      && receipt.outcome === "passed");
    return valid ? null : "v0_requires_exact_machine_verification";
  }
  if (proposal.rung === "V1") {
    const hasEvidence = receipts.some((receipt) => receipt.kind === "evidence_link"
      && receiptForClaim(receipt, claim)
      && Array.isArray(receipt.evidenceIds)
      && receipt.evidenceIds.some(nonBlank));
    if (!hasEvidence) return "v1_requires_evidence_link";
    const hasMethod = receipts.some((receipt) => receipt.kind === "falsifier_method"
      && receiptForClaim(receipt, claim)
      && nonBlank(receipt.falsifier)
      && nonBlank(receipt.methodId));
    return hasMethod ? null : "v1_requires_falsifier_method";
  }
  if (proposal.rung === "V2") {
    const valid = receipts.some((receipt) => receipt.kind === "forecast_shadow"
      && receiptForClaim(receipt, claim)
      && nonBlank(receipt.resolverUri)
      && validIsoTime(receipt.resolvesAt)
      && Date.parse(receipt.resolvesAt) > Date.parse(evaluationAt)
      && typeof receipt.probability === "number"
      && Number.isFinite(receipt.probability)
      && receipt.probability > 0 && receipt.probability < 1
      && receipt.isCounterfactual !== true);
    return valid ? null : "v2_requires_resolvable_forecast_shadow";
  }
  if (proposal.rung === "V3") {
    const valid = receipts.some((receipt) => receipt.kind === "owner_adjudication"
      && receiptForClaim(receipt, claim)
      && nonBlank(receipt.ownerId)
      && receipt.taskClass === "owner_adjudication"
      && receipt.decisionKind === "outcome"
      && (receipt.outcome === "accepted" || receipt.outcome === "rejected" || receipt.outcome === "needs_revision"));
    return valid ? null : "v3_requires_owner_adjudication_outcome";
  }
  return proposal.derivedConfidence == null ? null : "v4_cannot_carry_derived_confidence";
}

/**
 * Decide whether a proposed transition is permissible. It is intentionally
 * side-effect free and returns all unmet requirements as explicit debt.
 */
export function decideEpistemicTransition(request: EpistemicTransitionRequest): EpistemicTransitionDecision {
  const proposal = request.proposal;
  const receipts = Array.isArray(proposal?.receipts) ? proposal.receipts : [];
  const retainedNegativeResults = normalizeNegativeResults(request.current, receipts, proposal?.claim);
  const debt: VerificationDebt[] = [];

  if (!validClaim(request.current?.claim) || !validClaim(proposal?.claim)
    || !(request.current?.rung in RUNG_STRENGTH) || !(proposal?.rung in RUNG_STRENGTH)
    || !nonBlank(request.current?.status) || !nonBlank(proposal?.status)) {
    debt.push("invalid_request_shape");
  }
  if (!validIsoTime(request.evaluationAt)) debt.push("invalid_evaluation_time");
  if (debt.length > 0) return { accepted: false, verificationDebt: debt, retainedNegativeResults };
  if (!sameClaim(request.current.claim, proposal.claim)) {
    return { accepted: false, verificationDebt: ["claim_version_mismatch"], retainedNegativeResults };
  }

  const refuting = proposal.status === "refuted";
  const demoting = isDemotion(request.current.rung, proposal.rung);
  if (refuting || demoting) {
    const hasProvenance = receipts.some((receipt) => isNegativeReceipt(receipt, proposal.claim));
    return {
      accepted: hasProvenance,
      verificationDebt: hasProvenance ? [] : ["demotion_or_refutation_requires_negative_provenance"],
      retainedNegativeResults
    };
  }

  if (isPromotion(request.current.rung, proposal.rung)
    && RUNG_STRENGTH[request.current.rung] - RUNG_STRENGTH[proposal.rung] !== 1) {
    debt.push("illegal_rung_jump");
  }
  if (isPromotion(request.current.rung, proposal.rung)
    && (receipts.length === 0 || receipts.every((receipt) => receipt.provenance?.origin === "internal_red_team"))) {
    debt.push("promotion_cannot_rely_on_internal_red_team_alone");
  }
  const rungDebt = debtForRung(proposal, request.evaluationAt);
  if (rungDebt) debt.push(rungDebt);
  return { accepted: debt.length === 0, verificationDebt: debt, retainedNegativeResults };
}

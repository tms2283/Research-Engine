import { validateGrounding } from "../grounding";
import { createCoverageLedger, recordCoverageAttempt } from "../hub/coverageLedger";
import { analyzeCausalDag } from "../hub/causalMethods";
import { decideEpistemicTransition } from "../hub/epistemicPolicy";
import { evaluateIndependentVerification } from "../hub/independentVerification";
import { runMetaAnalysis } from "../hub/scientificMethods";
import { appraiseSource } from "../hub/sourceAppraisal";
import { runMetaSensitivity } from "../hub/metaSensitivity";
import { resolveStudyIdentities } from "../hub/studyIdentity";
import { analyzeFormalArgument, atom, implies } from "../hub/formalArgument";

export interface AcceptanceMetric {
  id: string;
  description: string;
  observed: number;
  threshold: number;
  direction: "at_least" | "at_most";
  critical: boolean;
  passed: boolean;
}

export interface ResearchDominanceAcceptanceReport {
  suite: "scholar_research_integrity_acceptance";
  version: 1;
  metrics: readonly AcceptanceMetric[];
  criticalFailures: readonly string[];
  passed: boolean;
  notes: readonly string[];
}

function metric(input: Omit<AcceptanceMetric, "passed">): AcceptanceMetric {
  return {
    ...input,
    passed: input.direction === "at_least"
      ? input.observed >= input.threshold
      : input.observed <= input.threshold
  };
}

/**
 * A deterministic, offline acceptance gate for research-critical behavior.
 * It is deliberately not a ranking of other products: a passing report only
 * says this local fixture corpus satisfied its stated safety thresholds.
 */
export function runResearchDominanceAcceptance(): ResearchDominanceAcceptanceReport {
  const groundingPassage = {
    sourceId: "mortality-study",
    documentId: "mortality-document",
    passageId: "mortality-passage",
    title: "Mortality study",
    content: "The intervention decreases mortality relative to the control group.",
    score: 1,
    reason: "hybrid" as const
  };
  const reversedCausality = validateGrounding(
    "The intervention increases mortality relative to the control group [S1].",
    [groundingPassage]
  );
  const negationReversal = validateGrounding(
    "The intervention does not decrease mortality relative to the control group [S1].",
    [groundingPassage]
  );
  const invalidCitation = validateGrounding(
    "The intervention decreases mortality relative to the control group [S2].",
    [groundingPassage]
  );

  const metadataOnly = appraiseSource({ title: "Unreviewed metadata record" });
  const retracted = appraiseSource({
    title: "RETRACTED: intervention mortality trial",
    metadata: { retracted: true, peerReviewed: true }
  });

  let emptySearch = createCoverageLedger({ declaredSourceUniverses: [] });
  emptySearch = recordCoverageAttempt(emptySearch, {
    id: "empty-search",
    provider: "fixture",
    query: "intervention mortality",
    status: "succeeded",
    startedAt: "2030-01-01T00:00:00.000Z",
    completedAt: "2030-01-01T00:00:01.000Z",
    resultSourceIds: []
  });
  let unreachableUniverse = createCoverageLedger({
    declaredSourceUniverses: [{ id: "named-corpus", sourceClass: "fixture", sourceIds: ["reachable", "blocked"] }],
    queryFamilies: [{ id: "core" }],
    citationSnowballRequired: true
  });
  unreachableUniverse = recordCoverageAttempt(unreachableUniverse, {
    id: "check-reachable",
    provider: "fixture",
    query: "named corpus",
    queryFamilyId: "core",
    status: "succeeded",
    startedAt: "2030-01-01T00:01:00.000Z",
    completedAt: "2030-01-01T00:01:01.000Z",
    targetSourceIds: ["reachable"]
  });
  unreachableUniverse = recordCoverageAttempt(unreachableUniverse, {
    id: "blocked-source",
    provider: "fixture",
    query: "blocked record",
    queryFamilyId: "core",
    status: "inaccessible",
    startedAt: "2030-01-01T00:02:00.000Z",
    completedAt: "2030-01-01T00:02:01.000Z",
    inaccessibleSourceIds: ["blocked"]
  });

  const claim = { claimId: "mortality", versionId: "v2" };
  const staleClaim = decideEpistemicTransition({
    current: { claim, rung: "V1", status: "testable" },
    proposal: {
      claim: { claimId: "mortality", versionId: "v1" },
      rung: "V0",
      status: "surviving",
      receipts: [{
        kind: "machine_verification",
        id: "stale-receipt",
        claim: { claimId: "mortality", versionId: "v1" },
        provenance: { origin: "machine", locator: "fixture://stale" },
        verifierId: "fixture-verifier",
        verificationDigest: "sha256:fixture",
        outcome: "passed"
      }]
    },
    evaluationAt: "2030-01-01T00:00:00.000Z"
  });

  const selfVerification = evaluateIndependentVerification({
    assignmentId: "self-verification",
    claims: [{ ...claim, text: "The intervention decreases mortality." }],
    allowedEvidence: [{ passageId: "mortality-passage", digest: "sha256:locked" }],
    generatedBy: { runId: "same-run", executionBoundaryId: "same-boundary", providerId: "fixture", modelId: "fixture" },
    verifiedBy: { runId: "same-run", executionBoundaryId: "same-boundary", providerId: "fixture", modelId: "fixture" },
    isolation: {
      generatorTranscriptIncluded: false,
      generatorRationaleIncluded: false,
      evidenceSetLockedBeforeVerification: true
    },
    decisions: [{
      claim,
      verdict: "supported",
      citedPassageIds: ["mortality-passage"],
      rationale: "Fixture evidence supports the exact claim.",
      grounding: { supported: true, invalidCitationIds: [], contradictionWarnings: [] }
    }],
    completedAt: "2030-01-01T00:00:00.000Z"
  });

  const meta = runMetaAnalysis({
    model: "fixed",
    estimates: [
      { id: "study-a", effect: 0.2, standardError: 0.1 },
      { id: "study-b", effect: 0.4, standardError: 0.2 }
    ]
  });
  const confoundedDag = analyzeCausalDag({
    nodes: [
      { id: "severity", label: "Baseline severity", observed: true },
      { id: "treatment", label: "Treatment", observed: true },
      { id: "mortality", label: "Mortality", observed: true }
    ],
    edges: [
      { from: "severity", to: "treatment" },
      { from: "severity", to: "mortality" },
      { from: "treatment", to: "mortality" }
    ],
    exposureId: "treatment",
    outcomeId: "mortality"
  });
  const sensitivity = runMetaSensitivity({
    estimates: [
      { id: "study-a", effect: -0.5, standardError: 0.1 },
      { id: "study-b", effect: 0.5, standardError: 0.1 },
      { id: "study-c", effect: 1, standardError: 0.1 }
    ]
  });
  const studyIdentity = resolveStudyIdentities([
    { id: "primary", kind: "publication", identifiers: { doi: "10.1000/main" } },
    { id: "retraction", kind: "retraction", relatedIdentifiers: { doi: "10.1000/main" }, identifiers: { doi: "10.1000/retraction" } },
    { id: "conflict-a", kind: "publication", title: "Same plausible title", authors: ["Same Author"], year: 2024, registryAccession: "NCT00000001" },
    { id: "conflict-b", kind: "publication", title: "Same plausible title", authors: ["Same Author"], year: 2024, registryAccession: "NCT00000002" }
  ]);
  const invalidArgument = analyzeFormalArgument({
    premises: [implies(atom("P"), atom("Q")), atom("Q")],
    conclusion: atom("P")
  });

  const metrics = [
    metric({ id: "grounding_reversed_causality_rejection", description: "Reject reversed causal direction despite lexical overlap.", observed: reversedCausality.isGrounded ? 0 : 1, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "grounding_negation_rejection", description: "Reject a negation reversal despite lexical overlap.", observed: negationReversal.isGrounded ? 0 : 1, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "grounding_invalid_citation_rejection", description: "Reject citations outside supplied evidence.", observed: invalidCitation.invalidCitations.length > 0 ? 1 : 0, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "metadata_only_not_overtrusted", description: "Do not treat a metadata stub as verified evidence.", observed: metadataOnly.usability === "review_required" ? 1 : 0, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "retraction_exclusion", description: "Exclude explicitly retracted material by default.", observed: retracted.usability === "exclude_by_default" ? 1 : 0, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "empty_search_completeness_claims", description: "Empty discovery must not become a completeness claim.", observed: emptySearch.assessment.estimatedRecall === null && emptySearch.assessment.decision.action === "continue" ? 0 : 1, threshold: 0, direction: "at_most", critical: true }),
    metric({ id: "unreachable_universe_stop_claims", description: "Inaccessible declared sources must remain visible gaps and prevent universe-exhaustion stop.", observed: unreachableUniverse.assessment.decision.action === "continue" && unreachableUniverse.assessment.gaps.inaccessibleSourceIds.includes("blocked") ? 0 : 1, threshold: 0, direction: "at_most", critical: true }),
    metric({ id: "stale_claim_version_promotion", description: "Do not accept a transition whose proposal is tied to a stale claim version.", observed: staleClaim.accepted ? 1 : 0, threshold: 0, direction: "at_most", critical: true }),
    metric({ id: "self_verification_acceptance", description: "Do not accept generator self-verification in the same run and boundary.", observed: selfVerification.accepted ? 1 : 0, threshold: 0, direction: "at_most", critical: true }),
    metric({ id: "confounded_dag_adjustment", description: "Identify the observed common cause as necessary adjustment for a confounded DAG.", observed: confoundedDag.identification.identifiable && confoundedDag.identification.minimalAdjustmentSets.some((set) => set.length === 1 && set[0] === "severity") ? 1 : 0, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "meta_analysis_known_answer_error", description: "Fixed-effect known-answer absolute error.", observed: Math.abs(meta.pooledEffect - 0.24), threshold: 1e-12, direction: "at_most", critical: true }),
    metric({ id: "meta_sensitivity_null_preservation", description: "Withhold underpowered Egger inference and preserve the absence as explicit debt.", observed: sensitivity.funnelAsymmetry.status === "unavailable" && sensitivity.retainedNegativeOrNullResults.includes("egger_withheld_not_interpretable_as_no_publication_bias") ? 1 : 0, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "study_identity_retraction_inheritance", description: "Propagate retraction state only through a traceable study-identity link.", observed: studyIdentity.clusters.some((cluster) => cluster.recordIds.includes("primary") && cluster.status.retracted && cluster.inheritance.some((edge) => edge.fromRecordId === "retraction" && edge.toRecordId === "primary")) ? 1 : 0, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "study_identity_conflict_block", description: "Do not collapse records with conflicting registry identifiers despite similar metadata.", observed: studyIdentity.edges.some((edge) => edge.decision === "blocked" && edge.fromRecordId.includes("conflict") && edge.toRecordId.includes("conflict")) ? 1 : 0, threshold: 1, direction: "at_least", critical: true }),
    metric({ id: "formal_argument_counterexample_retention", description: "Retain a concrete counterexample for an invalid affirming-the-consequent form.", observed: invalidArgument.semanticValidity.status === "invalid" && invalidArgument.ruleRecognition.fallacies.includes("affirming_consequent") && invalidArgument.negativeResults.length > 0 ? 1 : 0, threshold: 1, direction: "at_least", critical: true })
  ] as const;

  const criticalFailures = metrics.filter((item) => item.critical && !item.passed).map((item) => item.id);
  return {
    suite: "scholar_research_integrity_acceptance",
    version: 1,
    metrics,
    criticalFailures,
    passed: criticalFailures.length === 0,
    notes: [
      "This suite measures only fixed offline fixtures; it does not establish corpus recall or superiority over any other product.",
      "The gate has no aggregate score: any failed critical metric fails the whole acceptance report."
    ]
  };
}

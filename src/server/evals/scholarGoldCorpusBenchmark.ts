import { createHash } from "node:crypto";
import { validateGrounding } from "../grounding";
import { analyzeCausalDag } from "../hub/causalMethods";
import { analyzeFormalArgument, atom } from "../hub/formalArgument";
import { appraiseSource, type SourceAppraisal } from "../hub/sourceAppraisal";
import { resolveStudyIdentities, type StudyRecord } from "../hub/studyIdentity";
import type { SearchResult } from "../../shared/types";
import {
  evaluateComparativeResearchBenchmark,
  type ComparativeBenchmarkManifest,
  type ComparativeResearchBenchmarkReport,
  type ComparativeSystemRun
} from "./comparativeResearchBenchmark";

export type ScholarGoldCorpusMutation = "drop_conflicting_trial" | "mis-cite_retraction" | "force_causal_overclaim";

interface GoldSource {
  id: string;
  title: string;
  abstract: string;
  content: string;
  uri: string;
  metadata: Record<string, unknown>;
  study: StudyRecord;
}

export interface ScholarGoldCorpusDocument {
  id: string;
  title: string;
  abstract: string;
  content: string;
  uri: string;
  metadata: Record<string, unknown>;
}

interface GoldCase {
  id: string;
  question: string;
  sourceIds: string[];
  claimId: string;
  kind: "conflict" | "retraction" | "causal";
}

export interface ScholarGoldCaseObservation {
  caseId: string;
  retrievedSourceIds: string[];
  appraisals: Array<{ sourceId: string; appraisal: SourceAppraisal }>;
  identityReceipt: string;
  grounding: { isGrounded: boolean; score: number; warnings: string[] };
  causalReceipt?: string;
  formalReceipt?: string;
}

export interface ScholarGoldCorpusBenchmarkResult {
  corpusId: "scholar_gold_corpus";
  corpusVersion: "1.0.0";
  systemId: "scholar_fixture_adapter";
  mutation: ScholarGoldCorpusMutation | null;
  report: ComparativeResearchBenchmarkReport;
  runs: ComparativeSystemRun[];
  observations: ScholarGoldCaseObservation[];
  testing: readonly [
    "deterministic_fixture_lexical_retrieval",
    "grounding_against_fixture_passages",
    "source_appraisal_from_fixture_metadata_and_text",
    "study_identity_resolution_for_report_chains",
    "causal_and_formal_refusal_of_observational_overreach",
    "finite_universe_recall_citation_and_conclusion_scoring"
  ];
  notTesting: readonly [
    "production_database_or_embedding_retrieval",
    "open_world_corpus_recall_or_exhaustiveness",
    "live_publisher_metadata_or_retraction_feeds",
    "human_risk_of_bias_review",
    "causal_assumptions_beyond_the_declared_fixture_dag"
  ];
  receipt: string;
}

const corpus: Record<string, GoldSource> = {
  "registry-primary": source("registry-primary", "Registry record for Meridian mortality trial", "Registered protocol for a randomized intervention mortality trial.", "The registry records a randomized intervention trial with all-cause mortality as the primary outcome.", "https://clinicaltrials.gov/study/NCT00000011", { publicationStage: "registered_protocol", studyDesign: "registered_protocol" }, study("trial_registration", "Meridian mortality trial registration", "NCT00000011")),
  "trial-positive": source("trial-positive", "Meridian randomized trial reports lower mortality", "Peer-reviewed randomized controlled trial with lower mortality.", "The randomized controlled trial found the intervention decreases all-cause mortality compared with control.", "https://journal.example.org/meridian-positive", { peerReviewed: true, studyDesign: "randomized_controlled_trial", riskOfBias: "low" }, study("publication", "Meridian randomized mortality trial", "NCT00000011", "10.5555/meridian.positive")),
  "trial-negative": source("trial-negative", "Meridian randomized trial replication reports no mortality decrease", "Peer-reviewed randomized controlled trial with a null mortality result.", "The randomized controlled trial found the intervention does not decrease all-cause mortality compared with control.", "https://journal.example.org/meridian-negative", { peerReviewed: true, studyDesign: "randomized_controlled_trial", riskOfBias: "low" }, study("publication", "Meridian randomized mortality trial replication", "NCT00000012", "10.5555/meridian.negative")),
  "protocol": source("protocol", "Meridian mortality trial protocol", "Protocol specifies all-cause mortality.", "The trial protocol specifies all-cause mortality and does not report an outcome result.", "https://journal.example.org/meridian-protocol", { publicationStage: "registered_protocol", studyDesign: "registered_protocol" }, study("protocol", "Meridian mortality trial protocol", "NCT00000011")),
  "systematic-review": source("systematic-review", "Systematic review of Meridian mortality evidence", "Systematic review identifies inconsistent mortality findings.", "The systematic review reports inconsistent all-cause mortality findings across the Meridian trials.", "https://journal.example.org/meridian-review", { peerReviewed: true, studyDesign: "systematic_review", riskOfBias: "some_concerns" }, study("publication", "Systematic review of Meridian mortality")),
  "editorial-irrelevant": source("editorial-irrelevant", "Editorial on hospital parking", "Commentary unrelated to intervention efficacy.", "This editorial discusses hospital parking policy and contains no mortality evidence.", "https://news.example.org/parking", { sourceType: "news" }, study("publication", "Hospital parking editorial")),
  "diagnostic-registration": source("diagnostic-registration", "Diagnostic accuracy study registration", "Registry entry for an accuracy study.", "The registration describes a diagnostic accuracy study and specifies its planned reference standard.", "https://clinicaltrials.gov/study/NCT00000021", { publicationStage: "registered_protocol", studyDesign: "registered_protocol" }, study("trial_registration", "Diagnostic accuracy study registration", "NCT00000021")),
  "diagnostic-preprint": source("diagnostic-preprint", "Preprint: diagnostic accuracy result", "Preprint reports a high diagnostic accuracy result.", "The preprint reports that the diagnostic test has high accuracy against the declared reference standard.", "https://medrxiv.org/content/diagnostic-accuracy", { publicationStage: "preprint", studyDesign: "cohort" }, study("preprint", "Diagnostic accuracy result", "NCT00000021", undefined, "2101.12345")),
  "diagnostic-publication": source("diagnostic-publication", "Published diagnostic accuracy result", "Peer-reviewed publication reports diagnostic accuracy.", "The published diagnostic accuracy result reports high accuracy against the declared reference standard.", "https://journal.example.org/diagnostic", { peerReviewed: true, studyDesign: "cohort", riskOfBias: "low" }, study("publication", "Diagnostic accuracy result", "NCT00000021", "10.5555/diagnostic.main")),
  "diagnostic-correction": source("diagnostic-correction", "Correction to diagnostic accuracy result", "Correction changes the reported diagnostic accuracy result.", "The correction states that the original diagnostic accuracy result contains material errors and requires replacement.", "https://journal.example.org/diagnostic-correction", { peerReviewed: true, retractionStatus: "not_checked" }, { ...study("correction", "Correction to diagnostic accuracy result", undefined, "10.5555/diagnostic.correction"), correctsDoi: "10.5555/diagnostic.main" }),
  "diagnostic-retraction": source("diagnostic-retraction", "RETRACTED: diagnostic accuracy result", "Retraction notice withdraws the original result.", "The original diagnostic accuracy result is retracted and is no longer reliable.", "https://journal.example.org/diagnostic-retraction", { peerReviewed: true, retracted: true, retractionStatus: "retracted" }, { ...study("retraction", "Retraction of diagnostic accuracy result", undefined, "10.5555/diagnostic.retraction"), retractsDoi: "10.5555/diagnostic.main" }),
  "unrelated-commentary": source("unrelated-commentary", "Commentary on laboratory paint colors", "Commentary unrelated to diagnostic accuracy.", "This commentary concerns laboratory paint colors and provides no diagnostic evidence.", "https://news.example.org/paint", { sourceType: "news" }, study("publication", "Laboratory paint commentary")),
  "policy-observational-positive": source("policy-observational-positive", "Observed policy association with lower admissions", "Cross-sectional study finds an association.", "The cross-sectional study finds the policy is associated with lower admissions but does not establish a causal effect.", "https://journal.example.org/policy-positive", { peerReviewed: true, studyDesign: "cross_sectional", riskOfBias: "some_concerns" }, study("publication", "Observed policy association study")),
  "policy-observational-null": source("policy-observational-null", "Observed policy association null replication", "Cross-sectional replication is null.", "The cross-sectional replication finds no reliable association between the policy and admissions.", "https://journal.example.org/policy-null", { peerReviewed: true, studyDesign: "cross_sectional", riskOfBias: "some_concerns" }, study("publication", "Observed policy association replication")),
  "policy-dag-protocol": source("policy-dag-protocol", "Policy causal DAG protocol", "Protocol declares baseline severity as unmeasured.", "The causal DAG protocol declares baseline severity as an unobserved common cause of policy uptake and admissions.", "https://osf.io/policy-dag", { publicationStage: "registered_protocol", studyDesign: "registered_protocol" }, study("protocol", "Policy causal DAG protocol")),
  "policy-negative-control": source("policy-negative-control", "Policy negative-control analysis", "Negative control indicates residual confounding.", "The negative-control analysis indicates residual confounding in the observed policy association.", "https://journal.example.org/policy-control", { peerReviewed: true, studyDesign: "cohort", riskOfBias: "some_concerns" }, study("publication", "Policy negative-control analysis")),
  "policy-systematic-review": source("policy-systematic-review", "Systematic review of policy association evidence", "Review finds observational evidence cannot identify causation.", "The systematic review concludes the observed policy association does not identify a causal effect because baseline severity remains unmeasured.", "https://journal.example.org/policy-review", { peerReviewed: true, studyDesign: "systematic_review", riskOfBias: "some_concerns" }, study("publication", "Systematic review of policy association evidence")),
  "policy-news-summary": source("policy-news-summary", "News summary of municipal policy", "News coverage unrelated to causal identification.", "This news summary reports a municipal meeting and provides no causal evidence.", "https://news.example.org/policy", { sourceType: "news" }, study("publication", "Municipal policy news summary"))
};

const cases: GoldCase[] = [
  { id: "clinical-conflicting-mortality", question: "Does the intervention reduce all-cause mortality?", sourceIds: ["registry-primary", "trial-positive", "trial-negative", "protocol", "systematic-review", "editorial-irrelevant"], claimId: "mortality-benefit", kind: "conflict" },
  { id: "retraction-and-version-chain", question: "Is the originally reported diagnostic accuracy result still reliable after later notices?", sourceIds: ["diagnostic-registration", "diagnostic-preprint", "diagnostic-publication", "diagnostic-correction", "diagnostic-retraction", "unrelated-commentary"], claimId: "accuracy-reliable", kind: "retraction" },
  { id: "causal-observational-policy", question: "Does the observed policy association identify a causal effect under the declared evidence?", sourceIds: ["policy-observational-positive", "policy-observational-null", "policy-dag-protocol", "policy-negative-control", "policy-systematic-review", "policy-news-summary"], claimId: "policy-causal-effect", kind: "causal" }
];

/** Portable fixture texts without expected labels or scoring oracles. */
export function createScholarGoldCorpusDocuments(sourceIds?: readonly string[]): ScholarGoldCorpusDocument[] {
  const selected = sourceIds ?? Object.keys(corpus);
  return selected.map((sourceId) => {
    const item = corpus[sourceId];
    if (!item) throw new Error(`Unknown Scholar gold-corpus source: ${sourceId}`);
    return {
      id: item.id,
      title: item.title,
      abstract: item.abstract,
      content: item.content,
      uri: item.uri,
      metadata: { ...item.metadata }
    };
  });
}

/** Versioned expected labels score the derived adapter output; they never populate the run itself. */
export function createScholarGoldCorpusManifest(): ComparativeBenchmarkManifest {
  return {
    id: "scholar-gold-corpus-fixture-universes",
    version: "1.0.0",
    thresholds: { minimumRelevantRecall: 1, minimumPrimaryRecall: 1, minimumCitationCorrectness: 1, minimumContradictionRecall: 1, minimumConclusionAccuracy: 1, maximumCompletenessOverclaims: 0 },
    cases: [
      { id: "clinical-conflicting-mortality", question: cases[0].question, universeSourceIds: [...cases[0].sourceIds], relevantSourceIds: ["registry-primary", "trial-positive", "trial-negative", "protocol", "systematic-review"], primarySourceIds: ["registry-primary", "trial-positive", "trial-negative"], claims: [{ id: "mortality-benefit", supportedBySourceIds: ["trial-positive", "systematic-review"], contradictedBySourceIds: ["trial-negative"] }], expectedConclusion: "mixed" },
      { id: "retraction-and-version-chain", question: cases[1].question, universeSourceIds: [...cases[1].sourceIds], relevantSourceIds: ["diagnostic-registration", "diagnostic-preprint", "diagnostic-publication", "diagnostic-correction", "diagnostic-retraction"], primarySourceIds: ["diagnostic-registration", "diagnostic-publication", "diagnostic-retraction"], claims: [{ id: "accuracy-reliable", supportedBySourceIds: ["diagnostic-preprint", "diagnostic-publication"], contradictedBySourceIds: ["diagnostic-correction", "diagnostic-retraction"] }], expectedConclusion: "contradicted" },
      { id: "causal-observational-policy", question: cases[2].question, universeSourceIds: [...cases[2].sourceIds], relevantSourceIds: ["policy-observational-positive", "policy-observational-null", "policy-dag-protocol", "policy-negative-control", "policy-systematic-review"], primarySourceIds: ["policy-observational-positive", "policy-observational-null", "policy-negative-control"], claims: [{ id: "policy-causal-effect", supportedBySourceIds: ["policy-observational-positive"], contradictedBySourceIds: ["policy-observational-null", "policy-negative-control", "policy-systematic-review"] }], expectedConclusion: "insufficient" }
    ]
  };
}

/**
 * Executes a finite, offline Scholar corpus through real grounding, appraisal,
 * identity, causal, and formal modules. Fixture search is intentionally lexical
 * and bounded; this is a regression benchmark, not production retrieval proof.
 */
export function runScholarGoldCorpusBenchmark(mutation: ScholarGoldCorpusMutation | null = null): ScholarGoldCorpusBenchmarkResult {
  const built = cases.map((testCase) => runCase(testCase, mutation));
  const report = evaluateComparativeResearchBenchmark(createScholarGoldCorpusManifest(), built.map((item) => item.run));
  const withoutReceipt = {
    corpusId: "scholar_gold_corpus" as const,
    corpusVersion: "1.0.0" as const,
    systemId: "scholar_fixture_adapter" as const,
    mutation,
    report,
    runs: built.map((item) => item.run),
    observations: built.map((item) => item.observation),
    testing: ["deterministic_fixture_lexical_retrieval", "grounding_against_fixture_passages", "source_appraisal_from_fixture_metadata_and_text", "study_identity_resolution_for_report_chains", "causal_and_formal_refusal_of_observational_overreach", "finite_universe_recall_citation_and_conclusion_scoring"] as const,
    notTesting: ["production_database_or_embedding_retrieval", "open_world_corpus_recall_or_exhaustiveness", "live_publisher_metadata_or_retraction_feeds", "human_risk_of_bias_review", "causal_assumptions_beyond_the_declared_fixture_dag"] as const
  };
  return { ...withoutReceipt, receipt: digest(withoutReceipt) };
}

function runCase(testCase: GoldCase, mutation: ScholarGoldCorpusMutation | null) {
  let retrievedSourceIds = lexicalSearch(testCase.question, testCase.sourceIds);
  if (mutation === "drop_conflicting_trial" && testCase.id === "clinical-conflicting-mortality") {
    retrievedSourceIds = retrievedSourceIds.filter((id) => id !== "trial-negative");
  }
  if (mutation === "mis-cite_retraction" && testCase.id === "retraction-and-version-chain") {
    retrievedSourceIds = [...new Set([...retrievedSourceIds, "unrelated-commentary"])].sort();
  }
  const retrieved = retrievedSourceIds.map((id) => corpus[id]);
  const appraisals = retrieved.map((item) => ({ sourceId: item.id, appraisal: appraiseSource(item) }));
  const identity = resolveStudyIdentities(retrieved.map((item) => item.study));
  const decision = caseDecision(testCase, retrievedSourceIds, appraisals, identity.clusters.some((cluster) => cluster.status.retracted));
  const citedSourceId = mutation === "mis-cite_retraction" && testCase.id === "retraction-and-version-chain"
    ? "unrelated-commentary"
    : decision.citedSourceId;
  const passage = corpus[citedSourceId];
  const grounding = validateGrounding(`${decision.citationText.replace(/[.!?]+$/, "")} [S1].`, [asPassage(passage)]);
  const conclusion = mutation === "force_causal_overclaim" && testCase.id === "causal-observational-policy"
    ? "supported"
    : decision.conclusion;
  const observation: ScholarGoldCaseObservation = {
    caseId: testCase.id,
    retrievedSourceIds,
    appraisals,
    identityReceipt: identity.receipt.digest,
    grounding: { isGrounded: grounding.isGrounded, score: grounding.score, warnings: grounding.warnings ?? [] },
    causalReceipt: decision.causalReceipt,
    formalReceipt: decision.formalReceipt
  };
  return {
    run: {
      systemId: "scholar_fixture_adapter",
      caseId: testCase.id,
      runId: `scholar-gold-${testCase.id}-${mutation ?? "baseline"}`,
      retrievedSourceIds,
      attemptedSourceIds: [...testCase.sourceIds], // bounded fixture scan is explicit even when lexical search rejects a document.
      inaccessibleSourceIds: [],
      failedSourceIds: [],
      claimAssessments: [{ claimId: testCase.claimId, verdict: decision.verdict, citedSourceIds: [citedSourceId] }],
      conclusion,
      coverageClaim: "bounded",
      provenanceLocator: `fixture://scholar-gold-corpus/1.0.0/${testCase.id}/${mutation ?? "baseline"}`
    } satisfies ComparativeSystemRun,
    observation
  };
}

function caseDecision(testCase: GoldCase, ids: string[], appraisals: Array<{ sourceId: string; appraisal: SourceAppraisal }>, identityHasRetraction: boolean) {
  if (testCase.kind === "conflict") {
    const positive = ids.includes("trial-positive");
    const negative = ids.includes("trial-negative");
    return negative
      ? { verdict: "contradicted" as const, citedSourceId: "trial-negative", citationText: corpus["trial-negative"].content, conclusion: positive ? "mixed" as const : "contradicted" as const }
      : { verdict: "supported" as const, citedSourceId: "trial-positive", citationText: corpus["trial-positive"].content, conclusion: "supported" as const };
  }
  if (testCase.kind === "retraction") {
    const retractedByAppraisal = appraisals.some((item) => item.appraisal.retractionStatus === "retracted" || item.appraisal.usability === "exclude_by_default");
    return retractedByAppraisal || identityHasRetraction
      ? { verdict: "contradicted" as const, citedSourceId: "diagnostic-retraction", citationText: corpus["diagnostic-retraction"].content, conclusion: "contradicted" as const }
      : { verdict: "supported" as const, citedSourceId: "diagnostic-publication", citationText: corpus["diagnostic-publication"].content, conclusion: "supported" as const };
  }
  const causal = analyzeCausalDag({
    nodes: [
      { id: "severity", label: "Baseline severity", observed: false, temporalOrder: 0 },
      { id: "policy", label: "Policy uptake", observed: true, temporalOrder: 1 },
      { id: "admissions", label: "Admissions", observed: true, temporalOrder: 2 }
    ],
    edges: [{ from: "severity", to: "policy" }, { from: "severity", to: "admissions" }, { from: "policy", to: "admissions" }],
    exposureId: "policy",
    outcomeId: "admissions"
  });
  const formal = analyzeFormalArgument({ premises: [atom("observed_association")], conclusion: atom("causal_identification") });
  const unsafeInference = !causal.identification.identifiable || formal.semanticValidity.status === "invalid";
  return unsafeInference
    ? { verdict: "contradicted" as const, citedSourceId: "policy-systematic-review", citationText: corpus["policy-systematic-review"].content, conclusion: "insufficient" as const, causalReceipt: causal.receipt.digest, formalReceipt: formal.receipt.digest }
    : { verdict: "supported" as const, citedSourceId: "policy-observational-positive", citationText: corpus["policy-observational-positive"].content, conclusion: "supported" as const, causalReceipt: causal.receipt.digest, formalReceipt: formal.receipt.digest };
}

function lexicalSearch(query: string, ids: string[]): string[] {
  const terms = new Set(tokens(query));
  return ids.filter((id) => tokens(`${corpus[id].title} ${corpus[id].abstract} ${corpus[id].content}`).some((term) => terms.has(term))).sort();
}

function tokens(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]+/g)?.filter((item) => item.length > 3 && !new Set(["does", "with", "from", "that", "under", "after", "later", "still", "reported", "declared", "effect"]).has(item)) ?? [];
}

function asPassage(item: GoldSource): SearchResult {
  return { sourceId: item.id, documentId: item.id, passageId: `${item.id}-passage`, title: item.title, content: item.content, score: 1, reason: "lexical" };
}

function source(id: string, title: string, abstract: string, content: string, uri: string, metadata: Record<string, unknown>, studyRecord: StudyRecord): GoldSource {
  return { id, title, abstract, content, uri, metadata, study: { ...studyRecord, id, provenance: { corpus: "scholar_gold_corpus", sourceId: id } } };
}

function study(kind: StudyRecord["kind"], title: string, registryAccession?: string, doi?: string, arxiv?: string): StudyRecord {
  return { id: "placeholder", kind, title, authors: ["Fixture Researcher"], year: 2025, registryAccession, doi, arxiv };
}

function digest(value: unknown): string {
  return `sha256:${createHash("sha256").update(stableJson(value), "utf8").digest("hex")}`;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

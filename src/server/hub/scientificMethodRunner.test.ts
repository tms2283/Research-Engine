import { describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { ingestSource } from "./ingestion";
import { createProject } from "./projects";
import { getMethodRun } from "./thinking/methodRunLedger";
import { runScientificMethod } from "./scientificMethodRunner";

describe("scientific method runner", () => {
  it("executes and persists a meta-analysis with exact passage provenance", async () => {
    const handle = setupTestDb();
    try {
      const source = await ingestSource({
        projectId: handle.projectId,
        kind: "text",
        title: "Effect estimates",
        content: "Study A estimate. Study B estimate."
      });
      const result = runScientificMethod({
        projectId: handle.projectId,
        method: "meta_analysis",
        passageIds: [String((handle.db.prepare("select id from passages where source_id = ? order by ordinal limit 1")
          .get(source.source.id) as { id: string }).id)],
        input: {
          model: "fixed",
          estimates: [
            { id: "study-a", effect: 0.2, standardError: 0.1 },
            { id: "study-b", effect: 0.4, standardError: 0.2 }
          ]
        }
      });

      expect(result.method).toBe("meta_analysis");
      expect(result.output).toMatchObject({ model: "fixed" });
      expect(Number(result.output.pooledEffect)).toBeCloseTo(0.24, 12);
      expect(result.methodRunId).toMatch(/^mrun_/);
      const passageId = String((handle.db.prepare("select id from passages where source_id = ? order by ordinal limit 1")
        .get(source.source.id) as { id: string }).id);
      expect(getMethodRun(result.methodRunId)).toMatchObject({
        projectId: handle.projectId,
        methods: ["meta_analysis"],
        passageIds: [passageId]
      });
    } finally {
      handle.cleanup();
    }
  });

  it("rejects duplicate or cross-project passage provenance", async () => {
    const first = setupTestDb();
    try {
      const source = await ingestSource({
        projectId: first.projectId,
        kind: "text",
        title: "Foreign evidence",
        content: "Evidence from the first project."
      });
      const passageId = String((first.db.prepare("select id from passages where source_id = ? order by ordinal limit 1")
        .get(source.source.id) as { id: string }).id);
      const secondProject = createProject({ name: "Second project", defaultDepth: "student", autonomyLevel: "guided" });
      const base = {
        projectId: secondProject.id,
        method: "bayesian_update" as const,
        input: { priorProbability: 0.5, evidence: [{ id: "e-1", likelihoodRatio: 2 }] }
      };
      expect(() => runScientificMethod({ ...base, passageIds: [passageId] })).toThrow(/do not belong/i);
      expect(() => runScientificMethod({
        ...base,
        projectId: first.projectId,
        passageIds: [passageId, passageId]
      })).toThrow(/unique/i);
    } finally {
      first.cleanup();
    }
  });

  it("executes auditable systematic-review screening", () => {
    const handle = setupTestDb();
    try {
      const result = runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "systematic_review_screening",
        input: {
          records: [
            { id: "a", title: "Randomized intervention trial", year: 2024, peerReviewed: true },
            { id: "b", title: "Retracted intervention trial", year: 2024, peerReviewed: true, retracted: true }
          ],
          criteria: { requiredTerms: ["intervention"], excludeRetracted: true }
        }
      });

      expect(result.output).toMatchObject({
        flow: { identified: 2, included: 1, excluded: 1 },
        receipt: { method: "deterministic_systematic_review_screening" }
      });
    } finally {
      handle.cleanup();
    }
  });

  it("persists reviewer-declared risk-of-bias judgments without prestige inference", () => {
    const handle = setupTestDb();
    try {
      const timestamp = new Date().toISOString();
      handle.db.prepare(`
        insert into sources (id, project_id, kind, title, hash, trust_label, status, metadata_json, created_at, updated_at)
        values (?, ?, 'text', 'Declared study', 'hash-declared-study', 'unverified_claim', 'ready', '{}', ?, ?)
      `).run("declared-study", handle.projectId, timestamp, timestamp);
      const result = runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "risk_of_bias",
        input: {
          sourceId: "declared-study",
          design: "randomized_controlled_trial",
          signallingAnswers: {
            randomization_process: "no",
            deviations_from_intended_interventions: "yes",
            missing_outcome_data: "yes",
            measurement_of_outcome: "yes",
            selection_of_reported_result: "yes"
          }
        }
      });
      expect(result.output).toMatchObject({ overallJudgment: "high", method: "deterministic_reviewer_judgment_structurer" });
      expect(getMethodRun(result.methodRunId).methods).toEqual(["risk_of_bias"]);
      expect(() => runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "risk_of_bias",
        input: { sourceId: "not-in-project", design: "cohort", signallingAnswers: {} }
      })).toThrow(/does not belong/i);
    } finally {
      handle.cleanup();
    }
  });

  it("persists a fail-closed, GRADE-inspired evidence-certainty receipt", () => {
    const handle = setupTestDb();
    try {
      const downgrade = () => ({
        judgment: "not_serious" as const,
        rationale: "Reviewer judgment is explicitly bound to the declared evidence locator.",
        evidenceLocators: ["urn:scholar:evidence:1"]
      });
      const upgrade = () => ({
        judgment: "not_applicable" as const,
        rationale: "No observational upgrade is applicable to this evidence body.",
        evidenceLocators: ["urn:scholar:method:1"]
      });
      const result = runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "evidence_certainty",
        input: {
          evidenceBody: { id: "evidence-body-1", studyDesign: "randomized_controlled_trial" },
          reviewerJudgments: {
            downgrades: {
              risk_of_bias: downgrade(),
              inconsistency: downgrade(),
              indirectness: downgrade(),
              imprecision: downgrade(),
              publication_bias: downgrade()
            },
            upgrades: {
              large_effect: upgrade(),
              dose_response: upgrade(),
              residual_confounding: upgrade()
            }
          },
          negativeResults: []
        }
      });

      expect(result.output).toMatchObject({
        formalGradeCertification: false,
        status: "complete",
        certainty: "high",
        receipt: expect.stringMatching(/^sha256:/)
      });
      expect(getMethodRun(result.methodRunId)).toMatchObject({
        methods: ["evidence_certainty"],
        outputs: { __scholarNativeReplayReceiptV1: expect.any(Object) }
      });
    } finally {
      handle.cleanup();
    }
  });

  it("executes Bayesian and causal methods without pretending their assumptions were verified", () => {
    const handle = setupTestDb();
    try {
      const bayes = runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "bayesian_update",
        input: { priorProbability: 0.5, evidence: [{ id: "diagnostic-test", likelihoodRatio: 3 }] }
      });
      expect(bayes.output).toMatchObject({ posteriorProbability: 0.75 });

      const causal = runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "causal_dag_analysis",
        input: {
          nodes: [
            { id: "Z", label: "Common cause", observed: true },
            { id: "X", label: "Exposure", observed: true },
            { id: "Y", label: "Outcome", observed: true }
          ],
          edges: [{ from: "Z", to: "X" }, { from: "Z", to: "Y" }, { from: "X", to: "Y" }],
          exposureId: "X",
          outcomeId: "Y"
        }
      });
      expect(causal.output).toMatchObject({
        identification: { identifiable: true, minimalAdjustmentSets: [["Z"]] }
      });
      expect((causal.output as { assumptions: string[] }).assumptions.join(" ")).toMatch(/causal DAG/i);
    } finally {
      handle.cleanup();
    }
  });

  it("persists replayable sensitivity, study-identity, and formal-argument receipts", () => {
    const handle = setupTestDb();
    try {
      const sensitivity = runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "meta_sensitivity",
        input: {
          estimates: [
            { id: "s1", effect: 0.2, standardError: 0.1 },
            { id: "s2", effect: 0.3, standardError: 0.12 },
            { id: "s3", effect: -0.1, standardError: 0.2 }
          ],
          cumulativeOrder: ["s1", "s2", "s3"]
        }
      });
      expect(sensitivity.output).toMatchObject({
        leaveOneOut: { status: "available" },
        receipt: { method: "bounded_meta_analytic_sensitivity" }
      });

      const identity = runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "study_identity_resolution",
        input: {
          records: [
            { id: "registration", kind: "trial_registration", registryAccession: "NCT01234567" },
            { id: "article", kind: "publication", registryAccession: "NCT01234567", doi: "10.1000/test" }
          ]
        }
      });
      expect(identity.output).toMatchObject({
        schemaVersion: "study_identity_resolution_v1",
        clusters: [expect.objectContaining({ recordIds: ["article", "registration"] })]
      });

      const formal = runScientificMethod({
        projectId: handle.projectId,
        passageIds: [],
        method: "formal_argument_analysis",
        input: {
          mode: "argument",
          argument: {
            premises: [
              { type: "implies", left: { type: "atom", name: "P" }, right: { type: "atom", name: "Q" } },
              { type: "atom", name: "P" }
            ],
            conclusion: { type: "atom", name: "Q" }
          }
        }
      });
      expect(formal.output).toMatchObject({
        semanticValidity: { status: "valid" },
        ruleRecognition: { recognized: expect.arrayContaining(["modus_ponens"]) }
      });

      for (const runId of [sensitivity.methodRunId, identity.methodRunId, formal.methodRunId]) {
        expect(getMethodRun(runId).outputs).toMatchObject({ __scholarNativeReplayReceiptV1: expect.any(Object) });
      }
    } finally {
      handle.cleanup();
    }
  });

  it("fails before persisting invalid method inputs", () => {
    const handle = setupTestDb();
    try {
      expect(() => runScientificMethod({
        projectId: handle.projectId,
        method: "meta_analysis",
        passageIds: [],
        input: {
          model: "fixed",
          estimates: [
            { id: "same", effect: 1, standardError: 1 },
            { id: "same", effect: 2, standardError: 1 }
          ]
        }
      })).toThrow(/unique/i);
      const count = handle.db.prepare("select count(*) as count from method_runs where project_id = ?")
        .get(handle.projectId) as { count: number };
      expect(count.count).toBe(0);
    } finally {
      handle.cleanup();
    }
  });
});

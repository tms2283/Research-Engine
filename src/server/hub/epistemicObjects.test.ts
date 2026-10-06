import { describe, expect, it } from "vitest";
import { setupTestDb } from "../db/test-harness";
import { createResearchLine, updateResearchLine, getResearchLine } from "./researchLines";
import {
  createEpistemicObject,
  getEpistemicObject,
  listEpistemicObjects,
  proposeEpistemicTransition,
  upsertEpistemicObjectFromBreakthrough,
  bindResearchLineToEpistemicObject,
  getEpistemicObjectTimeline,
  exportEpistemicObjectBundle,
  importEpistemicObjectBundle,
  getEpistemicObjectAblation
} from "./epistemicObjects";
import { persistMethodRun } from "./thinking/methodRunLedger";

describe("epistemic objects Tier A", () => {
  it("creates from method run with falsifiers as testable Claim", () => {
    const handle = setupTestDb();
    try {
      const run = persistMethodRun({
        projectId: handle.projectId,
        methods: ["breakthrough_mode"],
        inputs: { prompt: "bridge domains" },
        outputs: {},
        passageIds: ["pas_a"],
        insightReportId: null
      });
      const created = createEpistemicObject({
        projectId: handle.projectId,
        title: "Cross-domain bridge",
        thesisText: "Alpha bridges Beta under condition C",
        methodRunId: run.id,
        falsifiers: ["Held-out corpus shows no bridge"],
        rung: "V1"
      });
      expect(created.displayLabel).toBe("Claim");
      expect(created.status).toBe("testable");
      expect(created.methodRunId).toBe(run.id);
      expect(created.falsifiers).toEqual(["Held-out corpus shows no bridge"]);
      expect(listEpistemicObjects(handle.projectId).objects[0]?.id).toBe(created.id);
    } finally {
      handle.cleanup();
    }
  });

  it("refuses create without methodRunId unless explicit speculative", () => {
    const handle = setupTestDb();
    try {
      expect(() =>
        createEpistemicObject({
          projectId: handle.projectId,
          title: "Ungrounded",
          thesisText: "No receipts"
        })
      ).toThrow(/methodRunId|speculative/i);

      const speculative = createEpistemicObject({
        projectId: handle.projectId,
        title: "Working guess",
        thesisText: "Maybe X causes Y",
        status: "speculative"
      });
      expect(speculative.status).toBe("speculative");
      expect(speculative.rung).toBe("V4");
    } finally {
      handle.cleanup();
    }
  });

  it("refuses ungrounded thesis transition when EO is testable", () => {
    const handle = setupTestDb();
    try {
      const run = persistMethodRun({
        projectId: handle.projectId,
        methods: ["breakthrough_mode"],
        inputs: {},
        outputs: {},
        passageIds: [],
        insightReportId: null
      });
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Bound claim",
        thesisText: "Original thesis",
        methodRunId: run.id,
        falsifiers: ["Counterexample Z"],
        rung: "V1"
      });
      const refused = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "thesis",
        thesisText: "Brand new ungrounded thesis with no provenance",
        clientOpId: "op_refuse_thesis_1"
      });
      expect(refused.accepted).toBe(false);
      expect(refused.reason).toMatch(/provenance|method|falsifier|ground/i);

      const accepted = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "falsifier",
        falsifier: "Replication fails on dataset D",
        clientOpId: "op_add_falsifier_1"
      });
      expect(accepted.accepted).toBe(true);
      expect(getEpistemicObject(eo.id).falsifiers).toContain("Replication fails on dataset D");
    } finally {
      handle.cleanup();
    }
  });

  it("binds research line ↔ epistemic object round-trip", () => {
    const handle = setupTestDb();
    try {
      const line = createResearchLine({
        projectId: handle.projectId,
        title: "Line for Claim",
        goal: "Track the EO"
      });
      const eo = upsertEpistemicObjectFromBreakthrough({
        projectId: handle.projectId,
        title: "Breakthrough claim",
        thesisText: "Surviving claim A",
        methodRunId: persistMethodRun({
          projectId: handle.projectId,
          methods: ["breakthrough_mode"],
          inputs: { prompt: "x" },
          outputs: {},
          passageIds: [],
          insightReportId: "ins_1"
        }).id,
        insightReportId: "ins_1",
        researchLineId: line.line.id,
        rung: "V1",
        falsifiers: ["Falsify with held-out set"],
        survivingClaims: ["Surviving claim A"]
      });
      expect(eo.researchLineId).toBe(line.line.id);

      const bound = bindResearchLineToEpistemicObject(line.line.id, eo.id);
      expect(bound.epistemicObjectId).toBe(eo.id);

      const refreshed = getResearchLine(line.line.id, "compact");
      expect(refreshed.line).toMatchObject({
        id: line.line.id,
        epistemicObjectId: eo.id
      });
      expect((refreshed as { claim?: { id: string; displayLabel: string } }).claim?.displayLabel).toBe("Claim");

      updateResearchLine(line.line.id, { epistemicObjectId: null });
      const cleared = getResearchLine(line.line.id, "compact");
      expect(cleared.line).toMatchObject({ epistemicObjectId: null });
    } finally {
      handle.cleanup();
    }
  });

  it("replays transition idempotently via clientOpId", () => {
    const handle = setupTestDb();
    try {
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Idempotent",
        thesisText: "Thesis for idempotency",
        status: "speculative"
      });
      const first = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "rung",
        rung: "V4",
        clientOpId: "op_rung_same"
      });
      const second = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "rung",
        rung: "V1",
        clientOpId: "op_rung_same"
      });
      expect(second).toEqual(first);
      expect(getEpistemicObject(eo.id).rung).toBe("V4");
    } finally {
      handle.cleanup();
    }
  });
});

describe("epistemic objects Tier B", () => {
  it("records timeline with before/after diffs for unbound Claims", () => {
    const handle = setupTestDb();
    try {
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Timeline Claim",
        thesisText: "Original thesis text here",
        status: "speculative"
      });
      proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "thesis",
        thesisText: "Revised thesis text here"
      });
      const timeline = getEpistemicObjectTimeline(eo.id);
      expect(timeline.events.length).toBeGreaterThanOrEqual(2);
      expect(timeline.events.some((event) => event.kind === "created")).toBe(true);
      const thesisEvent = timeline.events.find((event) => event.kind === "transition" && event.diff?.thesisText);
      expect(thesisEvent?.diff?.thesisText).toEqual({
        before: "Original thesis text here",
        after: "Revised thesis text here"
      });
    } finally {
      handle.cleanup();
    }
  });

  it("exports and reimports an EO bundle", () => {
    const handle = setupTestDb();
    try {
      const line = createResearchLine({
        projectId: handle.projectId,
        title: "Export line",
        goal: "bundle"
      });
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Exportable Claim",
        thesisText: "Bundle thesis survives round-trip",
        status: "speculative",
        researchLineId: line.line.id,
        falsifiers: ["Counterexample A"]
      });
      const bundle = exportEpistemicObjectBundle(eo.id);
      expect(bundle.contract).toBe("epistemic_object.bundle.v1");
      expect(bundle.object.thesisText).toContain("round-trip");
      expect(bundle.events.length).toBeGreaterThan(0);

      const imported = importEpistemicObjectBundle(handle.projectId, bundle);
      expect(imported.thesisText).toBe(bundle.object.thesisText);
      expect(imported.falsifiers).toEqual(["Counterexample A"]);
      expect(imported.id).not.toBe(eo.id);
      expect(imported.status).toBe("speculative");
    } finally {
      handle.cleanup();
    }
  });

  it("recreates MethodRun provenance when importing a bundle into another project", () => {
    const source = setupTestDb();
    try {
      const targetProjectId = "prj_epistemic_import_target";
      const timestamp = new Date().toISOString();
      source.db.prepare(`
        insert into projects (id, workspace_id, name, description, default_depth, autonomy_level, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(targetProjectId, source.workspaceId, "Import Target", null, "student", "guided", timestamp, timestamp);
      const run = persistMethodRun({
        projectId: source.projectId,
        methods: ["structural_gap_scan", "breakthrough_lens"],
        inputs: { prompt: "preserve provenance" },
        outputs: { survivingClaims: ["A reproducible claim"] },
        passageIds: ["passage_source_only"],
        insightReportId: "insight_source_only"
      });
      const eo = createEpistemicObject({
        projectId: source.projectId,
        title: "Provenance Claim",
        thesisText: "Import must retain a usable MethodRun receipt",
        methodRunId: run.id,
        falsifiers: ["A replication fails"]
      });

      const imported = importEpistemicObjectBundle(targetProjectId, exportEpistemicObjectBundle(eo.id));
      const reexported = exportEpistemicObjectBundle(imported.id);

      expect(imported.methodRunId).toBeTruthy();
      expect(imported.methodRunId).not.toBe(run.id);
      expect(reexported.methodRun).toMatchObject({
        methods: ["structural_gap_scan", "breakthrough_lens"],
        inputs: { prompt: "preserve provenance" },
        outputs: { survivingClaims: ["A reproducible claim"] },
        passageIds: ["passage_source_only"]
      });
      expect(imported.status).toBe("testable");
      expect(getEpistemicObjectTimeline(imported.id).events.some((event) => event.kind === "imported")).toBe(true);
    } finally {
      source.cleanup();
    }
  });

  it("builds heuristic ablation view from MethodRun methods", () => {
    const handle = setupTestDb();
    try {
      const run = persistMethodRun({
        projectId: handle.projectId,
        methods: ["structural_gap_scan", "breakthrough_lens", "adversarial_pack"],
        inputs: { prompt: "ablate" },
        outputs: {
          survivingClaims: ["Claim needs adversarial"],
          hypothesisCount: 1
        },
        passageIds: [],
        insightReportId: null
      });
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Ablation Claim",
        thesisText: "Primary thesis from creative pack",
        methodRunId: run.id,
        falsifiers: ["Falsify with held-out"],
        rung: "V1"
      });
      const ablation = getEpistemicObjectAblation(eo.id);
      expect(ablation.methods.map((method) => method.id)).toEqual([
        "structural_gap_scan",
        "breakthrough_lens",
        "adversarial_pack"
      ]);
      expect(ablation.note).toMatch(/heuristic/i);
      const thesisRow = ablation.claims.find((claim) => claim.text.includes("Primary thesis"));
      expect(thesisRow?.survivesIfRemoved.breakthrough_lens).toBe(false);
      expect(thesisRow?.survivesIfRemoved.adversarial_pack).toBe(true);
    } finally {
      handle.cleanup();
    }
  });
});

describe("epistemic object policy boundary", () => {
  const evaluationAt = "2030-01-01T00:00:00.000Z";

  function receiptBase(eo: { id: string; claimVersionId: string }, id: string, origin: "external" | "machine" | "owner" = "external") {
    return {
      id,
      claim: { claimId: eo.id, versionId: eo.claimVersionId },
      provenance: { origin, locator: `ledger://${id}` }
    };
  }

  it("permits the V4 → V3 → V2 → V1 → V0 path only with the rung-specific exact-version receipts", () => {
    const handle = setupTestDb();
    try {
      let eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Policy chain",
        thesisText: "A claim whose verification history must be explicit",
        status: "speculative"
      });

      const v3 = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "rung",
        rung: "V3",
        evaluationAt,
        receipts: [{
          ...receiptBase(eo, "owner-1", "owner"),
          kind: "owner_adjudication",
          ownerId: "owner-a",
          taskClass: "owner_adjudication",
          decisionKind: "outcome",
          outcome: "accepted"
        }]
      });
      expect(v3).toMatchObject({ accepted: true, verificationDebt: [] });
      eo = v3.object;

      const v2 = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "rung",
        rung: "V2",
        evaluationAt,
        receipts: [{
          ...receiptBase(eo, "forecast-1"),
          kind: "forecast_shadow",
          resolverUri: "https://resolver.example/outcome",
          resolvesAt: "2030-06-01T00:00:00.000Z",
          probability: 0.7
        }]
      });
      expect(v2.accepted).toBe(true);
      eo = v2.object;

      const v1 = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "rung",
        rung: "V1",
        evaluationAt,
        receipts: [
          { ...receiptBase(eo, "evidence-1"), kind: "evidence_link", evidenceIds: ["passage-1"] },
          {
            ...receiptBase(eo, "method-1"),
            kind: "falsifier_method",
            falsifier: "A preregistered replication does not reproduce the effect",
            methodId: "replication-v1"
          }
        ]
      });
      expect(v1.accepted).toBe(true);
      eo = v1.object;

      const v0 = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "rung",
        rung: "V0",
        evaluationAt,
        receipts: [{
          ...receiptBase(eo, "machine-1", "machine"),
          kind: "machine_verification",
          verifierId: "proof-checker",
          verificationDigest: "sha256:verified",
          outcome: "passed"
        }]
      });
      expect(v0).toMatchObject({ accepted: true, verificationDebt: [] });
      expect(v0.object.rung).toBe("V0");

      const transitions = getEpistemicObjectTimeline(eo.id).events.filter((event) => event.kind === "transition");
      expect(transitions).toHaveLength(4);
      expect(transitions.every((event) => Array.isArray((event.payload.policy as { receipts?: unknown[] } | undefined)?.receipts))).toBe(true);
    } finally {
      handle.cleanup();
    }
  });

  it("fails closed on a V0 receipt bound to another thesis version and durably records verification debt", () => {
    const handle = setupTestDb();
    try {
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Version binding",
        thesisText: "Only an exact version can be machine verified",
        methodRunId: persistMethodRun({
          projectId: handle.projectId, methods: ["test"], inputs: {}, outputs: {}, passageIds: [], insightReportId: null
        }).id,
        falsifiers: ["A counterexample exists"],
        rung: "V1"
      });
      const refusal = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "rung",
        rung: "V0",
        evaluationAt,
        receipts: [{
          ...receiptBase({ ...eo, claimVersionId: "sha256:stale" }, "machine-stale", "machine"),
          kind: "machine_verification",
          verifierId: "proof-checker",
          verificationDigest: "sha256:verified",
          outcome: "passed"
        }]
      });
      expect(refusal).toMatchObject({ accepted: false, verificationDebt: ["v0_requires_exact_machine_verification"] });
      expect(getEpistemicObject(eo.id).rung).toBe("V1");
      const event = getEpistemicObjectTimeline(eo.id).events.find((item) => item.kind === "transition_refused");
      expect(event).toMatchObject({ kind: "transition_refused" });
      expect(event?.payload.policy).toMatchObject({
        verificationDebt: ["v0_requires_exact_machine_verification"],
        receipts: [expect.objectContaining({ id: "machine-stale" })]
      });
    } finally {
      handle.cleanup();
    }
  });

  it("permits a refutation with negative-result provenance and retains it in the event ledger", () => {
    const handle = setupTestDb();
    try {
      const eo = createEpistemicObject({
        projectId: handle.projectId,
        title: "Refutable claim",
        thesisText: "A negative result must not be erased by refutation",
        methodRunId: persistMethodRun({
          projectId: handle.projectId, methods: ["test"], inputs: {}, outputs: {}, passageIds: [], insightReportId: null
        }).id,
        falsifiers: ["A replication fails"],
        rung: "V1"
      });
      const result = proposeEpistemicTransition(eo.id, {
        projectId: handle.projectId,
        kind: "status",
        status: "refuted",
        evaluationAt,
        receipts: [{
          ...receiptBase(eo, "negative-1"),
          kind: "negative_result",
          observedAt: "2029-12-01T00:00:00.000Z",
          result: "The registered replication did not reproduce the effect"
        }]
      });
      expect(result).toMatchObject({ accepted: true, object: { status: "refuted" }, verificationDebt: [] });
      const event = getEpistemicObjectTimeline(eo.id).events.find((item) => item.kind === "transition");
      expect(event?.payload.policy).toMatchObject({
        retainedNegativeResults: [expect.objectContaining({ receiptId: "negative-1" })]
      });
    } finally {
      handle.cleanup();
    }
  });
});

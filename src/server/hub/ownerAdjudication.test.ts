import Database from "better-sqlite3";
import { beforeEach, describe, expect, it } from "vitest";
import { SCHEMA_SQL } from "../db/schema";
import { claimVersionId } from "./epistemicObjects";
import { decideEpistemicTransition } from "./epistemicPolicy";
import {
  OwnerAdjudicationLedger,
  type CreateOwnerAdjudicationInput,
  type ResolveOwnerAdjudicationInput
} from "./ownerAdjudication";

const CREATED_AT = "2030-01-01T00:00:00.000Z";
const THESIS = "The intervention reduces mortality in the defined study population.";
const VERSION = claimVersionId(THESIS);

function seed(db: Database.Database) {
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA_SQL);
  db.prepare("insert into workspaces (id, name, created_at, updated_at) values (?, ?, ?, ?)")
    .run("ws-1", "Workspace", CREATED_AT, CREATED_AT);
  db.prepare("insert into projects (id, workspace_id, name, created_at, updated_at) values (?, ?, ?, ?, ?)")
    .run("project-1", "ws-1", "Project", CREATED_AT, CREATED_AT);
  db.prepare(`
    insert into epistemic_objects
      (id, project_id, title, thesis_text, rung, status, falsifiers_json, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("claim-1", "project-1", "Claim", THESIS, "V4", "speculative", "[]", CREATED_AT, CREATED_AT);
}

function validCreate(overrides: Partial<CreateOwnerAdjudicationInput> = {}): CreateOwnerAdjudicationInput {
  return {
    projectId: "project-1",
    claimId: "claim-1",
    claimVersionId: VERSION,
    assignedOwnerId: "human-owner-1",
    prompt: "Adjudicate whether the claimed mortality reduction holds under the defined evidence standard.",
    assignmentProvenanceLocator: "urn:scholar:assignment:owner-1",
    ...overrides
  };
}

function validResolve(overrides: Partial<ResolveOwnerAdjudicationInput> = {}): ResolveOwnerAdjudicationInput {
  return {
    projectId: "project-1",
    taskId: "owner-task-1",
    actorOwnerId: "human-owner-1",
    outcome: "accepted",
    evidence: [{
      locator: "https://registry.example/review/42",
      description: "Owner-reviewed registry result",
      digest: "sha256:review42"
    }],
    provenanceLocator: "urn:scholar:owner-outcome:42",
    ...overrides
  };
}

describe("OwnerAdjudicationLedger", () => {
  let db: Database.Database;
  let now: string;
  let ledger: OwnerAdjudicationLedger;

  beforeEach(() => {
    db = new Database(":memory:");
    seed(db);
    now = CREATED_AT;
    ledger = new OwnerAdjudicationLedger({
      db,
      now: () => now,
      idFactory: () => "owner-task-1",
      humanOwnerIdentityAuthority: {
        assertHumanOwner(ownerId) {
          if (!ownerId.startsWith("human-")) throw new Error("identity authority rejected non-human owner");
        }
      }
    });
  });

  it("binds a task to the exact project, claim, current content version, and human owner", () => {
    const task = ledger.create(validCreate());
    expect(task).toMatchObject({
      id: "owner-task-1", projectId: "project-1", claimId: "claim-1",
      claimVersionId: VERSION, assignedOwnerId: "human-owner-1", status: "open",
      createdAt: CREATED_AT, assignedAt: CREATED_AT
    });
    expect(ledger.history(task.id).map((event) => event.kind)).toEqual(["created", "assigned"]);
    expect(() => ledger.toReceipt(task.id)).toThrow(/valid terminal/i);
    expect(() => ledger.create(validCreate({ claimVersionId: "sha256:stale" }))).toThrow(/current thesis/i);
    expect(() => ledger.create(validCreate({ projectId: "wrong-project" }))).toThrow(/exact project/i);
  });

  it("requires trusted human-owner identity and the exact persisted assignee, never a self-asserted AI", () => {
    expect(() => ledger.create(validCreate({ assignedOwnerId: "ai-agent-1" }))).toThrow(/identity authority/i);
    ledger.create(validCreate());
    expect(() => ledger.resolve(validResolve({ actorOwnerId: "ai-agent-1" }))).toThrow(/identity authority/i);
    expect(() => ledger.resolve(validResolve({ actorOwnerId: "human-owner-2" }))).toThrow(/explicitly assigned/i);
  });

  it("emits a policy-compatible outcome receipt only from a terminal adjudication", () => {
    ledger.create(validCreate());
    now = "2030-01-02T00:00:00.000Z";
    ledger.resolve(validResolve());

    expect(ledger.toReceipt("owner-task-1")).toEqual({
      kind: "owner_adjudication",
      id: "owner-task-1",
      taskId: "owner-task-1",
      claim: { claimId: "claim-1", versionId: VERSION },
      provenance: { origin: "owner", locator: "urn:scholar:owner-outcome:42" },
      ownerId: "human-owner-1",
      taskClass: "owner_adjudication",
      decisionKind: "outcome",
      outcome: "accepted",
      adjudicationOutcome: "accepted",
      evidence: [{
        locator: "https://registry.example/review/42",
        description: "Owner-reviewed registry result",
        digest: "sha256:review42"
      }],
      resolvedAt: now
    });
    expect(decideEpistemicTransition({
      current: { claim: { claimId: "claim-1", versionId: VERSION }, rung: "V4", status: "speculative" },
      proposal: {
        claim: { claimId: "claim-1", versionId: VERSION }, rung: "V3", status: "testable",
        receipts: [ledger.toReceipt("owner-task-1")]
      },
      evaluationAt: now
    })).toMatchObject({ accepted: true, verificationDebt: [] });
    expect(ledger.history("owner-task-1").map((event) => event.kind)).toEqual(["created", "assigned", "terminal"]);
  });

  it("retains inconclusive outcomes with evidence rather than laundering them into a V3 receipt", () => {
    ledger.create(validCreate());
    const terminal = ledger.resolve(validResolve({ outcome: "inconclusive" }));

    expect(terminal.terminal).toMatchObject({ outcome: "inconclusive", evidence: validResolve().evidence });
    expect(() => ledger.toReceipt(terminal.id)).toThrow(/inconclusive.*cannot support/i);
  });

  it("allows terminal idempotency only for the exact same terminal event", () => {
    ledger.create(validCreate());
    const first = ledger.resolve(validResolve());
    const second = ledger.resolve(validResolve());
    expect(second).toEqual(first);
    expect(ledger.history(first.id)).toHaveLength(3);
    expect(() => ledger.resolve(validResolve({ outcome: "rejected" }))).toThrow(/already terminal/i);
    expect(() => ledger.resolve(validResolve({
      evidence: [{ locator: "https://registry.example/review/other", description: "Different evidence" }]
    }))).toThrow(/already terminal/i);
  });

  it("fails closed after claim supersession both before terminal resolution and before receipt issuance", () => {
    ledger.create(validCreate());
    db.prepare("update epistemic_objects set thesis_text = ?, updated_at = ? where id = ?")
      .run("A superseding thesis rejects the mortality claim.", "2030-01-02T00:00:00.000Z", "claim-1");
    expect(() => ledger.resolve(validResolve())).toThrow(/exact current claim version/i);
    expect(() => ledger.toReceipt("owner-task-1")).toThrow(/exact current claim version/i);

    db.prepare("update epistemic_objects set thesis_text = ?, updated_at = ? where id = ?")
      .run(THESIS, "2030-01-03T00:00:00.000Z", "claim-1");
    ledger.resolve(validResolve());
    db.prepare("update epistemic_objects set thesis_text = ? where id = ?")
      .run("A second superseding thesis rejects the mortality claim.", "claim-1");
    expect(() => ledger.toReceipt("owner-task-1")).toThrow(/exact current claim version/i);
  });

  it("rejects malformed evidence and provenance locators", () => {
    ledger.create(validCreate());
    expect(() => ledger.resolve(validResolve({ evidence: [] }))).toThrow(/evidence locator/i);
    expect(() => ledger.resolve(validResolve({ provenanceLocator: "javascript:alert(1)" }))).toThrow(/durable HTTPS or URN/i);
    expect(() => ledger.resolve(validResolve({ outcome: "preference" as "accepted" }))).toThrow(/accepted, rejected, or inconclusive/i);
  });

  it("protects task identity, lifecycle fields, and audit events against direct mutation", () => {
    ledger.create(validCreate());
    expect(() => db.prepare("update owner_adjudication_tasks set assigned_owner_id = ? where id = ?")
      .run("human-owner-2", "owner-task-1")).toThrow(/identity is immutable/i);
    expect(() => db.prepare("update owner_adjudication_tasks set status = 'terminal' where id = ?")
      .run("owner-task-1")).toThrow(/invalid owner adjudication lifecycle/i);
    expect(() => db.prepare(`
      insert into owner_adjudication_tasks (
        id, project_id, epistemic_object_id, claim_version_id, assigned_owner_id, prompt,
        assignment_provenance_locator, status, created_at, assigned_at
      ) values (?, ?, ?, ?, ?, ?, ?, 'terminal', ?, ?)
    `).run("forged-terminal", "project-1", "claim-1", VERSION, "human-owner-1", "Forged terminal state must be rejected.",
      "urn:scholar:assignment:forged", CREATED_AT, CREATED_AT)).toThrow(/must begin open/i);
    expect(() => db.prepare("update owner_adjudication_events set payload_json = '{}' where owner_adjudication_task_id = ?")
      .run("owner-task-1")).toThrow(/append-only/i);
    expect(() => db.prepare("delete from owner_adjudication_events where owner_adjudication_task_id = ?")
      .run("owner-task-1")).toThrow(/append-only/i);
  });
});

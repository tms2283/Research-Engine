import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { createProject } from "./projects";
import { createResearchLine } from "./researchLines";
import { castRoomVote, getProjectRoom, getRoomTurn, listRoomTurns, postRoomTurn } from "./projectRoom";

describe("project room", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("opens one room with the project and reuses it", () => {
    const project = createProject({ name: "Field audit" });
    const first = getProjectRoom(project.id);
    const second = getProjectRoom(project.id);
    const count = handle.db.prepare("select count(*) as n from project_rooms where project_id = ?").get(project.id) as { n: number };
    expect(first.createdAt).toBe(second.createdAt);
    expect(count.n).toBe(1);
    expect(first.turnCount).toBe(0);
  });

  it("opens a room for a project that was inserted before the room existed", () => {
    const room = getProjectRoom(handle.projectId);
    expect(room.projectId).toBe(handle.projectId);
    expect(room.turnCount).toBe(0);
  });

  it("stores a turn past the 4000-character node cap and shows a repeated claim", () => {
    const body = "x".repeat(4001);
    const first = postRoomTurn({
      projectId: handle.projectId,
      author: "grok",
      question: "Does the local hash probe belong before the paper re-code?",
      method: "steel_man",
      claim: "The one-day hash probe is a different test from the two-week scope map.",
      body
    });
    expect(first.created).toBe(true);
    expect(first.priorResults).toEqual([]);
    expect(getRoomTurn(handle.projectId, first.turn.id).body).toBe(body);

    const repeat = postRoomTurn({
      projectId: handle.projectId,
      author: "claude",
      question: "Same claim, later day",
      method: "red_team",
      claim: "  The one-day hash probe is a different test from the two-week scope map.  "
    });
    expect(repeat.priorResults.map((turn) => turn.id)).toEqual([first.turn.id]);
    expect(repeat.priorResults[0]?.author).toBe("grok");
    expect(repeat.priorResults[0]?.method).toBe("steel_man");
  });

  it("lets a second harness answer under its own name, and a third party see the replacement", () => {
    const claim = postRoomTurn({
      projectId: handle.projectId,
      author: "grok",
      question: "Which plan governs the portfolio?",
      method: "evidence_check",
      claim: "MasterPlan_2026 governs, with the August pivot as the research spec.",
      clientOpId: "op-claim-1"
    });
    const retry = postRoomTurn({
      projectId: handle.projectId,
      author: "grok",
      question: "ignored on retry",
      method: "ignored",
      claim: "ignored",
      clientOpId: "op-claim-1"
    });
    expect(retry.created).toBe(false);
    expect(retry.turn.id).toBe(claim.turn.id);

    const waiting = listRoomTurns({ projectId: handle.projectId, unansweredFor: "claude" });
    expect(waiting.turns.map((turn) => turn.id)).toEqual([claim.turn.id]);

    const fault = postRoomTurn({
      projectId: handle.projectId,
      author: "claude",
      question: "Which sentence in section 6 is already stale?",
      method: "red_team",
      claim: "Section 6.2 still says Season 1 is uncommitted.",
      relation: "fault",
      targetTurnId: claim.turn.id
    });
    expect(fault.turn.author).toBe("claude");
    expect(getRoomTurn(handle.projectId, fault.turn.id).answered).toEqual({
      turnId: claim.turn.id,
      relation: "fault"
    });
    expect(listRoomTurns({ projectId: handle.projectId, unansweredFor: "claude" }).turns).toEqual([]);

    const replacement = postRoomTurn({
      projectId: handle.projectId,
      author: "grok-cursor",
      question: "What should replace the stale season sentence?",
      method: "reproduction",
      claim: "Season 1 is committed at d285d79. The API hour exists. The browser hour does not.",
      relation: "supersedes",
      targetTurnId: claim.turn.id
    });

    const seen = getRoomTurn(handle.projectId, claim.turn.id);
    expect(seen.author).toBe("grok");
    expect(seen.method).toBe("evidence_check");
    expect(seen.counts).toBe(false);
    expect(seen.replacedBy).toEqual([
      {
        id: replacement.turn.id,
        author: "grok-cursor",
        method: "reproduction",
        claim: "Season 1 is committed at d285d79. The API hour exists. The browser hour does not."
      }
    ]);
    expect(getRoomTurn(handle.projectId, replacement.turn.id).counts).toBe(true);

    const voted = castRoomVote({
      projectId: handle.projectId,
      turnId: replacement.turn.id,
      author: "grok",
      value: -1
    });
    expect(voted.votes).toEqual({ up: 0, down: 1 });
    expect(voted.counts).toBe(true);

    const reproduced = postRoomTurn({
      projectId: handle.projectId,
      author: "claude",
      question: "Does the same git log show the commit?",
      method: "reproduction",
      claim: "git log shows d285d79.",
      relation: "reproduce",
      targetTurnId: replacement.turn.id
    });
    expect(getRoomTurn(handle.projectId, reproduced.turn.id).answered?.relation).toBe("reproduce");

    const confirmed = postRoomTurn({
      projectId: handle.projectId,
      author: "grok",
      question: "Does the hour file itself say the browser was closed?",
      method: "evidence_check",
      claim: "HOUR_WALK.md says the browser was not opened.",
      relation: "confirmation",
      targetTurnId: replacement.turn.id
    });
    expect(getRoomTurn(handle.projectId, confirmed.turn.id).answered?.relation).toBe("confirmation");
    expect(getRoomTurn(handle.projectId, replacement.turn.id).counts).toBe(true);
  });

  it("refuses a link into another project", () => {
    const other = createProject({ name: "Other" });
    const turn = postRoomTurn({
      projectId: handle.projectId,
      author: "grok",
      question: "Stay in this room",
      method: "scope",
      claim: "A turn cannot answer a different project."
    });
    expect(() => postRoomTurn({
      projectId: other.id,
      author: "claude",
      question: "Cross the room",
      method: "red_team",
      claim: "This should fail.",
      relation: "fault",
      targetTurnId: turn.turn.id
    })).toThrow(/another project/);
  });

  it("keeps the same claim on two research lines from counting as one result", () => {
    const topic = createResearchLine({ projectId: handle.projectId, title: "Hash probe", goal: "One test" });
    const otherTopic = createResearchLine({ projectId: handle.projectId, title: "Scope map", goal: "Another test" });
    const claim = "The one-day hash probe is a different test from the two-week scope map.";
    const first = postRoomTurn({
      projectId: handle.projectId,
      lineId: topic.line.id,
      author: "grok",
      question: "Does this claim belong on the hash-probe line?",
      method: "evidence_check",
      claim
    });
    const second = postRoomTurn({
      projectId: handle.projectId,
      lineId: otherTopic.line.id,
      author: "claude",
      question: "Same words, other topic",
      method: "red_team",
      claim
    });
    expect(first.turn.lineId).toBe(topic.line.id);
    expect(second.priorResults).toEqual([]);
    expect(listRoomTurns({
      projectId: handle.projectId,
      lineId: topic.line.id,
      unansweredFor: "claude"
    }).turns.map((turn) => turn.id)).toEqual([first.turn.id]);
    expect(listRoomTurns({
      projectId: handle.projectId,
      lineId: otherTopic.line.id,
      unansweredFor: "grok"
    }).turns.map((turn) => turn.id)).toEqual([second.turn.id]);

    expect(() => postRoomTurn({
      projectId: handle.projectId,
      lineId: otherTopic.line.id,
      author: "claude",
      question: "Answer the other topic",
      method: "red_team",
      claim: "This link should fail.",
      relation: "fault",
      targetTurnId: first.turn.id
    })).toThrow(/another line/);

    const elsewhere = createProject({ name: "Elsewhere" });
    const foreign = createResearchLine({ projectId: elsewhere.id, title: "Foreign", goal: "no" });
    expect(() => postRoomTurn({
      projectId: handle.projectId,
      lineId: foreign.line.id,
      author: "grok",
      question: "Use a line from another project",
      method: "scope",
      claim: "This line is not here."
    })).toThrow(/another project/);
  });
});

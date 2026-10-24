import path from "node:path";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { setupTestDb, type TestDbHandle } from "../db/test-harness";
import { createResearchLine } from "./researchLines";
import { listRoomTurns } from "./projectRoom";
import { askSubscription, subscriptionChildEnv, subscriptionCommand, type SubscriptionRunner } from "./subscriptionAsk";

describe("subscription ask", () => {
  let handle: TestDbHandle;

  beforeEach(() => {
    handle = setupTestDb();
  });

  afterEach(() => {
    handle.cleanup();
  });

  it("builds a tools-off command for each seat and strips API-key env", () => {
    const workDir = path.join("C:\\temp", "scholar-voice");
    const grok = subscriptionCommand("grok", "Reply with pong", workDir);
    expect(grok.command.endsWith("grok.exe")).toBe(true);
    expect(grok.args).toContain("--permission-mode");
    expect(grok.args).toContain("plan");
    expect(grok.args).toContain(path.join(workDir, "leader.sock"));
    expect(grok.args.join(" ")).not.toMatch(/bypassPermissions|always-approve|API_KEY/);

    const claude = subscriptionCommand("claude", "Reply with pong", workDir);
    expect(claude.command.endsWith("claude.exe")).toBe(true);
    expect(claude.args).toEqual(expect.arrayContaining(["--tools", "", "--permission-mode", "plan"]));
    expect(claude.args.join(" ")).not.toMatch(/--bare|dangerously-skip-permissions/);

    const cursor = subscriptionCommand("cursor", "Reply with pong", workDir);
    expect(cursor.command).toBe("powershell.exe");
    expect(cursor.args.join(" ")).toContain("cursor-agent.ps1");
    expect(cursor.args).toEqual(expect.arrayContaining(["--mode", "ask", "--trust", "--workspace", workDir]));
    expect(`${cursor.command} ${cursor.args.join(" ")}`.toLowerCase()).not.toContain(".grok");
    expect(cursor.args.join(" ")).not.toMatch(/--force|--yolo|--api-key/);

    const env = subscriptionChildEnv({
      PATH: "C:\\Windows",
      ANTHROPIC_API_KEY: "sk-ant",
      CURSOR_API_KEY: "cursor",
      XAI_API_KEY: "xai",
      OPENAI_API_KEY: "openai",
      GEMINI_API_KEY: "gemini",
      GOOGLE_API_KEY: "google"
    });
    expect(env.PATH).toBe("C:\\Windows");
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.CURSOR_API_KEY).toBeUndefined();
    expect(env.XAI_API_KEY).toBeUndefined();
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.GOOGLE_API_KEY).toBeUndefined();
  });

  it("posts the question and the voice reply on the research line without opening provider egress", async () => {
    const line = createResearchLine({ projectId: handle.projectId, title: "CLI desk", goal: "One ping" });
    const runner: SubscriptionRunner = async () => ({ ok: true, text: "pong", leftMachine: true });
    const result = await askSubscription({
      projectId: handle.projectId,
      lineId: line.line.id,
      author: "tim",
      voice: "grok",
      question: "Reply with the single word pong.",
      approved: true,
      clientOpId: "ask-pong-1"
    }, runner);

    expect(result.reply.author).toBe("grok");
    expect(result.reply.method).toBe("subscription_cli");
    expect(result.reply.body).toBe("pong");
    expect(result.question.lineId).toBe(line.line.id);
    expect(listRoomTurns({
      projectId: handle.projectId,
      lineId: line.line.id,
      unansweredFor: "grok"
    }).turns).toEqual([]);
    expect(listRoomTurns({
      projectId: handle.projectId,
      lineId: line.line.id,
      unansweredFor: "claude"
    }).turns.map((turn) => turn.id)).toContain(result.question.id);

    const egress = handle.db.prepare(
      "select provider_id, destination_host, decision from egress_decisions where project_id = ?"
    ).get(handle.projectId) as { provider_id: string; destination_host: string; decision: string };
    expect(egress).toEqual({ provider_id: "subscription:grok", destination_host: "api.x.ai", decision: "allow" });
    const mode = handle.db.prepare("select egress_mode from projects where id = ?").get(handle.projectId) as { egress_mode: string };
    expect(mode.egress_mode).toBe("local_only");

    let calls = 0;
    const again = await askSubscription({
      projectId: handle.projectId,
      lineId: line.line.id,
      voice: "grok",
      question: "Reply with the single word pong.",
      approved: true,
      clientOpId: "ask-pong-1"
    }, async () => {
      calls += 1;
      return { ok: true, text: "pong", leftMachine: true };
    });
    expect(calls).toBe(0);
    expect(again.reused).toBe(true);
    expect(again.reply.id).toBe(result.reply.id);
  });

  it("records a logged-out voice as a failed turn and does not call the runner for a foreign line", async () => {
    const line = createResearchLine({ projectId: handle.projectId, title: "CLI desk", goal: "One ping" });
    const failed = await askSubscription({
      projectId: handle.projectId,
      lineId: line.line.id,
      voice: "claude",
      question: "Reply with pong.",
      approved: true
    }, async () => ({ ok: false, text: "OAuth session expired", leftMachine: true }));
    expect(failed.reply.author).toBe("scholar");
    expect(failed.reply.method).toBe("voice_error");
    expect(failed.reply.body).toContain("OAuth session expired");
    expect(listRoomTurns({
      projectId: handle.projectId,
      lineId: line.line.id,
      unansweredFor: "claude"
    }).turns.map((turn) => turn.id)).toContain(failed.question.id);

    const denied = handle.db.prepare(
      "select decision from egress_decisions where project_id = ? and provider_id = ?"
    ).get(handle.projectId, "subscription:claude") as { decision: string };
    expect(denied.decision).toBe("allow");

    let calls = 0;
    await expect(askSubscription({
      projectId: handle.projectId,
      lineId: "rline_missing",
      voice: "cursor",
      question: "Should not run.",
      approved: true
    }, async () => {
      calls += 1;
      return { ok: true, text: "no", leftMachine: true };
    })).rejects.toThrow(/Research line not found/);
    expect(calls).toBe(0);
    expect(handle.db.prepare("select count(*) as n from egress_decisions where provider_id = 'subscription:cursor'").get()).toEqual({ n: 0 });
  });

  it("refuses a call that is not an explicit approval", async () => {
    const line = createResearchLine({ projectId: handle.projectId, title: "CLI desk", goal: "One ping" });
    await expect(askSubscription({
      projectId: handle.projectId,
      lineId: line.line.id,
      voice: "grok",
      question: "Reply with pong.",
      approved: false
    }, async () => ({ ok: true, text: "pong", leftMachine: true }))).rejects.toThrow();
    expect(handle.db.prepare("select count(*) as n from room_turns").get()).toEqual({ n: 0 });
  });
});

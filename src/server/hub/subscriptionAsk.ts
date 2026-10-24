import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { askSubscriptionSchema, subscriptionVoiceSchema } from "../../shared/contracts";
import { getDb } from "../db/index";
import { recordEgressDecision } from "./egress";
import { getRoomTurn, postRoomTurn } from "./projectRoom";

const GROK_BIN = "C:\\Users\\tmsch\\.grok\\bin\\grok.exe";
const CLAUDE_BIN = "C:\\Users\\tmsch\\.local\\bin\\claude.exe";
const CURSOR_PS1 = "C:\\Users\\tmsch\\AppData\\Local\\cursor-agent\\cursor-agent.ps1";
const TEXT_ONLY = "Reply in plain text. Do not use tools, do not change files, and do not browse.";
const SECRET_ENV = ["ANTHROPIC_API_KEY", "CURSOR_API_KEY", "XAI_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"];
const RUN_TIMEOUT_MS = 90_000;
const MAX_STDOUT_BYTES = 100_000;

export const SUBSCRIPTION_HOSTS = {
  grok: "api.x.ai",
  claude: "api.anthropic.com",
  cursor: "api2.cursor.sh"
} as const;

export type SubscriptionVoice = "grok" | "claude" | "cursor";

export interface SubscriptionRunResult {
  ok: boolean;
  text: string;
  leftMachine: boolean;
}

export type SubscriptionRunner = (input: {
  voice: SubscriptionVoice;
  question: string;
}) => Promise<SubscriptionRunResult>;

export function subscriptionChildEnv(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env = { ...source };
  for (const key of SECRET_ENV) delete env[key];
  return env;
}

function plainPrompt(question: string): string {
  const trimmed = question.trim();
  return trimmed.startsWith("-") ? `Question: ${trimmed}` : trimmed;
}

/** Argv for one tools-off subscription call. The Cursor entry is the official launcher, never Grok's agent.exe. */
export function subscriptionCommand(voice: SubscriptionVoice, question: string, workDir: string): { command: string; args: string[] } {
  const prompt = plainPrompt(question);
  if (voice === "grok") {
    return {
      command: GROK_BIN,
      args: [
        "-p", prompt,
        "--output-format", "plain",
        "--permission-mode", "plan",
        "--cwd", workDir,
        "--leader-socket", path.join(workDir, "leader.sock"),
        "--max-turns", "1",
        "--no-subagents",
        "--disable-web-search",
        "--system-prompt-override", TEXT_ONLY
      ]
    };
  }
  if (voice === "claude") {
    return {
      command: CLAUDE_BIN,
      args: [
        "-p", prompt,
        "--output-format", "text",
        "--permission-mode", "plan",
        "--tools", "",
        "--append-system-prompt", TEXT_ONLY
      ]
    };
  }
  // Ask mode stays read-only. --trust only skips the prompt for the empty temp directory.
  // --force and --yolo are not passed.
  return {
    command: "powershell.exe",
    args: [
      "-NoProfile",
      "-ExecutionPolicy", "Bypass",
      "-File", CURSOR_PS1,
      "-p",
      "--output-format", "text",
      "--mode", "ask",
      "--trust",
      "--workspace", workDir,
      prompt
    ]
  };
}

function runCaptured(command: string, args: string[], cwd: string): Promise<SubscriptionRunResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: subscriptionChildEnv(process.env),
      shell: false,
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    let stdoutBytes = 0;
    let settled = false;

    const finish = (result: SubscriptionRunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      child.kill();
      finish({ ok: false, text: "The subscription CLI timed out.", leftMachine: true });
    }, RUN_TIMEOUT_MS);

    child.stdout?.on("data", (chunk: Buffer | string) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      stdoutBytes += Buffer.byteLength(text, "utf8");
      if (stdoutBytes > MAX_STDOUT_BYTES) {
        stderr += "\nstdout_limit_exceeded";
        child.kill();
        return;
      }
      stdout += text;
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    });
    child.on("error", (error) => {
      finish({ ok: false, text: error.message, leftMachine: false });
    });
    child.on("close", (code) => {
      const text = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n").slice(0, MAX_STDOUT_BYTES);
      finish({
        ok: code === 0 && stdout.trim().length > 0,
        text: text || "The voice returned no text.",
        leftMachine: true
      });
    });
  });
}

export const defaultSubscriptionRunner: SubscriptionRunner = async ({ voice, question }) => {
  const built = subscriptionCommand(voice, question, tmpdir());
  const executable = voice === "cursor" ? CURSOR_PS1 : built.command;
  if (!existsSync(executable)) {
    return { ok: false, text: `Subscription CLI is not installed at ${executable}`, leftMachine: false };
  }
  const workDir = await mkdtemp(path.join(tmpdir(), "scholar-voice-"));
  try {
    const command = subscriptionCommand(voice, question, workDir);
    return await runCaptured(command.command, command.args, workDir);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
};

export async function askSubscription(input: unknown, runner: SubscriptionRunner = defaultSubscriptionRunner) {
  const parsed = askSubscriptionSchema.parse(input);
  subscriptionVoiceSchema.parse(parsed.voice);
  const questionText = parsed.question.trim();
  const questionField = questionText.slice(0, 2000);
  const asked = postRoomTurn({
    projectId: parsed.projectId,
    lineId: parsed.lineId,
    author: parsed.author,
    question: questionField,
    method: "question",
    claim: questionField,
    body: questionText,
    clientOpId: parsed.clientOpId
  });

  if (!asked.created && parsed.clientOpId) {
    const existing = getDb().prepare(
      "select id from room_turns where project_id = ? and client_op_id = ?"
    ).get(parsed.projectId, `${parsed.clientOpId}:reply`) as { id: string } | undefined;
    if (existing) {
      const detail = getRoomTurn(parsed.projectId, existing.id);
      return {
        voice: parsed.voice,
        lineId: parsed.lineId,
        leftMachine: false,
        reused: true,
        question: asked.turn,
        reply: detail
      };
    }
  }

  let result: SubscriptionRunResult;
  try {
    result = await runner({ voice: parsed.voice, question: questionText });
  } catch (error) {
    result = {
      ok: false,
      text: error instanceof Error ? error.message : String(error),
      leftMachine: false
    };
  }

  recordEgressDecision(
    parsed.projectId,
    `subscription:${parsed.voice}`,
    SUBSCRIPTION_HOSTS[parsed.voice],
    Buffer.byteLength(questionText, "utf8"),
    result.leftMachine ? "allow" : "deny"
  );

  const replyText = (result.text || "").trim().slice(0, 100_000) || "The voice returned no text.";
  const failed = !result.ok || !(result.text || "").trim();
  const reply = postRoomTurn({
    projectId: parsed.projectId,
    lineId: parsed.lineId,
    author: failed ? "scholar" : parsed.voice,
    question: questionField,
    method: failed ? "voice_error" : "subscription_cli",
    claim: replyText.slice(0, 2000),
    body: replyText,
    relation: "reply",
    targetTurnId: asked.turn.id,
    clientOpId: parsed.clientOpId ? `${parsed.clientOpId}:reply` : undefined
  });

  return {
    voice: parsed.voice,
    lineId: parsed.lineId,
    leftMachine: result.leftMachine,
    reused: false,
    question: asked.turn,
    reply: { ...reply.turn, body: replyText }
  };
}

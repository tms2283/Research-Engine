import { spawn } from "node:child_process";
import {
  DiscoveryResult,
  LocateAuthorizedScope,
  LocateResponse,
  LocatorProviderClass,
  LocatorQueryVariant
} from "../../../shared/types";
import { providerEnv } from "../../config";
import { isProviderCapabilityEnabled } from "../providers";

type ToolId = "spiderfoot" | "crawl4ai" | "theharvester" | "sherlock" | "reconng" | "pastepwn" | "torbot" | "crypto_tracer";

export interface ExternalToolAdapterContext {
  projectId: string;
  maxResults: number;
  authorizedScope?: LocateAuthorizedScope;
}

export interface ExternalToolAdapterClassRun {
  providerClass: LocatorProviderClass;
  attempted: boolean;
  reason?: string;
  diagnostics: Array<LocateResponse["diagnostics"]["external"] | undefined>;
  variantResults: Array<{
    variant: LocatorQueryVariant;
    result: DiscoveryResult;
  }>;
}

interface ToolCommandConfig {
  id: ToolId;
  label: string;
  cmd: string;
  baseArgs: string[];
  providerId: string;
  capabilityId: string;
}

interface ExternalToolRunnerResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  exitCode: number | null;
}

interface ExternalToolRunner {
  run(command: string, args: string[], options: { timeoutMs: number; maxStdoutBytes: number }): Promise<ExternalToolRunnerResult>;
}

const classToolPlan: Partial<Record<LocatorProviderClass, ToolId[]>> = {
  public_host_metadata: ["spiderfoot", "reconng"],
  infrastructure_history: ["spiderfoot", "reconng", "crypto_tracer"],
  low_visibility_index: ["spiderfoot", "torbot", "sherlock"],
  archive_catalog: ["crawl4ai"],
  archive_shadow: ["crawl4ai"],
  url_observation_index: ["crawl4ai"],
  exposure_metadata: ["theharvester", "pastepwn"],
  knowledge_graph: ["sherlock"],
  public_snippet_index: ["pastepwn"],
  reputation_metadata: ["reconng"]
};

const toolConfigCatalog: Record<ToolId, Omit<ToolCommandConfig, "cmd" | "baseArgs">> = {
  spiderfoot: {
    id: "spiderfoot",
    label: "SpiderFoot External Adapter",
    providerId: "spiderfoot",
    capabilityId: "discovery.locator_external.spiderfoot.v1"
  },
  crawl4ai: {
    id: "crawl4ai",
    label: "Crawl4AI External Adapter",
    providerId: "crawl4ai",
    capabilityId: "discovery.locator_external.crawl4ai.v1"
  },
  theharvester: {
    id: "theharvester",
    label: "theHarvester External Adapter",
    providerId: "theharvester",
    capabilityId: "discovery.locator_external.theharvester.v1"
  },
  sherlock: {
    id: "sherlock",
    label: "Sherlock External Adapter",
    providerId: "sherlock",
    capabilityId: "discovery.locator_external.sherlock.v1"
  },
  reconng: {
    id: "reconng",
    label: "Recon-ng External Adapter",
    providerId: "reconng",
    capabilityId: "discovery.locator_external.reconng.v1"
  },
  pastepwn: {
    id: "pastepwn",
    label: "Pastepwn External Adapter",
    providerId: "pastepwn",
    capabilityId: "discovery.locator_external.pastepwn.v1"
  },
  torbot: {
    id: "torbot",
    label: "TorBot External Adapter",
    providerId: "torbot",
    capabilityId: "discovery.locator_external.torbot.v1"
  },
  crypto_tracer: {
    id: "crypto_tracer",
    label: "Crypto Tracer External Adapter",
    providerId: "cryptoTracer",
    capabilityId: "discovery.locator_external.crypto_tracer.v1"
  }
};

const defaultRunner: ExternalToolRunner = {
  run(command, args, options) {
    return new Promise<ExternalToolRunnerResult>((resolve) => {
      const child = spawn(command, args, {
        shell: false,
        windowsHide: true
      });
      let stdout = "";
      let stderr = "";
      let stdoutBytes = 0;
      let settled = false;
      let timedOut = false;

      const finish = (result: ExternalToolRunnerResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve(result);
      };

      const timeout = setTimeout(() => {
        timedOut = true;
        child.kill();
      }, options.timeoutMs);

      child.stdout.on("data", (chunk: Buffer | string) => {
        const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
        stdout += text;
        stdoutBytes += Buffer.byteLength(text, "utf8");
        if (stdoutBytes > options.maxStdoutBytes) {
          stderr += "\nstdout_limit_exceeded";
          child.kill();
        }
      });

      child.stderr.on("data", (chunk: Buffer | string) => {
        const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
        stderr += text;
      });

      child.on("error", (error) => {
        finish({
          ok: false,
          stdout,
          stderr: `${stderr}\n${String(error.message || error)}`.trim(),
          timedOut,
          exitCode: null
        });
      });

      child.on("close", (exitCode) => {
        finish({
          ok: !timedOut && exitCode === 0,
          stdout,
          stderr,
          timedOut,
          exitCode
        });
      });
    });
  }
};
let runner: ExternalToolRunner = defaultRunner;

export function __setExternalToolRunnerForTests(nextRunner?: ExternalToolRunner) {
  runner = nextRunner ?? defaultRunner;
}

export async function runExternalToolAdapterClass(
  providerClass: LocatorProviderClass,
  variants: LocatorQueryVariant[],
  context: ExternalToolAdapterContext
): Promise<ExternalToolAdapterClassRun | null> {
  if (!providerEnv.locatorExternalToolsEnabled) return null;
  const tool = selectedToolForClass(context.projectId, providerClass);
  if (!tool) return null;
  if (!isProviderCapabilityEnabled(context.projectId, tool.providerId, tool.capabilityId)) {
    return {
      providerClass,
      attempted: false,
      reason: "policy_disabled",
      diagnostics: [diagnosticFor(
        tool.id,
        tool.label,
        "failed",
        0,
        `${tool.label} is disabled by provider settings.`
      )],
      variantResults: []
    };
  }

  if (!tool.cmd) {
    return {
      providerClass,
      attempted: false,
      reason: `${tool.id}_command_not_configured`,
      diagnostics: [diagnosticFor(
        tool.id,
        tool.label,
        "failed",
        0,
        `${tool.id} command is not configured`
      )],
      variantResults: []
    };
  }

  if (tool.id === "theharvester") {
    const hasAuthorizedDomain = (context.authorizedScope?.domains ?? []).some((value) => value.trim().length > 0);
    if (!hasAuthorizedDomain) {
      return {
        providerClass,
        attempted: false,
        reason: "authorized_scope_required",
        diagnostics: [diagnosticFor(
          tool.id,
          tool.label,
          "failed",
          0,
          "theHarvester adapter requires at least one authorized domain."
        )],
        variantResults: []
      };
    }
  }

  const classVariants = variants.slice(0, 4);
  if (!classVariants.length) {
    return {
      providerClass,
      attempted: false,
      reason: "no_query_variants",
      diagnostics: [],
      variantResults: []
    };
  }

  const diagnostics: Array<LocateResponse["diagnostics"]["external"] | undefined> = [];
  const variantResults: ExternalToolAdapterClassRun["variantResults"] = [];

  for (const variant of classVariants) {
    const args = [
      ...tool.baseArgs,
      "--query",
      variant.query,
      "--provider-class",
      providerClass,
      "--max-results",
      String(Math.max(1, Math.min(25, context.maxResults))),
      "--format",
      "json"
    ];
    const scopeDomain = (context.authorizedScope?.domains ?? [])[0];
    if (scopeDomain) {
      args.push("--authorized-domain", scopeDomain);
    }

    const commandResult = await runner.run(tool.cmd, args, {
      timeoutMs: providerEnv.locatorExternalToolTimeoutMs,
      maxStdoutBytes: providerEnv.locatorExternalToolMaxStdoutBytes
    });

    if (!commandResult.ok) {
      diagnostics.push(diagnosticFor(
        tool.id,
        tool.label,
        "failed",
        0,
        failureReason(commandResult)
      ));
      continue;
    }

    const parsed = parseToolOutput(commandResult.stdout, context.maxResults);
    if (!parsed.length) {
      diagnostics.push(diagnosticFor(
        tool.id,
        tool.label,
        "empty",
        0
      ));
      continue;
    }

    let ordinal = 0;
    for (const record of parsed) {
      ordinal += 1;
      variantResults.push({
        variant,
        result: {
          title: record.title || fallbackTitle(record.url, tool.label),
          uri: record.url || null,
          description: record.description || "",
          content: "",
          kind: "web",
          trustLabel: "unverified_claim",
          sourceId: `external_${tool.id}`,
          sourceName: tool.label,
          dedupeKey: record.url || `${tool.id}:${variant.query.toLowerCase()}:${ordinal}`,
          score: clampScore(record.score, ordinal)
        }
      });
    }

    diagnostics.push(diagnosticFor(
      tool.id,
      tool.label,
      "succeeded",
      parsed.length
    ));
  }

  return {
    providerClass,
    attempted: true,
    diagnostics,
    variantResults: variantResults.slice(0, context.maxResults)
  };
}

function selectedToolForClass(projectId: string, providerClass: LocatorProviderClass): ToolCommandConfig | null {
  const plan = classToolPlan[providerClass];
  if (!plan?.length) return null;
  let firstCandidate: ToolCommandConfig | null = null;
  for (const toolId of plan) {
    const preset = toolConfigCatalog[toolId];
    if (!preset) continue;
    const fromEnv = resolveToolCommandFromEnv(toolId);
    const candidate: ToolCommandConfig = {
      ...preset,
      ...fromEnv
    };
    if (!firstCandidate) firstCandidate = candidate;
    if (isProviderCapabilityEnabled(projectId, candidate.providerId, candidate.capabilityId)) {
      return candidate;
    }
  }
  return firstCandidate;
}

function resolveToolCommandFromEnv(toolId: ToolId): { cmd: string; baseArgs: string[] } {
  switch (toolId) {
    case "spiderfoot":
      return { cmd: providerEnv.locatorSpiderfootCmd, baseArgs: providerEnv.locatorSpiderfootArgs };
    case "crawl4ai":
      return { cmd: providerEnv.locatorCrawl4aiCmd, baseArgs: providerEnv.locatorCrawl4aiArgs };
    case "theharvester":
      return { cmd: providerEnv.locatorTheharvesterCmd, baseArgs: providerEnv.locatorTheharvesterArgs };
    case "sherlock":
      return { cmd: providerEnv.locatorSherlockCmd, baseArgs: providerEnv.locatorSherlockArgs };
    case "reconng":
      return { cmd: providerEnv.locatorReconngCmd, baseArgs: providerEnv.locatorReconngArgs };
    case "pastepwn":
      return { cmd: providerEnv.locatorPastepwnCmd, baseArgs: providerEnv.locatorPastepwnArgs };
    case "torbot":
      return { cmd: providerEnv.locatorTorbotCmd, baseArgs: providerEnv.locatorTorbotArgs };
    default:
      return { cmd: providerEnv.locatorCryptoTracerCmd, baseArgs: providerEnv.locatorCryptoTracerArgs };
  }
}

function failureReason(result: ExternalToolRunnerResult): string {
  if (result.timedOut) return "external_tool_timeout";
  const stderr = result.stderr.trim();
  if (stderr) return `external_tool_error:${stderr.slice(0, 240)}`;
  return `external_tool_exit_${result.exitCode ?? "unknown"}`;
}

function fallbackTitle(url: string | null, sourceName: string): string {
  if (!url) return sourceName;
  try {
    const parsed = new URL(url);
    return parsed.hostname || sourceName;
  } catch {
    return sourceName;
  }
}

function clampScore(score: number | null, ordinal: number): number {
  if (typeof score === "number" && Number.isFinite(score)) {
    return Math.max(0, Math.min(1, score));
  }
  return Math.max(0.1, 0.8 - ordinal * 0.08);
}

function diagnosticFor(
  sourceId: string,
  sourceName: string,
  status: "succeeded" | "empty" | "failed",
  resultCount: number,
  error?: string
): LocateResponse["diagnostics"]["external"] {
  return {
    providerCount: 1,
    successCount: status === "succeeded" ? 1 : 0,
    failureCount: status === "failed" ? 1 : 0,
    providers: [{
      providerId: `external_${sourceId}`,
      ok: status === "succeeded" || status === "empty",
      status,
      resultCount,
      error
    }]
  };
}

interface ParsedToolRecord {
  title: string;
  url: string | null;
  description: string;
  score: number | null;
}

function parseToolOutput(stdout: string, maxResults: number): ParsedToolRecord[] {
  const text = stdout.trim();
  if (!text) return [];

  const fromJson = parseJsonOutput(text);
  if (fromJson.length) return fromJson.slice(0, maxResults);

  const urlMatches = [...text.matchAll(/\bhttps?:\/\/[^\s"'<>]+/gi)];
  const deduped = new Set<string>();
  const results: ParsedToolRecord[] = [];
  for (const match of urlMatches) {
    const url = match[0];
    if (deduped.has(url)) continue;
    deduped.add(url);
    results.push({
      title: "",
      url,
      description: "",
      score: null
    });
    if (results.length >= maxResults) break;
  }
  return results;
}

function parseJsonOutput(text: string): ParsedToolRecord[] {
  const normalized = text.trim();
  const direct = safeJsonParse(normalized);
  if (direct) return parseResultContainer(direct);

  const lines = normalized.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return [];
  const records: ParsedToolRecord[] = [];
  for (const line of lines) {
    const parsed = safeJsonParse(line);
    if (!parsed) continue;
    records.push(...parseResultContainer(parsed));
  }
  return records;
}

function parseResultContainer(value: unknown): ParsedToolRecord[] {
  if (Array.isArray(value)) {
    return value.map(toParsedRecord).filter((item): item is ParsedToolRecord => Boolean(item.url || item.title));
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.results)) {
      return record.results.map(toParsedRecord).filter((item): item is ParsedToolRecord => Boolean(item.url || item.title));
    }
    if (Array.isArray(record.items)) {
      return record.items.map(toParsedRecord).filter((item): item is ParsedToolRecord => Boolean(item.url || item.title));
    }
    const item = toParsedRecord(record);
    return item.url || item.title ? [item] : [];
  }
  return [];
}

function toParsedRecord(value: unknown): ParsedToolRecord {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const url = firstString(record.url, record.uri, record.link, record.target);
  const title = firstString(record.title, record.name, record.host, record.domain) || "";
  const description = firstString(record.description, record.summary, record.snippet, record.note) || "";
  const score = firstNumber(record.score, record.confidence, record.rankScore);
  return { title, url, description, score };
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function safeJsonParse(text: string): unknown | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

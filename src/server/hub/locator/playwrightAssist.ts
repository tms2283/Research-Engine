import { LocateResult } from "../../../shared/types";

export interface InteractiveAssistConfig {
  enabled?: boolean;
  mode?: "plan" | "live" | "both";
  approvedDomains?: string[];
  maxTargets?: number;
  timeoutMs?: number;
}

export interface InteractiveAssistInput {
  query: string;
  results: LocateResult[];
  interactive?: InteractiveAssistConfig;
  authorizedScope?: {
    domains?: string[];
  };
  inspector?: (url: string, timeoutMs: number) => Promise<LiveInspectionResult>;
}

interface InteractiveCandidate {
  index: number;
  url: string;
}

export interface LiveInspectionResult {
  ok: boolean;
  finalUrl?: string;
  title?: string;
  forms?: Array<{
    action: string | null;
    method: string | null;
    fieldNames: string[];
    fieldTypes: string[];
    hasPassword: boolean;
    submitLabels: string[];
  }>;
  error?: string;
}

export async function enrichWithInteractivePlaywrightAssist(input: InteractiveAssistInput): Promise<{
  results: LocateResult[];
  notes: string[];
  warnings: string[];
}> {
  const enabled = Boolean(input.interactive?.enabled);
  if (!enabled) return { results: input.results, notes: [], warnings: [] };

  const mode = input.interactive?.mode ?? "plan";
  const maxTargets = Math.max(1, Math.min(20, input.interactive?.maxTargets ?? 3));
  const timeoutMs = Math.max(1000, Math.min(30000, input.interactive?.timeoutMs ?? 12000));
  const approvedDomains = uniqueDomains([
    ...(input.interactive?.approvedDomains ?? []),
    ...(input.authorizedScope?.domains ?? [])
  ]);

  const notes: string[] = [
    `Interactive Playwright assist enabled (${mode}).`
  ];
  const warnings: string[] = [];
  const next = input.results.map((result) => ({
    ...result,
    locatorHints: { ...result.locatorHints }
  }));

  const candidates = pickInteractiveCandidates(next).slice(0, maxTargets);
  for (const candidate of candidates) {
    const result = next[candidate.index];
    const domain = hostForUrl(candidate.url);
    const inScope = Boolean(domain && isHostInScope(domain, approvedDomains));

    const plan = buildInteractionPlan(input.query, candidate.url, domain);
    result.locatorHints.playwright = {
      enabled: true,
      mode,
      inScope,
      approvedDomainCount: approvedDomains.length,
      plan
    };

    if (!inScope) {
      result.riskTags = Array.from(new Set([...result.riskTags, "interactive_scope_required"]));
      const current = asRecord(result.locatorHints.playwright);
      result.locatorHints.playwright = {
        ...current,
        planned: false,
        reason: "outside_approved_domains"
      };
      warnings.push(`Skipped interactive assist for ${candidate.url}: outside approved domains.`);
      continue;
    }

    if (mode === "plan") {
      const current = asRecord(result.locatorHints.playwright);
      result.locatorHints.playwright = {
        ...current,
        planned: true,
        executed: false
      };
      continue;
    }

    const inspection = await (input.inspector ?? inspectInteractivePage)(candidate.url, timeoutMs);
    const current = asRecord(result.locatorHints.playwright);
    result.locatorHints.playwright = {
      ...current,
      planned: true,
      executed: true,
      inspection
    };
  }

  return { results: next, notes, warnings };
}

export async function inspectInteractivePage(url: string, timeoutMs: number): Promise<LiveInspectionResult> {
  try {
    const playwright = await import("playwright");
    const browser = await playwright.chromium.launch({ headless: true });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });

      const inspection = await page.evaluate(() => {
        const forms = Array.from(document.querySelectorAll("form")).map((form) => {
          const fields = Array.from(form.querySelectorAll("input, select, textarea")) as Array<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;
          const submitButtons = Array.from(form.querySelectorAll("button[type='submit'], input[type='submit']"));
          const fieldNames = fields
            .map((field) => field.getAttribute("name") || field.getAttribute("id") || field.getAttribute("aria-label") || "")
            .map((value) => value.trim())
            .filter(Boolean)
            .slice(0, 20);
          const fieldTypes = fields
            .map((field) => (field instanceof HTMLInputElement ? field.type || "text" : field.tagName.toLowerCase()))
            .slice(0, 20);
          const submitLabels = submitButtons
            .map((btn) => (btn.textContent || (btn as HTMLInputElement).value || "").trim())
            .filter(Boolean)
            .slice(0, 10);
          return {
            action: form.getAttribute("action"),
            method: form.getAttribute("method"),
            fieldNames,
            fieldTypes,
            hasPassword: fields.some((field) => field instanceof HTMLInputElement && field.type === "password"),
            submitLabels
          };
        });

        return {
          title: document.title || "",
          forms
        };
      });

      return {
        ok: true,
        finalUrl: page.url(),
        title: inspection.title,
        forms: inspection.forms
      };
    } finally {
      await browser.close();
    }
  } catch (error) {
    return {
      ok: false,
      error: String((error as Error).message || error)
    };
  }
}

function pickInteractiveCandidates(results: LocateResult[]): InteractiveCandidate[] {
  const out: InteractiveCandidate[] = [];
  results.forEach((result, index) => {
    if (!result.url) return;
    const text = `${result.title} ${result.description} ${result.url}`.toLowerCase();
    const likelyInteractive = /login|sign[- ]?in|account|portal|checkout|auth|verify|profile|form|register/.test(text);
    const requiresAuth = result.riskTags.includes("requires_authorization");
    if (!likelyInteractive && !requiresAuth) return;
    out.push({ index, url: result.url });
  });
  return out;
}

function buildInteractionPlan(query: string, url: string, domain: string | null) {
  return {
    goal: `Locate and unlock metadata target for query: ${query}`,
    targetUrl: url,
    domain,
    steps: [
      "Open target URL in a Playwright browser context.",
      "Wait for DOM content and identify visible forms/input controls.",
      "Collect form field names/types and submit-button labels.",
      "If authentication is required, pause and request user-provided credentials/session.",
      "After successful login/navigation, capture final URL and top-level metadata for downstream tool handoff."
    ]
  };
}

function hostForUrl(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isHostInScope(host: string, approvedDomains: string[]): boolean {
  return approvedDomains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function uniqueDomains(domains: string[]): string[] {
  const normalized = domains
    .map((domain) => domain.trim().toLowerCase().replace(/^\*\./, ""))
    .filter((domain) => domain.length > 0);
  return Array.from(new Set(normalized));
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

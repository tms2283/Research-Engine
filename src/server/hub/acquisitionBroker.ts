/**
 * Acquisition Broker — Scholar ↔ OmniDL seam (Tier A3).
 *
 * Scholar = library + brain. OmniDL = field agent.
 * This module is the versioned ABI between them. Scholar never imports OmniDL
 * internals; OmniDL may evolve freely behind AcquisitionRequest/Result v1.
 *
 * Honesty: when the daemon is offline, return status "offline" / recommend
 * manual_review — never pretend a capture succeeded.
 */

import { z } from "zod";
import { captureViaOmniDL } from "./ingestion";

export const ACQUISITION_CONTRACT_VERSION = 1 as const;

export const acquisitionRequestSchema = z.object({
  contractVersion: z.literal(1).default(1),
  projectId: z.string().min(1),
  url: z.string().url().max(2000),
  titleHint: z.string().max(300).optional(),
  reason: z.enum(["hard_target", "user_requested", "locator_recommended", "refresh"]).default("user_requested"),
  /** If true, ingest into the project on success; otherwise return capture only. */
  ingestOnSuccess: z.boolean().default(true)
});

export type AcquisitionRequest = z.infer<typeof acquisitionRequestSchema>;

export type AcquisitionStatus =
  | "captured"
  | "ingested"
  | "failed"
  | "offline"
  | "manual_review";

export interface AcquisitionResult {
  contractVersion: typeof ACQUISITION_CONTRACT_VERSION;
  status: AcquisitionStatus;
  url: string;
  title?: string;
  contentPreview?: string;
  message: string;
  documentId?: string;
  sourceId?: string;
  daemonReachable: boolean;
  latencyMs: number;
  provenance: {
    capturedVia: "omnidl";
    reason: AcquisitionRequest["reason"];
    capturedAt: string;
  };
}

export interface AcquisitionHealth {
  contractVersion: typeof ACQUISITION_CONTRACT_VERSION;
  reachable: boolean;
  baseUrl: string;
  latencyMs: number | null;
  message: string;
}

function daemonBaseUrl(): string {
  return (process.env.OMNIDL_URL || "http://localhost:7777").replace(/\/$/, "");
}

/**
 * Probe OmniDL without capturing. Failures are honest, never thrown as success.
 */
export async function probeAcquisitionBroker(): Promise<AcquisitionHealth> {
  const baseUrl = daemonBaseUrl();
  const started = Date.now();
  try {
    const response = await fetch(`${baseUrl}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(4_000)
    });
    const latencyMs = Date.now() - started;
    if (!response.ok) {
      return {
        contractVersion: ACQUISITION_CONTRACT_VERSION,
        reachable: false,
        baseUrl,
        latencyMs,
        message: `OmniDL health returned HTTP ${response.status}`
      };
    }
    return {
      contractVersion: ACQUISITION_CONTRACT_VERSION,
      reachable: true,
      baseUrl,
      latencyMs,
      message: `OmniDL reachable in ${latencyMs} ms`
    };
  } catch (error) {
    return {
      contractVersion: ACQUISITION_CONTRACT_VERSION,
      reachable: false,
      baseUrl,
      latencyMs: Date.now() - started,
      message: `OmniDL offline: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

/**
 * Execute a capture (and optional ingest) via the broker contract.
 * Wraps the existing captureViaOmniDL path; adds versioning, health-aware
 * degradation, and provenance that Concierge coverage can report.
 */
export async function acquireViaBroker(input: unknown): Promise<AcquisitionResult> {
  const parsed = acquisitionRequestSchema.parse(input);
  const started = Date.now();
  const health = await probeAcquisitionBroker();
  const capturedAt = new Date().toISOString();

  if (!health.reachable) {
    return {
      contractVersion: ACQUISITION_CONTRACT_VERSION,
      status: "offline",
      url: parsed.url,
      title: parsed.titleHint,
      message: `${health.message}. Recommended: manual_review — paste content or start the OmniDL daemon.`,
      daemonReachable: false,
      latencyMs: Date.now() - started,
      provenance: {
        capturedVia: "omnidl",
        reason: parsed.reason,
        capturedAt
      }
    };
  }

  const capture = await captureViaOmniDL(parsed.url, { titleHint: parsed.titleHint });
  const latencyMs = Date.now() - started;

  if (!capture.success || !capture.content.trim()) {
    return {
      contractVersion: ACQUISITION_CONTRACT_VERSION,
      status: "manual_review",
      url: parsed.url,
      title: capture.title || parsed.titleHint,
      message: "OmniDL was reachable but could not extract content. Use manual ingest or try a different URL.",
      daemonReachable: true,
      latencyMs,
      provenance: {
        capturedVia: "omnidl",
        reason: parsed.reason,
        capturedAt
      }
    };
  }

  if (!parsed.ingestOnSuccess) {
    return {
      contractVersion: ACQUISITION_CONTRACT_VERSION,
      status: "captured",
      url: parsed.url,
      title: capture.title,
      contentPreview: capture.content.slice(0, 500),
      message: "Captured via OmniDL. Ingest when ready.",
      daemonReachable: true,
      latencyMs,
      provenance: {
        capturedVia: "omnidl",
        reason: parsed.reason,
        capturedAt
      }
    };
  }

  const { ingestSource } = await import("./ingestion");
  const result = await ingestSource({
    projectId: parsed.projectId,
    kind: "web",
    title: capture.title || parsed.titleHint || parsed.url,
    uri: parsed.url,
    content: capture.content,
    trustLabel: "web_secondary",
    metadata: {
      capturedVia: "omnidl",
      acquisitionContractVersion: ACQUISITION_CONTRACT_VERSION,
      acquisitionReason: parsed.reason
    }
  });

  return {
    contractVersion: ACQUISITION_CONTRACT_VERSION,
    status: "ingested",
    url: parsed.url,
    title: result.source.title,
    contentPreview: capture.content.slice(0, 500),
    message: `Ingested "${result.source.title}" via Acquisition Broker (OmniDL).`,
    documentId: result.document.id,
    sourceId: result.source.id,
    daemonReachable: true,
    latencyMs,
    provenance: {
      capturedVia: "omnidl",
      reason: parsed.reason,
      capturedAt
    }
  };
}

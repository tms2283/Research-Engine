import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent, buildConnector, fetch as undiciFetch } from "undici";
import { isBlockedHost } from "../utils";

const MB = 1024 * 1024;
const DEFAULT_MAX_BYTES = envBytes("RCC_MAX_PAGE_MB", 5);
/** Scientific PDFs are routinely 10-40 MB; the HTML page cap is far too small for them. */
const DEFAULT_PDF_MAX_BYTES = envBytes("RCC_MAX_PDF_MB", 64);
const ROBOTS_MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 4;
const FETCH_TIMEOUT_MS = 90_000;
const ROBOTS_TIMEOUT_MS = 10_000;

function envBytes(name: string, fallbackMb: number): number {
  const parsed = Number(process.env[name]);
  return (Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackMb) * MB;
}

export interface RemoteBodyLimits {
  maxBytes: number;
  pdfMaxBytes: number;
}

function limitForContentType(contentType: string | null | undefined, limits: RemoteBodyLimits): number {
  return /application\/pdf/i.test(contentType || "") ? Math.max(limits.pdfMaxBytes, limits.maxBytes) : limits.maxBytes;
}

export interface ResolvedAddress {
  address: string;
  family: number;
}

export interface PinnedRemoteTarget {
  url: string;
  hostname: string;
  addresses: ResolvedAddress[];
}

export const remoteNetworkPolicy = {
  lookup: (hostname: string) => lookup(hostname, { all: true, verbatim: true }),
  /**
   * HTTP after DNS validation. Production pins TCP to validated addresses (anti DNS-rebinding).
   * Tests should spy on this method rather than global fetch for ingestion paths.
   */
  fetch: async (
    url: string,
    init: RequestInit | undefined,
    pinned: PinnedRemoteTarget,
    limits?: RemoteBodyLimits
  ): Promise<Response> => fetchPinned(url, init, pinned, limits)
};

export interface RemoteResource {
  requestedUrl: string;
  finalUrl: string;
  contentType: string;
  bytes: Buffer;
  redirectCount: number;
  fetchedAt: string;
}

export async function fetchRemoteResource(
  inputUrl: string,
  options: { maxBytes?: number; pdfMaxBytes?: number; checkRobots?: boolean; timeoutMs?: number } = {}
): Promise<RemoteResource> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const limits: RemoteBodyLimits = {
    maxBytes,
    pdfMaxBytes: options.pdfMaxBytes ?? (options.maxBytes === undefined ? DEFAULT_PDF_MAX_BYTES : maxBytes)
  };
  const requested = await assertSafeRemoteUrl(inputUrl, false);

  if (options.checkRobots !== false && !(await isAllowedByRobots(requested.url))) {
    throw new Error("This URL is disallowed by the site's robots.txt policy");
  }

  let current = requested;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const response = await remoteNetworkPolicy.fetch(
      current.url,
      {
        redirect: "manual",
        headers: {
          Accept: "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.1",
          "User-Agent": "ResearchWorkbench/2.0 (+local user-directed ingestion)"
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? FETCH_TIMEOUT_MS)
      },
      current,
      limits
    );

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers?.get?.("location");
      if (!location) throw new Error(`Remote source redirected without a Location header (HTTP ${response.status})`);
      if (redirectCount === MAX_REDIRECTS) throw new Error(`Remote source exceeded the ${MAX_REDIRECTS}-redirect limit`);
      current = await assertSafeRemoteUrl(new URL(location, current.url).toString(), true);
      continue;
    }

    const responseUrl = response.url ? new URL(response.url, current.url).toString() : current.url;
    const finalTarget = await assertSafeRemoteUrl(responseUrl, response.redirected || responseUrl !== current.url);
    if (!response.ok) throw new Error(`Remote source returned HTTP ${response.status}`);

    const bytes = await readBoundedBody(response, limitForContentType(response.headers?.get?.("content-type"), limits));
    return {
      requestedUrl: requested.url,
      finalUrl: finalTarget.url,
      contentType: response.headers?.get?.("content-type")?.split(";")[0]?.trim().toLowerCase() || "",
      bytes,
      redirectCount,
      fetchedAt: new Date().toISOString()
    };
  }

  throw new Error(`Remote source exceeded the ${MAX_REDIRECTS}-redirect limit`);
}

export async function assertSafeRemoteUrl(inputUrl: string, redirectTarget: boolean): Promise<PinnedRemoteTarget> {
  let url: URL;
  try {
    url = new URL(inputUrl);
  } catch {
    throw new Error("Remote source URL is invalid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS URLs can be ingested");
  }
  if (url.username || url.password) throw new Error("Remote source URLs may not include credentials");

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const rejection = redirectTarget
    ? "Redirect target is not allowed for local security reasons"
    : "That URL is not allowed for local security reasons";
  if (isBlockedAddress(hostname)) throw new Error(rejection);

  let addresses: ResolvedAddress[];
  try {
    addresses = await remoteNetworkPolicy.lookup(hostname);
  } catch (error) {
    throw new Error(`Could not resolve remote source host: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!addresses.length || addresses.some((entry) => isBlockedAddress(entry.address))) {
    throw new Error(rejection);
  }
  return {
    url: url.toString(),
    hostname,
    addresses
  };
}

export function isBlockedAddress(address: string): boolean {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (isBlockedHost(normalized)) return true;

  if (isIP(normalized) === 4) {
    const octets = normalized.split(".").map(Number);
    const [a, b] = octets;
    return a === 0 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 2) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0);
  }

  if (isIP(normalized) === 6) {
    if (normalized === "::" || normalized.startsWith("ff") || normalized.startsWith("2001:db8:")) return true;
    const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? isBlockedAddress(mapped[1]) : false;
  }

  return false;
}

/** Prefer IPv4 for connect pin; fall back to first validated address. */
export function selectPinnedAddress(addresses: ResolvedAddress[]): ResolvedAddress {
  return addresses.find((entry) => entry.family === 4 || isIP(entry.address) === 4) ?? addresses[0];
}

async function fetchPinned(
  url: string,
  init: RequestInit | undefined,
  pinned: PinnedRemoteTarget,
  limits: RemoteBodyLimits = { maxBytes: DEFAULT_MAX_BYTES, pdfMaxBytes: DEFAULT_PDF_MAX_BYTES }
): Promise<Response> {
  const target = selectPinnedAddress(pinned.addresses);
  if (!target) throw new Error("That URL is not allowed for local security reasons");

  const connector = buildConnector({});
  const agent = new Agent({
    connect(options, callback) {
      connector(
        {
          ...options,
          hostname: target.address,
          servername: pinned.hostname
        },
        callback
      );
    }
  });

  try {
    const response = await undiciFetch(url, {
      method: init?.method,
      headers: init?.headers as Record<string, string> | undefined,
      body: init?.body as string | Buffer | undefined,
      redirect: (init?.redirect as "manual" | "error" | "follow" | undefined) ?? "manual",
      signal: init?.signal as AbortSignal | undefined,
      dispatcher: agent
    });
    // Buffer the body while the pinned agent is still alive. Returning the live
    // response and then closing the agent deadlocks: agent.close() waits for the
    // in-flight body, and the caller cannot read that body until we return.
    const headers = new Headers();
    response.headers.forEach((value, key) => headers.append(key, value));
    let body: Buffer | null = null;
    if (response.ok && response.status !== 204 && response.status !== 205) {
      body = await readBoundedBody(
        response as unknown as Response,
        limitForContentType(headers.get("content-type"), limits)
      );
    } else {
      await response.body?.cancel().catch(() => undefined);
    }
    // The buffered body is already decoded and complete; stale framing headers would mislead callers.
    headers.delete("content-encoding");
    headers.delete("content-length");
    headers.delete("transfer-encoding");
    return new Response(body as unknown as BodyInit | null, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  } finally {
    await agent.destroy().catch(() => undefined);
  }
}

async function isAllowedByRobots(targetUrl: string): Promise<boolean> {
  const target = new URL(targetUrl);
  const robotsUrl = new URL("/robots.txt", target.origin).toString();
  try {
    const resource = await fetchRemoteResource(robotsUrl, { maxBytes: ROBOTS_MAX_BYTES, checkRobots: false, timeoutMs: ROBOTS_TIMEOUT_MS });
    const text = resource.bytes.toString("utf8");
    const disallowed = disallowedPathsForWorkbench(text);
    return !disallowed.some((prefix) => prefix && target.pathname.startsWith(prefix));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/not allowed for local security|larger than|redirect limit|may not include credentials/i.test(message)) throw error;
    return true;
  }
}

function disallowedPathsForWorkbench(robotsText: string): string[] {
  const disallowed: string[] = [];
  let applies = false;
  for (const rawLine of robotsText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "user-agent") {
      const agent = value.toLowerCase();
      applies = agent === "*" || agent.includes("researchworkbench");
    } else if (field === "disallow" && applies && value) {
      disallowed.push(value);
    }
  }
  return disallowed;
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<Buffer> {
  const declaredLength = Number(response.headers?.get?.("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw payloadTooLarge(maxBytes);

  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw payloadTooLarge(maxBytes);
      }
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, total);
  }

  const bytes = typeof response.arrayBuffer === "function"
    ? Buffer.from(await response.arrayBuffer())
    : Buffer.from(await response.text(), "utf8");
  if (bytes.byteLength > maxBytes) throw payloadTooLarge(maxBytes);
  return bytes;
}

function payloadTooLarge(maxBytes: number) {
  const mb = Math.round((maxBytes / MB) * 10) / 10;
  return new Error(`Fetched page is larger than the ${mb} MB local ingestion limit`);
}

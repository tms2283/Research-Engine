/**
 * Minimal OmniDL daemon client used by the Acquisition Broker and ingestion.
 *
 * Contract facts (verified against the daemon source and a live daemon):
 *  - GET /healthz is public; /health does not exist.
 *  - POST /rpc requires `Authorization: Bearer <token>`.
 *  - The token comes from OMNIDL_TOKEN, or from the localhost-only GET /setup handshake.
 *  - Server-side URL capture is `capture.fetch_asset` { url, kind: "page", fetch_mode }
 *    which returns { item_id }; the captured text is then read with `vault.get` { id }.
 */

export function omnidlBaseUrl(): string {
  // 127.0.0.1 (not "localhost"): the daemon binds IPv4 and Node may resolve localhost to ::1.
  return (process.env.OMNIDL_URL || "http://127.0.0.1:7777").replace(/\/$/, "");
}

let cachedToken: { baseUrl: string; token: string } | null = null;

async function resolveToken(baseUrl: string, forceRefresh = false): Promise<string> {
  const fromEnv = process.env.OMNIDL_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  if (!forceRefresh && cachedToken?.baseUrl === baseUrl) return cachedToken.token;
  const response = await fetch(`${baseUrl}/setup`, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`OmniDL /setup returned HTTP ${response.status}`);
  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new Error("OmniDL /setup did not return a token");
  cachedToken = { baseUrl, token: body.token };
  return body.token;
}

export interface OmniDLHealth {
  reachable: boolean;
  latencyMs: number;
  message: string;
}

export async function probeOmniDL(): Promise<OmniDLHealth> {
  const baseUrl = omnidlBaseUrl();
  const started = Date.now();
  try {
    const response = await fetch(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(4_000) });
    const latencyMs = Date.now() - started;
    if (!response.ok) return { reachable: false, latencyMs, message: `OmniDL /healthz returned HTTP ${response.status}` };
    return { reachable: true, latencyMs, message: `OmniDL reachable in ${latencyMs} ms` };
  } catch (error) {
    return { reachable: false, latencyMs: Date.now() - started, message: `OmniDL offline: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function omnidlRpc<T = unknown>(method: string, params: Record<string, unknown>, timeoutMs = 120_000): Promise<T> {
  const baseUrl = omnidlBaseUrl();
  const call = async (token: string) =>
    fetch(`${baseUrl}/rpc`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
      signal: AbortSignal.timeout(timeoutMs)
    });

  let response = await call(await resolveToken(baseUrl));
  if (response.status === 401 && !process.env.OMNIDL_TOKEN) {
    // The daemon was restarted with a new token; refresh once.
    response = await call(await resolveToken(baseUrl, true));
  }
  if (!response.ok) throw new Error(`OmniDL daemon HTTP ${response.status}`);
  const data = (await response.json()) as { result?: T; error?: { code: number; message: string } };
  if (data.error) throw new Error(`OmniDL ${method}: ${data.error.message}`);
  return data.result as T;
}

export interface OmniDLCapture {
  success: boolean;
  content: string;
  title: string;
  itemId?: string;
}

interface VaultItem {
  title?: string | null;
  bundle?: {
    title?: string | null;
    plain_text?: string | null;
    article?: { title?: string | null; content?: string | null } | null;
    dom?: { html?: string };
  };
}

/** Capture a page through the daemon (headless-first, direct fallback) and return its text. */
export async function captureTextViaOmniDL(url: string, titleHint?: string): Promise<OmniDLCapture> {
  const added = await omnidlRpc<{ item_id: string }>("capture.fetch_asset", { url, kind: "page", fetch_mode: "auto" });
  const item = await omnidlRpc<VaultItem>("vault.get", { id: added.item_id }, 30_000);
  const bundle = item.bundle;
  const articleHtml = bundle?.article?.content?.trim() || "";
  // Prefer the extracted article (main content only, as HTML); fall back to whole-page text.
  const content = articleHtml || bundle?.plain_text?.trim() || "";
  const title = bundle?.article?.title || item.title || bundle?.title || titleHint || new URL(url).hostname;
  return { success: Boolean(content), content, title, itemId: added.item_id };
}

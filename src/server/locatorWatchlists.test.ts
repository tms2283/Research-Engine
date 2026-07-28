import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb, type TestDbHandle } from "./db/test-harness";
import { providerEnv } from "./config";
import { 
  createWatchlist as createLocatorWatchlist, 
  getLocatorWatchlist, 
  listWatchlistEvents as listLocatorWatchlistEvents, 
  listWatchlists as listLocatorWatchlists, 
  runDueLocatorWatchlists,
  runWatchlist
} from "./hub";
const runLocatorWatchlist = runWatchlist;

import { tavilySearchFixture } from "./test-fixtures/providerFixtures";

describe("locator watchlists", () => {
  let handle: TestDbHandle;
  let originalTavilyKey: string;

  beforeEach(() => {
    handle = setupTestDb();
    originalTavilyKey = providerEnv.tavilyApiKey;
  });

  afterEach(() => {
    providerEnv.tavilyApiKey = originalTavilyKey;
    vi.restoreAllMocks();
    handle.cleanup();
  });

  it("creates and lists durable locator watchlists", async () => {
    const watchlist = await createLocatorWatchlist({
      projectId: handle.projectId,
      name: "Vendor Advisory Monitor",
      query: "example vendor advisory",
      mode: "omni_locator",
      providerClasses: ["web_search", "known_issue_catalog"],
      intervalMinutes: 60
    });

    const listed = await listLocatorWatchlists(handle.projectId);
    expect(watchlist.id).toMatch(/^lwt_/);
    expect(listed.some((item) => item.id === watchlist.id)).toBe(true);
  });

  it("uses a safe fallback for invalid event limits", async () => {
    const watchlist = await createLocatorWatchlist({
      projectId: handle.projectId,
      name: "Invalid Limit Watchlist",
      query: "example info",
      mode: "omni_locator",
      providerClasses: ["web_search"],
      intervalMinutes: 60
    });

    expect(() => listLocatorWatchlistEvents(handle.projectId, watchlist.id, Number.NaN)).not.toThrow();
    expect(await listLocatorWatchlistEvents(handle.projectId, watchlist.id, Number.NaN)).toEqual([]);
  });

  it("runs watchlist and emits new/updated delta events", async () => {
    providerEnv.tavilyApiKey = "test-tavily-key";
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => tavilySearchFixture("Vendor Advisory", "https://example.com/advisory")
    } as Response);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => tavilySearchFixture("Vendor Advisory", "https://example.com/advisory")
    } as Response);

    const watchlist = await createLocatorWatchlist({
      projectId: handle.projectId,
      name: "Advisory Delta",
      query: "example advisory",
      mode: "omni_locator",
      providerClasses: ["known_issue_catalog"],
      intervalMinutes: 60
    });

    const first = await runLocatorWatchlist(handle.projectId, watchlist.id);
    handle.db.prepare(`
      update locator_watchlist_hits
      set latest_result_json = ?
      where watchlist_id = ?
    `).run(JSON.stringify({ recommendedHandler: "locator_only", confidence: 0.1 }), watchlist.id);
    const second = await runLocatorWatchlist(handle.projectId, watchlist.id);
    const events = await listLocatorWatchlistEvents(handle.projectId, watchlist.id);

    expect(first.totalResults).toBeGreaterThan(0);
    expect(first.newResults).toBeGreaterThan(0);
    expect(first.updatedResults).toBe(0);
    expect(second.totalResults).toBeGreaterThan(0);
    expect(events.some((event) => event.eventType === "new_result")).toBe(true);
  });

  it("runs only due watchlists unless force=true", async () => {
    providerEnv.tavilyApiKey = "test-tavily-key";
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => tavilySearchFixture("General Result", "https://example.com/info")
    } as Response);

    const watchlist = await createLocatorWatchlist({
      projectId: handle.projectId,
      name: "Scheduled Watchlist",
      query: "example info",
      mode: "omni_locator",
      providerClasses: ["web_search"],
      intervalMinutes: 60
    });

    await runLocatorWatchlist(handle.projectId, watchlist.id);
    const notDue = await runDueLocatorWatchlists(handle.projectId, { limit: 10, force: false });
    const forced = await runDueLocatorWatchlists(handle.projectId, { limit: 10, force: true });

    expect(notDue.ran.length).toBe(0);
    expect(notDue.skipped).toContain(watchlist.id);
    expect(forced.ran.length).toBe(1);
    expect(forced.ran[0].watchlistId).toBe(watchlist.id);
  });
});

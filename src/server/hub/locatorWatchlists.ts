import {
  createLocatorWatchlistSchema,
  runDueLocatorWatchlistsSchema,
  updateLocatorWatchlistSchema
} from "../../shared/contracts";
import {
  LocatorProviderClass,
  LocatorWatchlist,
  LocatorWatchlistEvent,
  LocatorWatchlistRunSummary
} from "../../shared/types";
import { getDb, json, nowIso, parseJson } from "../db/index";
import { id, Row } from "./common";
import { locateSources } from "./locator";
import { recordActivity } from "./activity";

const WATCHLIST_EVENT_LIMIT = 50;

export async function listWatchlists(projectId: string): Promise<LocatorWatchlist[]> {
  return getDb().prepare(`
    select * from locator_watchlists
    where project_id = ?
    order by updated_at desc
  `).all(projectId).map((row) => rowLocatorWatchlist(row as Row));
}

export function listWatchlistEvents(projectId: string, watchlistId: string, limit?: number): LocatorWatchlistEvent[] {
  const db = getDb();
  const finalLimit = clampLimit(limit, WATCHLIST_EVENT_LIMIT, 500);
  return db.prepare(`
    select * from locator_watchlist_events
    where watchlist_id = ?
    order by created_at desc
    limit ?
  `).all(watchlistId, finalLimit).map((row) => rowLocatorWatchlistEvent(row as Row));
}

export function getLocatorWatchlist(projectId: string, watchlistId: string): LocatorWatchlist {
  const row = getDb().prepare(`
    select * from locator_watchlists
    where id = ? and project_id = ?
  `).get(watchlistId, projectId) as Row | undefined;
  if (!row) throw new Error("Locator watchlist not found");
  return rowLocatorWatchlist(row);
}

export async function createWatchlist(input: unknown): Promise<LocatorWatchlist> {
  const parsed = createLocatorWatchlistSchema.parse(input);
  const timestamp = nowIso();
  const watchlistId = id("lwt");
  getDb().prepare(`
    insert into locator_watchlists (
      id, project_id, name, query, mode, intent, source_mode,
      provider_classes_json, source_ids_json, authorized_scope_json,
      enabled, interval_minutes, last_run_at, last_run_id, created_at, updated_at
    )
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    watchlistId,
    parsed.projectId,
    parsed.name,
    parsed.query,
    parsed.mode,
    parsed.intent,
    parsed.sourceMode,
    json(parsed.providerClasses),
    json(parsed.sourceIds),
    json(parsed.authorizedScope),
    parsed.enabled ? 1 : 0,
    parsed.intervalMinutes,
    null,
    null,
    timestamp,
    timestamp
  );

  recordActivity(parsed.projectId, "locator_watchlist_created", `Created locator watchlist "${parsed.name}"`, "locator_watchlist", watchlistId, {
    query: parsed.query,
    intervalMinutes: parsed.intervalMinutes
  });

  return getLocatorWatchlist(parsed.projectId, watchlistId);
}

export async function updateWatchlist(projectId: string, watchlistId: string, input: unknown): Promise<LocatorWatchlist> {
  const before = getLocatorWatchlist(projectId, watchlistId);
  const patch = updateLocatorWatchlistSchema.parse(input);
  const timestamp = nowIso();
  getDb().prepare(`
    update locator_watchlists
    set
      name = ?,
      query = ?,
      mode = ?,
      intent = ?,
      source_mode = ?,
      provider_classes_json = ?,
      source_ids_json = ?,
      authorized_scope_json = ?,
      enabled = ?,
      interval_minutes = ?,
      updated_at = ?
    where id = ? and project_id = ?
  `).run(
    patch.name ?? before.name,
    patch.query ?? before.query,
    patch.mode ?? before.mode,
    patch.intent ?? before.intent,
    patch.sourceMode ?? before.sourceMode,
    json(patch.providerClasses ?? before.providerClasses),
    json(patch.sourceIds ?? before.sourceIds),
    json(patch.authorizedScope ?? before.authorizedScope),
    (patch.enabled ?? before.enabled) ? 1 : 0,
    patch.intervalMinutes ?? before.intervalMinutes,
    timestamp,
    watchlistId,
    projectId
  );

  const after = getLocatorWatchlist(projectId, watchlistId);
  recordActivity(projectId, "locator_watchlist_updated", `Updated locator watchlist "${after.name}"`, "locator_watchlist", watchlistId, {
    enabled: after.enabled,
    intervalMinutes: after.intervalMinutes
  });
  return after;
}

export async function deleteWatchlist(projectId: string, watchlistId: string): Promise<{ deleted: true; watchlistId: string }> {
  const watchlist = getLocatorWatchlist(projectId, watchlistId);
  getDb().prepare("delete from locator_watchlists where id = ? and project_id = ?").run(watchlistId, projectId);
  recordActivity(projectId, "locator_watchlist_deleted", `Deleted locator watchlist "${watchlist.name}"`, "locator_watchlist", watchlistId);
  return { deleted: true, watchlistId };
}

export async function runWatchlist(projectId: string, watchlistId: string): Promise<LocatorWatchlistRunSummary> {
  const watchlist = getLocatorWatchlist(projectId, watchlistId);
  const providerClasses = sanitizedProviderClasses(watchlist.providerClasses);
  const includeExternal = providerClasses.some((providerClass) => providerClass !== "local_index");
  const includeLocal = providerClasses.includes("local_index");

  const locateResponse = await locateSources({
    projectId,
    query: watchlist.query,
    mode: watchlist.mode,
    intent: watchlist.intent,
    sourceMode: watchlist.sourceMode,
    providerClasses,
    sourceIds: watchlist.sourceIds,
    authorizedScope: watchlist.authorizedScope,
    includeExternal,
    includeLocal
  });

  const timestamp = nowIso();
  const events: LocatorWatchlistEvent[] = [];
  let newResultsCount = 0;
  let updatedResultsCount = 0;
  const db = getDb();

  const selectHit = db.prepare(`
    select * from locator_watchlist_hits
    where watchlist_id = ? and result_key = ?
  `);
  const insertHit = db.prepare(`
    insert into locator_watchlist_hits (
      id, watchlist_id, run_id, result_key, title, url, canonical_url, source_type, provider, confidence,
      first_seen_at, last_seen_at, seen_count, latest_result_json
    )
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateHit = db.prepare(`
    update locator_watchlist_hits
    set
      run_id = ?,
      title = ?,
      url = ?,
      canonical_url = ?,
      source_type = ?,
      provider = ?,
      confidence = ?,
      last_seen_at = ?,
      seen_count = ?,
      latest_result_json = ?
    where id = ?
  `);
  const insertEvent = db.prepare(`
    insert into locator_watchlist_events (id, watchlist_id, run_id, event_type, result_key, payload_json, created_at)
    values (?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const result of locateResponse.results) {
      const resultKey = result.canonicalUrl || result.url || `${result.provider}:${result.title.toLowerCase()}`;
      const existing = selectHit.get(watchlistId, resultKey) as any | undefined;

      if (!existing) {
        const hitId = id("lwh");
        insertHit.run(
          hitId,
          watchlistId,
          locateResponse.runId,
          resultKey,
          result.title,
          result.url,
          result.canonicalUrl,
          result.sourceType,
          result.provider,
          result.confidence,
          timestamp,
          timestamp,
          1,
          json(result)
        );
        const event = makeWatchlistEvent({
          watchlistId,
          runId: String(locateResponse.runId),
          eventType: "new_result",
          resultKey,
          payload: {
            title: result.title,
            url: result.url,
            provider: result.provider,
            recommendedHandler: result.recommendedHandler
          },
          createdAt: timestamp
        });
        insertEvent.run(event.id, watchlistId, event.runId, event.eventType, event.resultKey, json(event.payload), event.createdAt);
        events.push(event);
        newResultsCount += 1;
        continue;
      }

      const previous = parseJson<any>(existing.latest_result_json, {});
      const changed = previous.recommendedHandler !== result.recommendedHandler || previous.confidence !== result.confidence;
      const nextSeenCount = Number(existing.seen_count || 0) + 1;
      updateHit.run(
        locateResponse.runId,
        result.title,
        result.url,
        result.canonicalUrl,
        result.sourceType,
        result.provider,
        result.confidence,
        timestamp,
        nextSeenCount,
        json(result),
        existing.id
      );

      if (changed) {
        const event = makeWatchlistEvent({
          watchlistId,
          runId: String(locateResponse.runId),
          eventType: "updated_result",
          resultKey,
          payload: {
            title: result.title,
            url: result.url,
            previousRecommendedHandler: previous.recommendedHandler,
            nextRecommendedHandler: result.recommendedHandler,
            previousConfidence: previous.confidence,
            nextConfidence: result.confidence
          },
          createdAt: timestamp
        });
        insertEvent.run(event.id, watchlistId, event.runId, event.eventType, event.resultKey, json(event.payload), event.createdAt);
        events.push(event);
        updatedResultsCount += 1;
      }
    }

    db.prepare(`
      update locator_watchlists
      set
        last_run_at = ?,
        last_run_id = ?,
        updated_at = ?
      where id = ? and project_id = ?
    `).run(timestamp, locateResponse.runId, timestamp, watchlistId, projectId);
  });
  tx();

  recordActivity(projectId, "locator_watchlist_ran", `Ran locator watchlist "${watchlist.name}"`, "locator_watchlist", watchlistId, {
    runId: locateResponse.runId,
    totalResults: locateResponse.results.length,
    newResults: newResultsCount,
    updatedResults: updatedResultsCount
  });

  return {
    watchlistId,
    runId: String(locateResponse.runId),
    totalResults: locateResponse.results.length,
    newResults: newResultsCount,
    updatedResults: updatedResultsCount,
    events
  };
}

export async function runDueLocatorWatchlists(projectId: string, input: unknown): Promise<{ ran: LocatorWatchlistRunSummary[]; skipped: string[] }> {
  const parsed = runDueLocatorWatchlistsSchema.parse(input);
  const watchlists = (await listWatchlists(projectId))
    .filter((watchlist) => watchlist.enabled)
    .sort((a, b) => (a.lastRunAt ?? "").localeCompare(b.lastRunAt ?? ""));

  const now = Date.now();
  const due = watchlists.filter((watchlist) => {
    if (parsed.force || !watchlist.lastRunAt) return true;
    const last = Date.parse(watchlist.lastRunAt);
    if (!Number.isFinite(last)) return true;
    return (now - last) >= watchlist.intervalMinutes * 60_000;
  }).slice(0, parsed.limit || 5);

  const skipped = watchlists.filter((watchlist) => !due.some((item) => item.id === watchlist.id)).map((watchlist) => watchlist.id);
  const ran: LocatorWatchlistRunSummary[] = [];
  for (const watchlist of due) {
    ran.push(await runWatchlist(projectId, watchlist.id));
  }
  return { ran, skipped };
}

function rowLocatorWatchlist(row: Row): LocatorWatchlist {
  const r = row as any;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    name: String(r.name),
    query: String(r.query),
    mode: String(r.mode) as LocatorWatchlist["mode"],
    intent: String(r.intent) as LocatorWatchlist["intent"],
    sourceMode: String(r.source_mode) as LocatorWatchlist["sourceMode"],
    providerClasses: parseJson<LocatorProviderClass[]>(r.provider_classes_json, []),
    sourceIds: parseJson<string[]>(r.source_ids_json, []),
    authorizedScope: parseJson<LocatorWatchlist["authorizedScope"]>(r.authorized_scope_json, {}),
    enabled: Boolean(r.enabled),
    intervalMinutes: Number(r.interval_minutes || 60),
    lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
    lastRunId: r.last_run_id ? String(r.last_run_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at)
  };
}

function rowLocatorWatchlistEvent(row: Row): LocatorWatchlistEvent {
  const r = row as any;
  return {
    id: String(r.id),
    watchlistId: String(r.watchlist_id),
    runId: String(r.run_id),
    eventType: String(r.event_type) as LocatorWatchlistEvent["eventType"],
    resultKey: String(r.result_key),
    payload: parseJson<Record<string, unknown>>(r.payload_json, {}),
    createdAt: String(r.created_at)
  };
}

function makeWatchlistEvent(input: Omit<LocatorWatchlistEvent, "id">): LocatorWatchlistEvent {
  return {
    id: id("lwe"),
    ...input
  };
}

function sanitizedProviderClasses(classes: LocatorProviderClass[]): LocatorProviderClass[] {
  const filtered = classes.filter((providerClass) => providerClass !== "watchlist_delta");
  return filtered.length ? filtered : ["web_search"];
}

function clampLimit(value: unknown, fallback: number, max: number): number {
  const parsed = typeof value === "number" || typeof value === "string" ? Number(value) : fallback;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.min(max, Math.floor(parsed)));
}

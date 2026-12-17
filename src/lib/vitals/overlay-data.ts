import { supabaseServiceHeaders } from "@/lib/supabase/service-auth";
/**
 * /admin/vitals #overlay-data: what the overlay has collected into the match store
 * (telemetry_matches / telemetry_participants / telemetry_round_choices, filled from
 * each upload by src/lib/telemetry/drain.ts). Owner-only; only counts leave this module,
 * never a game, a device or a player, and never a win rate (Riot policy risk).
 * Use the hourly mirror when fresh. The live Supabase fallback omits the Windows
 * first-week breakdown. A missing count stays a gap. Live participant fill counts are
 * one RPC scan (participantCounts), reads run two at a time, and the page shows a
 * cached reading (loadOverlayData) instead of rescanning every refresh.
 */

import { readOverlayStore, type OverlayStore } from "./overlay-store";

/** Participant columns the page reports a fill count for, with the PostgREST filter that means "has a value". */
export const PARTICIPANT_FIELDS = [
  { column: "champion_slug", label: "Champion", filter: "not.is.null" },
  { column: "augment_slugs", label: "Augments", filter: "neq.{}" },
  { column: "item_ids", label: "Items", filter: "neq.{}" },
  { column: "damage_taken", label: "Damage taken", filter: "not.is.null" },
  { column: "damage_self_mitigated", label: "Damage self-mitigated", filter: "not.is.null" },
  { column: "time_ccing_others", label: "Time crowd-controlling others", filter: "not.is.null" },
  { column: "gold_earned", label: "Gold earned", filter: "not.is.null" },
  { column: "champ_level", label: "Champion level", filter: "not.is.null" },
  { column: "heals_on_teammates", label: "Healing on teammates", filter: "not.is.null" },
  { column: "damage_shielded_on_teammates", label: "Shielding on teammates", filter: "not.is.null" },
  { column: "augment_damage", label: "Damage dealt by augments", filter: "not.is.null" },
] as const;

export const BATCH_STATUSES = ["processed", "stored", "quarantined"] as const;

export type Count = number | null;
export type WindowsWeekCounts = { registered: number; shared: number; graded: number; repeat: number };
export type WindowsFirstWeek = Record<"cn" | "other" | "unknown", WindowsWeekCounts>;
export type OverlayData = {
  status: "ok" | "not-connected" | "counting";
  at: string;
  /** Where the counts came from: the hourly BigQuery copy (overlay-store.ts) or a live Supabase reading. */
  source?: "bigquery" | "supabase";
  games: Count;
  bySource: { ownedHistory: Count; snowball: Count };
  screenGames: Count;
  byPatch: { patch: string; games: Count }[] | null;
  days: { day: string; games: Count; partial: boolean }[];
  participants: Count;
  fields: { column: string; label: string; filled: Count }[];
  rounds: { total: Count; selected: Count; graded: Count };
  batches: Record<(typeof BATCH_STATUSES)[number], Count>;
  uploaders: Count;
  /** Windows registrations in the past 28 days, by last known upload country. */
  windowsFirstWeek?: WindowsFirstWeek | null;
  versions: { version: string; devices: number }[] | null;
};

/** "26.23" > "26.5" > "25.24": game patches compared as numbers, newest first. */
export function comparePatches(a: string, b: string) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (d) return Number.isNaN(d) ? b.localeCompare(a) : d;
  }
  return 0;
}

const taipeiDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });

/** The last `count` Taipei calendar days, oldest first, each with its UTC window; the last one is today and still filling. */
export function taipeiDays(now: Date, count: number) {
  const today = taipeiDate.format(now);
  return Array.from({ length: count }, (_, i) => {
    const start = new Date(Date.parse(`${today}T00:00:00+08:00`) - (count - 1 - i) * 86_400_000);
    const day = taipeiDate.format(start);
    return { day, start: start.toISOString(), end: new Date(start.getTime() + 86_400_000).toISOString(), partial: i === count - 1 };
  });
}

/** Overlay versions the registered devices reported, most devices first. */
export function versionCounts(rows: { overlay_version: string | null }[]) {
  const counts = new Map<string, number>();
  for (const { overlay_version } of rows) {
    const version = overlay_version?.trim() || "not reported";
    counts.set(version, (counts.get(version) ?? 0) + 1);
  }
  return [...counts].map(([version, devices]) => ({ version, devices }))
    .sort((a, b) => b.devices - a.devices || comparePatches(a.version, b.version));
}

type Request = (path: string, params: URLSearchParams, method?: "GET" | "HEAD") => Promise<Response>;

/** Every number a gap, with the reason in `status`. */
export function emptyOverlayData(now: Date, status: OverlayData["status"]): OverlayData {
  return {
    status, at: now.toISOString(), games: null, bySource: { ownedHistory: null, snowball: null }, screenGames: null,
    byPatch: null, days: taipeiDays(now, 14).map(({ day, partial }) => ({ day, games: null, partial })), participants: null,
    fields: PARTICIPANT_FIELDS.map(({ column, label }) => ({ column, label, filled: null })),
    rounds: { total: null, selected: null, graded: null },
    batches: { processed: null, stored: null, quarantined: null }, uploaders: null, versions: null,
  };
}

/** Runs at most `n` of the calls at once, in the order they were made. */
export function limiter(n: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= n) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next(); else active--;
    }
  };
}

export async function readOverlayData(now = new Date(), request?: Request): Promise<OverlayData> {
  const at = now.toISOString();
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const days = taipeiDays(now, 14);
  if (!request && (!base || !key)) return emptyOverlayData(now, "not-connected");
  const slot = limiter(2);
  const fetchOne: Request = request ?? (async (path, params, method = "GET") => {
    const url = new URL(path, base);
    url.search = params.toString();
    const response = await fetch(url, {
      method, signal: AbortSignal.timeout(20_000), cache: "no-store",
      headers: { ...supabaseServiceHeaders(key!), ...(method === "HEAD" ? { Prefer: "count=exact" } : {}) },
    });
    if (!response.ok) throw new Error("Overlay data source unavailable");
    return response;
  });
  const send: Request = (path, params, method) => slot(() => fetchOne(path, params, method));

  async function count(table: string, filters: [string, string][] = []): Promise<Count> {
    try {
      const selectCol = filters[0]?.[0] ?? "*";
      const params = new URLSearchParams([["select", selectCol], ...filters]);
      const response = await send(`/rest/v1/${table}`, params, "HEAD");
      const total = response.headers.get("content-range")?.match(/\/(\d+)$/);
      return total ? Number(total[1]) : null;
    } catch {
      return null;
    }
  }

  // Participant fill counts come only from the single-pass RPC
  // (supabase/migrations/20261207_telemetry_participant_field_counts.sql). Without it they
  // are gaps: the old fallback (one exact-count scan per column, 16 key slices each, about
  // 180 statements at PostgREST's 8 s timeout on the 1.1M-row table) ran back to back while
  // the page was open and starved Supabase Auth of the database (sign-in 504s, Dec 8).
  async function participantCounts(): Promise<{ participants: Count; fields: Count[] }> {
    try {
      const raw = await (await send("/rest/v1/rpc/telemetry_participant_field_counts", new URLSearchParams())).json();
      const obj = Array.isArray(raw) ? raw[0] : raw;
      if (obj && typeof obj === "object" && typeof (obj as Record<string, unknown>).participants === "number") {
        const rec = obj as Record<string, unknown>;
        return {
          participants: rec.participants as number,
          fields: PARTICIPANT_FIELDS.map(({ column }) => (typeof rec[column] === "number" ? (rec[column] as number) : null)),
        };
      }
    } catch {
      // RPC not installed or timed out: gaps, never a table scan
    }
    return { participants: null, fields: PARTICIPANT_FIELDS.map(() => null) };
  }

  async function* rows<T>(table: string, params: URLSearchParams): AsyncGenerator<T> {
    params.set("limit", "1000");
    for (let offset = 0; offset < 200_000;) {
      params.set("offset", String(offset));
      const page: T[] = await (await send(`/rest/v1/${table}`, params)).json();
      if (!Array.isArray(page)) throw new Error("Invalid overlay data response");
      if (!page.length) return;
      yield* page;
      offset += page.length;
    }
    throw new Error("Overlay data source too large to page");
  }

  // PostgREST has no DISTINCT: walk the patch index one value at a time.
  async function patches() {
    const found: string[] = [];
    for (let i = 0; i < 60; i++) {
      const params = new URLSearchParams([["select", "patch"], ["order", "patch.desc"], ["limit", "1"]]);
      if (found.length) params.set("patch", `lt.${found.at(-1)}`);
      const [row]: { patch: string }[] = await (await send("/rest/v1/telemetry_matches", params)).json();
      if (!row) return found;
      found.push(row.patch);
    }
    throw new Error("Too many patches");
  }

  async function byPatch() {
    try {
      const list = (await patches()).sort(comparePatches);
      return Promise.all(list.map(async (patch) => ({ patch, games: await count("telemetry_matches", [["patch", `eq.${patch}`]]) })));
    } catch {
      return null;
    }
  }

  async function uploaders() {
    try {
      const devices = new Set<string>();
      const params = new URLSearchParams([["select", "device_id"], ["order", "id"]]);
      for await (const row of rows<{ device_id: string }>("telemetry_batches", params)) devices.add(row.device_id);
      return devices.size;
    } catch {
      return null;
    }
  }

  async function versions() {
    try {
      const list: { overlay_version: string | null }[] = [];
      const params = new URLSearchParams([["select", "overlay_version"], ["order", "id"]]);
      for await (const row of rows<{ overlay_version: string | null }>("devices", params)) list.push(row);
      return versionCounts(list);
    } catch {
      return null;
    }
  }

  const [games, ownedHistory, snowball, screenGames, patchCounts, dayCounts, participantResult,
    roundsTotal, selected, graded, batchCounts, uploaderCount, versionList] = await Promise.all([
    count("telemetry_matches"),
    count("telemetry_matches", [["source", "eq.owned-history"]]),
    count("telemetry_matches", [["source", "eq.snowball"]]),
    count("telemetry_matches", [["contributor_slot", "not.is.null"]]),
    byPatch(),
    Promise.all(days.map(({ start, end }) => count("telemetry_matches", [["collected_at", `gte.${start}`], ["collected_at", `lt.${end}`]]))),
    participantCounts(),
    count("telemetry_round_choices"),
    count("telemetry_round_choices", [["selected_augment_slug", "not.is.null"]]),
    count("telemetry_round_choices", [["shown_tiers", "not.is.null"]]),
    Promise.all(BATCH_STATUSES.map((status) => count("telemetry_batches", [["status", `eq.${status}`]]))),
    uploaders(),
    versions(),
  ]);

  return {
    status: "ok", at, games, bySource: { ownedHistory, snowball }, screenGames, byPatch: patchCounts,
    days: days.map(({ day, partial }, i) => ({ day, games: dayCounts[i], partial })),
    participants: participantResult.participants,
    fields: PARTICIPANT_FIELDS.map(({ column, label }, i) => ({ column, label, filled: participantResult.fields[i] })),
    rounds: { total: roundsTotal, selected, graded },
    batches: Object.fromEntries(BATCH_STATUSES.map((status, i) => [status, batchCounts[i]])) as OverlayData["batches"],
    uploaders: uploaderCount, versions: versionList,
  };
}

/**
 * The page refreshes every 2 minutes; the full reading costs about 15 s of database scans.
 * A reading younger than `freshMs` is reused; an older one is shown while a new one is
 * read in the background; with none yet, the page waits up to `waitMs` and otherwise
 * shows "counting". Only a complete reading ("ok") is kept.
 */
export function overlayDataCache(read: (now: Date) => Promise<OverlayData> = readOverlayData,
  { freshMs = 10 * 60_000, waitMs = 4_000 } = {}) {
  let kept: { value: OverlayData; at: number } | null = null;
  let pending: Promise<OverlayData> | null = null;
  return async function load(now = new Date()): Promise<OverlayData> {
    if (kept && now.getTime() - kept.at < freshMs) return kept.value;
    pending ??= read(now).then((value) => {
      if (value.status === "ok") kept = { value, at: now.getTime() };
      return value;
    }).catch(() => emptyOverlayData(now, "not-connected")).finally(() => { pending = null; });
    if (kept) return kept.value;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waited = await Promise.race([pending, new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); })]);
    clearTimeout(timer);
    return waited ?? emptyOverlayData(now, "counting");
  };
}

const liveOverlayData = overlayDataCache();

/** The BigQuery copy's counts while that file is fresh; otherwise the cached live Supabase reading. */
export async function loadOverlayData(now = new Date(), store: (now: Date) => Promise<OverlayStore | null> = readOverlayStore): Promise<OverlayData> {
  const copy = await store(now);
  if (copy) return { ...copy.overlay, status: "ok", at: copy.at, source: "bigquery" };
  return liveOverlayData(now);
}

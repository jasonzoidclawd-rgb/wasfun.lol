import { supabaseServiceHeaders } from "@/lib/supabase/service-auth";
import { readOverlayStore, type OverlayStore, type StoreActivity } from "./overlay-store";

/**
 * Owner-only server reads. Only aggregate counts leave this module. The upload and grade counts scan
 * ingested_games, telemetry_batches and telemetry_round_choices; pass `heavy` (the BigQuery copy's or a
 * cached reading) to skip those scans, which used up Supabase's Disk IO budget on 2026-12-08.
 */
export async function readLiveActivity(now = new Date(), heavy: StoreActivity | null = null) {
  const at = now.toISOString();
  const day = 86_400_000;
  const weekStart = new Date(now.getTime() - 7 * day).toISOString();
  const dayStart = new Date(now.getTime() - day).toISOString();
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const signal = AbortSignal.timeout(8_000);

  async function request(path: string, params: URLSearchParams, method: "GET" | "HEAD" = "GET") {
    if (!base || !key) throw new Error("Activity source unavailable");
    const url = new URL(path, base);
    url.search = params.toString();
    const response = await fetch(url, {
      method, signal, cache: "no-store",
      headers: { ...supabaseServiceHeaders(key), ...(method === "HEAD" ? { Prefer: "count=exact" } : {}) },
    });
    if (!response.ok) throw new Error("Activity source unavailable");
    return response;
  }

  function withinDay(timestamp: string | null) {
    const time = timestamp ? Date.parse(timestamp) : NaN;
    return time >= now.getTime() - day && time < now.getTime();
  }

  async function countAccounts() {
    type Account = { created_at: string; last_sign_in_at: string | null };
    let total: number | null = null;
    let seen = 0;
    let newAccounts = 0;
    let signedIn = 0;
    try {
      for (let page = 1; ; page++) {
        const response = await request("/auth/v1/admin/users", new URLSearchParams({ page: String(page), per_page: "1000" }));
        const header = response.headers.get("x-total-count");
        if (page === 1 && header !== null && /^\d+$/.test(header)) total = Number(header);
        const { users }: { users: Account[] } = await response.json();
        if (!Array.isArray(users)) throw new Error("Invalid account response");
        for (const user of users) {
          if (withinDay(user.created_at)) newAccounts++;
          if (withinDay(user.last_sign_in_at)) signedIn++;
        }
        seen += users.length;
        if (!users.length || (total !== null && seen >= total)) break;
      }
    } catch {
      return { accounts: total, newAccounts: null, signedIn: null };
    }
    return { accounts: total ?? seen, newAccounts, signedIn };
  }

  async function count(table: string, params: URLSearchParams) {
    params.set("select", "*");
    const response = await request(`/rest/v1/${table}`, params, "HEAD");
    const total = response.headers.get("content-range")?.match(/\/(\d+)$/);
    return total ? Number(total[1]) : null;
  }

  function windowParams(field: string, start: string) {
    return new URLSearchParams([[field, `gte.${start}`], [field, `lt.${at}`]]);
  }

  // PostgREST can enforce a smaller page size than requested. Advance by the
  // actual length until an empty page; a timeout invalidates the whole metric.
  async function* rows<T>(table: string, params: URLSearchParams): AsyncGenerator<T> {
    params.set("limit", "1000");
    let offset = 0;
    while (!signal.aborted) {
      params.set("offset", String(offset));
      const response = await request(`/rest/v1/${table}`, params);
      const page: T[] = await response.json();
      if (!Array.isArray(page)) throw new Error("Invalid activity response");
      if (!page.length) return;
      yield* page;
      offset += page.length;
    }
    throw new Error("Activity source timed out");
  }

  async function countUploaders() {
    const params = windowParams("created_at", weekStart);
    params.set("select", "device_id,created_at");
    params.set("order", "created_at,id");
    const devices = new Set<string>();
    const dailyDevices = new Set<string>();
    for await (const row of rows<{ device_id: string; created_at: string }>("telemetry_batches", params)) {
      devices.add(row.device_id);
      if (withinDay(row.created_at)) dailyDevices.add(row.device_id);
    }
    return { uploaders: devices.size, uploaders24h: dailyDevices.size };
  }

  async function countGrades() {
    const params = windowParams("telemetry_matches.ingested_at", weekStart);
    params.set("select", "game_hash,shown_tiers,telemetry_matches!inner(telemetry_batches!inner(device_id))");
    params.set("shown_tiers", "not.is.null");
    params.set("order", "game_hash,round");
    type Grade = { game_hash: string; shown_tiers: string[]; telemetry_matches: { telemetry_batches: { device_id: string } } };
    const gamesByDevice = new Map<string, Set<string>>();
    for await (const row of rows<Grade>("telemetry_round_choices", params)) {
      if (!row.shown_tiers.some(Boolean)) continue;
      const device = row.telemetry_matches.telemetry_batches.device_id;
      const games = gamesByDevice.get(device) ?? new Set<string>();
      games.add(row.game_hash);
      gamesByDevice.set(device, games);
    }
    let gradedGames = 0;
    let repeatDevices = 0;
    for (const games of gamesByDevice.values()) {
      gradedGames += games.size;
      if (games.size > 1) repeatDevices++;
    }
    return { gradedGames, gradedDevices: gamesByDevice.size, repeatDevices };
  }

  const newAnonymousParams = windowParams("linked_at", dayStart);
  newAnonymousParams.set("kind", "eq.anonymous");
  const newLinkedParams = windowParams("linked_at", dayStart);
  newLinkedParams.set("kind", "neq.anonymous");
  const given = heavy ? Promise.resolve(heavy) : null;
  const [accounts, anonymous, linked, newAnonymous, newLinked, games24h, games7d, uploads, grades] = await Promise.all([
    countAccounts(),
    count("devices", new URLSearchParams({ kind: "eq.anonymous" })).catch(() => null),
    count("devices", new URLSearchParams({ kind: "neq.anonymous" })).catch(() => null),
    count("devices", newAnonymousParams).catch(() => null),
    count("devices", newLinkedParams).catch(() => null),
    given ? given.then((h) => h.games24h) : count("ingested_games", windowParams("ingested_at", dayStart)).catch(() => null),
    given ? given.then((h) => h.games7d) : count("ingested_games", windowParams("ingested_at", weekStart)).catch(() => null),
    given ?? countUploaders().catch(() => null),
    given ?? countGrades().catch(() => null),
  ]);
  return { at, ...accounts, anonymous, linked, newAnonymous, newLinked, games24h, games7d,
    uploaders: uploads?.uploaders ?? null, uploaders24h: uploads?.uploaders24h ?? null,
    gradedGames: grades?.gradedGames ?? null, gradedDevices: grades?.gradedDevices ?? null,
    repeatDevices: grades?.repeatDevices ?? null };
}

export type ActivitySource = { heavyAt: string; heavySource: "bigquery" | "supabase" };
const HEAVY_KEYS = ["games24h", "games7d", "uploaders", "uploaders24h", "gradedGames", "gradedDevices", "repeatDevices"] as const;

/**
 * The page's activity counts: accounts and device totals read live (cheap), upload and grade counts from the
 * fresh BigQuery copy, else from a live reading reused for up to 10 minutes. `heavyAt` says when those were read.
 */
export function activityLoader(read: typeof readLiveActivity = readLiveActivity, { freshMs = 10 * 60_000 } = {}) {
  let kept: { value: StoreActivity; at: string } | null = null;
  return async function load(now = new Date(), store: (now: Date) => Promise<OverlayStore | null> = readOverlayStore) {
    const copy = await store(now);
    if (copy) return { ...(await read(now, copy.activity)), heavyAt: copy.at, heavySource: "bigquery" as const };
    if (kept && now.getTime() - Date.parse(kept.at) < freshMs) {
      return { ...(await read(now, kept.value)), heavyAt: kept.at, heavySource: "supabase" as const };
    }
    const live = await read(now);
    const value = Object.fromEntries(HEAVY_KEYS.map((key) => [key, live[key]])) as StoreActivity;
    if (HEAVY_KEYS.every((key) => value[key] !== null)) kept = { value, at: live.at };
    return { ...live, heavyAt: live.at, heavySource: "supabase" as const };
  };
}

export const loadActivity = activityLoader();

import { supabaseServiceHeaders } from "@/lib/supabase/service-auth";
import { analyticsConfigured, analyticsRequester, type AnalyticsRequest } from "./google-analytics";

/**
 * How many people are on the website right now, for the owner's install globe.
 * The globe page can read Supabase but not Google Analytics, so the site server
 * copies the Analytics realtime counts into the single row of `site_live`
 * (supabase/migrations/20261208_site_live.sql) once a minute. Aggregate counts
 * only. A part Analytics did not answer is written as null, and when the total
 * is missing nothing is written, so the row's `updated_at` shows it went stale.
 */

type Row = { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] };
type Quota = { remaining?: number };
type Report = { rows?: Row[]; propertyQuota?: { tokensPerDay?: Quota; tokensPerHour?: Quota } } | null | undefined;

export type SiteLive = {
  /** Active users in the last 30 minutes: the number /admin/vitals shows. */
  active30: number;
  /** Active users in the last 5 minutes; null when Analytics did not answer. */
  active5: number | null;
  /** 30-minute active users per ISO country code, largest first; null when unanswered. */
  countries: [string, number][] | null;
  /** 30-minute active users Analytics placed in no country; null with `countries`. */
  unlocated: number | null;
};

const EVERY_MS = 60_000;
/** Realtime tokens left (the property's own quota, shared with /admin/vitals) below which the loop rests. */
const QUOTA_FLOOR = { day: 20_000, hour: 2_000 };
const QUOTA_REST_MS = 15 * 60_000;

function users(row: Row | undefined): number | null {
  const value = row?.metricValues?.[0]?.value;
  return value !== undefined && /^\d+$/.test(value) ? Number(value) : null;
}

/** Analytics leaves out rows with no users, so an answer without rows is 0; a row that cannot be read is a gap. */
function total(report: Report): number | null {
  if (!report || typeof report !== "object") return null;
  const rows = report.rows ?? [];
  if (!Array.isArray(rows) || rows.length > 1) return null;
  return rows.length ? users(rows[0]) : 0;
}

function byCountry(report: Report): Pick<SiteLive, "countries" | "unlocated"> {
  const gap = { countries: null, unlocated: null };
  if (!report || typeof report !== "object") return gap;
  const rows = report.rows ?? [];
  if (!Array.isArray(rows)) return gap;
  const counts = new Map<string, number>();
  let unlocated = 0;
  for (const row of rows) {
    const count = users(row);
    if (count === null) return gap;
    const code = row.dimensionValues?.[0]?.value ?? "";
    if (/^[A-Z]{2}$/.test(code)) counts.set(code, (counts.get(code) ?? 0) + count);
    else unlocated += count;
  }
  return { countries: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), unlocated };
}

function quotaLow(report: Report): boolean {
  const day = report?.propertyQuota?.tokensPerDay?.remaining;
  const hour = report?.propertyQuota?.tokensPerHour?.remaining;
  return (typeof day === "number" && day < QUOTA_FLOOR.day) || (typeof hour === "number" && hour < QUOTA_FLOOR.hour);
}

/** Three realtime reports: the 30-minute total (the call /admin/vitals makes), that total per country, and the last 5 minutes. */
export async function readSiteLive(request: AnalyticsRequest): Promise<{ row: SiteLive | null; quotaLow: boolean }> {
  const metrics = [{ name: "activeUsers" }];
  const [all, countries, five] = await Promise.allSettled([
    request<Report>("runRealtimeReport", { metrics, returnPropertyQuota: true }),
    request<Report>("runRealtimeReport", { dimensions: [{ name: "countryId" }], metrics, limit: 250 }),
    request<Report>("runRealtimeReport", { metrics, minuteRanges: [{ startMinutesAgo: 4, endMinutesAgo: 0 }] }),
  ]);
  const active30 = all.status === "fulfilled" ? total(all.value) : null;
  const low = all.status === "fulfilled" && quotaLow(all.value);
  if (active30 === null) return { row: null, quotaLow: low };
  return {
    row: {
      active30,
      active5: five.status === "fulfilled" ? total(five.value) : null,
      ...(countries.status === "fulfilled" ? byCountry(countries.value) : { countries: null, unlocated: null }),
    },
    quotaLow: low,
  };
}

/** Replaces the one row. Service role only: the table has no policies and no grants. */
export async function writeSiteLive(row: SiteLive, now = new Date()) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("site_live has no service access");
  const url = new URL("/rest/v1/site_live", base);
  url.search = "on_conflict=id";
  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
    headers: {
      ...supabaseServiceHeaders(key),
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      id: 1,
      updated_at: now.toISOString(),
      active_30m: row.active30,
      active_5m: row.active5,
      countries: row.countries,
      unlocated: row.unlocated,
    }),
  });
  if (!response.ok) throw new Error(`site_live write failed (${response.status})`);
}

/** One round: read Analytics, then write. Throws, having written nothing, when the total is missing. */
export async function siteLiveTick(request: AnalyticsRequest) {
  const { row, quotaLow: low } = await readSiteLive(request);
  if (!row) throw new Error("Analytics realtime gave no total");
  await writeSiteLive(row);
  return { written: true, quotaLow: low };
}

/** Only a serving site (never `next build`) that has Analytics and the service role; `WASFUN_SITE_LIVE=0` switches it off. */
export function siteLiveEnabled(): boolean {
  return process.env.WASFUN_SITE_LIVE !== "0"
    && process.env.NEXT_PHASE !== "phase-production-build"
    && analyticsConfigured()
    && Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Starts the once-a-minute loop in this server process (called from
 * src/instrumentation.ts). The timers never keep the process alive, rounds do
 * not overlap, and a problem is logged once when it starts and once when it
 * ends, by message only (an Analytics error object carries the request's token).
 */
export function startSiteLive(): boolean {
  const state = globalThis as { __wasfunSiteLive?: boolean };
  if (state.__wasfunSiteLive || !siteLiveEnabled()) return false;
  state.__wasfunSiteLive = true;
  let busy = false;
  let restUntil = 0;
  let problem = "";
  const round = async () => {
    if (busy || Date.now() < restUntil) return;
    busy = true;
    try {
      const { quotaLow: low } = await siteLiveTick(await analyticsRequester());
      if (low) restUntil = Date.now() + QUOTA_REST_MS;
      if (problem) console.info("[site-live] writing again");
      problem = "";
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      if (message !== problem) console.error(`[site-live] ${message}`);
      problem = message;
    } finally {
      busy = false;
    }
  };
  setTimeout(round, 5_000).unref();
  setInterval(round, EVERY_MS).unref();
  return true;
}

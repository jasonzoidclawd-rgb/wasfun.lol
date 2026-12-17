import { supabaseServiceHeaders } from "@/lib/supabase/service-auth";
/**
 * /admin/vitals #live: the installs globe's numbers (owner request 2026-12-08). Only aggregates
 * leave this module: places (country, Cloudflare region and city at its installs' mean point on the
 * 0.1° grid the upload route rounds to) with install counts, never a device id, token or batch.
 *
 * Same definitions as the globe artifact's live query (project files
 * overlay-installs-3d-2026-12-07/carbon/live.sql), computed here from rows because PostgREST
 * cannot run that SELECT:
 * - an install is one `devices` row;
 * - its last upload is max(telemetry_batches.created_at). devices.last_seen_at is not used:
 *   on 2026-12-08 it differed from that maximum by more than 2 minutes for 4 devices that
 *   uploaded in the last 7 days (up to 5.3 h), and it is empty for 39 devices that did upload;
 * - online = last upload within 30 minutes (an estimate: the overlay has no heartbeat and
 *   uploads about once a minute only while the League client is open and not in a game),
 *   "now" = within 5 minutes, d1 = within 24 hours, wk = 24 hours to 7 days.
 * Website visitors come from the one site_live row (src/lib/vitals/site-live.ts writes it).
 */

export type GlobePlace = [
  country: string, region: string | null, city: string | null, lat: number | null, lon: number | null,
  installs: number, d1: number, wk: number, online: number, online5: number,
];
export type GlobeUnlocated = { n: number; never: number; d1: number; wk: number; on: number; on5: number };
/** The site_live row as the globe reads it: `a5`, `c` or `un` null when Analytics did not answer that part. */
export type GlobeSite = { at: number; a30: number; a5: number | null; c: [string, number][] | null; un: number | null };
export type GlobeData = {
  /** Server time of the reading, ms since epoch. */
  now: number;
  total: number;
  unk: GlobeUnlocated;
  c: GlobePlace[];
  /** null: no site_live row (or it could not be read). */
  site: GlobeSite | null;
};

export type GlobeDevice = {
  id: string; country: string | null; region_code: string | null; city: string | null;
  lat: number | string | null; lon: number | string | null;
};

const MINUTE = 60_000;
const DAY = 86_400_000;

const coordinate = (value: number | string | null, limit: number) => {
  if (value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
};

/** Groups devices into places and counts each recency band, like live.sql. */
export function aggregateGlobe(devices: GlobeDevice[], lastUpload: ReadonlyMap<string, number>, now: number): Omit<GlobeData, "site"> {
  const unk: GlobeUnlocated = { n: 0, never: 0, d1: 0, wk: 0, on: 0, on5: 0 };
  const places = new Map<string, GlobePlace>();
  const points = new Map<string, { lat: number; lon: number; n: number }>();
  for (const device of devices) {
    const last = lastUpload.get(device.id);
    const age = last === undefined ? Infinity : now - last;
    const on5 = age <= 5 * MINUTE, on30 = age <= 30 * MINUTE, d1 = age <= DAY, wk = !d1 && age <= 7 * DAY;
    const country = device.country?.trim().toUpperCase() || null;
    if (!country) {
      unk.n++;
      if (last === undefined) unk.never++;
      if (d1) unk.d1++;
      if (wk) unk.wk++;
      if (on30) unk.on++;
      if (on5) unk.on5++;
      continue;
    }
    const lat = coordinate(device.lat, 90), lon = coordinate(device.lon, 180);
    // One place per named city: Cloudflare gives installs in one city points up to ~0.1 degree apart
    // (Dec 16: Seoul came out as three places, 3 + 2 + 1). The city sits at its installs' mean point,
    // still on the 0.1-degree grid. A row without a city stays keyed by its own point.
    const city = device.city?.trim() || null;
    const key = JSON.stringify(city ? [country, device.region_code, city] : [country, device.region_code, null, lat, lon]);
    const place = places.get(key) ?? [country, device.region_code, city, lat, lon, 0, 0, 0, 0, 0];
    if (city && lat !== null && lon !== null) {
      const sum = points.get(key) ?? { lat: 0, lon: 0, n: 0 };
      sum.lat += Math.round(lat * 10); sum.lon += Math.round(lon * 10); sum.n++;
      points.set(key, sum);
      place[3] = Math.round(sum.lat / sum.n) / 10;
      place[4] = Math.round(sum.lon / sum.n) / 10;
    }
    place[5]++;
    if (d1) place[6]++;
    if (wk) place[7]++;
    if (on30) place[8]++;
    if (on5) place[9]++;
    places.set(key, place);
  }
  const text = (value: string | number | null) => value === null ? "" : String(value);
  const c = [...places.values()].sort((a, b) => b[5] - a[5] || a[0].localeCompare(b[0]) ||
    text(a[1]).localeCompare(text(b[1])) || text(a[2]).localeCompare(text(b[2])) ||
    (a[3] ?? 0) - (b[3] ?? 0) || (a[4] ?? 0) - (b[4] ?? 0));
  return { now, total: devices.length, unk, c };
}

/** The site_live row in the globe's shape; anything malformed is null rather than a guessed zero. */
export function readSiteRow(row: unknown): GlobeSite | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const at = Date.parse(String(r.updated_at));
  const count = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
  const a30 = count(r.active_30m);
  if (!Number.isFinite(at) || a30 === null) return null;
  const countries = Array.isArray(r.countries)
    ? r.countries.filter((entry): entry is [string, number] =>
      Array.isArray(entry) && /^[A-Z]{2}$/.test(String(entry[0])) && count(entry[1]) !== null)
    : null;
  return { at, a30, a5: count(r.active_5m), c: countries, un: count(r.unlocated) };
}

type Request = (path: string, params: URLSearchParams) => Promise<unknown[]>;

function supabaseRequest(): Request | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  return async (path, params) => {
    const url = new URL(path, base);
    url.search = params.toString();
    const response = await fetch(url, {
      cache: "no-store", signal: AbortSignal.timeout(15_000),
      headers: { ...supabaseServiceHeaders(key) },
    });
    if (!response.ok) throw new Error(`Supabase ${path} answered ${response.status}`);
    const body = await response.json();
    if (!Array.isArray(body)) throw new Error(`Supabase ${path} gave no rows`);
    return body;
  };
}

/** Every row a query matches, page by page (PostgREST may serve fewer than asked for). */
async function allRows(request: Request, path: string, params: URLSearchParams) {
  const out: unknown[] = [];
  params.set("limit", "1000");
  for (let offset = 0; ; ) {
    params.set("offset", String(offset));
    const page = await request(path, params);
    if (!page.length) return out;
    out.push(...page);
    offset += page.length;
    if (out.length > 2_000_000) throw new Error("telemetry_batches is larger than the globe reads");
  }
}

/**
 * Last upload per device, kept between requests: a full read of telemetry_batches (about 20k rows on
 * 2026-12-08) at most every 30 minutes, and in between only rows newer than the last read minus a
 * 5-minute overlap, so a row committed late is still seen. Rows are never deleted between full reads
 * in a way that matters here: the full read replaces the map.
 */
const FULL_EVERY = 30 * MINUTE;
const OVERLAP = 5 * MINUTE;
type UploadCache = { full: number; readFrom: number; last: Map<string, number> };
let cache: UploadCache | null = null;
let inFlight: Promise<UploadCache> | null = null;

async function readUploads(request: Request, now: number): Promise<UploadCache> {
  const full = !cache || now - cache.full >= FULL_EVERY;
  const params = new URLSearchParams({ select: "device_id,created_at", order: "created_at,id" });
  if (!full && cache) params.set("created_at", `gte.${new Date(cache.readFrom - OVERLAP).toISOString()}`);
  const rows = await allRows(request, "/rest/v1/telemetry_batches", params) as { device_id: string; created_at: string }[];
  const last = full || !cache ? new Map<string, number>() : new Map(cache.last);
  for (const { device_id, created_at } of rows) {
    const time = Date.parse(created_at);
    if (!device_id || !Number.isFinite(time)) continue;
    if (!(time <= (last.get(device_id) ?? -Infinity))) last.set(device_id, time);
  }
  return { full: full ? now : cache!.full, readFrom: now, last };
}

/** For tests: forget the kept upload map. */
export function resetInstallGlobeCache() { cache = null; inFlight = null; }

/** Reads devices, uploads and site_live; throws when Supabase is not configured or does not answer. */
export async function loadInstallGlobe(now = Date.now(), request = supabaseRequest()): Promise<GlobeData> {
  if (!request) throw new Error("Supabase is not configured on this server");
  const uploads = inFlight ?? (inFlight = readUploads(request, now)
    .then((next) => (cache = next))
    .finally(() => { inFlight = null; }));
  const [devices, upload, site] = await Promise.all([
    allRows(request, "/rest/v1/devices", new URLSearchParams({ select: "id,country,region_code,city,lat,lon", order: "id" })) as Promise<GlobeDevice[]>,
    uploads,
    request("/rest/v1/site_live", new URLSearchParams({ select: "updated_at,active_30m,active_5m,countries,unlocated", id: "eq.1" }))
      .then((rows) => readSiteRow(rows[0])).catch(() => null),
  ]);
  return { ...aggregateGlobe(devices, upload.last, now), site };
}

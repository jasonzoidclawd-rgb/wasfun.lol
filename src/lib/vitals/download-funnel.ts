/**
 * /admin/vitals #downloads-by-country (owner request 2026-12-17: "these should be reflected in
 * vitals otherwise its going to be hard for me to make decisions"). One row per country, each
 * column from its own source and window, never combined into a rate:
 * - download clicks: GA4 `overlay_cta_click` events and users in the selected range (browsers
 *   that load Google Analytics only; GTM/GA is likely blocked in mainland China, unverified);
 * - website downloads: overlay_download_counts (migration 20261217) in the selected range,
 *   counted by the site's own download routes; GitHub-served downloads have no country;
 * - installs: `devices` rows by their last known country, all time.
 * - Cloudflare requests (served / stopped by a security rule), last 7 days, only when a
 *   Zone Analytics read token is configured.
 * A country a source did not report is null (shown "—"), never a zero.
 */
import { addDays, lastCompleteDay } from "./behavior";
import { analyticsConfigured, analyticsRequester } from "./google-analytics";
import { createServiceClient } from "@/lib/entitlements/server";

type Row = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
export type Clicks = { events: number; users: number };
export type SiteCounts = { installer: number; update: number; manifest: number };
export type EdgeCounts = { served: number; stopped: number };
export type FunnelRow = {
  code: string;
  clickEvents: number | null; clickUsers: number | null;
  siteInstallers: number | null; siteUpdates: number | null; siteChecks: number | null;
  devices: number | null;
  edgeServed?: number | null; edgeStopped?: number | null;
};
type Lane = "ok" | "not-connected" | "unavailable";
export type DownloadFunnel = {
  start: string; end: string;
  clicks: Lane; site: Lane | "empty"; devices: Lane; edge: Lane;
  unlocatedDevices: number | null;
  rows: FunnelRow[];
};

const COUNTRY = /^[A-Z]{2}$/;
const whole = (value: string | undefined) => value && /^\d+$/.test(value) ? Number(value) : null;

export function gaClicksByCountry(report: { rows?: Row[] } | undefined): Map<string, Clicks> {
  const out = new Map<string, Clicks>();
  for (const row of report?.rows ?? []) {
    const code = row.dimensionValues?.[0]?.value ?? "";
    const events = whole(row.metricValues?.[0]?.value);
    const users = whole(row.metricValues?.[1]?.value);
    if (COUNTRY.test(code) && events !== null && users !== null) out.set(code, { events, users });
  }
  return out;
}

export function countSiteDownloads(rows: { country: string; kind: string; n: number }[]): Map<string, SiteCounts> {
  const out = new Map<string, SiteCounts>();
  for (const { country, kind, n } of rows) {
    if (!COUNTRY.test(country) || !(kind === "installer" || kind === "update" || kind === "manifest")) continue;
    const counts = out.get(country) ?? { installer: 0, update: 0, manifest: 0 };
    counts[kind] += n;
    out.set(country, counts);
  }
  return out;
}

export function countDevices(rows: { country: string | null }[]) {
  const byCountry = new Map<string, number>();
  let unlocated = 0;
  for (const { country } of rows) {
    const code = country?.trim().toUpperCase() ?? "";
    if (COUNTRY.test(code)) byCountry.set(code, (byCountry.get(code) ?? 0) + 1);
    else unlocated++;
  }
  return { byCountry, unlocated };
}

/** Cloudflare `httpRequestsAdaptiveGroups` rows grouped by country and security action. */
export function edgeByCountry(groups: { count: number; dimensions: { clientCountryName: string; securityAction: string } }[]) {
  const passed = new Set(["unknown", "", "allow", "skip", "log"]);
  const out = new Map<string, EdgeCounts>();
  for (const { count, dimensions: { clientCountryName: code, securityAction } } of groups) {
    if (!COUNTRY.test(code) || !Number.isInteger(count)) continue;
    const counts = out.get(code) ?? { served: 0, stopped: 0 };
    counts[passed.has(securityAction) ? "served" : "stopped"] += count;
    out.set(code, counts);
  }
  return out;
}

export function mergeFunnel({ clicks, site, devices, edge }: {
  clicks: Map<string, Clicks> | null; site: Map<string, SiteCounts> | null;
  devices: Map<string, number> | null; edge?: Map<string, EdgeCounts> | null;
}): FunnelRow[] {
  const codes = new Set([...(clicks?.keys() ?? []), ...(site?.keys() ?? []), ...(devices?.keys() ?? []), ...(edge?.keys() ?? [])]);
  const rows = [...codes].map((code): FunnelRow => {
    const click = clicks?.get(code), counts = site?.get(code), e = edge?.get(code);
    return {
      code,
      clickEvents: click?.events ?? null, clickUsers: click?.users ?? null,
      siteInstallers: counts?.installer ?? null, siteUpdates: counts?.update ?? null, siteChecks: counts?.manifest ?? null,
      devices: devices?.get(code) ?? null,
      ...(edge ? { edgeServed: e?.served ?? null, edgeStopped: e?.stopped ?? null } : {}),
    };
  });
  const key = (row: FunnelRow) => [row.clickEvents ?? -1, row.siteInstallers ?? -1, row.devices ?? -1, row.edgeServed ?? -1];
  return rows.sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i];
    return a.code.localeCompare(b.code);
  });
}

async function readClicks(start: string, end: string) {
  if (!analyticsConfigured()) return null;
  const request = await analyticsRequester();
  const report = await request<{ rows?: Row[] }>("runReport", {
    dateRanges: [{ startDate: start, endDate: end }],
    dimensions: [{ name: "countryId" }],
    metrics: [{ name: "eventCount" }, { name: "totalUsers" }],
    dimensionFilter: { filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: "overlay_cta_click" } } },
    limit: 250,
  });
  return gaClicksByCountry(report);
}

function supabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function readSite(start: string) {
  const { data, error } = await createServiceClient().from("overlay_download_counts")
    .select("country,kind,n").gte("day", start).range(0, 9999).abortSignal(AbortSignal.timeout(5_000));
  if (error) throw error;
  return data as { country: string; kind: string; n: number }[];
}

async function readDevices() {
  const { data, error } = await createServiceClient().from("devices")
    .select("country").range(0, 49_999).abortSignal(AbortSignal.timeout(5_000));
  if (error) throw error;
  return countDevices(data as { country: string | null }[]);
}

/** Last 7 days of Cloudflare requests by country; needs a token with Zone Analytics read. */
async function readEdge(now = new Date()) {
  const token = process.env.WASFUN_CLOUDFLARE_ANALYTICS_TOKEN?.trim();
  const zone = process.env.WASFUN_CLOUDFLARE_ZONE_ID?.trim();
  if (!token || !zone) return null;
  const query = `query($zone:String!,$since:Time!,$until:Time!){viewer{zones(filter:{zoneTag:$zone}){r:httpRequestsAdaptiveGroups(limit:5000,filter:{datetime_geq:$since,datetime_lt:$until,requestSource:"eyeball"}){count dimensions{clientCountryName securityAction}}}}}`;
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(8_000),
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables: { zone, since: new Date(now.getTime() - 7 * 86400_000).toISOString(), until: now.toISOString() } }),
  });
  const body = await response.json() as { errors?: unknown[]; data?: { viewer?: { zones?: { r?: Parameters<typeof edgeByCountry>[0] }[] } } };
  const groups = body.data?.viewer?.zones?.[0]?.r;
  if (!response.ok || body.errors?.length || !groups) throw new Error("Cloudflare analytics unavailable");
  return edgeByCountry(groups);
}

const lane = <T>(result: PromiseSettledResult<T | null>): Lane =>
  result.status === "rejected" ? "unavailable" : result.value === null ? "not-connected" : "ok";
const value = <T>(result: PromiseSettledResult<T | null>) => result.status === "fulfilled" ? result.value : null;

export async function loadDownloadFunnel(days: 7 | 30 | 90): Promise<DownloadFunnel> {
  const end = lastCompleteDay();
  const start = addDays(end, 1 - days);
  const db = supabaseConfigured();
  const [clicks, site, devices, edge] = await Promise.allSettled([
    readClicks(start, end),
    db ? readSite(start) : Promise.resolve(null),
    db ? readDevices() : Promise.resolve(null),
    readEdge(),
  ]);
  const siteRows = value(site);
  const deviceCounts = value(devices);
  return {
    start, end,
    clicks: lane(clicks),
    site: siteRows && siteRows.length === 0 ? "empty" : lane(site),
    devices: lane(devices),
    edge: lane(edge),
    unlocatedDevices: deviceCounts?.unlocated ?? null,
    rows: mergeFunnel({
      clicks: value(clicks),
      site: siteRows?.length ? countSiteDownloads(siteRows) : null,
      devices: deviceCounts?.byCountry ?? null,
      edge: value(edge),
    }),
  };
}

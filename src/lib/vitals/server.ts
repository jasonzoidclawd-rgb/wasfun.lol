import { combineGoogleAnalytics, loadGoogleAnalyticsHistorical, loadGoogleAnalyticsRealtime } from "./google-analytics";
import { clearBehaviorCache, loadBehaviorAndRetention, SITE_CHANGES } from "./behavior";
import { loadDemographics } from "./demographics";
import { GUIDE_SLUGS } from "@/lib/augments/augment-guides";
import { verifiedInteractionEntries } from "@/lib/augments/verified-interactions";
import { collectContentDrift } from "./content-drift";
import { buildSearchLoop } from "./search-loop";
import { readAugmentsFile } from "@/lib/data/read-public-file";
import { readFile } from "node:fs/promises";
import { loadActivity } from "./activity";
import { loadRevenue } from "./revenue";
import { loadChannels } from "./channels";
import { loadOverlayData } from "./overlay-data";
import { loadDownloadFunnel } from "./download-funnel";
import { readReports } from "./reports";
import { ttlCache } from "./overview";
import { adUnitId, adsensePublisherId } from "@/lib/ads/adsense";
import { checkoutEnabled } from "@/lib/billing/config";
import { createServiceClient } from "@/lib/entitlements/server";

const reportsUrl = "https://api.github.com/repos/jasonzoidclawd-rgb/wasfun.lol/issues/237/comments";
const releasesUrl = "https://api.github.com/repos/jasonzoidclawd-rgb/wasfun.lol-releases/releases?per_page=100";

async function github<T>(url: string, token?: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error("GitHub source unavailable");
  return response.json();
}

async function reports() {
  const token = process.env.WASFUN_VITALS_GITHUB_TOKEN?.trim() || process.env.FEEDBACK_GITHUB_TOKEN?.trim();
  // The self-hosted report job publishes a private, atomic copy after each
  // collection. The web process needs no GitHub credential to read it.
  try {
    const data = JSON.parse(await readFile("/opt/wasfun/shared/vitals/reports.json", "utf8"));
    const history = readReports(data);
    if (history.latest) return history;
  } catch {
    // Other deployments can read the same reports with an Issues read token.
  }
  if (!token) return null;
  const recent = new Date(Date.now() - 120 * 86400_000).toISOString();
  const url = `${reportsUrl}?per_page=100&since=${encodeURIComponent(recent)}`;
  const comments = await github<Parameters<typeof readReports>[0]>(url, token);
  for (let page = 2; comments.length === (page - 1) * 100; page++) {
    comments.push(...await github<Parameters<typeof readReports>[0]>(`${url}&page=${page}`, token));
  }
  return readReports(comments);
}

async function releases() {
  type Release = { tag_name: string; published_at: string; draft: boolean; assets: { name: string; download_count: number }[] };
  const items = (await github<Release[]>(releasesUrl)).filter((item) => !item.draft);
  return items.map(({ tag_name, published_at, assets }) => ({
    version: tag_name.replace(/^overlay-/, ""), published: published_at,
    windows: assets.filter(({ name }) => /\.(exe|msi)$/.test(name)).reduce((n, a) => n + a.download_count, 0),
    mac: assets.filter(({ name }) => /\.(zip|dmg)$/.test(name)).reduce((n, a) => n + a.download_count, 0),
    updateRequests: assets.find(({ name }) => name === "latest.json")?.download_count ?? 0,
  })).sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
}

async function subscriptions() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const { count, error } = await createServiceClient()
    .from("billing_subscriptions").select("*", { head: true, count: "exact" })
    .eq("status", "active").abortSignal(AbortSignal.timeout(5_000));
  if (error) throw error;
  return count;
}

async function readPipeline() {
  type Pipeline = { overall: string; generated_at: string; structural: { patch: string };
    statistics?: { patch?: string; observed_at?: string; augment_stats?: { provider?: string } }; degraded_lanes?: string[] };
  return JSON.parse(await readFile("public/data/pipeline-status.json", "utf8")) as Pipeline;
}

async function readCatalogAndDrift() {
  const { augments } = await readAugmentsFile<{ augments: { slug: string; augmentId?: string; wikiDescription?: string }[] }>();
  const drift = collectContentDrift(augments);
  return { catalogSlugs: new Set(augments.map((a) => a.slug)), drift };
}

const TEN_MIN_MS = 10 * 60_000;
const cacheKey = (days: 7 | 30 | 90, country?: string) => `${days}:${country ?? ""}`;

const releasesCache = ttlCache(
  TEN_MIN_MS,
  () => releases().catch(() => null),
  (value) => value !== null,
);
const revenueCache = ttlCache(
  TEN_MIN_MS,
  (days: 7 | 30 | 90) => loadRevenue(days),
  (value) => value.adsense.status === "ok" || value.paddle.status === "ok" || value.stripe.status === "ok",
);
const gaHistoryCache = ttlCache(
  TEN_MIN_MS,
  (key: string) => {
    const [d, country] = key.split(":");
    return loadGoogleAnalyticsHistorical(Number(d) as 7 | 30 | 90, country || undefined);
  },
  (value) => value.status === "ok",
);
const channelsCache = ttlCache(
  TEN_MIN_MS,
  (days: 7 | 30 | 90) => loadChannels(days),
  (value) => value.traffic.status === "ok" || value.file !== null,
);
const demographicsCache = ttlCache(
  TEN_MIN_MS,
  (days: 7 | 30 | 90) => loadDemographics(days),
  (value) => value.status === "ok",
);
const funnelCache = ttlCache(
  TEN_MIN_MS,
  (days: 7 | 30 | 90) => loadDownloadFunnel(days),
  (value) => value.clicks === "ok" || value.site === "ok" || value.devices === "ok",
);

export function clearVitalsCache(): void {
  releasesCache.clear();
  revenueCache.clear();
  gaHistoryCache.clear();
  channelsCache.clear();
  demographicsCache.clear();
  funnelCache.clear();
  clearBehaviorCache();
}

export async function loadVitals(days: 7 | 30 | 90, country?: string, options?: { fresh?: boolean }) {
  const fresh = options?.fresh ?? false;
  const [history, downloads, pipeline, deployment, activeSubscriptions, activity, revenue, gaRealtime, gaHistorical, catalogDrift, [behavior, retention], channels, demographics, overlayData, downloadFunnel] = await Promise.all([
    reports().catch(() => null),
    releasesCache.get("all", fresh),
    readPipeline().catch(() => null),
    readFile("public/.well-known/wasfun-release.txt", "utf8").then((value) => value.trim().split("\n")).catch(() => null),
    subscriptions().catch(() => null),
    loadActivity(),
    revenueCache.get(days, fresh),
    loadGoogleAnalyticsRealtime(),
    gaHistoryCache.get(cacheKey(days, country), fresh),
    readCatalogAndDrift().catch(() => null),
    loadBehaviorAndRetention(days, { fresh }),
    channelsCache.get(days, fresh),
    demographicsCache.get(days, fresh),
    loadOverlayData(),
    funnelCache.get(days, fresh),
  ]);
  const googleAnalytics = combineGoogleAnalytics(gaRealtime, gaHistorical);
  const hiddenGuides = catalogDrift ? catalogDrift.drift.hiddenGuideLabels : null;
  const contentDrift = catalogDrift ? { driftedCount: catalogDrift.drift.driftedCount, items: catalogDrift.drift.items } : null;
  const searchLoop = buildSearchLoop({
    google: history?.traffic?.google ?? null,
    guideSlugs: new Set(GUIDE_SLUGS),
    interactionSlugs: new Set(Object.keys(verifiedInteractionEntries())),
    catalogSlugs: catalogDrift?.catalogSlugs ?? new Set(),
    ledger: SITE_CHANGES,
  });
  const adsConfigured = process.env.NEXT_PUBLIC_ADS_ENABLED === "true" &&
    Boolean(adUnitId(process.env.NEXT_PUBLIC_ADSENSE_SLOT) && adsensePublisherId(process.env.NEXT_PUBLIC_ADSENSE_CLIENT));
  return { history, downloads, pipeline, deployment, activeSubscriptions, activity, revenue, googleAnalytics, hiddenGuides, contentDrift, searchLoop, behavior, retention, channels, demographics, overlayData, downloadFunnel, checkout: checkoutEnabled(), adsConfigured };
}

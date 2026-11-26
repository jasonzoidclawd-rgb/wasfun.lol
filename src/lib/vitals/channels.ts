import { readFile } from "node:fs/promises";
import { DONATE_HOSTS, donateHref } from "@/lib/donate/config";
import { analyticsConfigured, analyticsRequester } from "./google-analytics";
import { addDays, GA_FIRST_DAY, lastCompleteDay } from "./behavior";
import sources from "./channel-sources.json";

/**
 * /admin/vitals #channels: WASFUN.LOL's own channels, the Shorts on them, the project
 * lead, the Android app and the donate button. Two kinds of source, never mixed:
 * - the collector's file (scripts/sync_vitals_channels.py, twice a day on the Mini):
 *   Discord's invite API, YouTube's channel page and RSS feed, GitHub (lead reports, Android build);
 * - GA4, read live: outbound clicks from the site to each channel, and sessions that arrived
 *   from each platform.
 * Anything neither can read is a named gap, never a zero.
 */

export const CHANNELS_FILE = "/opt/wasfun/shared/vitals/channels.json";

export type Channel = (typeof sources.channels)[number];
export const CHANNELS: Channel[] = sources.channels;
export const REFERRERS = sources.referrers;

type Row = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };

const value = (row: Row, index = 0) => {
  const n = Number(row.metricValues?.[index]?.value ?? "");
  return Number.isFinite(n) ? n : 0;
};

/** Which channel (or "donate") an outbound link URL goes to; null for any other site. */
export function linkTarget(url: string): string | null {
  const lower = url.trim().toLowerCase();
  const channel = CHANNELS.find(({ match }) => match.some((part) => lower.includes(part)));
  if (channel) return channel.id;
  try {
    if (DONATE_HOSTS.has(new URL(lower.startsWith("http") ? lower : `https://${lower}`).hostname)) return "donate";
  } catch {
    // not a URL
  }
  return null;
}

/** Outbound clicks per channel id (and "donate") from GA4 linkUrl × eventCount rows. */
export function clicksByTarget(rows: Row[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const target = linkTarget(row.dimensionValues?.[0]?.value ?? "");
    if (target) out[target] = (out[target] ?? 0) + value(row);
  }
  return out;
}

/** Which platform a GA4 session source is; null for every other source. */
export function referrerOf(source: string): string | null {
  const lower = source.trim().toLowerCase().replace(/^www\./, "");
  return REFERRERS.find(({ sources }) => sources.includes(lower))?.id ?? null;
}

export type Arrivals = { sessions: number; engaged: number; ours: number; sources: string[] };

/**
 * The utm_campaign on every link WASFUN.LOL posts that points back to the site
 * (wasfun-shorts on the Shorts' descriptions, since 2026-11-26). A session whose
 * campaign starts with it came from one of our own posts.
 */
export const OUR_CAMPAIGN_PREFIX = "wasfun-";

/** Sessions (engaged, and from our own tagged links) per platform from GA4 sessionSource × sessionCampaignName rows. */
export function arrivalsByPlatform(rows: Row[]): Record<string, Arrivals> {
  const out: Record<string, Arrivals> = {};
  for (const row of rows) {
    const source = row.dimensionValues?.[0]?.value ?? "";
    const id = referrerOf(source);
    if (!id) continue;
    const item = out[id] ??= { sessions: 0, engaged: 0, ours: 0, sources: [] };
    item.sessions += value(row, 0);
    item.engaged += value(row, 1);
    if ((row.dimensionValues?.[1]?.value ?? "").startsWith(OUR_CAMPAIGN_PREFIX)) item.ours += value(row, 0);
    if (!item.sources.includes(source)) item.sources.push(source);
  }
  return out;
}

export type SiteTraffic =
  | { status: "not-connected" | "unavailable" }
  | { status: "ok"; start: string; end: string; clicks: Record<string, number>; arrivals: Record<string, Arrivals> };

export async function loadChannelTraffic(days: 7 | 30 | 90, now = new Date()): Promise<SiteTraffic> {
  if (!analyticsConfigured()) return { status: "not-connected" };
  try {
    const request = await analyticsRequester();
    const end = lastCompleteDay(now);
    const start = [addDays(end, -(days - 1)), GA_FIRST_DAY].sort().at(-1)!;
    const dateRanges = [{ startDate: start, endDate: end }];
    const { reports } = await request<{ reports: { rows?: Row[] }[] }>("batchRunReports", {
      requests: [
        // GA4's enhanced-measurement outbound click carries the link's URL
        { dateRanges, dimensions: [{ name: "linkUrl" }], metrics: [{ name: "eventCount" }], limit: 1000,
          dimensionFilter: { filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: "click" } } } },
        { dateRanges, dimensions: [{ name: "sessionSource" }, { name: "sessionCampaignName" }], metrics: [{ name: "sessions" }, { name: "engagedSessions" }], limit: 1000 },
      ],
    });
    return { status: "ok", start, end, clicks: clicksByTarget(reports[0]?.rows ?? []), arrivals: arrivalsByPlatform(reports[1]?.rows ?? []) };
  } catch {
    return { status: "unavailable" };
  }
}

// --- the collector's file -------------------------------------------------------------------

export type Video = { id: string | null; title: string | null; published: string | null; views: number | null; likes: number | null };
export type YouTubeReading = {
  at: string; handle: string; channel_id: string; videos: number | null; entries: Video[];
  subscribers?: number | null; subscribers_hidden?: boolean; channel_views?: number | null;
};
export type DiscordReading = { at: string; guild: string | null; members: number; online: number };
export type LeadRun = {
  run: string; at: string | null; url: string | null; cost_usd: number | null; billed: boolean;
  auth: string | null; exit: number | null; turns: number | null; minutes: number | null; reported: boolean;
};
export type LeadReading = { at: string; issue: number; runs: LeadRun[] };
export type AndroidReading = { at: string; latest: { status: string | null; conclusion: string | null; at: string | null; sha: string; url: string | null } | null };
export type HistoryPoint = { day: string; discord_members?: number; youtube_feed_views?: Record<string, number>; youtube_subscribers?: Record<string, number> };

export type ChannelsFile = {
  generated_at: string;
  sources: Record<string, unknown>;
  errors: Record<string, { at: string; error: string }>;
  history: HistoryPoint[];
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** The collector's file, or null when it is missing or not its shape. */
export function readChannelsFile(data: unknown): ChannelsFile | null {
  if (!isObject(data) || !isTime(data.generated_at) || !isObject(data.sources)) return null;
  const errors = isObject(data.errors) ? data.errors as ChannelsFile["errors"] : {};
  const history = Array.isArray(data.history) ? data.history.filter((p): p is HistoryPoint => isObject(p) && typeof p.day === "string") : [];
  return { generated_at: data.generated_at, sources: data.sources, errors, history };
}

export function discordOf(file: ChannelsFile | null): DiscordReading | null {
  const d = file?.sources.discord;
  return isObject(d) && isTime(d.at) && typeof d.members === "number" && typeof d.online === "number" ? d as DiscordReading : null;
}

export function youtubeOf(file: ChannelsFile | null, id: string): YouTubeReading | null {
  const y = file?.sources[id];
  return isObject(y) && isTime(y.at) && typeof y.channel_id === "string" && Array.isArray(y.entries) ? y as YouTubeReading : null;
}

export function leadOf(file: ChannelsFile | null): LeadReading | null {
  const l = file?.sources.lead;
  return isObject(l) && isTime(l.at) && typeof l.issue === "number" && Array.isArray(l.runs) ? l as LeadReading : null;
}

export function androidOf(file: ChannelsFile | null): AndroidReading | null {
  const a = file?.sources.android;
  return isObject(a) && isTime(a.at) ? a as AndroidReading : null;
}

/** Runs and billed API dollars (Claude Code's own estimates) in one UTC month, from the lead's reports. */
export function leadMonth(runs: LeadRun[], month: string) {
  const inMonth = runs.filter(({ run }) => `${run.slice(0, 4)}-${run.slice(4, 6)}` === month);
  const billed = inMonth.filter(({ billed }) => billed);
  return {
    runs: inMonth.length,
    failed: inMonth.filter(({ exit }) => exit !== 0).length,
    usd: billed.reduce((sum, { cost_usd }) => sum + (cost_usd ?? 0), 0),
    // a billed run whose report shows no cost: the dollar total is then a lower bound
    missingCost: billed.filter(({ cost_usd }) => cost_usd === null).length,
  };
}

/** The earliest history point on or after `since` that has a Discord member count. */
export function discordSince(history: HistoryPoint[], since: string): HistoryPoint | null {
  return history.find((point) => point.day >= since && typeof point.discord_members === "number") ?? null;
}

export type ChannelsReading = {
  file: ChannelsFile | null;
  traffic: SiteTraffic;
  donate: { on: boolean; host: string | null };
};

export async function loadChannels(days: 7 | 30 | 90): Promise<ChannelsReading> {
  const [file, traffic] = await Promise.all([
    readFile(CHANNELS_FILE, "utf8").then((text) => readChannelsFile(JSON.parse(text))).catch(() => null),
    loadChannelTraffic(days),
  ]);
  const href = donateHref();
  return { file, traffic, donate: { on: href !== null, host: href ? new URL(href).hostname : null } };
}

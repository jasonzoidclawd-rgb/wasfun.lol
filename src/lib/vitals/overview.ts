import { formatDecimal } from "@/lib/i18n/format-decimal";
import type { TemplateBehavior } from "./behavior";
import type { DemographicsReading } from "./demographics";
import type { FunnelRow } from "./download-funnel";
import type { OverlayData } from "./overlay-data";
import type { GoogleDailyPoint, Metric } from "./reports";
import type { AdYield } from "./ad-yield";

const GA_FIRST_DAY = "2026-11-21";
const MIN_SAMPLE = 30;
const MONTHLY_VISITOR_GOAL = 10_000;
const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function ttlCache<K, V>(
  ttlMs: number,
  load: (key: K) => Promise<V>,
  shouldCache: (value: V) => boolean = () => true,
  now: () => number = () => Date.now(),
) {
  const entries = new Map<K, { at: number; value: V }>();
  const inflight = new Map<K, Promise<V>>();

  return {
    get(key: K, bypass = false): Promise<V> {
      if (!bypass) {
        const hit = entries.get(key);
        if (hit && now() - hit.at < ttlMs) return Promise.resolve(hit.value);
        const pending = inflight.get(key);
        if (pending) return pending;
      }
      const promise = load(key)
        .then((value) => {
          if (shouldCache(value)) entries.set(key, { at: now(), value });
          return value;
        })
        .finally(() => {
          if (inflight.get(key) === promise) inflight.delete(key);
        });
      inflight.set(key, promise);
      return promise;
    },
    clear(): void {
      entries.clear();
      inflight.clear();
    },
  };
}

export type SeriesTrend = {
  recentSum: number;
  priorSum: number;
  deltaPct: number | null;
  windowSize: number;
};

export type SeriesStats = {
  count: number;
  first: Metric | null;
  latest: Metric | null;
  total: number | null;
  hasCapped: boolean;
  avg: number | null;
  min: number | null;
  max: number | null;
  periodGain: number | null;
  trend: SeriesTrend | null;
};

export function summarizeSeries(points: Metric[], mode: "flow" | "cumulative"): SeriesStats {
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  let end = sorted.length;
  while (end > 0 && sorted[end - 1].capped && sorted[end - 1].value === 0) end -= 1;
  const trimmed = sorted.slice(0, end);
  if (!trimmed.length) {
    return {
      count: 0,
      first: null,
      latest: null,
      total: null,
      hasCapped: sorted.some((p) => Boolean(p.capped)),
      avg: null,
      min: null,
      max: null,
      periodGain: null,
      trend: null,
    };
  }
  const first = trimmed[0];
  const latest = trimmed[trimmed.length - 1];
  const hasCapped = trimmed.some((p) => Boolean(p.capped));
  let min = trimmed[0].value;
  let max = trimmed[0].value;
  let sum = 0;
  for (const point of trimmed) {
    if (point.value < min) min = point.value;
    if (point.value > max) max = point.value;
    sum += point.value;
  }

  if (mode === "cumulative") {
    return {
      count: trimmed.length,
      first,
      latest,
      total: latest.value,
      hasCapped,
      avg: null,
      min,
      max,
      periodGain: trimmed.length >= 2 ? latest.value - first.value : null,
      trend: null,
    };
  }

  let trend: SeriesTrend | null = null;
  if (trimmed.length >= 6) {
    const windowSize = trimmed.length >= 14 ? 7 : Math.floor(trimmed.length / 2);
    const recent = trimmed.slice(-windowSize);
    const prior = trimmed.slice(-windowSize * 2, -windowSize);
    const recentSum = recent.reduce((acc, p) => acc + p.value, 0);
    const priorSum = prior.reduce((acc, p) => acc + p.value, 0);
    trend = {
      recentSum,
      priorSum,
      deltaPct: priorSum > 0 ? ((recentSum - priorSum) / priorSum) * 100 : null,
      windowSize,
    };
  }

  return {
    count: trimmed.length,
    first,
    latest,
    total: sum,
    hasCapped,
    avg: sum / trimmed.length,
    min,
    max,
    periodGain: null,
    trend,
  };
}

export type RawMarket = { code: string; name: string; sessions: number; engaged: number | null };

export type MarketRowSummary = RawMarket & {
  share: number | null;
  engagedRate: number | null;
};

export type MarketsSummary = {
  rows: MarketRowSummary[];
  other: {
    label: string;
    sessions: number;
    engaged: number | null;
    share: number | null;
    engagedRate: number | null;
  } | null;
  totals: {
    sessions: number | null;
    engaged: number | null;
    engagedRate: number | null;
  };
};

export function summarizeMarkets(
  markets: readonly RawMarket[],
  sessionTotal: number | null,
  engagedTotal: number | null,
): MarketsSummary {
  const rows: MarketRowSummary[] = markets.map((market) => ({
    ...market,
    share: sessionTotal && sessionTotal > 0 ? market.sessions / sessionTotal : null,
    engagedRate: market.engaged !== null && market.sessions > 0 ? market.engaged / market.sessions : null,
  }));

  const topSumSessions = markets.reduce((sum, market) => sum + market.sessions, 0);
  const allEngagedKnown = markets.length > 0 && markets.every((market) => market.engaged !== null);
  const topSumEngaged = allEngagedKnown ? markets.reduce((sum, market) => sum + (market.engaged ?? 0), 0) : null;

  let other: MarketsSummary["other"] = null;
  if (sessionTotal !== null && sessionTotal > topSumSessions) {
    const sessions = sessionTotal - topSumSessions;
    const engaged =
      engagedTotal !== null && topSumEngaged !== null ? Math.max(0, engagedTotal - topSumEngaged) : null;
    other = {
      label: "Other countries",
      sessions,
      engaged,
      share: sessionTotal > 0 ? sessions / sessionTotal : null,
      engagedRate: engaged !== null && sessions > 0 ? engaged / sessions : null,
    };
  }

  return {
    rows,
    other,
    totals: {
      sessions: sessionTotal,
      engaged: engagedTotal,
      engagedRate:
        sessionTotal !== null && sessionTotal > 0 && engagedTotal !== null ? engagedTotal / sessionTotal : null,
    },
  };
}

export type SearchSummary = {
  days: number;
  pointsCount: number;
  latestDay: string | null;
  lagDays: number | null;
  stale: boolean;
  clicks: number | null;
  impressions: number | null;
  ctr: number | null;
  clickTrendPct: number | null;
  bing: { day: string; clicks: number; impressions: number; ctr: number | null } | null;
};

export function summarizeSearch(input: {
  daily?: GoogleDailyPoint[] | null;
  clicksSeries: Metric[];
  impressionsSeries: Metric[];
  bing: { day: string; clicks: number; impressions: number } | null | undefined;
  days: number;
  nowIso: string;
}): SearchSummary {
  let matched: GoogleDailyPoint[] = [];
  if (input.daily && input.daily.length > 0) {
    const sorted = [...input.daily].sort((a, b) => a.day.localeCompare(b.day));
    const endDay = sorted[sorted.length - 1].day;
    const cutoff = addDays(endDay, 1 - input.days);
    matched = sorted.filter((point) => point.day >= cutoff && point.day <= endDay);
  } else {
    const impByDay = new Map(input.impressionsSeries.map((point) => [point.day, point.value]));
    const paired = input.clicksSeries
      .filter((point) => impByDay.has(point.day))
      .map((point) => ({
        day: point.day,
        clicks: point.value,
        impressions: impByDay.get(point.day)!,
      }))
      .sort((a, b) => a.day.localeCompare(b.day));
    if (paired.length > 0) {
      const endDay = paired[paired.length - 1].day;
      const cutoff = addDays(endDay, 1 - input.days);
      matched = paired.filter((point) => point.day >= cutoff && point.day <= endDay);
    }
  }

  const clicks = matched.length > 0 ? matched.reduce((sum, p) => sum + p.clicks, 0) : null;
  const impressions = matched.length > 0 ? matched.reduce((sum, p) => sum + p.impressions, 0) : null;
  const ctr = clicks !== null && impressions !== null && impressions > 0 ? clicks / impressions : null;

  const fallbackDay = [...input.clicksSeries].sort((a, b) => a.day.localeCompare(b.day)).at(-1)?.day ?? null;
  const latestDay =
    input.daily && input.daily.length > 0
      ? [...input.daily].sort((a, b) => a.day.localeCompare(b.day)).at(-1)!.day
      : fallbackDay ?? matched.at(-1)?.day ?? null;

  const nowDay = input.nowIso.slice(0, 10);
  const lagDays =
    latestDay && /^\d{4}-\d{2}-\d{2}$/.test(latestDay) && /^\d{4}-\d{2}-\d{2}$/.test(nowDay)
      ? Math.max(0, Math.round((Date.parse(`${nowDay}T00:00:00Z`) - Date.parse(`${latestDay}T00:00:00Z`)) / 86_400_000))
      : null;

  let clickTrendPct: number | null = null;
  if (matched.length >= 14) {
    const recent = matched.slice(-7).reduce((sum, p) => sum + p.clicks, 0);
    const prior = matched.slice(-14, -7).reduce((sum, p) => sum + p.clicks, 0);
    if (prior > 0) clickTrendPct = ((recent - prior) / prior) * 100;
  }

  return {
    days: input.days,
    pointsCount: matched.length,
    latestDay,
    lagDays,
    stale: lagDays !== null && lagDays > 5,
    clicks,
    impressions,
    ctr,
    clickTrendPct,
    bing: input.bing
      ? {
          day: input.bing.day,
          clicks: input.bing.clicks,
          impressions: input.bing.impressions,
          ctr: input.bing.impressions > 0 ? input.bing.clicks / input.bing.impressions : null,
        }
      : null,
  };
}

export type TemplateSummary = {
  primary: TemplateBehavior[];
  lowVolume: TemplateBehavior[];
  shareByTemplate: Record<string, number | null>;
  totals: {
    views: number;
    engagedSeconds: number | null;
    internalLinks: number;
    internalLinksPer100: number | null;
    overlayClicks: number;
    searches: number;
    outbound: number;
    community: number;
    languageSwitches: number;
  };
};

export function summarizeTemplates(templates: readonly TemplateBehavior[], minSample = MIN_SAMPLE): TemplateSummary {
  const primary = templates.filter((item) => item.views >= minSample);
  const lowVolume = templates.filter((item) => item.views < minSample);
  const views = templates.reduce((sum, item) => sum + item.views, 0);
  const weighted = templates.filter((item) => item.engagedSeconds !== null && item.views > 0);
  const weightedViews = weighted.reduce((sum, item) => sum + item.views, 0);
  const engagedSeconds =
    weightedViews > 0
      ? weighted.reduce((sum, item) => sum + item.views * (item.engagedSeconds ?? 0), 0) / weightedViews
      : null;

  const internalLinks = templates.reduce((sum, item) => sum + (item.events.internal_link ?? 0), 0);
  const overlayClicks = templates.reduce(
    (sum, item) => sum + (item.events.overlay_promo_click ?? 0) + (item.events.overlay_cta_click ?? 0),
    0,
  );
  const searches = templates.reduce((sum, item) => sum + (item.events.entity_search ?? 0), 0);
  const outbound = templates.reduce((sum, item) => sum + (item.events.click ?? 0), 0);
  const community = templates.reduce((sum, item) => sum + (item.events.community_click ?? 0), 0);
  const languageSwitches = templates.reduce((sum, item) => sum + (item.events.locale_switch ?? 0), 0);

  const shareByTemplate: Record<string, number | null> = {};
  for (const item of templates) {
    shareByTemplate[item.template] = views > 0 ? item.views / views : null;
  }

  return {
    primary,
    lowVolume,
    shareByTemplate,
    totals: {
      views,
      engagedSeconds,
      internalLinks,
      internalLinksPer100: views > 0 ? (internalLinks / views) * 100 : null,
      overlayClicks,
      searches,
      outbound,
      community,
      languageSwitches,
    },
  };
}

export type FunnelTotals = {
  clickEvents: number | null;
  clickUsers: null;
  siteInstallers: number | null;
  siteUpdates: number | null;
  siteChecks: number | null;
  devices: number | null;
  edgeServed: number | null;
  edgeStopped: number | null;
};

function sumAdditive(rows: readonly FunnelRow[], pick: (row: FunnelRow) => number | null | undefined): number | null {
  let hasAny = false;
  let total = 0;
  for (const row of rows) {
    const value = pick(row);
    if (value !== null && value !== undefined) {
      hasAny = true;
      total += value;
    }
  }
  return hasAny ? total : null;
}

export function summarizeFunnelTotals(rows: readonly FunnelRow[]): FunnelTotals {
  return {
    clickEvents: sumAdditive(rows, (row) => row.clickEvents),
    clickUsers: null,
    siteInstallers: sumAdditive(rows, (row) => row.siteInstallers),
    siteUpdates: sumAdditive(rows, (row) => row.siteUpdates),
    siteChecks: sumAdditive(rows, (row) => row.siteChecks),
    devices: sumAdditive(rows, (row) => row.devices),
    edgeServed: sumAdditive(rows, (row) => row.edgeServed),
    edgeStopped: sumAdditive(rows, (row) => row.edgeStopped),
  };
}

export type GroupedTail<T> = {
  visible: T[];
  rest: T[];
  restTotal: number | null;
};

export function groupTail<T>(
  items: readonly T[],
  valueOf: (item: T) => number | null,
  options: { minVisible: number; maxVisible: number; minShare?: number; total?: number | null },
): GroupedTail<T> {
  const minVisible = Math.max(0, options.minVisible);
  const maxVisible = Math.max(minVisible, options.maxVisible);
  const minShare = options.minShare ?? 0.005;
  const fallbackTotal = items.every((item) => valueOf(item) !== null)
    ? items.reduce((sum, item) => sum + (valueOf(item) ?? 0), 0)
    : null;
  const denom = options.total !== undefined ? options.total : fallbackTotal;

  let cut = Math.min(items.length, minVisible);
  while (cut < Math.min(items.length, maxVisible)) {
    const val = valueOf(items[cut]);
    if (val === null || !denom || denom <= 0 || val / denom < minShare) break;
    cut += 1;
  }
  const visible = items.slice(0, cut);
  const rest = items.slice(cut);
  const restTotal =
    rest.length === 0
      ? 0
      : rest.every((item) => valueOf(item) !== null)
        ? rest.reduce((sum, item) => sum + (valueOf(item) ?? 0), 0)
        : null;
  return { visible, rest, restTotal };
}

export type OverviewTone = "jade" | "violet" | "amber" | "rose" | "neutral";
export type SectionAlertLevel = "warn" | "error";

export type OverviewCard = {
  id: "visitors" | "search" | "overlay" | "monetization" | "health";
  href: string;
  title: string;
  value: string;
  subValue?: string;
  metrics: { label: string; value: string }[];
  meta: string;
  tone: OverviewTone;
  badge?: { label: string; tone: OverviewTone };
  progress?: { pct: number; label: string };
};

export type ExecutiveOverview = {
  cards: OverviewCard[];
  sectionAlerts: Partial<Record<string, SectionAlertLevel>>;
};

const intFmt = new Intl.NumberFormat("en");
const pctFmt = (ratio: number | null, digits = 1) =>
  ratio === null ? "—" : `${formatDecimal(ratio * 100, digits, "en")}%`;
const countFmt = (value: number | null | undefined) => (value == null ? "—" : intFmt.format(value));

const ADSENSE_BADGE: Record<string, { label: string; tone: OverviewTone }> = {
  READY: { label: "Ready", tone: "jade" },
  GETTING_READY: { label: "Reviewing", tone: "amber" },
  REQUIRES_REVIEW: { label: "Needs review", tone: "amber" },
  NEEDS_ATTENTION: { label: "Attention", tone: "rose" },
};

export function buildExecutiveOverview(input: {
  days: 7 | 30 | 90;
  nowIso: string;
  googleAnalytics:
    | { status: "not-connected" | "unavailable" }
    | {
        status: "ok";
        activeUsers: number | null;
        sessionTotal: number | null;
        engagedTotal?: number | null;
        sessions: Metric[];
        markets: { code: string; name: string; sessions: number; engaged: number | null }[];
      };
  demographics: DemographicsReading;
  search: SearchSummary;
  bingStatus?: string;
  historyLatest: { sessions?: number | null; newAccounts?: number | null } | null | undefined;
  activity: {
    accounts: number | null;
    newAccounts: number | null;
    games24h: number | null;
    games7d: number | null;
    uploaders: number | null;
    gradedDevices: number | null;
    repeatDevices: number | null;
    heavySource: "bigquery" | "supabase";
  };
  installerTotal: number | null;
  updatesTotal: number | null;
  overlayData: OverlayData;
  revenue: {
    adsense: { status: string; value?: string; usd?: number; adRequests?: number; matchedAdRequests?: number; impressions?: number };
    adsenseSite: { status: string; state?: string };
    stripe: { status: string; value?: string };
    paddle: { status: string; value?: string };
  };
  yieldNow: AdYield | null;
  pipeline: {
    overall: string;
    generated_at: string;
    structural: { patch: string };
    statistics?: { patch?: string; augment_stats?: { provider?: string } };
    degraded_lanes?: string[];
  } | null;
  contentDrift: { driftedCount: number } | null;
  hiddenGuides: string[] | null;
  deployment: string[] | null;
  adsConfigured: boolean;
  checkout: boolean;
}): ExecutiveOverview {
  const sectionAlerts: Partial<Record<string, SectionAlertLevel>> = {};

  // 1. Visitors / Traffic card
  const gaOk = input.googleAnalytics.status === "ok" ? input.googleAnalytics : null;
  const usersRow =
    input.demographics.status === "ok"
      ? input.demographics.items.find((item) => item.dimension === "newVsReturning")
      : undefined;
  let visitorsValue = gaOk?.sessionTotal != null ? `${countFmt(gaOk.sessionTotal)} sess.` : "—";
  let visitorsProgress: OverviewCard["progress"] | undefined;
  let visitorsSpanMeta = `Range ${input.days}d`;
  if (input.demographics.status === "ok" && usersRow?.status === "ok") {
    const first = input.demographics.start < GA_FIRST_DAY ? GA_FIRST_DAY : input.demographics.start;
    const span = Math.max(1, Math.round((Date.parse(input.demographics.end) - Date.parse(first)) / 86_400_000) + 1);
    const pace = (usersRow.total / span) * 30;
    const goalPct = Math.round((pace / MONTHLY_VISITOR_GOAL) * 100);
    visitorsValue = `${countFmt(usersRow.total)} users`;
    visitorsProgress = {
      pct: Math.min(100, Math.max(0, goalPct)),
      label: `30d pace ~${countFmt(Math.round(pace))} (${goalPct}% of ${countFmt(MONTHLY_VISITOR_GOAL)})`,
    };
    visitorsSpanMeta = `GA4 ${first}..${input.demographics.end}`;
  }
  const topMarket = gaOk?.markets[0];
  const engagedRate =
    gaOk && gaOk.sessionTotal && gaOk.sessionTotal > 0 && gaOk.engagedTotal != null
      ? gaOk.engagedTotal / gaOk.sessionTotal
      : null;

  const visitorsCard: OverviewCard = {
    id: "visitors",
    href: "#traffic",
    title: "Website Traffic",
    value: visitorsValue,
    subValue: gaOk?.activeUsers != null ? `${countFmt(gaOk.activeUsers)} active (30m)` : undefined,
    metrics: [
      { label: "Sessions", value: countFmt(gaOk?.sessionTotal) },
      { label: "Engaged", value: pctFmt(engagedRate) },
      {
        label: "Top market",
        value: topMarket
          ? `${topMarket.code} (${gaOk?.sessionTotal ? pctFmt(topMarket.sessions / gaOk.sessionTotal, 0) : countFmt(topMarket.sessions)})`
          : "—",
      },
      { label: "Accounts", value: countFmt(input.activity.accounts) },
    ],
    meta: visitorsSpanMeta,
    tone: "jade",
    progress: visitorsProgress,
  };

  // 2. Search card
  if (input.search.stale || input.bingStatus === "error" || input.bingStatus === "property") {
    sectionAlerts.search = "warn";
  }
  const searchBadge: OverviewCard["badge"] =
    input.search.stale
      ? { label: `${input.search.lagDays}d lag`, tone: "amber" }
      : input.search.latestDay
        ? { label: input.search.latestDay.slice(5), tone: "jade" }
        : { label: "No GSC", tone: "neutral" };

  const searchCard: OverviewCard = {
    id: "search",
    href: "#search",
    title: "Search Acquisition",
    value: input.search.clicks !== null ? `${countFmt(input.search.clicks)} clicks` : "—",
    subValue: input.search.ctr !== null ? `${pctFmt(input.search.ctr, 2)} CTR` : undefined,
    metrics: [
      { label: "GSC Impr.", value: countFmt(input.search.impressions) },
      {
        label: "7d click Δ",
        value:
          input.search.clickTrendPct === null
            ? "—"
            : `${input.search.clickTrendPct > 0 ? "+" : ""}${formatDecimal(input.search.clickTrendPct, 0, "en")}%`,
      },
      { label: "Bing 7d clicks", value: countFmt(input.search.bing?.clicks) },
      { label: "Bing impr.", value: countFmt(input.search.bing?.impressions) },
    ],
    meta: input.search.latestDay ? `GSC through ${input.search.latestDay}` : "Awaiting GSC series",
    tone: input.search.stale ? "amber" : "violet",
    badge: searchBadge,
  };

  // 3. Overlay & Telemetry card
  const overlayGamesHeadline = input.overlayData.games ?? input.activity.games7d;
  const repeatRate =
    input.activity.gradedDevices && input.activity.gradedDevices > 0 && input.activity.repeatDevices !== null
      ? input.activity.repeatDevices / input.activity.gradedDevices
      : null;

  const overlayCard: OverviewCard = {
    id: "overlay",
    href: "#overlay",
    title: "Overlay & Match Store",
    value: overlayGamesHeadline != null ? `${countFmt(overlayGamesHeadline)} games` : "—",
    subValue: input.activity.games7d != null ? `${countFmt(input.activity.games7d)} in 7d` : undefined,
    metrics: [
      { label: "Installers", value: countFmt(input.installerTotal) },
      { label: "Uploaders 7d", value: countFmt(input.activity.uploaders) },
      { label: "Updates", value: countFmt(input.updatesTotal) },
      { label: "Graded 2+d", value: repeatRate !== null ? `${countFmt(input.activity.repeatDevices)} (${pctFmt(repeatRate, 0)})` : countFmt(input.activity.repeatDevices) },
    ],
    meta: input.activity.heavySource === "bigquery" ? "Hourly BigQuery copy" : "Live Supabase sample",
    tone: "jade",
    badge:
      input.overlayData.batches.quarantined && input.overlayData.batches.quarantined > 0
        ? { label: `${countFmt(input.overlayData.batches.quarantined)} quarantined`, tone: "amber" }
        : undefined,
  };

  // 4. Monetization card
  const adSiteState = input.revenue.adsenseSite.status === "ok" ? input.revenue.adsenseSite.state : undefined;
  const adsenseBadge = adSiteState
    ? ADSENSE_BADGE[adSiteState] ?? { label: adSiteState, tone: "neutral" as const }
    : input.revenue.adsenseSite.status === "not-connected"
      ? { label: "Not connected", tone: "neutral" as const }
      : { label: "Unavailable", tone: "amber" as const };
  if (adSiteState === "NEEDS_ATTENTION") sectionAlerts.revenue = "error";
  else if (adSiteState === "REQUIRES_REVIEW" || input.revenue.adsenseSite.status === "unavailable") {
    sectionAlerts.revenue = "warn";
  }

  const paidValue =
    input.revenue.paddle.status === "ok"
      ? input.revenue.paddle.value ?? "—"
      : input.revenue.stripe.status === "ok"
        ? input.revenue.stripe.value ?? "—"
        : input.checkout
          ? "Ready"
          : "Disabled";

  const monetizationCard: OverviewCard = {
    id: "monetization",
    href: "#revenue",
    title: "Monetization",
    value:
      input.revenue.adsense.status === "ok"
        ? input.revenue.adsense.value ?? "—"
        : adSiteState
          ? adsenseBadge.label
          : input.adsConfigured
            ? "Configured"
            : "Off",
    subValue: input.yieldNow?.pageRpm != null ? `RPM USD ${formatDecimal(input.yieldNow.pageRpm, 2, "en")}` : undefined,
    metrics: [
      { label: "GA4 Fill", value: pctFmt(input.yieldNow?.fillRate ?? null) },
      { label: "Viewable 1s", value: countFmt(input.yieldNow?.viewable) },
      { label: "AdSense Impr.", value: countFmt(input.revenue.adsense.impressions) },
      { label: "Paid / Checkout", value: paidValue },
    ],
    meta: `Ads ${input.adsConfigured ? "on" : "off"} · Checkout ${input.checkout ? "on" : "off"}`,
    tone: adsenseBadge.tone,
    badge: adsenseBadge,
  };

  // 5. System & Data Health card
  const degradedCount = input.pipeline?.degraded_lanes?.length ?? 0;
  const driftedCount = input.contentDrift?.driftedCount ?? 0;
  const hiddenCount = input.hiddenGuides?.length ?? 0;
  const livePatch = input.pipeline?.structural.patch ?? null;
  const statsPatch = input.pipeline?.statistics?.patch ?? null;
  const patchMismatch = Boolean(livePatch && statsPatch && livePatch !== statsPatch);

  if (degradedCount > 0 || driftedCount > 0 || (input.pipeline && input.pipeline.overall !== "ok")) {
    sectionAlerts.health = "error";
  } else if (patchMismatch || hiddenCount > 0) {
    sectionAlerts.health = "warn";
  }

  const healthTone: OverviewTone =
    sectionAlerts.health === "error" ? "rose" : sectionAlerts.health === "warn" ? "amber" : "jade";
  const healthBadge: OverviewCard["badge"] =
    degradedCount > 0
      ? { label: `${degradedCount} degraded`, tone: "rose" }
      : driftedCount > 0
        ? { label: `${driftedCount} drifted`, tone: "rose" }
        : patchMismatch
          ? { label: "Patch lag", tone: "amber" }
          : input.pipeline?.overall === "ok"
            ? { label: "Healthy", tone: "jade" }
            : { label: input.pipeline?.overall ?? "Unknown", tone: "neutral" };

  const healthCard: OverviewCard = {
    id: "health",
    href: "#health",
    title: "Data & System Health",
    value: livePatch ? `Patch ${livePatch}` : input.pipeline?.overall ?? "—",
    subValue: statsPatch ? `Stats ${statsPatch}` : undefined,
    metrics: [
      { label: "Pipeline", value: input.pipeline?.overall ?? "—" },
      { label: "Drift items", value: input.contentDrift === null ? "—" : countFmt(driftedCount) },
      { label: "Hidden guides", value: input.hiddenGuides === null ? "—" : countFmt(hiddenCount) },
      { label: "Build", value: input.deployment?.[0]?.slice(0, 8) || "—" },
    ],
    meta: input.pipeline?.statistics?.augment_stats?.provider
      ? `Provider ${input.pipeline.statistics.augment_stats.provider}`
      : "Pipeline status",
    tone: healthTone,
    badge: healthBadge,
  };

  return {
    cards: [visitorsCard, searchCard, overlayCard, monetizationCard, healthCard],
    sectionAlerts,
  };
}

import { pageTemplate } from "@/lib/page-template";
import { routing } from "@/i18n/routing";
import { analyticsConfigured, analyticsRequester, type AnalyticsRequest } from "./google-analytics";
import changes from "./site-changes.json";

/**
 * Site behaviour and retention for /admin/vitals, read from GA4
 * (docs/operations/site-behavior-loop.md). Every rate carries its count and
 * denominator; a comparison is called a change only when a two-sided test at
 * the 95% level says so, otherwise "no clear difference" or "too few".
 */

/** First full day of GA4 data: the container went live 2026-11-20 21:44Z. */
export const GA_FIRST_DAY = "2026-11-21";
/** Below this many page views (or users) a rate is shown but never compared. */
export const MIN_SAMPLE = 30;

const EVENTS = [
  "page_view", "scroll_25", "scroll_50", "scroll_75", "scroll", "section_view", "internal_link",
  "locale_switch", "entity_search", "overlay_cta_click", "overlay_promo_click", "click",
  "augment_wiki_text_open", "augment_wiki_link", "community_click",
] as const;
type EventName = (typeof EVENTS)[number];

type Row = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
type Report = { rows?: Row[] };

export type Rate = { count: number; total: number; rate: number | null; low: number | null; high: number | null };
export type Verdict = "up" | "down" | "flat" | "thin";

/** Wilson 95% interval for count/total; empty totals give nulls, never 0%. */
export function proportion(count: number, total: number): Rate {
  if (total <= 0) return { count, total, rate: null, low: null, high: null };
  const p = Math.min(1, count / total);
  const z = 1.96;
  const denominator = 1 + z * z / total;
  const centre = (p + z * z / (2 * total)) / denominator;
  const half = (z / denominator) * Math.sqrt(p * (1 - p) / total + z * z / (4 * total * total));
  return { count, total, rate: p, low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/** Two-proportion z test (pooled); "thin" when either side has fewer than MIN_SAMPLE. */
export function compareProportions(before: Rate, after: Rate): { verdict: Verdict; z: number | null } {
  if (before.total < MIN_SAMPLE || after.total < MIN_SAMPLE) return { verdict: "thin", z: null };
  const p1 = Math.min(1, before.count / before.total);
  const p2 = Math.min(1, after.count / after.total);
  const pooled = Math.min(1, (before.count + after.count) / (before.total + after.total));
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / before.total + 1 / after.total));
  if (se === 0) return { verdict: "flat", z: 0 };
  const z = (p2 - p1) / se;
  return { verdict: Math.abs(z) < 1.96 ? "flat" : z > 0 ? "up" : "down", z };
}

/**
 * Events per page view compared as Poisson rates (an event like internal_link
 * can happen more than once per view, so it is not a proportion).
 */
export function compareRates(before: { count: number; total: number }, after: { count: number; total: number }) {
  if (before.total < MIN_SAMPLE || after.total < MIN_SAMPLE) return { verdict: "thin" as Verdict, z: null };
  const r1 = before.count / before.total;
  const r2 = after.count / after.total;
  const se = Math.sqrt(Math.max(before.count, 1) / before.total ** 2 + Math.max(after.count, 1) / after.total ** 2);
  const z = (r2 - r1) / se;
  return { verdict: (Math.abs(z) < 1.96 ? "flat" : z > 0 ? "up" : "down") as Verdict, z };
}

/**
 * The smallest difference in a rate near 50% that two windows of `n` page views
 * each can tell apart at the 95% level with 80% power (in percentage points).
 */
export function detectableDifference(n: number): number | null {
  if (n < MIN_SAMPLE) return null;
  return Math.round((1.96 + 0.84) * Math.sqrt((2 * 0.25) / n) * 1000) / 10;
}

function count(row: Row, index = 0): number {
  const value = Number(row.metricValues?.[index]?.value ?? "");
  return Number.isFinite(value) ? value : 0;
}

const dims = (names: string[]) => names.map((name) => ({ name }));
const range = (start: string, end: string) => [{ startDate: start, endDate: end }];
const eventIs = (values: readonly string[]) => ({ filter: { fieldName: "eventName", inListFilter: { values: [...values] } } });

export type TemplateBehavior = {
  template: string;
  views: number;
  engagedSeconds: number | null;
  events: Partial<Record<EventName, number>>;
};

/** Event counts per page template from pagePath × eventName rows. */
export function templatesFrom(eventRows: Row[], engagementRows: Row[]): TemplateBehavior[] {
  const byTemplate = new Map<string, TemplateBehavior & { seconds: number }>();
  const entry = (path: string) => {
    const template = pageTemplate(path);
    let item = byTemplate.get(template);
    if (!item) byTemplate.set(template, item = { template, views: 0, engagedSeconds: null, events: {}, seconds: 0 });
    return item;
  };
  for (const row of eventRows) {
    const [path, event] = (row.dimensionValues ?? []).map(({ value }) => value);
    if (!path || !(EVENTS as readonly string[]).includes(event)) continue;
    const item = entry(path);
    item.events[event as EventName] = (item.events[event as EventName] ?? 0) + count(row);
  }
  for (const row of engagementRows) {
    const path = row.dimensionValues?.[0]?.value;
    if (!path) continue;
    const item = entry(path);
    item.views += count(row, 0);
    item.seconds += count(row, 1);
  }
  return [...byTemplate.values()]
    .map(({ seconds, ...item }) => ({ ...item, engagedSeconds: item.views > 0 ? seconds / item.views : null }))
    .filter((item) => item.views > 0)
    .sort((a, b) => b.views - a.views);
}

export type Breakdown = { key: string; count: number }[];

function sum(rows: Row[], keyOf: (values: string[]) => string | null): Breakdown {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = keyOf((row.dimensionValues ?? []).map(({ value }) => value));
    if (key) totals.set(key, (totals.get(key) ?? 0) + count(row));
  }
  return [...totals].map(([key, value]) => ({ key, count: value })).sort((a, b) => b.count - a.count);
}

const localeOf = (path: string) => {
  const first = path.split("/").filter(Boolean)[0];
  return (routing.locales as readonly string[]).includes(first) ? first : "en";
};

export type Cohort = { start: string; size: number; returned: number[] };

/** Users of each first-visit cohort active again N days (or weeks) later. */
export function cohortsFrom(rows: Row[], nthIndex = 1): Cohort[] {
  const cohorts = new Map<string, Cohort>();
  for (const row of rows) {
    const [name, nth] = (row.dimensionValues ?? []).map(({ value }) => value);
    if (!name || !/^\d+$/.test(nth ?? "")) continue;
    const offset = Number(nth);
    let cohort = cohorts.get(name);
    if (!cohort) cohorts.set(name, cohort = { start: name.replace(/^c/, ""), size: 0, returned: [] });
    cohort.size = Math.max(cohort.size, count(row, nthIndex));
    cohort.returned[offset] = count(row, 0);
  }
  return [...cohorts.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * Day-N return rate pooled over cohorts old enough to have a day N: users back
 * on day N over all users first seen in those cohorts. `lastDay` is the last
 * complete day in the property's time zone.
 */
export function dayReturn(cohorts: Cohort[], n: number, lastDay: string): Rate & { cohorts: number } {
  const eligible = cohorts.filter(({ start }) => addDays(start, n) <= lastDay);
  const total = eligible.reduce((s, c) => s + c.size, 0);
  const back = eligible.reduce((s, c) => s + (c.returned[n] ?? 0), 0);
  return { ...proportion(back, total), cohorts: eligible.length };
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
}

/** Yesterday in Taipei (the GA4 property's reporting day is assumed to be Taipei time). */
export function lastCompleteDay(now = new Date()): string {
  return addDays(new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10), -1);
}

type Change = { id: string; shipped: string; live: string; what: string; template: string; metrics: string[] };
export const SITE_CHANGES: Change[] = changes.changes;

export type ChangeCheck = {
  id: string; shipped: string; live: string; what: string; template: string;
  window: { before: [string, string]; after: [string, string] } | null;
  metrics: { metric: string; before: string; after: string; verdict: Verdict | "no-before" | "too-early"; tested?: boolean }[];
};

/** Rates a change ledger metric can name, read off one template's events. */
function metricOf(item: TemplateBehavior | undefined, metric: string, sections: Breakdown) {
  const views = item?.views ?? 0;
  if (metric === "engaged_seconds") return { kind: "mean" as const, value: item?.engagedSeconds ?? null, total: views };
  if (metric === "next_page") return { kind: "rate" as const, count: item?.events.internal_link ?? 0, total: views };
  if (metric.startsWith("section:")) {
    const section = metric.slice(8);
    return { kind: "share" as const, count: sections.find(({ key }) => key === section)?.count ?? 0, total: views };
  }
  return { kind: "share" as const, count: item?.events[metric as EventName] ?? 0, total: views };
}

/** The GA4 event a ledger metric is read from. */
export function eventOfMetric(metric: string): string {
  if (metric === "engaged_seconds") return "page_view";
  if (metric === "next_page") return "internal_link";
  if (metric.startsWith("section:")) return "section_view";
  return metric;
}

/** The first day each event appears in GA4, so a "before" window never starts before the event existed. */
async function firstSeen(request: AnalyticsRequest, end: string): Promise<Map<string, string>> {
  const report = await request<Report>("runReport", {
    dateRanges: range(GA_FIRST_DAY, end), dimensions: dims(["eventName", "date"]), metrics: [{ name: "eventCount" }],
    dimensionFilter: eventIs(EVENTS), limit: 10000,
  });
  const first = new Map<string, string>();
  for (const row of report.rows ?? []) {
    const [event, day] = (row.dimensionValues ?? []).map(({ value }) => value);
    if (!event || !/^\d{8}$/.test(day ?? "") || count(row) <= 0) continue;
    const iso = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`;
    if (!first.has(event) || iso < first.get(event)!) first.set(event, iso);
  }
  return first;
}

async function behaviorWindow(request: AnalyticsRequest, start: string, end: string) {
  const { reports } = await request<{ reports: Report[] }>("batchRunReports", {
    requests: [
      { dateRanges: range(start, end), dimensions: dims(["pagePath", "eventName"]), metrics: [{ name: "eventCount" }],
        dimensionFilter: eventIs(EVENTS), limit: 25000 },
      { dateRanges: range(start, end), dimensions: dims(["pagePath"]),
        metrics: [{ name: "screenPageViews" }, { name: "userEngagementDuration" }], limit: 25000 },
    ],
  });
  return templatesFrom(reports[0]?.rows ?? [], reports[1]?.rows ?? []);
}

/** section_view and internal_link broken down by the custom dimensions; null until they are registered in GA4. */
async function detailWindow(request: AnalyticsRequest, start: string, end: string) {
  try {
    const { reports } = await request<{ reports: Report[] }>("batchRunReports", {
      requests: [
        { dateRanges: range(start, end), dimensions: dims(["pagePath", "customEvent:section"]), metrics: [{ name: "eventCount" }],
          dimensionFilter: eventIs(["section_view"]), limit: 25000 },
        { dateRanges: range(start, end), dimensions: dims(["pagePath", "customEvent:section", "customEvent:to"]),
          metrics: [{ name: "eventCount" }], dimensionFilter: eventIs(["internal_link"]), limit: 25000 },
      ],
    });
    return { sections: reports[0]?.rows ?? [], links: reports[1]?.rows ?? [] };
  } catch {
    return null;
  }
}

function sectionsFor(rows: Row[], template: string): Breakdown {
  return sum(rows, ([path, section]) => (path && pageTemplate(path) === template && section && section !== "(not set)" ? section : null));
}

const fmtShare = (count: number, total: number) => total ? `${Math.round((count / total) * 1000) / 10}% (${count}/${total})` : "—";


/**
 * One ledger change: up to 14 days before it went live against up to 14 days
 * after, for the change's own page template. The "before" window starts no
 * earlier than GA4's first day and the first day the metric's event existed.
 */
export async function checkChange(request: AnalyticsRequest, change: Change, lastDay: string, seen: Map<string, string>): Promise<ChangeCheck> {
  const afterEnd = [addDays(change.live, 13), lastDay].sort()[0];
  if (afterEnd < change.live) {
    return { ...change, window: null, metrics: change.metrics.map((metric) => ({ metric, before: "—", after: "—", verdict: "too-early" })) };
  }
  // the day it shipped belongs to neither window
  const beforeEnd = addDays(change.shipped, -1);
  const starts = (metric: string) => [addDays(beforeEnd, -13), GA_FIRST_DAY, seen.get(eventOfMetric(metric)) ?? "9999-12-31"].sort().at(-1)!;
  const beforeStart = change.metrics.map(starts).sort().at(-1)!;
  const hasBefore = beforeStart <= beforeEnd;
  const window = { before: [beforeStart, beforeEnd] as [string, string], after: [change.live, afterEnd] as [string, string] };
  const needsSections = change.metrics.some((m) => m.startsWith("section:"));
  const [before, after, beforeDetail, afterDetail] = await Promise.all([
    hasBefore ? behaviorWindow(request, beforeStart, beforeEnd) : Promise.resolve([]),
    behaviorWindow(request, change.live, afterEnd),
    needsSections && hasBefore ? detailWindow(request, beforeStart, beforeEnd) : Promise.resolve(null),
    needsSections ? detailWindow(request, change.live, afterEnd) : Promise.resolve(null),
  ]);
  const pick = (rows: TemplateBehavior[]) => rows.find(({ template }) => template === change.template);
  return {
    ...change,
    window: hasBefore ? window : { before: ["—", "—"], after: window.after },
    metrics: change.metrics.map((metric) => {
      const b = metricOf(pick(before), metric, sectionsFor(beforeDetail?.sections ?? [], change.template));
      const a = metricOf(pick(after), metric, sectionsFor(afterDetail?.sections ?? [], change.template));
      if (a.kind === "mean" || b.kind === "mean") {
        const show = (m: typeof a) => m.kind === "mean" && m.value != null ? `${Math.round(m.value)} s (${m.total})` : "—";
        // GA4 returns totals, not the spread per view, so a mean is shown but never tested
        const verdict: Verdict | "no-before" = !hasBefore ? "no-before" : b.total < MIN_SAMPLE || a.total < MIN_SAMPLE ? "thin" : "flat";
        return { metric, before: hasBefore ? show(b) : "—", after: show(a), verdict, tested: false };
      }
      const verdict = !hasBefore ? "no-before" : a.kind === "rate"
        ? compareRates(b, a).verdict : compareProportions(proportion(b.count, b.total), proportion(a.count, a.total)).verdict;
      return { metric, before: hasBefore ? fmtShare(b.count, b.total) : "—", after: fmtShare(a.count, a.total), verdict, tested: true };
    }),
  };
}

export type BehaviorReading =
  | { status: "not-connected" | "unavailable" }
  | {
    status: "ok";
    start: string; end: string;
    templates: TemplateBehavior[];
    detailAvailable: boolean;
    augmentSections: Breakdown;
    augmentLinks: { to: Breakdown; section: Breakdown };
    changes: ChangeCheck[];
  };

export async function loadSiteBehavior(days: 7 | 30 | 90, now = new Date()): Promise<BehaviorReading> {
  if (!analyticsConfigured()) return { status: "not-connected" };
  try {
    const request = await analyticsRequester();
    const end = lastCompleteDay(now);
    const start = [addDays(end, -(days - 1)), GA_FIRST_DAY].sort().at(-1)!;
    const [templates, detail, seen] = await Promise.all([
      behaviorWindow(request, start, end),
      detailWindow(request, start, end),
      firstSeen(request, end).catch(() => new Map<string, string>()),
    ]);
    const checks = await Promise.all(SITE_CHANGES.slice(-4).map((change) => checkChange(request, change, end, seen).catch(() => null)));
    const augmentLinks = (detail?.links ?? []).filter((row) => pageTemplate(row.dimensionValues?.[0]?.value ?? "") === "augment");
    return {
      status: "ok", start, end, templates,
      detailAvailable: detail !== null,
      augmentSections: sectionsFor(detail?.sections ?? [], "augment"),
      augmentLinks: {
        to: sum(augmentLinks, ([, , to]) => to && to !== "(not set)" ? to : null),
        section: sum(augmentLinks, ([, section]) => section && section !== "(not set)" ? section : null),
      },
      changes: checks.filter((check): check is ChangeCheck => check !== null).reverse(),
    };
  } catch {
    return { status: "unavailable" };
  }
}

export type RetentionReading =
  | { status: "not-connected" | "unavailable" }
  | {
    status: "ok";
    start: string; end: string;
    users: { new: number; returning: number };
    sessions: { new: number; returning: number };
    byCountry: { country: string; new: number; returning: number }[];
    byLanguage: { locale: string; new: number; returning: number }[];
    daily: Cohort[];
    weekly: Cohort[] | null;
    d1: Rate & { cohorts: number };
    d7: Rate & { cohorts: number };
  };

/** Whole Sunday-to-Saturday weeks ending on or before `end`, oldest first, none starting before `first`. */
export function weeksBetween(first: string, end: string, count: number): [string, string][] {
  const weeks: [string, string][] = [];
  let saturday = end;
  while (new Date(saturday + "T00:00:00Z").getUTCDay() !== 6) saturday = addDays(saturday, -1);
  for (let i = 0; i < count; i++) {
    const sunday = addDays(saturday, -6);
    // GA4 counts week N from the cohort's first day, so only whole Sunday weeks are cohorts
    if (sunday < first) break;
    weeks.unshift([sunday, saturday]);
    saturday = addDays(saturday, -7);
  }
  return weeks;
}

export async function loadRetention(days: 7 | 30 | 90, now = new Date()): Promise<RetentionReading> {
  if (!analyticsConfigured()) return { status: "not-connected" };
  try {
    const request = await analyticsRequester();
    const end = lastCompleteDay(now);
    const start = [addDays(end, -(days - 1)), GA_FIRST_DAY].sort().at(-1)!;
    const cohortDays: string[] = [];
    for (let day = [addDays(end, -27), GA_FIRST_DAY].sort().at(-1)!; day <= end; day = addDays(day, 1)) cohortDays.push(day);
    const weeks = weeksBetween(GA_FIRST_DAY, end, 6);
    const cohortRequest = (cohorts: object[], granularity: string, endOffset: number, nth: string) => ({
      dimensions: dims(["cohort", nth]),
      metrics: [{ name: "cohortActiveUsers" }, { name: "cohortTotalUsers" }],
      cohortSpec: { cohorts, cohortsRange: { granularity, startOffset: 0, endOffset } },
      limit: 10000,
    });
    const [overview, daily, weekly] = await Promise.all([
      request<{ reports: Report[] }>("batchRunReports", {
        requests: [
          { dateRanges: range(start, end), dimensions: dims(["newVsReturning"]), metrics: [{ name: "activeUsers" }, { name: "sessions" }] },
          { dateRanges: range(start, end), dimensions: dims(["country", "newVsReturning"]), metrics: [{ name: "activeUsers" }], limit: 200 },
          { dateRanges: range(start, end), dimensions: dims(["landingPage", "newVsReturning"]), metrics: [{ name: "sessions" }], limit: 25000 },
        ],
      }),
      request<Report>("runReport", cohortRequest(
        cohortDays.map((day) => ({ name: `c${day}`, dimension: "firstSessionDate", dateRange: { startDate: day, endDate: day } })),
        "DAILY", 7, "cohortNthDay",
      )),
      weeks.length ? request<Report>("runReport", cohortRequest(
        weeks.map(([a, b]) => ({ name: `c${a}`, dimension: "firstSessionDate", dateRange: { startDate: a, endDate: b } })),
        "WEEKLY", 4, "cohortNthWeek",
      )).catch(() => null) : Promise.resolve({ rows: [] } as Report),
    ]);
    const [totals, countries, landings] = overview.reports;
    const split = (rows: Row[] | undefined, metricIndex = 0) => {
      const result = { new: 0, returning: 0 };
      for (const row of rows ?? []) {
        const kind = row.dimensionValues?.[0]?.value;
        if (kind === "new" || kind === "returning") result[kind] += count(row, metricIndex);
      }
      return result;
    };
    const grouped = <K extends string>(rows: Row[] | undefined, keyOf: (value: string) => string, name: K) => {
      const map = new Map<string, { new: number; returning: number }>();
      for (const row of rows ?? []) {
        const [value, kind] = (row.dimensionValues ?? []).map(({ value }) => value);
        if (!value || (kind !== "new" && kind !== "returning")) continue;
        const key = keyOf(value);
        const item = map.get(key) ?? { new: 0, returning: 0 };
        item[kind] += count(row);
        map.set(key, item);
      }
      return [...map].map(([key, item]) => ({ [name]: key, ...item }) as { [P in K]: string } & { new: number; returning: number })
        .sort((a, b) => b.new + b.returning - (a.new + a.returning));
    };
    const dailyCohorts = cohortsFrom(daily.rows ?? []);
    return {
      status: "ok", start, end,
      users: split(totals?.rows, 0),
      sessions: split(totals?.rows, 1),
      byCountry: grouped(countries?.rows, (v) => v, "country").slice(0, 12),
      byLanguage: grouped(landings?.rows, localeOf, "locale"),
      daily: dailyCohorts,
      weekly: weekly ? cohortsFrom(weekly.rows ?? []) : null,
      d1: dayReturn(dailyCohorts, 1, end),
      d7: dayReturn(dailyCohorts, 7, end),
    };
  } catch {
    return { status: "unavailable" };
  }
}

const CACHE_MS = 15 * 60_000;
const cache = new Map<number, { at: number; value: Promise<[BehaviorReading, RetentionReading]> }>();

/**
 * Both readings, one after the other so this page never has more than a few
 * Data API calls in flight next to the GA4 overview (GA4 allows 10 at once per
 * property), kept 15 minutes because the dashboard refreshes every 2 minutes.
 */
export function loadBehaviorAndRetention(days: 7 | 30 | 90): Promise<[BehaviorReading, RetentionReading]> {
  const hit = cache.get(days);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = loadSiteBehavior(days).then(async (behavior) => [behavior, await loadRetention(days)] as [BehaviorReading, RetentionReading]);
  cache.set(days, { at: Date.now(), value });
  // a failed reading is not kept
  void value.then(([b, r]) => { if (b.status !== "ok" || r.status !== "ok") cache.delete(days); });
  return value;
}

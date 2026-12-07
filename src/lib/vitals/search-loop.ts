import { routing } from "@/i18n/routing";
import { addDays, compareProportions, proportion, type Change, type Verdict } from "./behavior";
import type { GoogleDailyPoint, GooglePageRow } from "./reports";

export type OpportunityGap = "missing-key-points" | "missing-interactions" | "rank-5-12-low-ctr";

export type AugmentOpportunity = {
  slug: string;
  locale: string;
  path: string;
  impressions: number;
  clicks: number;
  ctrPct: number;
  position: number;
  hasKeyPoints: boolean;
  hasInteractions: boolean;
  gaps: OpportunityGap[];
  topQueries: { query: string; impressions: number; clicks: number; position: number }[];
};

export type SearchChangeCheck = {
  changeKey: string;
  shipped: string;
  live: string;
  what: string;
  window: { before: [string, string]; after: [string, string] } | null;
  before: string;
  after: string;
  verdict: Verdict | "no-before" | "too-early";
};

export type SearchLoopReading =
  | { status: "unavailable" | "awaiting-report"; searchChanges: SearchChangeCheck[] }
  | {
      status: "ok";
      throughDay: string;
      opportunities: AugmentOpportunity[];
      searchChanges: SearchChangeCheck[];
    };

const LOCALES = new Set<string>(routing.locales);
const INTERACTION_QUERY_RE =
  /\b(work with|stack|interact|synergy|with|vs|liandry|heartsteel|infinity edge|shadowflame|nashor|guinsoo|runaan|zhonya|rabadon)\b|搭配|疊加|互動|觸發|有效嗎|有用吗|叠加|중첩|적용|重複|리안드리|무대|강철심장|존야|데캡|루난|구인수|몰왕|내셔|그림자불꽃|템트리|아이템/i;

const round1 = (value: number) => Math.round(value * 10) / 10;
const fmtCtr = (clicks: number, impressions: number) =>
  impressions > 0 ? `${round1((clicks / impressions) * 100)}% (${clicks}/${impressions})` : "—";

function parseAugmentPath(rawPath: string): { locale: string; slug: string } | null {
  const parts = rawPath.split("?")[0].split("/").filter(Boolean);
  if (parts.length === 2 && parts[0] === "augments") return { locale: "en", slug: parts[1] };
  if (parts.length === 3 && LOCALES.has(parts[0]) && parts[1] === "augments") {
    return { locale: parts[0], slug: parts[2] };
  }
  return null;
}

function evaluateSearchChanges(ledger: Change[], daily: GoogleDailyPoint[] | undefined): SearchChangeCheck[] {
  const rows = ledger.filter((c) => c.metrics.includes("gsc_ctr"));
  if (!rows.length) return [];
  const series = [...(daily ?? [])].sort((a, b) => a.day.localeCompare(b.day));
  const lastDay = series.at(-1)?.day ?? null;
  const firstDay = series[0]?.day ?? null;

  return rows
    .map((change): SearchChangeCheck => {
      if (!lastDay || lastDay < change.live) {
        return {
          changeKey: change.id,
          shipped: change.shipped,
          live: change.live,
          what: change.what,
          window: null,
          before: "—",
          after: "—",
          verdict: "too-early",
        };
      }
      const beforeEnd = addDays(change.shipped, -1);
      const beforeStart = firstDay ? [addDays(beforeEnd, -13), firstDay].sort().at(-1)! : addDays(beforeEnd, -13);
      const afterEnd = [addDays(change.live, 13), lastDay].sort()[0];
      const beforePoints = series.filter((d) => d.day >= beforeStart && d.day <= beforeEnd);
      const afterPoints = series.filter((d) => d.day >= change.live && d.day <= afterEnd);
      const sum = (pts: GoogleDailyPoint[]) =>
        pts.reduce((acc, p) => ({ clicks: acc.clicks + p.clicks, impressions: acc.impressions + p.impressions }), {
          clicks: 0,
          impressions: 0,
        });
      const b = sum(beforePoints);
      const a = sum(afterPoints);
      if (b.impressions === 0) {
        return {
          changeKey: change.id,
          shipped: change.shipped,
          live: change.live,
          what: change.what,
          window: { before: [beforeStart, beforeEnd], after: [change.live, afterEnd] },
          before: "—",
          after: fmtCtr(a.clicks, a.impressions),
          verdict: "no-before",
        };
      }
      const verdict = compareProportions(proportion(b.clicks, b.impressions), proportion(a.clicks, a.impressions)).verdict;
      return {
        changeKey: change.id,
        shipped: change.shipped,
        live: change.live,
        what: change.what,
        window: { before: [beforeStart, beforeEnd], after: [change.live, afterEnd] },
        before: fmtCtr(b.clicks, b.impressions),
        after: fmtCtr(a.clicks, a.impressions),
        verdict,
      };
    })
    .reverse();
}

export function buildSearchLoop(input: {
  google:
    | {
        day: string;
        provisional: boolean;
        clicks: number;
        impressions: number;
        pages?: GooglePageRow[];
        daily?: GoogleDailyPoint[];
      }
    | null
    | undefined;
  guideSlugs: ReadonlySet<string>;
  interactionSlugs: ReadonlySet<string>;
  catalogSlugs: ReadonlySet<string>;
  ledger: Change[];
}): SearchLoopReading {
  const searchChanges = evaluateSearchChanges(input.ledger, input.google?.daily);
  if (!input.google) return { status: "unavailable", searchChanges };
  if (!input.google.pages) return { status: "awaiting-report", searchChanges };

  const opportunities: AugmentOpportunity[] = [];
  for (const row of input.google.pages) {
    const parsed = parseAugmentPath(row.label);
    if (!parsed || !input.catalogSlugs.has(parsed.slug)) continue;
    const impressions = row.value;
    const clicks = row.clicks ?? 0;
    const position = row.position ?? 0;
    const ctr = impressions > 0 ? clicks / impressions : 0;
    const hasKeyPoints = input.guideSlugs.has(parsed.slug);
    const hasInteractions = input.interactionSlugs.has(parsed.slug);
    const topQueries = row.topQueries ?? [];
    const asksInteraction = topQueries.some((q) => INTERACTION_QUERY_RE.test(q.query));

    const gaps: OpportunityGap[] = [];
    if (!hasKeyPoints && impressions >= 20) gaps.push("missing-key-points");
    if (!hasInteractions && asksInteraction) gaps.push("missing-interactions");
    if (position >= 4.5 && position <= 12.5 && ctr < 0.02 && impressions >= 30) gaps.push("rank-5-12-low-ctr");
    if (!gaps.length) continue;

    opportunities.push({
      slug: parsed.slug,
      locale: parsed.locale,
      path: row.label,
      impressions,
      clicks,
      ctrPct: round1(ctr * 100),
      position: round1(position),
      hasKeyPoints,
      hasInteractions,
      gaps,
      topQueries,
    });
  }

  opportunities.sort((a, b) => b.impressions - a.impressions || a.position - b.position);
  return {
    status: "ok",
    throughDay: input.google.day,
    opportunities: opportunities.slice(0, 15),
    searchChanges,
  };
}

import { GA_FIRST_DAY, MIN_SAMPLE, type BehaviorReading } from "./behavior";
import type { DemographicsReading } from "./demographics";
import type { Metric } from "./reports";

/** The owner's traffic goal (memory 2026-11: 10,000 visitors a month). */
export const MONTHLY_VISITOR_GOAL = 10_000;

export type SummaryLine = { topic: "visitors" | "search" | "augment" | "change" | "alerts"; text: string; source: string };

export type SummaryHealth = {
  now?: string;
  degradedLanes?: string[];
  driftedCount?: number;
  bingStatus?: string;
  livePatch?: string | null;
  statsPatch?: string | null;
};

const VERDICT_ZH = {
  up: "明顯上升", down: "明顯下降", flat: "看不出差別", thin: "樣本太少，還不能比", "no-before": "改動前沒有資料", "too-early": "上線還不到一整天",
} as const;

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;
const fmt = (n: number) => new Intl.NumberFormat("en", { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);

/**
 * The few lines on top of /admin/vitals, in zh-TW, built only from readings
 * already on the page; a missing reading says so (讀不到), never 0.
 */
export function summarize(input: {
  demographics: DemographicsReading;
  googleClicks: Metric[];
  behavior: BehaviorReading;
  health?: SummaryHealth;
}): SummaryLine[] {
  const lines: SummaryLine[] = [];

  const users = input.demographics.status === "ok" ? input.demographics.items.find((i) => i.dimension === "newVsReturning") : undefined;
  if (input.demographics.status === "ok" && users?.status === "ok") {
    const { start, end } = input.demographics;
    const first = start < GA_FIRST_DAY ? GA_FIRST_DAY : start;
    const span = days(first, end);
    const perDay = users.total / span;
    const pace = perDay * 30;
    lines.push({
      topic: "visitors",
      text: `訪客：${first} 到 ${end} 共 ${fmt(users.total)} 位 GA4 使用者（${span} 天，平均每天 ${fmt(perDay)}），換算 30 天約 ${fmt(pace)}，是每月 ${fmt(MONTHLY_VISITOR_GOAL)} 目標的 ${fmt(pace / MONTHLY_VISITOR_GOAL * 100)}%。`,
      source: "GA4 Data API activeUsers by newVsReturning over the range (browsers, not people); the 30-day figure is that rate carried forward",
    });
  } else {
    lines.push({ topic: "visitors", text: "訪客：GA4 這次讀不到。", source: "GA4 Data API" });
  }

  const last = [...input.googleClicks].sort((a, b) => a.day.localeCompare(b.day)).at(-1);
  lines.push(last
    ? { topic: "search", text: `Google 搜尋：最新一天 ${last.day} 有 ${fmt(last.value)} 次點擊。`, source: "Search Console, nightly traffic report" }
    : { topic: "search", text: "Google 搜尋：還沒有讀到 Search Console 的數字。", source: "Search Console, nightly traffic report" });

  const augment = input.behavior.status === "ok" ? input.behavior.templates.find((t) => t.template === "augment") : undefined;
  if (augment && augment.views > 0) {
    const next = (augment.events.internal_link ?? 0) / augment.views * 100;
    const thin = augment.views < MIN_SAMPLE ? "，樣本太少" : "";
    lines.push({
      topic: "augment",
      text: `augment 頁：每 100 次瀏覽有 ${fmt(next)} 次點到站內別頁（共 ${fmt(augment.views)} 次瀏覽${thin}）。`,
      source: "GA4 events internal_link / page_view on augment pages",
    });
  } else {
    lines.push({ topic: "augment", text: "augment 頁：GA4 這次讀不到瀏覽數。", source: "GA4 events" });
  }

  const change = input.behavior.status === "ok" ? input.behavior.changes[0] : undefined;
  if (change) {
    const first = change.metrics[0];
    lines.push({
      topic: "change",
      text: `最新改動「${change.id}」（${change.shipped} 上線）：${first ? `${first.metric} ${VERDICT_ZH[first.verdict]}` : "沒有指定指標"}。`,
      source: "src/lib/vitals/site-changes.json, compared on GA4 events (95%)",
    });
  }

  if (input.health) {
    const warnings: string[] = [];
    const nowDay = (input.health.now ?? new Date().toISOString()).slice(0, 10);
    if (last && days(last.day, nowDay) - 1 > 5) {
      warnings.push(`Search Console 最新只到 ${last.day}（超過 5 天未更新）`);
    }
    if (input.health.bingStatus === "error" || input.health.bingStatus === "property") {
      warnings.push("Bing Webmaster 讀取失敗");
    }
    if (input.health.livePatch && input.health.statsPatch && input.health.livePatch !== input.health.statsPatch) {
      warnings.push(`統計版本落後正式版本（正式 ${input.health.livePatch} vs 統計 ${input.health.statsPatch}）`);
    }
    if (input.health.degradedLanes?.length) {
      warnings.push(`資料管線退化（${input.health.degradedLanes.join("、")}）`);
    }
    if (input.health.driftedCount && input.health.driftedCount > 0) {
      warnings.push(`${fmt(input.health.driftedCount)} 條攻略重點／互動因改版隱藏待修`);
    }
    if (warnings.length) {
      lines.push({
        topic: "alerts",
        text: `健康警示：${warnings.join("；")}。`,
        source: "pipeline-status.json, traffic-vitals-reading, content-drift check",
      });
    }
  }
  return lines;
}

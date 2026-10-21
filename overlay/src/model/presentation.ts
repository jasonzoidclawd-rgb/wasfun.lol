import type { DecisionGrade } from "../contracts/decision";

/**
 * The site's S+ to C tier scale (colours from its tier badges). A grade is the
 * card's place among the augments of that rarity this champion can be offered,
 * ranked by the model: top 10% S+, next 20% S, next 30% A, next 25% B, last 15% C
 * (decision/grade.ts).
 */
export const GRADE_TIERS: Record<DecisionGrade, { tier: string; color: string }> = {
  hot: { tier: "S+", color: "#ff4655" },
  strong: { tier: "S", color: "#ff8c00" },
  steady: { tier: "A", color: "#3b82f6" },
  average: { tier: "B", color: "#22c55e" },
  weak: { tier: "C", color: "#6b7280" },
};

/** Under a card whose name matched no augment: new this patch, not in the data yet. */
const NO_DATA_LABELS: Record<SupportedLocale, string> = {
  en: "No data yet",
  "zh-TW": "尚無資料",
  "zh-CN": "暂无数据",
  ja: "データなし",
  ko: "데이터 없음",
};

/**
 * Under a card the champion's augment pool says it cannot be offered: its kit
 * tags, resource or abilities do not fit this champion (scoring/pool-orchestrator.ts).
 */
const HARD_WARNING_LABELS: Record<SupportedLocale, string> = {
  en: "Doesn't fit",
  "zh-TW": "不適合此英雄",
  "zh-CN": "不适合此英雄",
  ja: "このチャンピオンに不向き",
  ko: "챔피언과 안 맞음",
};

type SupportedLocale = "en" | "zh-TW" | "zh-CN" | "ja" | "ko";

function supportedLocale(locale: string): SupportedLocale {
  if (locale.toLowerCase().startsWith("zh-tw")) return "zh-TW";
  if (locale.toLowerCase().startsWith("zh-cn")) return "zh-CN";
  if (locale.toLowerCase().startsWith("ja")) return "ja";
  if (locale.toLowerCase().startsWith("ko")) return "ko";
  return "en";
}

/** Pool rules about the champion's kit: a card that breaks one is offered but fits poorly. */
const KIT_EXCLUSIONS = new Set(["hard-exclusion", "ability-ineligible", "resource-mismatch", "tag-mismatch"]);

/**
 * What a graded card's badge shows. The game only offers cards in the
 * champion's pool, so a card our pool rules reject for anything but its kit
 * (another rarity than the screen, not in the live catalog) was most likely
 * misread: it gets no badge rather than a false C.
 */
export function cardBadge(warnings: ReadonlyArray<string>): "grade" | "kit-warning" | "hidden" {
  if (!warnings.includes("hard-incompatible")) return "grade";
  const reason = warnings.find((warning) => warning.startsWith("excluded:"))?.slice("excluded:".length);
  return reason && KIT_EXCLUSIONS.has(reason) ? "kit-warning" : "hidden";
}

export function localizedHardWarning(locale: string): string {
  return HARD_WARNING_LABELS[supportedLocale(locale)];
}

export function localizedNoData(locale: string): string {
  return NO_DATA_LABELS[supportedLocale(locale)];
}

export function confirmPickedAugment(
  pickedAugments: string[],
  offeredAugmentSlugs: string[],
  regionIndex: number,
): string[] {
  const selected = offeredAugmentSlugs[regionIndex];
  if (!selected || pickedAugments.includes(selected)) return pickedAugments;
  return [...pickedAugments, selected];
}

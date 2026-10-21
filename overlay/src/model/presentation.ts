import type { DecisionGrade } from "../contracts/decision";

/** The site's tier scale: ARAMKit tier 1 … 5 (champion-tiers.json) as S+ … C. */
export type TierLetter = "S+" | "S" | "A" | "B" | "C";

const TIER_LETTERS: Record<number, TierLetter> = { 1: "S+", 2: "S", 3: "A", 4: "B", 5: "C" };

/** Class suffix per letter, the same names as the site's grade frames (`.ent.g-*`). */
export const TIER_CLASS: Record<TierLetter, string> = {
  "S+": "g-splus",
  S: "g-s",
  A: "g-a",
  B: "g-b",
  C: "g-c",
};

export interface ChampionTiers {
  provider: string | null;
  patch: string | null;
  dataDate: string | null;
  /** champion slug → augment slug → ARAMKit tier (1 best … 5). */
  champions: Record<string, Record<string, number>>;
}

/**
 * The card's grade for this champion: ARAMKit's own tier for the pair, as on
 * the site's champion pages. Null when ARAMKit has no tier for it (a new
 * augment, or fewer than 400 games): the card then gets no badge.
 */
export function cardTier(
  tiers: ChampionTiers | null,
  championSlug: string | null,
  augmentSlug: string,
): TierLetter | null {
  if (!tiers || !championSlug) return null;
  return tierLetter(tiers.champions[championSlug]?.[augmentSlug]);
}

/** ARAMKit tier 1 … 5 as its letter; null for anything else. */
export function tierLetter(tier: number | null | undefined): TierLetter | null {
  return TIER_LETTERS[tier ?? 0] ?? null;
}

/**
 * The decision model's grade words. The in-game badges show ARAMKit tiers
 * instead; these stay for the member coach and its parity tests.
 */
const GRADE_LABELS: Record<string, Record<DecisionGrade, string>> = {
  en: {
    hot: "Hot",
    strong: "Strong",
    steady: "Steady",
    average: "Average",
    weak: "Warning",
  },
  "zh-TW": {
    hot: "極佳",
    strong: "強勢",
    steady: "穩定",
    average: "普通",
    weak: "警示",
  },
  "zh-CN": {
    hot: "极佳",
    strong: "强势",
    steady: "稳定",
    average: "普通",
    weak: "警示",
  },
  ja: {
    hot: "最適",
    strong: "強力",
    steady: "安定",
    average: "平均",
    weak: "警告",
  },
  ko: {
    hot: "최상",
    strong: "강력",
    steady: "안정",
    average: "보통",
    weak: "경고",
  },
};

function labelLocale(locale: string): keyof typeof GRADE_LABELS {
  if (locale.toLowerCase().startsWith("zh-tw")) return "zh-TW";
  if (locale.toLowerCase().startsWith("zh-cn")) return "zh-CN";
  if (locale.toLowerCase().startsWith("ja")) return "ja";
  if (locale.toLowerCase().startsWith("ko")) return "ko";
  return "en";
}

export function localizedGrade(grade: DecisionGrade, locale: string): string {
  return GRADE_LABELS[labelLocale(locale)][grade];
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

type BadgeLocale = "en" | "zh-TW" | "zh-CN" | "ja" | "ko";

/** Before the chance a reroll beats the best card on screen. */
const REROLL_LABELS: Record<BadgeLocale, string> = {
  en: "Reroll beats best",
  "zh-TW": "重骰勝過最佳",
  "zh-CN": "重掷胜过最佳",
  ja: "リロールで最良超え",
  ko: "리롤로 최고 초과",
};

function badgeLocale(locale: string): BadgeLocale {
  const lower = locale.toLowerCase();
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hant")) return "zh-TW";
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("ja")) return "ja";
  if (lower.startsWith("ko")) return "ko";
  return "en";
}

export function localizedRerollLabel(locale: string): string {
  return REROLL_LABELS[badgeLocale(locale)];
}

/** The win rate's label: for pick `pick` when it is that pick's number, else plain. */
export function localizedWinRateLabel(locale: string, pick: number | null): string {
  if (pick === null) return "WR";
  switch (badgeLocale(locale)) {
    case "zh-TW":
      return `第${pick}輪 WR`;
    case "zh-CN":
      return `第${pick}轮 WR`;
    case "ja":
      return `${pick}回目 WR`;
    case "ko":
      return `${pick}번째 WR`;
    default:
      return `Pick ${pick} WR`;
  }
}

/**
 * A card with no grade yet (new this patch, or under 400 games for the
 * champion): a short word for the frame and a line saying the grade comes on
 * its own once there is data, since the overlay fetches grades every game.
 */
const PENDING_LABELS: Record<BadgeLocale, { word: string; note: string }> = {
  en: { word: "Soon", note: "Collecting data · grade shows once it's in" },
  "zh-TW": { word: "收集中", note: "資料收集中，有資料後自動顯示評級" },
  "zh-CN": { word: "收集中", note: "数据收集中，有数据后自动显示评级" },
  ja: { word: "収集中", note: "データ収集中・揃い次第評価を表示" },
  ko: { word: "수집 중", note: "데이터 수집 중 · 준비되면 등급 표시" },
};

export function localizedPending(locale: string): { word: string; note: string } {
  return PENDING_LABELS[badgeLocale(locale)];
}

/** 54.25 → "54.3%". */
export const formatRate = (value: number) => `${value.toFixed(1)}%`;

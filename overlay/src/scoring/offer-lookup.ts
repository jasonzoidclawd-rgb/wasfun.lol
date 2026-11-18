import { NAME_FIELDS } from "../model/names";
import { abilityAugmentFit } from "./ability-augment-fit";
import { computeOracleScore, type ComboTier, type ScoredAugment } from "./oracle-score";
import {
  probabilityOfTarget,
  scoreToTier,
  type ChampionPoolBreakdown,
  type PoolAugment,
} from "./probability";
import type { AbilityProfile } from "./types";

export type OverlayAugmentLookup = Map<string, PoolAugment>;

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }

  return dp[m][n];
}

function isHanText(value: string): boolean {
  return /^\p{Script=Han}+$/u.test(value);
}

function hanOnly(value: string): string {
  return value.match(/\p{Script=Han}/gu)?.join("") ?? "";
}

function matchCjkTextWindow(
  cleaned: string,
  lookup: OverlayAugmentLookup,
): PoolAugment | null {
  const cleanedHan = hanOnly(cleaned);
  if (cleanedHan.length < 3) return null;

  let bestMatch: PoolAugment | null = null;
  let bestDistance = Infinity;
  let ambiguous = false;

  for (const [name, augment] of lookup) {
    if (name.length < 4 || !isHanText(name)) continue;

    let distance = Infinity;
    const minWindowLength = Math.max(1, name.length - 1);
    const maxWindowLength = Math.min(cleanedHan.length, name.length + 1);

    for (let windowLength = minWindowLength; windowLength <= maxWindowLength; windowLength++) {
      for (let start = 0; start <= cleanedHan.length - windowLength; start++) {
        distance = Math.min(
          distance,
          levenshtein(cleanedHan.slice(start, start + windowLength), name),
        );
      }
    }

    if (distance > 1) continue;

    if (distance < bestDistance) {
      bestMatch = augment;
      bestDistance = distance;
      ambiguous = false;
    } else if (distance === bestDistance && bestMatch?.slug !== augment.slug) {
      ambiguous = true;
    }
  }

  return ambiguous ? null : bestMatch;
}

// Letters the decomposition below leaves whole.
const LETTER_FOLDS: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
  ı: "i",
  þ: "th",
  ð: "d",
};

/**
 * Latin letters without their accents: the recognizer drops or adds them (an
 * English-language engine reading "Überladung" or a Vietnamese "ă"), and a
 * name keeps its meaning without them. Only the Latin blocks are touched, so
 * kana and Hangul keep their marks.
 */
function foldAccents(value: string): string {
  return value
    .replace(/[ßæœøłđıþð]/g, (letter) => LETTER_FOLDS[letter])
    .replace(/[\u00C0-\u024F\u1E00-\u1EFF]+/g, (run) => run.normalize("NFD").replace(/\p{M}/gu, ""))
    .replace(/([a-z])\p{M}+/gu, "$1"); // the dot a Turkish İ leaves after lowercasing
}

export function normalizeAugmentNameForLookup(value: string): string {
  return foldAccents(
    value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/[\s:：'".,!！?？¡¿-]/g, ""),
  );
}

function addName(
  lookup: OverlayAugmentLookup,
  name: string | undefined,
  augment: PoolAugment,
) {
  if (!name) return;
  const key = normalizeAugmentNameForLookup(name);
  if (key) lookup.set(key, augment);
}

function poolAugmentsBySlug(poolData: ChampionPoolBreakdown | null): Map<string, PoolAugment> {
  const map = new Map<string, PoolAugment>();
  if (!poolData) return map;

  for (const augment of [
    ...poolData.silver.augments,
    ...poolData.gold.augments,
    ...poolData.prismatic.augments,
  ]) {
    map.set(augment.slug, augment);
  }

  return map;
}

function rarityCounts(augments: ScoredAugment[]): Record<ScoredAugment["rarity"], number> {
  return augments.reduce(
    (accumulator, augment) => {
      accumulator[augment.rarity] += 1;
      return accumulator;
    },
    { silver: 0, gold: 0, prismatic: 0 },
  );
}

function fallbackScoredAugment(args: {
  augment: ScoredAugment;
  championWinRate?: number | null;
  comboTier?: ComboTier;
  abilityProfile?: AbilityProfile;
  rarityTotal: number;
}): PoolAugment {
  const { augment, championWinRate, comboTier, abilityProfile, rarityTotal } = args;
  const result = computeOracleScore({
    augment,
    championWinRate: championWinRate ?? undefined,
    comboTier,
    abilityProfile,
    isSystemBreaker: augment.flags?.system_breaker === true,
    abilityAugmentFit: abilityAugmentFit(
      { slug: augment.slug, type: augment.type, wikiDescription: augment.wikiDescription },
      abilityProfile,
    ),
  });

  return {
    slug: augment.slug,
    name: augment.name,
    name_zh_TW: augment.name_zh_TW,
    lifecycle: augment.flags?.lifecycle,
    win_rate: augment.win_rate ?? 50,
    score: result.total,
    tier: scoreToTier(result.total),
    rarity: augment.rarity,
    probability: probabilityOfTarget(rarityTotal, 1, 3),
    probabilityWithReroll: probabilityOfTarget(rarityTotal, 1, 6),
  };
}

export function buildOverlayAugmentLookup(args: {
  allAugments: ScoredAugment[];
  poolData: ChampionPoolBreakdown | null;
  championWinRate?: number | null;
  comboTiers?: Map<string, ComboTier>;
  abilityProfile?: AbilityProfile;
}): OverlayAugmentLookup {
  const lookup: OverlayAugmentLookup = new Map();
  const poolBySlug = poolAugmentsBySlug(args.poolData);
  const counts = rarityCounts(args.allAugments);

  for (const augment of args.allAugments) {
    const availabilityStatus = augment.availability?.status;
    const nonOfferable = availabilityStatus
      ? availabilityStatus !== "confirmed_live"
      : augment.flags?.lifecycle === "removed";
    if (nonOfferable) {
      continue;
    }

    const scored = poolBySlug.get(augment.slug) ?? fallbackScoredAugment({
      augment,
      championWinRate: args.championWinRate,
      comboTier: args.comboTiers?.get(augment.slug),
      abilityProfile: args.abilityProfile,
      rarityTotal: counts[augment.rarity],
    });

    for (const field of NAME_FIELDS) addName(lookup, augment[field], scored);
  }

  return lookup;
}

export function matchAugmentName(
  ocrText: string,
  lookup: OverlayAugmentLookup,
): PoolAugment | null {
  if (!ocrText) return null;
  const cleaned = normalizeAugmentNameForLookup(ocrText);
  if (!cleaned) return null;

  const exact = lookup.get(cleaned);
  if (exact) return exact;

  // A clipped or padded title can hold one name and sit inside another (巨人殺 holds
  // 巨人 and sits in 巨人殺手): take the name closest in length, and on a tie between
  // two augments leave it to the edit-distance checks below.
  let nearest: PoolAugment | null = null;
  let nearestGap = Infinity;
  let tied = false;
  for (const [name, augment] of lookup) {
    if (cleaned.length >= 2 && name.length >= 2 && (cleaned.includes(name) || name.includes(cleaned))) {
      const gap = Math.abs(name.length - cleaned.length);
      if (gap < nearestGap) {
        nearest = augment;
        nearestGap = gap;
        tied = false;
      } else if (gap === nearestGap && nearest?.slug !== augment.slug) {
        tied = true;
      }
    }
  }
  if (nearest && !tied) return nearest;

  const cjkTitleMatch = matchCjkTextWindow(cleaned, lookup);
  if (cjkTitleMatch) return cjkTitleMatch;
  // A Han character is a word: two edits in a four-character title make another
  // name, and the window match above already forgives one misread character.
  if (isHanText(cleaned)) return null;

  let bestMatch: PoolAugment | null = null;
  let bestDist = Infinity;
  let ambiguous = false;
  for (const [name, augment] of lookup) {
    const dist = levenshtein(cleaned, name);
    const threshold = Math.ceil(Math.min(cleaned.length, name.length) * 0.3);
    if (dist > threshold) continue;
    if (dist < bestDist) {
      bestDist = dist;
      bestMatch = augment;
      ambiguous = false;
    } else if (dist === bestDist && bestMatch?.slug !== augment.slug) {
      ambiguous = true;
    }
  }

  return ambiguous ? null : bestMatch;
}

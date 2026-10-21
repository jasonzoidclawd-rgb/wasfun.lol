/**
 * What rerolling one card is worth, from the champion's own win rates.
 *
 * A reroll replaces that card with another augment of the same rarity that is
 * not already on screen (GAME_MECHANICS.md §3). Which augment comes up is not
 * published, so every augment of that rarity the champion has a rate for counts
 * as equally likely: an estimate, not the game's real odds.
 */

export interface AugmentRate {
  /** The champion's own win rate with the augment, percent. */
  wr: number;
  /** How often the champion takes it, percent. */
  pr: number | null;
  rarity: "silver" | "gold" | "prismatic";
}

export interface RerollOdds {
  /** Share of possible replacements with a higher win rate, 0 to 1. */
  better: number;
  /** Average replacement win rate minus this card's, points. */
  change: number;
  /** Augments the reroll could bring. */
  poolSize: number;
}

export function rerollOdds(
  slug: string,
  visibleSlugs: ReadonlyArray<string>,
  rates: Readonly<Record<string, AugmentRate>>,
): RerollOdds | null {
  const card = rates[slug];
  if (!card) return null;
  const shown = new Set(visibleSlugs);
  shown.add(slug);
  const pool = Object.entries(rates)
    .filter(([other, rate]) => rate.rarity === card.rarity && !shown.has(other))
    .map(([, rate]) => rate.wr);
  if (pool.length === 0) return null;
  const better = pool.filter((wr) => wr > card.wr).length / pool.length;
  const mean = pool.reduce((sum, wr) => sum + wr, 0) / pool.length;
  return { better, change: Math.round((mean - card.wr) * 10) / 10, poolSize: pool.length };
}

/** An augment offered this patch, with its names in the overlay's languages. */
export interface LiveAugment {
  slug: string;
  rarity: AugmentRate["rarity"];
  names: string[];
}

/** One champion's rates as wasfun.lol serves them (/api/overlay/champion-rates). */
export interface ChampionRates {
  provider: string | null;
  patch: string | null;
  dataDate: string | null;
  augments: Record<string, AugmentRate>;
  /**
   * ARAMKit's tier (1 = S+ … 5 = C) per augment slug, or null when the site
   * does not send tiers yet; the badges then use the bundled ones.
   */
  tiers: Record<string, number> | null;
  /** Every live augment, so cards newer than this build can be read. */
  live: LiveAugment[];
}

const RARITIES = new Set(["silver", "gold", "prismatic"]);
const isRate = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
const text = (value: unknown) => (typeof value === "string" ? value : null);

/**
 * The rates for `champion` from a response body, keeping only well-formed
 * rows; null when the body is for another champion or not a rates answer.
 */
export function parseChampionRates(body: unknown, champion: string): ChampionRates | null {
  if (typeof body !== "object" || body === null) return null;
  const record = body as Record<string, unknown>;
  if (record.champion !== champion) return null;
  if (typeof record.augments !== "object" || record.augments === null) return null;
  const augments: Record<string, AugmentRate> = {};
  let tiers: Record<string, number> | null = null;
  for (const [slug, row] of Object.entries(record.augments as Record<string, unknown>)) {
    if (typeof row !== "object" || row === null) continue;
    const { wr, pr, rarity, tier } = row as Record<string, unknown>;
    if ("tier" in row) tiers ??= {};
    if (isTier(tier)) (tiers ??= {})[slug] = tier;
    if (!isRate(wr) || typeof rarity !== "string" || !RARITIES.has(rarity)) continue;
    augments[slug] = { wr, pr: isRate(pr) ? pr : null, rarity: rarity as AugmentRate["rarity"] };
  }
  return {
    provider: text(record.provider),
    patch: text(record.patch),
    dataDate: text(record.dataDate),
    augments,
    tiers,
    live: parseLive(record.live),
  };
}

const isTier = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;

function parseLive(value: unknown): LiveAugment[] {
  if (!Array.isArray(value)) return [];
  const live: LiveAugment[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const { slug, rarity, names } = entry as Record<string, unknown>;
    if (typeof slug !== "string" || typeof rarity !== "string" || !RARITIES.has(rarity)) continue;
    if (!Array.isArray(names)) continue;
    const kept = names.filter((name): name is string => typeof name === "string" && name.length > 0);
    if (kept.length) live.push({ slug, rarity: rarity as LiveAugment["rarity"], names: kept });
  }
  return live;
}

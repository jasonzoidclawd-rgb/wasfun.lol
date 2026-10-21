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

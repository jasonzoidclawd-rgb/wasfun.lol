import { parseBuilds, type OverlayBuilds } from "./builds";
import { parsePairs, type AugmentPair } from "./combos";
import { parseOffer, type OfferInputs } from "./offerOdds";

/**
 * What a reroll is worth on a pick screen, in ARAMKit's tiers for the
 * champion. Rerolling a card that is not the best on screen only pays when
 * the new card beats the best one, and rerolling the best card is a bet on the
 * same thing, so a screen has one number: the chance a reroll brings a better
 * tier than the best card showing (Jason's choice, Oct 21; Fable review
 * wasfun-overlay/2026-10-21-reroll-pool-fable-review-2.md).
 *
 * A reroll replaces a card with another augment of the same rarity that is
 * not already on screen (GAME_MECHANICS.md §3). Which one comes up is not
 * published, so every candidate counts as equally likely: an estimate, not
 * the game's odds. The candidates are the live augments the champion has an
 * ARAMKit row for, at any number of games (the site's `pool`): an augment it
 * has no row for is one it is not offered.
 */

export interface AugmentRate {
  /** The champion's own win rate with the augment, percent. */
  wr: number;
  /** How often the champion takes it, percent. */
  pr: number | null;
  rarity: "silver" | "gold" | "prismatic";
  /** The win rate at each pick ("1" to "4") with enough games, when the site sends it. */
  picks: Record<string, number>;
  /** The pick rate at each pick, under the same rule as `picks`. */
  prPicks: Record<string, number>;
  /**
   * How the champion's own win rate with the augment (all picks) moved since
   * the previous release, in points, however small; null when there was no
   * comparable release (too few games then or now, another patch).
   */
  wrChange: number | null;
  /** The same for the pick rate (all picks), in points. */
  prChange: number | null;
}

export interface RerollOdds {
  /** Chance a reroll brings a better tier than the best card on screen, 0 to 1. */
  up: number;
  /** Augments the reroll could bring. */
  poolSize: number;
  /** The card slot (index into the cards on screen) of that best card. */
  best: number;
}

/**
 * `cards`: the slugs on screen; `cardTiers`: the tier each one shows (1 = S+
 * … 5 = C), null for a card without one. `pool`: tier per candidate augment;
 * `rarityOf`: the rarity of every live augment. Null when no card has a tier,
 * when the best card is already S+ (nothing can beat it, so the number would
 * always be 0%), or when nothing could come up.
 */
export function rerollBeatsBest(
  cards: ReadonlyArray<string>,
  cardTiers: ReadonlyArray<number | null>,
  pool: Readonly<Record<string, number>>,
  rarityOf: ReadonlyMap<string, AugmentRate["rarity"]>,
): RerollOdds | null {
  let best = -1;
  cardTiers.forEach((tier, slot) => {
    if (tier !== null && (best < 0 || tier < (cardTiers[best] as number))) best = slot;
  });
  if (best < 0) return null;
  const bestTier = cardTiers[best] as number;
  if (bestTier <= 1) return null;
  const rarity = rarityOf.get(cards[best]);
  if (!rarity) return null;
  const shown = new Set(cards);
  const candidates = Object.entries(pool).filter(
    ([slug]) => rarityOf.get(slug) === rarity && !shown.has(slug),
  );
  if (candidates.length === 0) return null;
  const better = candidates.filter(([, tier]) => tier < bestTier).length;
  return { up: better / candidates.length, poolSize: candidates.length, best };
}

/**
 * Whether the pool is the patch being played. ARAMKit's data lags a patch by
 * days to weeks; until it catches up the new augments are missing from the
 * pool and the removed ones are in it, so the number is not shown.
 */
export function poolIsCurrent(rates: ChampionRates | null): rates is ChampionRates & { pool: Record<string, number> } {
  return Boolean(rates?.pool && rates.patch && rates.gamePatch && rates.patch === rates.gamePatch);
}

/** An augment offered this patch, with its names in the overlay's languages. */
export interface LiveAugment {
  slug: string;
  rarity: AugmentRate["rarity"];
  names: string[];
  /** The site's catalog dates this augment to the game's patch; absent otherwise. */
  newThisPatch?: true;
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
  /** Tier per augment a reroll can bring (see `rerollBeatsBest`), when the site sends it. */
  pool: Record<string, number> | null;
  /** The patch being played, when the site sends it; `patch` is the data's. */
  gamePatch: string | null;
  /** The date of the release `wrChange` is measured against, when the site sends it. */
  changeSince: string | null;
  /** The champion's item builds (model/builds.ts), when the site sends them. */
  builds: OverlayBuilds | null;
  /** The champion's best augment pairs (model/combos.ts), best first; empty when the site sends none. */
  pairs: AugmentPair[];
  /**
   * The offer-odds inputs (model/offerOdds.ts), sent only while the site's
   * owner test switch is on; null otherwise.
   */
  offer: OfferInputs | null;
}

/**
 * The answer with its augment statistics taken out when the site withholds them
 * (WASFUN_AUGMENT_STATS off). Rates are fetched once per champion, so an answer
 * from before the switch would otherwise keep its win rates and tiers on the
 * cards for the rest of the game. Names and item builds stay.
 */
export function withheldRates(rates: ChampionRates, augmentStatsWithheld: boolean): ChampionRates {
  if (!augmentStatsWithheld) return rates;
  return { ...rates, augments: {}, tiers: null, pool: null, pairs: [], offer: null };
}

const RARITIES = new Set(["silver", "gold", "prismatic"]);
const isRate = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
const isChange = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 100;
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
    const { wr, pr, rarity, tier, picks, prPicks, wrChange, prChange } = row as Record<string, unknown>;
    if ("tier" in row) tiers ??= {};
    if (isTier(tier)) (tiers ??= {})[slug] = tier;
    if (!isRate(wr) || typeof rarity !== "string" || !RARITIES.has(rarity)) continue;
    augments[slug] = {
      wr,
      pr: isRate(pr) ? pr : null,
      rarity: rarity as AugmentRate["rarity"],
      picks: parsePicks(picks),
      prPicks: parsePicks(prPicks),
      wrChange: isChange(wrChange) ? wrChange : null,
      prChange: isChange(prChange) ? prChange : null,
    };
  }
  return {
    provider: text(record.provider),
    patch: text(record.patch),
    dataDate: text(record.dataDate),
    augments,
    tiers,
    live: parseLive(record.live),
    pool: parsePool(record.pool),
    gamePatch: text(record.gamePatch),
    changeSince: text(record.changeSince),
    builds: parseBuilds(record.builds),
    pairs: parsePairs(record.pairs),
    offer: parseOffer(record.offer),
  };
}

function parsePool(value: unknown): Record<string, number> | null {
  if (typeof value !== "object" || value === null) return null;
  const pool: Record<string, number> = {};
  for (const [slug, tier] of Object.entries(value)) {
    if (isTier(tier)) pool[slug] = tier;
  }
  return pool;
}

const isTier = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;

function parsePicks(value: unknown): Record<string, number> {
  const picks: Record<string, number> = {};
  if (typeof value !== "object" || value === null) return picks;
  for (const [pick, wr] of Object.entries(value)) {
    if (/^[1-4]$/.test(pick) && isRate(wr)) picks[pick] = wr;
  }
  return picks;
}

/** The win rate for pick `pick` when there is one, else the all-picks average. */
export function pickWinRate(rate: AugmentRate, pick: number | null): { wr: number; pick: number | null } {
  const forPick = pick === null ? undefined : rate.picks[String(pick)];
  return forPick === undefined ? { wr: rate.wr, pick: null } : { wr: forPick, pick };
}

/** The pick rate for pick `pick` when there is one, else the all-picks rate; null when neither is known. */
export function pickPickRate(rate: AugmentRate, pick: number | null): { pr: number; pick: number | null } | null {
  const forPick = pick === null ? undefined : rate.prPicks[String(pick)];
  if (forPick !== undefined) return { pr: forPick, pick };
  return rate.pr === null ? null : { pr: rate.pr, pick: null };
}

function parseLive(value: unknown): LiveAugment[] {
  if (!Array.isArray(value)) return [];
  const live: LiveAugment[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const { slug, rarity, names, newThisPatch } = entry as Record<string, unknown>;
    if (typeof slug !== "string" || typeof rarity !== "string" || !RARITIES.has(rarity)) continue;
    if (!Array.isArray(names)) continue;
    const kept = names.filter((name): name is string => typeof name === "string" && name.length > 0);
    if (kept.length) {
      live.push({ slug, rarity: rarity as LiveAugment["rarity"], names: kept, ...(newThisPatch === true ? { newThisPatch: true as const } : {}) });
    }
  }
  return live;
}

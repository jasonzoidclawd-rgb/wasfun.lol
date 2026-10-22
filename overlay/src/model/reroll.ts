import { parseBuilds, type OverlayBuilds } from "./builds";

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
  /** How far `wr` can be trusted from its games (see Confidence), when the site sends it. */
  conf?: Confidence;
  /** The same per entry of `picks`. */
  pickConf?: Record<string, Confidence>;
}

/** `solid`: 2,000+ games behind the rate (about ±1pp); `thin`: 400 to 1,999 (about ±2pp). */
export type Confidence = "solid" | "thin";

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
 * `rarityOf`: the rarity of every live augment. Null when no card has a tier
 * or nothing could come up.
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
  /** New in the patch being played, so no data can exist for it yet. */
  newThisPatch?: boolean;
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
  /** The champion's own win rate, when the site sends it. */
  championWr: number | null;
  /**
   * The champion's own average over its augment rows, "all" picks and per
   * pick ("1" to "4"), that a card's win rate is compared with; empty when the
   * site does not send it.
   */
  baselines: Record<string, number>;
  /** The champion's item builds (model/builds.ts), when the site sends them. */
  builds: OverlayBuilds | null;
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
    const { wr, pr, rarity, tier, picks, conf, pickConf } = row as Record<string, unknown>;
    if ("tier" in row) tiers ??= {};
    if (isTier(tier)) (tiers ??= {})[slug] = tier;
    if (!isRate(wr) || typeof rarity !== "string" || !RARITIES.has(rarity)) continue;
    const rate: AugmentRate = {
      wr,
      pr: isRate(pr) ? pr : null,
      rarity: rarity as AugmentRate["rarity"],
      picks: parsePicks(picks),
    };
    if (isConfidence(conf)) rate.conf = conf;
    const confs = parsePickConf(pickConf);
    if (confs) rate.pickConf = confs;
    augments[slug] = rate;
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
    championWr: isRate(record.championWr) ? record.championWr : null,
    baselines: parseBaselines(record.baselines),
    builds: parseBuilds(record.builds),
  };
}

const isConfidence = (value: unknown): value is Confidence => value === "solid" || value === "thin";

function parsePickConf(value: unknown): Record<string, Confidence> | null {
  if (typeof value !== "object" || value === null) return null;
  const confs: Record<string, Confidence> = {};
  for (const [pick, conf] of Object.entries(value)) {
    if (/^[1-4]$/.test(pick) && isConfidence(conf)) confs[pick] = conf;
  }
  return confs;
}

function parseBaselines(value: unknown): Record<string, number> {
  const baselines: Record<string, number> = {};
  if (typeof value !== "object" || value === null) return baselines;
  for (const [key, wr] of Object.entries(value)) {
    if (/^(all|[1-4])$/.test(key) && isRate(wr)) baselines[key] = wr;
  }
  return baselines;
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

function parseLive(value: unknown): LiveAugment[] {
  if (!Array.isArray(value)) return [];
  const live: LiveAugment[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const { slug, rarity, names, newThisPatch } = entry as Record<string, unknown>;
    if (typeof slug !== "string" || typeof rarity !== "string" || !RARITIES.has(rarity)) continue;
    if (!Array.isArray(names)) continue;
    const kept = names.filter((name): name is string => typeof name === "string" && name.length > 0);
    if (!kept.length) continue;
    const augment: LiveAugment = { slug, rarity: rarity as LiveAugment["rarity"], names: kept };
    if (newThisPatch === true) augment.newThisPatch = true;
    live.push(augment);
  }
  return live;
}

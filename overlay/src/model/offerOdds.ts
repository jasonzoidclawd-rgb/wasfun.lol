// Augment offer odds in game, like outs in hold'em (owner test, decision
// 2026-12-09: only the owner sees it until he says it is ready).
//
// - Stage rarity transitions follow the full 81-state 4-stage joint table
//   J[t1][t2][t3][t4] (rarityJoint.ts, seeded from v16.23 64.2M-sequence /
//   63.9M-match distribution and swappable with our own 26.24 initial-offer
//   table), conditioning on the full observed stage history h = (T_1, ..., T_r).
//   Synthetic fixtures without `rarityJoint` fall back to `rarityChain`.
// - Remaining pools R_t = U(c, t) \ seenByTier[t] are strictly tier-partitioned
//   (Silver cards seen in Round 1 never subtract from Gold or Prismatic pools)
//   and use uniform weights by default (never Pick Rate `PR`), with an
//   `offerWeight(augmentId, champId, tier)` hook for impression-log weights.
// - Slot rerolls support both a configurable two-tier upgrade mixture `p_up`
//   (`(1 - p_up) * P_t + p_up * P_{t+1}`, default 0 when unknown) and legacy
//   counted `rerollRarity` for `weightedReroll`.
//
// Inputs arrive as `offer` in /api/overlay/champion-rates
// (src/lib/offer-odds/overlay.ts). Every number here is a model output
// (unverified); src/lib/__tests__/offer-odds-overlay-parity.test.ts holds the
// site and overlay arithmetic together.

import {
  RARITY_JOINT_V16_23,
  expectedRemainingCount,
  getFutureStagePosterior,
  nextStageRarityPosterior,
  parseRarityJoint,
  probTierAppearsAgain,
  type FutureStageSequence,
  type RarityJointTable,
} from "./rarityJoint";

export {
  RARITY_JOINT_V16_23,
  expectedRemainingCount,
  getFutureStagePosterior,
  nextStageRarityPosterior,
  parseRarityJoint,
  probTierAppearsAgain,
  type FutureStageSequence,
  type RarityJointTable,
};

export const OFFER_RARITIES = ["silver", "gold", "prismatic"] as const;
export type OfferRarity = (typeof OFFER_RARITIES)[number];
type RarityCounts = Partial<Record<OfferRarity, number>>;

export interface OfferCard {
  rarity: OfferRarity;
  weight: number;
  /** Regular rounds (1-4) the card can appear in; absent = all four. */
  rounds?: number[];
  /** Optional augment set identifier for 2/3/4 set-breakpoint priors when active. */
  set?: string;
}

export interface OfferInputs {
  /** The patch the model applies to. */
  patch: string;
  rarityChain: { first: RarityCounts; next: Record<string, Partial<Record<OfferRarity, RarityCounts>>> };
  /** Full 81-state 4-stage joint rarity table J[t1][t2][t3][t4]; supersedes 1st-order `rarityChain` when present. */
  rarityJoint?: RarityJointTable;
  /** What rarity a reroll on a screen of each rarity brought, counted; absent on models before 2026-12-12. */
  rerollRarity?: Partial<Record<OfferRarity, RarityCounts>>;
  cards: Record<string, OfferCard>;
  /** Win rates with their games for the owner's expected-win-rate verdict (rerollEv.ts); absent from older sites. */
  values?: OfferValues;
}

/** A rate (percent) with the games it is measured on. */
export interface Measured {
  wr: number;
  games: number;
}

export interface OfferValues {
  champion: Measured | null;
  /** Per augment: its rate on this champion, and per pick ("1"-"4") when the provider has it. */
  cards: Record<string, Measured & { picks?: Record<string, Measured> }>;
  pairs: Array<Measured & { augments: [string, string] }>;
}

/** Tier-partitioned seen augment slugs: cards in `silver` never reduce `gold` or `prismatic` pool counts. */
export type SeenByTier = Record<OfferRarity, ReadonlySet<string>>;

export const EMPTY_SEEN_BY_TIER: SeenByTier = {
  silver: new Set<string>(),
  gold: new Set<string>(),
  prismatic: new Set<string>(),
};

/** Offer weight hook: never use Pick Rate (PR) as offer probability. Default is uniform (1). */
export type OfferWeightFn = (augmentId: string, champId: string | null, tier: OfferRarity) => number;

export const uniformOfferWeight: OfferWeightFn = () => 1;

/** Impression-log weight hook backed by `OfferInputs.cards[slug].weight` (fitted on initial OCR offers, never PR). */
export function impressionOfferWeight(offer: OfferInputs): OfferWeightFn {
  return (augmentId) => {
    const w = offer.cards[augmentId]?.weight;
    return typeof w === "number" && Number.isFinite(w) && w > 0 ? w : 1;
  };
}

/** Next rarity tier on a tier-upgrading reroll (Silver -> Gold, Gold -> Prismatic, Prismatic -> null). */
export function upgradedTier(tier: OfferRarity): OfferRarity | null {
  if (tier === "silver") return "gold";
  if (tier === "gold") return "prismatic";
  return null;
}

export interface TierUpgradeConfig {
  /** Direct tier-upgrade probability p_up in [0, 1]; default 0 when unknown. */
  pUp?: number;
  /** Progression-track Golden Reroll rate override in [0, 1]. */
  progressionPUp?: number;
  /** Active Headliner slug (e.g. "command-line" upgrades the first reroll on Silver/Gold screens). */
  headliner?: string | null;
  /** Whether no reroll has been spent on this screen yet (used with `headliner: "command-line"`). */
  firstRerollOnScreen?: boolean;
  /** Opt in to empirical upward reroll rate from `offer.rerollRarity` (ignoring noisy OCR downgrades). */
  useTelemetryReroll?: boolean;
}

/** Resolves `p_up` in [0, 1] for a slot reroll on a screen of `tier` (always 0 on Prismatic). */
export function resolveTierUpgradeProb(
  tier: OfferRarity,
  config?: TierUpgradeConfig,
  offer?: OfferInputs,
): number {
  const next = upgradedTier(tier);
  if (!next) return 0;
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  if (typeof config?.pUp === "number" && Number.isFinite(config.pUp)) return clamp01(config.pUp);
  if (config?.headliner === "command-line" && config.firstRerollOnScreen !== false) return 1;
  if (typeof config?.progressionPUp === "number" && Number.isFinite(config.progressionPUp)) {
    return clamp01(config.progressionPUp);
  }
  if (config?.useTelemetryReroll && offer?.rerollRarity?.[tier]) {
    const counts = offer.rerollRarity[tier];
    const same = counts?.[tier] ?? 0;
    const up = counts?.[next] ?? 0;
    return same + up > 0 ? clamp01(up / (same + up)) : 0;
  }
  return 0;
}

/** Two-tier reroll rarity distribution: (1 - p_up) on `tier` and `p_up` on `tier + 1` (never downgrades). */
export function slotRerollMixtureOdds(tier: OfferRarity, pUp = 0): Record<OfferRarity, number> {
  const out: Record<OfferRarity, number> = { silver: 0, gold: 0, prismatic: 0 };
  const next = upgradedTier(tier);
  const p = next ? Math.min(1, Math.max(0, pUp)) : 0;
  out[tier] = 1 - p;
  if (next) out[next] = p;
  return out;
}

/** Partition a flat seen set into `SeenByTier` using `offer.cards` (and optional fallback `rarityOf`). */
export function partitionSeenByTier(
  seen: Iterable<string>,
  offer: OfferInputs,
  rarityOf?: (slug: string) => OfferRarity | null | undefined,
): SeenByTier {
  const buckets: Record<OfferRarity, Set<string>> = {
    silver: new Set(),
    gold: new Set(),
    prismatic: new Set(),
  };
  for (const slug of seen) {
    const tier = offer.cards[slug]?.rarity ?? rarityOf?.(slug) ?? null;
    if (tier) buckets[tier].add(slug);
  }
  return buckets;
}

/** Merge two tier-partitioned seen records without cross-contaminating tiers. */
export function mergeSeenByTier(
  base: SeenByTier,
  extra?: Partial<Record<OfferRarity, Iterable<string>>>,
): SeenByTier {
  if (!extra) return base;
  return {
    silver: extra.silver ? new Set([...base.silver, ...extra.silver]) : base.silver,
    gold: extra.gold ? new Set([...base.gold, ...extra.gold]) : base.gold,
    prismatic: extra.prismatic ? new Set([...base.prismatic, ...extra.prismatic]) : base.prismatic,
  };
}

/** Combines `dead` (partitioned strictly by each card's own tier in `offer.cards`) with explicit `seenByTier`. */
export function resolveSeenByTier(
  offer: OfferInputs,
  dead?: Iterable<string>,
  seenByTier?: SeenByTier,
): SeenByTier {
  const fromDead = dead ? partitionSeenByTier(dead, offer) : EMPTY_SEEN_BY_TIER;
  return seenByTier ? mergeSeenByTier(fromDead, seenByTier) : fromDead;
}

export interface TierPoolOptions {
  champId?: string | null;
  /** Additional champion-eligibility gate U(c, t) (e.g. from getChampionAugmentPool). */
  eligibleSlugs?: ReadonlySet<string>;
  /** Cards currently visible on the open screen of any tier (filtered by tier internally). */
  shownOnScreen?: Iterable<string>;
  /** Custom offer weight hook; defaults to `uniformOfferWeight` (never PR). */
  offerWeight?: OfferWeightFn;
}

/** Champion-eligible pool U(c, t) for `tier` at `round` (before removing seen cards). */
export function eligibleTierPool(
  offer: OfferInputs,
  tier: OfferRarity,
  round: number,
  eligibleSlugs?: ReadonlySet<string>,
): string[] {
  return Object.entries(offer.cards)
    .filter(
      ([slug, card]) =>
        card.rarity === tier &&
        (!card.rounds || card.rounds.includes(round)) &&
        (!eligibleSlugs || eligibleSlugs.has(slug)),
    )
    .map(([slug]) => slug);
}

/**
 * Remaining pool R_t = U(c, t) \ seenByTier[t] for `tier` at `round`, weighted by
 * `offerWeight` (uniform by default, never PR). Cards in `seenByTier` of other
 * tiers never subtract from `R_t`.
 */
export function remainingTierPool(
  offer: OfferInputs,
  tier: OfferRarity,
  round: number,
  seenByTier: SeenByTier,
  options: TierPoolOptions = {},
): DeckEntry[] {
  const weightFn = options.offerWeight ?? uniformOfferWeight;
  const champId = options.champId ?? null;
  const seenInTier = seenByTier[tier];
  const shownInTier = new Set<string>();
  for (const slug of options.shownOnScreen ?? []) {
    if (offer.cards[slug]?.rarity === tier) shownInTier.add(slug);
  }
  const out: DeckEntry[] = [];
  for (const slug of eligibleTierPool(offer, tier, round, options.eligibleSlugs)) {
    if (seenInTier.has(slug) || shownInTier.has(slug)) continue;
    const weight = weightFn(slug, champId, tier);
    if (Number.isFinite(weight) && weight > 0) out.push({ slug, weight });
  }
  return out;
}

/**
 * Two-tier slot reroll hit probability:
 * P_slot(hit T) = (1 - p_up) * P_t(hit T_t) + p_up * P_{t+1}(hit T_{t+1})
 */
export function slotRerollMixtureShare(
  offer: OfferInputs,
  tier: OfferRarity,
  round: number,
  seenByTier: SeenByTier,
  hit: (slug: string, tier: OfferRarity) => boolean,
  options: TierPoolOptions & { pUp?: number; keep?: (slug: string, tier: OfferRarity) => boolean } = {},
): { share: number; pool: number } | null {
  const mix = slotRerollMixtureOdds(tier, options.pUp ?? 0);
  const keep = options.keep ?? (() => true);
  let share = 0;
  let mass = 0;
  let pool = 0;
  for (const r of OFFER_RARITIES) {
    if (mix[r] <= 0) continue;
    const deck = remainingTierPool(offer, r, round, seenByTier, options).filter((card) => keep(card.slug, r));
    const total = deck.reduce((sum, card) => sum + card.weight, 0);
    if (total <= 0) continue;
    const hits = deck.filter((card) => hit(card.slug, r)).reduce((sum, card) => sum + card.weight, 0);
    share += mix[r] * (hits / total);
    mass += mix[r];
    pool += deck.length;
  }
  return mass > 0 ? { share: share / mass, pool } : null;
}

const isMeasured = (wr: unknown, games: unknown) =>
  typeof wr === "number" && Number.isFinite(wr) && wr >= 0 && wr <= 100 && typeof games === "number" && games > 0;

function parseValues(value: unknown): OfferValues | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const champion = record.champion as Record<string, unknown> | null | undefined;
  const cards: OfferValues["cards"] = {};
  if (typeof record.cards === "object" && record.cards !== null) {
    for (const [slug, raw] of Object.entries(record.cards as Record<string, unknown>)) {
      const row = raw as Record<string, unknown> | null;
      if (!row || !isMeasured(row.wr, row.games)) continue;
      const picks: Record<string, Measured> = {};
      for (const [pick, pair] of Object.entries((row.picks as Record<string, unknown>) ?? {})) {
        if (/^[1-4]$/.test(pick) && Array.isArray(pair) && isMeasured(pair[0], pair[1])) {
          picks[pick] = { wr: pair[0] as number, games: pair[1] as number };
        }
      }
      cards[slug] = { wr: row.wr as number, games: row.games as number, ...(Object.keys(picks).length ? { picks } : {}) };
    }
  }
  const pairs: OfferValues["pairs"] = [];
  for (const raw of Array.isArray(record.pairs) ? record.pairs : []) {
    const row = raw as Record<string, unknown> | null;
    const augments = row?.augments;
    if (
      row &&
      Array.isArray(augments) &&
      augments.length === 2 &&
      augments.every((slug) => typeof slug === "string" && slug) &&
      isMeasured(row.wr, row.games)
    ) {
      pairs.push({ augments: [augments[0], augments[1]], wr: row.wr as number, games: row.games as number });
    }
  }
  return {
    champion: champion && isMeasured(champion.wr, champion.games) ? { wr: champion.wr as number, games: champion.games as number } : null,
    cards,
    pairs,
  };
}

/** Regular augment rounds; screens past them are extra picks whose rarity rule is unknown. */
export const REGULAR_ROUNDS = 4;

const isRarity = (value: unknown): value is OfferRarity =>
  typeof value === "string" && (OFFER_RARITIES as readonly string[]).includes(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

function parseCounts(value: unknown): RarityCounts | null {
  if (typeof value !== "object" || value === null) return null;
  const out: RarityCounts = {};
  for (const [rarity, count] of Object.entries(value)) {
    if (isRarity(rarity) && isCount(count)) out[rarity] = count;
  }
  return out;
}

/** The `offer` block of a rates answer, keeping only well-formed parts; null when absent or unusable. */
export function parseOffer(value: unknown): OfferInputs | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.patch !== "string") return null;
  const chain = record.rarityChain as Record<string, unknown> | undefined;
  const first = parseCounts(chain?.first);
  if (!first) return null;
  const next: OfferInputs["rarityChain"]["next"] = {};
  if (typeof chain?.next === "object" && chain.next !== null) {
    for (const [step, byRarity] of Object.entries(chain.next as Record<string, unknown>)) {
      if (!/^[1-3]-[2-4]$/.test(step) || typeof byRarity !== "object" || byRarity === null) continue;
      const row: Partial<Record<OfferRarity, RarityCounts>> = {};
      for (const [rarity, counts] of Object.entries(byRarity)) {
        const parsed = parseCounts(counts);
        if (isRarity(rarity) && parsed) row[rarity] = parsed;
      }
      next[step] = row;
    }
  }
  const cards: Record<string, OfferCard> = {};
  if (typeof record.cards === "object" && record.cards !== null) {
    for (const [slug, raw] of Object.entries(record.cards as Record<string, unknown>)) {
      if (typeof raw !== "object" || raw === null) continue;
      const { rarity, weight, rounds, set } = raw as Record<string, unknown>;
      if (!isRarity(rarity) || typeof weight !== "number" || !(weight > 0) || !Number.isFinite(weight)) continue;
      const keptRounds = Array.isArray(rounds)
        ? rounds.filter((round): round is number => Number.isInteger(round) && round >= 1 && round <= REGULAR_ROUNDS)
        : undefined;
      cards[slug] = {
        rarity,
        weight,
        ...(keptRounds ? { rounds: keptRounds } : {}),
        ...(typeof set === "string" && set ? { set } : {}),
      };
    }
  }
  if (!Object.keys(cards).length) return null;
  const rerollRarity: Partial<Record<OfferRarity, RarityCounts>> = {};
  if (typeof record.rerollRarity === "object" && record.rerollRarity !== null) {
    for (const [rarity, counts] of Object.entries(record.rerollRarity as Record<string, unknown>)) {
      const parsed = parseCounts(counts);
      if (isRarity(rarity) && parsed) rerollRarity[rarity] = parsed;
    }
  }
  const rarityJoint = parseRarityJoint(record.rarityJoint);
  const values = parseValues(record.values);
  return {
    patch: record.patch,
    rarityChain: { first, next },
    ...(rarityJoint ? { rarityJoint } : {}),
    ...(Object.keys(rerollRarity).length ? { rerollRarity } : {}),
    cards,
    ...(values ? { values } : {}),
  };
}

/**
 * The chance a reroll on a screen of `rarity` brings each rarity. A model
 * without the counts (before 2026-12-12) keeps the screen's rarity, as those
 * models assumed.
 */
export function rerollRarityOdds(offer: OfferInputs, rarity: OfferRarity): Record<OfferRarity, number> {
  const counts = offer.rerollRarity?.[rarity];
  const total = counts ? OFFER_RARITIES.reduce((sum, r) => sum + (counts[r] ?? 0), 0) : 0;
  return Object.fromEntries(
    OFFER_RARITIES.map((r) => [r, total ? (counts?.[r] ?? 0) / total : r === rarity ? 1 : 0]),
  ) as Record<OfferRarity, number>;
}

/**
 * The share of one reroll's weight that lands on cards `hit` keeps, over the
 * rarities a reroll can bring: each rarity's deck in proportion to its odds.
 * A rarity whose deck is empty drops out and the others share its odds. Null
 * when every deck is empty.
 */
export function rerollShare(
  offer: OfferInputs,
  rarity: OfferRarity,
  round: number,
  gone: ReadonlySet<string>,
  hit: (slug: string) => boolean,
  keep: (slug: string) => boolean = () => true,
): { share: number; pool: number } | null {
  const odds = rerollRarityOdds(offer, rarity);
  let share = 0;
  let mass = 0;
  let pool = 0;
  for (const r of OFFER_RARITIES) {
    if (!odds[r]) continue;
    const deck = offerDeck(offer, r, round, gone).filter((card) => keep(card.slug));
    const total = deck.reduce((sum, card) => sum + card.weight, 0);
    if (!total) continue;
    const hits = deck.filter((card) => hit(card.slug)).reduce((sum, card) => sum + card.weight, 0);
    share += odds[r] * (hits / total);
    mass += odds[r];
    pool += deck.length;
  }
  return mass ? { share: share / mass, pool } : null;
}

/** Marginal P(T_round | T_{round-1} = previous) computed directly from an 81-state joint table. */
function singleStepJointMarginal(
  joint: RarityJointTable,
  round: number,
  previous: OfferRarity,
): Record<OfferRarity, number> | null {
  const out: Record<OfferRarity, number> = { silver: 0, gold: 0, prismatic: 0 };
  let total = 0;
  for (const t1 of OFFER_RARITIES) {
    for (const t2 of OFFER_RARITIES) {
      for (const t3 of OFFER_RARITIES) {
        for (const t4 of OFFER_RARITIES) {
          const seq = [t1, t2, t3, t4] as const;
          if (seq[round - 2] !== previous) continue;
          const w = joint[t1][t2][t3][t4];
          out[seq[round - 1]] += w;
          total += w;
        }
      }
    }
  }
  if (total <= 0) return null;
  return { silver: out.silver / total, gold: out.gold / total, prismatic: out.prismatic / total };
}

/**
 * The chance of each rarity on regular screen `round` (1-4), given the observed
 * stage history `history = (T_1, ..., T_{round-1})` (when `rarityJoint` is
 * present) or the previous round's rarity. Null when a required prior round is
 * unknown or when counts are empty: a gap, never a guess.
 */
export function screenRarityOdds(
  offer: OfferInputs,
  round: number,
  previous: OfferRarity | null,
  history?: readonly OfferRarity[] | null,
): Record<OfferRarity, number> | null {
  if (round < 1 || round > REGULAR_ROUNDS) return null;
  if (offer.rarityJoint) {
    if (round === 1) return nextStageRarityPosterior([], offer.rarityJoint);
    if (history && history.length === round - 1) return nextStageRarityPosterior(history, offer.rarityJoint);
    if (previous) return singleStepJointMarginal(offer.rarityJoint, round, previous);
    return null;
  }
  let counts: RarityCounts | undefined;
  if (round === 1) counts = offer.rarityChain.first;
  else if (previous) counts = offer.rarityChain.next[`${round - 1}-${round}`]?.[previous];
  if (!counts) return null;
  const total = OFFER_RARITIES.reduce((sum, rarity) => sum + (counts[rarity] ?? 0), 0);
  if (!total) return null;
  return Object.fromEntries(OFFER_RARITIES.map((rarity) => [rarity, (counts[rarity] ?? 0) / total])) as Record<
    OfferRarity,
    number
  >;
}

export interface DeckEntry {
  slug: string;
  weight: number;
}

/** The cards that can come up: this rarity, allowed in `round`, not dead. */
export function offerDeck(
  offer: OfferInputs,
  rarity: OfferRarity,
  round: number,
  dead: ReadonlySet<string>,
): DeckEntry[] {
  return Object.entries(offer.cards)
    .filter(([slug, card]) => card.rarity === rarity && (!card.rounds || card.rounds.includes(round)) && !dead.has(slug))
    .map(([slug, card]) => ({ slug, weight: card.weight }));
}

/** The exact chance each card is among three drawn without replacement, by weight. */
export function chanceInThree(deck: readonly DeckEntry[]): Map<string, number> {
  const n = deck.length;
  const w = deck.map((card) => card.weight);
  const total = w.reduce((sum, x) => sum + x, 0);
  const p = new Array<number>(n).fill(0);
  if (!total) return new Map();
  for (let i = 0; i < n; i++) {
    const pi = w[i] / total;
    p[i] += pi;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const rest = total - w[i];
      if (rest <= 0) continue;
      const pj = pi * (w[j] / rest);
      p[j] += pj;
      const left = rest - w[j];
      if (left <= 0) continue;
      for (let k = 0; k < n; k++) {
        if (k === i || k === j) continue;
        p[k] += pj * (w[k] / left);
      }
    }
  }
  return new Map(deck.map((card, i) => [card.slug, Math.min(1, p[i])]));
}

export interface NextScreenOdds {
  round: number;
  rarity: Record<OfferRarity, number>;
  /** Every card that can come up, most likely first: chance it is among the three. */
  cards: Array<{ slug: string; chance: number }>;
}

/** Odds for the next regular screen; null when its rarity rule is unknown (see `screenRarityOdds`). */
export function nextScreenOdds(
  offer: OfferInputs,
  round: number,
  previous: OfferRarity | null,
  dead: ReadonlySet<string>,
  history?: readonly OfferRarity[] | null,
  seenByTier?: SeenByTier,
): NextScreenOdds | null {
  const rarity = screenRarityOdds(offer, round, previous, history);
  if (!rarity) return null;
  const partitioned = resolveSeenByTier(offer, dead, seenByTier);
  const chance = new Map<string, number>();
  for (const suit of OFFER_RARITIES) {
    if (!rarity[suit]) continue;
    for (const [slug, p] of chanceInThree(offerDeck(offer, suit, round, partitioned[suit]))) {
      chance.set(slug, (chance.get(slug) ?? 0) + rarity[suit] * p);
    }
  }
  // Most likely first; chances equal but for float noise keep the slug order.
  const cards = [...chance]
    .map(([slug, p]) => ({ slug, chance: p }))
    .sort((a, b) => (Math.abs(b.chance - a.chance) > 1e-12 ? b.chance - a.chance : a.slug.localeCompare(b.slug)));
  return { round, rarity, cards };
}

export interface WeightedReroll {
  /** Chance one reroll brings a better tier than the best card on screen, 0 to 1. */
  up: number;
  /** Graded augments the reroll could bring. */
  poolSize: number;
  /** The slot of the best card on screen. */
  best: number;
  /** Cards taken out of the deck because they were shown earlier this game. */
  dead: number;
}

/**
 * `rerollBeatsBest` (reroll.ts) with the fitted weights and the game's dead
 * cards, strictly isolated to each rarity's seen cards.
 */
export function weightedReroll(
  offer: OfferInputs,
  round: number,
  cards: readonly string[],
  cardTiers: ReadonlyArray<number | null>,
  tiers: Readonly<Record<string, number>>,
  dead: ReadonlySet<string>,
  seenByTier?: SeenByTier,
): WeightedReroll | null {
  if (round < 1 || round > REGULAR_ROUNDS) return null;
  let best = -1;
  cardTiers.forEach((tier, slot) => {
    if (tier !== null && (best < 0 || tier < (cardTiers[best] as number))) best = slot;
  });
  if (best < 0) return null;
  const bestTier = cardTiers[best] as number;
  if (bestTier <= 1) return null;
  const rarity = offer.cards[cards[best]]?.rarity;
  if (!rarity) return null;
  const partitioned = resolveSeenByTier(offer, dead, seenByTier);
  const out = new Set([...cards, ...partitioned[rarity]]);
  const found = rerollShare(
    offer,
    rarity,
    round,
    out,
    (slug) => tiers[slug] < bestTier,
    (slug) => tiers[slug] !== undefined,
  );
  if (!found) return null;
  const deadInDeck = [...partitioned[rarity]].filter((slug) => !cards.includes(slug) && offer.cards[slug]?.rarity === rarity).length;
  return { up: found.share, poolSize: found.pool, best, dead: deadInDeck };
}

/** The rarity a screen's cards share, by majority; null when none is known. */
export function screenRarity(offer: OfferInputs, slugs: readonly string[]): OfferRarity | null {
  const counts = new Map<OfferRarity, number>();
  for (const slug of slugs) {
    const rarity = offer.cards[slug]?.rarity;
    if (rarity) counts.set(rarity, (counts.get(rarity) ?? 0) + 1);
  }
  let top: OfferRarity | null = null;
  for (const [rarity, count] of counts) if (top === null || count > (counts.get(top) ?? 0)) top = rarity;
  return top;
}

/** Initial 3 offered cards + stage tier before any reroll on a round (telemetry & J-fitting source). */
export interface InitialOfferEvent {
  type: "initial-offer";
  screen: number;
  round: number | null;
  cards: readonly string[];
  stageTier: OfferRarity | null;
}

/** Single-slot reroll transition observed on an open screen (`fromTier -> toTier`, `oldCard -> newCard`). */
export interface RerollTransitionEvent {
  type: "reroll-transition";
  screen: number;
  round: number | null;
  slot: number;
  oldCard: string;
  newCard: string;
  fromTier: OfferRarity | null;
  toTier: OfferRarity | null;
}

export type OfferTelemetryEvent = InitialOfferEvent | RerollTransitionEvent;

/**
 * What the overlay has seen of this game's augment screens: every card read
 * (rerolls included), partitioned by rarity tier (`seenByTier`), the initial
 * pre-reroll offer per screen (`initialScreens`), slot reroll transitions,
 * each screen's regular round, and whether the overlay started late.
 */
export interface OfferMemory {
  game: string | null;
  late: boolean;
  dead: ReadonlySet<string>;
  /** Tier-partitioned seen sets: Silver seen cards never subtract from Gold/Prismatic pools. */
  seenByTier: SeenByTier;
  /** Screen number (1-6) to all slugs read on it, rerolls included. */
  screens: Readonly<Record<number, readonly string[]>>;
  /** Screen number (1-6) to its initial pre-reroll cards (first full offer seen). */
  initialScreens: Readonly<Record<number, readonly string[]>>;
  /** Latest slot-aligned card reading per screen, for detecting slot reroll transitions. */
  lastSlots: Readonly<Record<number, ReadonlyArray<string | null>>>;
  /** Recorded slot reroll transitions (`fromTier -> toTier`, `oldCard -> newCard`). */
  rerollTransitions: ReadonlyArray<RerollTransitionEvent>;
  /** Screen number to its regular round (1-4), null for an extra pick. */
  rounds: Readonly<Record<number, number | null>>;
}

export const NO_OFFER_MEMORY: OfferMemory = {
  game: null,
  late: false,
  dead: new Set(),
  seenByTier: EMPTY_SEEN_BY_TIER,
  screens: {},
  initialScreens: {},
  lastSlots: {},
  rerollTransitions: [],
  rounds: {},
};

/** Game time after which a first sight of the game means the overlay started late (pickCount.ts LATE_START_SECONDS). */
export const OFFER_LATE_START_SECONDS = 90;

export interface OfferLook {
  game: string | null;
  /** Game time at this look, seconds; null when unknown. */
  gameTime: number | null;
  /** The screen on display (pickCount.ts `screen`), null between screens. */
  screen: number | null;
  /** Its regular round (pickCount.ts `stats`); null on an extra pick. */
  round: number | null;
  /** Cards read on the open screen; empty when none is open. */
  slugs: readonly string[];
  /** Optional slot-aligned cards (index 0..2) for exact slot reroll transition tracking. */
  slots?: ReadonlyArray<string | null>;
  /** Optional rarity lookup for partitioning `seenByTier` and tagging telemetry events. */
  rarityOf?: (slug: string) => OfferRarity | null | undefined;
  /** Optional lightweight telemetry sink fired once per initial offer or slot reroll transition. */
  onTelemetry?: (event: OfferTelemetryEvent) => void;
}

function majorityTier(
  slugs: readonly string[],
  rarityOf?: (slug: string) => OfferRarity | null | undefined,
): OfferRarity | null {
  if (!rarityOf) return null;
  const counts = new Map<OfferRarity, number>();
  for (const slug of slugs) {
    const tier = rarityOf(slug);
    if (tier) counts.set(tier, (counts.get(tier) ?? 0) + 1);
  }
  let top: OfferRarity | null = null;
  for (const [tier, count] of counts) if (top === null || count > (counts.get(top) ?? 0)) top = tier;
  return top;
}

/** One look. Returns `previous` itself when nothing changed. */
export function recordOfferLook(previous: OfferMemory, look: OfferLook): OfferMemory {
  let memory = previous;
  if (look.game !== previous.game) {
    memory = {
      ...NO_OFFER_MEMORY,
      game: look.game,
      late: look.game !== null && look.gameTime !== null && look.gameTime > OFFER_LATE_START_SECONDS,
    };
  }
  if (look.game === null || look.screen === null || look.slugs.length === 0) return memory;

  const screen = look.screen;
  const known = memory.screens[screen] ?? [];
  const fresh = look.slugs.filter((slug) => !known.includes(slug));
  const roundChanged = memory.rounds[screen] !== look.round;

  const alignedSlots: ReadonlyArray<string | null> =
    look.slots ?? (look.slugs.length === 3 ? look.slugs : []);
  const prevSlots = memory.lastSlots[screen];
  const slotsChanged =
    alignedSlots.length > 0 &&
    (!prevSlots ||
      prevSlots.length !== alignedSlots.length ||
      alignedSlots.some((slug, idx) => slug !== null && slug !== prevSlots[idx]));

  const recordInitial = !memory.initialScreens[screen] && look.slugs.length >= 3;
  if (!fresh.length && !roundChanged && !slotsChanged && !recordInitial) return memory;

  let nextSeenByTier = memory.seenByTier;
  if (fresh.length && look.rarityOf) {
    const added: Partial<Record<OfferRarity, string[]>> = {};
    for (const slug of fresh) {
      const tier = look.rarityOf(slug);
      if (tier) (added[tier] ??= []).push(slug);
    }
    if (Object.keys(added).length) nextSeenByTier = mergeSeenByTier(memory.seenByTier, added);
  }

  let nextInitialScreens = memory.initialScreens;
  if (recordInitial) {
    const initCards = look.slugs.slice(0, 3);
    nextInitialScreens = { ...memory.initialScreens, [screen]: initCards };
    look.onTelemetry?.({
      type: "initial-offer",
      screen,
      round: look.round,
      cards: initCards,
      stageTier: majorityTier(initCards, look.rarityOf),
    });
  }

  let nextTransitions = memory.rerollTransitions;
  let nextLastSlots = memory.lastSlots;
  if (alignedSlots.length > 0) {
    if (prevSlots && prevSlots.length === alignedSlots.length) {
      const addedTransitions: RerollTransitionEvent[] = [];
      for (let slot = 0; slot < alignedSlots.length; slot++) {
        const oldCard = prevSlots[slot];
        const newCard = alignedSlots[slot];
        if (oldCard && newCard && oldCard !== newCard) {
          const event: RerollTransitionEvent = {
            type: "reroll-transition",
            screen,
            round: look.round,
            slot,
            oldCard,
            newCard,
            fromTier: look.rarityOf?.(oldCard) ?? null,
            toTier: look.rarityOf?.(newCard) ?? null,
          };
          addedTransitions.push(event);
          look.onTelemetry?.(event);
        }
      }
      if (addedTransitions.length) nextTransitions = [...memory.rerollTransitions, ...addedTransitions];
    }
    if (slotsChanged) {
      nextLastSlots = {
        ...memory.lastSlots,
        [screen]: alignedSlots.map((slug, idx) => slug ?? prevSlots?.[idx] ?? null),
      };
    }
  }

  return {
    ...memory,
    dead: fresh.length ? new Set([...memory.dead, ...fresh]) : memory.dead,
    seenByTier: nextSeenByTier,
    screens: fresh.length ? { ...memory.screens, [screen]: [...known, ...fresh] } : memory.screens,
    initialScreens: nextInitialScreens,
    lastSlots: nextLastSlots,
    rerollTransitions: nextTransitions,
    rounds: roundChanged ? { ...memory.rounds, [screen]: look.round } : memory.rounds,
  };
}

export interface GameOffer {
  /** Regular screens seen, by round, with their initial-offer rarity. */
  regular: Array<{ round: number; rarity: OfferRarity | null }>;
  /** Extra picks seen. */
  extras: number;
  /** The next regular round, or null when it cannot be told (overlay started late and saw no screen yet) or all four are done. */
  nextRound: number | null;
  /** The rarity of the regular round before `nextRound`, when it was seen. */
  previous: OfferRarity | null;
}

/** Contiguous observed initial-offer stage rarities [T_1, ..., T_k] from `game.regular`, or null if any prior round was missed. */
export function stageHistoryOf(game: GameOffer, upToRound?: number): OfferRarity[] | null {
  const count = upToRound ?? (game.nextRound !== null ? game.nextRound - 1 : (game.regular.at(-1)?.round ?? 0));
  if (count <= 0) return [];
  const out: OfferRarity[] = [];
  for (let r = 1; r <= count; r++) {
    const tier = game.regular.find((entry) => entry.round === r)?.rarity ?? null;
    if (!tier) return null;
    out.push(tier);
  }
  return out;
}

export function gameOffer(offer: OfferInputs, memory: OfferMemory): GameOffer {
  const regular = Object.entries(memory.rounds)
    .filter((entry): entry is [string, number] => entry[1] !== null)
    .map(([screen, round]) => {
      const idx = Number(screen);
      const initial = memory.initialScreens[idx] ?? memory.screens[idx] ?? [];
      return { round, rarity: screenRarity(offer, initial) };
    })
    .sort((a, b) => a.round - b.round);
  const extras = Object.values(memory.rounds).filter((round) => round === null).length;
  const last = regular.at(-1)?.round ?? 0;
  const nextRound = last >= REGULAR_ROUNDS || (last === 0 && memory.late) ? null : last + 1;
  const previous = nextRound === null ? null : (regular.find((screen) => screen.round === nextRound - 1)?.rarity ?? null);
  return { regular, extras, nextRound, previous };
}

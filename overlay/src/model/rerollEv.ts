// Multi-stage reroll-to-stronger-combo EV & probability engine (owner preview).
// Every number here is a model output (unverified).
//
// - Rounds 2-4 Empirical Bayes combo scoring:
//     V(a | c, H) = (n * WR_obs(a | c, H) + m * WR_prior(a | c, H)) / (n + m)
//   where WR_prior combines standalone shrunk lift, archetype/build-direction
//   alignment (`方向` + `同路` synergy from OverlayBuilds), and Augment Set
//   2/3/4 breakpoint bonuses when set metadata is active.
// - Round 1 option value:
//   Adds a bounded forward-synergy term `lambda * E[combo upside]`
//   (default lambda = 0.20) weighted by `getFutureStagePosterior([T_1])` from
//   the 81-state rarity joint distribution, boosting Gold/Prismatic combo
//   anchors on Stage 1 Silver while discounting Prismatic+Prismatic reliance
//   on Stage 1 Prismatic.
// - Actionable single-slot reroll EV against best visible card v* = max(v_1, v_2, v_3):
//     deltaEV_1roll = sum_{a in R: v_a > v*} p(a | R) * (v_a - v*) - C_burn
//   with C_burn scaled by `probTierAppearsAgain(history, tier)` / exact forward
//   hit odds from the 81-state table, and strictly `C_burn === 0` on Stage 4.
// - Exact sequential non-replacement combined upgrade odds across all `k <= 6`
//   remaining weak-slot rerolls (zero Monte Carlo).

import type { OverlayBuilds } from "./builds";
import { forwardComboHitProb, laterChances } from "./comboOdds";
import { heldDirection } from "./direction";
import {
  OFFER_RARITIES,
  RARITY_JOINT_V16_23,
  REGULAR_ROUNDS,
  mergeSeenByTier,
  partitionSeenByTier,
  probTierAppearsAgain,
  remainingTierPool,
  rerollRarityOdds,
  resolveSeenByTier,
  resolveTierUpgradeProb,
  screenRarity,
  slotRerollMixtureOdds,
  uniformOfferWeight,
  type OfferInputs,
  type OfferRarity,
  type OfferValues,
  type OfferWeightFn,
  type RarityJointTable,
  type SeenByTier,
  type TierUpgradeConfig,
} from "./offerOdds";

export interface Shrinkage {
  /** Games-weighted mean rate of the champion's augment rows, percent: what a row is shrunk toward. */
  base: number;
  /** Prior strength in games for a card's rate; Infinity when the rows spread no more than sampling explains. */
  m: number;
  /** The same for a listed pair around the two cards' added lifts; null with too few pairs to measure. */
  mPair: number | null;
}

/** Fewer pairs than this and their spread cannot be told from noise. */
export const MIN_PAIRS_FOR_SHRINKAGE = 5;
/** Fewer augment rows than this and the champion's spread cannot be measured. */
export const MIN_ROWS_FOR_SHRINKAGE = 10;
/** Fallback prior strength (in games) for pair shrinkage when a champion has fewer than 5 listed pairs. */
export const DEFAULT_COMBO_PRIOR_GAMES = 400;
/** Default Round-1 forward combo option-value weight lambda (in 0.15..0.25). */
export const DEFAULT_ROUND1_LAMBDA = 0.2;
/** Cap on Round-1 forward option bonus (percentage points) so speculative upside never swamps proven S+ anchors. */
export const MAX_ROUND1_OPTION_BONUS = 3.0;
/** Default Augment Set progressive breakpoint bonuses (percentage points) when set IDs are active. */
export const DEFAULT_SET_BREAKPOINT_BONUSES: Readonly<Record<2 | 3 | 4, number>> = {
  2: 1.0,
  3: 1.8,
  4: 2.8,
};

/** Prior strength by the method of moments: m = p(1-p) / (observed variance - mean sampling variance). */
function priorGames(rows: Array<{ residual: number; p: number; games: number }>): number {
  const k = rows.length;
  const observed = rows.reduce((sum, row) => sum + row.residual ** 2, 0) / k;
  const sampling = rows.reduce((sum, row) => sum + (row.p * (1 - row.p)) / row.games, 0) / k;
  const spread = observed - sampling;
  const p = rows.reduce((sum, row) => sum + row.p, 0) / k;
  return spread > 0 ? (p * (1 - p)) / spread : Infinity;
}

const shrink = (wr: number, games: number, prior: number, m: number) =>
  Number.isFinite(m) ? (games * wr + m * prior) / (games + m) : prior;

const clampRate = (wr: number) => Math.min(100, Math.max(0, wr));

export function fitShrinkage(values: OfferValues): Shrinkage | null {
  const rows = Object.values(values.cards);
  if (rows.length < MIN_ROWS_FOR_SHRINKAGE) return null;
  const games = rows.reduce((sum, row) => sum + row.games, 0);
  const base = rows.reduce((sum, row) => sum + row.games * row.wr, 0) / games;
  const m = priorGames(rows.map((row) => ({ residual: (row.wr - base) / 100, p: row.wr / 100, games: row.games })));
  const card = (slug: string) => {
    const row = values.cards[slug];
    return row ? shrink(row.wr, row.games, base, m) : null;
  };
  const pairRows = values.pairs.flatMap((pair) => {
    const [a, b] = pair.augments.map(card);
    return a === null || b === null ? [] : [{ residual: (pair.wr - (a + b - base)) / 100, p: pair.wr / 100, games: pair.games }];
  });
  const mPair = pairRows.length >= MIN_PAIRS_FOR_SHRINKAGE ? priorGames(pairRows) : null;
  return { base, m, mPair };
}

/** A card's standalone shrunk value at `round`: its shrunk rate at that pick when measured there, else over all picks. */
export function cardValue(values: OfferValues, fit: Shrinkage, slug: string, round: number): number | null {
  const row = values.cards[slug];
  if (!row) return null;
  const all = shrink(row.wr, row.games, fit.base, fit.m);
  const pick = row.picks?.[String(round)];
  return pick ? shrink(pick.wr, pick.games, all, fit.m) : all;
}

function allPicksCardValue(values: OfferValues, fit: Shrinkage, slug: string): number | null {
  const row = values.cards[slug];
  return row ? shrink(row.wr, row.games, fit.base, fit.m) : null;
}

/** A listed pair's value, shrunk toward the two cards' added lifts; null when unlisted or not measurable. */
export function pairValue(values: OfferValues, fit: Shrinkage, a: string, b: string): number | null {
  if (fit.mPair === null) return null;
  const pair = values.pairs.find((row) => row.augments.includes(a) && row.augments.includes(b) && a !== b);
  const va = allPicksCardValue(values, fit, a) ?? undefined;
  const vb = allPicksCardValue(values, fit, b) ?? undefined;
  if (!pair || va === undefined || vb === undefined) return null;
  return shrink(pair.wr, pair.games, va + vb - fit.base, fit.mPair);
}

/** Build-direction (`方向`) & same-route (`同路`) alignment bonus in percentage points for candidate `slug` given held `H`. */
export function directionAlignmentBonus(
  builds: OverlayBuilds | null | undefined,
  held: readonly string[],
  slug: string,
): number {
  if (!builds || !held.length) return 0;
  const activeKey = heldDirection(builds, held);
  if (!activeKey) return 0;
  if (builds.routes) {
    const routed = builds.routes.augments[slug];
    if (!routed) return 0;
    const candKey = `route:${routed.route}`;
    if (candKey !== activeKey) return -0.5;
    const usual = builds.routes.list.find((r) => r.id === routed.route)?.pr ?? 50;
    return Math.min(1.5, 0.6 + Math.max(0, routed.pr - usual) / 50);
  }
  const family = builds.augments[slug];
  if (!family) return 0;
  if (family.key !== activeKey) return -0.5;
  const usual = builds.families.find((f) => f.key === family.key)?.pr ?? 50;
  return Math.min(1.5, 0.6 + Math.max(0, family.pr - usual) / 50);
}

/** Augment Set progressive breakpoint bonus (2 / 3 / 4 thresholds) when candidate `slug` advances a held set. */
export function augmentSetBreakpointBonus(
  held: readonly string[],
  slug: string,
  sets?: Readonly<Record<string, string | undefined>>,
  bonuses: Readonly<Partial<Record<2 | 3 | 4, number>>> = DEFAULT_SET_BREAKPOINT_BONUSES,
): number {
  if (!sets || !held.length) return 0;
  const setId = sets[slug];
  if (!setId) return 0;
  let heldCount = 0;
  for (const h of held) {
    if (h !== slug && sets[h] === setId) heldCount += 1;
  }
  const nextCount = heldCount + 1;
  if (nextCount === 2 || nextCount === 3 || nextCount === 4) {
    return bonuses[nextCount] ?? 0;
  }
  return 0;
}

export interface ComboScoringContext {
  builds?: OverlayBuilds | null;
  /** Augment slug -> Augment Set ID (for 2/3/4 breakpoint bonuses when active). */
  augmentSets?: Readonly<Record<string, string | undefined>>;
  setBreakpointBonuses?: Readonly<Partial<Record<2 | 3 | 4, number>>>;
  /** Override prior strength `m` (in games) for pair shrinkage; defaults to `fit.mPair ?? DEFAULT_COMBO_PRIOR_GAMES`. */
  priorStrengthM?: number;
}

/**
 * Empirical Bayes combo scoring V(a | c, H) for Rounds 2-4 (when H is non-empty):
 *   V(a | c, H) = (n * WR_obs(a | c, H) + m * WR_prior(a | c, H)) / (n + m)
 *
 * All candidates `a` on the same screen share the same held baseline B(H), so
 * unlisted cards (`n = 0`, evaluated at `WR_prior`) and observed pair cards
 * (`n > 0`) sit on an identical win-rate scale without held-lift distortion.
 */
export function empiricalBayesComboValue(
  values: OfferValues,
  fit: Shrinkage,
  slug: string,
  round: number,
  held: readonly string[],
  ctx: ComboScoringContext = {},
): number | null {
  const standalone = cardValue(values, fit, slug, round);
  if (standalone === null) return null;
  if (held.length === 0) return standalone;

  const heldVals = held
    .map((h) => ({ slug: h, val: allPicksCardValue(values, fit, h) ?? fit.base }))
    .map((h) => ({ ...h, lift: h.val - fit.base }));
  const heldBaseline =
    heldVals.length === 1
      ? fit.base + heldVals[0].lift
      : fit.base + Math.max(...heldVals.map((h) => h.lift));

  const candLift = standalone - fit.base;
  const dirBonus = directionAlignmentBonus(ctx.builds, held, slug);
  const setBonus = augmentSetBreakpointBonus(held, slug, ctx.augmentSets, ctx.setBreakpointBonuses);
  const wrPrior = clampRate(heldBaseline + candLift + dirBonus + setBonus);

  const m = ctx.priorStrengthM ?? fit.mPair ?? DEFAULT_COMBO_PRIOR_GAMES;
  const candAllLift = (allPicksCardValue(values, fit, slug) ?? standalone) - fit.base;

  // Single held augment: exact closed form (n * WR_obs(a, h) + m * WR_prior(a | c, [h])) / (n + m)
  if (held.length === 1) {
    const h = held[0];
    const pair = values.pairs.find((row) => row.augments.includes(slug) && row.augments.includes(h) && slug !== h);
    if (!pair) return wrPrior;
    return shrink(pair.wr, pair.games, wrPrior, m);
  }

  // Multiple held augments (Rounds 3-4): pool observed pairwise synergies weighted by games
  let nTotal = 0;
  let weightedSynergy = 0;
  for (const h of heldVals) {
    if (h.slug === slug) continue;
    const pair = values.pairs.find((row) => row.augments.includes(slug) && row.augments.includes(h.slug));
    if (!pair) continue;
    const additivePair = fit.base + h.lift + candAllLift;
    nTotal += pair.games;
    weightedSynergy += pair.games * (pair.wr - additivePair);
  }
  if (nTotal <= 0) return wrPrior;
  const wrObs = clampRate(heldBaseline + candLift + weightedSynergy / nTotal);
  return shrink(wrObs, nTotal, wrPrior, m);
}

/**
 * Round 1 forward combo option value `lambda * E[combo upside]`, weighted by
 * `getFutureStagePosterior([T_1])` via exact cross-tier hypergeometric hit odds.
 */
export function round1OptionBonus(args: {
  offer: OfferInputs;
  values: OfferValues;
  fit: Shrinkage;
  slug: string;
  stage1Tier: OfferRarity;
  seenByTier: SeenByTier;
  shownOnScreen: readonly string[];
  eligibleSlugs?: ReadonlySet<string>;
  offerWeight?: OfferWeightFn;
  joint: RarityJointTable;
  lambda?: number;
  ctx?: ComboScoringContext;
}): number {
  const {
    offer,
    values,
    fit,
    slug,
    stage1Tier,
    seenByTier,
    shownOnScreen,
    eligibleSlugs,
    offerWeight,
    joint,
    lambda = DEFAULT_ROUND1_LAMBDA,
    ctx = {},
  } = args;
  if (lambda <= 0) return 0;
  const own = cardValue(values, fit, slug, 1);
  if (own === null) return 0;

  const shownSet = new Set(shownOnScreen);
  const candidatePartners = new Set<string>();
  for (const pair of values.pairs) {
    if (pair.augments[0] === slug) candidatePartners.add(pair.augments[1]);
    else if (pair.augments[1] === slug) candidatePartners.add(pair.augments[0]);
  }
  // Include build-direction (`同路`) and Augment Set partners even when unlisted in top pairs
  if (ctx.builds?.routes?.augments[slug]) {
    const routeId = ctx.builds.routes.augments[slug].route;
    for (const [other, entry] of Object.entries(ctx.builds.routes.augments)) {
      if (other !== slug && entry.route === routeId) candidatePartners.add(other);
    }
  } else if (ctx.builds?.augments[slug]) {
    const key = ctx.builds.augments[slug].key;
    for (const [other, fam] of Object.entries(ctx.builds.augments)) {
      if (other !== slug && fam.key === key) candidatePartners.add(other);
    }
  }
  if (ctx.augmentSets?.[slug]) {
    const setId = ctx.augmentSets[slug];
    for (const [other, otherSet] of Object.entries(ctx.augmentSets)) {
      if (other !== slug && otherSet === setId) candidatePartners.add(other);
    }
  }

  const ranked: Array<{ partner: string; upside: number }> = [];
  for (const partner of candidatePartners) {
    const card = offer.cards[partner];
    if (!card || shownSet.has(partner) || seenByTier[card.rarity].has(partner)) continue;
    if (eligibleSlugs && !eligibleSlugs.has(partner)) continue;
    const partnerOwn = allPicksCardValue(values, fit, partner);
    if (partnerOwn === null) continue;
    const comboVal = empiricalBayesComboValue(values, fit, partner, 2, [slug], ctx);
    if (comboVal === null) continue;
    // Pure synergy excess above additive baseline + lift toward top combo ceiling
    const additive = fit.base + (own - fit.base) + (partnerOwn - fit.base);
    const synergyExcess = Math.max(0, comboVal - additive);
    const totalLift = Math.max(0, comboVal - Math.max(own, partnerOwn));
    const upside = Math.max(synergyExcess, 0.5 * totalLift);
    if (upside > 0) ranked.push({ partner, upside });
  }
  if (!ranked.length) return 0;

  ranked.sort((a, b) => b.upside - a.upside);
  const topPartners = ranked.slice(0, 8);
  let expectedUpside = 0;
  let prevUnionHit = 0;
  const prefix: string[] = [];
  for (const { partner, upside } of topPartners) {
    prefix.push(partner);
    const unionHit = forwardComboHitProb({
      offer,
      history: [stage1Tier],
      targets: prefix,
      seenByTier,
      shownOnScreen,
      eligibleSlugs,
      offerWeight,
      drawsPerStage: 3,
      joint,
    });
    const marginalHit = Math.max(0, unionHit - prevUnionHit);
    expectedUpside += marginalHit * upside;
    prevUnionHit = unionHit;
  }

  return Math.min(MAX_ROUND1_OPTION_BONUS, Math.max(0, lambda * expectedUpside));
}

export interface RerollTarget {
  slug: string;
  value: number;
  chance: number;
}

export interface CrossTierComboTarget {
  slug: string;
  tier: OfferRarity;
  /** Shrunk combo WR if paired with held augments / best card. */
  value: number;
  /** Exact forward hit probability across remaining stages (3 draws/stage passive). */
  hitPassive: number;
  /** Exact forward hit probability spending all rerolls hunting (6 draws/stage). */
  hitHunting: number;
}

export type RerollVerdict =
  | {
      ok: true;
      round: number;
      /** Slot of the best card on screen and its value (percent). */
      best: number;
      bestValue: number;
      /** Expected gain of one reroll over the best card, in points, before and after the burn cost. */
      upside: number;
      burn: number;
      delta: number;
      /** Chance the next single-slot reroll brings a card worth more than `bestValue`. */
      next: number;
      /** Combined exact non-replacement chance across all `slotsLeft` remaining weak-slot rerolls. */
      total: number | null;
      /** Weak slots (other than `best`) still eligible to reroll (`k <= 6`). */
      slotsLeft: number;
      /** Effective tier-upgrade probability `p_up` used for this verdict. */
      pUp?: number;
      /** Top unseen cards in `R` that strictly beat `bestValue` (`v_a > v*`), best expected gain first. */
      targets: RerollTarget[];
      /** Top 2-3 highest-value unseen cards in `R` overall (populated even when `targets` is empty). */
      topUnseen?: RerollTarget[];
      /** Top 2-3 unseen cross-tier combo partners for `best` / held augments with forward hit %. */
      comboTargets?: CrossTierComboTarget[];
      /** Share of the reroll deck's weight with no rate: left out. */
      unvalued: number;
      fit: Shrinkage;
    }
  | { ok: false; reason: "no-values" | "round-unknown" | "rarity-unknown" | "shown-unvalued" | "deck-empty" | "rule-unknown" };

export interface RerollVerdictInput extends TierUpgradeConfig, ComboScoringContext {
  offer: OfferInputs;
  round: number | null;
  shown: readonly string[];
  /** Per shown slot: whether it was already rerolled (one reroll per offering unless `weakRerollsLeft` overrides). */
  rerolled: readonly boolean[];
  /** Optional explicit remaining weak-slot rerolls `k` (1..6, e.g. with extra-reroll augments). */
  weakRerollsLeft?: number;
  dead: ReadonlySet<string>;
  /** Tier-partitioned seen set; when omitted, `dead` is partitioned by `offer.cards[slug].rarity`. */
  seenByTier?: SeenByTier;
  /** Observed initial-offer stage rarities up to current round [T_1, ..., T_r] when known. */
  history?: readonly OfferRarity[] | null;
  taken: readonly string[];
  champId?: string | null;
  /** Optional champion-eligibility gate U(c, t). */
  eligibleSlugs?: ReadonlySet<string>;
  /** Custom offer weight hook; defaults to `uniformOfferWeight` (never Pick Rate `PR`). */
  offerWeight?: OfferWeightFn;
  /** Explicit 81-state joint table override. */
  rarityJoint?: RarityJointTable;
  /** Round 1 forward combo option-value weight lambda (default 0.20; set 0 to disable). */
  round1Lambda?: number;
  trials?: number;
  seed?: number;
}

/** Targets listed at most. */
export const VERDICT_TARGETS = 3;

interface ValuedCard {
  slug: string;
  tier: OfferRarity;
  weight: number;
  value: number;
}

interface Draw {
  slug: string;
  tier: OfferRarity;
  p: number;
  value: number;
}

interface PreparedRerollDeck {
  draws: Draw[];
  byTier: Record<OfferRarity, ValuedCard[]>;
  mixOdds: Record<OfferRarity, number>;
  unvalued: number;
}

function buildRerollDeck(
  input: RerollVerdictInput,
  round: number,
  screenTier: OfferRarity,
  seenByTier: SeenByTier,
  pUp: number,
  useLegacyRerollRarity: boolean,
  valueOf: (slug: string) => number | null,
): PreparedRerollDeck | null {
  const mixOdds = useLegacyRerollRarity
    ? rerollRarityOdds(input.offer, screenTier)
    : slotRerollMixtureOdds(screenTier, pUp);
  const weightFn =
    input.offerWeight ??
    (useLegacyRerollRarity
      ? (slug: string) => input.offer.cards[slug]?.weight ?? 1
      : uniformOfferWeight);

  const byTier: Record<OfferRarity, ValuedCard[]> = { silver: [], gold: [], prismatic: [] };
  const raw: Array<Draw | { slug: string; tier: OfferRarity; p: number; value: null }> = [];
  let mass = 0;

  for (const r of OFFER_RARITIES) {
    if (mixOdds[r] <= 0) continue;
    const deck = remainingTierPool(input.offer, r, round, seenByTier, {
      champId: input.champId,
      eligibleSlugs: input.eligibleSlugs,
      shownOnScreen: input.shown,
      offerWeight: weightFn,
    });
    const total = deck.reduce((sum, card) => sum + card.weight, 0);
    if (total <= 0) continue;
    mass += mixOdds[r];
    for (const card of deck) {
      const val = valueOf(card.slug);
      raw.push({ slug: card.slug, tier: r, p: (mixOdds[r] * card.weight) / total, value: val });
      if (val !== null) byTier[r].push({ slug: card.slug, tier: r, weight: card.weight, value: val });
    }
  }
  if (mass <= 0) return null;
  const valued = raw.filter((draw): draw is Draw => draw.value !== null);
  const valuedMass = valued.reduce((sum, draw) => sum + draw.p, 0);
  if (valuedMass <= 0) return null;

  // Renormalize active tier odds across tiers that actually have valued cards
  const activeMix: Record<OfferRarity, number> = { silver: 0, gold: 0, prismatic: 0 };
  let activeSum = 0;
  for (const r of OFFER_RARITIES) {
    if (byTier[r].length > 0 && mixOdds[r] > 0) {
      activeMix[r] = mixOdds[r];
      activeSum += mixOdds[r];
    }
  }
  if (activeSum > 0) {
    for (const r of OFFER_RARITIES) activeMix[r] /= activeSum;
  }

  return {
    draws: valued.map((draw) => ({ ...draw, p: draw.p / valuedMass })),
    byTier,
    mixOdds: activeMix,
    unvalued: 1 - valuedMass / mass,
  };
}

/**
 * Exact sequential non-replacement combined probability of hitting at least one
 * card with `value > bestValue` across `k` (`1 <= k <= 6`) weak-slot rerolls.
 * Uses exact multi-tier state DP under uniform tier weights (O(k^3), zero Monte
 * Carlo) and exact recursive non-replacement tree when custom weights vary.
 */
export function exactSequentialUpgradeOdds(
  byTier: Record<OfferRarity, readonly ValuedCard[]>,
  mixOdds: Record<OfferRarity, number>,
  bestValue: number,
  k: number,
): number {
  const steps = Math.min(6, Math.max(0, Math.floor(k)));
  if (steps === 0) return 0;

  const isUniform = OFFER_RARITIES.every((r) => {
    const cards = byTier[r];
    return cards.length <= 1 || cards.every((c) => Math.abs(c.weight - cards[0].weight) < 1e-9);
  });

  if (isUniform) {
    const N: Record<OfferRarity, number> = {
      silver: byTier.silver.length,
      gold: byTier.gold.length,
      prismatic: byTier.prismatic.length,
    };
    const B: Record<OfferRarity, number> = {
      silver: byTier.silver.filter((c) => c.value <= bestValue).length,
      gold: byTier.gold.filter((c) => c.value <= bestValue).length,
      prismatic: byTier.prismatic.filter((c) => c.value <= bestValue).length,
    };

    // DP state key `s,g,p` = number of miss draws taken so far from each tier
    let states = new Map<string, { counts: [number, number, number]; prob: number }>([
      ["0,0,0", { counts: [0, 0, 0], prob: 1 }],
    ]);

    for (let step = 0; step < steps; step++) {
      const nextStates = new Map<string, { counts: [number, number, number]; prob: number }>();
      for (const { counts, prob } of states.values()) {
        if (prob <= 0) continue;
        const [cs, cg, cp] = counts;
        const rem: [number, number, number] = [N.silver - cs, N.gold - cg, N.prismatic - cp];
        const rawOdds: [number, number, number] = [
          rem[0] > 0 ? mixOdds.silver : 0,
          rem[1] > 0 ? mixOdds.gold : 0,
          rem[2] > 0 ? mixOdds.prismatic : 0,
        ];
        const mass = rawOdds[0] + rawOdds[1] + rawOdds[2];
        if (mass <= 0) {
          const key = `${cs},${cg},${cp}`;
          const prev = nextStates.get(key);
          nextStates.set(key, { counts, prob: (prev?.prob ?? 0) + prob });
          continue;
        }
        const missRem: [number, number, number] = [B.silver - cs, B.gold - cg, B.prismatic - cp];
        for (let idx = 0; idx < 3; idx++) {
          if (rawOdds[idx] <= 0 || missRem[idx] <= 0) continue;
          const tierProb = rawOdds[idx] / mass;
          const missGivenTier = missRem[idx] / rem[idx];
          const nextCounts: [number, number, number] = [cs, cg, cp];
          nextCounts[idx] += 1;
          const key = `${nextCounts[0]},${nextCounts[1]},${nextCounts[2]}`;
          const prev = nextStates.get(key);
          nextStates.set(key, { counts: nextCounts, prob: (prev?.prob ?? 0) + prob * tierProb * missGivenTier });
        }
      }
      states = nextStates;
    }

    let missAll = 0;
    for (const { prob } of states.values()) missAll += prob;
    return Math.min(1, Math.max(0, 1 - missAll));
  }

  // Non-uniform custom weights: exact non-replacement recursion with memoization over drawn slug set
  const memo = new Map<string, number>();
  const missProb = (step: number, gone: ReadonlySet<string>): number => {
    if (step >= steps) return 1;
    const key = `${step}:${[...gone].sort().join(",")}`;
    const hitMemo = memo.get(key);
    if (hitMemo !== undefined) return hitMemo;

    let mass = 0;
    const tierTotals: Record<OfferRarity, number> = { silver: 0, gold: 0, prismatic: 0 };
    for (const r of OFFER_RARITIES) {
      if (mixOdds[r] <= 0) continue;
      let tot = 0;
      for (const c of byTier[r]) if (!gone.has(c.slug)) tot += c.weight;
      tierTotals[r] = tot;
      if (tot > 0) mass += mixOdds[r];
    }
    if (mass <= 0) return 1;

    let miss = 0;
    for (const r of OFFER_RARITIES) {
      const tot = tierTotals[r];
      if (mixOdds[r] <= 0 || tot <= 0) continue;
      const tierShare = mixOdds[r] / mass;
      for (const c of byTier[r]) {
        if (gone.has(c.slug) || c.value > bestValue) continue;
        const pCard = tierShare * (c.weight / tot);
        if (step + 1 === steps) {
          miss += pCard;
        } else {
          const nextGone = new Set(gone);
          nextGone.add(c.slug);
          miss += pCard * missProb(step + 1, nextGone);
        }
      }
    }
    memo.set(key, miss);
    return miss;
  };

  return Math.min(1, Math.max(0, 1 - missProb(0, new Set())));
}

/** Condition an 81-state joint table on `T_round = rarity` when prior rounds were missed (late start). */
function historyOrSingleStagePrefix(
  round: number,
  rarity: OfferRarity,
  history: readonly OfferRarity[] | null | undefined,
  joint: RarityJointTable,
): { history: OfferRarity[]; joint: RarityJointTable } {
  if (history && history.length === round) return { history: [...history], joint };
  if (round === 1) return { history: [rarity], joint };
  // Late start / partial history: filter J to sequences whose round-th stage equals `rarity`
  const conditioned = JSON.parse(JSON.stringify(joint)) as RarityJointTable;
  const dummyPrefix: OfferRarity[] = [];
  for (let i = 0; i < round; i++) dummyPrefix.push(i === round - 1 ? rarity : "gold");
  // Collapse stages 1..round into dummyPrefix so remaining suffixes (round+1..4) have exact P(s | T_round = rarity)
  for (const t1 of OFFER_RARITIES) {
    for (const t2 of OFFER_RARITIES) {
      for (const t3 of OFFER_RARITIES) {
        for (const t4 of OFFER_RARITIES) {
          conditioned[t1][t2][t3][t4] = 0;
        }
      }
    }
  }
  for (const t1 of OFFER_RARITIES) {
    for (const t2 of OFFER_RARITIES) {
      for (const t3 of OFFER_RARITIES) {
        for (const t4 of OFFER_RARITIES) {
          const seq = [t1, t2, t3, t4] as const;
          if (seq[round - 1] !== rarity) continue;
          const w = joint[t1][t2][t3][t4];
          const d1 = dummyPrefix[0] ?? t1;
          const d2 = round >= 2 ? (dummyPrefix[1] ?? t2) : t2;
          const d3 = round >= 3 ? (dummyPrefix[2] ?? t3) : t3;
          const d4 = round >= 4 ? (dummyPrefix[3] ?? t4) : t4;
          conditioned[d1][d2][d3][d4] += w;
        }
      }
    }
  }
  return { history: dummyPrefix, joint: conditioned };
}

export function rerollVerdict(input: RerollVerdictInput): RerollVerdict {
  const { offer, round, shown, taken } = input;
  const values = offer.values;
  if (!values) return { ok: false, reason: "no-values" };
  const fit = fitShrinkage(values);
  if (!fit) return { ok: false, reason: "no-values" };
  if (round === null || round < 1 || round > REGULAR_ROUNDS) return { ok: false, reason: "round-unknown" };
  const rarity = screenRarity(offer, shown);
  if (!rarity) return { ok: false, reason: "rarity-unknown" };

  // Merge augment sets from `offer.cards` and optional `input.augmentSets`
  const mergedSets: Record<string, string | undefined> = {};
  for (const [slug, card] of Object.entries(offer.cards)) {
    if (card.set) mergedSets[slug] = card.set;
  }
  if (input.augmentSets) Object.assign(mergedSets, input.augmentSets);
  const hasSets = Object.keys(mergedSets).length > 0;
  const comboCtx: ComboScoringContext = {
    builds: input.builds,
    augmentSets: hasSets ? mergedSets : undefined,
    setBreakpointBonuses: input.setBreakpointBonuses,
    priorStrengthM: input.priorStrengthM,
  };

  // Tier-partitioned seen cards (isolates Silver seen cards from Gold/Prismatic pools)
  const baseSeenByTier = resolveSeenByTier(offer, input.dead, input.seenByTier);
  const shownByTier = partitionSeenByTier(shown, offer);
  const goneByTier = mergeSeenByTier(baseSeenByTier, shownByTier);

  const activeJoint = input.rarityJoint ?? offer.rarityJoint ?? RARITY_JOINT_V16_23.table;
  const round1Lambda = input.round1Lambda ?? DEFAULT_ROUND1_LAMBDA;

  const valueOf = (slug: string): number | null => {
    if (taken.length > 0) {
      return empiricalBayesComboValue(values, fit, slug, round, taken, comboCtx);
    }
    const own = cardValue(values, fit, slug, round);
    if (own === null) return null;
    if (round === 1 && round1Lambda > 0) {
      return (
        own +
        round1OptionBonus({
          offer,
          values,
          fit,
          slug,
          stage1Tier: rarity,
          seenByTier: baseSeenByTier,
          shownOnScreen: shown,
          eligibleSlugs: input.eligibleSlugs,
          offerWeight: input.offerWeight,
          joint: activeJoint,
          lambda: round1Lambda,
          ctx: comboCtx,
        })
      );
    }
    return own;
  };

  const shownValues = shown.map(valueOf);
  if (shownValues.some((value) => value === null)) return { ok: false, reason: "shown-unvalued" };
  const best = shownValues.indexOf(Math.max(...(shownValues as number[])));
  const bestValue = shownValues[best] as number;
  const bestSlug = shown[best];

  // Resolve p_up (default 0 when unknown; supports explicit pUp, progressionPUp, Headliner Command Line, or telemetry)
  const firstRerollOnScreen = input.firstRerollOnScreen ?? !input.rerolled.some(Boolean);
  const hasExplicitUpgradeConfig =
    input.pUp !== undefined ||
    input.progressionPUp !== undefined ||
    input.headliner !== undefined ||
    input.useTelemetryReroll !== undefined;
  // Preserve backward compatibility for synthetic tests passing `offer.rerollRarity` without explicit pUp config
  const useLegacyRerollRarity = !hasExplicitUpgradeConfig && Boolean(offer.rerollRarity && !offer.rarityJoint);
  const pUp = resolveTierUpgradeProb(rarity, { ...input, firstRerollOnScreen }, offer);

  const prepared = buildRerollDeck(input, round, rarity, goneByTier, pUp, useLegacyRerollRarity, valueOf);
  if (!prepared) return { ok: false, reason: "deck-empty" };
  const { draws, byTier, mixOdds, unvalued } = prepared;

  const hits = draws.filter((draw) => draw.value > bestValue);
  const upside = hits.reduce((sum, draw) => sum + draw.p * (draw.value - bestValue), 0);
  const next = hits.reduce((sum, draw) => sum + draw.p, 0);

  // Pool-burn penalty C_burn: strictly 0 on Stage 4 (unused weak-slot rerolls are free upside!)
  let burn = 0;
  const futureAnchorHeld = [...taken, bestSlug];
  const anchorBase =
    taken.length > 0
      ? (empiricalBayesComboValue(values, fit, bestSlug, round, taken, comboCtx) ?? bestValue)
      : (cardValue(values, fit, bestSlug, round) ?? bestValue);

  if (round < REGULAR_ROUNDS) {
    // Identify unseen combo targets in R whose future pairing with `taken U {bestSlug}` lifts WR
    const lift = new Map<string, number>();
    for (const draw of draws) {
      // Only cards we would NOT immediately take over `bestSlug` are wasted/burned on screen close
      if (draw.value > bestValue) continue;
      const pairedWithBest = pairValue(values, fit, bestSlug, draw.slug);
      const ebPaired = empiricalBayesComboValue(values, fit, draw.slug, Math.min(REGULAR_ROUNDS, round + 1), futureAnchorHeld, comboCtx);
      const bestOwn = cardValue(values, fit, bestSlug, round) ?? anchorBase;
      const candOwn = allPicksCardValue(values, fit, draw.slug) ?? fit.base;
      const additive = fit.base + (bestOwn - fit.base) + (candOwn - fit.base);
      let surplus = 0;
      if (pairedWithBest !== null && pairedWithBest > bestOwn) {
        surplus = Math.max(surplus, pairedWithBest - bestOwn);
      }
      if (ebPaired !== null && ebPaired > additive + 0.25) {
        surplus = Math.max(surplus, ebPaired - additive);
      }
      if (surplus > 0) lift.set(draw.slug, surplus);
    }

    if (lift.size > 0) {
      if (input.rarityJoint || offer.rarityJoint) {
        const { history: effHistory, joint: effJoint } = historyOrSingleStagePrefix(
          round,
          rarity,
          input.history,
          activeJoint,
        );
        for (const draw of draws) {
          const itemLift = lift.get(draw.slug);
          if (!itemLift) continue;
          const tierAgain = probTierAppearsAgain(effHistory, draw.tier, effJoint);
          if (tierAgain <= 0) continue;
          const pFuture = forwardComboHitProb({
            offer,
            history: effHistory,
            targets: [draw.slug],
            seenByTier: goneByTier,
            eligibleSlugs: input.eligibleSlugs,
            offerWeight: input.offerWeight,
            drawsPerStage: 3,
            joint: effJoint,
          });
          burn += draw.p * pFuture * itemLift;
        }
      } else {
        const flatGone = new Set([...input.dead, ...shown]);
        const later = laterChances(offer, round, rarity, flatGone, [...lift.keys()], input.trials, input.seed);
        if (!later) return { ok: false, reason: "rule-unknown" };
        for (const draw of draws) {
          burn += draw.p * (later.get(draw.slug) ?? 0) * (lift.get(draw.slug) ?? 0);
        }
      }
    }
  } else {
    burn = 0;
  }

  // Never recommend rerolling the `v*` slot while weaker slots remain (`k <= 6`).
  const defaultWeakSlots = shown.filter((_, slot) => slot !== best && !input.rerolled[slot]).length;
  const slotsLeft =
    input.weakRerollsLeft !== undefined
      ? Math.min(6, Math.max(0, Math.floor(input.weakRerollsLeft)))
      : defaultWeakSlots;
  const total =
    slotsLeft <= 0
      ? null
      : slotsLeft === 1
        ? next
        : exactSequentialUpgradeOdds(byTier, mixOdds, bestValue, slotsLeft);

  const targets = hits
    .map((draw) => ({ slug: draw.slug, value: draw.value, chance: draw.p, gain: draw.p * (draw.value - bestValue) }))
    .sort((a, b) => b.gain - a.gain || b.value - a.value)
    .slice(0, VERDICT_TARGETS)
    .map(({ slug, value, chance }) => ({ slug, value, chance }));

  const topUnseen = [...draws]
    .sort((a, b) => b.value - a.value || b.p - a.p)
    .slice(0, VERDICT_TARGETS)
    .map(({ slug, value, p }) => ({ slug, value, chance: p }));

  // Top 2-3 cross-tier unseen combo partners for `taken U {bestSlug}` across remaining stages
  const comboTargets: CrossTierComboTarget[] = [];
  if (round < REGULAR_ROUNDS) {
    const { history: effHistory, joint: effJoint } = historyOrSingleStagePrefix(
      round,
      rarity,
      input.history,
      activeJoint,
    );
    const partnerSlugs = new Set<string>();
    for (const anchor of futureAnchorHeld) {
      for (const pair of values.pairs) {
        if (pair.augments[0] === anchor) partnerSlugs.add(pair.augments[1]);
        else if (pair.augments[1] === anchor) partnerSlugs.add(pair.augments[0]);
      }
    }
    const candidates: CrossTierComboTarget[] = [];
    for (const partner of partnerSlugs) {
      if (futureAnchorHeld.includes(partner)) continue;
      const card = offer.cards[partner];
      if (!card || goneByTier[card.rarity].has(partner)) continue;
      if (input.eligibleSlugs && !input.eligibleSlugs.has(partner)) continue;
      const comboVal = empiricalBayesComboValue(
        values,
        fit,
        partner,
        Math.min(REGULAR_ROUNDS, round + 1),
        futureAnchorHeld,
        comboCtx,
      );
      if (comboVal === null) continue;
      const hitPassive = forwardComboHitProb({
        offer,
        history: effHistory,
        targets: [partner],
        seenByTier: goneByTier,
        eligibleSlugs: input.eligibleSlugs,
        offerWeight: input.offerWeight,
        drawsPerStage: 3,
        joint: effJoint,
      });
      if (hitPassive <= 0) continue;
      const hitHunting = forwardComboHitProb({
        offer,
        history: effHistory,
        targets: [partner],
        seenByTier: goneByTier,
        eligibleSlugs: input.eligibleSlugs,
        offerWeight: input.offerWeight,
        drawsPerStage: 6,
        joint: effJoint,
      });
      candidates.push({ slug: partner, tier: card.rarity, value: comboVal, hitPassive, hitHunting });
    }
    candidates.sort((a, b) => b.value * b.hitPassive - a.value * a.hitPassive || b.value - a.value);
    comboTargets.push(...candidates.slice(0, VERDICT_TARGETS));
  }

  return {
    ok: true,
    round,
    best,
    bestValue,
    upside,
    burn,
    delta: upside - burn,
    next,
    total,
    slotsLeft,
    pUp,
    targets,
    topUnseen,
    comboTargets,
    unvalued,
    fit,
  };
}

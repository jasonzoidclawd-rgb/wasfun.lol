// Combo outs & exact forward cross-tier combo hit probability (owner test).
//
// - Forward partner hit odds `forwardTierHitProb` / `forwardComboHitProb`
//   sum exact non-replacement hypergeometric hit probabilities across all
//   remaining rarity sequences s ~ getFutureStagePosterior(history) from the
//   81-state joint table J[t1][t2][t3][t4], with tier-isolated remaining pools
//   R_tau = U(c, tau) \ seenByTier[tau]:
//     P(hit B_tau | h, R_tau) = sum_s P(s | h) * (1 - prod_{i=0}^{k(s,tau)-1} (1 - M / (N - i)))
//   where k(s, tau) = count(tau in s) * drawsPerStage (3 passive, 6 hunting).
// - Multi-card open-pair goals and custom weighted synthetic fixtures keep the
//   seeded simulator, upgraded to advance full stage history through
//   `screenRarityOdds(..., history)` when `offer.rarityJoint` is present.
// Every number here is a model output (unverified).

import type { AugmentPair } from "./combos";
import {
  OFFER_RARITIES,
  RARITY_JOINT_V16_23,
  REGULAR_ROUNDS,
  getFutureStagePosterior,
  offerDeck,
  partitionSeenByTier,
  remainingTierPool,
  rerollRarityOdds,
  rerollShare,
  resolveSeenByTier,
  screenRarity,
  screenRarityOdds,
  stageHistoryOf,
  type DeckEntry,
  type GameOffer,
  type OfferInputs,
  type OfferRarity,
  type OfferWeightFn,
  type RarityJointTable,
  type SeenByTier,
} from "./offerOdds";

export const COMBO_TRIALS = 4000;
const COMBO_SEED = 20261211;

/**
 * Exact non-replacement probability of seeing at least one of `M` target cards
 * in `k` draws from a remaining tier pool of size `N`:
 *   1 - prod_{i=0}^{k-1} (1 - M / (N - i))
 */
export function hypergeomHitProb(poolSize: number, targetCount: number, draws: number): number {
  if (poolSize <= 0 || targetCount <= 0 || draws <= 0) return 0;
  const m = Math.min(targetCount, poolSize);
  if (m >= poolSize || draws > poolSize - m) return 1;
  let miss = 1;
  for (let i = 0; i < draws; i++) {
    miss *= 1 - m / (poolSize - i);
  }
  return Math.min(1, Math.max(0, 1 - miss));
}

/**
 * Exact forward probability of hitting at least one card in `B_tau` (size `M`)
 * from remaining tier pool `R_tau` (size `N`) across remaining stages r+1..4:
 *   P(hit B_tau | h, R_tau) = sum_s P(s | h) * (1 - prod_{i=0}^{k(s, tau)-1} (1 - M / (N - i)))
 */
export function forwardTierHitProb(args: {
  history: readonly OfferRarity[];
  tier: OfferRarity;
  targetCount: number;
  poolSize: number;
  drawsPerStage?: number;
  joint?: RarityJointTable;
}): number {
  const { history, tier, targetCount, poolSize, drawsPerStage = 3, joint = RARITY_JOINT_V16_23.table } = args;
  if (history.length >= REGULAR_ROUNDS || targetCount <= 0 || poolSize <= 0 || drawsPerStage <= 0) return 0;
  const posterior = getFutureStagePosterior(history, joint);
  let total = 0;
  for (const { sequence, probability } of posterior) {
    let tierStages = 0;
    for (const stageTier of sequence) {
      if (stageTier === tier) tierStages += 1;
    }
    if (tierStages === 0) continue;
    total += probability * hypergeomHitProb(poolSize, targetCount, tierStages * drawsPerStage);
  }
  return Math.min(1, Math.max(0, total));
}

export interface ForwardComboHitArgs {
  offer: OfferInputs;
  /** Observed initial-offer stage tiers [T_1, ..., T_r] up to and including the current round r. */
  history: readonly OfferRarity[];
  /** Target partner slugs B = union_tau B_tau (may span one or multiple tiers). */
  targets: Iterable<string>;
  /** Tier-partitioned seen cards (excluding or including current screen; `shownOnScreen` is also subtracted). */
  seenByTier: SeenByTier;
  /** Cards on the current screen (dead for all future rounds). */
  shownOnScreen?: Iterable<string>;
  /** Optional champion-eligibility filter U(c, tau). */
  eligibleSlugs?: ReadonlySet<string>;
  /** Optional weight hook for remaining pool filtering (defaults to uniform). */
  offerWeight?: OfferWeightFn;
  /** Draws per matching future stage: 3 passive (default) or 6 spending all 3 slot rerolls hunting. */
  drawsPerStage?: number;
  /** Explicit 81-state joint table override; defaults to `offer.rarityJoint ?? RARITY_JOINT_V16_23.table`. */
  joint?: RarityJointTable;
}

/**
 * Exact forward cross-tier combo hit probability across remaining stages r+1..4
 * for any target set B = union_tau B_tau subseteq R_tau. Reduces identically to
 * `forwardTierHitProb` when all targets lie in a single tier `tau`.
 */
export function forwardComboHitProb(args: ForwardComboHitArgs): number {
  const {
    offer,
    history,
    targets,
    seenByTier,
    shownOnScreen,
    eligibleSlugs,
    offerWeight,
    drawsPerStage = 3,
    joint = offer.rarityJoint ?? RARITY_JOINT_V16_23.table,
  } = args;
  const currentRound = history.length;
  if (currentRound >= REGULAR_ROUNDS || drawsPerStage <= 0) return 0;
  const nextRound = Math.min(REGULAR_ROUNDS, currentRound + 1);

  const poolSizeByTier: Record<OfferRarity, number> = { silver: 0, gold: 0, prismatic: 0 };
  const targetCountByTier: Record<OfferRarity, number> = { silver: 0, gold: 0, prismatic: 0 };
  const liveTargetsByTier: Record<OfferRarity, Set<string>> = {
    silver: new Set(),
    gold: new Set(),
    prismatic: new Set(),
  };

  for (const tier of OFFER_RARITIES) {
    const rem = remainingTierPool(offer, tier, nextRound, seenByTier, {
      shownOnScreen,
      eligibleSlugs,
      offerWeight,
    });
    poolSizeByTier[tier] = rem.length;
    const remSet = new Set(rem.map((entry) => entry.slug));
    for (const slug of targets) {
      if (remSet.has(slug)) liveTargetsByTier[tier].add(slug);
    }
    targetCountByTier[tier] = liveTargetsByTier[tier].size;
  }

  if (
    targetCountByTier.silver === 0 &&
    targetCountByTier.gold === 0 &&
    targetCountByTier.prismatic === 0
  ) {
    return 0;
  }

  const posterior = getFutureStagePosterior(history, joint);
  let probHit = 0;
  for (const { sequence, probability } of posterior) {
    let missAll = 1;
    for (const tier of OFFER_RARITIES) {
      const m = targetCountByTier[tier];
      if (m <= 0) continue;
      let count = 0;
      for (const stageTier of sequence) {
        if (stageTier === tier) count += 1;
      }
      if (count <= 0) continue;
      const hitTier = hypergeomHitProb(poolSizeByTier[tier], m, count * drawsPerStage);
      missAll *= 1 - hitTier;
    }
    probHit += probability * (1 - missAll);
  }
  return Math.min(1, Math.max(0, probHit));
}

/** Passive (3 draws/stage) and full-hunt (6 draws/stage) exact forward hit odds. */
export function forwardComboHitTwoWays(
  args: Omit<ForwardComboHitArgs, "drawsPerStage">,
): TwoWays {
  return {
    three: forwardComboHitProb({ ...args, drawsPerStage: 3 }),
    six: forwardComboHitProb({ ...args, drawsPerStage: 6 }),
  };
}

/** Seeded generator (mulberry32), the same as the site model's. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickRarity(odds: Record<OfferRarity, number>, rand: () => number): OfferRarity {
  let r = rand();
  for (const rarity of OFFER_RARITIES) {
    r -= odds[rarity];
    if (r < 0) return rarity;
  }
  return OFFER_RARITIES.filter((rarity) => odds[rarity] > 0).at(-1) ?? "gold";
}

/** A deck with its running weight totals, built once per rarity and round. */
interface Prepared {
  slugs: string[];
  cumulative: number[];
}

function prepare(deck: readonly DeckEntry[]): Prepared {
  let total = 0;
  return { slugs: deck.map((card) => card.slug), cumulative: deck.map((card) => (total += card.weight)) };
}

function draw(deck: Prepared, gone: ReadonlySet<string>, count: number, rand: () => number): string[] {
  const out: string[] = [];
  const left = deck.slugs.filter((slug) => !gone.has(slug)).length;
  const total = deck.cumulative.at(-1) ?? 0;
  while (out.length < Math.min(count, left)) {
    const r = rand() * total;
    let lo = 0;
    let hi = deck.cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (deck.cumulative[mid] > r) hi = mid;
      else lo = mid + 1;
    }
    const slug = deck.slugs[lo];
    if (!gone.has(slug) && !out.includes(slug)) out.push(slug);
  }
  return out;
}

/** Two chances for one event: three cards a round, and six when every slot is rerolled once. */
export interface TwoWays {
  three: number;
  six: number;
}

/** A pair the player holds one card of: the chance its partner still comes up. */
export interface ComboOut {
  held: string;
  partner: string;
  /** Why it cannot come up, when it cannot. */
  blocked: "shown" | "not-in-pool" | null;
  chance: TwoWays;
}

/** A pair the player holds neither card of: the chance both come up in different rounds. */
export interface ComboGoal {
  augments: [string, string];
  chance: TwoWays;
}

export type ComboOdds =
  | { ok: true; rounds: number[]; outs: ComboOut[]; anyOut: TwoWays | null; goals: ComboGoal[] }
  | { ok: false; reason: "no-rounds-left" | "round-unknown" | "rarity-unknown" };

export interface ComboOddsInput {
  offer: OfferInputs;
  game: GameOffer;
  dead: ReadonlySet<string>;
  seenByTier?: SeenByTier;
  /** The augments the player took this game. */
  taken: readonly string[];
  /** The champion's pair list, best first (combos.ts). */
  pairs: readonly AugmentPair[];
  /** Pairs with neither card taken to follow, from the top of the list. */
  goalCount?: number;
  trials?: number;
  seed?: number;
}

/** Rounds each tracked card showed up in, per simulated game. */
function simulate(
  input: ComboOddsInput,
  rounds: number[],
  perRound: number,
  tracked: ReadonlySet<string>,
): Array<Map<string, number[]>> | null {
  const { offer, game, dead } = input;
  const partitioned = resolveSeenByTier(offer, dead, input.seenByTier);
  const baseHistory = stageHistoryOf(game);
  const rand = seededRandom((input.seed ?? COMBO_SEED) + perRound);
  const runs: Array<Map<string, number[]>> = [];
  const decks = new Map<string, Prepared>();
  const deckFor = (rarity: OfferRarity, round: number) => {
    const key = `${rarity}:${round}`;
    let deck = decks.get(key);
    if (!deck) decks.set(key, (deck = prepare(offerDeck(offer, rarity, round, partitioned[rarity]))));
    return deck;
  };
  for (let trial = 0; trial < (input.trials ?? COMBO_TRIALS); trial++) {
    const goneByTier: Record<OfferRarity, Set<string>> = {
      silver: new Set(),
      gold: new Set(),
      prismatic: new Set(),
    };
    const seen = new Map<string, number[]>();
    let previous = game.previous;
    const history: OfferRarity[] | null = baseHistory ? [...baseHistory] : null;
    for (const round of rounds) {
      const odds = screenRarityOdds(offer, round, previous, history);
      if (!odds) return null;
      const rarity = pickRarity(odds, rand);
      const shown = draw(deckFor(rarity, round), goneByTier[rarity], 3, rand);
      for (const slug of shown) goneByTier[rarity].add(slug);
      for (let slot = 0; perRound === 6 && slot < 3; slot++) {
        const rerollTier = pickRarity(rerollRarityOdds(offer, rarity), rand);
        const drawn = draw(deckFor(rerollTier, round), goneByTier[rerollTier], 1, rand);
        for (const slug of drawn) {
          goneByTier[rerollTier].add(slug);
          shown.push(slug);
        }
      }
      for (const slug of shown) {
        if (tracked.has(slug)) seen.set(slug, [...(seen.get(slug) ?? []), round]);
      }
      previous = rarity;
      if (history) history.push(rarity);
    }
    runs.push(seen);
  }
  return runs;
}

const share = (runs: Array<Map<string, number[]>>, hit: (seen: Map<string, number[]>) => boolean) =>
  runs.filter(hit).length / runs.length;

/** Both cards on screens of different rounds, so one can be taken each round. */
function bothTakeable(seen: Map<string, number[]>, a: string, b: string): boolean {
  const ra = seen.get(a) ?? [];
  const rb = seen.get(b) ?? [];
  return ra.some((i) => rb.some((j) => i !== j));
}

export function comboOdds(input: ComboOddsInput): ComboOdds {
  const { offer, game, dead, taken, pairs } = input;
  if (game.nextRound === null) {
    return { ok: false, reason: game.regular.length === 0 ? "round-unknown" : "no-rounds-left" };
  }
  const gameHistory = stageHistoryOf(game);
  if (!screenRarityOdds(offer, game.nextRound, game.previous, gameHistory)) {
    return { ok: false, reason: "rarity-unknown" };
  }
  const rounds: number[] = [];
  for (let round = game.nextRound; round <= REGULAR_ROUNDS; round++) rounds.push(round);

  const partitioned = resolveSeenByTier(offer, dead, input.seenByTier);
  const isSeen = (slug: string) => {
    const tier = offer.cards[slug]?.rarity;
    return tier ? partitioned[tier].has(slug) : dead.has(slug);
  };

  const held = new Set(taken);
  const outs: ComboOut[] = [];
  const seenPartner = new Set<string>();
  for (const pair of pairs) {
    const [a, b] = pair.augments;
    const mine = held.has(a) ? a : held.has(b) ? b : null;
    if (!mine) continue;
    const partner = mine === a ? b : a;
    if (held.has(partner) || seenPartner.has(partner)) continue;
    seenPartner.add(partner);
    const blocked = isSeen(partner) ? "shown" : offer.cards[partner] ? null : "not-in-pool";
    outs.push({ held: mine, partner, blocked, chance: { three: 0, six: 0 } });
  }
  const goals: ComboGoal[] = pairs
    .filter((pair) => pair.augments.every((slug) => !held.has(slug) && !isSeen(slug) && offer.cards[slug]))
    .slice(0, input.goalCount ?? 3)
    .map((pair) => ({ augments: pair.augments, chance: { three: 0, six: 0 } }));

  const tracked = new Set([
    ...outs.filter((out) => !out.blocked).map((out) => out.partner),
    ...goals.flatMap((goal) => goal.augments),
  ]);
  if (!tracked.size) return { ok: true, rounds, outs, anyOut: null, goals };

  const live = outs.filter((out) => !out.blocked).map((out) => out.partner);
  const anyOut: TwoWays | null = live.length ? { three: 0, six: 0 } : null;

  // When 81-state joint table + full history are present and no custom rerollRarity overrides uniform pools,
  // use exact closed-form hypergeometric sum for single-partner outs & union `anyOut`.
  const allUniformWeights = Object.values(offer.cards).every((c) => Math.abs(c.weight - 1) < 1e-9);
  const useExactOuts = Boolean(offer.rarityJoint && gameHistory && allUniformWeights && !offer.rerollRarity);
  if (useExactOuts && gameHistory) {
    for (const out of outs) {
      if (!out.blocked) {
        out.chance = forwardComboHitTwoWays({
          offer,
          history: gameHistory,
          targets: [out.partner],
          seenByTier: partitioned,
          joint: offer.rarityJoint,
        });
      }
    }
    if (anyOut) {
      const exactAny = forwardComboHitTwoWays({
        offer,
        history: gameHistory,
        targets: live,
        seenByTier: partitioned,
        joint: offer.rarityJoint,
      });
      anyOut.three = exactAny.three;
      anyOut.six = exactAny.six;
    }
    if (!goals.length) return { ok: true, rounds, outs, anyOut, goals };
  }

  for (const [perRound, key] of [
    [3, "three"],
    [6, "six"],
  ] as const) {
    const runs = simulate({ ...input, seenByTier: partitioned }, rounds, perRound, tracked);
    if (!runs) return { ok: false, reason: "rarity-unknown" };
    if (!useExactOuts) {
      for (const out of outs) {
        if (!out.blocked) out.chance[key] = share(runs, (seen) => seen.has(out.partner));
      }
      if (anyOut) anyOut[key] = share(runs, (seen) => live.some((slug) => seen.has(slug)));
    }
    for (const goal of goals) goal.chance[key] = share(runs, (seen) => bothTakeable(seen, ...goal.augments));
  }
  return { ok: true, rounds, outs, anyOut, goals };
}

export interface PickCard {
  slug: string;
  completes: string[];
  partners: string[];
  later: TwoWays | null;
}

export interface PickReroll {
  /** On the pair list at all (a combo starter). */
  listed: number;
  /** Makes a pair with a card already held. */
  completes: number;
}

export type PickCombos =
  | { ok: true; round: number; later: number[]; cards: PickCard[]; reroll: PickReroll | null }
  | { ok: false; reason: "round-unknown" | "rarity-unknown" };

export interface PickCombosInput {
  offer: OfferInputs;
  /** The regular round of the open screen (pickCount), null on extra screens or when unknown. */
  round: number | null;
  /** Prior rounds' initial-offer stage rarities [T_1, ..., T_{round-1}] when known. */
  priorHistory?: readonly OfferRarity[] | null;
  /** The cards on the open screen. */
  shown: readonly string[];
  /** Every card shown this game, the open screen's included or not. */
  dead: ReadonlySet<string>;
  seenByTier?: SeenByTier;
  taken: readonly string[];
  pairs: readonly AugmentPair[];
  trials?: number;
  seed?: number;
}

export function pickCombos(input: PickCombosInput): PickCombos {
  const { offer, round, shown, taken, pairs } = input;
  if (round === null || round < 1 || round > REGULAR_ROUNDS) return { ok: false, reason: "round-unknown" };
  const rarity = screenRarity(offer, shown);
  if (!rarity) return { ok: false, reason: "rarity-unknown" };
  const dead = new Set([...input.dead, ...shown]);
  const partitioned = partitionSeenByTier(dead, offer);
  if (input.seenByTier) {
    for (const tier of OFFER_RARITIES) {
      partitioned[tier] = new Set([...input.seenByTier[tier], ...partitioned[tier]]);
    }
  }
  const held = new Set(taken);
  const partnersOf = (slug: string) =>
    pairs
      .filter((pair) => pair.augments.includes(slug))
      .map((pair) => (pair.augments[0] === slug ? pair.augments[1] : pair.augments[0]));

  const isSeen = (slug: string) => {
    const tier = offer.cards[slug]?.rarity;
    return tier ? partitioned[tier].has(slug) : dead.has(slug);
  };

  const later: number[] = [];
  for (let next = round + 1; next <= REGULAR_ROUNDS; next++) later.push(next);
  const cards: PickCard[] = shown.map((slug) => {
    const all = [...new Set(partnersOf(slug))];
    return {
      slug,
      completes: all.filter((partner) => held.has(partner)),
      partners: all.filter((partner) => !held.has(partner) && !isSeen(partner) && offer.cards[partner]),
      later: null,
    };
  });

  const history =
    round === 1
      ? [rarity]
      : input.priorHistory && input.priorHistory.length === round - 1
        ? [...input.priorHistory, rarity]
        : null;

  const tracked = new Set(cards.flatMap((card) => card.partners));
  if (later.length && tracked.size) {
    const allUniformWeights = Object.values(offer.cards).every((c) => Math.abs(c.weight - 1) < 1e-9);
    if (offer.rarityJoint && history && allUniformWeights && !offer.rerollRarity) {
      for (const card of cards) {
        if (!card.partners.length) continue;
        card.later = forwardComboHitTwoWays({
          offer,
          history,
          targets: card.partners,
          seenByTier: partitioned,
          joint: offer.rarityJoint,
        });
      }
    } else {
      const regular = history ? history.map((r, i) => ({ round: i + 1, rarity: r })) : [];
      const game: GameOffer = { regular, extras: 0, nextRound: later[0], previous: rarity };
      const sim: ComboOddsInput = {
        offer,
        game,
        dead,
        seenByTier: partitioned,
        taken,
        pairs,
        trials: input.trials,
        seed: input.seed,
      };
      for (const [perRound, key] of [
        [3, "three"],
        [6, "six"],
      ] as const) {
        const runs = simulate(sim, later, perRound, tracked);
        if (!runs) return { ok: false, reason: "rarity-unknown" };
        for (const card of cards) {
          if (!card.partners.length) continue;
          card.later ??= { three: 0, six: 0 };
          card.later[key] = share(runs, (seen) => card.partners.some((slug) => seen.has(slug)));
        }
      }
    }
  }

  const listedSlugs = new Set(pairs.flatMap((pair) => pair.augments));
  const completing = new Set(taken.flatMap(partnersOf));
  const sameTierGone = new Set([...partitioned[rarity], ...shown]);
  const listed = rerollShare(offer, rarity, round, sameTierGone, (slug) => listedSlugs.has(slug));
  const completes = rerollShare(offer, rarity, round, sameTierGone, (slug) => completing.has(slug));
  const reroll = listed && completes ? { listed: listed.share, completes: completes.share } : null;
  return { ok: true, round, later, cards, reroll };
}

/**
 * Exact chance each of `slugs` is shown in regular rounds after `round`
 * (three cards a round, passive), using the 81-state joint posterior when
 * `offer.rarityJoint` or `history` is available (and falling back to seeded
 * chain simulation for legacy synthetic `rarityChain`-only fixtures).
 */
export function laterChances(
  offer: OfferInputs,
  round: number,
  rarity: OfferRarity,
  dead: ReadonlySet<string>,
  slugs: readonly string[],
  trials?: number,
  seed?: number,
  history?: readonly OfferRarity[] | null,
  seenByTier?: SeenByTier,
): Map<string, number> | null {
  const rounds: number[] = [];
  for (let next = round + 1; next <= REGULAR_ROUNDS; next++) rounds.push(next);
  if (!rounds.length || !slugs.length) return new Map();

  const partitioned = resolveSeenByTier(offer, dead, seenByTier);
  const fullHistory =
    history && history.length === round
      ? history
      : round === 1
        ? [rarity]
        : null;

  if (offer.rarityJoint && fullHistory) {
    return new Map(
      slugs.map((slug) => [
        slug,
        forwardComboHitProb({
          offer,
          history: fullHistory,
          targets: [slug],
          seenByTier: partitioned,
          drawsPerStage: 3,
          joint: offer.rarityJoint,
        }),
      ]),
    );
  }

  const regular = fullHistory ? fullHistory.map((r, i) => ({ round: i + 1, rarity: r })) : [];
  const game: GameOffer = { regular, extras: 0, nextRound: rounds[0], previous: rarity };
  const runs = simulate({ offer, game, dead, seenByTier: partitioned, taken: [], pairs: [], trials, seed }, rounds, 3, new Set(slugs));
  if (!runs) return null;
  return new Map(slugs.map((slug) => [slug, share(runs, (seen) => seen.has(slug))]));
}

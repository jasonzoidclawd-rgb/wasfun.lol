// Combo outs (owner test): with the offer model (offerOdds.ts), the chance the
// rest of this game still shows the card that completes a pair from the
// champion's pair list (combos.ts). Like outs in hold'em: the partner cards
// are the outs, the cards already shown are dead, the remaining regular
// rounds are the streets to come.
//
// The rounds still to come are simulated (seeded, so the same game state
// always gives the same numbers): each round's rarity from the rarity chain,
// three cards by weight without replacement (six when every slot is
// rerolled, each reroll of the rarity a reroll brings), every card shown becoming dead for the rounds after. Extra picks
// (K/DA photocards) have no known rule and are left out. Every number here is
// a model output (unverified).

import type { AugmentPair } from "./combos";
import {
  OFFER_RARITIES,
  REGULAR_ROUNDS,
  offerDeck,
  rerollRarityOdds,
  rerollShare,
  screenRarity,
  screenRarityOdds,
  type DeckEntry,
  type GameOffer,
  type OfferInputs,
  type OfferRarity,
} from "./offerOdds";

export const COMBO_TRIALS = 4000;
const COMBO_SEED = 20261211;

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

/**
 * `count` cards by weight without replacement, skipping cards in `gone`: a
 * draw that lands on a card already gone is drawn again, which gives each
 * remaining card the same chance as drawing from the deck without them.
 */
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
  const rand = seededRandom((input.seed ?? COMBO_SEED) + perRound);
  const runs: Array<Map<string, number[]>> = [];
  const decks = new Map<string, Prepared>();
  const deckFor = (rarity: OfferRarity, round: number) => {
    const key = `${rarity}:${round}`;
    let deck = decks.get(key);
    if (!deck) decks.set(key, (deck = prepare(offerDeck(offer, rarity, round, dead))));
    return deck;
  };
  for (let trial = 0; trial < (input.trials ?? COMBO_TRIALS); trial++) {
    // the cards this simulated game showed; `dead` is already out of every deck
    const gone = new Set<string>();
    const seen = new Map<string, number[]>();
    let previous = game.previous;
    for (const round of rounds) {
      const odds = screenRarityOdds(offer, round, previous);
      if (!odds) return null;
      const rarity = pickRarity(odds, rand);
      const shown = draw(deckFor(rarity, round), gone, 3, rand);
      // Every slot rerolled once: each reroll one card of the rarity a reroll brings (offerOdds.ts rerollRarityOdds).
      for (let slot = 0; perRound === 6 && slot < 3; slot++) {
        const out = new Set([...gone, ...shown]);
        shown.push(...draw(deckFor(pickRarity(rerollRarityOdds(offer, rarity), rand), round), out, 1, rand));
      }
      for (const slug of shown) {
        gone.add(slug);
        if (tracked.has(slug)) seen.set(slug, [...(seen.get(slug) ?? []), round]);
      }
      previous = rarity;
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
  if (!screenRarityOdds(offer, game.nextRound, game.previous)) return { ok: false, reason: "rarity-unknown" };
  const rounds: number[] = [];
  for (let round = game.nextRound; round <= REGULAR_ROUNDS; round++) rounds.push(round);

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
    const blocked = dead.has(partner) ? "shown" : offer.cards[partner] ? null : "not-in-pool";
    outs.push({ held: mine, partner, blocked, chance: { three: 0, six: 0 } });
  }
  const goals: ComboGoal[] = pairs
    .filter((pair) => pair.augments.every((slug) => !held.has(slug) && !dead.has(slug) && offer.cards[slug]))
    .slice(0, input.goalCount ?? 3)
    .map((pair) => ({ augments: pair.augments, chance: { three: 0, six: 0 } }));

  const tracked = new Set([
    ...outs.filter((out) => !out.blocked).map((out) => out.partner),
    ...goals.flatMap((goal) => goal.augments),
  ]);
  if (!tracked.size) return { ok: true, rounds, outs, anyOut: null, goals };

  const live = outs.filter((out) => !out.blocked).map((out) => out.partner);
  const anyOut: TwoWays | null = live.length ? { three: 0, six: 0 } : null;
  for (const [perRound, key] of [
    [3, "three"],
    [6, "six"],
  ] as const) {
    const runs = simulate(input, rounds, perRound, tracked);
    if (!runs) return { ok: false, reason: "rarity-unknown" };
    for (const out of outs) {
      if (!out.blocked) out.chance[key] = share(runs, (seen) => seen.has(out.partner));
    }
    if (anyOut) anyOut[key] = share(runs, (seen) => live.some((slug) => seen.has(slug)));
    for (const goal of goals) goal.chance[key] = share(runs, (seen) => bothTakeable(seen, ...goal.augments));
  }
  return { ok: true, rounds, outs, anyOut, goals };
}

/**
 * One card on the open pick screen: what taking it does for the pair list.
 * `completes`: held cards it makes a pair with right away. `partners`: its
 * list partners that can still come up later (not held, not shown, in the
 * champion's cards). `later`: the chance at least one of them is shown in the
 * rounds after this one, null when there are no rounds or no partners left.
 */
export interface PickCard {
  slug: string;
  completes: string[];
  partners: string[];
  later: TwoWays | null;
}

/** Rerolling one card on this screen: the replacement's chance to be useful. */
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
  /** The cards on the open screen. */
  shown: readonly string[];
  /** Every card shown this game, the open screen's included or not. */
  dead: ReadonlySet<string>;
  taken: readonly string[];
  pairs: readonly AugmentPair[];
  trials?: number;
  seed?: number;
}

/**
 * The open screen, card by card (the "reroll combo" view): which card starts
 * or completes a pair, how likely its partner still comes later, and what one
 * reroll can bring. The cards on screen are dead for the rounds after this one
 * (cards never return), and a reroll draws from this round without the cards
 * on screen, of the rarity a reroll brings (offerOdds.ts rerollShare).
 */
export function pickCombos(input: PickCombosInput): PickCombos {
  const { offer, round, shown, taken, pairs } = input;
  if (round === null || round < 1 || round > REGULAR_ROUNDS) return { ok: false, reason: "round-unknown" };
  const rarity = screenRarity(offer, shown);
  if (!rarity) return { ok: false, reason: "rarity-unknown" };
  const dead = new Set([...input.dead, ...shown]);
  const held = new Set(taken);
  const partnersOf = (slug: string) =>
    pairs
      .filter((pair) => pair.augments.includes(slug))
      .map((pair) => (pair.augments[0] === slug ? pair.augments[1] : pair.augments[0]));

  const later: number[] = [];
  for (let next = round + 1; next <= REGULAR_ROUNDS; next++) later.push(next);
  const cards: PickCard[] = shown.map((slug) => {
    const all = [...new Set(partnersOf(slug))];
    return {
      slug,
      completes: all.filter((partner) => held.has(partner)),
      partners: all.filter((partner) => !held.has(partner) && !dead.has(partner) && offer.cards[partner]),
      later: null,
    };
  });

  const tracked = new Set(cards.flatMap((card) => card.partners));
  if (later.length && tracked.size) {
    const game: GameOffer = { regular: [], extras: 0, nextRound: later[0], previous: rarity };
    const sim = { offer, game, dead, taken, pairs, trials: input.trials, seed: input.seed };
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

  // one reroll: a single card by weight, of the rarity a reroll brings, from this round, minus every card seen
  const listedSlugs = new Set(pairs.flatMap((pair) => pair.augments));
  const completing = new Set(taken.flatMap(partnersOf));
  const listed = rerollShare(offer, rarity, round, dead, (slug) => listedSlugs.has(slug));
  const completes = rerollShare(offer, rarity, round, dead, (slug) => completing.has(slug));
  const reroll = listed && completes ? { listed: listed.share, completes: completes.share } : null;
  return { ok: true, round, later, cards, reroll };
}


/**
 * The chance each of `slugs` is shown in the regular rounds after `round`
 * (three cards a round, no rerolls), given the screen of `rarity` on now and
 * every card in `dead` out. Empty after the last round; null when the rarity
 * rule for a later round is unknown.
 */
export function laterChances(
  offer: OfferInputs,
  round: number,
  rarity: OfferRarity,
  dead: ReadonlySet<string>,
  slugs: readonly string[],
  trials?: number,
  seed?: number,
): Map<string, number> | null {
  const rounds: number[] = [];
  for (let next = round + 1; next <= REGULAR_ROUNDS; next++) rounds.push(next);
  if (!rounds.length || !slugs.length) return new Map();
  const game: GameOffer = { regular: [], extras: 0, nextRound: rounds[0], previous: rarity };
  const runs = simulate({ offer, game, dead, taken: [], pairs: [], trials, seed }, rounds, 3, new Set(slugs));
  if (!runs) return null;
  return new Map(slugs.map((slug) => [slug, share(runs, (seen) => seen.has(slug))]));
}

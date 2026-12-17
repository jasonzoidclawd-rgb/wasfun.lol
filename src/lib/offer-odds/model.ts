/**
 * Augment offer odds: the chance a champion is shown each augment in each round,
 * worked out like hand odds in hold'em.
 *
 * - The round's rarity is the "suit": round 1 from the first-round counts, later
 *   rounds from the previous round's rarity (rarity chain counted on overlay screens).
 * - The deck is the champion's augment list of that rarity, limited to the rounds an
 *   augment can appear in, minus dead cards: every card already shown this game
 *   (taken, skipped or rerolled) never comes back.
 * - Three cards are drawn without replacement, each card's chance proportional to its
 *   weight. Rerolling every slot once shows three more cards, each of the rarity a
 *   reroll brings (`rerollRarity`: usually the screen's, sometimes another, counted on
 *   overlay screens).
 *
 * Inputs come from data/internal/augment-offer-model.json (scripts/augment_offer_model.py).
 * The rules above are observed on our overlay screens (our OCR, unverified); the rarity
 * table falls back to ARAMKit's public 16.23 release when ours is missing (load.ts).
 * Every number this module returns is a model output (unverified).
 */

import {
  RARITY_JOINT_V16_23,
  expectedRemainingCount,
  getFutureStagePosterior,
  nextStageRarityPosterior,
  parseRarityJoint,
  probTierAppearsAgain,
  type FutureStageSequence,
  type RarityJointTable,
} from "./rarity-joint";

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

export const RARITIES = ["silver", "gold", "prismatic"] as const;
export type Rarity = (typeof RARITIES)[number];
export type RarityCounts = Partial<Record<Rarity, number>>;

export interface OfferModelInputs {
  patch: string;
  weights: Record<string, number>;
  rarityChain: { first: RarityCounts; next: Record<string, Partial<Record<Rarity, RarityCounts>>> };
  /** Full 81-state 4-stage joint table J[t1][t2][t3][t4]; supersedes 1st-order `rarityChain` when present. */
  rarityJoint?: RarityJointTable;
  /** What rarity a reroll on a screen of each rarity brought, counted; absent on models before 2026-12-12. */
  rerollRarity?: Partial<Record<Rarity, RarityCounts>>;
}

export interface DeckCard {
  slug: string;
  rarity: Rarity;
  /** rounds (1-4) the card can be offered in */
  rounds: number[];
}

/** Seeded generator (mulberry32) so the same inputs give the same table. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function singleStepJointMarginal(joint: RarityJointTable, round: number, previous: Rarity): Record<Rarity, number> {
  const out: Record<Rarity, number> = { silver: 0, gold: 0, prismatic: 0 };
  let total = 0;
  for (const t1 of RARITIES) {
    for (const t2 of RARITIES) {
      for (const t3 of RARITIES) {
        for (const t4 of RARITIES) {
          const seq = [t1, t2, t3, t4] as const;
          if (seq[round - 2] !== previous) continue;
          const w = joint[t1][t2][t3][t4];
          out[seq[round - 1]] += w;
          total += w;
        }
      }
    }
  }
  return total > 0 ? { silver: out.silver / total, gold: out.gold / total, prismatic: out.prismatic / total } : out;
}

/** Rarity odds (shares of 1) for `round`, given observed history (when `rarityJoint` is present) or previous round's rarity. */
export function rarityOdds(
  model: OfferModelInputs,
  round: number,
  previous?: Rarity,
  history?: readonly Rarity[],
): Record<Rarity, number> {
  if (model.rarityJoint) {
    if (round === 1) return nextStageRarityPosterior([], model.rarityJoint) ?? { silver: 0, gold: 0, prismatic: 0 };
    if (history && history.length === round - 1) {
      return nextStageRarityPosterior(history, model.rarityJoint) ?? { silver: 0, gold: 0, prismatic: 0 };
    }
    if (previous) return singleStepJointMarginal(model.rarityJoint, round, previous);
    return nextStageRarityPosterior([], model.rarityJoint) ?? { silver: 0, gold: 0, prismatic: 0 };
  }
  const counts = round === 1 || !previous ? model.rarityChain.first : model.rarityChain.next[`${round - 1}-${round}`]?.[previous] ?? {};
  const total = RARITIES.reduce((s, r) => s + (counts[r] ?? 0), 0);
  return Object.fromEntries(RARITIES.map((r) => [r, total ? (counts[r] ?? 0) / total : 0])) as Record<Rarity, number>;
}

export function deck(cards: DeckCard[], round: number, rarity: Rarity, dead: ReadonlySet<string>): DeckCard[] {
  return cards.filter((c) => c.rarity === rarity && c.rounds.includes(round) && !dead.has(c.slug));
}

const weightOf = (model: OfferModelInputs, slug: string) => model.weights[slug] ?? 1;

/** Draw `count` distinct cards, each draw weighted by the cards still in the deck. */
export function drawCards(model: OfferModelInputs, cards: DeckCard[], count: number, rand: () => number): string[] {
  const left = cards.map((c) => ({ slug: c.slug, w: weightOf(model, c.slug) }));
  let total = left.reduce((s, c) => s + c.w, 0);
  const out: string[] = [];
  while (out.length < count && left.length > 0) {
    let x = rand() * total;
    let i = 0;
    for (; i < left.length - 1; i++) {
      x -= left[i].w;
      if (x <= 0) break;
    }
    out.push(left[i].slug);
    total -= left[i].w;
    left.splice(i, 1);
  }
  return out;
}

/** The chance a reroll on a screen of `rarity` brings each rarity; the screen's own when the model has no counts. */
export function rerollOdds(model: OfferModelInputs, rarity: Rarity): Record<Rarity, number> {
  const counts = model.rerollRarity?.[rarity];
  const total = counts ? RARITIES.reduce((s, r) => s + (counts[r] ?? 0), 0) : 0;
  return Object.fromEntries(RARITIES.map((r) => [r, total ? (counts?.[r] ?? 0) / total : r === rarity ? 1 : 0])) as Record<
    Rarity,
    number
  >;
}

function pick(odds: Record<Rarity, number>, rand: () => number): Rarity {
  let x = rand();
  for (const r of RARITIES) {
    x -= odds[r];
    if (x <= 0 && odds[r] > 0) return r;
  }
  return [...RARITIES].reverse().find((r) => odds[r] > 0) ?? RARITIES[0];
}

/** Three cards of `rarity`, then every slot rerolled once: each reroll one card of the rarity a reroll brings. */
export function sixCards(
  model: OfferModelInputs,
  cards: DeckCard[],
  round: number,
  rarity: Rarity,
  dead: ReadonlySet<string>,
  rand: () => number,
): string[] {
  const shown = drawCards(model, deck(cards, round, rarity, dead), 3, rand);
  for (let slot = 0; slot < 3; slot++) {
    const gone = new Set([...dead, ...shown]);
    shown.push(...drawCards(model, deck(cards, round, pick(rerollOdds(model, rarity), rand), gone), 1, rand));
  }
  return shown;
}

/** Exact chance each card is among the first three weighted draws (no rerolls). */
export function firstScreenOdds(model: OfferModelInputs, cards: DeckCard[]): Map<string, number> {
  const w = cards.map((c) => weightOf(model, c.slug));
  const total = w.reduce((s, x) => s + x, 0);
  const n = cards.length;
  const p = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const pi = w[i] / total;
    p[i] += pi;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const pj = pi * (w[j] / (total - w[i]));
      p[j] += pj;
      for (let k = 0; k < n; k++) {
        if (k === i || k === j) continue;
        p[k] += pj * (w[k] / (total - w[i] - w[j]));
      }
    }
  }
  return new Map(cards.map((c, i) => [c.slug, Math.min(1, p[i])]));
}

export interface ScreenOdds {
  /** chance among the first three cards */
  three: number;
  /** chance among the six cards seen when every slot is rerolled once */
  six: number;
}

/**
 * Odds for the next round: which rarity it rolls (from the current round's rarity) and
 * which cards it shows, given the dead cards so far.
 */
export function nextRoundOdds(args: {
  model: OfferModelInputs;
  cards: DeckCard[];
  round: number;
  previous?: Rarity;
  dead: ReadonlySet<string>;
  trials?: number;
  seed?: number;
}): { rarity: Record<Rarity, number>; cards: Map<string, ScreenOdds> } {
  const { model, cards, round, previous, dead, trials = 20000, seed = 1 } = args;
  const rarity = rarityOdds(model, round, previous);
  const out = new Map<string, ScreenOdds>(cards.map((c) => [c.slug, { three: 0, six: 0 }]));
  for (const r of RARITIES) {
    const d = deck(cards, round, r, dead);
    if (!rarity[r] || d.length === 0) continue;
    for (const [slug, p] of firstScreenOdds(model, d)) out.get(slug)!.three += rarity[r] * p;
    const rand = rng(seed + RARITIES.indexOf(r));
    const hits = new Map<string, number>();
    for (let t = 0; t < trials; t++) {
      for (const s of sixCards(model, cards, round, r, dead, rand)) hits.set(s, (hits.get(s) ?? 0) + 1);
    }
    for (const [slug, h] of hits) out.get(slug)!.six += (rarity[r] * h) / trials;
  }
  return { rarity, cards: out };
}

export interface GameOddsRow {
  slug: string;
  rarity: Rarity;
  /** per round 1-4: chance shown, conditional on the round happening */
  rounds: ScreenOdds[];
  /** chance shown at least once over four rounds */
  game: ScreenOdds;
}

/**
 * Simulate whole games from the start: four rounds, the rarity chain, dead cards. The
 * "three" columns assume no rerolls (three dead cards a round); the "six" columns
 * assume every slot is rerolled once (six dead cards a round, the rerolls of the
 * rarity a reroll brings).
 */
export function gameOdds(args: { model: OfferModelInputs; cards: DeckCard[]; games?: number; seed?: number }): GameOddsRow[] {
  const { model, cards, games = 10000, seed = 7 } = args;
  const rand = rng(seed);
  const idx = new Map(cards.map((c, i) => [c.slug, i]));
  const round3 = cards.map(() => [0, 0, 0, 0]);
  const round6 = cards.map(() => [0, 0, 0, 0]);
  const game3 = new Array<number>(cards.length).fill(0);
  const game6 = new Array<number>(cards.length).fill(0);
  const drawRarity = (odds: Record<Rarity, number>): Rarity => {
    let x = rand();
    for (const r of RARITIES) {
      x -= odds[r];
      if (x <= 0) return r;
    }
    return "prismatic";
  };
  for (let g = 0; g < games; g++) {
    for (const [six, perRound, perGame] of [[false, round3, game3], [true, round6, game6]] as const) {
      const dead = new Set<string>();
      const history: Rarity[] = [];
      for (let round = 1; round <= 4; round++) {
        const r = drawRarity(rarityOdds(model, round, history.at(-1), history));
        history.push(r);
        const shown = six ? sixCards(model, cards, round, r, dead, rand) : drawCards(model, deck(cards, round, r, dead), 3, rand);
        for (const s of shown) {
          perRound[idx.get(s)!][round - 1] += 1;
          dead.add(s);
        }
      }
      for (const s of dead) perGame[idx.get(s)!] += 1;
    }
  }
  return cards.map((c, i) => ({
    slug: c.slug,
    rarity: c.rarity,
    rounds: [0, 1, 2, 3].map((k) => ({ three: round3[i][k] / games, six: round6[i][k] / games })),
    game: { three: game3[i] / games, six: game6[i] / games },
  }));
}

// The owner's reroll verdict in expected win rate (owner decision 2026-12-12,
// card "做完整期望勝率判定"; owner preview only, like the rest of the offer
// odds). Every number here is a model output (unverified).
//
// - A card's value is the champion's win rate with it at this pick, shrunk
//   toward the champion's level by empirical Bayes: thin rows count less. The
//   prior's strength `m` (in games) comes from the champion's own rows by the
//   method of moments (spread of the rates minus what sampling alone gives),
//   never a chosen constant. A card that completes a listed pair with a taken
//   augment is worth the pair's rate instead when that is higher, shrunk the
//   same way toward the two cards' added lifts.
// - One reroll draws one card (offerOdds.ts rerollShare: the rarity a reroll
//   brings, this round, nothing shown before or on screen). Its upside is the
//   expected gain over the best card on screen; its cost is the chance it
//   reveals, and so burns, a listed partner of that best card which would
//   otherwise still come in a later round, times what that pair adds. In the
//   last round nothing can be burned.
// - Cards in the deck without a rate are left out and their share reported:
//   a gap, never a filled-in value.

import { laterChances } from "./comboOdds";
import {
  OFFER_RARITIES,
  REGULAR_ROUNDS,
  offerDeck,
  rerollRarityOdds,
  screenRarity,
  type OfferInputs,
  type OfferValues,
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

/** A card's value at `round`: its shrunk rate at that pick when measured there, else over all picks. */
export function cardValue(values: OfferValues, fit: Shrinkage, slug: string, round: number): number | null {
  const row = values.cards[slug];
  if (!row) return null;
  const all = shrink(row.wr, row.games, fit.base, fit.m);
  const pick = row.picks?.[String(round)];
  return pick ? shrink(pick.wr, pick.games, all, fit.m) : all;
}

/** A listed pair's value, shrunk toward the two cards' added lifts; null when unlisted or not measurable. */
export function pairValue(values: OfferValues, fit: Shrinkage, a: string, b: string): number | null {
  if (fit.mPair === null) return null;
  const pair = values.pairs.find((row) => row.augments.includes(a) && row.augments.includes(b) && a !== b);
  const va = values.cards[a] && shrink(values.cards[a].wr, values.cards[a].games, fit.base, fit.m);
  const vb = values.cards[b] && shrink(values.cards[b].wr, values.cards[b].games, fit.base, fit.m);
  if (!pair || va === undefined || vb === undefined) return null;
  return shrink(pair.wr, pair.games, va + vb - fit.base, fit.mPair);
}

export interface RerollTarget {
  slug: string;
  value: number;
  chance: number;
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
      /** Chance the next reroll brings a card worth more than the best; over every reroll left. */
      next: number;
      total: number | null;
      /** Slots other than the best one not rerolled yet. */
      slotsLeft: number;
      targets: RerollTarget[];
      /** Share of the reroll deck's weight with no rate: left out. */
      unvalued: number;
      fit: Shrinkage;
    }
  | { ok: false; reason: "no-values" | "round-unknown" | "rarity-unknown" | "shown-unvalued" | "deck-empty" | "rule-unknown" };

export interface RerollVerdictInput {
  offer: OfferInputs;
  round: number | null;
  shown: readonly string[];
  /** Per shown slot: whether it was already rerolled (one reroll per offering). */
  rerolled: readonly boolean[];
  dead: ReadonlySet<string>;
  taken: readonly string[];
  trials?: number;
  seed?: number;
}

/** Targets listed at most. */
export const VERDICT_TARGETS = 3;

interface Draw {
  slug: string;
  p: number;
  value: number;
}

/** One reroll's cards with their chances (valued ones only, renormalized) and the unvalued share. */
function rerollDraws(
  input: RerollVerdictInput,
  round: number,
  rarity: (typeof OFFER_RARITIES)[number],
  gone: ReadonlySet<string>,
  valueOf: (slug: string) => number | null,
): { draws: Draw[]; unvalued: number } | null {
  const odds = rerollRarityOdds(input.offer, rarity);
  const raw: Array<Draw | { slug: string; p: number; value: null }> = [];
  let mass = 0;
  for (const r of OFFER_RARITIES) {
    if (!odds[r]) continue;
    const deck = offerDeck(input.offer, r, round, gone);
    const total = deck.reduce((sum, card) => sum + card.weight, 0);
    if (!total) continue;
    mass += odds[r];
    for (const card of deck) raw.push({ slug: card.slug, p: (odds[r] * card.weight) / total, value: valueOf(card.slug) });
  }
  if (!mass) return null;
  const valued = raw.filter((draw): draw is Draw => draw.value !== null);
  const valuedMass = valued.reduce((sum, draw) => sum + draw.p, 0);
  if (!valuedMass) return null;
  return {
    draws: valued.map((draw) => ({ ...draw, p: draw.p / valuedMass })),
    unvalued: 1 - valuedMass / mass,
  };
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

  // A card is worth its own rate, or a listed pair's with a taken augment when that is more.
  const valueOf = (slug: string): number | null => {
    const own = cardValue(values, fit, slug, round);
    if (own === null) return null;
    const pairs = taken.map((held) => pairValue(values, fit, slug, held)).filter((v): v is number => v !== null);
    return Math.max(own, ...pairs);
  };
  const shownValues = shown.map(valueOf);
  if (shownValues.some((value) => value === null)) return { ok: false, reason: "shown-unvalued" };
  const best = shownValues.indexOf(Math.max(...(shownValues as number[])));
  const bestValue = shownValues[best] as number;
  const bestSlug = shown[best];

  const gone = new Set([...input.dead, ...shown]);
  const found = rerollDraws(input, round, rarity, gone, valueOf);
  if (!found) return { ok: false, reason: "deck-empty" };
  const { draws, unvalued } = found;
  const hits = draws.filter((draw) => draw.value > bestValue);
  const upside = hits.reduce((sum, draw) => sum + draw.p * (draw.value - bestValue), 0);
  const next = hits.reduce((sum, draw) => sum + draw.p, 0);

  // Burn: a listed partner of the best card, revealed now (and so dead), that a later round could still bring.
  const own = cardValue(values, fit, bestSlug, round) as number;
  const partners = values.pairs
    .filter((pair) => pair.augments.includes(bestSlug))
    .map((pair) => (pair.augments[0] === bestSlug ? pair.augments[1] : pair.augments[0]))
    .filter((slug) => !gone.has(slug) && !taken.includes(slug));
  const lift = new Map(
    partners.flatMap((slug) => {
      const pair = pairValue(values, fit, bestSlug, slug);
      return pair !== null && pair > own ? [[slug, pair - own] as const] : [];
    }),
  );
  let burn = 0;
  if (lift.size) {
    const later = laterChances(offer, round, rarity, gone, [...lift.keys()], input.trials, input.seed);
    if (!later) return { ok: false, reason: "rule-unknown" };
    for (const draw of draws) burn += draw.p * (later.get(draw.slug) ?? 0) * (lift.get(draw.slug) ?? 0);
  }

  // Every reroll left, one after another without replacement: the chance at least one beats the best.
  const slotsLeft = shown.filter((_, slot) => slot !== best && !input.rerolled[slot]).length;
  let total: number | null = null;
  if (slotsLeft === 1) total = next;
  else if (slotsLeft >= 2) {
    let missBoth = 0;
    for (const draw of draws) {
      if (draw.value > bestValue) continue;
      const after = rerollDraws(input, round, rarity, new Set([...gone, draw.slug]), valueOf);
      const hitAfter = after ? after.draws.filter((d) => d.value > bestValue).reduce((sum, d) => sum + d.p, 0) : 0;
      missBoth += draw.p * (1 - hitAfter);
    }
    total = 1 - missBoth;
  }

  const targets = hits
    .map((draw) => ({ slug: draw.slug, value: draw.value, chance: draw.p, gain: draw.p * (draw.value - bestValue) }))
    .sort((a, b) => b.gain - a.gain)
    .slice(0, VERDICT_TARGETS)
    .map(({ slug, value, chance }) => ({ slug, value, chance }));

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
    targets,
    unvalued,
    fit,
  };
}

// Augment offer odds in game, like outs in hold'em (owner test, decision
// 2026-12-09: only the owner sees it until he says it is ready).
//
// - The screen's rarity is the "suit": the first regular screen from the
//   first-round counts, later ones from the rarity of the regular screen
//   before (counted on overlay screens, scripts/augment_offer_model.py).
// - The deck is the champion's augment list of that rarity, limited to the
//   rounds a card can appear in, minus dead cards: every card already shown
//   this game (taken, skipped or rerolled away) never comes back.
// - Three cards are drawn without replacement, each in proportion to its
//   fitted weight; a reroll draws one card less the cards on screen, usually
//   of the screen's rarity but sometimes another (`rerollRarity`, counted on
//   overlay screens: a Golden or Hacked Reroll goes one tier up, and
//   downgrades are seen too, cause unknown).
//
// Inputs arrive as `offer` in /api/overlay/champion-rates
// (src/lib/offer-odds/overlay.ts). Every number here is a model output
// (unverified); the site's src/lib/offer-odds/model.ts computes the same
// three-card chance, and src/lib/__tests__/offer-odds-overlay-parity.test.ts
// holds the two together.

export const OFFER_RARITIES = ["silver", "gold", "prismatic"] as const;
export type OfferRarity = (typeof OFFER_RARITIES)[number];
type RarityCounts = Partial<Record<OfferRarity, number>>;

export interface OfferCard {
  rarity: OfferRarity;
  weight: number;
  /** Regular rounds (1-4) the card can appear in; absent = all four. */
  rounds?: number[];
}

export interface OfferInputs {
  /** The patch the weights were fitted on. */
  patch: string;
  rarityChain: { first: RarityCounts; next: Record<string, Partial<Record<OfferRarity, RarityCounts>>> };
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
      const { rarity, weight, rounds } = raw as Record<string, unknown>;
      if (!isRarity(rarity) || typeof weight !== "number" || !(weight > 0) || !Number.isFinite(weight)) continue;
      const keptRounds = Array.isArray(rounds)
        ? rounds.filter((round): round is number => Number.isInteger(round) && round >= 1 && round <= REGULAR_ROUNDS)
        : undefined;
      cards[slug] = { rarity, weight, ...(keptRounds ? { rounds: keptRounds } : {}) };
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
  const values = parseValues(record.values);
  return {
    patch: record.patch,
    rarityChain: { first, next },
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

/**
 * The chance of each rarity on regular screen `round` (1-4), given the rarity
 * of the regular screen before. Null when the rule needs the screen before and
 * it is unknown, or when the counts are empty: a gap, never a guess.
 */
export function screenRarityOdds(
  offer: OfferInputs,
  round: number,
  previous: OfferRarity | null,
): Record<OfferRarity, number> | null {
  if (round < 1 || round > REGULAR_ROUNDS) return null;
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
): NextScreenOdds | null {
  const rarity = screenRarityOdds(offer, round, previous);
  if (!rarity) return null;
  const chance = new Map<string, number>();
  for (const suit of OFFER_RARITIES) {
    if (!rarity[suit]) continue;
    for (const [slug, p] of chanceInThree(offerDeck(offer, suit, round, dead))) {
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
 * cards: a reroll draws one card allowed in this round, not on screen and not
 * shown before, of the rarity a reroll brings (`rerollShare`). Only graded candidates count, as
 * there. Null in the same cases as there, and on an extra screen (round > 4),
 * whose deck rule is unknown.
 */
export function weightedReroll(
  offer: OfferInputs,
  round: number,
  cards: readonly string[],
  cardTiers: ReadonlyArray<number | null>,
  tiers: Readonly<Record<string, number>>,
  dead: ReadonlySet<string>,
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
  const out = new Set([...cards, ...dead]);
  const found = rerollShare(
    offer,
    rarity,
    round,
    out,
    (slug) => tiers[slug] < bestTier,
    (slug) => tiers[slug] !== undefined,
  );
  if (!found) return null;
  const deadInDeck = [...dead].filter((slug) => !cards.includes(slug) && offer.cards[slug]?.rarity === rarity).length;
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

/**
 * What the overlay has seen of this game's augment screens: every card read
 * (rerolls included), the regular round each screen was (null for an extra
 * pick), and whether the overlay first saw the game late (earlier screens may
 * be missing, so the odds are incomplete).
 */
export interface OfferMemory {
  game: string | null;
  late: boolean;
  dead: ReadonlySet<string>;
  /** Screen number (1-6) to the slugs read on it, any reroll included. */
  screens: Readonly<Record<number, readonly string[]>>;
  /** Screen number to its regular round (1-4), null for an extra pick. */
  rounds: Readonly<Record<number, number | null>>;
}

export const NO_OFFER_MEMORY: OfferMemory = { game: null, late: false, dead: new Set(), screens: {}, rounds: {} };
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
  const known = memory.screens[look.screen] ?? [];
  const fresh = look.slugs.filter((slug) => !known.includes(slug));
  const roundChanged = memory.rounds[look.screen] !== look.round;
  if (!fresh.length && !roundChanged) return memory;
  return {
    ...memory,
    dead: fresh.length ? new Set([...memory.dead, ...fresh]) : memory.dead,
    screens: fresh.length ? { ...memory.screens, [look.screen]: [...known, ...fresh] } : memory.screens,
    rounds: roundChanged ? { ...memory.rounds, [look.screen]: look.round } : memory.rounds,
  };
}

export interface GameOffer {
  /** Regular screens seen, by round, with their rarity. */
  regular: Array<{ round: number; rarity: OfferRarity | null }>;
  /** Extra picks seen. */
  extras: number;
  /** The next regular round, or null when it cannot be told (overlay started late and saw no screen yet) or all four are done. */
  nextRound: number | null;
  /** The rarity of the regular round before `nextRound`, when it was seen. */
  previous: OfferRarity | null;
}

export function gameOffer(offer: OfferInputs, memory: OfferMemory): GameOffer {
  const regular = Object.entries(memory.rounds)
    .filter((entry): entry is [string, number] => entry[1] !== null)
    .map(([screen, round]) => ({ round, rarity: screenRarity(offer, memory.screens[Number(screen)] ?? []) }))
    .sort((a, b) => a.round - b.round);
  const extras = Object.values(memory.rounds).filter((round) => round === null).length;
  const last = regular.at(-1)?.round ?? 0;
  const nextRound = last >= REGULAR_ROUNDS || (last === 0 && memory.late) ? null : last + 1;
  const previous = nextRound === null ? null : (regular.find((screen) => screen.round === nextRound - 1)?.rarity ?? null);
  return { regular, extras, nextRound, previous };
}

// Augment pairs: the champion's best two-augment combinations as the champion
// page's "best augment pairs" block shows them (/api/overlay/champion-rates
// `pairs`, src/lib/api/champion-rates.ts on the site). Pure rules; the overlay
// and the champion select panel draw them.

/**
 * One pair. `vs`: its win rate minus the games-weighted win rate of every
 * listed pair of the champion. A pair only counts games long enough for both
 * picks, so its `wr` runs far above a single card's and is never compared
 * with one; `vs` is what a badge shows.
 */
export interface AugmentPair {
  augments: [string, string];
  wr: number;
  vs: number | null;
  mostPlayed: boolean;
}

const isRate = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
const isPoints = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 100;

/** The well-formed pairs of an answer, in the site's order (best first); empty when it sends none. */
export function parsePairs(value: unknown): AugmentPair[] {
  if (!Array.isArray(value)) return [];
  const pairs: AugmentPair[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const { augments, wr, vs, mostPlayed } = entry as Record<string, unknown>;
    if (!Array.isArray(augments) || augments.length !== 2) continue;
    const [a, b] = augments;
    if (typeof a !== "string" || typeof b !== "string" || !a || !b || a === b) continue;
    if (!isRate(wr)) continue;
    pairs.push({ augments: [a, b], wr, vs: isPoints(vs) ? vs : null, mostPlayed: mostPlayed === true });
  }
  return pairs;
}

/** The champion select panel's list: the first `count` pairs, best first. */
export function topPairs(pairs: readonly AugmentPair[], count = 3): AugmentPair[] {
  return pairs.slice(0, count);
}

/** A card's best pair with an augment from an earlier screen: the partner and the pair. */
export interface CardCombo {
  partner: string;
  pair: AugmentPair;
}

/**
 * For a card on screen, the pair it makes with one of `earlier` (the cards the
 * player was offered on earlier screens this game, one of which per screen
 * they took), the one with the highest `vs` when several match. The overlay
 * cannot tell which card was taken, so the badge names the partner and the
 * player knows whether they hold it. Null when the card pairs with none.
 */
export function comboFor(
  slug: string,
  earlier: ReadonlySet<string>,
  pairs: readonly AugmentPair[],
): CardCombo | null {
  let best: CardCombo | null = null;
  for (const pair of pairs) {
    const [a, b] = pair.augments;
    const partner = a === slug ? b : b === slug ? a : null;
    if (partner === null || partner === slug || !earlier.has(partner)) continue;
    if (!best || (pair.vs ?? -Infinity) > (best.pair.vs ?? -Infinity)) best = { partner, pair };
  }
  return best;
}

/** The cards of each augment screen this game: screen number → card slot → slug. */
export interface SeenScreens {
  game: string | null;
  screens: Record<number, Record<number, string>>;
}

export const NO_SCREENS: SeenScreens = { game: null, screens: {} };

/**
 * One look at the screen. A slot keeps the last card read in it, so a reroll
 * replaces the card it rolled away (which was not taken) and a slot a tooltip
 * hides for a moment keeps its card. A new game starts empty. Returns
 * `previous` itself when nothing changed.
 */
export function recordScreen(
  previous: SeenScreens,
  game: string | null,
  screen: number | null,
  cards: ReadonlyArray<{ regionIndex: number; slug: string }>,
): SeenScreens {
  const base = game === previous.game ? previous : { game, screens: {} };
  if (game === null || screen === null || cards.length === 0) return base;
  const slots = base.screens[screen] ?? {};
  if (cards.every((card) => slots[card.regionIndex] === card.slug)) return base;
  const next = { ...slots };
  for (const card of cards) next[card.regionIndex] = card.slug;
  return { game, screens: { ...base.screens, [screen]: next } };
}

/** Every card offered on a screen before `screen` this game. */
export function earlierCards(seen: SeenScreens, screen: number | null): Set<string> {
  const out = new Set<string>();
  if (screen === null) return out;
  for (const [number, slots] of Object.entries(seen.screens)) {
    if (Number(number) < screen) for (const slug of Object.values(slots)) out.add(slug);
  }
  return out;
}

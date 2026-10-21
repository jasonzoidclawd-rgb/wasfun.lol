// Pure rules for when a pick screen is up and when an offer counts as really
// on screen. No I/O here; the scan loop in useAugmentScan feeds it.

/**
 * Whether a pick screen is up. The blue button under the cards opens it; the
 * screen counts as closed once the button and every card of the offer have
 * been gone for PICK_GONE_FRAMES passes. A tooltip can cover the button while
 * the cards are still there, so cards still being read keep it open.
 */
export interface PickScreen {
  open: boolean;
  /** Passes in a row with neither the button nor a card. */
  gone: number;
}

export const CLOSED_PICK: PickScreen = { open: false, gone: 0 };
export const PICK_GONE_FRAMES = 2;

export function trackPickScreen(
  previous: PickScreen,
  button: boolean,
  cardsOnScreen: boolean,
): PickScreen {
  if (button) return { open: true, gone: 0 };
  if (!previous.open) return previous;
  if (cardsOnScreen) return { open: true, gone: 0 };
  const gone = previous.gone + 1;
  return gone >= PICK_GONE_FRAMES ? CLOSED_PICK : { open: true, gone };
}

/**
 * Reads needed before an offer is shown. Three different augment names in the
 * three slots of an open pick are not noise, so one read shows them; an offer
 * with a card that matched nothing waits for a second read.
 */
export const CONFIRM_FRAMES = 1;
export const PARTIAL_CONFIRM_FRAMES = 2;
/** Frames in a row without it before it is taken down. */
export const CLEAR_FRAMES = 3;

export interface OfferTracker {
  /** Identity of the offer being tracked (its three cards, by slot). */
  key: string | null;
  /** The augment slug in each card slot; null for a card not in the catalog. */
  slots: Array<string | null>;
  hits: number;
  misses: number;
}

export const EMPTY_TRACKER: OfferTracker = { key: null, slots: [], hits: 0, misses: 0 };

type ReadCard = { augment: { slug: string }; regionIndex: number };

/**
 * Card slots where the OCR read a name (two characters or more) that matched
 * no augment.
 */
export function unmatchedRegions(
  read: ReadonlyArray<{ text: string; region_index: number }>,
  matched: ReadonlyArray<ReadCard>,
): number[] {
  const regions = new Set<number>();
  for (const entry of read) {
    if (entry.region_index < 0 || entry.region_index > 2) continue;
    if (entry.text.replace(/\s/g, "").length < 2) continue;
    if (matched.some((card) => card.regionIndex === entry.region_index)) continue;
    regions.add(entry.region_index);
  }
  return [...regions].sort();
}

/**
 * The three augment slugs by card slot, or null unless three distinct cards
 * fill slots 0, 1 and 2. Anything less is not an offer, so a stray OCR match
 * cannot raise one.
 */
export function offerSlots(cards: ReadonlyArray<ReadCard>): string[] | null {
  if (cards.length !== 3) return null;
  const slots: string[] = [];
  for (const card of cards) {
    if (card.regionIndex < 0 || card.regionIndex > 2 || slots[card.regionIndex]) return null;
    slots[card.regionIndex] = card.augment.slug;
  }
  if (slots.length !== 3 || new Set(slots).size !== 3) return null;
  return slots;
}

/**
 * Two known cards plus one whose name was read but matches no augment (new
 * this patch, not in the catalog yet): the slugs by slot with null for that
 * card, or null. The unknown card must have been read, so a card that is
 * merely unreadable for a moment does not count.
 */
export function partialOfferSlots(
  cards: ReadonlyArray<ReadCard>,
  unknownRegions: ReadonlyArray<number>,
): Array<string | null> | null {
  if (cards.length !== 2 || unknownRegions.length !== 1) return null;
  const slots: Array<string | null> = [null, null, null];
  for (const card of cards) {
    if (card.regionIndex < 0 || card.regionIndex > 2 || slots[card.regionIndex]) return null;
    slots[card.regionIndex] = card.augment.slug;
  }
  const unknown = unknownRegions[0];
  if (slots[unknown] !== null || slots[0] === slots[1] || slots[1] === slots[2] || slots[0] === slots[2]) {
    return null;
  }
  return slots;
}

export const offerKey = (slots: ReadonlyArray<string | null>) => slots.map((slug) => slug ?? "?").join("|");

/** A partial read that agrees with the tracked offer: some cards hidden or unreadable. */
function supportsOffer(tracker: OfferTracker, cards: ReadonlyArray<ReadCard>): boolean {
  return (
    tracker.key !== null &&
    cards.length >= 2 &&
    cards.every((card) => tracker.slots[card.regionIndex] === card.augment.slug)
  );
}

/** `unknownRegions`: card slots whose name was read but matched no augment. */
export function trackOffer(
  previous: OfferTracker,
  cards: ReadonlyArray<ReadCard>,
  unknownRegions: ReadonlyArray<number> = [],
): OfferTracker {
  const seen = (slots: Array<string | null>): OfferTracker => {
    const key = offerKey(slots);
    return key === previous.key
      ? { ...previous, hits: previous.hits + 1, misses: 0 }
      : { key, slots, hits: 1, misses: 0 };
  };
  const slots = offerSlots(cards);
  if (slots) return seen(slots);
  const partial = partialOfferSlots(cards, unknownRegions);
  if (partial && offerKey(partial) === previous.key) return seen(partial);
  // The card under the cursor can be unreadable for a moment; two of the three
  // still agreeing with the offer on screen keeps it up.
  if (supportsOffer(previous, cards)) return { ...previous, misses: 0 };
  if (partial) return seen(partial);

  const misses = previous.misses + 1;
  return misses >= CLEAR_FRAMES ? EMPTY_TRACKER : { ...previous, misses };
}

export function offerConfirmed(tracker: OfferTracker): boolean {
  if (tracker.key === null) return false;
  const needed = tracker.slots.includes(null) ? PARTIAL_CONFIRM_FRAMES : CONFIRM_FRAMES;
  return tracker.hits >= needed;
}

/**
 * Badges must follow the cards within half a second. Looking for the button
 * costs a few milliseconds, so it is checked often; once it is up the cards are
 * read back to back until an offer shows, then often enough to catch a reroll.
 */
export const WATCH_INTERVAL_MS = 150;
export const SETTLE_INTERVAL_MS = 0;
export const OFFER_INTERVAL_MS = 250;
/**
 * Back-to-back reads stop this long after the button with no offer found:
 * ability upgrades and stat anvils have no augment names to find.
 */
export const SETTLE_WINDOW_MS = 1500;
/** After an OCR or capture error: back off instead of failing in a tight loop. */
export const ERROR_INTERVAL_MS = 5000;

/** `openForMs`: how long the pick has been up. */
export function scanDelay(pick: PickScreen, showing: boolean, openForMs: number): number {
  if (!pick.open) return WATCH_INTERVAL_MS;
  return showing || openForMs > SETTLE_WINDOW_MS ? OFFER_INTERVAL_MS : SETTLE_INTERVAL_MS;
}

/**
 * How long badges took to follow the button, at most: from the last look that
 * did not see it (the button came up after that) to the badges showing.
 */
export interface PickLatency {
  badgesMs: number;
  captureMs: number;
  ocrMs: number;
}

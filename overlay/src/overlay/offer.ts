// Pure rules for when a pick screen is up and when an offer counts as really
// on screen. No I/O here; the scan loop in useAugmentScan feeds it.

import type { ScanStages } from "./types";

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
 * A screen that follows the augment screen without the button going away (a
 * stat anvil's three stat shards): three names read, none of them an augment.
 * After OTHER_SCREEN_FRAMES such looks in a row while an offer is shown, the
 * augment screen is over: its badges come down and it counts as picked. A
 * reroll or a tooltip changes one card at a time, so the other two still match.
 *
 * Returns the looks in a row so far; `showing`: an offer is badged.
 */
export const OTHER_SCREEN_FRAMES = 3;

export function trackOtherScreen(
  previous: number,
  showing: boolean,
  matchedCount: number,
  unmatchedRegionCount: number,
  cardCount = 3,
): number {
  if (!showing || matchedCount > 0 || unmatchedRegionCount < cardCount) return 0;
  return previous + 1;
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
 * no augment. `cardCount`: the cards on screen (3, or 4).
 */
export function unmatchedRegions(
  read: ReadonlyArray<{ text: string; region_index: number }>,
  matched: ReadonlyArray<ReadCard>,
  cardCount = 3,
): number[] {
  const regions = new Set<number>();
  for (const entry of read) {
    if (entry.region_index < 0 || entry.region_index >= cardCount) continue;
    if (entry.text.replace(/\s/g, "").length < 2) continue;
    if (matched.some((card) => card.regionIndex === entry.region_index)) continue;
    regions.add(entry.region_index);
  }
  return [...regions].sort();
}

/**
 * The augment slugs by card slot, or null unless `cardCount` (3, or 4 when
 * four are offered) distinct cards fill every slot. Anything less is not an
 * offer, so a stray OCR match cannot raise one.
 */
export function offerSlots(cards: ReadonlyArray<ReadCard>, cardCount = 3): string[] | null {
  if (cards.length !== cardCount) return null;
  const slots: string[] = [];
  for (const card of cards) {
    if (card.regionIndex < 0 || card.regionIndex >= cardCount || slots[card.regionIndex]) return null;
    slots[card.regionIndex] = card.augment.slug;
  }
  if (slots.length !== cardCount || new Set(slots).size !== cardCount) return null;
  return slots;
}

/**
 * All but one of the cards known, plus one whose name was read but matches no
 * augment (new this patch, not in the catalog yet): the slugs by slot with
 * null for that card, or null. The unknown card must have been read, so a card
 * that is merely unreadable for a moment does not count.
 */
export function partialOfferSlots(
  cards: ReadonlyArray<ReadCard>,
  unknownRegions: ReadonlyArray<number>,
  cardCount = 3,
): Array<string | null> | null {
  if (cards.length !== cardCount - 1 || unknownRegions.length !== 1) return null;
  const slots: Array<string | null> = Array.from({ length: cardCount }, () => null);
  for (const card of cards) {
    if (card.regionIndex < 0 || card.regionIndex >= cardCount || slots[card.regionIndex]) return null;
    slots[card.regionIndex] = card.augment.slug;
  }
  const unknown = unknownRegions[0];
  if (slots[unknown] !== null) return null;
  const known = slots.filter((slug): slug is string => slug !== null);
  if (new Set(known).size !== known.length) return null;
  return slots;
}

export const offerKey = (slots: ReadonlyArray<string | null>) => slots.map((slug) => slug ?? "?").join("|");

/** A partial read that agrees with the tracked offer: some cards hidden or unreadable. */
function supportsOffer(tracker: OfferTracker, cards: ReadonlyArray<ReadCard>, cardCount: number): boolean {
  return (
    tracker.key !== null &&
    cards.length >= cardCount - 1 &&
    cards.every((card) => tracker.slots[card.regionIndex] === card.augment.slug)
  );
}

/** `unknownRegions`: card slots whose name was read but matched no augment. */
export function trackOffer(
  previous: OfferTracker,
  cards: ReadonlyArray<ReadCard>,
  unknownRegions: ReadonlyArray<number> = [],
  cardCount = 3,
): OfferTracker {
  const seen = (slots: Array<string | null>): OfferTracker => {
    const key = offerKey(slots);
    return key === previous.key
      ? { ...previous, hits: previous.hits + 1, misses: 0 }
      : { key, slots, hits: 1, misses: 0 };
  };
  const slots = offerSlots(cards, cardCount);
  if (slots) return seen(slots);
  const partial = partialOfferSlots(cards, unknownRegions, cardCount);
  if (partial && offerKey(partial) === previous.key) return seen(partial);
  // The card under the cursor can be unreadable for a moment; all but one of the
  // cards still agreeing with the offer on screen keeps it up.
  if (supportsOffer(previous, cards, cardCount)) return { ...previous, misses: 0 };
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
 * The length of every catalog name of each augment, as the lookup holds them
 * (normalized), so a read can be checked against the name it matched.
 */
export function nameLengthsBySlug(
  lookup: ReadonlyMap<string, { slug: string }>,
): Map<string, number[]> {
  const lengths = new Map<string, number[]>();
  for (const [name, augment] of lookup) {
    const list = lengths.get(augment.slug) ?? [];
    list.push(name.length);
    lengths.set(augment.slug, list);
  }
  return lengths;
}

/**
 * Whether `normalized` (the read, normalized as the lookup keys are) is the
 * whole name of `slug`, give or take one character. A tooltip over the card
 * adds its own text or cuts the name short, so such a read is longer or
 * shorter than any name and may have matched the wrong augment by a fragment.
 */
export function cleanRead(
  normalized: string,
  slug: string,
  lengths: ReadonlyMap<string, number[]>,
): boolean {
  return (lengths.get(slug) ?? []).some((length) => Math.abs(length - normalized.length) <= 1);
}

/**
 * The cards to badge after a read, by slot (null: no badge there), or null
 * for none. While the pick is up an offer once shown stays: a tooltip over the
 * cards hides names or shows its own, and that is not the cards going away.
 * Only another confirmed offer replaces it (a reroll), and only when every
 * slot that changed was read cleanly, so tooltip text cannot swap a badge. The
 * pick closing takes everything down.
 *
 * `frame`: this read's offer when the tracker confirmed it; `clean`: the slots
 * this read matched cleanly.
 */
export function nextShownSlots(
  pickOpen: boolean,
  shown: ReadonlyArray<string | null> | null,
  frame: ReadonlyArray<string | null> | null,
  clean: ReadonlyArray<number>,
): ReadonlyArray<string | null> | null {
  if (!pickOpen) return null;
  if (!frame) return shown;
  if (!shown) return frame;
  const replaces = frame.every(
    (slug, slot) => slug === shown[slot] || (slug !== null && clean.includes(slot)),
  );
  return replaces ? frame : shown;
}

/**
 * Our own work, from the moment a card's name can be read on screen to its
 * badge being drawn, has this budget (the game's reveal animation is not ours).
 * The backend reuses the read of any name picture it has read before, so a look
 * costs little unless a new name is on screen: it looks for the button every
 * 33 ms (two frames of a 60 Hz game), reads the cards back to back until an
 * offer shows, then keeps looking every 50 ms to catch a reroll or the pick
 * ending.
 */
export const OWN_WORK_BUDGET_MS = 100;
export const WATCH_INTERVAL_MS = 33;
export const SETTLE_INTERVAL_MS = 0;
export const OFFER_INTERVAL_MS = 50;
/**
 * Back-to-back reads stop this long after the button with no offer found:
 * ability upgrades and stat anvils have no augment names to find.
 */
export const SETTLE_WINDOW_MS = 1500;
/** After an OCR or capture error: back off instead of failing in a tight loop. */
export const ERROR_INTERVAL_MS = 5000;

/**
 * `openForMs`: how long the pick has been up. A look that found neither the
 * button nor a card is checked again at once, so the badges go as soon as a
 * second look agrees the pick is over.
 */
export function scanDelay(pick: PickScreen, showing: boolean, openForMs: number): number {
  if (!pick.open) return WATCH_INTERVAL_MS;
  if (pick.gone > 0) return SETTLE_INTERVAL_MS;
  return showing || openForMs > SETTLE_WINDOW_MS ? OFFER_INTERVAL_MS : SETTLE_INTERVAL_MS;
}

/**
 * How long badges took to follow the button, at most: from the last look that
 * did not see it (the button came up after that) to the badges showing, and
 * where that time went.
 */
export interface PickLatency {
  badgesMs: number;
  captureMs: number;
  ocrMs: number;
  /** Of `ocrMs`, the wait for a recognizer to be built. */
  engineMs: number;
  /** Looks made from the button to the badges. */
  looks: number;
  /**
   * From the same start to the start of the first look that read any card
   * text: what comes before it is the game still revealing the cards.
   */
  firstTextMs: number;
  /** The look that decided the offer, from sending the command to the decision. */
  lookMs: number;
  /** Of that look, the backend's share by stage. */
  stages: ScanStages;
  /** Of that look, the time spent crossing between the page and the backend. */
  ipcMs: number;
  /** Of that look, matching the names to augments and deciding the offer. */
  matchMs: number;
  /** When the offer was decided, on the page clock, to time the drawing from. */
  decidedAt: number;
}

/** Our own work for a pick, at most: from the first card text read to the badges drawn. */
export function ownWorkMs(latency: PickLatency, paintMs: number | null): number {
  return latency.badgesMs - latency.firstTextMs + (paintMs ?? 0);
}

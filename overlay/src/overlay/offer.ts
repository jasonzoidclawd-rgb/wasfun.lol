// Pure rules for when to look for the augment cards and when an offer counts
// as really on screen. No I/O here; the scan loop in useAugmentScan feeds it.

import type { AugmentRound } from "../contracts/decision";

/** Player levels at which an augment screen opens (rounds 1 to 4). */
export const AUGMENT_LEVELS = [3, 7, 11, 15] as const;

/** Levels a pick may be pending after its threshold: past that, it was missed. */
const PICK_GRACE_LEVELS = 2;

/**
 * The augment level whose pick may be on screen now, or null. `handled` is the
 * highest level whose offer is already done. A pick is open from reaching its
 * level until it is made, or until the player is two levels past it (the app
 * started late, or the pick was skipped), so the screen is not watched all game.
 */
export function pendingThreshold(level: number, handled: number): number | null {
  for (let index = AUGMENT_LEVELS.length - 1; index >= 0; index--) {
    const threshold = AUGMENT_LEVELS[index];
    if (level >= threshold && threshold > handled) {
      return level < threshold + PICK_GRACE_LEVELS ? threshold : null;
    }
  }
  return null;
}

export function roundForThreshold(threshold: number): AugmentRound {
  const index = AUGMENT_LEVELS.indexOf(threshold as (typeof AUGMENT_LEVELS)[number]);
  return (index < 0 ? 1 : index + 1) as AugmentRound;
}

/** Frames in a row an offer must be seen before it is shown. */
export const CONFIRM_FRAMES = 2;
/** Frames in a row without it before it is taken down. */
export const CLEAR_FRAMES = 3;

export interface OfferTracker {
  /** Identity of the offer being tracked (its three cards, by slot). */
  key: string | null;
  /** The augment slug in each card slot. */
  slots: string[];
  hits: number;
  misses: number;
}

export const EMPTY_TRACKER: OfferTracker = { key: null, slots: [], hits: 0, misses: 0 };

type ReadCard = { augment: { slug: string }; regionIndex: number };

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

/** A partial read that agrees with the tracked offer: some cards hidden or unreadable. */
function supportsOffer(tracker: OfferTracker, cards: ReadonlyArray<ReadCard>): boolean {
  return (
    tracker.key !== null &&
    cards.length >= 2 &&
    cards.every((card) => tracker.slots[card.regionIndex] === card.augment.slug)
  );
}

export function trackOffer(previous: OfferTracker, cards: ReadonlyArray<ReadCard>): OfferTracker {
  const slots = offerSlots(cards);
  if (slots) {
    const key = slots.join("|");
    return key === previous.key
      ? { ...previous, hits: previous.hits + 1, misses: 0 }
      : { key, slots, hits: 1, misses: 0 };
  }
  // The card under the cursor can be unreadable for a moment; two of the three
  // still agreeing with the offer on screen keeps it up.
  if (supportsOffer(previous, cards)) return { ...previous, misses: 0 };

  const misses = previous.misses + 1;
  return misses >= CLEAR_FRAMES ? EMPTY_TRACKER : { ...previous, misses };
}

export function offerConfirmed(tracker: OfferTracker): boolean {
  return tracker.key !== null && tracker.hits >= CONFIRM_FRAMES;
}

/** Look often while an offer may be up, rarely while waiting for one. */
export const WATCH_INTERVAL_MS = 1500;
export const OFFER_INTERVAL_MS = 400;
/** After an OCR or capture error: back off instead of failing in a tight loop. */
export const ERROR_INTERVAL_MS = 5000;

export function scanDelay(tracker: OfferTracker): number {
  return tracker.key !== null ? OFFER_INTERVAL_MS : WATCH_INTERVAL_MS;
}

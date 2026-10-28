import { useState } from "react";

/** The augment badged in one card slot, and the one a reroll replaced there. */
export interface SlotBadge {
  slug: string;
  /** The augment this one replaced in the slot; null when it came with the offer. */
  from: string | null;
  /** When the swap was seen (ms), 0 for none. */
  at: number;
}

/** By card slot (region index). */
export type SlotBadges = ReadonlyMap<number, SlotBadge>;

const NONE: SlotBadges = new Map();

/** How long a swap stays news: the chip's animation runs about this long. */
export const SWAP_SHOWN_MS = 4000;

const sameSlot = (a: SlotBadge | undefined, b: SlotBadge | undefined) =>
  a?.slug === b?.slug && a?.from === b?.from && a?.at === b?.at;

/**
 * The slots after the offer on screen changed. A card that is not the one
 * badged there before is a reroll when another card of the offer stayed; if
 * every card changed it is a new offer (the next pick), which is no swap.
 * Returns `previous` itself when nothing changed.
 */
export function trackSwaps(
  previous: SlotBadges,
  cards: ReadonlyArray<{ regionIndex: number; augment: { slug: string } }>,
  now: number,
): SlotBadges {
  if (cards.length === 0) return previous.size === 0 ? previous : NONE;
  const stayed = cards.some((card) => previous.get(card.regionIndex)?.slug === card.augment.slug);
  const next = new Map<number, SlotBadge>();
  for (const card of cards) {
    const before = previous.get(card.regionIndex);
    const slug = card.augment.slug;
    if (before?.slug === slug) next.set(card.regionIndex, before);
    else next.set(card.regionIndex, { slug, from: before && stayed ? before.slug : null, at: before && stayed ? now : 0 });
  }
  const unchanged =
    next.size === previous.size && [...next].every(([slot, badge]) => sameSlot(badge, previous.get(slot)));
  return unchanged ? previous : next;
}

/** The slot's reroll, while it is still news; null otherwise (also after the window is shown again later). */
export function freshSwap(badge: SlotBadge | undefined, now: number): { from: string } | null {
  return badge?.from && now - badge.at < SWAP_SHOWN_MS ? { from: badge.from } : null;
}

/**
 * Follows the offer on screen slot by slot, so a reroll can be told from a new
 * pick. `cardsAt` is when the cards last changed (the scan stamps it).
 */
export function useCardSwaps(
  cards: ReadonlyArray<{ regionIndex: number; augment: { slug: string } }>,
  cardsAt: number,
): SlotBadges {
  const [slots, setSlots] = useState<SlotBadges>(NONE);
  const next = trackSwaps(slots, cards, cardsAt);
  // Derived from the cards: settle it in this render, not in an effect after a frame of the old state.
  if (next !== slots) setSlots(next);
  return next;
}

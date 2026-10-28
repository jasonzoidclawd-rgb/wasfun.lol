// What the overlay hands the match collector (collector.rs) when the player
// shares games: the id-to-slug lists for the client's match history, and each
// augment screen it read. Pure helpers; Overlay.tsx sends them.

import type { MatchedAugmentCard } from "../augmentSelection";
import type { OverlayData } from "./data";

/** The cards of one pick screen, left to right; null for the one unread card. */
export type CollectorOffer = (string | null)[];

export interface CollectorCatalog {
  /** Riot's champion key (the client's championId) to champion slug. */
  champions: Record<string, string>;
  /** CDragon roster id (the client's playerAugmentN) to augment slug. */
  augments: Record<string, string>;
}

export function collectorCatalog(data: OverlayData): CollectorCatalog {
  const champions: Record<string, string> = {};
  for (const champion of data.champions) {
    if (champion.id && /^\d+$/.test(champion.id)) champions[champion.id] = champion.slug;
  }
  const augments: Record<string, string> = {};
  for (const augment of data.augments) {
    if (typeof augment.rosterId === "number") augments[String(augment.rosterId)] = augment.slug;
  }
  return { champions, augments };
}

/**
 * The offer on screen in card order, once the overlay confirmed it: three
 * cards, or two plus the slot whose name matched no augment. Null otherwise.
 */
export function collectorOffer(
  cards: MatchedAugmentCard[],
  unknownRegion: number | null,
): CollectorOffer | null {
  const slots: CollectorOffer = [null, null, null];
  for (const card of cards) {
    if (card.regionIndex < 0 || card.regionIndex > 2) return null;
    slots[card.regionIndex] = card.augment.slug;
  }
  const unread = slots.filter((slot) => slot === null).length;
  if (unread === 0) return slots;
  if (unread === 1 && unknownRegion !== null && slots[unknownRegion] === null) return slots;
  return null;
}

/** How sure the reading is: the share of the three cards read as known names. */
export function offerConfidence(offer: CollectorOffer): number {
  return offer.filter((slot) => slot !== null).length / 3;
}

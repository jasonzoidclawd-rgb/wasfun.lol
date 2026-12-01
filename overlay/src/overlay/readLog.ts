import type { DetectedAugment } from "./types";

/**
 * One look at an open pick, as the local read log keeps it (offer_reads.rs):
 * every card name as read, the augments matched to it, the offer the tracker
 * holds and the badges on screen. A stale badge or a card that never matched
 * shows up here, which the collector, keeping only confirmed offers, cannot show.
 */
export interface OfferReadEntry {
  cards: number;
  read: Array<[number, string]>;
  matched: Array<[number, string]>;
  tracked: string | null;
  shown: ReadonlyArray<string | null> | null;
}

export function offerReadEntry(
  read: ReadonlyArray<DetectedAugment>,
  matched: ReadonlyArray<{ regionIndex: number; augment: { slug: string } }>,
  cardCount: number,
  tracked: string | null,
  shown: ReadonlyArray<string | null> | null,
): OfferReadEntry {
  return {
    cards: cardCount,
    read: read.map((entry): [number, string] => [entry.region_index, entry.text]).sort(byRegion),
    matched: matched.map((card): [number, string] => [card.regionIndex, card.augment.slug]).sort(byRegion),
    tracked,
    shown,
  };
}

const byRegion = (a: [number, string], b: [number, string]) => a[0] - b[0] || a[1].localeCompare(b[1]);

/** The entry to write, or null when it says nothing the last one did not. */
export function nextReadToLog(entry: OfferReadEntry, lastKey: string | null): { key: string } | null {
  const key = JSON.stringify(entry);
  return key === lastKey ? null : { key };
}

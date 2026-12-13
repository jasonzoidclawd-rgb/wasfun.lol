// What the overlay hands the match collector (collector.rs) when the player
// shares games: the id-to-slug lists for the client's match history, and each
// augment screen it read. Pure helpers; Overlay.tsx sends them.

import type { MatchedAugmentCard } from "../augmentSelection";
import type { InitialOfferEvent, OfferRarity, RerollTransitionEvent } from "../model/offerOdds";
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

/** A grade table's name in the plain characters the collector accepts. */
function plainName(parts: (string | null | undefined)[]): string {
  return parts
    .map((part) => (part ?? "unknown").replace(/[^A-Za-z0-9._+-]/g, "-"))
    .join(":")
    .slice(0, 80);
}

/**
 * Which grade table the badges are using: the site's tiers once fetched
 * (provider, data patch, data date), else the catalog's own (its patch and
 * when the site's pipeline wrote it).
 */
export function tierTableName(
  site: { provider: string | null; patch: string | null; dataDate: string | null; tiers: unknown } | null,
  bundled: { patch: string | null; scrapedAt: string | null } | null | undefined,
): string {
  return site?.tiers
    ? plainName([site.provider ?? "site", site.patch, site.dataDate])
    : plainName(["bundled", bundled?.patch, bundled?.scrapedAt]);
}

/**
 * The grade each card's badge showed, lined up with the offer (null where it
 * showed none, and always on the unread card), with the table's name. This is
 * what lets the site check its own grades against how games went.
 */
export function collectorGrades(
  offer: CollectorOffer,
  tierOf: (slug: string) => string | null,
  tableName: string,
): { shownTiers: (string | null)[]; tierVersion: string } {
  return {
    shownTiers: offer.map((slug) => (slug === null ? null : tierOf(slug))),
    tierVersion: tableName,
  };
}

/**
 * Extracts structured initial-offer + slot-reroll-transition telemetry from a
 * contributor round's chronological screen list (`[...rerolledFrom, offeredAugmentSlugs]`).
 * Initial offer tier is inferred strictly from `screens[0]` (before any reroll).
 */
export function extractRoundTelemetry(
  screen: number,
  round: number | null,
  screens: ReadonlyArray<CollectorOffer>,
  rarityOf: (slug: string) => OfferRarity | null | undefined,
): {
  initialOffer: InitialOfferEvent | null;
  transitions: RerollTransitionEvent[];
} {
  if (!screens.length) return { initialOffer: null, transitions: [] };
  const firstKnown = screens[0].filter((slug): slug is string => slug !== null);
  const counts = new Map<OfferRarity, number>();
  for (const slug of firstKnown) {
    const tier = rarityOf(slug);
    if (tier) counts.set(tier, (counts.get(tier) ?? 0) + 1);
  }
  let stageTier: OfferRarity | null = null;
  for (const [tier, count] of counts) {
    if (stageTier === null || count > (counts.get(stageTier) ?? 0)) stageTier = tier;
  }
  const initialOffer: InitialOfferEvent | null =
    firstKnown.length === 3
      ? { type: "initial-offer", screen, round, cards: firstKnown, stageTier }
      : null;

  const transitions: RerollTransitionEvent[] = [];
  for (let i = 1; i < screens.length; i++) {
    const before = screens[i - 1];
    const after = screens[i];
    if (before.length !== after.length) continue;
    for (let slot = 0; slot < before.length; slot++) {
      const oldCard = before[slot];
      const newCard = after[slot];
      if (oldCard && newCard && oldCard !== newCard) {
        transitions.push({
          type: "reroll-transition",
          screen,
          round,
          slot,
          oldCard,
          newCard,
          fromTier: rarityOf(oldCard) ?? null,
          toTier: rarityOf(newCard) ?? null,
        });
      }
    }
  }
  return { initialOffer, transitions };
}

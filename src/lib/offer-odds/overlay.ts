import type { OfferModelFile } from "./load";
import { RARITY_JOINT_V16_23, parseRarityJoint, type OfferModelInputs, type Rarity, type RarityJointTable } from "./model";

/** Minimum clean 4-round initial-offer games before swapping our own joint table in place of the v16.23 seed. */
export const MIN_INITIAL_OFFER_JOINT_GAMES = 500;

/**
 * What the overlay needs to work out one champion's offer odds in game: the
 * champion's augment list with each card's rarity, fitted weight and the rounds
 * it can appear in (only when not all four), plus the rarity chain. The overlay
 * does the dead-card bookkeeping and the arithmetic (overlay/src/model/offerOdds.ts).
 *
 * Sent in /api/overlay/champion-rates as `offer` only while
 * WASFUN_OFFER_ODDS_OVERLAY=1 (owner test, decision 2026-12-09: owner first,
 * paid members once he says it is ready), and never with augment stats off.
 */
export interface OverlayOffer {
  patch: string;
  rarityChain: OfferModelInputs["rarityChain"];
  rarityJoint?: RarityJointTable;
  rerollRarity?: OfferModelInputs["rerollRarity"];
  cards: Record<string, { rarity: Rarity; weight: number; rounds?: number[] }>;
}

export function overlayOffer(model: OfferModelFile, champion: string): OverlayOffer | null {
  const pool = model.pools[champion];
  if (!pool?.length) return null;
  const limits = model.stageLimits[champion] ?? {};
  const cards: OverlayOffer["cards"] = {};
  for (const index of pool) {
    const slug = model.slugs[index];
    const rarity = model.rarity[slug];
    if (!rarity) continue;
    const rounds = limits[slug];
    cards[slug] = {
      rarity,
      weight: Math.round((model.weights[slug] ?? 1) * 1000) / 1000,
      ...(rounds ? { rounds } : {}),
    };
  }
  const ownJoint =
    model.rarityJoint ??
    (model.rarityJointScreens && model.rarityJointScreens.games >= MIN_INITIAL_OFFER_JOINT_GAMES
      ? parseRarityJoint(model.rarityJointScreens.table)
      : null);
  return {
    patch: model.patch,
    rarityChain: model.rarityChain,
    rarityJoint: ownJoint ?? RARITY_JOINT_V16_23.table,
    ...(model.rerollRarity ? { rerollRarity: model.rerollRarity } : {}),
    cards,
  };
}

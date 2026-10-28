import type { TierLetter } from "./presentation";
import { pickWinRate, type AugmentRate } from "./reroll";

/** Tier letters, best first. */
const TIER_ORDER: ReadonlyArray<TierLetter> = ["S+", "S", "A", "B", "C"];

export type Direction = "up" | "down" | "flat";

/** What a reroll did to a card: the way it moved and, when known, by how many win-rate points. */
export interface SwapChange {
  direction: Direction;
  /**
   * Win-rate points between the replaced card and the new one, to one decimal
   * (signed); null when either rate is unknown, or when the gap disagrees with
   * the direction the tier letters give, so the chip never contradicts itself.
   */
  points: number | null;
}

/** A gap smaller than this reads as none, as the site's change arrows round it. */
export const FLAT_BELOW = 0.1;

/**
 * A move of the champion's win rate or pick rate with an augment since the
 * previous release (points) that is worth reading as a change. Smaller ones
 * are mostly sampling noise: the badge still shows them, in grey.
 */
export const NOTABLE_WR_MOVE = 0.5;
export const NOTABLE_PR_MOVE = 0.1;

const round1 = (value: number) => Math.round(value * 10) / 10 || 0;

/** Up, down or flat for a change in points, rounded the way the site's arrows are. */
export function directionOf(points: number): Direction {
  const rounded = round1(points);
  return Math.abs(rounded) < FLAT_BELOW ? "flat" : rounded > 0 ? "up" : "down";
}

/**
 * The gap between two cards' win rates on the same footing: the pick's own
 * rate when both have one, else the all-picks averages.
 */
function winRateGap(before: AugmentRate, after: AugmentRate, pick: number | null): number {
  const was = pickWinRate(before, pick);
  const now = pickWinRate(after, pick);
  const samePick = was.pick !== null && now.pick !== null;
  return round1((samePick ? now.wr : after.wr) - (samePick ? was.wr : before.wr));
}

/**
 * How the new card compares with the one a reroll replaced. The direction
 * follows the tier letters, the grade the badge leads with; only when the
 * letters tie (or one is missing) does the win rate decide. Null when nothing
 * can be compared.
 */
export function compareSwap(input: {
  before: AugmentRate | null;
  after: AugmentRate | null;
  pick: number | null;
  beforeTier: TierLetter | null;
  afterTier: TierLetter | null;
}): SwapChange | null {
  const { before, after, pick, beforeTier, afterTier } = input;
  const gap = before && after ? winRateGap(before, after, pick) : null;
  const tiersKnown = beforeTier !== null && afterTier !== null;

  let direction: Direction | null = null;
  if (tiersKnown) {
    const better = TIER_ORDER.indexOf(beforeTier) - TIER_ORDER.indexOf(afterTier);
    if (better !== 0) direction = better > 0 ? "up" : "down";
  }
  if (direction === null && gap !== null) {
    direction = directionOf(gap);
  }
  if (direction === null) return tiersKnown ? { direction: "flat", points: null } : null;

  const agrees = gap !== null && directionOf(gap) === direction;
  return { direction, points: agrees ? gap : null };
}

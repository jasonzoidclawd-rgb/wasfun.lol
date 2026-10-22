export interface AugmentRoundInput {
  level: number;
  levels: readonly number[];
  /** Augments the player confirmed, in pick order. */
  pickedAugments: readonly string[];
  /** The confirmed picks that were K/DA extra augments, in pick order. */
  extraPickSlugs: readonly string[];
  /** Cards on the current screen; empty when no screen is open. */
  offeredSlugs: readonly string[];
}

/** The first K/DA extra augment is round 5; a second one is round 6. */
export const EXTRA_AUGMENT_ROUND = 5;
export const MAX_AUGMENT_ROUND = 6;

/**
 * Which augment round the current screen belongs to. Rounds 1-4 follow the
 * level thresholds. The 26.21 K/DA Headliner grants an extra augment as an
 * ordinary 3-card screen for each photocard reward, at no fixed level (PBE:
 * level 6, after one pick; a player has seen six screens in one game), so a
 * fresh screen once every level round is already picked is the next extra
 * round, 5 then 6. Needs confirmed picks; without them the level decides.
 */
export function augmentRoundFor(input: AugmentRoundInput): { round: number; level: number } | null {
  const { level, levels, pickedAugments, extraPickSlugs, offeredSlugs } = input;
  let index = -1;
  for (let i = levels.length - 1; i >= 0; i--) {
    if (level >= levels[i]) {
      index = i;
      break;
    }
  }
  if (index < 0) return null;
  const levelRound = { round: index + 1, level: levels[index] };

  // the screen an extra was just picked from stays that extra's round
  const extraIndex = extraPickSlugs.findIndex((slug) => offeredSlugs.includes(slug));
  if (extraIndex >= 0) return { round: EXTRA_AUGMENT_ROUND + extraIndex, level: levels[index] };
  const regularPicks = pickedAugments.filter((slug) => !extraPickSlugs.includes(slug)).length;
  const nextExtra = EXTRA_AUGMENT_ROUND + extraPickSlugs.length;
  const freshScreen =
    offeredSlugs.length > 0 && !offeredSlugs.some((slug) => pickedAugments.includes(slug));
  if (freshScreen && regularPicks >= index + 1 && nextExtra <= MAX_AUGMENT_ROUND) {
    return { round: nextExtra, level: levels[index] };
  }
  return levelRound;
}

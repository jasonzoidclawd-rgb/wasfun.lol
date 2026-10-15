export interface AugmentRoundInput {
  level: number;
  levels: readonly number[];
  /** Augments the player confirmed, in pick order. */
  pickedAugments: readonly string[];
  /** The confirmed pick that was the K/DA extra augment, once taken. */
  extraPickSlug: string | null;
  /** Cards on the current screen; empty when no screen is open. */
  offeredSlugs: readonly string[];
}

export const EXTRA_AUGMENT_ROUND = 5;

/**
 * Which augment round the current screen belongs to. Rounds 1-4 follow the
 * level thresholds. The 26.21 K/DA Headliner grants one extra augment as an
 * ordinary 3-card screen when the photocard set completes, at no fixed level
 * (PBE: level 6, after one pick), so a fresh screen once every level round
 * is already picked is round 5. Needs confirmed picks; without them the
 * level decides.
 */
export function augmentRoundFor(input: AugmentRoundInput): { round: number; level: number } | null {
  const { level, levels, pickedAugments, extraPickSlug, offeredSlugs } = input;
  let index = -1;
  for (let i = levels.length - 1; i >= 0; i--) {
    if (level >= levels[i]) {
      index = i;
      break;
    }
  }
  if (index < 0) return null;
  const levelRound = { round: index + 1, level: levels[index] };

  if (extraPickSlug !== null) {
    return offeredSlugs.includes(extraPickSlug)
      ? { round: EXTRA_AUGMENT_ROUND, level: levels[index] }
      : levelRound;
  }
  const regularPicks = pickedAugments.length;
  const freshScreen =
    offeredSlugs.length > 0 && !offeredSlugs.some((slug) => pickedAugments.includes(slug));
  if (freshScreen && regularPicks >= index + 1) {
    return { round: EXTRA_AUGMENT_ROUND, level: levels[index] };
  }
  return levelRound;
}

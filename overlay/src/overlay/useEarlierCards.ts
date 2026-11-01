import { useState } from "react";
import type { MatchedAugmentCard } from "../augmentSelection";
import { NO_SCREENS, earlierCards, recordScreen, type SeenScreens } from "../model/combos";

/**
 * The cards offered on earlier augment screens this game, one of which per
 * screen the player took: what a card on screen can make a pair with. Recorded
 * only while a pick is open, so a closing screen's cards never count as the
 * next one's.
 */
export function useEarlierCards(
  game: string | null,
  screen: number | null,
  pickOpen: boolean,
  cards: readonly MatchedAugmentCard[],
): Set<string> {
  const [seen, setSeen] = useState<SeenScreens>(NO_SCREENS);
  // Updated during render (React's pattern for state derived from props), like usePickNumber.
  const next = recordScreen(
    seen,
    game,
    pickOpen ? screen : null,
    cards.map((card) => ({ regionIndex: card.regionIndex, slug: card.augment.slug })),
  );
  if (next !== seen) setSeen(next);
  return earlierCards(next, screen);
}

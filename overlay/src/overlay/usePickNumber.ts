import { useState } from "react";
import { NO_PICKS, pickNumber, trackPicks, type PickCount, type PickOnScreen } from "./pickCount";
import type { LivePlayerData } from "./types";

/** The augment screen on display this game and the pick its win rates are for, or null between games. */
export function usePickNumber(
  game: string | null,
  pickOpen: boolean,
  hasCards: boolean,
  live: LivePlayerData | null,
): PickOnScreen | null {
  const [state, setState] = useState<{ key: string; count: PickCount }>({ key: "", count: NO_PICKS });
  const level = live?.level ?? null;
  // Counted once per change of game or pick screen, during render (React's
  // pattern for state derived from props), not in an effect.
  const key = `${game}|${pickOpen}|${hasCards}`;
  let count = state.count;
  if (key !== state.key) {
    const gameTime = live?.game_time ?? null;
    count = trackPicks(
      count,
      game,
      pickOpen,
      hasCards,
      level === null || gameTime === null ? null : { level, gameTime },
    );
    setState({ key, count });
  }
  return pickNumber(count, level);
}

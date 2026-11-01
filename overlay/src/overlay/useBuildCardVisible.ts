import { useState } from "react";
import { buildCardVisible, buildCardWanted } from "../model/buildCard";
import { useClock } from "./hooks";
import type { LivePlayerData } from "./types";

/**
 * Whether the in-game build card shows: while it is wanted (model/buildCard.ts
 * buildCardWanted) and for a short linger after, so it does not vanish the
 * moment the player respawns or the first minute ends. The clock runs while
 * the game reports the player, so the linger ends on its own tick.
 */
export function useBuildCardVisible(live: LivePlayerData | null): boolean {
  const wanted = buildCardWanted(live);
  const now = useClock(live !== null);
  // The last tick the card was wanted at, kept across renders.
  const [lastWantedAt, setLastWantedAt] = useState(0);
  if (wanted && now !== lastWantedAt) setLastWantedAt(now);
  return buildCardVisible(wanted, lastWantedAt, now);
}

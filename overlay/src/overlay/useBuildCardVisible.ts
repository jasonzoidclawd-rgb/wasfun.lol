import { useEffect, useState } from "react";
import { BUILD_CARD_LINGER_MS, buildCardVisible, buildCardWanted } from "../model/buildCard";
import type { LivePlayerData } from "./types";

/**
 * Whether the in-game build card shows: while it is wanted (model/buildCard.ts
 * buildCardWanted) and for a short linger after, so it does not vanish the
 * moment the player respawns or the first minute ends.
 */
export function useBuildCardVisible(live: LivePlayerData | null): boolean {
  const wanted = buildCardWanted(live);
  const [lastWantedAt, setLastWantedAt] = useState(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (wanted) {
      setLastWantedAt(Date.now());
      return;
    }
    // Not wanted: re-render once the linger is over so the card goes.
    setNow(Date.now());
    const timer = window.setTimeout(() => setNow(Date.now()), BUILD_CARD_LINGER_MS);
    return () => window.clearTimeout(timer);
  }, [wanted]);

  return buildCardVisible(wanted, lastWantedAt, wanted ? lastWantedAt : now);
}

import { useEffect, useState } from "react";
import { BUILD_CARD_LINGER_MS, buildCardWanted, lingersAfter } from "../model/buildCard";
import type { LivePlayerData } from "./types";

/**
 * Whether the in-game build card shows: while it is wanted (model/buildCard.ts
 * buildCardWanted) and for a short linger after, so it does not vanish the
 * moment the player respawns or the first minute ends. Nothing ticks while the
 * card is neither wanted nor lingering: one timer ends the linger.
 */
export function useBuildCardVisible(live: LivePlayerData | null): boolean {
  const wanted = buildCardWanted(live);
  const [lingering, setLingering] = useState(false);
  const [wasWanted, setWasWanted] = useState(false);
  // A card that was wanted and no longer is lingers; one wanted again does not.
  if (wanted !== wasWanted) {
    setWasWanted(wanted);
    setLingering(lingersAfter(wasWanted, wanted));
  }
  useEffect(() => {
    if (!lingering) return;
    const timer = window.setTimeout(() => setLingering(false), BUILD_CARD_LINGER_MS);
    return () => window.clearTimeout(timer);
  }, [lingering]);
  return wanted || lingering;
}

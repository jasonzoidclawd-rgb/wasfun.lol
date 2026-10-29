import { useState, type ReactNode } from "react";
import { usePolledCommand } from "../overlay/hooks";

export interface CollectorStatus {
  consent: "pending" | "accepted";
}

/** True once the player has accepted the current game-sharing terms. */
export function termsAccepted(status: CollectorStatus | null): boolean {
  return status?.consent === "accepted";
}

/**
 * Renders its children only after the player accepted the game-sharing terms,
 * which are a condition of using the app (collector.rs). Until then the window
 * stays empty and none of the children's polling or card reading runs.
 */
export function RequireTerms({ children }: { children: ReactNode }) {
  // Once accepted it stays accepted for this run: a missed poll must not
  // unmount the overlay mid-game.
  const [accepted, setAccepted] = useState(false);
  const status = usePolledCommand<CollectorStatus>("get_collector_status", 2000, !accepted);
  if (!accepted && termsAccepted(status)) setAccepted(true);
  return accepted || termsAccepted(status) ? <>{children}</> : null;
}

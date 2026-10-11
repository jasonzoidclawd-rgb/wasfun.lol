import { useEffect, useRef, useState } from "react";
import { LOCK_ON_FLASH_MS, shouldFlashLockOn } from "./lockOn";
import type { GameWindowState } from "./types";

/**
 * A thin frame around the game for a moment when the overlay locks onto it,
 * so a player can see that the overlay found the game and sits on it.
 */
export function LockOnFrame({ state }: { state: GameWindowState | null }) {
  const [visible, setVisible] = useState(false);
  const previous = useRef<GameWindowState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!state) return;
    if (shouldFlashLockOn(previous.current, state)) {
      setVisible(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setVisible(false), LOCK_ON_FLASH_MS);
    }
    previous.current = state;
  }, [state]);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        boxSizing: "border-box",
        border: "3px solid oklch(0.74 0.19 295)",
        pointerEvents: "none",
      }}
    />
  );
}

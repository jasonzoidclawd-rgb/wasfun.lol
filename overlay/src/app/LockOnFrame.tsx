import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { LOCK_ON_FLASH_MS, shouldFlashLockOn, type GameWindowState } from "./lockOn";

/**
 * A thin frame around the game for a moment when the overlay locks onto it,
 * so a player can see that the overlay found the game and sits on it.
 */
export function LockOnFrame() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let previous: GameWindowState | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unlisten: (() => void) | undefined;
    let disposed = false;

    try {
      void listen<GameWindowState>("game-window", (event) => {
        if (shouldFlashLockOn(previous, event.payload)) {
          setVisible(true);
          clearTimeout(timer);
          timer = setTimeout(() => setVisible(false), LOCK_ON_FLASH_MS);
        }
        previous = event.payload;
      })
        .then((stop) => {
          if (disposed) stop();
          else unlisten = stop;
        })
        .catch(() => {});
    } catch {
      // Not running inside Tauri (tests, plain browser).
    }

    return () => {
      disposed = true;
      clearTimeout(timer);
      unlisten?.();
    };
  }, []);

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

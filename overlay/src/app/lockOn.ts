export interface GameWindowState {
  found: boolean;
  foreground: boolean;
}

/** How long the frame stays up after the overlay locks onto the game. */
export const LOCK_ON_FLASH_MS = 3000;

function inFront(state: GameWindowState | null): boolean {
  return state !== null && state.found && state.foreground;
}

/** Flash the frame when the game window comes to the front, not on every update. */
export function shouldFlashLockOn(
  previous: GameWindowState | null,
  next: GameWindowState,
): boolean {
  return inFront(next) && !inFront(previous);
}

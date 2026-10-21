// Which augment pick (1 to 4) is on screen, so a badge can show the win rate
// for that pick. Pure rules; usePickNumber feeds them from the scan loop.

/** Levels at which the four augment picks unlock (GAME_MECHANICS.md §1). */
export const PICK_LEVELS = [3, 7, 11, 15];
/** Game time after which a first sight of the game means the overlay started late. */
export const LATE_START_SECONDS = 90;

export interface PickCount {
  /** The game counted (champion), or null between games. */
  game: string | null;
  /** Augment picks finished this game. */
  done: number;
  open: boolean;
  /** The open pick showed augment cards (not an ability upgrade or stat anvil). */
  offered: boolean;
}

export const NO_PICKS: PickCount = { game: null, done: 0, open: false, offered: false };

export const unlockedPicks = (level: number) => PICK_LEVELS.filter((at) => level >= at).length;

/**
 * One look at the screen. A pick counts as done when its screen closes after
 * showing augment cards. When the overlay first sees a game well after it
 * began, the picks its level has unlocked are taken as done already.
 */
export function trackPicks(
  previous: PickCount,
  game: string | null,
  pickOpen: boolean,
  hasCards: boolean,
  live: { level: number; gameTime: number } | null,
): PickCount {
  if (game !== previous.game) {
    const late = game !== null && live !== null && live.gameTime > LATE_START_SECONDS;
    const done = late && !pickOpen ? unlockedPicks(live.level) : 0;
    return { game, done, open: pickOpen, offered: pickOpen && hasCards };
  }
  if (previous.open && !pickOpen) {
    return { ...previous, done: previous.done + (previous.offered ? 1 : 0), open: false, offered: false };
  }
  return { ...previous, open: pickOpen, offered: previous.offered || (pickOpen && hasCards) };
}

/**
 * The pick on screen, 1 to 4: the next one after those done, but never one the
 * level has not unlocked yet. Null without a game.
 */
export function pickNumber(count: PickCount, level: number | null): number | null {
  if (count.game === null) return null;
  const unlocked = level === null ? 4 : Math.max(1, unlockedPicks(level));
  return Math.min(count.done + 1, unlocked, 4);
}

// Which augment pick is on screen, so a badge can show the win rate for that
// pick. Pure rules; usePickNumber feeds them from the scan loop.

/** Levels at which the four regular augment picks unlock (GAME_MECHANICS.md §1). */
export const PICK_LEVELS = [3, 7, 11, 15];
/**
 * Augment screens a game can hold: the four regular picks plus extra ones
 * (the K/DA Headliner's photocard rewards); Jason has seen six in one game.
 */
export const MAX_SCREENS = 6;
/** Game time after which a first sight of the game means the overlay started late. */
export const LATE_START_SECONDS = 90;

export interface PickCount {
  /** The game counted (champion), or null between games. */
  game: string | null;
  /** Augment screens finished this game, extra ones included. */
  done: number;
  /** Of those, the extra screens beyond the regular picks. */
  extras: number;
  open: boolean;
  /** The open pick showed augment cards (not an ability upgrade or stat anvil). */
  offered: boolean;
}

export const NO_PICKS: PickCount = { game: null, done: 0, extras: 0, open: false, offered: false };

/** The augment screen on display: its place in the game, and the pick its win rates are for. */
export interface PickOnScreen {
  /** 1 to MAX_SCREENS, counting extra screens. */
  screen: number;
  /** The regular pick (1 to 4) the provider splits win rates by; null on an extra screen. */
  stats: number | null;
}

export const unlockedPicks = (level: number) => PICK_LEVELS.filter((at) => level >= at).length;

const isExtra = (count: PickCount, level: number | null) =>
  level !== null && count.done - count.extras >= unlockedPicks(level);

/**
 * One look at the screen. A pick counts as done when its screen closes after
 * showing augment cards; it was an extra one when every pick the level
 * unlocked was already done. The level is judged at close, since the live
 * level can trail a level-up by a poll. When the overlay first sees a game
 * well after it began, the picks its level has unlocked are taken as done already.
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
    return { ...NO_PICKS, game, done, open: pickOpen, offered: pickOpen && hasCards };
  }
  if (previous.open && !pickOpen) {
    if (!previous.offered) return { ...previous, open: false };
    const extra = isExtra(previous, live?.level ?? null) ? 1 : 0;
    return { ...previous, done: previous.done + 1, extras: previous.extras + extra, open: false, offered: false };
  }
  return { ...previous, open: pickOpen, offered: previous.offered || (pickOpen && hasCards) };
}

/**
 * The screen on display: the next one after those done. Its win-rate pick is
 * the next regular one, never one the level has not unlocked yet, and none on
 * an extra screen. Null without a game.
 */
export function pickNumber(count: PickCount, level: number | null): PickOnScreen | null {
  if (count.game === null) return null;
  const screen = Math.min(count.done + 1, MAX_SCREENS);
  if (count.offered && isExtra(count, level)) return { screen, stats: null };
  const unlocked = level === null ? PICK_LEVELS.length : Math.max(1, unlockedPicks(level));
  return { screen, stats: Math.min(count.done - count.extras + 1, unlocked, PICK_LEVELS.length) };
}

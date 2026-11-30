import type { OverlayBuilds } from "./builds";
import { nameLocale } from "./itemSet";

/**
 * Play direction on the augment screen (owner, 2026-11-30: tell the player
 * whether the offered augments fit one of the champion's play directions, with
 * the build following it; the broad direction right is enough). A direction is
 * a build family (crit, tank, AP, …) and an augment's direction is the family
 * the games holding it built most (`builds.augments`, ARAMKit's per-augment
 * builds). It is the same build the shop's item sets switch to once the card
 * is taken (useItemSetSwitch), so the hint and the shop agree. An augment the
 * builds carry no build for gets no direction: a gap, never a guess.
 */

/**
 * The direction the player is on: the build of the latest taken augment that
 * has one, the one the shop switch puts first. Null before any has one.
 */
export function heldDirection(builds: OverlayBuilds | null, taken: readonly string[]): string | null {
  if (!builds) return null;
  for (let index = taken.length - 1; index >= 0; index -= 1) {
    const family = builds.augments[taken[index]];
    if (family) return family.key;
  }
  return null;
}

/** An offered card's direction, named in the player's language. */
export interface CardDirection {
  key: string;
  name: string;
  /** Whether it stays on the held direction; null while there is none. */
  same: boolean | null;
}

export function cardDirection(
  builds: OverlayBuilds | null,
  slug: string,
  held: string | null,
  locale: string,
): CardDirection | null {
  const family = builds?.augments[slug];
  if (!family) return null;
  return {
    key: family.key,
    name: family.names[nameLocale(locale)] ?? family.names.en ?? family.key,
    same: held === null ? null : family.key === held,
  };
}

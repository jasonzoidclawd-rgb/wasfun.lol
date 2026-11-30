import type { BuildFamily, OverlayBuilds } from "./builds";
import { nameLocale } from "./itemSet";

/**
 * Play direction on the augment screen (owner, 2026-11-30: tell the player
 * whether the offered augments fit one of the champion's play directions, with
 * the build following it, convincing enough to change the pick). A direction
 * is a build family (crit, tank, AP, …) and an augment's direction is the
 * family the games holding it built most (`builds.augments`, ARAMKit's
 * per-augment builds). It is the build the shop's item sets switch to once the
 * card is taken (useItemSetSwitch), so the hint and the shop agree. The case
 * for it is shares of games, never a win rate: how many of the games holding
 * the augment built it against how many of all the champion's games did, its
 * most built core, and the champion's other augments whose games built it. An
 * augment the builds carry no build for gets no direction: a gap, never a guess.
 */

/** How many other augments a card names as leading the same way. */
export const DIRECTION_PARTNERS = 2;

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
  /** Percent of the games holding the augment that built this direction. */
  share: number;
  /** Percent of all the champion's games that built it; null when the champion's builds do not list it. */
  usual: number | null;
  /** The direction's most built core with the augment, in buy order. */
  core: string[];
  /** Other augments whose games built the same direction, most taken by the champion first, not taken yet. */
  partners: string[];
}

const mostBuiltCore = (family: BuildFamily): string[] =>
  (family.cores.find((core) => core.mostPlayed) ?? family.cores[0])?.order ?? [];

export function cardDirection(
  builds: OverlayBuilds | null,
  slug: string,
  held: string | null,
  locale: string,
  /** The champion's pick rate per augment, to order the partners; augments without one go last. */
  pickRates: Readonly<Record<string, number | null>> = {},
  /** Taken or on screen now: never named as a partner. */
  exclude: ReadonlySet<string> = new Set(),
): CardDirection | null {
  const family = builds?.augments[slug];
  if (!builds || !family) return null;
  const partners = Object.entries(builds.augments)
    .filter(([other, build]) => other !== slug && build.key === family.key && !exclude.has(other))
    .map(([other]) => other)
    .sort((a, b) => (pickRates[b] ?? -1) - (pickRates[a] ?? -1) || a.localeCompare(b))
    .slice(0, DIRECTION_PARTNERS);
  return {
    key: family.key,
    name: family.names[nameLocale(locale)] ?? family.names.en ?? family.key,
    same: held === null ? null : family.key === held,
    share: family.pr,
    usual: builds.families.find((own) => own.key === family.key)?.pr ?? null,
    core: mostBuiltCore(family),
    partners,
  };
}

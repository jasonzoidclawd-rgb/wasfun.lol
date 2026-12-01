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
 *
 * A champion with play routes from the games overlay players shared
 * (`builds.routes`, two or more for the game's patch) takes its directions
 * from them alone (owner, 2026-12-01: 有路線的英雄全用路線): an augment's
 * direction is the route its games lean to (more than the champion's games
 * do, and clearly more than to any other route), the case is the share of its
 * games on that route against the route's share of all the champion's games,
 * the core is the route's (most held first, no buy order) and the partners
 * are the other augments leaning there. An augment the routes do not assign
 * gets no direction, even when ARAMKit has a build for it.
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
    const key = directionKey(builds, taken[index]);
    if (key) return key;
  }
  return null;
}

/** The direction an augment leads to, as one key for both sources; null when it has none. */
function directionKey(builds: OverlayBuilds, slug: string): string | null {
  if (builds.routes) {
    const routed = builds.routes.augments[slug];
    return routed ? `route:${routed.route}` : null;
  }
  return builds.augments[slug]?.key ?? null;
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
  /** The direction's most built core with the augment, in buy order (`ordered`), or the route's core, most held first. */
  core: string[];
  /** Whether `core` is in buy order; a route's core is not. */
  ordered: boolean;
  /**
   * A route most of the augment's games still do not take (`share` under
   * half): the augment only pulls toward it, and the badge says so.
   */
  lean: boolean;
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
  if (!builds) return null;
  const byPick = (a: string, b: string) => (pickRates[b] ?? -1) - (pickRates[a] ?? -1) || a.localeCompare(b);
  if (builds.routes) {
    const routed = builds.routes.augments[slug];
    const route = routed ? builds.routes.list.find((candidate) => candidate.id === routed.route) : undefined;
    if (!routed || !route) return null;
    const partners = Object.entries(builds.routes.augments)
      .filter(([other, entry]) => other !== slug && entry.route === route.id && !exclude.has(other))
      .map(([other]) => other)
      .sort(byPick)
      .slice(0, DIRECTION_PARTNERS);
    return {
      key: `route:${route.id}`,
      name: route.names[nameLocale(locale)] ?? route.names.en ?? Object.values(route.names)[0] ?? "",
      same: held === null ? null : `route:${route.id}` === held,
      share: routed.pr,
      usual: route.pr,
      core: route.core,
      ordered: false,
      lean: routed.pr < 50,
      partners,
    };
  }
  const family = builds.augments[slug];
  if (!family) return null;
  const partners = Object.entries(builds.augments)
    .filter(([other, build]) => other !== slug && build.key === family.key && !exclude.has(other))
    .map(([other]) => other)
    .sort(byPick)
    .slice(0, DIRECTION_PARTNERS);
  return {
    key: family.key,
    name: family.names[nameLocale(locale)] ?? family.names.en ?? family.key,
    same: held === null ? null : family.key === held,
    share: family.pr,
    usual: builds.families.find((own) => own.key === family.key)?.pr ?? null,
    core: mostBuiltCore(family),
    ordered: true,
    lean: false,
    partners,
  };
}

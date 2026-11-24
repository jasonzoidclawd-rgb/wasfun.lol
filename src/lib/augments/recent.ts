import { isConfirmedLive } from "@/lib/augments/availability";
import { comparePatch, parsePatch } from "@/lib/patch";

/**
 * "New augments": live augments whose catalog dating says they were added in
 * one of the last few releases. Search Console (Nov 2026) put seven of the ten
 * most searched augment pages on augments added in 26.21, so the newest ones
 * are what visitors look for. The dating is the catalog's own
 * (`flags.lifecycle_event: "added"` + `flags.lifecycle_patch`), never inferred.
 */
export const RECENT_RELEASES = 3;

type Dated = { availability?: { status?: string }; flags?: { lifecycle_patch?: string; lifecycle_event?: string } };

/** Releases counted across years: League ships 24 a year (26.24 is followed by 27.1). */
function releaseIndex(patch: string): number | null {
  const p = parsePatch(patch);
  return p ? p[0] * 24 + p[1] : null;
}

/** The release ("26.21") a live augment was added in, when that is within the last `releases` releases up to `patch`; else null. */
export function addedRecently(augment: Dated, patch: string | null | undefined, releases = RECENT_RELEASES): string | null {
  const added = augment.flags?.lifecycle_patch;
  if (!patch || !added || augment.flags?.lifecycle_event !== "added" || !isConfirmedLive(augment)) return null;
  const a = releaseIndex(added);
  const now = releaseIndex(patch);
  if (a === null || now === null || now - a >= releases) return null;
  const [major, minor] = parsePatch(added)!;
  return `${major}.${minor}`;
}

/** Recently added live augments grouped by the release they came in, newest release first; within a release, `order` decides. */
export function recentAugmentGroups<T extends Dated>(
  augments: T[],
  patch: string | null | undefined,
  order: (a: T, b: T) => number,
  releases = RECENT_RELEASES,
): { patch: string; augments: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const a of augments) {
    const release = addedRecently(a, patch, releases);
    if (release) groups.set(release, [...(groups.get(release) ?? []), a]);
  }
  return [...groups.entries()]
    .sort(([x], [y]) => comparePatch(y, x))
    .map(([release, list]) => ({ patch: release, augments: [...list].sort(order) }));
}

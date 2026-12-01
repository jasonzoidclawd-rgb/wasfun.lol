import { comparePatch, parsePatch, sameRelease } from "@/lib/patch";

/**
 * Which augments are currently offerable is a fact about the live game that
 * changes every patch, so it is read from the catalog and never written down
 * in the UI. A hand-maintained list drifts silently: the page once named three
 * augments as disabled while the catalog held ten, one of the three was live,
 * and one did not exist at all.
 *
 * `availability.status` is the single authority. `flags.lifecycle` is not — it
 * maps four distinct states onto "removed", which is what made a temporarily
 * disabled augment indistinguishable from one deleted patches ago.
 */

export interface AvailabilityRecord {
  availability?: { status?: string };
}

export const LIVE_STATUS = "confirmed_live";
export const DISABLED_STATUS = "disabled";

export function isConfirmedLive(augment: AvailabilityRecord): boolean {
  return augment.availability?.status === LIVE_STATUS;
}

export function isDisabled(augment: AvailabilityRecord): boolean {
  return augment.availability?.status === DISABLED_STATUS;
}

/**
 * The `augList` message for an augment with no current statistics because it is
 * not offered. A disabled augment is switched off for this patch, not removed:
 * only Riot's notes may say "removed".
 */
export function noCurrentStatsKey(disabled: boolean): "metaDisabled" | "synRetired" {
  return disabled ? "metaDisabled" : "synRetired";
}

/**
 * Split the catalog into what can be offered now and what cannot. An augment
 * with no resolved status is in neither list: an unknown state is not evidence
 * that it is live, nor that it was withdrawn.
 */
export function partitionByAvailability<T extends AvailabilityRecord>(
  augments: T[],
): { current: T[]; notOffered: T[] } {
  const current: T[] = [];
  const notOffered: T[] = [];
  for (const augment of augments) {
    const status = augment.availability?.status;
    if (!status) continue;
    if (status === LIVE_STATUS) current.push(augment);
    else notOffered.push(augment);
  }
  return { current, notOffered };
}

/**
 * Disabled first: it is a fact about the CURRENT patch, unlike the historical
 * entries below it.
 */
export function notOfferedRank(augment: AvailabilityRecord): number {
  return isDisabled(augment) ? 0 : 1;
}

/**
 * Added in the current patch, by the catalog's own lifecycle dating
 * (`flags.lifecycle_patch` + `lifecycle_event: "added"`, which the export
 * overrides with Riot's notes or the owner-reviewed playable patch). Never
 * inferred from missing statistics: an augment with no stats and no dating is
 * just "no data yet".
 */
export function isNewThisPatch(
  augment: { flags?: { lifecycle?: string; lifecycle_patch?: string; lifecycle_event?: string } },
  patch: string | null | undefined,
): boolean {
  const added = augment.flags?.lifecycle_patch;
  if (!patch || !added || augment.flags?.lifecycle_event !== "added") return false;
  if (parsePatch(added) === null || parsePatch(patch) === null) return false;
  return sameRelease(added, patch) || comparePatch(added, patch) >= 0;
}

/**
 * Live in the catalog, yet the statistics for the patch being played have no
 * row for it: no game in the source's sample offered it (26.22: 36 augments,
 * 12 of them after their 26.21 games stopped between Oct 25 and Oct 27). The
 * catalog reads game files and cannot see a server-side switch-off, so this
 * is said as what the source shows, never as a removal. Statistics from an
 * earlier patch (release day) say nothing about the current one.
 */
export function unseenThisPatch(
  augment: AvailabilityRecord,
  hasRow: boolean,
  statsPatch: string | null | undefined,
  patch: string | null | undefined,
): boolean {
  return isConfirmedLive(augment) && !hasRow && sameRelease(statsPatch, patch);
}

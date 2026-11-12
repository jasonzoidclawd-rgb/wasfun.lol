/**
 * Augments that started or stopped showing up in games, read from the
 * statistics instead of the game files.
 *
 * Riot switches Mayhem augments on and off server-side: 26.22 took twelve out
 * of play (Tooth Fairy, Hellbent, ...) while kiwi.bin kept listing every one,
 * and its notes named none of them. Whether an augment is in games is still
 * observable: the provider has a row for it or it does not. So the comparison
 * here is between two sets of augments with games:
 *
 *   before  the previous patch's last snapshot
 *   now     the current feed
 *
 * `joined` is in now and not before, `left` the reverse. A shift is a
 * `hotfix` when this patch's own first snapshot already disagreed with the
 * current feed about it (it happened after the patch landed), otherwise it
 * came with the `patch`. The page labels a shift Riot's notes do not list as
 * undocumented; nothing here calls it a removal.
 *
 * Server-only (reads data/internal) and behind the augment-statistics kill
 * switch. Only presence is used and returned, never a rate or a game count.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { comparePatch, sameRelease } from "@/lib/patch";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { resolveMayhemAugments, type RosterAugmentRef } from "@/lib/patch-notes/mayhem-augments";
import type { PatchMayhemNotes } from "@/lib/types";

const DATA = path.join(process.cwd(), "data", "internal");

type Row = { augmentId?: string; availability?: string };
export type PresenceFeed = {
  patch?: string;
  dataDate?: string;
  provenance?: { provider?: string };
  rows: Row[];
};

export type PoolShift = {
  augmentId: string;
  direction: "joined" | "left";
  timing: "patch" | "hotfix";
};

export type PoolShifts = {
  /** the patch the current feed measures */
  patch: string;
  /** the patch whose last snapshot is the baseline */
  comparedTo: string;
  shifts: PoolShift[];
};

/**
 * A feed this much thinner than the baseline is a patch-day feed still filling
 * up, where an absent row says nothing yet: `left` is withheld until it grows.
 */
export const MATURE_FEED_RATIO = 0.8;

const present = (feed: PresenceFeed): Set<string> =>
  new Set(feed.rows.filter((r) => r.augmentId && r.availability === "live").map((r) => r.augmentId as string));

const byDate = (a: PresenceFeed, b: PresenceFeed) => (a.dataDate ?? "").localeCompare(b.dataDate ?? "");

/** Pure: the shifts between the previous patch's last snapshot and the current feed, or null when unmeasurable. */
export function computePoolShifts(feed: PresenceFeed, snapshots: PresenceFeed[]): PoolShifts | null {
  const patch = feed.patch;
  if (!patch) return null;
  const provider = feed.provenance?.provider;
  // Two providers count different games: a row one has and the other lacks is not a change in the game.
  const comparable = snapshots.filter((s) => s.patch && s.provenance?.provider === provider);
  const earlier = comparable.filter((s) => !sameRelease(s.patch, patch) && comparePatch(s.patch as string, patch) < 0);
  if (!earlier.length) return null;
  const lastPatch = earlier.map((s) => s.patch as string).sort(comparePatch).at(-1) as string;
  const before = earlier.filter((s) => sameRelease(s.patch, lastPatch)).sort(byDate).at(-1) as PresenceFeed;
  const first = comparable
    .filter((s) => sameRelease(s.patch, patch) && (s.dataDate ?? "") < (feed.dataDate ?? ""))
    .sort(byDate)[0];

  const was = present(before);
  const now = present(feed);
  const atStart = first ? present(first) : null;
  const mature = now.size >= was.size * MATURE_FEED_RATIO;

  const shifts: PoolShift[] = [];
  for (const augmentId of [...now].sort()) {
    if (was.has(augmentId)) continue;
    shifts.push({ augmentId, direction: "joined", timing: atStart && !atStart.has(augmentId) ? "hotfix" : "patch" });
  }
  for (const augmentId of mature ? [...was].sort() : []) {
    if (now.has(augmentId)) continue;
    shifts.push({ augmentId, direction: "left", timing: atStart?.has(augmentId) ? "hotfix" : "patch" });
  }
  return { patch, comparedTo: lastPatch, shifts };
}

export type ShiftRosterRow = RosterAugmentRef & { augmentId?: string };

/**
 * The shifts a reader has no other way to learn: an augment that started or
 * stopped appearing in games this patch while Riot's notes list neither. A
 * shift Riot's own lists already name is left to the cards above.
 */
export function undocumentedShifts(
  data: PoolShifts | null,
  notes: PatchMayhemNotes | null | undefined,
  roster: ShiftRosterRow[],
  patch: string,
): (PoolShift & { slug: string; name: string })[] {
  if (!data || !sameRelease(data.patch, patch)) return [];
  const riot = resolveMayhemAugments(notes, roster);
  const listed = {
    joined: new Set((riot?.added ?? []).map((a) => a.slug)),
    left: new Set((riot?.removed ?? []).map((a) => a.slug)),
  };
  const byId = new Map(roster.filter((row) => row.augmentId).map((row) => [row.augmentId as string, row]));
  return data.shifts.flatMap((shift) => {
    const row = byId.get(shift.augmentId);
    if (!row || listed[shift.direction].has(row.slug)) return [];
    return [{ ...shift, slug: row.slug, name: row.name }];
  });
}

function readJson<T>(file: string, gz = false): T | null {
  try {
    const bytes = readFileSync(file);
    return JSON.parse((gz ? gunzipSync(bytes) : bytes).toString("utf-8")) as T;
  } catch {
    return null;
  }
}

/** Null while the kill switch is off, the feed is missing, or no earlier patch's snapshot is kept. */
export function loadPoolShifts(): PoolShifts | null {
  if (!augmentStatsEnabled()) return null;
  const feed = readJson<PresenceFeed>(path.join(DATA, "augment-stats-feed.json"));
  if (!feed?.rows) return null;
  const dir = path.join(DATA, "stats-snapshots");
  if (!existsSync(dir)) return null;
  const snapshots = readdirSync(dir)
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .map((day) => readJson<PresenceFeed>(path.join(dir, day, "augment-stats-feed.json.gz"), true))
    .filter((snapshot): snapshot is PresenceFeed => !!snapshot?.rows);
  return computePoolShifts(feed, snapshots);
}

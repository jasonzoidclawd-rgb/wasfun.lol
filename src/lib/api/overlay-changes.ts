/**
 * How each champion's own win rate and pick rate with an augment have moved
 * since the previous provider release, for the overlay's change arrows. Pure
 * and import-light (the patch grammar only), so the build-time script
 * (scripts/build-overlay-changes.ts) and the tests share one rule.
 *
 * A change is sent only when it is measured, never inferred:
 *   - both feeds come from the same provider and the same patch, and both
 *     dates sit on the same side of the patch's release (the site's rule for
 *     every change arrow, see broadcast-stats.ts);
 *   - the pair had enough games at both ends. Snapshots carry no game counts
 *     per pair, so the earlier end is bounded from the champion's games then
 *     and the pair's pick rate then (see PAIR_GAMES_SHARE_FLOOR).
 * Every measured move is sent, whatever its size. How small a move must be
 * before the overlay greys it (half a point for the win rate, owner decision
 * 2026-10-28; a tenth for the pick rate) is the overlay's call, so that rule
 * can change without a deploy. Of 22,331 pairs on the 26.21 feed, 95% could
 * be measured, but only 21% moved by half a point or more (the median move is
 * 0.2 points); pick rates move far less (median 0.02 points).
 * Win rate and pick rate mean the champion's rates with the augment over all
 * its picks.
 */
import { sameRelease } from "../patch";

type ChangeRow = {
  augmentId?: string | null;
  winRate?: number | null;
  appearanceRate?: number | null;
  games?: number | null;
};

/** The parts of champion-build-feed.json (and its snapshots) the changes read. */
export type ChangeFeed = {
  patch?: string | null;
  dataDate?: string | null;
  provenance?: { provider?: unknown };
  champions: Record<string, { games?: number | null; augments?: ChangeRow[] }>;
};

/** What scripts/build-overlay-changes.ts writes and the rates route reads. */
export type OverlayChanges = {
  patch: string;
  dataDate: string;
  /** The data date of the release the changes are measured against. */
  since: string;
  /** Champion slug → augmentId → points moved. */
  changes: Record<string, Record<string, AugmentChange>>;
};

/** `wr`: win-rate points, signed, one decimal. `pr`: pick-rate points, signed, two decimals; absent when not measured. */
export type AugmentChange = { wr: number; pr?: number };

/** One champion's slice, as the route attaches it to the rows. */
export type ChampionChanges = { since: string; byAugmentId: Record<string, AugmentChange> };

/**
 * Win-rate moves smaller than this are noise at these sample sizes (owner
 * decision 2026-10-28), and the overlay draws them grey instead of coloured.
 */
export const CHANGE_MIN_POINTS = 0.5;
/** The same for pick-rate moves, which are an order of magnitude smaller. */
export const PR_CHANGE_MIN_POINTS = 0.1;
/** Games a pair needs, now and (bounded) at the previous release: the champion pages' floor. */
export const CHANGE_MIN_GAMES = 400;
/**
 * A pair's games over (its champion's games × its pick rate): 0.39 at the
 * lowest of 22,604 rows in the 26.21 feed (median 0.70), because a pick rate
 * counts every one of a game's offers. The earlier release's pair games are
 * taken as this share, so a pair that could have had fewer than
 * CHANGE_MIN_GAMES then shows no change.
 */
export const PAIR_GAMES_SHARE_FLOOR = 0.39;

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
// `|| 0` turns a tiny negative move into 0, not -0.
const round1 = (value: number) => Math.round(value * 10) / 10 || 0;
const round2 = (value: number) => Math.round(value * 100) / 100 || 0;

/** Before the patch has a day of data, as `patchDataState` in score/movers.ts says it. */
function predatesPatch(dataDate: string, patchStart: string | undefined): boolean {
  if (!patchStart) return true;
  const data = Date.parse(`${dataDate}T00:00:00Z`);
  const start = Date.parse(`${patchStart.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(data) || !Number.isFinite(start)) return true;
  return Math.floor((data - start) / 86_400_000) < 1;
}

/** Null when the two releases cannot be compared (provider, patch, release side, or order). */
export function computeOverlayChanges(
  current: ChangeFeed,
  previous: ChangeFeed,
  patchStart?: string,
): OverlayChanges | null {
  const { patch, dataDate } = current;
  const since = previous.dataDate;
  if (!patch || !dataDate || !since || since >= dataDate) return null;
  const provider = current.provenance?.provider;
  if (typeof provider !== "string" || previous.provenance?.provider !== provider) return null;
  if (!sameRelease(previous.patch, patch)) return null;
  if (!patchStart || predatesPatch(since, patchStart) !== predatesPatch(dataDate, patchStart)) return null;

  const changes: Record<string, Record<string, AugmentChange>> = {};
  for (const [slug, champion] of Object.entries(current.champions)) {
    const before = previous.champions[slug];
    if (!before?.augments || !finite(before.games)) continue;
    const was = new Map(before.augments.filter((row) => row.augmentId).map((row) => [row.augmentId, row]));
    for (const row of champion.augments ?? []) {
      const old = row.augmentId ? was.get(row.augmentId) : undefined;
      if (!row.augmentId || !old) continue;
      if (!finite(row.winRate) || !finite(old.winRate)) continue;
      if (!finite(row.games) || row.games < CHANGE_MIN_GAMES) continue;
      if (!finite(old.appearanceRate)) continue;
      if ((before.games * old.appearanceRate * PAIR_GAMES_SHARE_FLOOR) / 100 < CHANGE_MIN_GAMES) continue;
      const change: AugmentChange = { wr: round1(row.winRate - old.winRate) };
      if (finite(row.appearanceRate)) change.pr = round2(row.appearanceRate - old.appearanceRate);
      (changes[slug] ??= {})[row.augmentId] = change;
    }
  }
  return { patch, dataDate, since, changes };
}

/**
 * The slice for one champion, only while the file is for the feed being
 * served: a file left from another release says nothing about this one.
 */
export function championChanges(
  file: OverlayChanges | null,
  feed: { patch?: string | null; dataDate?: string | null },
  champion: string,
): ChampionChanges | null {
  if (!file || file.patch !== feed.patch || file.dataDate !== feed.dataDate) return null;
  const byAugmentId = file.changes[champion];
  return byAugmentId ? { since: file.since, byAugmentId } : null;
}

import snapshotFile from "@/content/augment-builds/snapshot.json";

/**
 * What players who held an augment ended the game with: the finished items
 * counted from our own collected matches (content/augment-builds/snapshot.json,
 * copied from the query output by scripts/augment_builds_snapshot.py). A row
 * is one player in one game; shares are over the rows that ended with at least
 * two finished items. Counts and shares only, never a win rate. Shown only
 * while the counted patch is the current one: a build from an older patch
 * would answer the question for a game that no longer exists.
 */

type SnapshotAugment = {
  totalRows: number;
  eligibleRows: number;
  champions: number;
  topChampion: string;
  topChampionRows: number;
  items: { id: string; rows: number }[];
};
type Snapshot = { patch: string; minEligibleRows: number; augments: Record<string, SnapshotAugment> };
const SNAPSHOT = snapshotFile as unknown as Snapshot;

export type CommonItems = {
  patch: string;
  /** rows that ended with at least two finished items: the shares' denominator */
  rows: number;
  /** distinct champions among those rows */
  champions: number;
  /** each item's share of `rows` in percent, most held first */
  items: { id: string; share: number }[];
};

export const commonItemsAugmentSlugs = (): string[] => Object.keys(SNAPSHOT.augments);

export function commonItems(slug: string, currentPatch: string | null | undefined): CommonItems | null {
  const row = SNAPSHOT.augments[slug];
  if (!row || !currentPatch || SNAPSHOT.patch !== currentPatch || !row.items.length) return null;
  return {
    patch: SNAPSHOT.patch,
    rows: row.eligibleRows,
    champions: row.champions,
    items: row.items.map((it) => ({ id: it.id, share: (100 * it.rows) / row.eligibleRows })),
  };
}

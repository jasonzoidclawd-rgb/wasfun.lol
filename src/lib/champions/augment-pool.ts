/**
 * A champion's augment pool from what games show, not from kit rules (owner
 * decision 2026-12-12, "改用 ARAMKit 清單＋自家資料").
 *
 * An augment is in the champion's pool when it is live and either
 *  - the provider has a row for it on this champion, at any number of games
 *    (the provider's per-champion rows are picks: 26.23, 20 of 4,660,280 of
 *    our own end-of-game picks fell outside them, each a single pick), or
 *  - our own games saw this champion holding it at the end of a game on the
 *    same patch (scripts/own_champion_augments.py), which catches the rare
 *    pairs a young-patch provider snapshot has no row for yet, or
 *  - the provider measures it on no champion at all (new this patch, no data
 *    anywhere yet), as the Plan tab keeps it listed.
 *
 * The kit rules (pool-orchestrator.ts) claimed the opposite for thousands of
 * pairs: on 26.23 they left out 3,644 pairs that carried 11.5% of our own
 * picks and kept a median 69 per champion no game ever showed.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export type PoolExclusion = "lifecycle" | "unseen";

export interface OwnChampionAugments {
  patch: string;
  /** champion slug → augment slug → players who ended a game holding it */
  champions: Record<string, Record<string, number>>;
}

export interface PoolFeed {
  patch?: string | null;
  champions: Record<string, { augments?: { augmentId?: string | null }[] | null } | undefined>;
}

export interface PoolCatalogRow {
  slug: string;
  augmentId?: string | null;
  availability?: { status?: string } | null;
}

/** data/internal/own-champion-augments.json, or null when absent or malformed. */
export function loadOwnChampionAugments(): OwnChampionAugments | null {
  try {
    const raw = JSON.parse(
      readFileSync(path.join(process.cwd(), "data", "internal", "own-champion-augments.json"), "utf-8"),
    ) as Partial<OwnChampionAugments>;
    if (typeof raw.patch !== "string" || typeof raw.champions !== "object" || raw.champions === null) return null;
    return { patch: raw.patch, champions: raw.champions };
  } catch {
    return null;
  }
}

const majorMinor = (patch: string | null | undefined) => (patch ? patch.split(".").slice(0, 2).join(".") : null);

/**
 * The champion's pool among `catalog`, in catalog order, or null when neither
 * the provider nor our own games have anything for the champion (callers then
 * show no champion-specific pool rather than a guessed one). Own games count
 * only when they are the provider's patch or the game's current patch.
 */
export function observedChampionPool<T extends PoolCatalogRow>(args: {
  champion: string;
  catalog: T[];
  feed: PoolFeed | null;
  own: OwnChampionAugments | null;
  gamePatch?: string | null;
}): { offered: T[]; excluded: { slug: string; reason: PoolExclusion }[] } | null {
  const { champion, catalog, feed, own, gamePatch } = args;
  const rows = feed?.champions[champion]?.augments ?? null;
  const ownPatch = majorMinor(own?.patch);
  const ownUsable = ownPatch !== null && (ownPatch === majorMinor(feed?.patch) || ownPatch === majorMinor(gamePatch));
  const seen = ownUsable ? (own?.champions[champion] ?? null) : null;
  if (!rows?.length && !seen) return null;

  const listed = new Set((rows ?? []).map((row) => row.augmentId).filter((id): id is string => !!id));
  const measuredAnywhere = new Set<string>();
  for (const entry of Object.values(feed?.champions ?? {})) {
    for (const row of entry?.augments ?? []) if (row.augmentId) measuredAnywhere.add(row.augmentId);
  }

  const offered: T[] = [];
  const excluded: { slug: string; reason: PoolExclusion }[] = [];
  for (const augment of catalog) {
    if (augment.availability?.status !== "confirmed_live") {
      excluded.push({ slug: augment.slug, reason: "lifecycle" });
      continue;
    }
    const id = augment.augmentId ?? null;
    const inPool =
      (id !== null && listed.has(id)) ||
      (seen?.[augment.slug] ?? 0) > 0 ||
      (feed !== null && id !== null && !measuredAnywhere.has(id));
    if (inPool) offered.push(augment);
    else excluded.push({ slug: augment.slug, reason: "unseen" });
  }
  return { offered, excluded };
}

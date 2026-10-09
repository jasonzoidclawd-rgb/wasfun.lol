import { readFileSync } from "node:fs";
import path from "node:path";
import { comparePatch, patchDataState } from "@/lib/score/movers";

/**
 * Champion rows for the Broadcast pages (Home podium, tier list, champion
 * header): the source's own tier, rank and win rate from the internal catalog
 * (merged on the server by catalog-stats.ts), plus change arrows computed from
 * the source's snapshot history.
 *
 * Changes are only ever measured, never filled in: a champion without a
 * comparable snapshot gets `null`, and the arrow is not drawn.
 *   - sincePatch: current win rate minus the last snapshot of the previous
 *     patch. Undetermined (null) while the current rows still predate the
 *     patch's start (see patchDataState).
 *   - day: current minus the snapshot exactly one UTC day before the latest. The
 *     pipeline snapshots every few days today, so this is usually null until
 *     the twice-daily refresh lands.
 */

type HistoryRow = { snapshot: string; date: string; patch: string; winRate: number | null; pickRate?: number | null };
type FeedChampion = { winRate?: number | null; pickRate?: number | null; history?: HistoryRow[] };
type BuildFeed = { patch: string; dataDate: string; champions: Record<string, FeedChampion> };

export type ChampionChange = {
  /** points, signed */
  sincePatch: number | null;
  fromPatch: string | null;
  day: number | null;
};

const round1 = (x: number) => Math.round(x * 10) / 10;

const DATA = path.join(process.cwd(), "data", "internal");

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(path.join(DATA, file), "utf-8")) as T;
  } catch {
    return null;
  }
}

function patchStart(patch: string): string | undefined {
  const meta = readJson<{ patches?: { version: string; publishedAt?: string }[] }>("patch-metadata.json");
  return meta?.patches?.find((p) => p.version === patch)?.publishedAt;
}

export function changeFor(c: FeedChampion | undefined, feed: Pick<BuildFeed, "patch" | "dataDate">, predates: boolean, start?: string): ChampionChange {
  const history = [...(c?.history ?? [])].sort((a, b) => b.snapshot.localeCompare(a.snapshot));
  const now = c?.winRate ?? history[0]?.winRate ?? null;
  if (now == null) return { sincePatch: null, fromPatch: null, day: null };

  const previous = history.find((h) => comparePatch(h.patch, feed.patch) < 0 && h.winRate != null);
  const sincePatch = !predates && previous ? round1(now - (previous.winRate as number)) : null;

  // history dates are snapshot days; compare the latest with the day before it
  const latestDate = history[0]?.date ?? feed.dataDate;
  const yesterday = new Date(Date.parse(`${latestDate}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  const dayRow = history.find((h) => h.date === yesterday && h.winRate != null);
  // compare two snapshots a day apart: the latest row and the one before it
  const latest = history[0]?.winRate ?? null;
  // never across a patch release: both snapshots must sit on the same side of it
  const sameSide = !!start && patchDataState(latestDate, start).predates === patchDataState(yesterday, start).predates;
  const day = dayRow && latest != null && sameSide ? round1(latest - (dayRow.winRate as number)) : null;

  return { sincePatch, fromPatch: previous?.patch ?? null, day };
}

/** slug → measured changes. Empty when the internal feed is absent. */
export function loadChampionChanges(): Map<string, ChampionChange> {
  const feed = readJson<BuildFeed>("champion-build-feed.json");
  if (!feed) return new Map();
  const start = patchStart(feed.patch);
  const { predates } = patchDataState(feed.dataDate, start);
  return new Map(Object.entries(feed.champions).map(([slug, c]) => [slug, changeFor(c, feed, predates, start)]));
}

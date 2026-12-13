/**
 * Score pack: the engine run once over the current feeds, shaped for pages.
 *
 * Server-only (reads data/internal). Memoized per process, so a build computes
 * it once. Returns null while the augment-statistics kill switch is off, and
 * every page that shows a letter or an augment number gets its data here.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { PoolAugmentInput } from "@/lib/scoring/pool-orchestrator";
import { loadOwnChampionAugments, observedChampionPool } from "@/lib/champions/augment-pool";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import type { ChampionBaseStats, ChampionTag } from "@/lib/types";
import { CARRY_OVER_ENABLED, TAU_ASSUMED } from "./config";
import {
  augmentPosteriors,
  bootsSet,
  buildOrders,
  championLetters,
  COMPLETION_CAVEAT,
  gradeSet,
  RARITIES,
  type AugmentPosterior,
  type BuildOrder,
  type ChampionRow,
  type Feeds,
  type GradedOption,
  type GradedRow,
  type Rarity,
} from "./engine";
import type { Letter } from "./grade";
import { estimateVolume, volumeFromPairGames } from "./volume";
import { comparePatch, patchDataState } from "./movers";
import { rankRanges, type RankRange } from "./rank-range";

const DATA = path.join(process.cwd(), "data", "internal");

function read<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(DATA, file), "utf-8")) as T;
}

export interface CatalogAugment extends PoolAugmentInput {
  augmentId?: string;
  name: string;
  names?: Record<string, string>;
  [key: string]: unknown;
}

interface ChampionCatalogRow {
  slug: string;
  name: string;
  kit_tags?: ChampionTag[];
  baseStats?: ChampionBaseStats;
  [key: string]: unknown;
}

export interface ScorePackMeta {
  patch: string;
  /** the provider's observation date */
  dataDate: string;
  provider: string;
  /** a LOWER BOUND on the games behind the provider's snapshot (volume.ts) */
  volume: number;
  volumeNote?: string;
  tau: number;
  carryOver: boolean;
  /** established semantics of the provider's champion+augment WR rows */
  championWinRates: Feeds["championWinRates"];
  buildCaveat: string;
}

export interface ChampionPack {
  slug: string;
  winRate: number;
  pickRate: number | null;
  letter: Letter | null;
  /** the champion's letter is sensitive to the unit assumption: shown outlined */
  letterOutlined: boolean;
  /** the champion's decision set per rarity: its pool, graded */
  sets: Record<Rarity, GradedOption[]>;
  /** the champion's own appearance rate for the augments the provider lists, by augment id */
  listed: Record<string, number>;
  boots: GradedRow[] | null;
  builds: { ranked: BuildOrder[]; rare: string[] };
}

export interface ScorePack {
  meta: ScorePackMeta;
  tierLists: Record<Rarity, GradedOption[]>;
  champions: GradedRow[];
  catalog: Map<string, CatalogAugment>;
  pack: (slug: string) => ChampionPack | null;
}

let cached: ScorePack | null | undefined;

/** For tests: drop the memoized pack (for example after changing the kill switch). */
/**
 * The games behind the build feed: fitted from the provider's snapshot history
 * when it has one (arammayhem), else bounded by its published pair games (ARAMGG).
 * Both are lower bounds; neither is assumed.
 */
export function feedVolume(
  buildFeed: { patch: string; dataDate: string; champions: Record<string, ChampionRow> },
  patchStarts: Record<string, string>,
): { games: number; note?: string } | null {
  const champions = Object.values(buildFeed.champions);
  return (
    estimateVolume(champions.map((c) => c.history ?? []), patchStarts, { patch: buildFeed.patch, dataDate: buildFeed.dataDate }) ??
    volumeFromPairGames(champions)
  );
}

export function resetScorePack(): void {
  cached = undefined;
}

/** The feed's own provider id as users know it: the numbers are never labelled with another provider. */
export function providerLabel(provider: string | undefined): string {
  if (provider === "aramgg") return "aramgg.com";
  if (provider === "aramkit") return "aramkit.com";
  if (provider === "aramhex") return "github.com/czgreat/aramhex-data";
  if (provider === "wasfun") return "wasfun.lol";
  return provider ?? "unknown";
}

export function loadScorePack(): ScorePack | null {
  if (!augmentStatsEnabled()) return null;
  if (cached !== undefined) return cached;
  cached = buildScorePack();
  return cached;
}

type FeedAugmentRow = Feeds["augmentRows"][number] & { games?: number | null };

/**
 * ARAMKit publishes pick rate to two decimals, so an augment with a few
 * thousand games reads 0% and the grader (pickRate > 0) drops it from every
 * pool, even on champions the provider lists it for (Sound Barrier, Oct 26).
 * Such a row gets its rate back from its game count, at the median
 * rate-per-game of the rows that publish both.
 */
export function restoreRoundedPickRates<T extends FeedAugmentRow>(rows: T[]): T[] {
  const ratios = rows
    .filter((r) => r.pickRate > 0 && (r.games ?? 0) > 0)
    .map((r) => r.pickRate / (r.games as number))
    .sort((a, b) => a - b);
  if (!ratios.length) return rows;
  const perGame = ratios[Math.floor(ratios.length / 2)];
  return rows.map((r) => (r.pickRate === 0 && (r.games ?? 0) > 0 ? { ...r, pickRate: (r.games as number) * perGame } : r));
}

/** The game's current patch (pipeline-status.json `structural.patch`), or null when unreadable. */
function structuralPatch(): string | null {
  try {
    const status = JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "pipeline-status.json"), "utf-8"));
    return typeof status?.structural?.patch === "string" ? status.structural.patch : null;
  } catch {
    return null;
  }
}

function buildScorePack(): ScorePack | null {
  const statsFeed = read<{ rows: FeedAugmentRow[]; dataDate?: string }>("augment-stats-feed.json");
  const buildFeed = read<{
    patch: string;
    dataDate: string;
    champions: Record<string, ChampionRow>;
    semantics?: { "augments[].winRate"?: { status?: Feeds["championWinRates"] } };
    provenance?: { provider?: string };
  }>("champion-build-feed.json");
  const feeds: Feeds = {
    augmentRows: restoreRoundedPickRates(statsFeed.rows),
    champions: buildFeed.champions,
    championWinRates: buildFeed.semantics?.["augments[].winRate"]?.status ?? "unknown",
  };
  const patchStarts = Object.fromEntries(
    read<{ patches?: { version: string; publishedAt?: string }[] }>("patch-metadata.json")
      .patches?.filter((p) => p.publishedAt)
      .map((p) => [p.version, p.publishedAt as string]) ?? [],
  );
  const volume = feedVolume(buildFeed, patchStarts);
  if (!volume) return null; // no fitted noise scale: grade nothing rather than assume one
  const opts = { volume: volume.games, carryOver: null };

  const catalogRows = read<{ augments: CatalogAugment[] }>("augments.json").augments;
  const catalog = new Map<string, CatalogAugment>();
  for (const a of catalogRows) if (a.augmentId && !catalog.has(a.augmentId)) catalog.set(a.augmentId, a);
  const championCatalog = new Map(
    read<{ champions: ChampionCatalogRow[] }>("champions.json").champions.map((c) => [c.slug, c]),
  );

  const global = Object.fromEntries(
    RARITIES.map((r) => [r, augmentPosteriors(feeds, r, opts)]),
  ) as Record<Rarity, AugmentPosterior[]>;
  const tierLists = Object.fromEntries(
    RARITIES.map((r) => [r, gradeSet(global[r].filter((p) => p.resolved))]),
  ) as Record<Rarity, GradedOption[]>;
  const champions = championLetters(feeds, opts);
  const letterOf = new Map(champions.map((c) => [c.id, { letter: c.letter, outlined: c.outlined }]));

  // Pool construction works on catalog slugs; posteriors are keyed by augment id.
  const ownSeen = loadOwnChampionAugments();
  const gamePatch = structuralPatch();
  const idBySlug = new Map(catalogRows.filter((a) => a.augmentId).map((a) => [a.slug, a.augmentId as string]));
  const packs = new Map<string, ChampionPack | null>();

  function championPack(slug: string): ChampionPack | null {
    const row = buildFeed.champions[slug];
    const champ = championCatalog.get(slug);
    if (!row || !champ) return null;
    // the champion's pool as games show it: provider rows plus our own games (augment-pool.ts)
    const offered =
      observedChampionPool({ champion: slug, catalog: catalogRows, feed: buildFeed, own: ownSeen, gamePatch })?.offered ?? [];
    const sets = {} as Record<Rarity, GradedOption[]>;
    for (const r of RARITIES) {
      const listedRows = row.augments.filter((a) => a.rarity === r);
      // an augment the provider lists for this champion was offered to it, whatever its catalog status
      const ids = new Set(offered.filter((a) => a.rarity === r).map((a) => idBySlug.get(a.slug)).filter((id): id is string => !!id));
      for (const a of listedRows) if (a.augmentId) ids.add(a.augmentId);
      // letters are the tier list's (graded across all champions), not re-graded within the pool
      sets[r] = tierLists[r].filter((o) => ids.has(o.id));
    }
    const listed: Record<string, number> = {};
    for (const a of row.augments) if (a.augmentId) listed[a.augmentId] = a.appearanceRate;
    return {
      slug,
      winRate: row.winRate,
      pickRate: row.pickRate,
      letter: letterOf.get(slug)?.letter ?? null,
      letterOutlined: letterOf.get(slug)?.outlined ?? false,
      sets,
      listed,
      boots: bootsSet(row, opts),
      builds: buildOrders(row, opts),
    };
  }

  return {
    meta: {
      patch: buildFeed.patch,
      dataDate: buildFeed.dataDate,
      provider: providerLabel(buildFeed.provenance?.provider),
      volume: volume.games,
      ...(volume.note ? { volumeNote: volume.note } : {}),
      tau: TAU_ASSUMED,
      carryOver: CARRY_OVER_ENABLED,
      championWinRates: feeds.championWinRates,
      buildCaveat: COMPLETION_CAVEAT,
    },
    tierLists,
    champions,
    catalog,
    pack(slug: string) {
      if (!packs.has(slug)) packs.set(slug, championPack(slug));
      return packs.get(slug) ?? null;
    },
  };
}

export interface ChampionLetter {
  letter: Letter;
  outlined: boolean;
  /** position in the graded order, 0 = best */
  order: number;
  m: number;
  v: number;
}

let championCache: Map<string, ChampionLetter> | null | undefined;

/**
 * Champion letters against the field (the Swap check, the champions list, Home
 * and the champion page header). They grade the champions' own win rates, not
 * augment statistics, so the augment kill switch leaves them on.
 */
export function loadChampionLetters(): Map<string, ChampionLetter> | null {
  if (championCache !== undefined) return championCache;
  const buildFeed = read<{ patch: string; dataDate: string; champions: Record<string, ChampionRow> }>("champion-build-feed.json");
  const patchStarts = Object.fromEntries(
    read<{ patches?: { version: string; publishedAt?: string }[] }>("patch-metadata.json")
      .patches?.filter((p) => p.publishedAt)
      .map((p) => [p.version, p.publishedAt as string]) ?? [],
  );
  const volume = feedVolume(buildFeed, patchStarts);
  if (!volume) return (championCache = null);
  const feeds = { augmentRows: [], champions: buildFeed.champions, championWinRates: "unknown" as const };
  championCache = new Map(
    championLetters(feeds, { volume: volume.games }).map((c) => [c.id, { letter: c.letter, outlined: c.outlined, order: c.order, m: c.m, v: c.v }]),
  );
  return championCache;
}

export interface ChampionHistory {
  /** the previous patch's letter, from its last daily snapshot; null when it can't be graded */
  previous: { patch: string; letter: Letter; outlined: boolean } | null;
  /** 1-based rank range among champions, 10th to 90th percentile (rank-range.ts) */
  rank: RankRange | null;
}

let historyCache: Map<string, ChampionHistory> | null | undefined;

/**
 * Members' history for champions: last patch's letter (graded the same way,
 * from the previous patch's last snapshot and its own volume lower bound) and
 * a rank range among champions. Champion letters grade champions' own win
 * rates, so like them this stays on when the augment kill switch is off.
 */
export function loadChampionHistory(): Map<string, ChampionHistory> | null {
  if (historyCache !== undefined) return historyCache;
  const current = loadChampionLetters();
  if (!current) return (historyCache = null);
  const buildFeed = read<{ patch: string; dataDate: string; champions: Record<string, ChampionRow> }>("champion-build-feed.json");
  const patchStarts = Object.fromEntries(
    read<{ patches?: { version: string; publishedAt?: string }[] }>("patch-metadata.json")
      .patches?.filter((p) => p.publishedAt)
      .map((p) => [p.version, p.publishedAt as string]) ?? [],
  );
  const histories = Object.values(buildFeed.champions).map((c) => c.history ?? []);
  const previousPatch =
    histories
      .flat()
      .map((h) => h.patch)
      .filter((p) => comparePatch(p, buildFeed.patch) < 0)
      .sort((a, b) => comparePatch(b, a))[0] ?? null;

  let previous: Map<string, { letter: Letter; outlined: boolean }> | null = null;
  if (previousPatch) {
    const lastSnapshot = histories.flat().filter((h) => h.patch === previousPatch).map((h) => h.snapshot).sort().at(-1)!;
    const dataDate = `${lastSnapshot.slice(0, 4)}-${lastSnapshot.slice(4, 6)}-${lastSnapshot.slice(6, 8)}`;
    const volume = estimateVolume(histories, patchStarts, { patch: previousPatch, dataDate });
    if (volume) {
      const champions: Record<string, ChampionRow> = {};
      for (const [slug, c] of Object.entries(buildFeed.champions)) {
        // each champion's own last row of that patch, only if it is that final snapshot
        const row = (c.history ?? []).filter((h) => h.patch === previousPatch && h.snapshot === lastSnapshot)[0];
        if (row) champions[slug] = { ...c, winRate: row.winRate, pickRate: row.pickRate };
      }
      const feeds = { augmentRows: [], champions, championWinRates: "unknown" as const };
      previous = new Map(championLetters(feeds, { volume: volume.games }).map((c) => [c.id, { letter: c.letter, outlined: c.outlined }]));
    }
  }

  // the current set again, for its covariance (the cached letters keep m and v only)
  const volumeNow = feedVolume(buildFeed, patchStarts);
  const rows = volumeNow
    ? championLetters({ augmentRows: [], champions: buildFeed.champions, championWinRates: "unknown" }, { volume: volumeNow.games })
    : [];
  const ranks = rankRanges(rows.map((r) => ({ id: r.id, m: r.m, v: r.v })), { cov: rows[0]?.cov });
  historyCache = new Map(
    [...current.keys()].map((slug) => {
      const p = previous?.get(slug);
      return [slug, { previous: p && previousPatch ? { patch: previousPatch, ...p } : null, rank: ranks.get(slug) ?? null }];
    }),
  );
  return historyCache;
}

/** Whether this patch's rows predate the patch (then they are last patch's totals under a new label; movers.ts). */
export function loadPatchState(): { predates: boolean; days: number | null } {
  const buildFeed = read<{ patch: string; dataDate: string }>("champion-build-feed.json");
  const patchStarts = Object.fromEntries(
    read<{ patches?: { version: string; publishedAt?: string }[] }>("patch-metadata.json")
      .patches?.filter((p) => p.publishedAt)
      .map((p) => [p.version, p.publishedAt as string]) ?? [],
  );
  return patchDataState(buildFeed.dataDate, patchStarts[buildFeed.patch]);
}

/**
 * Champion + augment measured statistics.
 *
 * Server-only: reads the internal champion build feed. This module is the
 * truth boundary between provider rows and product surfaces:
 *
 * - winRate is exposed only when the feed establishes champion-specific
 *   semantics and the row carries a self-consistent wins/games denominator;
 * - appearanceRate stays a separately named measurement. It is never called
 *   pick rate while its denominator is unconfirmed;
 * - unresolved provider identities remain in rows for provenance/coverage,
 *   but have augmentId = null and therefore cannot masquerade as another card;
 * - the augment-statistics kill switch removes the whole surface.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";

const DATA = path.join(process.cwd(), "data", "internal");
const RATE_TOLERANCE_PCT = 0.06;

type PairRow = {
  sourceSlug: string;
  augmentId?: string | null;
  sourceKey?: string | null;
  name?: string;
  rarity?: string;
  population?: string | null;
  appearanceRate?: number | null;
  winRate?: number | null;
  games?: number | null;
  wins?: number | null;
};

export type ChampionAugmentPairStat = {
  sourceSlug: string;
  augmentId: string | null;
  sourceKey: string | null;
  name: string | null;
  rarity: string | null;
  population: string | null;
  /** True champion+augment WR, percent. Null unless denominator-backed. */
  winRate: number | null;
  wins: number | null;
  games: number | null;
  /**
   * Provider pair appearance measurement, percent.
   * This is deliberately not named pickRate: its denominator is not confirmed.
   */
  appearanceRate: number | null;
};

export type ChampionAugmentPairStats = {
  patch: string;
  dataDate: string;
  provider: string | null;
  winRateSemantics: string;
  appearanceRateStatus: string;
  appearanceRateMeaning: string | null;
  rows: ChampionAugmentPairStat[];
};

export type ChampionPairFeed = {
  patch?: string;
  dataDate?: string;
  provenance?: { provider?: string };
  semantics?: { "augments[].winRate"?: { status?: string } };
  units?: { appearanceRate?: { status?: string; meaning?: string | null } };
  champions?: Record<string, { augments?: PairRow[] }>;
};

function measuredOutcome(
  row: PairRow,
  semantics: string,
): Pick<ChampionAugmentPairStat, "winRate" | "wins" | "games"> {
  if (semantics !== "champion-specific") return { winRate: null, wins: null, games: null };
  const { winRate, wins, games } = row;
  if (
    typeof winRate !== "number" ||
    typeof wins !== "number" ||
    typeof games !== "number" ||
    !Number.isFinite(winRate) ||
    !Number.isInteger(wins) ||
    !Number.isInteger(games) ||
    games <= 0 ||
    wins < 0 ||
    wins > games
  ) {
    return { winRate: null, wins: null, games: null };
  }
  const fromCounts = (100 * wins) / games;
  if (Math.abs(fromCounts - winRate) > RATE_TOLERANCE_PCT) {
    return { winRate: null, wins: null, games: null };
  }
  return { winRate, wins, games };
}

/** Pure constructor, kept exported so the truth boundary can be regression-tested. */
export function buildChampionAugmentPairStats(
  feed: ChampionPairFeed,
  championSlug: string,
): ChampionAugmentPairStats | null {
  const champion = feed.champions?.[championSlug];
  if (!champion || typeof feed.patch !== "string" || typeof feed.dataDate !== "string") return null;

  const semantics = feed.semantics?.["augments[].winRate"]?.status ?? "unknown";
  const appearance = feed.units?.appearanceRate;
  const rows = (champion.augments ?? []).map((row): ChampionAugmentPairStat => ({
    sourceSlug: row.sourceSlug,
    augmentId: typeof row.augmentId === "string" ? row.augmentId : null,
    sourceKey: typeof row.sourceKey === "string" ? row.sourceKey : null,
    name: typeof row.name === "string" ? row.name : null,
    rarity: typeof row.rarity === "string" ? row.rarity : null,
    population: typeof row.population === "string" ? row.population : null,
    ...measuredOutcome(row, semantics),
    appearanceRate:
      typeof row.appearanceRate === "number" && Number.isFinite(row.appearanceRate)
        ? row.appearanceRate
        : null,
  }));

  return {
    patch: feed.patch,
    dataDate: feed.dataDate,
    provider: feed.provenance?.provider ?? null,
    winRateSemantics: semantics,
    appearanceRateStatus: appearance?.status ?? "unknown",
    appearanceRateMeaning: typeof appearance?.meaning === "string" ? appearance.meaning : null,
    rows,
  };
}

function readFeed(): ChampionPairFeed | null {
  try {
    return JSON.parse(
      readFileSync(path.join(DATA, "champion-build-feed.json"), "utf-8"),
    ) as ChampionPairFeed;
  } catch {
    return null;
  }
}

/** Server-side reader for Champion/member surfaces. */
export function loadChampionAugmentPairStats(
  championSlug: string,
): ChampionAugmentPairStats | null {
  if (!augmentStatsEnabled()) return null;
  const feed = readFeed();
  return feed ? buildChampionAugmentPairStats(feed, championSlug) : null;
}

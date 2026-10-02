/**
 * Champion + augment measured statistics.
 *
 * Server-only: reads the internal champion build feed. This module is the
 * truth boundary between provider rows and product surfaces:
 *
 * - winRate is exposed only when the feed establishes champion-specific
 *   semantics and the row carries a self-consistent wins/games denominator,
 *   together with the population, patch and date it measured;
 * - a champion surface prints the champion's own WR or none, and the WR across
 *   all champions only under its own label (championAugmentWinRates);
 * - appearanceRate stays a separately named measurement. It is never called
 *   pick rate while its denominator is unconfirmed;
 * - unresolved provider identities remain in rows for provenance/coverage,
 *   but have augmentId = null and therefore cannot masquerade as another card;
 * - the augment-statistics kill switch removes the whole surface.
 */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";

const DATA = path.join(process.cwd(), "data", "internal");

/** Places after the point in x's shortest form, the form the feed's JSON holds. */
function places(x: number): number {
  const [digits, exponent = "0"] = String(x).split("e");
  return Math.max(0, (digits.split(".")[1]?.length ?? 0) - Number(exponent));
}

/**
 * How far wins/games may sit from a published WR: half a unit in the last place it is published to, at two places
 * at least (52.34 is exact to 0.005 points), plus float slack. The verifier's tolerance (scripts/aramgg_verify.py).
 */
const rateTolerance = (winRate: number): number => 0.5 * 10 ** -Math.max(2, places(winRate)) + 1e-9;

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
  winRatePopulation?: string | null;
  winRatePatch?: string | null;
  winRateDate?: string | null;
  winRateGeneratedAt?: string | null;
  winRateMinimumGames?: number | null;
};

export type ChampionAugmentPairStat = {
  sourceSlug: string;
  augmentId: string | null;
  sourceKey: string | null;
  name: string | null;
  rarity: string | null;
  /** The provider's ranking/appearance population: not the win rate's (winRatePopulation). */
  appearancePopulation: string | null;
  /** True champion+augment WR, percent. Null unless denominator-backed. */
  winRate: number | null;
  wins: number | null;
  games: number | null;
  /** What winRate measured. Null with it, or when the row states none. */
  winRatePopulation: string | null;
  winRatePatch: string | null;
  winRateDate: string | null;
  /** When the provider generated winRate, and the fewest games it publishes a pair WR for. */
  winRateGeneratedAt: string | null;
  winRateMinimumGames: number | null;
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

type OutcomeField = "winRate" | "wins" | "games" | "winRatePopulation" | "winRatePatch" | "winRateDate" | "winRateGeneratedAt" | "winRateMinimumGames";
export type PairOutcome = Pick<ChampionAugmentPairStat, OutcomeField>;
const NO_OUTCOME: PairOutcome = {
  winRate: null, wins: null, games: null, winRatePopulation: null, winRatePatch: null, winRateDate: null,
  winRateGeneratedAt: null, winRateMinimumGames: null,
};
const text = (x: unknown): string | null => (typeof x === "string" ? x : null);

/** The row's measured outcome, or none: the one test of "measured" every champion surface and synergy share. */
export function measuredOutcome(row: Pick<PairRow, OutcomeField>, semantics: string | undefined): PairOutcome {
  if (semantics !== "champion-specific") return NO_OUTCOME;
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
    return NO_OUTCOME;
  }
  const fromCounts = (100 * wins) / games;
  if (Math.abs(fromCounts - winRate) > rateTolerance(winRate)) {
    return NO_OUTCOME;
  }
  return {
    winRate,
    wins,
    games,
    winRatePopulation: text(row.winRatePopulation),
    winRatePatch: text(row.winRatePatch),
    winRateDate: text(row.winRateDate),
    winRateGeneratedAt: text(row.winRateGeneratedAt),
    winRateMinimumGames: Number.isInteger(row.winRateMinimumGames) ? (row.winRateMinimumGames as number) : null,
  };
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
    appearancePopulation: text(row.population),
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

/** The WR a champion surface prints beside an augment, and whose games it measured. */
export type DisplayWinRate =
  | {
      scope: "champion"; value: number; wins: number; games: number;
      population: string | null; patch: string | null; date: string | null; generatedAt: string | null; minimumGames: number | null;
    }
  /** across all champions: the caller labels it so */
  | { scope: "global"; value: number }
  | { scope: "unavailable" };

const UNAVAILABLE: DisplayWinRate = { scope: "unavailable" };

/**
 * Pure. Under champion-specific semantics, the champion's own denominator-backed
 * pair WR or nothing: never the WR across all champions in its place. Otherwise
 * (no feed, or champion rows that are not the champion's own) the WR across all
 * champions, scoped "global" so the caller labels it as such. The feed's stated
 * semantics decide, never its provider.
 */
export function championAugmentWinRates(
  feed: ChampionPairFeed | null,
  championSlug: string,
): (augmentId: string, globalWr: number | null) => DisplayWinRate {
  if (feed?.semantics?.["augments[].winRate"]?.status !== "champion-specific") {
    return (_, globalWr) => (globalWr != null ? { scope: "global", value: globalWr } : UNAVAILABLE);
  }
  const own = new Map<string, DisplayWinRate>();
  for (const r of buildChampionAugmentPairStats(feed, championSlug)?.rows ?? []) {
    if (!r.augmentId) continue;
    // two rows for one augment: which is the champion's is unknown, so neither is shown
    own.set(
      r.augmentId,
      own.has(r.augmentId) || r.winRate == null || r.wins == null || r.games == null
        ? UNAVAILABLE
        : {
            scope: "champion", value: r.winRate, wins: r.wins, games: r.games, population: r.winRatePopulation,
            patch: r.winRatePatch, date: r.winRateDate, generatedAt: r.winRateGeneratedAt, minimumGames: r.winRateMinimumGames,
          },
    );
  }
  return (augmentId) => own.get(augmentId) ?? UNAVAILABLE;
}

let cached: { mtime: number; feed: ChampionPairFeed | null } | undefined;

/** Re-read when the feed file changes: it is large, and a member page reads it per request. */
function readFeed(): ChampionPairFeed | null {
  const file = path.join(DATA, "champion-build-feed.json");
  try {
    const mtime = statSync(file).mtimeMs;
    if (cached?.mtime !== mtime) cached = { mtime, feed: JSON.parse(readFileSync(file, "utf-8")) as ChampionPairFeed };
    return cached.feed;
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

/** Server-side: the WR lookup for a champion page. With the kill switch off there is none to show. */
export function loadChampionAugmentWinRates(
  championSlug: string,
): (augmentId: string, globalWr: number | null) => DisplayWinRate {
  if (!augmentStatsEnabled()) return () => UNAVAILABLE;
  return championAugmentWinRates(readFeed(), championSlug);
}

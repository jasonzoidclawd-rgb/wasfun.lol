import { readFileSync } from "node:fs";
import path from "node:path";
import { loadBuildFeed } from "@/lib/data/build-feed";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { tierLetter } from "@/lib/stats/tier-letter";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { computeChampionBuilds, type ChampionBuilds, type FeedBuilds } from "@/lib/champions/champion-builds";
import { computeChampionLoadout, type ChampionLoadout, type FeedLoadout, type SpellCatalogRow } from "@/lib/champions/champion-loadout";

/**
 * Everything the statistics provider publishes about one champion beyond its
 * header win and pick rate, read from the build feed (data/internal, server
 * only; nothing here goes to public/data):
 *
 *   - performance: per-game averages (KDA, damage, healing, gold, …), each
 *     placed on the spread of every champion's value, plus games, side win
 *     rates and the provider's high-rank bracket;
 *   - augments: every augment the champion took, with the champion's own win
 *     rate, pick rate and games, its lift over the champion's own win rate,
 *     the provider's tier, the picks it can be offered at, the high-rank win
 *     rate and the per-pick split;
 *   - builds: the champion's item builds (champion-builds.ts);
 *   - loadout: summoner spell pairs, skill max orders and augment pairs
 *     (champion-loadout.ts; the pairs go with the kill switch).
 *
 * Public on champion pages (owner decision 2026-10-13, "Everyone"; Riot policy
 * 7D stays an owner-accepted risk). The augment table needs champion-specific
 * rates (feed semantics) and goes with the augment-stats kill switch; the
 * performance numbers are not augment statistics.
 */

type Bracket = { winRate?: number | null; pickRate?: number | null; games?: number | null; sourceTier?: number | null };
type Sides = { blue?: number | null; red?: number | null };
type FeedAugment = {
  augmentId?: string | null;
  winRate?: number | null;
  appearanceRate?: number | null;
  games?: number | null;
  sourceTier?: number | null;
  availableStages?: number[];
  high?: Bracket;
  stages?: Record<string, { winRate?: number | null; pickRate?: number | null; games?: number | null }>;
};
type FeedChampion = FeedLoadout & {
  winRate?: number | null;
  pickRate?: number | null;
  games?: number | null;
  sourceRank?: number | null;
  sourceTier?: number | null;
  sideWinRate?: Sides;
  profile?: Record<string, number>;
  high?: Bracket;
  augments?: FeedAugment[];
  builds?: FeedBuilds;
};
export type ChampionStatsFeed = {
  provenance?: { provider?: unknown };
  semantics?: { "augments[].winRate"?: { status?: string } };
  profileUnits?: Record<string, string>;
  champions: Record<string, FeedChampion>;
};

export { tierLetter };

/** Display order; a field the feed lacks is skipped, a field not listed here is not shown. */
export const PROFILE_ORDER = [
  "kda", "kills", "deaths", "assists", "killParticipation", "multikills",
  "damageToChampions", "damageShare", "damageDealtToTurrets", "damageGoldEfficiency",
  "damageTaken", "damageSelfMitigated", "healsOnTeammates", "damageShieldedOnTeammates", "timeCcingOthers",
  "goldEarned", "cs", "gameDuration",
] as const;
export type ProfileKey = (typeof PROFILE_ORDER)[number];

export type ProfileStat = {
  key: ProfileKey;
  unit: string | null;
  value: number;
  /** games-weighted average over every champion with the field */
  average: number;
  /** 1 = highest value */
  rank: number;
  count: number;
  values: number[];
};

export type ChampionPerformance = {
  provider: string | null;
  games: number | null;
  rank: number | null;
  count: number;
  sides: { blue: number | null; red: number | null } | null;
  high: { wr: number; pr: number | null; games: number; tier: string | null } | null;
  stats: ProfileStat[];
};

export type ChampionAugmentRow = {
  augmentId: string;
  wr: number;
  pr: number | null;
  games: number;
  /** the champion's own win rate with the augment minus its win rate overall, points */
  lift: number | null;
  tier: string | null;
  picks: number[];
  highWr: number | null;
  highGames: number | null;
  /** pick → the same row at that pick */
  stages: Record<string, { wr: number; pr: number | null; games: number }>;
};

export type ChampionAugmentTable = { championWr: number | null; rows: ChampionAugmentRow[] };

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const providerOf = (feed: ChampionStatsFeed) => (typeof feed.provenance?.provider === "string" ? feed.provenance.provider : null);

export function computeChampionPerformance(feed: ChampionStatsFeed, slug: string): ChampionPerformance | null {
  const champ = feed.champions[slug];
  if (!champ) return null;
  const all = Object.values(feed.champions);
  const stats: ProfileStat[] = [];
  for (const key of PROFILE_ORDER) {
    const value = champ.profile?.[key];
    if (!num(value)) continue;
    let weighted = 0;
    let weight = 0;
    const values: number[] = [];
    for (const c of all) {
      const v = c.profile?.[key];
      if (!num(v)) continue;
      values.push(v);
      const w = num(c.games) && c.games > 0 ? c.games : 1;
      weighted += v * w;
      weight += w;
    }
    const rank = 1 + values.filter((v) => v > value).length;
    stats.push({ key, unit: feed.profileUnits?.[key] ?? null, value, average: weighted / weight, rank, count: values.length, values });
  }
  const blue = num(champ.sideWinRate?.blue) ? champ.sideWinRate.blue : null;
  const red = num(champ.sideWinRate?.red) ? champ.sideWinRate.red : null;
  const high = champ.high && num(champ.high.winRate) && num(champ.high.games)
    ? { wr: champ.high.winRate, pr: num(champ.high.pickRate) ? champ.high.pickRate : null, games: champ.high.games, tier: tierLetter(champ.high.sourceTier) }
    : null;
  if (stats.length === 0 && blue === null && red === null && !high) return null;
  return {
    provider: providerOf(feed),
    games: num(champ.games) ? champ.games : null,
    rank: num(champ.sourceRank) ? champ.sourceRank : null,
    count: all.length,
    sides: blue === null && red === null ? null : { blue, red },
    high,
    stats,
  };
}

export function computeChampionAugmentTable(feed: ChampionStatsFeed, slug: string): ChampionAugmentTable | null {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return null;
  const champ = feed.champions[slug];
  if (!champ?.augments?.length) return null;
  const championWr = num(champ.winRate) ? champ.winRate : null;
  const rows: ChampionAugmentRow[] = [];
  for (const r of champ.augments) {
    if (!r.augmentId || !num(r.winRate) || !num(r.games)) continue;
    const stages: ChampionAugmentRow["stages"] = {};
    for (const [pick, cell] of Object.entries(r.stages ?? {})) {
      if (num(cell?.winRate) && num(cell.games)) stages[pick] = { wr: cell.winRate, pr: num(cell.pickRate) ? cell.pickRate : null, games: cell.games };
    }
    rows.push({
      augmentId: r.augmentId,
      wr: r.winRate,
      pr: num(r.appearanceRate) ? r.appearanceRate : null,
      games: r.games,
      lift: championWr === null ? null : Math.round((r.winRate - championWr) * 100) / 100,
      tier: tierLetter(r.sourceTier),
      picks: (r.availableStages ?? []).filter(num),
      highWr: num(r.high?.winRate) ? r.high.winRate : null,
      highGames: num(r.high?.games) ? r.high.games : null,
      stages,
    });
  }
  return rows.length ? { championWr, rows } : null;
}

// Literal paths, one per file: Vercel's file tracer bundles only what it can resolve (the build feed's is in build-feed.ts).
function parseOrNull<T>(read: () => string): T | null {
  try {
    return JSON.parse(read());
  } catch {
    return null;
  }
}

const readFeed = () => loadBuildFeed<ChampionStatsFeed>();

/** The summoner spell catalog (scripts/scrape_summoner_spells.py); empty until the pipeline first writes it. */
export function loadSummonerSpells(): SpellCatalogRow[] {
  const doc = parseOrNull<{ spells?: SpellCatalogRow[] }>(() =>
    readFileSync(path.join(process.cwd(), "data", "internal", "summoner-spells.json"), "utf-8"),
  );
  return Array.isArray(doc?.spells) ? doc.spells : [];
}

/** Only the champion's augment table (search descriptions); null with the kill switch. */
export function loadChampionAugmentTable(slug: string): ChampionAugmentTable | null {
  const feed = readFeed();
  return feed?.champions && augmentStatsEnabled() ? computeChampionAugmentTable(feed, slug) : null;
}

export function loadChampionStatsDetail(slug: string): {
  performance: ChampionPerformance | null;
  augments: ChampionAugmentTable | null;
  builds: ChampionBuilds | null;
  loadout: ChampionLoadout | null;
} {
  const feed = readFeed();
  if (!feed?.champions) return { performance: null, augments: null, builds: null, loadout: null };
  return {
    performance: computeChampionPerformance(feed, slug),
    augments: augmentStatsEnabled() ? computeChampionAugmentTable(feed, slug) : null,
    builds: computeChampionBuilds(feed.champions[slug]?.builds, PICK_MIN_GAMES, { augmentStats: augmentStatsEnabled() }),
    loadout: computeChampionLoadout(feed.champions[slug], PICK_MIN_GAMES, { augmentStats: augmentStatsEnabled() }),
  };
}

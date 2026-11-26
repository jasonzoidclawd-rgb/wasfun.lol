import { loadBuildFeed } from "@/lib/data/build-feed";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";

/**
 * Who should take an augment: each champion's own win rate with it, from the
 * same build-feed rows champion pages already show (owner decision
 * 2026-10-13), turned around to list champions per augment. Public on augment
 * pages (owner decision 2026-10-28, card A "who should take it, for everyone"),
 * where it replaces the members' synergy button. Pure `computeAugmentChampions`,
 * file-reading `loadAugmentChampions` (off with the augment-stats kill switch).
 */

type Cell = { winRate?: number | null; games?: number | null };
type Row = { augmentId?: string | null; winRate?: number | null; games?: number | null; stages?: Record<string, Cell> };
export type AugmentChampionsFeed = {
  semantics?: { "augments[].winRate"?: { status?: string } };
  champions: Record<string, { augments?: Row[] }>;
};

export type ChampionPairRow = { slug: string; wr: number; lift: number };
/** share: percent of this augment's picks made at that pick; wr null below the data floor */
export type PickRound = { pick: number; share: number; wr: number | null };
export type AugmentChampions =
  | { available: false; reason: "kill-switch" | "no-stats" | "no-champion-rates" | "no-pairs" }
  /**
   * offered: champions with a row for the augment, i.e. the ones it was offered to and taken by;
   * strongCount / weakCount: every qualifying champion on each side, before the lists are cut
   */
  | {
      available: true;
      baseline: number;
      offered: number;
      strongCount: number;
      weakCount: number;
      best: ChampionPairRow[];
      worst: ChampionPairRow[];
      rounds: PickRound[];
    };

/** Champions listed as "strong with" and "weak with" to everyone (a short list, Jason 2026-10-28; 5 per side so search visitors get a fuller page). */
export const BEST_SHOWN = 5;
export const WORST_SHOWN = 5;
/** Rows per side once a visitor signs in. */
export const SIGNED_IN_SHOWN = 10;

const round1 = (x: number) => Math.round(x * 10) / 10;

/** The pick with the highest win rate, only when it beats the augment overall by half a point or more. */
export function bestPickRound(rounds: readonly PickRound[], baseline: number): PickRound | null {
  const best = rounds.reduce<PickRound | null>((b, r) => (r.wr != null && (b?.wr == null || r.wr > b.wr) ? r : b), null);
  return best && best.wr! - baseline >= 0.5 ? best : null;
}

/**
 * Only champions the augment was offered to carry a row (a champion-restricted
 * augment has rows for just its champions). Among those with enough games,
 * "strong with" are the highest actual win rates above the augment's
 * all-champion rate, "weak with" the lowest below it. Pairs under the
 * "not enough data" floor are left out.
 */
export function computeAugmentChampions(
  feed: AugmentChampionsFeed,
  augmentId: string,
  globalWr: number | null,
  { minGames = PICK_MIN_GAMES, best = BEST_SHOWN, worst = WORST_SHOWN }: { minGames?: number; best?: number; worst?: number } = {},
): AugmentChampions {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return { available: false, reason: "no-champion-rates" };
  const pairs: { slug: string; wr: number; games: number }[] = [];
  let offered = 0;
  const byPick = new Map<number, { games: number; wins: number; rated: number }>();
  for (const [slug, champion] of Object.entries(feed.champions)) {
    const row = champion.augments?.find((a) => a.augmentId === augmentId);
    if (!row) continue;
    offered++;
    if (typeof row.winRate === "number" && typeof row.games === "number" && row.games >= minGames) {
      pairs.push({ slug, wr: row.winRate, games: row.games });
    }
    for (const [label, cell] of Object.entries(row.stages ?? {})) {
      const pick = Number(label);
      if (!Number.isInteger(pick) || pick < 1 || typeof cell?.games !== "number" || cell.games <= 0) continue;
      const acc = byPick.get(pick) ?? { games: 0, wins: 0, rated: 0 };
      acc.games += cell.games;
      if (typeof cell.winRate === "number") {
        acc.wins += (cell.winRate / 100) * cell.games;
        acc.rated += cell.games;
      }
      byPick.set(pick, acc);
    }
  }
  if (pairs.length === 0) return { available: false, reason: "no-pairs" };

  const pooled = (100 * pairs.reduce((s, p) => s + (p.wr / 100) * p.games, 0)) / pairs.reduce((s, p) => s + p.games, 0);
  const baseline = globalWr ?? round1(pooled);
  const row = (p: { slug: string; wr: number }): ChampionPairRow => ({ slug: p.slug, wr: p.wr, lift: round1(p.wr - baseline) });
  const strong = pairs.filter((p) => p.wr > baseline);
  const weak = pairs.filter((p) => p.wr < baseline);
  const bestRows = strong
    .sort((a, b) => b.wr - a.wr || b.games - a.games)
    .slice(0, best)
    .map(row);
  const worstRows = weak
    .sort((a, b) => a.wr - b.wr || b.games - a.games)
    .slice(0, worst)
    .map(row);

  const total = [...byPick.values()].reduce((s, c) => s + c.games, 0);
  const rounds: PickRound[] = total
    ? [...byPick.entries()]
        .sort(([a], [b]) => a - b)
        .map(([pick, c]) => ({
          pick,
          share: round1((100 * c.games) / total),
          wr: c.rated >= minGames ? round1((100 * c.wins) / c.rated) : null,
        }))
    : [];
  return { available: true, baseline, offered, strongCount: strong.length, weakCount: weak.length, best: bestRows, worst: worstRows, rounds };
}

export function loadAugmentChampions(augmentId: string, globalWr: number | null, shown?: number): AugmentChampions {
  if (!augmentStatsEnabled()) return { available: false, reason: "kill-switch" };
  const feed = loadBuildFeed<AugmentChampionsFeed>();
  if (!feed) return { available: false, reason: "no-stats" };
  return computeAugmentChampions(feed, augmentId, globalWr, shown ? { best: shown, worst: shown } : {});
}

/** byId: how many champions have a row; championsById: which ones (feed keys = site champion slugs) */
export type OfferedCounts = { roster: number; byId: Map<string, number>; championsById: Map<string, string[]> };

/** How many champions have a row for each augment, out of the champions the feed covers. */
export function offeredCounts(feed: AugmentChampionsFeed): OfferedCounts | null {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return null;
  const byId = new Map<string, number>();
  const championsById = new Map<string, string[]>();
  const champions = Object.entries(feed.champions);
  for (const [slug, champion] of champions) {
    for (const row of champion.augments ?? []) {
      if (!row.augmentId) continue;
      byId.set(row.augmentId, (byId.get(row.augmentId) ?? 0) + 1);
      const list = championsById.get(row.augmentId) ?? [];
      if (!list.includes(slug)) list.push(slug);
      championsById.set(row.augmentId, list);
    }
  }
  return { roster: champions.length, byId, championsById };
}

/**
 * The number of champions a champion-restricted augment goes to (Jeweled
 * Bracelet: 26 of 173), shown where the page would otherwise say "Any
 * champion". Only when at most half the champions get it: just under the full
 * roster (BEES!!!: 171) can be a champion short on games, and saying so would
 * label most augments. Null too when the augment has too few games overall for
 * a missing row to mean "not offered".
 */
export function restrictedTo(counts: OfferedCounts | null, augmentId: string | null | undefined, thin: boolean): number | null {
  if (!counts || !augmentId || thin) return null;
  const n = counts.byId.get(augmentId);
  return n && n * 2 <= counts.roster ? n : null;
}

/**
 * The champions behind restrictedTo's count (Spin To Win: the 25 of 173 that
 * took it), sorted, under the same conditions: null whenever the count is not
 * shown. A row means a champion took the augment in the provider's games; it
 * says nothing about which of its abilities the effect uses.
 */
export function restrictedChampions(counts: OfferedCounts | null, augmentId: string | null | undefined, thin: boolean): string[] | null {
  if (restrictedTo(counts, augmentId, thin) == null) return null;
  return [...(counts!.championsById.get(augmentId!) ?? [])].sort();
}

let offeredCache: { feed: unknown; counts: OfferedCounts | null } | null = null;

export function loadOfferedCounts(): OfferedCounts | null {
  if (!augmentStatsEnabled()) return null;
  const feed = loadBuildFeed<AugmentChampionsFeed>();
  if (!feed) return null;
  if (offeredCache?.feed !== feed) offeredCache = { feed, counts: offeredCounts(feed) };
  return offeredCache.counts;
}

/** Riot's champion classes, as the tier list filters name them. */
export const ROLES = ["assassin", "fighter", "mage", "marksman", "support", "tank"] as const;
export type Role = (typeof ROLES)[number];
/** wr: the role's pooled win rate with the augment; top: its champions with the highest win rate on it */
export type RoleRow = { role: Role; wr: number; lift: number; champions: number; top: string[] };
/** Champions named per role ("代表英雄"), like a build guide's "assassins: Ekko, Talon, Zed". */
export const ROLE_CHAMPIONS_SHOWN = 3;
/** Roles closer than this (points) read as "about the same on every role". */
export const ROLE_EVEN_SPREAD = 1;

/**
 * An augment by role: champions grouped by their primary class (first tag),
 * each role's win rate pooled by games over its champions above the data
 * floor, best role first. The same rows "who should take it" uses, so a role
 * line never says more than the champion lists already do.
 */
export function computeAugmentRoles(
  feed: AugmentChampionsFeed,
  augmentId: string,
  baseline: number,
  roleOf: (slug: string) => string | undefined,
  { minGames = PICK_MIN_GAMES, shown = ROLE_CHAMPIONS_SHOWN }: { minGames?: number; shown?: number } = {},
): RoleRow[] {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return [];
  const byRole = new Map<Role, { slug: string; wr: number; games: number }[]>();
  for (const [slug, champion] of Object.entries(feed.champions)) {
    const role = roleOf(slug) as Role | undefined;
    if (!role || !ROLES.includes(role)) continue;
    const row = champion.augments?.find((a) => a.augmentId === augmentId);
    if (!row || typeof row.winRate !== "number" || typeof row.games !== "number" || row.games < minGames) continue;
    byRole.set(role, [...(byRole.get(role) ?? []), { slug, wr: row.winRate, games: row.games }]);
  }
  return [...byRole.entries()]
    .map(([role, rows]) => {
      const games = rows.reduce((s, r) => s + r.games, 0);
      const wr = round1(rows.reduce((s, r) => s + r.wr * r.games, 0) / games);
      const top = [...rows].sort((a, b) => b.wr - a.wr || b.games - a.games).slice(0, shown).map((r) => r.slug);
      return { role, wr, lift: round1(wr - baseline), champions: rows.length, top };
    })
    .sort((a, b) => b.wr - a.wr || b.champions - a.champions);
}

/**
 * The champions that play an augment most, by the provider's game count with
 * it (no rate is read or shown), for the augment page's first-screen next step:
 * their build plans. Only when the feed's rows are each champion's own.
 */
export function mostPlayedChampions(feed: AugmentChampionsFeed, augmentId: string, count: number, minGames: number): string[] {
  if (feed.semantics?.["augments[].winRate"]?.status !== "champion-specific") return [];
  const rows: { slug: string; games: number }[] = [];
  for (const [slug, champion] of Object.entries(feed.champions)) {
    const row = champion.augments?.find((r) => r.augmentId === augmentId);
    if (typeof row?.games === "number" && row.games >= minGames) rows.push({ slug, games: row.games });
  }
  return rows.sort((a, b) => b.games - a.games || a.slug.localeCompare(b.slug)).slice(0, count).map((r) => r.slug);
}

/** mostPlayedChampions from the build feed; nothing with the augment-stats kill switch on. */
export function loadMostPlayedChampions(augmentId: string, count = 3): string[] {
  if (!augmentStatsEnabled()) return [];
  const feed = loadBuildFeed<AugmentChampionsFeed>();
  return feed ? mostPlayedChampions(feed, augmentId, count, PICK_MIN_GAMES) : [];
}

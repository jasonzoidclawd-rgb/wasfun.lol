import type { MemberGameRow } from "./rows";

// The season recap of one member's collected games: every number is a count
// or a sum over that member's own rows. A measure only some uploads carry is
// summed over the games that carry it and says how many those were; with none
// it is null, which the page shows as a gap.

export type RecapGame = Omit<MemberGameRow, "user_id">;

export interface Covered {
  value: number;
  /** Games the value was summed over. */
  games: number;
}

export interface ChampionLine {
  slug: string;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
}

export interface RecordLine {
  value: number;
  champion: string;
  gameHash: string;
}

export interface Recap {
  games: number;
  wins: number;
  losses: number;
  /** 0..1 */
  winRate: number;
  kills: number;
  deaths: number;
  assists: number;
  /** (kills + assists) / deaths; null with no deaths, where the ratio has no value. */
  kda: number | null;
  multikills: { double: number; triple: number; quadra: number; penta: number; games: number } | null;
  secondsPlayed: number;
  damage: number;
  /** Share of the member's teams' damage to champions, 0..1; null when the teams dealt none. */
  damageShare: number | null;
  /** Share of the member's teams' kills the member killed or assisted, 0..1. */
  killParticipation: number | null;
  /** Games where the member dealt the most damage to champions of all ten players. */
  topDamageGames: number;
  gold: Covered | null;
  damageTaken: Covered | null;
  champions: ChampionLine[];
  /** Augments by how many games the member ended with them, most first. */
  augments: Array<{ slug: string; games: number }>;
  /** Augment screens the overlay saw, and how many of them were rerolled at least once. */
  picks: { screens: number; rerolled: number } | null;
  records: {
    kills: RecordLine | null;
    damage: RecordLine | null;
    assists: RecordLine | null;
    longest: RecordLine | null;
    crit: RecordLine | null;
  };
  patches: string[];
}

const comparePatch = (a: string, b: string): number => {
  const [am, an] = a.split(".").map(Number);
  const [bm, bn] = b.split(".").map(Number);
  return am - bm || an - bn;
};

function covered(games: RecapGame[], pick: (g: RecapGame) => number | null): Covered | null {
  let value = 0;
  let count = 0;
  for (const game of games) {
    const n = pick(game);
    if (n === null) continue;
    value += n;
    count += 1;
  }
  return count === 0 ? null : { value, games: count };
}

function record(games: RecapGame[], pick: (g: RecapGame) => number | null): RecordLine | null {
  let best: RecordLine | null = null;
  for (const game of games) {
    const value = pick(game);
    if (value === null || value <= 0) continue;
    if (!best || value > best.value) best = { value, champion: game.champion_slug, gameHash: game.game_hash };
  }
  return best;
}

/** Null for no games: a recap of nothing has no numbers to show. */
export function buildRecap(games: RecapGame[]): Recap | null {
  if (games.length === 0) return null;
  const sum = (pick: (g: RecapGame) => number) => games.reduce((total, g) => total + pick(g), 0);
  const wins = games.filter((g) => g.won).length;
  const kills = sum((g) => g.kills);
  const deaths = sum((g) => g.deaths);
  const assists = sum((g) => g.assists);
  const damage = sum((g) => g.damage_to_champions);
  const teamDamage = sum((g) => g.team_damage);
  const teamKills = sum((g) => g.team_kills);

  const withMultikills = games.filter((g) => g.double_kills !== null);
  const multi = (pick: (g: RecapGame) => number | null) => withMultikills.reduce((total, g) => total + (pick(g) ?? 0), 0);

  const byChampion = new Map<string, ChampionLine>();
  for (const game of games) {
    const line = byChampion.get(game.champion_slug) ?? { slug: game.champion_slug, games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, damage: 0 };
    line.games += 1;
    line.wins += game.won ? 1 : 0;
    line.kills += game.kills;
    line.deaths += game.deaths;
    line.assists += game.assists;
    line.damage += game.damage_to_champions;
    byChampion.set(game.champion_slug, line);
  }

  const byAugment = new Map<string, number>();
  for (const game of games) {
    for (const slug of new Set(game.augment_slugs)) byAugment.set(slug, (byAugment.get(slug) ?? 0) + 1);
  }

  const screens = games.flatMap((g) => g.picks ?? []);

  return {
    games: games.length,
    wins,
    losses: games.length - wins,
    winRate: wins / games.length,
    kills,
    deaths,
    assists,
    kda: deaths === 0 ? null : (kills + assists) / deaths,
    multikills:
      withMultikills.length === 0
        ? null
        : {
            double: multi((g) => g.double_kills),
            triple: multi((g) => g.triple_kills),
            quadra: multi((g) => g.quadra_kills),
            penta: multi((g) => g.penta_kills),
            games: withMultikills.length,
          },
    secondsPlayed: sum((g) => g.duration_seconds),
    damage,
    damageShare: teamDamage > 0 ? damage / teamDamage : null,
    killParticipation: teamKills > 0 ? (kills + assists) / teamKills : null,
    topDamageGames: games.filter((g) => g.damage_rank === 1).length,
    gold: covered(games, (g) => g.gold_earned),
    damageTaken: covered(games, (g) => g.damage_taken),
    champions: [...byChampion.values()].sort((a, b) => b.games - a.games || b.damage - a.damage || a.slug.localeCompare(b.slug)),
    augments: [...byAugment.entries()]
      .map(([slug, count]) => ({ slug, games: count }))
      .sort((a, b) => b.games - a.games || a.slug.localeCompare(b.slug)),
    picks: screens.length === 0 ? null : { screens: screens.length, rerolled: screens.filter((s) => s.rerolls > 0).length },
    records: {
      kills: record(games, (g) => g.kills),
      damage: record(games, (g) => g.damage_to_champions),
      assists: record(games, (g) => g.assists),
      longest: record(games, (g) => g.duration_seconds),
      crit: record(games, (g) => g.largest_critical_strike),
    },
    patches: [...new Set(games.map((g) => g.patch))].sort(comparePatch).reverse(),
  };
}

/** Newest first; a game with no readable collection time sorts last. */
export function newestFirst(games: RecapGame[]): RecapGame[] {
  return [...games].sort((a, b) => (b.collected_at ?? "").localeCompare(a.collected_at ?? "") || a.game_hash.localeCompare(b.game_hash));
}

import type { SafeMatchExport } from "../contracts/telemetry";

// A member's own games, kept apart from the match store
// (supabase/migrations/20261218_member_games.sql). The match store names no
// account and is pruned to recent games; this table is the one place a game is
// tied to the account that played it, and it keeps only that player's row and
// the two team totals their shares are measured against.

export interface MemberGamePick {
  round: number;
  /** Left to right; null for the one card the overlay could not read. */
  offered: (string | null)[];
  selected: string | null;
  /** How many earlier screens of this pick a reroll replaced. */
  rerolls: number;
}

export interface MemberGameRow {
  user_id: string;
  game_hash: string;
  patch: string;
  duration_seconds: number;
  /** When the overlay collected the game, not when it was played; null when unreadable. */
  collected_at: string | null;
  champion_slug: string;
  augment_slugs: string[];
  item_ids: string[];
  won: boolean;
  kills: number;
  deaths: number;
  assists: number;
  damage_to_champions: number;
  /** The member's team, the member included. */
  team_kills: number;
  team_damage: number;
  /** 1 = most damage to champions of the ten players; ties share the better place. */
  damage_rank: number;
  // Null when the upload did not send the number; never a stand-in zero.
  damage_taken: number | null;
  gold_earned: number | null;
  champ_level: number | null;
  double_kills: number | null;
  triple_kills: number | null;
  quadra_kills: number | null;
  penta_kills: number | null;
  largest_critical_strike: number | null;
  /** The member's augment screens; null when the overlay saw none in this game. */
  picks: MemberGamePick[] | null;
}

function timestampOrNull(value: string): string | null {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/**
 * The member's row of each game that says which row is theirs. A game without
 * `contributorSlot` is left out: nothing else in a safe export tells the
 * uploader apart from the other nine, and a guess would put a stranger's game
 * in the member's collection. Only the member's own history counts; a
 * teammate-lane game carries no uploader.
 */
export function toMemberGameRows(matches: SafeMatchExport[], userId: string): MemberGameRow[] {
  const rows: MemberGameRow[] = [];
  for (const match of matches) {
    if (match.source !== "owned-history" || match.contributorSlot === undefined) continue;
    const own = match.participants.find((p) => p.slot === match.contributorSlot);
    if (!own) continue;
    const team = match.participants.filter((p) => p.team === own.team);
    const stats = own.stats;
    rows.push({
      user_id: userId,
      game_hash: match.gameHash,
      patch: match.patch,
      duration_seconds: match.durationSeconds,
      collected_at: timestampOrNull(match.collectedAt),
      champion_slug: own.championSlug,
      augment_slugs: own.augmentSlugs,
      item_ids: own.itemIds,
      won: own.won,
      kills: stats.kills,
      deaths: stats.deaths,
      assists: stats.assists,
      damage_to_champions: stats.damageToChampions,
      team_kills: team.reduce((sum, p) => sum + p.stats.kills, 0),
      team_damage: team.reduce((sum, p) => sum + p.stats.damageToChampions, 0),
      damage_rank: 1 + match.participants.filter((p) => p.stats.damageToChampions > stats.damageToChampions).length,
      damage_taken: stats.damageTaken ?? null,
      gold_earned: stats.goldEarned ?? null,
      champ_level: stats.champLevel ?? null,
      double_kills: stats.doubleKills ?? null,
      triple_kills: stats.tripleKills ?? null,
      quadra_kills: stats.quadraKills ?? null,
      penta_kills: stats.pentaKills ?? null,
      largest_critical_strike: stats.largestCriticalStrike ?? null,
      picks: match.contributorRounds
        ? match.contributorRounds.map((round) => ({
            round: round.round,
            offered: round.offeredAugmentSlugs,
            selected: round.selectedAugmentSlug ?? null,
            rerolls: round.rerolledFrom?.length ?? 0,
          }))
        : null,
    });
  }
  return rows;
}

import type { SafeMatchExport, StatSample } from "../contracts/telemetry";

// Pure projection of validated safe matches into the rows of the match store
// (supabase/migrations/20261111_telemetry_match_store.sql). Nothing is dropped
// here: short games, old patches and unsure augment reads all stay, each with
// the column a query needs to leave it out.

export interface StoreMatchRow {
  game_hash: string;
  batch_id: string;
  patch: string;
  duration_seconds: number;
  source: string;
  collected_at: string | null;
  contributor_slot: string | null;
  // Only on rows that sent it, so a database without the column still takes
  // older uploads (migration 20261209_telemetry_platform_id.sql).
  platform_id?: string;
}

export interface StoreParticipantRow {
  game_hash: string;
  slot: string;
  team: number;
  champion_slug: string;
  augment_slugs: string[];
  item_ids: string[];
  won: boolean;
  kills: number;
  deaths: number;
  assists: number;
  damage_to_champions: number;
  // Play-style numbers (overlay 0.3.8+); null for older uploads.
  damage_taken: number | null;
  damage_self_mitigated: number | null;
  heals_on_teammates: number | null;
  damage_shielded_on_teammates: number | null;
  time_ccing_others: number | null;
  gold_earned: number | null;
  champ_level: number | null;
  // Only on rows that sent it, so a database without the column still takes
  // older uploads (migration 20261128_telemetry_largest_crit.sql).
  largest_critical_strike?: number;
  // Same rule (migration 20261130_telemetry_multikills_damage_split.sql).
  double_kills?: number;
  triple_kills?: number;
  quadra_kills?: number;
  penta_kills?: number;
  physical_damage_to_champions?: number;
  magic_damage_to_champions?: number;
  true_damage_to_champions?: number;
  // Same rule (migration 20261210_telemetry_spells_and_screen_level.sql).
  summoner_spell_ids?: number[];
  // The uploader's last stat panel reading, on their own row only
  // (migration 20261219_telemetry_live_stats.sql).
  live_stats?: StatSample;
}

// Columns a row names only when its upload sent the number.
const SENT_ONLY_COLUMNS = {
  largestCriticalStrike: "largest_critical_strike",
  doubleKills: "double_kills",
  tripleKills: "triple_kills",
  quadraKills: "quadra_kills",
  pentaKills: "penta_kills",
  physicalDamageToChampions: "physical_damage_to_champions",
  magicDamageToChampions: "magic_damage_to_champions",
  trueDamageToChampions: "true_damage_to_champions",
} as const;

function sentOnly(stats: SafeMatchExport["participants"][number]["stats"]): Partial<StoreParticipantRow> {
  const row: Partial<StoreParticipantRow> = {};
  for (const [field, column] of Object.entries(SENT_ONLY_COLUMNS) as Array<
    [keyof typeof SENT_ONLY_COLUMNS, (typeof SENT_ONLY_COLUMNS)[keyof typeof SENT_ONLY_COLUMNS]]
  >) {
    const value = stats[field];
    if (value !== undefined) row[column] = value;
  }
  return row;
}

export interface StoreRoundRow {
  game_hash: string;
  round: number;
  /** Left to right; "" for the one card the overlay could not read. */
  offered_augment_slugs: string[];
  /** Earlier screens of this pick that rerolls replaced, oldest first. */
  rerolled_from: (string | null)[][];
  selected_augment_slug: string | null;
  offset_seconds: number;
  ocr_confidence: number;
  /** The grade on each card of the last screen, "" where none showed; null when the overlay sent none. */
  shown_tiers: string[] | null;
  tier_version: string | null;
  // Only on rows that sent it (migration 20261210_telemetry_spells_and_screen_level.sql).
  champ_level?: number;
  // Same rule (migration 20261219_telemetry_live_stats.sql).
  live_stats?: StatSample;
}

export interface StoreRows {
  matches: StoreMatchRow[];
  participants: StoreParticipantRow[];
  rounds: StoreRoundRow[];
}

/** The upload only checks that the time is text; the column wants a real time. */
function timestampOrNull(value: string): string | null {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function toStoreRows(matches: SafeMatchExport[], batchId: string): StoreRows {
  const rows: StoreRows = { matches: [], participants: [], rounds: [] };
  for (const match of matches) {
    rows.matches.push({
      game_hash: match.gameHash,
      batch_id: batchId,
      patch: match.patch,
      duration_seconds: match.durationSeconds,
      source: match.source,
      collected_at: timestampOrNull(match.collectedAt),
      // The column means "this game carries the uploader's augment screens"
      // (vitals and the offer model count on it), so a slot sent without
      // screens is not written here.
      contributor_slot: match.contributorRounds ? (match.contributorSlot ?? null) : null,
      ...(match.platformId ? { platform_id: match.platformId } : {}),
    });
    for (const participant of match.participants) {
      rows.participants.push({
        game_hash: match.gameHash,
        slot: participant.slot,
        team: participant.team,
        champion_slug: participant.championSlug,
        augment_slugs: participant.augmentSlugs,
        item_ids: participant.itemIds,
        won: participant.won,
        kills: participant.stats.kills,
        deaths: participant.stats.deaths,
        assists: participant.stats.assists,
        damage_to_champions: participant.stats.damageToChampions,
        damage_taken: participant.stats.damageTaken ?? null,
        damage_self_mitigated: participant.stats.damageSelfMitigated ?? null,
        heals_on_teammates: participant.stats.healsOnTeammates ?? null,
        damage_shielded_on_teammates: participant.stats.damageShieldedOnTeammates ?? null,
        time_ccing_others: participant.stats.timeCcingOthers ?? null,
        gold_earned: participant.stats.goldEarned ?? null,
        champ_level: participant.stats.champLevel ?? null,
        ...sentOnly(participant.stats),
        ...(participant.spellIds ? { summoner_spell_ids: participant.spellIds } : {}),
        ...(match.contributorFinalStats && participant.slot === match.contributorSlot
          ? { live_stats: match.contributorFinalStats }
          : {}),
      });
    }
    for (const round of match.contributorRounds ?? []) {
      rows.rounds.push({
        game_hash: match.gameHash,
        round: round.round,
        offered_augment_slugs: round.offeredAugmentSlugs.map((slug) => slug ?? ""),
        rerolled_from: round.rerolledFrom ?? [],
        selected_augment_slug: round.selectedAugmentSlug ?? null,
        offset_seconds: round.offsetSeconds,
        ocr_confidence: round.ocrConfidence,
        shown_tiers: round.shownTiers ? round.shownTiers.map((tier) => tier ?? "") : null,
        tier_version: round.tierVersion ?? null,
        ...(round.champLevel !== undefined ? { champ_level: round.champLevel } : {}),
        ...(round.liveStats ? { live_stats: round.liveStats } : {}),
      });
    }
  }
  return rows;
}

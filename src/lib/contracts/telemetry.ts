/** The grade letters the overlay shows (overlay/src/model/presentation.ts). */
export type TierLetter = "S+" | "S" | "A" | "B" | "C";

/**
 * The stat panel the game itself computed for the uploader (Live Client Data
 * `activeplayer.championStats`), with what they held at that moment
 * (overlay src-tauri/src/stat_sample.rs). The game's damage rules are not in
 * the game files; these readings are how its stacking rules are measured.
 */
export interface StatSample {
  champLevel: number;
  /** Game clock at the reading, whole seconds. */
  gameSeconds: number;
  /** Item ids held, in slot order. */
  itemIds: number[];
  /** Rune ids, keystone first, then the stat shards. */
  runeIds?: number[];
  /** Every numeric stat under the game API's own name (`critChance`, `critDamage`...). */
  stats: Record<string, number>;
}

export interface SafeMatchExport {
  schemaVersion: 1;
  gameHash: string;
  patch: string;
  queueId: 2400;
  durationSeconds: number;
  collectedAt: string;
  source: "owned-history" | "snowball";
  participants: Array<{
    slot: string;
    team: 100 | 200;
    championSlug: string;
    augmentSlugs: string[];
    itemIds: string[];
    won: boolean;
    /**
     * The player's two summoner spells as the client numbers them (4 = Flash),
     * in slot order. Overlay builds after 0.3.19 and the crawler after the same
     * change send it; older uploads leave it out. Augments such as Flash 2 and
     * Flashbang need Flash, so offer odds need the spells.
     */
    spellIds?: [number, number];
    stats: {
      kills: number;
      deaths: number;
      assists: number;
      damageToChampions: number;
      /**
       * Play-style numbers from the client's game page (overlay 0.3.8+,
       * sanitize.rs). Absent from older uploads, never invented as zero.
       */
      damageTaken?: number;
      damageSelfMitigated?: number;
      healsOnTeammates?: number;
      damageShieldedOnTeammates?: number;
      timeCcingOthers?: number;
      goldEarned?: number;
      champLevel?: number;
      /** The biggest single critical strike; the game page has no total crit damage. */
      largestCriticalStrike?: number;
      /** Multikill counts from the client's game page. */
      doubleKills?: number;
      tripleKills?: number;
      quadraKills?: number;
      pentaKills?: number;
      /** `damageToChampions` split by damage type. */
      physicalDamageToChampions?: number;
      magicDamageToChampions?: number;
      trueDamageToChampions?: number;
    };
  }>;
  /**
   * The augment screens the uploader saw (overlay only, src-tauri/src/collector.rs).
   * `round` is the screen's place in the game, not the client's slot order.
   */
  contributorRounds?: Array<{
    round: 1 | 2 | 3 | 4 | 5 | 6;
    /** Three cards left to right on the last screen; null for the one unread card. */
    offeredAugmentSlugs: (string | null)[];
    /** Earlier screens of this pick that rerolls replaced, oldest first. */
    rerolledFrom?: (string | null)[][];
    selectedAugmentSlug?: string;
    /** Seconds from the game's start to the first sight of the screen. */
    offsetSeconds: number;
    ocrConfidence: number;
    /**
     * The grade letter the overlay showed on each card of the last screen,
     * lined up with `offeredAugmentSlugs`; null where it showed none.
     * Overlay 0.3.8+; with `tierVersion`, it lets the site check its own
     * grades against how the game went.
     */
    shownTiers?: (TierLetter | null)[];
    /** Which grade table those letters came from, e.g. "aramkit:26.22:2026-11-14" or "bundled:<data version>". */
    tierVersion?: string;
    /**
     * The contributor's champion level when the screen was first seen (Live
     * Client Data), so a screen can be matched to its level threshold and a
     * late-started overlay's first screen is not taken for round 1. Overlay
     * builds after 0.3.19.
     */
    champLevel?: number;
    /** The uploader's stat panel when the screen was first seen. Overlay builds after 0.3.21. */
    liveStats?: StatSample;
  }>;
  /**
   * The uploader's last stat panel reading of the game; only with
   * `contributorSlot`, whose row it is stored on. Overlay builds after 0.3.21.
   */
  contributorFinalStats?: StatSample;
  /**
   * The `slot` of the uploader's own row; only on their own history. Overlay
   * builds up to 0.3.21 send it only alongside `contributorRounds`.
   */
  contributorSlot?: string;
  /**
   * The server the game was played on, as the client names it (`TW2`, `NA1`,
   * `KR`), so games can be split by server. Overlay builds after 0.3.19 send
   * it; older uploads and the crawler before the same change leave it out.
   */
  platformId?: string;
}

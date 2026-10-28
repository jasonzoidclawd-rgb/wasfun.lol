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
    stats: {
      kills: number;
      deaths: number;
      assists: number;
      damageToChampions: number;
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
  }>;
  /** The `slot` of the uploader's row; only alongside `contributorRounds`. */
  contributorSlot?: string;
}

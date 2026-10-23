export type DecisionMode = "competitive" | "exploration";
/** "no-data": no measured win rate yet; the candidate is listed, never ranked. */
export type DecisionGrade = "hot" | "strong" | "steady" | "average" | "weak" | "no-data";
// Rounds 1-4 open at levels 3/7/11/15; rounds 5 and 6 are the extra augments
// the 26.21 K/DA Headliner's photocard rewards grant (no level threshold).
export type AugmentRound = 1 | 2 | 3 | 4 | 5 | 6;
export type AugmentRarity = "silver" | "gold" | "prismatic";

export interface DecisionContext {
  championSlug: string;
  round: AugmentRound;
  screenRarity: AugmentRarity;
  mode: DecisionMode;
  ownedAugmentSlugs: string[];
  currentItemIds: string[];
  plannedItemIds: string[];
  offeredAugmentSlugs?: string[];
  seenOfferSlugs?: string[];
  rerollsRemaining: number;
  goldenRerollAvailable: boolean;
}

export interface DecisionCandidateResult {
  augmentSlug: string;
  grade: DecisionGrade;
  score: number;
  percentile: number;
  probability: {
    initialThree: number;
    withNormalRerolls: number;
  };
  warnings: string[];
  reasons: string[];
  confidence: "high" | "medium" | "low";
  breakdown: Record<string, number>;
}

export interface DecisionResult {
  modelVersion: string;
  context: DecisionContext;
  poolSize: number;
  candidates: DecisionCandidateResult[];
  reroll: {
    stance: "keep" | "consider" | "reroll" | "golden-reroll";
    reasons: string[];
  };
}

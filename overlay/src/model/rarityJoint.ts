// Full 81-state 4-stage augment rarity joint distribution J[t1][t2][t3][t4].
//
// Why not a 1st-order Markov chain: ARAM: Mayhem enforces multi-stage rarity
// anti-streak constraints across all four regular rounds (e.g. Stage 1
// Prismatic suppresses multiple future Prismatic stages far beyond 1-step
// transitions). Every number returned here is a model output (unverified).
//
// Seeded constant RARITY_JOINT_V16_23 traces to ARAMKit's v16.23 public
// augment-rarity release (data/16.23-20261209-679f8ff296a6, 64,174,779
// four-augment sequences / 74,383,229 Stage-1 games; 63.9M matches on the
// 16.23 release page), censoring-adjusted at Stages 1->2 via
// J[t1][t2][t3][t4] = P_1(t1) * P_{1->2}(t2 | t1) * P_seq(t3, t4 | t1, t2) so
// early-surrender games do not distort Stage-2 posteriors while preserving the
// exact 4-stage joint dependence.
//
// DATA INTEGRITY RULE: When swapping in our own 26.24+ table via
// OfferInputs.rarityJoint, fit J strictly from overlay initial-offer tiers
// (before any slot reroll), NEVER from post-game Riot/LCU picked augment
// tiers, because Golden Reroll and tier-upgrade rerolls contaminate picked
// tiers.

export const RARITY_TIERS = ["silver", "gold", "prismatic"] as const;
export type RarityTier = (typeof RARITY_TIERS)[number];

export type RarityJointTable = Record<
  RarityTier,
  Record<RarityTier, Record<RarityTier, Record<RarityTier, number>>>
>;

export interface VersionedRarityJoint {
  version: string;
  source: string;
  dataVersion: string;
  sampleSize: number;
  table: RarityJointTable;
}

export interface FutureStageSequence {
  sequence: RarityTier[];
  probability: number;
}

export const RARITY_JOINT_V16_23: VersionedRarityJoint = {
  version: "16.23",
  source: "aramkit.com/en-US/augment-rarity",
  dataVersion: "data/16.23-20261209-679f8ff296a6",
  sampleSize: 64_174_779,
  table: {
    silver: {
      silver: {
        silver: { silver: 0.00053308, gold: 0.00056517, prismatic: 0.00017653 },
        gold: { silver: 0.00060711, gold: 0.00065238, prismatic: 0.00019854 },
        prismatic: { silver: 0.00017149, gold: 0.00018251, prismatic: 0.00006973 },
      },
      gold: {
        silver: { silver: 0.00349852, gold: 0.0055486, prismatic: 0.00724226 },
        gold: { silver: 0.0056444, gold: 0.01143952, prismatic: 0.00982818 },
        prismatic: { silver: 0.00779077, gold: 0.01037256, prismatic: 0.00418674 },
      },
      prismatic: {
        silver: { silver: 0.00626186, gold: 0.00727326, prismatic: 0.00274908 },
        gold: { silver: 0.00732296, gold: 0.01104128, prismatic: 0.00360165 },
        prismatic: { silver: 0.00296544, gold: 0.00376753, prismatic: 0.00136641 },
      },
    },
    gold: {
      silver: {
        silver: { silver: 0.00795037, gold: 0.01433785, prismatic: 0.02408737 },
        gold: { silver: 0.01459988, gold: 0.03335204, prismatic: 0.03285819 },
        prismatic: { silver: 0.02592106, gold: 0.03485019, prismatic: 0.01432725 },
      },
      gold: {
        silver: { silver: 0.01622227, gold: 0.02294681, prismatic: 0.02447519 },
        gold: { silver: 0.02316283, gold: 0.04322413, prismatic: 0.03595447 },
        prismatic: { silver: 0.0261295, gold: 0.0381446, prismatic: 0.01409889 },
      },
      prismatic: {
        silver: { silver: 0.02141648, gold: 0.02475088, prismatic: 0.00904983 },
        gold: { silver: 0.02478465, gold: 0.04074285, prismatic: 0.01213175 },
        prismatic: { silver: 0.00968701, gold: 0.0127733, prismatic: 0.00452689 },
      },
    },
    prismatic: {
      silver: {
        silver: { silver: 0.01229111, gold: 0.01420727, prismatic: 0.00539127 },
        gold: { silver: 0.01434841, gold: 0.02166997, prismatic: 0.0070332 },
        prismatic: { silver: 0.00579961, gold: 0.00741072, prismatic: 0.00268364 },
      },
      gold: {
        silver: { silver: 0.01715318, gold: 0.02001529, prismatic: 0.00833036 },
        gold: { silver: 0.02011578, gold: 0.03418497, prismatic: 0.01119447 },
        prismatic: { silver: 0.00886207, gold: 0.01176234, prismatic: 0.00427393 },
      },
      prismatic: {
        silver: { silver: 0.00754578, gold: 0.00845884, prismatic: 0.00277739 },
        gold: { silver: 0.00846991, gold: 0.01264984, prismatic: 0.00367111 },
        prismatic: { silver: 0.00296642, gold: 0.00380292, prismatic: 0.00136613 },
      },
    },
  },
};

const isTier = (value: unknown): value is RarityTier =>
  typeof value === "string" && (RARITY_TIERS as readonly string[]).includes(value);

const isNonNegativeNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Validates a raw 81-state joint distribution object; returns null if malformed or zero-mass. */
export function parseRarityJoint(value: unknown): RarityJointTable | null {
  if (typeof value !== "object" || value === null) return null;
  const l1 = value as Record<string, unknown>;
  let total = 0;
  const out = {} as RarityJointTable;
  for (const t1 of RARITY_TIERS) {
    const b1 = l1[t1];
    if (typeof b1 !== "object" || b1 === null) return null;
    out[t1] = {} as RarityJointTable[RarityTier];
    for (const t2 of RARITY_TIERS) {
      const b2 = (b1 as Record<string, unknown>)[t2];
      if (typeof b2 !== "object" || b2 === null) return null;
      out[t1][t2] = {} as RarityJointTable[RarityTier][RarityTier];
      for (const t3 of RARITY_TIERS) {
        const b3 = (b2 as Record<string, unknown>)[t3];
        if (typeof b3 !== "object" || b3 === null) return null;
        out[t1][t2][t3] = {} as Record<RarityTier, number>;
        for (const t4 of RARITY_TIERS) {
          const cell = (b3 as Record<string, unknown>)[t4];
          if (!isNonNegativeNumber(cell)) return null;
          out[t1][t2][t3][t4] = cell;
          total += cell;
        }
      }
    }
  }
  return total > 0 ? out : null;
}

/**
 * Given observed initial-offer stage tiers h = (T_1, ..., T_r) for r in 0..4,
 * filters J[t1][t2][t3][t4] to matching prefixes and renormalizes to return
 * P(s | h) over all remaining sequences s = (T_{r+1}, ..., T_4).
 */
export function getFutureStagePosterior(
  history: readonly RarityTier[],
  joint: RarityJointTable = RARITY_JOINT_V16_23.table,
): FutureStageSequence[] {
  if (history.length > 4 || history.some((tier) => !isTier(tier))) return [];
  if (history.length === 4) {
    const [t1, t2, t3, t4] = history;
    return joint[t1][t2][t3][t4] > 0 ? [{ sequence: [], probability: 1 }] : [];
  }

  const raw: Array<{ sequence: RarityTier[]; weight: number }> = [];
  let total = 0;
  for (const t1 of RARITY_TIERS) {
    if (history.length >= 1 && history[0] !== t1) continue;
    for (const t2 of RARITY_TIERS) {
      if (history.length >= 2 && history[1] !== t2) continue;
      for (const t3 of RARITY_TIERS) {
        if (history.length >= 3 && history[2] !== t3) continue;
        for (const t4 of RARITY_TIERS) {
          const weight = joint[t1][t2][t3][t4];
          if (weight <= 0) continue;
          const full: [RarityTier, RarityTier, RarityTier, RarityTier] = [t1, t2, t3, t4];
          raw.push({ sequence: full.slice(history.length), weight });
          total += weight;
        }
      }
    }
  }
  if (total <= 0) return [];
  return raw.map(({ sequence, weight }) => ({
    sequence,
    probability: weight / total,
  }));
}

/** Marginal distribution over the very next stage T_{r+1} given history (T_1, ..., T_r). */
export function nextStageRarityPosterior(
  history: readonly RarityTier[],
  joint: RarityJointTable = RARITY_JOINT_V16_23.table,
): Record<RarityTier, number> | null {
  if (history.length >= 4) return null;
  const posterior = getFutureStagePosterior(history, joint);
  if (!posterior.length) return null;
  const out: Record<RarityTier, number> = { silver: 0, gold: 0, prismatic: 0 };
  for (const { sequence, probability } of posterior) {
    if (sequence.length > 0) out[sequence[0]] += probability;
  }
  return out;
}

/** Exact probability that `tier` appears at least once in remaining stages r+1..4 given `history`. */
export function probTierAppearsAgain(
  history: readonly RarityTier[],
  tier: RarityTier,
  joint: RarityJointTable = RARITY_JOINT_V16_23.table,
): number {
  if (history.length >= 4) return 0;
  let prob = 0;
  for (const { sequence, probability } of getFutureStagePosterior(history, joint)) {
    if (sequence.includes(tier)) prob += probability;
  }
  return Math.min(1, Math.max(0, prob));
}

/** Expected count of remaining stages (in 0..4-r) that roll `tier` given `history`. */
export function expectedRemainingCount(
  history: readonly RarityTier[],
  tier: RarityTier,
  joint: RarityJointTable = RARITY_JOINT_V16_23.table,
): number {
  if (history.length >= 4) return 0;
  let expected = 0;
  for (const { sequence, probability } of getFutureStagePosterior(history, joint)) {
    let count = 0;
    for (const stageTier of sequence) {
      if (stageTier === tier) count += 1;
    }
    expected += probability * count;
  }
  return expected;
}

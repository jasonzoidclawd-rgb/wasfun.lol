import { describe, expect, it } from "vitest";
import type { OverlayBuilds } from "./builds";
import { forwardComboHitProb, forwardTierHitProb, hypergeomHitProb } from "./comboOdds";
import {
  EMPTY_SEEN_BY_TIER,
  NO_OFFER_MEMORY,
  RARITY_JOINT_V16_23,
  expectedRemainingCount,
  getFutureStagePosterior,
  nextStageRarityPosterior,
  partitionSeenByTier,
  probTierAppearsAgain,
  recordOfferLook,
  remainingTierPool,
  resolveTierUpgradeProb,
  slotRerollMixtureShare,
  type OfferInputs,
  type OfferRarity,
  type OfferTelemetryEvent,
  type OfferValues,
} from "./offerOdds";
import {
  augmentSetBreakpointBonus,
  directionAlignmentBonus,
  empiricalBayesComboValue,
  exactSequentialUpgradeOdds,
  fitShrinkage,
  rerollVerdict,
  round1OptionBonus,
} from "./rerollEv";
import { extractRoundTelemetry } from "../overlay/contribution";
import { badgeVerdict } from "../overlay/offerPanel";

function buildTahmKenchFixture(): { offer: OfferInputs; values: OfferValues } {
  const silverCards: Record<string, [number, number]> = {
    "tank-engine": [63.7, 12000], // S+ anchor (坦克引擎) modeled on a Stage 1 Silver screen test fixture
    "silver-filler-1": [50.2, 5000],
    "silver-filler-2": [49.8, 5000],
    "silver-tank-ally": [55.4, 4000],
    "silver-mid-1": [51.0, 3500],
    "silver-mid-2": [50.5, 3500],
    "silver-mid-3": [49.2, 3500],
    "silver-mid-4": [48.7, 3500],
    "silver-mid-5": [51.5, 3500],
    "silver-mid-6": [50.1, 3500],
    "silver-mid-7": [49.6, 3500],
    "silver-mid-8": [50.9, 3500],
  };
  const goldCards: Record<string, [number, number]> = {
    "quest-steel-your-heart": [61.5, 9000],
    "celestial-body": [56.2, 6000],
    "gold-mid-1": [51.4, 4000],
    "gold-mid-2": [50.6, 4000],
    "gold-mid-3": [49.5, 4000],
    "gold-mid-4": [50.0, 4000],
  };
  const prismaticCards: Record<string, [number, number]> = {
    goliath: [65.8, 8000],
    "courage-of-the-colossus": [61.2, 7000],
    "prism-anchor": [58.0, 5000],
    "prism-partner": [57.5, 5000],
    "prism-mid-1": [51.2, 4000],
    "prism-mid-2": [50.1, 4000],
    "prism-mid-3": [49.4, 4000],
    "prism-mid-4": [50.3, 4000],
  };

  const allEntries: Array<[string, OfferRarity, [number, number]]> = [
    ...Object.entries(silverCards).map(([s, r]) => [s, "silver", r] as [string, OfferRarity, [number, number]]),
    ...Object.entries(goldCards).map(([s, r]) => [s, "gold", r] as [string, OfferRarity, [number, number]]),
    ...Object.entries(prismaticCards).map(([s, r]) => [s, "prismatic", r] as [string, OfferRarity, [number, number]]),
  ];

  const values: OfferValues = {
    champion: { wr: 52.1, games: 90000 },
    cards: Object.fromEntries(allEntries.map(([slug, , [wr, games]]) => [slug, { wr, games }])),
    pairs: [
      { augments: ["tank-engine", "goliath"], wr: 72.4, games: 1800 },
      { augments: ["tank-engine", "quest-steel-your-heart"], wr: 69.5, games: 2200 },
      { augments: ["tank-engine", "silver-tank-ally"], wr: 66.8, games: 900 },
      { augments: ["prism-anchor", "prism-partner"], wr: 67.5, games: 1100 },
      { augments: ["silver-mid-1", "prism-partner"], wr: 61.5, games: 900 },
      { augments: ["celestial-body", "courage-of-the-colossus"], wr: 63.0, games: 1000 },
    ],
  };

  const offer: OfferInputs = {
    patch: "26.24",
    rarityChain: { first: { silver: 1, gold: 1, prismatic: 1 }, next: {} },
    rarityJoint: RARITY_JOINT_V16_23.table,
    cards: Object.fromEntries(
      allEntries.map(([slug, rarity]) => [slug, { rarity, weight: 1 }]),
    ),
    values,
  };

  return { offer, values };
}

describe("81-state 4-stage rarity joint distribution (RARITY_JOINT_V16_23)", () => {
  it("Stage 1 Silver posterior gives ~2.7% S / 57.0% G / 40.3% P on Stage 2, high future G/P, and locks S+ anchor 坦克引擎 when p_up = 0", () => {
    const posterior = getFutureStagePosterior(["silver"]);
    expect(posterior).toHaveLength(27);
    const sumProb = posterior.reduce((sum, row) => sum + row.probability, 0);
    expect(sumProb).toBeCloseTo(1, 12);

    const stage2 = nextStageRarityPosterior(["silver"])!;
    // ~2.7% Silver / 57.0% Gold / 40.3% Prismatic
    expect(stage2.silver).toBeCloseTo(0.0274, 3);
    expect(stage2.gold).toBeCloseTo(0.5697, 3);
    expect(stage2.prismatic).toBeCloseTo(0.4028, 3);

    const futureGold = probTierAppearsAgain(["silver"], "gold");
    const futurePrismatic = probTierAppearsAgain(["silver"], "prismatic");
    // Unrounded 81-state table gives ~87.6% future Gold / ~75.2% future Prismatic (vs ~88.3% / ~76.6% when 9 sub-0.05% S-S-* rows round to 0.0%)
    expect(futureGold).toBeGreaterThan(0.87);
    expect(futureGold).toBeLessThan(0.89);
    expect(futurePrismatic).toBeGreaterThan(0.75);
    expect(futurePrismatic).toBeLessThan(0.77);
    expect(expectedRemainingCount(["silver"], "gold")).toBeGreaterThan(1.4);

    // Tahm Kench Stage 1 Silver with S+ anchor 坦克引擎 (63.7% WR) + two ~50% cards
    const { offer } = buildTahmKenchFixture();
    const verdict = rerollVerdict({
      offer,
      round: 1,
      shown: ["tank-engine", "silver-filler-1", "silver-filler-2"],
      rerolled: [false, false, false],
      dead: new Set(),
      history: ["silver"],
      taken: [],
      pUp: 0,
    });
    if (!verdict.ok) throw new Error(verdict.reason);
    expect(verdict.best).toBe(0);
    expect(verdict.pUp).toBe(0);
    expect(verdict.next).toBe(0);
    expect(verdict.total).toBe(0);
    expect(verdict.delta).toBeLessThanOrEqual(0);

    const names: Record<string, string> = {
      "tank-engine": "坦克引擎",
      goliath: "巨像",
      "quest-steel-your-heart": "鋼鐵之心任務",
    };
    // the best card's badge (slot 0, 坦克引擎) says keep and names the partners to hunt
    const badge = badgeVerdict(verdict, 0, false, (slug) => names[slug] ?? slug);
    expect(badge?.value).toContain("直接拿");
    expect(badge?.targets?.label).toBe("搭檔目標");
  });

  it("Stage 1 Prismatic gives P(>=1 future P) ≈ 44.8% and strictly lower Prismatic-partner hit rate than Stage 1 Silver -> Prismatic", () => {
    const futurePFromPrismatic = probTierAppearsAgain(["prismatic"], "prismatic");
    const futurePFromSilver = probTierAppearsAgain(["silver"], "prismatic");
    // 44.70% (~44.8%)
    expect(futurePFromPrismatic).toBeCloseTo(0.447, 2);
    expect(futurePFromPrismatic).toBeLessThan(futurePFromSilver);

    // Same remaining Prismatic pool size N = 40, single target M = 1:
    const hitFromSilver = forwardTierHitProb({
      history: ["silver"],
      tier: "prismatic",
      targetCount: 1,
      poolSize: 40,
      drawsPerStage: 3,
    });
    const hitFromPrismatic = forwardTierHitProb({
      history: ["prismatic"],
      tier: "prismatic",
      targetCount: 1,
      poolSize: 40,
      drawsPerStage: 3,
    });
    expect(hitFromPrismatic).toBeLessThan(hitFromSilver);

    // Round 1 option bonus for a Prismatic-partner dependency is discounted on Stage 1 Prismatic vs Stage 1 Silver
    const { offer, values } = buildTahmKenchFixture();
    const fit = fitShrinkage(values)!;
    const bonusOnSilver = round1OptionBonus({
      offer,
      values,
      fit,
      slug: "silver-mid-1",
      stage1Tier: "silver",
      seenByTier: EMPTY_SEEN_BY_TIER,
      shownOnScreen: ["silver-mid-1", "silver-filler-1", "silver-filler-2"],
      joint: RARITY_JOINT_V16_23.table,
    });
    const bonusOnPrismatic = round1OptionBonus({
      offer,
      values,
      fit,
      slug: "silver-mid-1",
      stage1Tier: "prismatic",
      seenByTier: EMPTY_SEEN_BY_TIER,
      shownOnScreen: ["prism-mid-1", "prism-mid-2", "prism-mid-3"],
      joint: RARITY_JOINT_V16_23.table,
    });
    expect(bonusOnSilver).toBeGreaterThan(bonusOnPrismatic);
  });
});

describe("Stage 4 free-upside & pool-burn C_burn === 0", () => {
  it("enforces C_burn === 0 on Stage 4 and never returns negative EV when rerolling weak slots", () => {
    const { offer } = buildTahmKenchFixture();
    // Even with a 63.7% S+ anchor that has same-tier combo partners in R_silver, Stage 4 has no future rounds to burn for!
    const anchorScreen = rerollVerdict({
      offer,
      round: 4,
      shown: ["tank-engine", "silver-filler-1", "silver-filler-2"],
      rerolled: [false, false, false],
      dead: new Set(),
      history: ["gold", "prismatic", "gold", "silver"],
      taken: ["quest-steel-your-heart"],
      pUp: 0,
    });
    if (!anchorScreen.ok) throw new Error(anchorScreen.reason);
    expect(anchorScreen.burn).toBe(0);
    expect(anchorScreen.delta).toBeGreaterThanOrEqual(0);
    expect(anchorScreen.delta).toBe(anchorScreen.upside);

    const weakScreen = rerollVerdict({
      offer,
      round: 4,
      shown: ["silver-filler-1", "silver-filler-2", "silver-mid-3"],
      rerolled: [false, false, false],
      dead: new Set(),
      history: ["gold", "prismatic", "gold", "silver"],
      taken: ["quest-steel-your-heart"],
      pUp: 0,
    });
    if (!weakScreen.ok) throw new Error(weakScreen.reason);
    expect(weakScreen.burn).toBe(0);
    expect(weakScreen.delta).toBeGreaterThan(0);
  });
});

describe("Seen-card tier isolation, p_up mixture, Empirical Bayes priors & k-slot sequential math", () => {
  it("burning Silver cards never changes Gold or Prismatic remaining pool counts", () => {
    const { offer } = buildTahmKenchFixture();
    const rarityOf = (slug: string) => offer.cards[slug]?.rarity ?? null;

    const initialGoldCount = remainingTierPool(offer, "gold", 2, EMPTY_SEEN_BY_TIER).length;
    const initialPrismCount = remainingTierPool(offer, "prismatic", 2, EMPTY_SEEN_BY_TIER).length;
    const initialSilverCount = remainingTierPool(offer, "silver", 2, EMPTY_SEEN_BY_TIER).length;

    const telemetry: OfferTelemetryEvent[] = [];
    let memory = NO_OFFER_MEMORY;
    // Stage 1 initial 3 Silver cards
    memory = recordOfferLook(memory, {
      game: "tahmkench",
      gameTime: 35,
      screen: 1,
      round: 1,
      slugs: ["silver-filler-1", "silver-filler-2", "silver-mid-1"],
      slots: ["silver-filler-1", "silver-filler-2", "silver-mid-1"],
      rarityOf,
      onTelemetry: (ev) => telemetry.push(ev),
    });
    // Reroll all 3 Silver slots into 3 more Silver cards (6 Silver cards burned total)
    memory = recordOfferLook(memory, {
      game: "tahmkench",
      gameTime: 38,
      screen: 1,
      round: 1,
      slugs: ["silver-mid-2", "silver-mid-3", "silver-mid-4"],
      slots: ["silver-mid-2", "silver-mid-3", "silver-mid-4"],
      rarityOf,
      onTelemetry: (ev) => telemetry.push(ev),
    });

    expect(memory.seenByTier.silver.size).toBe(6);
    expect(memory.seenByTier.gold.size).toBe(0);
    expect(memory.seenByTier.prismatic.size).toBe(0);

    expect(remainingTierPool(offer, "silver", 2, memory.seenByTier).length).toBe(initialSilverCount - 6);
    expect(remainingTierPool(offer, "gold", 2, memory.seenByTier).length).toBe(initialGoldCount);
    expect(remainingTierPool(offer, "prismatic", 2, memory.seenByTier).length).toBe(initialPrismCount);

    // Telemetry captured initial 3 cards + stage tier AND all 3 slot transitions
    expect(telemetry[0]).toEqual({
      type: "initial-offer",
      screen: 1,
      round: 1,
      cards: ["silver-filler-1", "silver-filler-2", "silver-mid-1"],
      stageTier: "silver",
    });
    expect(memory.rerollTransitions).toHaveLength(3);
    expect(memory.rerollTransitions[0]).toMatchObject({
      slot: 0,
      oldCard: "silver-filler-1",
      newCard: "silver-mid-2",
      fromTier: "silver",
      toTier: "silver",
    });

    const extracted = extractRoundTelemetry(
      1,
      1,
      [
        ["silver-filler-1", "silver-filler-2", "silver-mid-1"],
        ["quest-steel-your-heart", "silver-filler-2", "silver-mid-1"],
      ],
      rarityOf,
    );
    expect(extracted.initialOffer?.stageTier).toBe("silver");
    expect(extracted.transitions).toEqual([
      {
        type: "reroll-transition",
        screen: 1,
        round: 1,
        slot: 0,
        oldCard: "silver-filler-1",
        newCard: "quest-steel-your-heart",
        fromTier: "silver",
        toTier: "gold",
      },
    ]);
  });

  it("models two-tier p_up reroll mixture and Command Line Headliner override", () => {
    const { offer } = buildTahmKenchFixture();
    expect(resolveTierUpgradeProb("silver")).toBe(0);
    expect(resolveTierUpgradeProb("silver", { headliner: "command-line", firstRerollOnScreen: true })).toBe(1);
    expect(resolveTierUpgradeProb("prismatic", { pUp: 0.5 })).toBe(0);

    const seen = partitionSeenByTier([], offer);
    const mix = slotRerollMixtureShare(
      offer,
      "silver",
      1,
      seen,
      (slug) => slug === "quest-steel-your-heart",
      { pUp: 0.25 },
    )!;
    // 6 gold cards, 1 is quest-steel-your-heart => 0.75 * 0 + 0.25 * (1/6)
    expect(mix.share).toBeCloseTo(0.25 / 6, 12);
  });

  it("applies build-direction (方向 + 同路) and Augment Set (2/3/4) priors in Empirical Bayes V(a | c, H)", () => {
    const { values } = buildTahmKenchFixture();
    const fit = fitShrinkage(values)!;
    const builds: OverlayBuilds = {
      families: [{ key: "tank", wr: 53, pr: 60, names: { "zh-TW": "坦克" }, cores: [] }],
      pool: [],
      augments: {
        "quest-steel-your-heart": { key: "tank", wr: 61, pr: 85, names: { "zh-TW": "坦克" }, cores: [] },
        "silver-mid-1": { key: "tank", wr: 52, pr: 80, names: { "zh-TW": "坦克" }, cores: [] },
        "silver-mid-2": { key: "ap", wr: 50, pr: 75, names: { "zh-TW": "魔攻" }, cores: [] },
      },
      routes: null,
      mostBuilt: {},
      items: {},
    };
    expect(directionAlignmentBonus(builds, ["quest-steel-your-heart"], "silver-mid-1")).toBeGreaterThan(0);
    expect(directionAlignmentBonus(builds, ["quest-steel-your-heart"], "silver-mid-2")).toBeLessThan(0);

    const sets = { "quest-steel-your-heart": "colossus", "silver-mid-1": "colossus", goliath: "colossus" };
    expect(augmentSetBreakpointBonus(["quest-steel-your-heart"], "silver-mid-1", sets)).toBe(1.0);
    expect(augmentSetBreakpointBonus(["quest-steel-your-heart", "goliath"], "silver-mid-1", sets)).toBe(1.8);

    const withSynergy = empiricalBayesComboValue(values, fit, "silver-mid-1", 2, ["quest-steel-your-heart"], {
      builds,
      augmentSets: sets,
    })!;
    const withoutSynergy = empiricalBayesComboValue(values, fit, "silver-mid-1", 2, ["quest-steel-your-heart"])!;
    expect(withSynergy).toBeGreaterThan(withoutSynergy);
  });

  it("computes exact non-replacement sequential upgrade odds for k = 1..6 and exact hypergeometric forward hits", () => {
    // 10 remaining cards: 2 beat v*, 8 miss => P(hit >=1 in k) = 1 - prod_{i=0}^{k-1} (8 - i) / (10 - i)
    const deck = Array.from({ length: 10 }, (_, idx) => ({
      slug: `c-${idx}`,
      tier: "silver" as const,
      weight: 1,
      value: idx < 2 ? 60 : 50,
    }));
    for (let k = 1; k <= 6; k++) {
      const exact = exactSequentialUpgradeOdds(
        { silver: deck, gold: [], prismatic: [] },
        { silver: 1, gold: 0, prismatic: 0 },
        55,
        k,
      );
      expect(exact).toBeCloseTo(hypergeomHitProb(10, 2, k), 12);
    }

    const { offer } = buildTahmKenchFixture();
    const passive = forwardComboHitProb({
      offer,
      history: ["silver"],
      targets: ["goliath"],
      seenByTier: EMPTY_SEEN_BY_TIER,
      drawsPerStage: 3,
    });
    const hunting = forwardComboHitProb({
      offer,
      history: ["silver"],
      targets: ["goliath"],
      seenByTier: EMPTY_SEEN_BY_TIER,
      drawsPerStage: 6,
    });
    expect(hunting).toBeGreaterThan(passive);
  });
});

import { describe, expect, test } from "vitest";
import { evaluateDecision, type DecisionEngineData } from "../decision/evaluate";
import { GRADE_BANDS, gradeForPercentile } from "../decision/grade";
import { DEFAULT_MODEL_CONFIG } from "../decision/model-config";
import type { DecisionContext } from "../contracts/decision";
import type { AbilityProfile, ChampionTag, PoolRules } from "../types";

const EMPTY_POOL_RULES: PoolRules = {
  patch: "26.12",
  scraped_at: "test",
  disabled: [],
  mutually_exclusive: [],
  item_exclusions: [],
  ally_exclusions: [],
  lifecycle: { added: {}, removed: {} },
};

const PROFILE: AbilityProfile = {
  damageType: "magic",
  attackType: "ranged",
  playstyle: {
    damage: 4,
    durability: 2,
    crowdControl: 3,
    mobility: 2,
    utility: 2,
  },
  abilities: [],
};

const BASE_CONTEXT: DecisionContext = {
  championSlug: "test-champion",
  round: 2,
  screenRarity: "gold",
  mode: "competitive",
  ownedAugmentSlugs: [],
  currentItemIds: [],
  plannedItemIds: [],
  rerollsRemaining: 1,
  goldenRerollAvailable: false,
};

function augment(
  slug: string,
  winRate: number | null,
  options: {
    rarity?: "silver" | "gold" | "prismatic";
    kitTags?: ChampionTag[];
    systemBreaker?: boolean;
    wikiDescription?: string;
    set?: string;
    wikiSet?: string;
    availabilityStatus?: string;
    lifecycle?: string;
  } = {},
) {
  return {
    slug,
    name: slug,
    rarity: options.rarity ?? "gold",
    win_rate: winRate,
    icon: `${slug}.png`,
    wikiDescription: options.wikiDescription ?? "Gain a useful combat bonus.",
    kit_tags: options.kitTags ?? [],
    set: options.set,
    wikiSet: options.wikiSet,
    availability: options.availabilityStatus ? { status: options.availabilityStatus } : undefined,
    flags: {
      lifecycle: options.lifecycle ?? "active",
      system_breaker: options.systemBreaker ?? false,
    },
  };
}

function data(
  augments: ReturnType<typeof augment>[],
  overrides: Partial<DecisionEngineData> = {},
): DecisionEngineData {
  return {
    champion: {
      slug: BASE_CONTEXT.championSlug,
      winRate: 50,
      kitTags: ["ability", "cc"],
      abilityProfile: PROFILE,
    },
    augments,
    poolRules: EMPTY_POOL_RULES,
    ...overrides,
  };
}

describe("decision grade contract", () => {
  test("uses the frozen descending same-pool percentile bands", () => {
    expect(GRADE_BANDS).toEqual({
      hot: [0, 0.1],
      strong: [0.1, 0.3],
      steady: [0.3, 0.6],
      average: [0.6, 0.85],
      weak: [0.85, 1],
    });
    expect([0, 0.1, 0.3, 0.6, 0.85, 1].map(gradeForPercentile)).toEqual([
      "hot",
      "strong",
      "steady",
      "average",
      "weak",
      "weak",
    ]);
  });
});

describe("evaluateDecision contract", () => {
  test("confirmed-live system breaker augments are ranked without an observed-live override", () => {
    const jeweled = augment("jeweled-gauntlet", 56, {
      rarity: "gold",
      kitTags: ["ability"],
      systemBreaker: true,
      availabilityStatus: "confirmed_live",
    });

    const result = evaluateDecision(
      {
        ...BASE_CONTEXT,
        offeredAugmentSlugs: ["jeweled-gauntlet"],
      },
      data([
        jeweled,
        augment("gold-baseline", 50, { kitTags: ["ability"] }),
      ]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.poolSize).toBe(2);
    expect(result.candidates[0]).toMatchObject({
      augmentSlug: "jeweled-gauntlet",
      confidence: "high",
    });
    expect(result.candidates[0].warnings).not.toContain("hard-incompatible");
    expect(result.candidates[0].warnings).not.toContain("excluded:removed");
    expect(result.candidates[0].reasons).toContain("novelty:system-breaker");
  });

  test("only same-rarity eligible augments form the comparison pool", () => {
    const result = evaluateDecision(
      BASE_CONTEXT,
      data([
        augment("gold-best", 60),
        augment("gold-middle", 52),
        augment("gold-worst", 44),
        augment("silver-higher", 99, { rarity: "silver" }),
        augment("gold-ineligible", 99, { kitTags: ["attack"] }),
      ]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.poolSize).toBe(3);
    expect(result.candidates.map((candidate) => candidate.augmentSlug)).toEqual([
      "gold-best",
      "gold-middle",
      "gold-worst",
    ]);
    expect(result.candidates.map((candidate) => candidate.percentile)).toEqual([
      0,
      0.5,
      1,
    ]);
  });

  test("three visible offers can all be average or weak", () => {
    const augments = Array.from({ length: 10 }, (_, index) =>
      augment(`gold-${index + 1}`, 60 - index),
    );
    const result = evaluateDecision(
      {
        ...BASE_CONTEXT,
        offeredAugmentSlugs: ["gold-8", "gold-9", "gold-10"],
      },
      data(augments),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.candidates.map((candidate) => candidate.grade)).toEqual([
      "average",
      "weak",
      "weak",
    ]);
  });

  test("hard-incompatible offered augments are always weak and carry warnings", () => {
    const result = evaluateDecision(
      {
        ...BASE_CONTEXT,
        championSlug: "garen",
        offeredAugmentSlugs: ["overflow", "universal"],
      },
      data(
        [
          augment("overflow", 62, {
            kitTags: ["mana"],
            wikiDescription: "Double mana costs for bonus damage.",
          }),
          augment("universal", 50),
        ],
        {
          champion: {
            slug: "garen",
            winRate: 50,
            kitTags: ["ability"],
            abilityProfile: PROFILE,
          },
        },
      ),
      DEFAULT_MODEL_CONFIG,
    );

    const incompatible = result.candidates.find(
      (candidate) => candidate.augmentSlug === "overflow",
    );
    expect(incompatible?.grade).toBe("weak");
    expect(incompatible?.warnings).toContain("hard-incompatible");
  });

  test("competitive and exploration modes can rank the same eligible augments differently", () => {
    const engineData = data(
      [
        augment("reliable", 62),
        augment("high-ceiling", 50, { systemBreaker: true }),
        augment("baseline", 52),
      ],
      {
        mechanicalInteractions: {
          "high-ceiling": { type: "synergy", strength: 3 },
        },
      },
    );

    const competitive = evaluateDecision(
      BASE_CONTEXT,
      engineData,
      DEFAULT_MODEL_CONFIG,
    );
    const exploration = evaluateDecision(
      { ...BASE_CONTEXT, mode: "exploration" },
      engineData,
      DEFAULT_MODEL_CONFIG,
    );

    expect(competitive.candidates[0].augmentSlug).toBe("reliable");
    expect(exploration.candidates[0].augmentSlug).toBe("high-ceiling");
  });

  test("Patch 26.12 decisions contain no Trait or Set bonus", () => {
    const result = evaluateDecision(
      BASE_CONTEXT,
      data([
        augment("legacy-labeled", 55, {
          set: "Legacy Set",
          wikiSet: "Legacy Wiki Set",
        }),
        augment("plain", 54),
      ]),
      DEFAULT_MODEL_CONFIG,
    );

    for (const candidate of result.candidates) {
      expect(Object.keys(candidate.breakdown).join(" ").toLowerCase()).not.toMatch(
        /trait|set/,
      );
      expect([...candidate.reasons, ...candidate.warnings].join(" ").toLowerCase()).not.toMatch(
        /trait|set/,
      );
    }
  });

  test("clamps the rarity prior without clamping the observed win rate", () => {
    const result = evaluateDecision(
      {
        ...BASE_CONTEXT,
        offeredAugmentSlugs: ["observed-above-clamp"],
      },
      data([
        augment("observed-above-clamp", 80),
        augment("high-peer-1", 100),
        augment("high-peer-2", 100),
      ]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.candidates[0].breakdown.reliability).toBe(77);
  });

  test("excludes owned, mutually-exclusive, and already-seen augments from the residual pool", () => {
    const result = evaluateDecision(
      {
        ...BASE_CONTEXT,
        ownedAugmentSlugs: ["owned"],
        seenOfferSlugs: ["seen"],
      },
      data(
        [
          augment("owned", 60),
          augment("blocked-by-owned", 59),
          augment("seen", 58),
          augment("residual", 57),
        ],
        {
          poolRules: {
            ...EMPTY_POOL_RULES,
            mutually_exclusive: [["owned", "blocked-by-owned"]],
          },
        },
      ),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.poolSize).toBe(1);
    expect(result.candidates.map((candidate) => candidate.augmentSlug)).toEqual([
      "residual",
    ]);
  });

  test("returns bounded residual-pool probabilities without exposing augment win rate", () => {
    const result = evaluateDecision(
      {
        ...BASE_CONTEXT,
        offeredAugmentSlugs: ["a"],
      },
      data([
        augment("a", 56),
        augment("b", 55),
        augment("c", 54),
        augment("d", 53),
      ]),
      DEFAULT_MODEL_CONFIG,
    );
    const candidate = result.candidates[0];

    expect(candidate.probability).toEqual({
      initialThree: 0.75,
      withNormalRerolls: 1,
    });
    expect(candidate).not.toHaveProperty("win_rate");
    expect(candidate).not.toHaveProperty("winRate");
  });

  test("treats Golden Reroll as a separate stance, not extra normal draws", () => {
    const result = evaluateDecision(
      {
        ...BASE_CONTEXT,
        goldenRerollAvailable: true,
        rerollsRemaining: 0,
        offeredAugmentSlugs: ["weak"],
      },
      data([
        augment("best", 60),
        augment("middle", 55),
        augment("weak", 45),
        augment("other", 50),
      ]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.reroll.stance).toBe("golden-reroll");
    expect(result.reroll.reasons).toContain("golden-reroll-separate-pool");
    expect(result.candidates[0].probability.withNormalRerolls).toBe(
      result.candidates[0].probability.initialThree,
    );
  });
});

describe("no data yet (26.21 P9)", () => {
  test("an offered augment with no win rate gets no grade and sits below the ranked cards", () => {
    const result = evaluateDecision(
      { ...BASE_CONTEXT, offeredAugmentSlugs: ["unmeasured", "weak", "best"] },
      data([
        augment("best", 60),
        augment("middle", 55),
        augment("weak", 45),
        augment("unmeasured", null),
      ]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.candidates.map((candidate) => candidate.augmentSlug)).toEqual([
      "best",
      "weak",
      "unmeasured",
    ]);
    expect(result.candidates[2].grade).toBe("no-data");
    expect(result.candidates[2].reasons).toContain("reliability:no-data");
  });

  test("an augment with no data takes no percentile slot from measured augments", () => {
    const measured = [augment("best", 60), augment("middle", 55), augment("weak", 45)];
    const offered = { ...BASE_CONTEXT, offeredAugmentSlugs: ["best", "middle", "weak"] };
    const without = evaluateDecision(offered, data(measured), DEFAULT_MODEL_CONFIG);
    const withUnmeasured = evaluateDecision(
      offered,
      data([...measured, augment("new-a", null), augment("new-b", null)]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(withUnmeasured.candidates.map((c) => [c.augmentSlug, c.grade, c.percentile])).toEqual(
      without.candidates.map((c) => [c.augmentSlug, c.grade, c.percentile]),
    );
    // The offer pool still holds them: they can be drawn, they just aren't graded.
    expect(withUnmeasured.poolSize).toBe(5);
  });

  test("a newly added augment's preview 0 is no data, not a 0% win rate", () => {
    const result = evaluateDecision(
      { ...BASE_CONTEXT, offeredAugmentSlugs: ["fresh"] },
      data([augment("best", 60), augment("fresh", 0, { lifecycle: "added" })]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.candidates[0].grade).toBe("no-data");
  });

  test("no-data cards are listed by name, not by a placeholder score", () => {
    const result = evaluateDecision(
      { ...BASE_CONTEXT, offeredAugmentSlugs: ["zeta", "alpha", "mid"] },
      data([
        augment("zeta", null, { systemBreaker: true }),
        augment("alpha", null),
        augment("mid", null),
        augment("measured", 52),
      ]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.candidates.map((c) => c.augmentSlug)).toEqual(["alpha", "mid", "zeta"]);
    expect(result.candidates.every((c) => c.grade === "no-data")).toBe(true);
  });

  test("with no measured offer the reroll advice says the offers are not measured", () => {
    const result = evaluateDecision(
      { ...BASE_CONTEXT, rerollsRemaining: 1, offeredAugmentSlugs: ["a", "b", "c"] },
      data([augment("a", null), augment("b", null), augment("c", null), augment("d", 50)]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.reroll).toEqual({ stance: "consider", reasons: ["offers-not-measured"] });
  });

  test("the reroll advice reads the best measured offer, not a no-data card listed above it", () => {
    const result = evaluateDecision(
      { ...BASE_CONTEXT, rerollsRemaining: 1, offeredAugmentSlugs: ["new", "best"] },
      data([
        augment("new", null),
        augment("best", 60),
        augment("b", 55),
        augment("c", 52),
        augment("d", 50),
        augment("e", 48),
      ]),
      DEFAULT_MODEL_CONFIG,
    );

    expect(result.candidates[0]).toMatchObject({ augmentSlug: "best", grade: "hot" });
    expect(result.reroll.stance).toBe("keep");
  });
});


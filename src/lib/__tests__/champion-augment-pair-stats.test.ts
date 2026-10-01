import { describe, expect, it } from "vitest";
import {
  buildChampionAugmentPairStats,
  type ChampionPairFeed,
} from "@/lib/champions/augment-pair-stats";

function feed(status = "champion-specific"): ChampionPairFeed {
  return {
    patch: "26.19",
    dataDate: "2026-09-26",
    provenance: { provider: "aramgg" },
    semantics: { "augments[].winRate": { status } },
    units: {
      appearanceRate: {
        status: "unconfirmed",
        meaning: "provider pair appearance rate; denominator not defined",
      },
    },
    champions: {
      yasuo: {
        augments: [
          {
            sourceSlug: "1002",
            augmentId: "ApexInventor",
            sourceKey: "ApexInventor",
            name: "Apex Inventor",
            rarity: "gold",
            population: "tencent/CN",
            appearanceRate: 0.85,
            winRate: 50.33,
            games: 2110,
            wins: 1062,
          },
          {
            sourceSlug: "9999",
            augmentId: null,
            name: "Provider-only augment",
            rarity: "silver",
            appearanceRate: 1.2,
            winRate: null,
            games: null,
            wins: null,
          },
        ],
      },
    },
  };
}

describe("champion augment pair stats truth boundary", () => {
  it("exposes denominator-backed champion-specific WR and keeps appearance separate", () => {
    const stats = buildChampionAugmentPairStats(feed(), "yasuo");
    expect(stats?.provider).toBe("aramgg");
    expect(stats?.winRateSemantics).toBe("champion-specific");
    expect(stats?.appearanceRateStatus).toBe("unconfirmed");
    expect(stats?.rows[0]).toMatchObject({
      sourceSlug: "1002",
      augmentId: "ApexInventor",
      sourceKey: "ApexInventor",
      appearancePopulation: "tencent/CN",
      winRate: 50.33,
      wins: 1062,
      games: 2110,
      appearanceRate: 0.85,
    });
    expect(stats?.rows[0]).not.toHaveProperty("pickRate");
    expect(stats?.rows[0]).not.toHaveProperty("pr");
  });

  it("keeps unresolved provider rows without inventing an augment id", () => {
    const stats = buildChampionAugmentPairStats(feed(), "yasuo");
    expect(stats?.rows[1]).toMatchObject({
      sourceSlug: "9999",
      augmentId: null,
      winRate: null,
      appearanceRate: 1.2,
    });
  });

  it("does not expose a pair WR when feed semantics are not champion-specific", () => {
    const stats = buildChampionAugmentPairStats(feed("global-copy"), "yasuo");
    expect(stats?.rows[0]).toMatchObject({
      winRate: null,
      wins: null,
      games: null,
      appearanceRate: 0.85,
    });
  });

  it("fails closed when wins/games do not reproduce the provider WR", () => {
    const bad = feed();
    bad.champions!.yasuo.augments![0] = {
      ...bad.champions!.yasuo.augments![0],
      wins: 900,
    };
    const stats = buildChampionAugmentPairStats(bad, "yasuo");
    expect(stats?.rows[0]).toMatchObject({ winRate: null, wins: null, games: null });
  });

  it("requires a known champion and feed observation", () => {
    expect(buildChampionAugmentPairStats(feed(), "missing")).toBeNull();
    expect(buildChampionAugmentPairStats({ champions: { yasuo: { augments: [] } } }, "yasuo")).toBeNull();
  });
});

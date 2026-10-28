import { describe, expect, it } from "vitest";
import { matchAugmentName, type OverlayAugmentLookup } from "../scoring/offer-lookup";
import type { PoolAugment } from "../scoring";
import { rerollBeatsBest, type ChampionRates } from "../model/reroll";
import type { OverlayAugment, OverlayData } from "./data";
import { makeChampionIdResolver, withGradedAugments, withLiveAugments } from "./engine";

const sniper = {
  slug: "skilled-sniper",
  name: "Skilled Sniper",
  win_rate: 49,
  score: 60,
  tier: "A",
  rarity: "gold",
  probability: 0.1,
  probabilityWithReroll: 0.2,
} as PoolAugment;
const bundled: OverlayAugmentLookup = new Map([
  ["skilledsniper", sniper],
  ["老練狙擊手", sniper],
]);

describe("withLiveAugments", () => {
  it("lets a card newer than the build be read", () => {
    const lookup = withLiveAugments(bundled, [
      { slug: "heavy-crown", rarity: "gold", names: ["Heavy Crown", "沉重王冠"] },
    ]);
    expect(matchAugmentName("沉重王冠", lookup)?.slug).toBe("heavy-crown");
    expect(matchAugmentName("Heavy Crown", lookup)?.slug).toBe("heavy-crown");
    expect(matchAugmentName("老練狙擊手", lookup)).toBe(sniper);
  });

  it("keeps the bundled augment for names it already has", () => {
    const lookup = withLiveAugments(bundled, [
      { slug: "skilled-sniper", rarity: "gold", names: ["Skilled Sniper", "老練狙擊手"] },
    ]);
    expect(lookup).toBe(bundled);
  });
});

describe("makeChampionIdResolver", () => {
  const data = {
    champions: [
      { slug: "smolder", name: "Smolder", id: "901" },
      { slug: "twistedfate", name: "Twisted Fate", id: "4" },
      { slug: "no-key", name: "No Key" },
    ],
  } as OverlayData;
  const slugOf = makeChampionIdResolver(data);

  it("turns the client's champion id into the catalog slug", () => {
    expect(slugOf(901)).toBe("smolder");
    expect(slugOf(4)).toBe("twistedfate");
  });

  it("knows nothing about an id the catalog lacks", () => {
    expect(slugOf(99999)).toBeNull();
    expect(slugOf(0)).toBeNull();
  });
});

describe("withGradedAugments", () => {
  // The catalog's tombstone calls these removed; ARAMKit has them in 26.21 games.
  const pursuit = {
    slug: "pursuit-of-power",
    name: "Pursuit of Power",
    name_zh_TW: "追求力量",
    rarity: "gold",
    flags: { lifecycle: "removed" },
  } as OverlayAugment;
  const still = {
    slug: "still-here",
    name: "Still Here",
    name_zh_TW: "屹立不退",
    rarity: "gold",
    flags: { lifecycle: "active" },
  } as OverlayAugment;
  const row = (wr: number) => ({
    wr,
    pr: null,
    rarity: "gold" as const,
    picks: {},
    prPicks: {},
    wrChange: null,
  });
  const rates = (over: Partial<ChampionRates> = {}): ChampionRates => ({
    provider: "aramkit",
    patch: "26.21",
    dataDate: "2026-10-24",
    augments: { "pursuit-of-power": row(50.8), "still-here": row(52.8) },
    tiers: { "pursuit-of-power": 2, "still-here": 2 },
    live: [{ slug: "still-here", rarity: "gold", names: ["Still Here", "屹立不退"] }],
    pool: { "still-here": 2, flashy: 3 },
    changeSince: null,
    gamePatch: "26.21",
    builds: null,
    ...over,
  });

  it("lets a card the catalog calls removed be read when ARAMKit grades it this patch", () => {
    const graded = withGradedAugments(rates(), [pursuit, still]);
    const lookup = withLiveAugments(new Map(), graded.live);
    expect(matchAugmentName("追求力量", lookup)?.slug).toBe("pursuit-of-power");
    expect(matchAugmentName("Pursuit of Power", lookup)?.slug).toBe("pursuit-of-power");
    expect(graded.live.find((a) => a.slug === "pursuit-of-power")?.rarity).toBe("gold");
  });

  it("puts it in the reroll pool with its tier, so a reroll counts it", () => {
    const graded = withGradedAugments(rates(), [pursuit, still]);
    expect(graded.pool).toEqual({ "still-here": 2, flashy: 3, "pursuit-of-power": 2 });
    const rarityOf = new Map(graded.live.map((a) => [a.slug, a.rarity]));
    // Both cards S: the reroll looks for something better than S, from the pool minus the screen.
    const odds = rerollBeatsBest(
      ["pursuit-of-power", "still-here"],
      [2, 2],
      { ...graded.pool, "tooth-fairy": 1 },
      new Map([...rarityOf, ["flashy", "gold"], ["tooth-fairy", "gold"]]),
    );
    expect(odds).toEqual({ up: 1 / 2, poolSize: 2, best: 0 });
  });

  it("leaves the answer alone when every graded augment is already live", () => {
    const answer = rates({ augments: { "still-here": row(52.8) } });
    expect(withGradedAugments(answer, [pursuit, still])).toBe(answer);
  });

  it("waits for ARAMKit to reach the patch being played", () => {
    // While it lags, augments Riot just removed still have rows.
    const answer = rates({ patch: "26.20" });
    expect(withGradedAugments(answer, [pursuit, still])).toBe(answer);
    const unknownPatch = rates({ gamePatch: null });
    expect(withGradedAugments(unknownPatch, [pursuit, still])).toBe(unknownPatch);
  });

  it("skips a graded augment this build has no name for", () => {
    const answer = rates();
    expect(withGradedAugments(answer, [still])).toBe(answer);
  });

  it("copes with an answer that has no pool or tiers", () => {
    const graded = withGradedAugments(rates({ pool: null, tiers: null }), [pursuit, still]);
    expect(graded.pool).toBeNull();
    expect(graded.live.map((a) => a.slug)).toContain("pursuit-of-power");
  });
});

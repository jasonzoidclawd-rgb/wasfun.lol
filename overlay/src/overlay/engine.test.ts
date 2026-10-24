import { describe, expect, it } from "vitest";
import { matchAugmentName, type OverlayAugmentLookup } from "../scoring/offer-lookup";
import type { PoolAugment } from "../scoring";
import type { OverlayData } from "./data";
import { makeChampionIdResolver, withLiveAugments } from "./engine";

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

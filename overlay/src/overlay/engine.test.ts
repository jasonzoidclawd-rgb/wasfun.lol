import { describe, expect, it } from "vitest";
import { matchAugmentName, type OverlayAugmentLookup } from "../scoring/offer-lookup";
import type { PoolAugment } from "../scoring";
import { withLiveAugments } from "./engine";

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

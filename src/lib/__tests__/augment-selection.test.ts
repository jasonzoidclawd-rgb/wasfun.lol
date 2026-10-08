import { describe, expect, test } from "vitest";
import {
  advanceOcrSelection,
  addAugmentAliases,
  isCompleteThreeCardOffer,
  matchAugment,
  matchAugmentFrame,
  completeRound,
  isNewOfferScreen,
  pendingRound,
  shopLikelyOpen,
  shouldClearOcrStateForGameflow,
  shouldRunOcrForGameflow,
  unlockedRounds,
} from "../../../overlay/src/augmentSelection";
import type { PoolAugment } from "../../../overlay/src/scoring";

function augment(slug: string, name: string, name_zh_TW: string): PoolAugment {
  return {
    slug,
    name,
    name_zh_TW,
    win_rate: 50,
    score: 50,
    tier: "B",
    rarity: "gold",
    probability: 0,
    probabilityWithReroll: 0,
  };
}

describe("overlay augment selection matching", () => {
  // ARAM: Mayhem (wiki): a screen unlocks at levels 3, 7, 11 and 15, appears
  // only once the shop is open (dead, or back on the spawn platform), and
  // several unlocked screens are offered one after another, in order.
  test("each augment level threshold unlocks one round", () => {
    expect(unlockedRounds(2)).toBe(0);
    expect(unlockedRounds(3)).toBe(1);
    expect(unlockedRounds(8)).toBe(2);
    expect(unlockedRounds(11)).toBe(3);
    expect(unlockedRounds(18)).toBe(4);
  });

  test("an unlocked round stays pending after the player levels past its threshold", () => {
    // Reached 7 while alive, levelled to 9 before dying: round 2 is still owed.
    expect(pendingRound(9, 1)).toBe(2);
    expect(pendingRound(9, 2)).toBeNull();
  });

  test("queued rounds are offered in order, not labelled by the current level", () => {
    // Reached 11 and 15 before dying: the first screen is round 3, then round 4.
    expect(pendingRound(15, 2)).toBe(3);
    expect(pendingRound(15, completeRound(2, 3))).toBe(4);
    expect(pendingRound(15, completeRound(completeRound(2, 3), 4))).toBeNull();
  });

  test("completing a round twice counts it once", () => {
    // A confirmed pick and the screen closing both report the same round.
    expect(completeRound(completeRound(1, 2), 2)).toBe(2);
    expect(completeRound(3, 2)).toBe(3);
  });

  test("a frame sharing no card with the last offer is the next queued screen, not a reroll", () => {
    const first = ["a", "b", "c"];
    expect(isNewOfferScreen(first, ["a", "b", "x"])).toBe(false); // one card rerolled
    expect(isNewOfferScreen(first, ["x", "y", "z"])).toBe(true);
    expect(isNewOfferScreen([], ["x", "y", "z"])).toBe(false);
  });

  test("looks for a pending screen only while the shop can be open", () => {
    expect(shopLikelyOpen({ isDead: false, gameTime: 20, lastDeadAt: null })).toBe(true); // game start
    expect(shopLikelyOpen({ isDead: true, gameTime: 400, lastDeadAt: 400 })).toBe(true);
    expect(shopLikelyOpen({ isDead: false, gameTime: 420, lastDeadAt: 400 })).toBe(true); // just respawned
    expect(shopLikelyOpen({ isDead: false, gameTime: 500, lastDeadAt: 400 })).toBe(false); // out fighting
    expect(shopLikelyOpen({ isDead: false, gameTime: 500, lastDeadAt: null })).toBe(false);
  });

  test("ends selection only after raw card text disappears for two consecutive OCR passes", () => {
    const seen = advanceOcrSelection(
      { hasSeenCards: false, emptyPasses: 0 },
      3,
    );
    const rerollGap = advanceOcrSelection(seen, 0);
    const newCards = advanceOcrSelection(rerollGap, 3);
    const firstEmpty = advanceOcrSelection(newCards, 0);
    const secondEmpty = advanceOcrSelection(firstEmpty, 0);

    expect(rerollGap.shouldStop).toBe(false);
    expect(newCards.emptyPasses).toBe(0);
    expect(firstEmpty.shouldStop).toBe(false);
    expect(secondEmpty.shouldStop).toBe(true);
  });

  test("preserves three-card slot order from OCR fixture frames", () => {
    const left = augment("left-card", "Left Card", "左卡");
    const middle = augment("middle-card", "Middle Card", "中卡");
    const right = augment("right-card", "Right Card", "右卡");
    const lookup = new Map<string, PoolAugment>([
      [left.name, left],
      [middle.name, middle],
      [right.name, right],
    ]);

    const matched = matchAugmentFrame(
      [
        { text: "Right Card", region_index: 2 },
        { text: "Left Card", region_index: 0 },
        { text: "Middle Card", region_index: 1 },
      ],
      lookup,
    );

    expect(matched.map((card) => card.augment.slug)).toEqual([
      "left-card",
      "middle-card",
      "right-card",
    ]);
    expect(isCompleteThreeCardOffer(matched)).toBe(true);
  });

  test("keeps partial reads incomplete while preserving recognized slots", () => {
    const left = augment("left-card", "Left Card", "左卡");
    const right = augment("right-card", "Right Card", "右卡");
    const lookup = new Map<string, PoolAugment>([
      [left.name, left],
      [right.name, right],
    ]);

    const matched = matchAugmentFrame(
      [
        { text: "Left Card", region_index: 0 },
        { text: "unreadable", region_index: 1 },
        { text: "Right Card", region_index: 2 },
      ],
      lookup,
    );

    expect(matched.map((card) => card.regionIndex)).toEqual([0, 2]);
    expect(isCompleteThreeCardOffer(matched)).toBe(false);
  });

  test("treats reroll refresh frames as transient gaps, not selection exit", () => {
    const firstCards = advanceOcrSelection({ hasSeenCards: false, emptyPasses: 0 }, 3);
    const refreshGap = advanceOcrSelection(firstCards, 0);
    const refreshedCards = advanceOcrSelection(refreshGap, 2);

    expect(refreshGap.shouldStop).toBe(false);
    expect(refreshGap.emptyPasses).toBe(1);
    expect(refreshedCards.shouldStop).toBe(false);
    expect(refreshedCards.emptyPasses).toBe(0);
  });

  test("clears stale OCR state when normalized gameflow leaves live capture", () => {
    expect(shouldRunOcrForGameflow({ liveCaptureAllowed: true })).toBe(true);
    expect(shouldClearOcrStateForGameflow({ liveCaptureAllowed: true })).toBe(false);

    expect(shouldRunOcrForGameflow({ liveCaptureAllowed: false })).toBe(false);
    expect(shouldClearOcrStateForGameflow({ liveCaptureAllowed: false })).toBe(true);
  });

  test("matches Steel Your Heart OCR aliases", () => {
    const steelHeart = augment(
      "quest-steel-your-heart",
      "Quest: Steel Your Heart",
      "任務：心鋼起來",
    );
    const lookup = new Map<string, PoolAugment>([
      [steelHeart.name, steelHeart],
      [steelHeart.name_zh_TW!, steelHeart],
    ]);

    addAugmentAliases(lookup, steelHeart);

    expect(matchAugment("任務:鋼鐵雄心", lookup)?.slug).toBe("quest-steel-your-heart");
    expect(matchAugment("任務：鋼鐵雄心", lookup)?.slug).toBe("quest-steel-your-heart");
  });

  test("matches one-character Traditional Chinese OCR drift", () => {
    const poroBlaster = augment("poro-blaster", "Poro Blaster", "普羅能量炮");
    const lookup = new Map<string, PoolAugment>([
      [poroBlaster.name, poroBlaster],
      [poroBlaster.name_zh_TW!, poroBlaster],
    ]);

    expect(matchAugment("普纖能量炮", lookup)?.slug).toBe("poro-blaster");
  });
});

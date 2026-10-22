import { describe, expect, it } from "vitest";
import { NO_PICKS, pickNumber, trackPicks, type PickCount } from "./pickCount";

const start = { level: 3, gameTime: 5 };
const look = (count: PickCount, open: boolean, cards: boolean, level = 3) =>
  trackPicks(count, "brand", open, cards, { level, gameTime: 600 });

describe("trackPicks and pickNumber", () => {
  it("counts augment picks as their screens close", () => {
    let count = trackPicks(NO_PICKS, "brand", false, false, start);
    expect(pickNumber(count, 3)?.stats).toBe(1);
    count = look(count, true, true);
    expect(pickNumber(count, 3)?.stats).toBe(1);
    count = look(count, false, false);
    expect(count.done).toBe(1);
    count = look(count, true, true, 7);
    expect(pickNumber(count, 7)?.stats).toBe(2);
  });

  it("does not count ability upgrades or stat anvils", () => {
    let count = trackPicks(NO_PICKS, "brand", false, false, start);
    count = look(count, true, false);
    count = look(count, false, false);
    expect(count.done).toBe(0);
  });

  it("never goes past the picks the level has unlocked", () => {
    let count = trackPicks(NO_PICKS, "brand", false, false, start);
    count = look(count, true, true);
    count = look(count, false, false);
    expect(pickNumber(count, 6)?.stats).toBe(1);
    expect(pickNumber(count, 7)?.stats).toBe(2);
  });

  it("takes the unlocked picks as done when it starts late", () => {
    const count = trackPicks(NO_PICKS, "brand", false, false, { level: 12, gameTime: 900 });
    expect(count.done).toBe(3);
    expect(pickNumber(count, 15)?.stats).toBe(4);
  });

  it("treats a screen past the unlocked picks as extra, with no pick split", () => {
    let count = trackPicks(NO_PICKS, "brand", false, false, start);
    count = look(count, true, true);
    count = look(count, false, false);
    // K/DA photocards complete at level 6, one pick in
    count = look(count, true, true, 6);
    expect(pickNumber(count, 6)).toEqual({ screen: 2, stats: null });
    count = look(count, false, false, 6);
    expect(count).toMatchObject({ done: 2, extras: 1 });
    // the regular second pick still reads as pick 2
    count = look(count, true, true, 7);
    expect(pickNumber(count, 7)).toEqual({ screen: 3, stats: 2 });
  });

  it("counts up to six screens, the fifth and sixth as extras", () => {
    let count = trackPicks(NO_PICKS, "brand", false, false, start);
    for (const level of [3, 7, 11, 15]) {
      count = look(count, true, true, level);
      count = look(count, false, false, level);
    }
    count = look(count, true, true, 17);
    expect(pickNumber(count, 17)).toEqual({ screen: 5, stats: null });
    count = look(count, false, false, 17);
    count = look(count, true, true, 18);
    expect(pickNumber(count, 18)).toEqual({ screen: 6, stats: null });
    count = look(count, false, false, 18);
    count = look(count, true, true, 18);
    expect(pickNumber(count, 18)?.screen).toBe(6);
  });

  it("starts over with the next game", () => {
    let count = trackPicks(NO_PICKS, "brand", true, true, start);
    count = look(count, false, false);
    count = trackPicks(count, null, false, false, null);
    expect(pickNumber(count, null)).toBeNull();
    count = trackPicks(count, "brand", false, false, start);
    expect(count.done).toBe(0);
  });
});

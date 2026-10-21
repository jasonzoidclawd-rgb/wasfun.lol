import { describe, expect, it } from "vitest";
import { NO_PICKS, pickNumber, trackPicks, type PickCount } from "./pickCount";

const start = { level: 3, gameTime: 5 };
const look = (count: PickCount, open: boolean, cards: boolean, level = 3) =>
  trackPicks(count, "brand", open, cards, { level, gameTime: 600 });

describe("trackPicks and pickNumber", () => {
  it("counts augment picks as their screens close", () => {
    let count = trackPicks(NO_PICKS, "brand", false, false, start);
    expect(pickNumber(count, 3)).toBe(1);
    count = look(count, true, true);
    expect(pickNumber(count, 3)).toBe(1);
    count = look(count, false, false);
    expect(count.done).toBe(1);
    count = look(count, true, true, 7);
    expect(pickNumber(count, 7)).toBe(2);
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
    expect(pickNumber(count, 6)).toBe(1);
    expect(pickNumber(count, 7)).toBe(2);
  });

  it("takes the unlocked picks as done when it starts late", () => {
    const count = trackPicks(NO_PICKS, "brand", false, false, { level: 12, gameTime: 900 });
    expect(count.done).toBe(3);
    expect(pickNumber(count, 15)).toBe(4);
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

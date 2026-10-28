import { describe, expect, test } from "vitest";
import { augmentRoundFor } from "./augmentRound";

const LEVELS = [3, 7, 11, 15] as const;

describe("augmentRoundFor", () => {
  test("follows the level thresholds for ordinary rounds", () => {
    expect(augmentRoundFor({ level: 2, levels: LEVELS, pickedAugments: [], extraPickSlugs: [], offeredSlugs: [] })).toBeNull();
    expect(augmentRoundFor({ level: 9, levels: LEVELS, pickedAugments: ["a"], extraPickSlugs: [], offeredSlugs: ["x", "y", "z"] })).toEqual({ round: 2, level: 7 });
  });

  // PBE footage (Yozu, 2026-10-09): the K/DA reward arrived at level 6, after
  // one pick, as a normal 3-card screen once the photocard set completed.
  test("a fresh screen after every level round is picked is the K/DA extra pick", () => {
    expect(
      augmentRoundFor({ level: 6, levels: LEVELS, pickedAugments: ["a"], extraPickSlugs: [], offeredSlugs: ["x", "y", "z"] }),
    ).toEqual({ round: 5, level: 3 });
    expect(
      augmentRoundFor({ level: 14, levels: LEVELS, pickedAugments: ["a", "b", "c"], extraPickSlugs: [], offeredSlugs: ["x", "y", "z"] }),
    ).toEqual({ round: 5, level: 11 });
  });

  test("the screen just picked from is not mistaken for an extra pick", () => {
    expect(
      augmentRoundFor({ level: 14, levels: LEVELS, pickedAugments: ["a", "b", "c"], extraPickSlugs: [], offeredSlugs: ["c", "y", "z"] }),
    ).toEqual({ round: 3, level: 11 });
  });

  test("after the extra pick, round 4 at level 15 is round 4", () => {
    expect(
      augmentRoundFor({ level: 15, levels: LEVELS, pickedAugments: ["a", "b", "c", "k"], extraPickSlugs: ["k"], offeredSlugs: ["x", "y", "z"] }),
    ).toEqual({ round: 4, level: 15 });
    expect(
      augmentRoundFor({ level: 16, levels: LEVELS, pickedAugments: ["a", "b", "c", "k", "d"], extraPickSlugs: ["k"], offeredSlugs: ["d", "y", "z"] }),
    ).toEqual({ round: 4, level: 15 });
  });

  // A player saw six screens in one game: a second photocard reward is round 6.
  test("a second extra pick is round 6, and a third fresh screen is not an extra", () => {
    expect(
      augmentRoundFor({ level: 16, levels: LEVELS, pickedAugments: ["a", "b", "c", "k", "d"], extraPickSlugs: ["k"], offeredSlugs: ["x", "y", "z"] }),
    ).toEqual({ round: 6, level: 15 });
    expect(
      augmentRoundFor({ level: 16, levels: LEVELS, pickedAugments: ["a", "b", "c", "k", "d", "m"], extraPickSlugs: ["k", "m"], offeredSlugs: ["m", "y", "z"] }),
    ).toEqual({ round: 6, level: 15 });
    expect(
      augmentRoundFor({ level: 8, levels: LEVELS, pickedAugments: ["a", "k", "b", "m"], extraPickSlugs: ["k", "m"], offeredSlugs: ["k", "y", "z"] }),
    ).toEqual({ round: 5, level: 7 });
    expect(
      augmentRoundFor({ level: 18, levels: LEVELS, pickedAugments: ["a", "b", "c", "k", "d", "m"], extraPickSlugs: ["k", "m"], offeredSlugs: ["x", "y", "z"] }),
    ).toEqual({ round: 4, level: 15 });
  });

  test("an extra pick after all four rounds is round 5", () => {
    expect(
      augmentRoundFor({ level: 17, levels: LEVELS, pickedAugments: ["a", "b", "c", "d"], extraPickSlugs: [], offeredSlugs: ["x", "y", "z"] }),
    ).toEqual({ round: 5, level: 15 });
  });
});

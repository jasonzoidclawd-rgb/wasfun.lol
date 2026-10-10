import { describe, expect, it } from "vitest";
import { shouldFlashLockOn } from "./lockOn";

const hidden = { found: false, foreground: false };
const background = { found: true, foreground: false };
const front = { found: true, foreground: true };

describe("shouldFlashLockOn", () => {
  it("flashes when the game first comes to the front", () => {
    expect(shouldFlashLockOn(null, front)).toBe(true);
    expect(shouldFlashLockOn(hidden, front)).toBe(true);
    expect(shouldFlashLockOn(background, front)).toBe(true);
  });

  it("stays quiet while the game is not in front or already was", () => {
    expect(shouldFlashLockOn(null, hidden)).toBe(false);
    expect(shouldFlashLockOn(front, background)).toBe(false);
    expect(shouldFlashLockOn(front, front)).toBe(false);
  });
});

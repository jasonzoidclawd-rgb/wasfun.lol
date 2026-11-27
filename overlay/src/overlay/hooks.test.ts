import { describe, expect, it } from "vitest";
import { sameAnswer } from "./hooks";

describe("sameAnswer", () => {
  it("treats an answer with the same data as the same, so a poll does not redraw", () => {
    const a = { game_time: 12, is_dead: false, items: [1, 2] };
    expect(sameAnswer(a, { game_time: 12, is_dead: false, items: [1, 2] })).toBe(true);
    expect(sameAnswer(a, a)).toBe(true);
    expect(sameAnswer<number>(null, null)).toBe(true);
  });

  it("sees a change, and a change to or from nothing", () => {
    const a = { game_time: 12, is_dead: false };
    expect(sameAnswer(a, { game_time: 13, is_dead: false })).toBe(false);
    expect(sameAnswer(a, null)).toBe(false);
    expect(sameAnswer(null, a)).toBe(false);
  });
});

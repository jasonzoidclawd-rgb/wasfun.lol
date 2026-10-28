import { describe, expect, it } from "vitest";
import { SWAP_SHOWN_MS, freshSwap, trackSwaps, type SlotBadges } from "./swaps";

const offer = (...slugs: string[]) => slugs.map((slug, regionIndex) => ({ regionIndex, augment: { slug } }));
const EMPTY: SlotBadges = new Map();

describe("trackSwaps", () => {
  it("treats a first offer as no swap", () => {
    const slots = trackSwaps(EMPTY, offer("a", "b", "c"), 1000);
    expect([...slots.values()].map((badge) => badge.from)).toEqual([null, null, null]);
  });

  it("returns the same map while the offer does not change", () => {
    const first = trackSwaps(EMPTY, offer("a", "b", "c"), 1000);
    expect(trackSwaps(first, offer("a", "b", "c"), 2000)).toBe(first);
  });

  it("notes a card that replaced another while the rest stayed", () => {
    const first = trackSwaps(EMPTY, offer("a", "b", "c"), 1000);
    const second = trackSwaps(first, offer("a", "x", "c"), 5000);
    expect(second.get(1)).toEqual({ slug: "x", from: "b", at: 5000 });
    expect(second.get(0)).toBe(first.get(0));
    expect(second.get(2)).toBe(first.get(2));
  });

  it("keeps a swap's record while the other cards change again", () => {
    const first = trackSwaps(EMPTY, offer("a", "b", "c"), 1000);
    const second = trackSwaps(first, offer("a", "x", "c"), 2000);
    const third = trackSwaps(second, offer("a", "x", "y"), 3000);
    expect(third.get(1)).toEqual({ slug: "x", from: "b", at: 2000 });
    expect(third.get(2)).toEqual({ slug: "y", from: "c", at: 3000 });
  });

  it("reads two cards changing at once as two rerolls when one stayed", () => {
    const first = trackSwaps(EMPTY, offer("a", "b", "c"), 1000);
    const second = trackSwaps(first, offer("a", "x", "y"), 2000);
    expect([second.get(1)?.from, second.get(2)?.from]).toEqual(["b", "c"]);
  });

  it("reads a whole new offer as the next pick, not a reroll", () => {
    const first = trackSwaps(EMPTY, offer("a", "b", "c"), 1000);
    const next = trackSwaps(first, offer("x", "y", "z"), 2000);
    expect([...next.values()].map((badge) => badge.from)).toEqual([null, null, null]);
  });

  it("forgets everything when the pick closes", () => {
    const first = trackSwaps(EMPTY, offer("a", "b", "c"), 1000);
    expect(trackSwaps(first, [], 2000).size).toBe(0);
    expect(trackSwaps(EMPTY, [], 2000)).toBe(EMPTY);
  });

  it("does not call a card that appears in a free slot a swap", () => {
    const first = trackSwaps(EMPTY, offer("a", "b"), 1000);
    const second = trackSwaps(first, offer("a", "b", "c"), 2000);
    expect(second.get(2)).toEqual({ slug: "c", from: null, at: 0 });
  });
});

describe("freshSwap", () => {
  const badge = { slug: "x", from: "b", at: 10_000 };

  it("is news for a few seconds only", () => {
    expect(freshSwap(badge, 10_500)).toEqual({ from: "b" });
    expect(freshSwap(badge, 10_000 + SWAP_SHOWN_MS - 1)).toEqual({ from: "b" });
    expect(freshSwap(badge, 10_000 + SWAP_SHOWN_MS)).toBeNull();
  });

  it("is nothing for a card that came with the offer", () => {
    expect(freshSwap({ slug: "x", from: null, at: 0 }, 100)).toBeNull();
    expect(freshSwap(undefined, 100)).toBeNull();
  });
});

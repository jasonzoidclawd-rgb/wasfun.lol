import { describe, expect, it } from "vitest";
import { NO_SCREENS, comboFor, earlierCards, parsePairs, recordScreen, topPairs, type AugmentPair } from "./combos";
import { parseChampionRates } from "./reroll";

// Jax's pairs as the site served them for 26.21 (ARAMKit 2026-10-28), best first.
const JAX: AugmentPair[] = [
  { augments: ["the-boom-and-the-bass", "takeem-down-down-down"], wr: 70.9, vs: 1.8, mostPlayed: false },
  { augments: ["infinite-recursion", "takeem-down-down-down"], wr: 69.8, vs: 0.7, mostPlayed: false },
  { augments: ["ethereal-weapon", "mystic-punch"], wr: 69.7, vs: 0.6, mostPlayed: true },
  { augments: ["mystic-punch", "the-boom-and-the-bass"], wr: 69.6, vs: 0.5, mostPlayed: false },
  { augments: ["mystic-punch", "takeem-down-down-down"], wr: 68.1, vs: -1, mostPlayed: false },
];

describe("parsePairs", () => {
  it("keeps the well-formed pairs in the site's order", () => {
    expect(
      parsePairs([
        { augments: ["a", "b"], wr: 70.9, vs: 1.8, conf: "solid", mostPlayed: true },
        { augments: ["a", "a"], wr: 60, vs: 0 },
        { augments: ["a"], wr: 60, vs: 0 },
        { augments: ["c", "d"], wr: "60", vs: 0 },
        { augments: ["c", "d"], wr: 60, vs: null },
        "junk",
      ]),
    ).toEqual([
      { augments: ["a", "b"], wr: 70.9, vs: 1.8, mostPlayed: true },
      { augments: ["c", "d"], wr: 60, vs: null, mostPlayed: false },
    ]);
    expect(parsePairs(undefined)).toEqual([]);
  });

  it("is empty for an answer from a site without pairs", () => {
    const rates = parseChampionRates({ champion: "jax", augments: {} }, "jax");
    expect(rates?.pairs).toEqual([]);
    const withPairs = parseChampionRates({ champion: "jax", augments: {}, pairs: [{ augments: ["a", "b"], wr: 70, vs: 1 }] }, "jax");
    expect(withPairs?.pairs).toEqual([{ augments: ["a", "b"], wr: 70, vs: 1, mostPlayed: false }]);
  });
});

describe("topPairs", () => {
  it("takes the first three, best first", () => {
    expect(topPairs(JAX).map((pair) => pair.wr)).toEqual([70.9, 69.8, 69.7]);
    expect(topPairs(JAX.slice(0, 1))).toHaveLength(1);
  });
});

describe("comboFor", () => {
  it("names the partner from an earlier screen, the best pair when several match", () => {
    const earlier = new Set(["mystic-punch", "the-boom-and-the-bass", "flashy"]);
    expect(comboFor("takeem-down-down-down", earlier, JAX)).toEqual({ partner: "the-boom-and-the-bass", pair: JAX[0] });
    expect(comboFor("ethereal-weapon", earlier, JAX)).toEqual({ partner: "mystic-punch", pair: JAX[2] });
  });

  it("gives nothing when no earlier card pairs with it", () => {
    expect(comboFor("takeem-down-down-down", new Set(), JAX)).toBeNull();
    expect(comboFor("infinite-recursion", new Set(["mystic-punch"]), JAX)).toBeNull();
    expect(comboFor("flashy", new Set(["mystic-punch"]), JAX)).toBeNull();
  });
});

describe("recordScreen / earlierCards", () => {
  const card = (regionIndex: number, slug: string) => ({ regionIndex, slug });

  it("collects the cards of each earlier screen, a reroll replacing the card it rolled away", () => {
    let seen = recordScreen(NO_SCREENS, "jax", 1, [card(0, "a"), card(1, "b"), card(2, "c")]);
    seen = recordScreen(seen, "jax", 1, [card(0, "a"), card(1, "d"), card(2, "c")]);
    expect(earlierCards(seen, 1)).toEqual(new Set());
    expect(earlierCards(seen, 2)).toEqual(new Set(["a", "d", "c"]));
    seen = recordScreen(seen, "jax", 2, [card(0, "e"), card(1, "f"), card(2, "g")]);
    expect(earlierCards(seen, 3)).toEqual(new Set(["a", "d", "c", "e", "f", "g"]));
    expect(earlierCards(seen, null)).toEqual(new Set());
  });

  it("keeps a slot a tooltip hides, starts empty each game, and changes nothing for the same read", () => {
    const first = recordScreen(NO_SCREENS, "jax", 1, [card(0, "a"), card(1, "b"), card(2, "c")]);
    const partial = recordScreen(first, "jax", 1, [card(0, "a"), card(2, "c")]);
    expect(partial).toBe(first);
    expect(recordScreen(first, "jax", null, [])).toBe(first);
    const next = recordScreen(first, "lux", null, []);
    expect(next).toEqual({ game: "lux", screens: {} });
    expect(recordScreen(first, null, 1, [card(0, "a")])).toEqual({ game: null, screens: {} });
  });
});

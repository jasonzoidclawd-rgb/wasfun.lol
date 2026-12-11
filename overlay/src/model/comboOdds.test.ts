import { describe, expect, it } from "vitest";
import { comboOdds, type ComboOddsInput } from "./comboOdds";
import type { AugmentPair } from "./combos";
import { nextScreenOdds, type GameOffer, type OfferInputs } from "./offerOdds";

const offer: OfferInputs = {
  patch: "26.23",
  rarityChain: {
    first: { silver: 1, gold: 2, prismatic: 1 },
    next: {
      "1-2": { gold: { silver: 1, gold: 1, prismatic: 1 }, silver: { gold: 1 }, prismatic: { gold: 1, silver: 1 } },
      "2-3": { gold: { silver: 1, gold: 2, prismatic: 1 }, silver: { gold: 1 }, prismatic: { gold: 1, silver: 1 } },
      "3-4": { gold: { silver: 1, gold: 2, prismatic: 1 }, silver: { gold: 1 }, prismatic: { gold: 1, silver: 1 } },
    },
  },
  cards: Object.fromEntries([
    ...["a", "b", "c", "d", "e", "f"].map((s, i) => [`g-${s}`, { rarity: "gold" as const, weight: 1 + i / 4 }]),
    ...["a", "b", "c", "d"].map((s) => [`s-${s}`, { rarity: "silver" as const, weight: 1 }]),
    ...["a", "b", "c", "d"].map((s) => [`p-${s}`, { rarity: "prismatic" as const, weight: 1 }]),
  ]),
};
const pair = (a: string, b: string): AugmentPair => ({ augments: [a, b], wr: 55, vs: 1, mostPlayed: false });
const game = (overrides: Partial<GameOffer>): GameOffer => ({
  regular: [{ round: 1, rarity: "gold" }],
  extras: 0,
  nextRound: 2,
  previous: "gold",
  ...overrides,
});
const base = (overrides: Partial<ComboOddsInput>): ComboOddsInput => ({
  offer,
  game: game({}),
  dead: new Set(["g-a", "g-b", "g-c"]),
  taken: ["g-a"],
  pairs: [pair("g-a", "p-a")],
  ...overrides,
});

describe("comboOdds", () => {
  it("matches the exact next-screen chance when one round is left", () => {
    const last = game({ regular: [1, 2, 3].map((round) => ({ round, rarity: "gold" as const })), nextRound: 4 });
    const dead = new Set(["g-a", "g-b", "g-c"]);
    const odds = comboOdds(base({ game: last, dead, trials: 40_000 }));
    if (!odds.ok) throw new Error(odds.reason);
    const exact = nextScreenOdds(offer, 4, "gold", dead)!.cards.find((card) => card.slug === "p-a")!.chance;
    expect(odds.rounds).toEqual([4]);
    expect(odds.outs[0].chance.three).toBeCloseTo(exact, 2);
    expect(odds.outs[0].chance.six).toBeGreaterThan(odds.outs[0].chance.three);
  });

  it("more rounds left means a better chance, and the same state gives the same numbers", () => {
    const early = comboOdds(base({}));
    const late = comboOdds(base({ game: game({ nextRound: 4, previous: "gold" }) }));
    if (!early.ok || !late.ok) throw new Error("gap");
    expect(early.outs[0].chance.three).toBeGreaterThan(late.outs[0].chance.three);
    expect(comboOdds(base({}))).toEqual(early);
  });

  it("calls a partner already shown, or outside the champion's cards, blocked", () => {
    const odds = comboOdds(
      base({ pairs: [pair("g-a", "g-b"), pair("x-held", "g-a"), pair("g-a", "nowhere")], taken: ["g-a"] }),
    );
    if (!odds.ok) throw new Error(odds.reason);
    expect(odds.outs.map((out) => [out.partner, out.blocked])).toEqual([
      ["g-b", "shown"],
      ["x-held", "not-in-pool"],
      ["nowhere", "not-in-pool"],
    ]);
    expect(odds.anyOut).toBeNull();
  });

  it("the chance of any out is at least each one's", () => {
    const odds = comboOdds(base({ pairs: [pair("g-a", "p-a"), pair("g-a", "s-a"), pair("g-a", "g-f")] }));
    if (!odds.ok) throw new Error(odds.reason);
    const best = Math.max(...odds.outs.map((out) => out.chance.three));
    expect(odds.anyOut!.three).toBeGreaterThanOrEqual(best);
    expect(odds.anyOut!.three).toBeLessThanOrEqual(1);
  });

  it("needs two rounds to take both cards of a pair not held yet", () => {
    const goals = [pair("p-b", "g-d")];
    const two = comboOdds(base({ taken: [], pairs: goals }));
    const one = comboOdds(base({ taken: [], pairs: goals, game: game({ nextRound: 4 }) }));
    if (!two.ok || !one.ok) throw new Error("gap");
    expect(two.goals[0].chance.three).toBeGreaterThan(0);
    expect(one.goals[0].chance.three).toBe(0);
    expect(one.goals[0].chance.six).toBe(0);
  });

  it("reports a gap instead of guessing", () => {
    expect(comboOdds(base({ game: game({ nextRound: null }) }))).toEqual({ ok: false, reason: "no-rounds-left" });
    expect(comboOdds(base({ game: game({ regular: [], nextRound: null }) }))).toEqual({
      ok: false,
      reason: "round-unknown",
    });
    expect(comboOdds(base({ game: game({ previous: null }) }))).toEqual({ ok: false, reason: "rarity-unknown" });
  });
});

import { describe, expect, it } from "vitest";
import type { OfferInputs, OfferValues } from "./offerOdds";
import { cardValue, fitShrinkage, pairValue, rerollVerdict, type RerollVerdictInput } from "./rerollEv";

// Twelve silver cards; s0 is strong, s1 and s2 weak, s3 very strong but rare, the rest middling.
const rates: Record<string, [number, number]> = {
  s0: [60, 4000],
  s1: [48, 4000],
  s2: [47, 4000],
  s3: [66, 3000],
  s4: [52, 3000],
  s5: [51, 3000],
  s6: [50, 3000],
  s7: [49, 3000],
  s8: [53, 3000],
  s9: [50, 3000],
  s10: [51, 3000],
  s11: [50, 3000],
  g0: [70, 3000],
};
const values: OfferValues = {
  champion: { wr: 51, games: 50000 },
  cards: Object.fromEntries(Object.entries(rates).map(([slug, [wr, games]]) => [slug, { wr, games }])),
  pairs: [
    { augments: ["s0", "s4"], wr: 66, games: 800 },
    { augments: ["s0", "s5"], wr: 58, games: 600 },
    { augments: ["s1", "s6"], wr: 52, games: 600 },
    { augments: ["s2", "s7"], wr: 50, games: 500 },
    { augments: ["s8", "s9"], wr: 55, games: 700 },
  ],
};
const offer: OfferInputs = {
  patch: "26.24",
  rarityChain: { first: { silver: 1 }, next: { "1-2": { silver: { silver: 1 } }, "2-3": { silver: { silver: 1 } }, "3-4": { silver: { silver: 1 } } } },
  cards: {
    ...Object.fromEntries(Object.keys(rates).filter((s) => s.startsWith("s")).map((slug) => [slug, { rarity: "silver" as const, weight: 1 }])),
    g0: { rarity: "gold", weight: 1 },
    unrated: { rarity: "silver", weight: 1 },
  },
  values,
};
const input = (overrides: Partial<RerollVerdictInput>): RerollVerdictInput => ({
  offer,
  round: 1,
  shown: ["s0", "s1", "s2"],
  rerolled: [false, false, false],
  dead: new Set(),
  taken: [],
  trials: 2000,
  ...overrides,
});

describe("shrinkage", () => {
  it("measures the prior's strength from the champion's own rows and pulls thin rows harder", () => {
    const fit = fitShrinkage(values)!;
    expect(Number.isFinite(fit.m)).toBe(true);
    expect(fit.m).toBeGreaterThan(0);
    // a 66% row on 3000 games stays above a 60% row, but both move toward the base
    const s3 = cardValue(values, fit, "s3", 1)!;
    expect(s3).toBeLessThan(66);
    expect(s3).toBeGreaterThan(fit.base);
    const thin = cardValue({ ...values, cards: { ...values.cards, s3: { wr: 66, games: 30 } } }, fit, "s3", 1)!;
    expect(thin).toBeLessThan(s3);
    expect(pairValue(values, fit, "s0", "s4")).not.toBeNull();
    expect(pairValue(values, fit, "s0", "s9")).toBeNull();
  });

  it("with rows that spread no more than sampling explains, every card is worth the base", () => {
    const flat: OfferValues = {
      ...values,
      cards: Object.fromEntries(Object.keys(rates).map((slug) => [slug, { wr: 51, games: 3000 }])),
    };
    const fit = fitShrinkage(flat)!;
    expect(fit.m).toBe(Infinity);
    expect(cardValue(flat, fit, "s0", 1)).toBeCloseTo(51, 9);
  });

  it("is a gap below ten rows or five pairs", () => {
    expect(fitShrinkage({ ...values, cards: { s0: values.cards.s0 } })).toBeNull();
    expect(fitShrinkage({ ...values, pairs: values.pairs.slice(0, 4) })!.mPair).toBeNull();
  });
});

describe("rerollVerdict", () => {
  it("keeps a strong card: little upside, and a reroll can burn its listed partner", () => {
    const verdict = rerollVerdict(input({}));
    if (!verdict.ok) throw new Error(verdict.reason);
    expect(verdict.best).toBe(0);
    expect(verdict.slotsLeft).toBe(2);
    expect(verdict.burn).toBeGreaterThan(0);
    expect(verdict.targets.map((t) => t.slug)).toEqual(["s3"]);
    expect(verdict.next).toBeCloseTo(1 / 9, 9); // s3 of the nine rated silver cards left
    // two rerolls left: 1 - (8/9)(7/8)
    expect(verdict.total).toBeCloseTo(2 / 9, 9);
    // "unrated" is one of ten silver cards left, with no rate: left out and reported
    expect(verdict.unvalued).toBeCloseTo(1 / 10, 9);
  });

  it("burns nothing in the last round", () => {
    const verdict = rerollVerdict(input({ round: 4 }));
    if (!verdict.ok) throw new Error(verdict.reason);
    expect(verdict.burn).toBe(0);
    expect(verdict.delta).toBe(verdict.upside);
  });

  it("a weak screen says reroll", () => {
    const verdict = rerollVerdict(input({ shown: ["s1", "s2", "s7"] }));
    if (!verdict.ok) throw new Error(verdict.reason);
    expect(verdict.delta).toBeGreaterThan(0);
  });

  it("values a card completing a pair with a taken augment at the pair", () => {
    const fit = fitShrinkage(values)!;
    const verdict = rerollVerdict(input({ shown: ["s4", "s1", "s2"], taken: ["s0"], dead: new Set(["s0"]) }));
    if (!verdict.ok) throw new Error(verdict.reason);
    expect(verdict.bestValue).toBeCloseTo(pairValue(values, fit, "s4", "s0")!, 9);
  });

  it("counts only slots not rerolled yet, and follows a reroll that comes up gold", () => {
    const one = rerollVerdict(input({ rerolled: [false, true, false] }));
    if (!one.ok) throw new Error(one.reason);
    expect(one.slotsLeft).toBe(1);
    expect(one.total).toBe(one.next);
    const up = rerollVerdict(input({ offer: { ...offer, rerollRarity: { silver: { silver: 1, gold: 1 } } } }));
    if (!up.ok) throw new Error(up.reason);
    expect(up.targets.map((t) => t.slug)).toContain("g0");
  });

  it("reports gaps instead of guessing", () => {
    expect(rerollVerdict(input({ offer: { ...offer, values: undefined } }))).toEqual({ ok: false, reason: "no-values" });
    expect(rerollVerdict(input({ round: null }))).toEqual({ ok: false, reason: "round-unknown" });
    expect(rerollVerdict(input({ shown: ["s0", "s1", "unrated"] }))).toEqual({ ok: false, reason: "shown-unvalued" });
  });
});

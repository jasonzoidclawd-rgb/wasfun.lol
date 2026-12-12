import { describe, expect, it } from "vitest";
import { championDeck, displayNames, loadOfferModel } from "./load";
import { deck, drawCards, firstScreenOdds, gameOdds, nextRoundOdds, rarityOdds, rerollOdds, rng, sixCards, type DeckCard, type OfferModelInputs } from "./model";

const model: OfferModelInputs = {
  patch: "test",
  weights: { a: 3, b: 1, c: 1, d: 0.5, e: 2, x: 1, y: 1, z: 1, p: 1, q: 1, r: 1 },
  rarityChain: {
    first: { silver: 1, gold: 2, prismatic: 1 },
    next: {
      "1-2": { silver: { gold: 1 }, gold: { silver: 1, gold: 1, prismatic: 1 }, prismatic: { silver: 1, gold: 1 } },
      "2-3": { silver: { gold: 1 }, gold: { silver: 1, gold: 1, prismatic: 1 }, prismatic: { silver: 1, gold: 1 } },
      "3-4": { silver: { gold: 1 }, gold: { silver: 1, gold: 1, prismatic: 1 }, prismatic: { silver: 1, gold: 1 } },
    },
  },
};
const all = [1, 2, 3, 4];
const cards: DeckCard[] = [
  ...["a", "b", "c", "d", "e"].map((slug) => ({ slug, rarity: "gold" as const, rounds: all })),
  ...["x", "y", "z"].map((slug) => ({ slug, rarity: "silver" as const, rounds: all })),
  { slug: "p", rarity: "prismatic", rounds: [1, 2] },
  ...["q", "r"].map((slug) => ({ slug, rarity: "prismatic" as const, rounds: all })),
];

/** Every ordered draw of three, multiplied out: a second way to get the same chances. */
function bruteForce(slugs: string[], weights: Record<string, number>): Map<string, number> {
  const out = new Map(slugs.map((s) => [s, 0]));
  const total = slugs.reduce((s, x) => s + weights[x], 0);
  for (const i of slugs)
    for (const j of slugs)
      for (const k of slugs) {
        if (i === j || j === k || i === k) continue;
        const p = (weights[i] / total) * (weights[j] / (total - weights[i])) * (weights[k] / (total - weights[i] - weights[j]));
        for (const s of [i, j, k]) out.set(s, out.get(s)! + p);
      }
  return out;
}

describe("offer odds model", () => {
  it("first-screen odds match enumerating every ordered draw", () => {
    const gold = deck(cards, 1, "gold", new Set());
    const exact = firstScreenOdds(model, gold);
    const brute = bruteForce(gold.map((c) => c.slug), model.weights);
    for (const [slug, p] of exact) expect(p).toBeCloseTo(brute.get(slug)!, 10);
    expect([...exact.values()].reduce((s, p) => s + p, 0)).toBeCloseTo(3, 10);
  });

  it("weighted draws land on the exact first-screen odds", () => {
    const gold = deck(cards, 1, "gold", new Set());
    const exact = firstScreenOdds(model, gold);
    const rand = rng(11);
    const hits = new Map<string, number>();
    const n = 40000;
    for (let t = 0; t < n; t++) for (const s of drawCards(model, gold, 3, rand)) hits.set(s, (hits.get(s) ?? 0) + 1);
    for (const [slug, p] of exact) expect(Math.abs((hits.get(slug) ?? 0) / n - p)).toBeLessThan(0.01);
  });

  it("the deck drops dead cards, other rarities and rounds a card cannot appear in", () => {
    expect(deck(cards, 3, "prismatic", new Set()).map((c) => c.slug)).toEqual(["q", "r"]);
    expect(deck(cards, 1, "gold", new Set(["a", "e"])).map((c) => c.slug)).toEqual(["b", "c", "d"]);
  });

  it("rarity odds follow the previous round's rarity", () => {
    expect(rarityOdds(model, 1)).toEqual({ silver: 0.25, gold: 0.5, prismatic: 0.25 });
    expect(rarityOdds(model, 2, "silver")).toEqual({ silver: 0, gold: 1, prismatic: 0 });
  });

  it("a card is shown at most once a game, so its game chance is the sum of its round chances", () => {
    for (const row of gameOdds({ model, cards, games: 3000 })) {
      expect(row.game.three).toBeCloseTo(row.rounds.reduce((s, r) => s + r.three, 0), 10);
      expect(row.game.six).toBeCloseTo(row.rounds.reduce((s, r) => s + r.six, 0), 10);
    }
    const p = gameOdds({ model, cards, games: 3000 }).find((r) => r.slug === "p")!;
    expect(p.rounds[2].three).toBe(0);
    expect(p.rounds[3].six).toBe(0);
  });

  it("next-round odds give a dead card zero and the rest more", () => {
    const before = nextRoundOdds({ model, cards, round: 2, previous: "silver", dead: new Set(), trials: 4000 });
    const after = nextRoundOdds({ model, cards, round: 2, previous: "silver", dead: new Set(["a"]), trials: 4000 });
    expect(before.rarity.gold).toBe(1);
    expect(after.cards.get("a")).toEqual({ three: 0, six: 0 });
    expect(after.cards.get("b")!.three).toBeGreaterThan(before.cards.get("b")!.three);
    // five gold cards, six shown when every slot is rerolled: all five are seen
    expect(after.cards.get("b")!.six).toBeCloseTo(1, 10);
  });
});

describe("offer model file", () => {
  const file = loadOfferModel();
  it("every champion deck card has a rarity, a weight and rounds within 1-4", () => {
    const names = displayNames();
    expect(Object.keys(file.pools).length).toBeGreaterThan(150);
    for (const champion of Object.keys(file.pools)) {
      expect(names.champions.has(champion)).toBe(true);
      for (const card of championDeck(file, champion)) {
        expect(["silver", "gold", "prismatic"]).toContain(card.rarity);
        expect(file.weights[card.slug] ?? 1).toBeGreaterThan(0);
        expect(card.rounds.every((r) => r >= 1 && r <= 4)).toBe(true);
      }
    }
  });

  it("keeps what the model rests on next to it", () => {
    expect(file.checks.deadCards.reappeared).toBeLessThan(file.checks.deadCards.expectedIfNotRemoved / 10);
    expect(file.rarityChain.next["1-2"]).toBeDefined();
  });
});

describe("rerolls of another rarity", () => {
  const cards: DeckCard[] = [
    ...["a", "b", "c", "d"].map((slug) => ({ slug, rarity: "silver" as const, rounds: [1, 2, 3, 4] })),
    ...["g1", "g2"].map((slug) => ({ slug, rarity: "gold" as const, rounds: [1, 2, 3, 4] })),
  ];
  const base: OfferModelInputs = { patch: "t", weights: {}, rarityChain: { first: { silver: 1 }, next: {} } };

  it("without counts a reroll keeps the screen's rarity; with them it follows the counts", () => {
    expect(rerollOdds(base, "silver")).toEqual({ silver: 1, gold: 0, prismatic: 0 });
    expect(rerollOdds({ ...base, rerollRarity: { silver: { silver: 3, gold: 1 } } }, "silver")).toEqual({ silver: 0.75, gold: 0.25, prismatic: 0 });
  });

  it("rerolling every slot can show a card of the tier above", () => {
    const rand = rng(3);
    const same = new Set<string>();
    const mixed = new Set<string>();
    const up = { ...base, rerollRarity: { silver: { silver: 1, gold: 1 } } };
    for (let t = 0; t < 200; t++) {
      for (const s of sixCards(base, cards, 1, "silver", new Set(), rand)) same.add(s);
      for (const s of sixCards(up, cards, 1, "silver", new Set(), rand)) mixed.add(s);
    }
    expect(same.has("g1") || same.has("g2")).toBe(false);
    expect(mixed.has("g1") && mixed.has("g2")).toBe(true);
  });
});

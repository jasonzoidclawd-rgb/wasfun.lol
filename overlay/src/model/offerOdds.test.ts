import { describe, expect, it } from "vitest";
import {
  chanceInThree,
  gameOffer,
  NO_OFFER_MEMORY,
  nextScreenOdds,
  offerDeck,
  parseOffer,
  recordOfferLook,
  rerollRarityOdds,
  rerollShare,
  screenRarityOdds,
  weightedReroll,
  type OfferInputs,
  type OfferLook,
  type OfferMemory,
} from "./offerOdds";
import { rerollBeatsBest } from "./reroll";

const offer: OfferInputs = {
  patch: "26.23",
  rarityChain: {
    first: { silver: 1, gold: 2, prismatic: 1 },
    next: { "1-2": { gold: { silver: 3, gold: 1 } }, "2-3": { silver: { gold: 1 } } },
  },
  cards: {
    "s-a": { rarity: "silver", weight: 1 },
    "s-b": { rarity: "silver", weight: 1 },
    "s-c": { rarity: "silver", weight: 1 },
    "s-d": { rarity: "silver", weight: 1 },
    "s-late": { rarity: "silver", weight: 1, rounds: [3, 4] },
    "g-a": { rarity: "gold", weight: 2 },
    "g-b": { rarity: "gold", weight: 1 },
    "g-c": { rarity: "gold", weight: 0.5 },
    "g-d": { rarity: "gold", weight: 0.5 },
    "g-e": { rarity: "gold", weight: 1 },
    "p-a": { rarity: "prismatic", weight: 1 },
    "p-b": { rarity: "prismatic", weight: 1 },
    "p-c": { rarity: "prismatic", weight: 1 },
  },
};

/** Every ordered draw of three, by weight: the definition `chanceInThree` must match. */
function bruteForce(deck: Array<{ slug: string; weight: number }>): Map<string, number> {
  const out = new Map(deck.map((card) => [card.slug, 0]));
  const draw = (left: typeof deck, depth: number, p: number) => {
    if (depth === 3 || !left.length) return;
    const total = left.reduce((sum, card) => sum + card.weight, 0);
    for (const card of left) {
      const q = (p * card.weight) / total;
      out.set(card.slug, (out.get(card.slug) ?? 0) + q);
      draw(left.filter((other) => other !== card), depth + 1, q);
    }
  };
  draw(deck, 0, 1);
  return out;
}

describe("parseOffer", () => {
  it("keeps well-formed cards and chain rows and drops the rest", () => {
    const parsed = parseOffer({
      patch: "26.23",
      rarityChain: { first: { gold: 3, bronze: 9 }, next: { "1-2": { gold: { silver: 1 } }, "9-9": {} } },
      cards: {
        ok: { rarity: "gold", weight: 1.5, rounds: [1, 2, 7] },
        zero: { rarity: "gold", weight: 0 },
        odd: { rarity: "bronze", weight: 1 },
        text: { rarity: "gold", weight: "2" },
      },
    });
    expect(parsed).toEqual({
      patch: "26.23",
      rarityChain: { first: { gold: 3 }, next: { "1-2": { gold: { silver: 1 } } } },
      cards: { ok: { rarity: "gold", weight: 1.5, rounds: [1, 2] } },
    });
  });

  it("is null without a patch, a first-round row or any card", () => {
    expect(parseOffer(undefined)).toBeNull();
    expect(parseOffer({ rarityChain: { first: {} }, cards: { a: { rarity: "gold", weight: 1 } } })).toBeNull();
    expect(parseOffer({ patch: "26.23", cards: { a: { rarity: "gold", weight: 1 } } })).toBeNull();
    expect(parseOffer({ patch: "26.23", rarityChain: { first: { gold: 1 } }, cards: {} })).toBeNull();
  });
});

describe("screenRarityOdds", () => {
  it("takes round 1 from the first-round counts and later rounds from the round before", () => {
    expect(screenRarityOdds(offer, 1, null)).toEqual({ silver: 0.25, gold: 0.5, prismatic: 0.25 });
    expect(screenRarityOdds(offer, 2, "gold")).toEqual({ silver: 0.75, gold: 0.25, prismatic: 0 });
  });

  it("reports a gap instead of guessing", () => {
    // the round before was not seen
    expect(screenRarityOdds(offer, 2, null)).toBeNull();
    // no counts for that step
    expect(screenRarityOdds(offer, 2, "prismatic")).toBeNull();
    // extra picks have no known rule
    expect(screenRarityOdds(offer, 5, "gold")).toBeNull();
  });
});

describe("chanceInThree", () => {
  it("matches enumerating every ordered draw", () => {
    const deck = offerDeck(offer, "gold", 1, new Set());
    const exact = chanceInThree(deck);
    for (const [slug, p] of bruteForce(deck)) expect(exact.get(slug)).toBeCloseTo(p, 12);
    // three cards are shown, so the chances add up to three
    expect([...exact.values()].reduce((sum, p) => sum + p, 0)).toBeCloseTo(3, 12);
  });

  it("gives every card 3/n with equal weights, and certainty with three or fewer", () => {
    const deck = offerDeck(offer, "silver", 1, new Set());
    expect(deck).toHaveLength(4);
    for (const p of chanceInThree(deck).values()) expect(p).toBeCloseTo(0.75, 12);
    for (const p of chanceInThree(deck.slice(0, 2)).values()) expect(p).toBe(1);
  });
});

describe("nextScreenOdds", () => {
  it("never offers a dead card and respects the rounds a card can appear in", () => {
    const odds = nextScreenOdds(offer, 1, null, new Set(["g-a"]))!;
    const slugs = odds.cards.map((card) => card.slug);
    expect(slugs).not.toContain("g-a");
    expect(slugs).not.toContain("s-late");
    expect(nextScreenOdds(offer, 3, "silver", new Set())).not.toBeNull();
  });

  it("weighs each card by its rarity's chance, most likely first", () => {
    const odds = nextScreenOdds(offer, 1, null, new Set())!;
    const silver = chanceInThree(offerDeck(offer, "silver", 1, new Set())).get("s-a")!;
    expect(odds.cards.find((card) => card.slug === "s-a")!.chance).toBeCloseTo(0.25 * silver, 12);
    // gold is the likeliest rarity and g-a its heaviest card
    expect(odds.cards[0].slug).toBe("g-a");
    // the expected number of cards shown is three
    expect(odds.cards.reduce((sum, card) => sum + card.chance, 0)).toBeCloseTo(3, 12);
  });
});

describe("weightedReroll", () => {
  const tiers: Record<string, number> = { "g-a": 1, "g-b": 3, "g-c": 2, "g-d": 4, "g-e": 3 };

  it("equals the uniform count when every weight is equal and nothing is dead", () => {
    const flat: OfferInputs = {
      ...offer,
      cards: Object.fromEntries(Object.entries(offer.cards).map(([slug, card]) => [slug, { ...card, weight: 1 }])),
    };
    const rarityOf = new Map(Object.entries(flat.cards).map(([slug, card]) => [slug, card.rarity]));
    const screen = ["g-b", "g-d", "g-e"];
    const uniform = rerollBeatsBest(screen, [3, 4, 3], tiers, rarityOf)!;
    const weighted = weightedReroll(flat, 2, screen, [3, 4, 3], tiers, new Set())!;
    expect(weighted.up).toBeCloseTo(uniform.up, 12);
    expect(weighted.poolSize).toBe(uniform.poolSize);
    expect(weighted.best).toBe(uniform.best);
  });

  it("follows the weights and leaves out cards shown earlier", () => {
    const screen = ["g-b", "g-d", "g-e"];
    // candidates g-a (S+, weight 2) and g-c (S, 0.5): both beat the best (A)
    expect(weightedReroll(offer, 2, screen, [3, 4, 3], tiers, new Set())!.up).toBe(1);
    const shown = weightedReroll(offer, 2, ["g-c", "g-d", "g-e"], [2, 4, 3], tiers, new Set())!;
    // best is g-c (S); g-a (2) beats it, g-b (1) does not
    expect(shown.up).toBeCloseTo(2 / 3, 12);
    const dead = weightedReroll(offer, 2, ["g-c", "g-d", "g-e"], [2, 4, 3], tiers, new Set(["g-a"]))!;
    expect(dead).toEqual({ up: 0, poolSize: 1, best: 0, dead: 1 });
  });

  it("says nothing on an extra pick, whose deck rule is unknown", () => {
    expect(weightedReroll(offer, 5, ["g-b", "g-d", "g-e"], [3, 4, 3], tiers, new Set())).toBeNull();
  });
});

describe("reroll rarity", () => {
  // Gold screens: 9 rerolls stayed gold, 1 came up prismatic.
  const mixed: OfferInputs = { ...offer, rerollRarity: { gold: { gold: 9, prismatic: 1 } } };

  it("keeps the screen's rarity when the model has no counts, and follows the counts when it has", () => {
    expect(rerollRarityOdds(offer, "gold")).toEqual({ silver: 0, gold: 1, prismatic: 0 });
    expect(rerollRarityOdds(mixed, "gold")).toEqual({ silver: 0, gold: 0.9, prismatic: 0.1 });
    // no counts for silver screens: the old assumption
    expect(rerollRarityOdds(mixed, "silver")).toEqual({ silver: 1, gold: 0, prismatic: 0 });
  });

  it("mixes each rarity's deck by its odds, and lets an empty deck's share go to the others", () => {
    const gone = new Set(["g-b", "g-d", "g-e"]);
    // gold deck g-a 2 + g-c 0.5; prismatic deck p-a, p-b, p-c 1 each
    const hit = (slug: string) => slug === "g-a" || slug === "p-a";
    expect(rerollShare(mixed, "gold", 2, gone, hit)).toEqual({ share: 0.9 * (2 / 2.5) + 0.1 * (1 / 3), pool: 5 });
    const noPrismatic = new Set([...gone, "p-a", "p-b", "p-c"]);
    expect(rerollShare(mixed, "gold", 2, noPrismatic, hit)!.share).toBeCloseTo(2 / 2.5, 12);
  });

  it("travels in the offer block and moves the reroll odds", () => {
    const parsed = parseOffer(JSON.parse(JSON.stringify(mixed)))!;
    expect(parsed.rerollRarity).toEqual({ gold: { gold: 9, prismatic: 1 } });
    expect(parseOffer(JSON.parse(JSON.stringify(offer)))!.rerollRarity).toBeUndefined();
    const tiers: Record<string, number> = { "g-a": 1, "g-b": 3, "g-c": 2, "g-d": 4, "g-e": 3, "p-a": 0, "p-b": 4, "p-c": 4 };
    // best on screen g-c (S, tier 2): gold g-a (2 of 3 gold weight) beats it, prismatic p-a (1 of 3) does
    const up = weightedReroll(mixed, 2, ["g-c", "g-d", "g-e"], [2, 4, 3], tiers, new Set())!;
    expect(up.up).toBeCloseTo(0.9 * (2 / 3) + 0.1 * (1 / 3), 12);
    expect(up.poolSize).toBe(5);
  });
});

describe("offer values", () => {
  it("keep well-formed rows, turn pick pairs into rates with games, and drop the rest", () => {
    const parsed = parseOffer({
      ...offer,
      values: {
        champion: { wr: 51.2, games: 9000 },
        cards: { "g-a": { wr: 55, games: 900, picks: { "1": [57, 300], "7": [50, 10], "2": [50, 0] } }, bad: { wr: 101, games: 5 } },
        pairs: [{ augments: ["g-a", "g-b"], wr: 60, games: 200 }, { augments: ["g-a"], wr: 60, games: 200 }],
      },
    })!;
    expect(parsed.values).toEqual({
      champion: { wr: 51.2, games: 9000 },
      cards: { "g-a": { wr: 55, games: 900, picks: { "1": { wr: 57, games: 300 } } } },
      pairs: [{ augments: ["g-a", "g-b"], wr: 60, games: 200 }],
    });
    expect(parseOffer(offer)!.values).toBeUndefined();
  });
});

describe("recordOfferLook and gameOffer", () => {
  const look = (overrides: Partial<OfferLook>): OfferLook => ({
    game: "yasuo",
    gameTime: 60,
    screen: null,
    round: null,
    slugs: [],
    ...overrides,
  });
  const play = (looks: OfferLook[], start: OfferMemory = NO_OFFER_MEMORY) => looks.reduce(recordOfferLook, start);

  it("remembers every card read, rerolls included, and each screen's round", () => {
    const memory = play([
      look({}),
      look({ screen: 1, round: 1, slugs: ["g-a", "g-b", "g-c"], gameTime: 70 }),
      look({ screen: 1, round: 1, slugs: ["g-a", "g-d", "g-c"], gameTime: 75 }),
      look({ gameTime: 80 }),
      look({ screen: 2, round: 2, slugs: ["s-a", "s-b", "s-c"], gameTime: 400 }),
      look({ screen: 3, round: null, slugs: ["p-a", "p-b", "p-c"], gameTime: 500 }),
    ]);
    expect([...memory.dead].sort()).toEqual(["g-a", "g-b", "g-c", "g-d", "p-a", "p-b", "p-c", "s-a", "s-b", "s-c"]);
    expect(memory.late).toBe(false);
    expect(gameOffer(offer, memory)).toEqual({
      regular: [
        { round: 1, rarity: "gold" },
        { round: 2, rarity: "silver" },
      ],
      extras: 1,
      nextRound: 3,
      previous: "silver",
    });
  });

  it("returns the same memory when a look adds nothing, and starts over on a new game", () => {
    const once = play([look({ screen: 1, round: 1, slugs: ["g-a", "g-b", "g-c"] })]);
    expect(recordOfferLook(once, look({ screen: 1, round: 1, slugs: ["g-a", "g-b", "g-c"] }))).toBe(once);
    const next = recordOfferLook(once, look({ game: "ahri" }));
    expect(next.dead.size).toBe(0);
  });

  it("marks a game first seen late, and cannot tell the next round before a screen", () => {
    const late = play([look({ gameTime: 600 })]);
    expect(late.late).toBe(true);
    expect(gameOffer(offer, late).nextRound).toBeNull();
    const seen = recordOfferLook(late, look({ screen: 3, round: 3, slugs: ["s-a", "s-b", "s-c"], gameTime: 610 }));
    // round 3 seen: the next is 4, from round 3's rarity
    expect(gameOffer(offer, seen)).toMatchObject({ nextRound: 4, previous: "silver" });
  });

  it("has no next regular round after the fourth", () => {
    const memory = play(
      [1, 2, 3, 4].map((round) => look({ screen: round, round, slugs: [`x${round}`, `y${round}`, `z${round}`] })),
    );
    expect(gameOffer(offer, memory).nextRound).toBeNull();
  });
});

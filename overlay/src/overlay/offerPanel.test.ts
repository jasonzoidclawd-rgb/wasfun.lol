import { describe, expect, it } from "vitest";
import { NO_OFFER_MEMORY, recordOfferLook, type OfferInputs, type OfferLook } from "../model/offerOdds";
import { comboLines, offerPanelLines, percent, pickBadgeOdds } from "./offerPanel";

const offer: OfferInputs = {
  patch: "26.23",
  rarityChain: { first: { gold: 3, prismatic: 1 }, next: { "1-2": { gold: { silver: 1, gold: 1 } } } },
  cards: {
    "g-a": { rarity: "gold", weight: 1 },
    "g-b": { rarity: "gold", weight: 1 },
    "g-c": { rarity: "gold", weight: 1 },
    "g-d": { rarity: "gold", weight: 1 },
    "s-a": { rarity: "silver", weight: 1 },
    "p-a": { rarity: "prismatic", weight: 1 },
  },
};
const look = (overrides: Partial<OfferLook>): OfferLook => ({
  game: "yasuo",
  gameTime: 30,
  screen: null,
  round: null,
  slugs: [],
  ...overrides,
});
const base = { offer, gamePatch: "26.23", pickOpen: false, reroll: null, name: (slug: string) => slug.toUpperCase() };

describe("offerPanelLines", () => {
  it("shows nothing but the reason when the model is for another patch", () => {
    const lines = offerPanelLines({ ...base, gamePatch: "26.24", memory: recordOfferLook(NO_OFFER_MEMORY, look({})) });
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("不顯示");
  });

  it("gives the first screen's rarity and likeliest cards before any pick", () => {
    const lines = offerPanelLines({ ...base, memory: recordOfferLook(NO_OFFER_MEMORY, look({})) });
    expect(lines).toContain("下一輪（第 1 輪）：稜鏡 25% · 金 75%");
    expect(lines.find((line) => line.startsWith("最可能"))).toBe("最可能出現：G-A 56% · G-B 56% · G-C 56% · G-D 56% · P-A 25%");
    expect(lines.at(-1)).toContain("額外選擇");
  });

  it("drops cards already shown and follows the round before", () => {
    let memory = recordOfferLook(NO_OFFER_MEMORY, look({}));
    memory = recordOfferLook(memory, look({ screen: 1, round: 1, slugs: ["g-a", "g-b", "g-c"] }));
    memory = recordOfferLook(memory, look({ screen: 1, round: 1, slugs: ["g-a", "g-d", "g-c"] }));
    const lines = offerPanelLines({ ...base, memory });
    expect(lines).toContain("本局已出現 4 張，不會再出現");
    expect(lines).toContain("下一輪（第 2 輪）：金 50% · 銀 50%");
    // every gold card was shown, so the gold half has no card left
    expect(lines.find((line) => line.startsWith("最可能出現"))).toBe("最可能出現：S-A 50%");
  });

  it("says so when the overlay started late, and on the open screen shows the reroll", () => {
    const memory = recordOfferLook(NO_OFFER_MEMORY, look({ gameTime: 500 }));
    const between = offerPanelLines({ ...base, memory });
    expect(between).toContain("overlay 開局後才開：前面的畫面沒看到，機率不完整");
    expect(between).toContain("還沒看到選擇畫面，不知道下一輪是第幾輪");
    const open = offerPanelLines({ ...base, memory, pickOpen: true, reroll: { up: 0.125, poolSize: 8, best: 0, dead: 2 } });
    expect(open.at(-1)).toBe("重骰換到更好評級：13%（8 張候選，已排除本局出現過的 2 張）");
  });

  it("cannot work out a round whose round before it did not see", () => {
    let memory = recordOfferLook(NO_OFFER_MEMORY, look({ gameTime: 500 }));
    memory = recordOfferLook(memory, look({ screen: 2, round: 2, slugs: ["s-a", "g-a", "g-b"], gameTime: 510 }));
    // round 2 seen; round 3 needs a 2-3 row, which this model lacks
    expect(offerPanelLines({ ...base, memory })).toContain("第 3 輪：上一輪的稀有度沒看到，算不出來");
  });

  it("counts extra picks without using them", () => {
    let memory = recordOfferLook(NO_OFFER_MEMORY, look({}));
    memory = recordOfferLook(memory, look({ screen: 1, round: null, slugs: ["p-a", "s-a", "g-a"] }));
    expect(offerPanelLines({ ...base, memory })).toContain("額外選擇 1 次：稀有度規則未知，不計入");
  });
});

describe("percent", () => {
  it("rounds to whole points and never shows a real chance as 0%", () => {
    expect(percent(0.004)).toBe("<1%");
    expect(percent(0)).toBe("0%");
    expect(percent(0.255)).toBe("26%");
  });
});

describe("comboLines", () => {
  const name = (slug: string) => slug.toUpperCase();
  it("names each out, why a blocked one cannot come, and the pairs still open", () => {
    const lines = comboLines(
      {
        ok: true,
        rounds: [3, 4],
        outs: [
          { held: "a", partner: "b", blocked: null, chance: { three: 0.31, six: 0.52 } },
          { held: "a", partner: "c", blocked: null, chance: { three: 0.1, six: 0.2 } },
          { held: "a", partner: "d", blocked: "shown", chance: { three: 0, six: 0 } },
          { held: "a", partner: "e", blocked: "not-in-pool", chance: { three: 0, six: 0 } },
        ],
        anyOut: { three: 0.38, six: 0.61 },
        goals: [{ augments: ["x", "y"], chance: { three: 0.004, six: 0.02 } }],
      },
      name,
    );
    expect(lines).toEqual([
      "組合 A + B：剩下 2 輪出現 B 31%（全重骰 52%）",
      "組合 A + C：剩下 2 輪出現 C 10%（全重骰 20%）",
      "組合 A + D：D 本局已出現過，不會再來",
      "組合 A + E：E 不在這隻英雄的牌池",
      "任一組合補齊：38%（全重骰 61%）",
      "還沒拿：X + Y 在不同輪都出現 <1%（全重骰 2%）",
    ]);
  });

  it("adds nothing when the odds are a gap", () => {
    expect(comboLines({ ok: false, reason: "rarity-unknown" }, name)).toEqual([]);
  });
});

describe("pickBadgeOdds", () => {
  const name = (slug: string) => slug.toUpperCase();
  const pick = {
    ok: true as const,
    round: 1,
    later: [2, 3, 4],
    cards: [
      { slug: "a", completes: [], partners: ["b", "c", "d"], later: { three: 0.42, six: 0.61 } },
      { slug: "e", completes: ["h"], partners: [], later: null },
      { slug: "f", completes: [], partners: [], later: null },
    ],
    reroll: { listed: 0.18, completes: 0.05 },
  };

  it("gives each card its own line, and the reroll share to every card that does not complete a pair", () => {
    const odds = pickBadgeOdds(pick, name, false);
    expect(odds.get("a")).toEqual({
      label: "組合·後 3 輪",
      value: "42%｜全重骰 61%",
      partners: "搭檔 B・C 等 3 張",
      reroll: { label: "重骰換到組合牌", value: "18%" },
    });
    expect(odds.get("e")).toEqual({ label: "組合", value: "直接成組合", partners: "＋H", reroll: null });
    expect(odds.get("f")).toEqual({
      label: "組合",
      value: "清單上無搭檔",
      partners: null,
      reroll: { label: "重骰換到組合牌", value: "18%" },
    });
  });

  it("adds the completing share once a card is held, says a last round, and shows nothing for an unknown round", () => {
    const last = pickBadgeOdds(
      { ok: true, round: 4, later: [], cards: [{ slug: "a", completes: [], partners: ["b"], later: null }], reroll: { listed: 0.2, completes: 0.07 } },
      name,
      true,
    );
    expect(last.get("a")).toEqual({
      label: "組合",
      value: "最後一輪補不到",
      partners: "搭檔 B",
      reroll: { label: "重骰換到組合牌", value: "20%（直接成 7%）" },
    });
    expect(pickBadgeOdds({ ok: false, reason: "round-unknown" }, name, false).size).toBe(0);
  });

  it("leaves the panel only the note for a round it cannot place", () => {
    const memory = recordOfferLook(NO_OFFER_MEMORY, look({}));
    const open = offerPanelLines({ ...base, memory, pickOpen: true, pickCombos: pick });
    expect(open.some((line) => line.includes("組合"))).toBe(false);
    const unknown = offerPanelLines({ ...base, memory, pickOpen: true, pickCombos: { ok: false, reason: "round-unknown" } });
    expect(unknown.at(-1)).toContain("徽章上不顯示");
  });
});

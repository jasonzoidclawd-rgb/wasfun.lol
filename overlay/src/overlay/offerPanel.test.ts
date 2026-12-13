import { describe, expect, it } from "vitest";
import { NO_OFFER_MEMORY, recordOfferLook, type OfferInputs, type OfferLook } from "../model/offerOdds";
import { badgeVerdict, comboLines, offerPanelLines, percent, pickBadgeOdds } from "./offerPanel";
import type { RerollVerdict } from "../model/rerollEv";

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
const base = { offer, gamePatch: "26.23", pickOpen: false, name: (slug: string) => slug.toUpperCase() };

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

  it("says so when the overlay started late, and on the open screen keeps only the note over the badges", () => {
    const memory = recordOfferLook(NO_OFFER_MEMORY, look({ gameTime: 500 }));
    const between = offerPanelLines({ ...base, memory });
    expect(between).toContain("overlay 開局後才開：前面的畫面沒看到，機率不完整");
    expect(between).toContain("還沒看到選擇畫面，不知道下一輪是第幾輪");
    const open = offerPanelLines({ ...base, memory, pickOpen: true });
    expect(open).toEqual(["出牌機率測試版 · 模型 26.23 · 本局已出現 0 張", "overlay 開局後才開：前面的畫面沒看到，機率不完整"]);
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
    expect(odds.get("e")).toEqual({ strong: true, label: "強力組合", value: "＋H 直接成組合", partners: null, reroll: null });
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

  it("leaves the note over the badges only the gap for a round it cannot place", () => {
    const memory = recordOfferLook(NO_OFFER_MEMORY, look({}));
    const open = offerPanelLines({ ...base, memory, pickOpen: true, pickCombos: pick });
    // the cards' combo odds and the strong combo stand on the badges alone
    expect(open.filter((line) => line.includes("組合"))).toEqual([]);
    const unknown = offerPanelLines({ ...base, memory, pickOpen: true, pickCombos: { ok: false, reason: "round-unknown" } });
    expect(unknown.at(-1)).toContain("徽章上不顯示");
  });
});

describe("verdict", () => {
  const name = (slug: string) => slug.toUpperCase();
  const fit = { base: 50, m: 800, mPair: 400 };
  const keep: RerollVerdict = {
    ok: true,
    round: 1,
    best: 0,
    bestValue: 63.74,
    upside: 0.21,
    burn: 0.62,
    delta: -0.41,
    next: 0.04,
    total: 0.081,
    slotsLeft: 2,
    pUp: 0,
    targets: [{ slug: "z", value: 64.2, chance: 0.04 }],
    topUnseen: [{ slug: "z", value: 64.2, chance: 0.04 }],
    comboTargets: [],
    unvalued: 0.03,
    fit,
  };

  it("puts keep, the odds a reroll beats the best card and the cards that would on the best card's badge", () => {
    expect(badgeVerdict(keep, 0, false, name)).toEqual({
      label: "判定",
      value: "直接拿（重骰 −0.4%）",
      beat: { label: "重骰勝過它", value: "下次 4%｜2 格共 8%" },
      targets: { label: "更強的", value: "Z 64.2%" },
    });
    expect(badgeVerdict(keep, 1, false, name)).toBeNull();
    expect(badgeVerdict({ ...keep, slotsLeft: 0 }, 0, false, name)).toEqual({ label: "判定", value: "直接拿（沒得重骰）" });
  });

  it("names the partners to hunt when no card beats the best one", () => {
    const lockedAnchor: RerollVerdict = {
      ...keep,
      next: 0,
      total: 0,
      targets: [],
      comboTargets: [
        { slug: "goliath", tier: "prismatic", value: 66.4, hitPassive: 0.24, hitHunting: 0.42 },
        { slug: "heartsteel", tier: "gold", value: 65.1, hitPassive: 0.19, hitHunting: 0.34 },
      ],
      unvalued: 0,
    };
    expect(badgeVerdict(lockedAnchor, 0, false, name)?.targets).toEqual({ label: "搭檔目標", value: "GOLIATH 24%・HEARTSTEEL 19%" });
    expect(badgeVerdict({ ...lockedAnchor, comboTargets: [] }, 0, false, name)?.targets).toEqual({
      label: "重骰池最高",
      value: "Z 64.2%",
    });
  });

  it("says reroll on each slot not rerolled yet, keep on the best, and puts gaps in the note over the badges", () => {
    const reroll: RerollVerdict = { ...keep, delta: 2.4, upside: 2.4, burn: 0, slotsLeft: 1, total: 0.3, next: 0.3, unvalued: 0 };
    expect(badgeVerdict(reroll, 0, false, name)).toMatchObject({
      label: "判定",
      value: "保留這張",
      beat: { label: "重骰勝過它", value: "30%" },
    });
    expect(badgeVerdict(reroll, 1, false)).toEqual({ label: "判定", value: "重骰 +2.4%" });
    expect(badgeVerdict(reroll, 2, true)).toBeNull();
    const memory = recordOfferLook(NO_OFFER_MEMORY, look({}));
    const gap = offerPanelLines({ ...base, memory, pickOpen: true, verdict: { ok: false, reason: "shown-unvalued" } });
    expect(gap.at(-1)).toContain("不判定");
    expect(offerPanelLines({ ...base, memory, pickOpen: true, verdict: keep }).at(-1)).toBe("重骰牌池有 3% 沒有勝率資料，未計入");
  });
});

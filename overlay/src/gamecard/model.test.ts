import { describe, expect, it } from "vitest";
import { buildCardModel, formatRate, type LastGame } from "./model";
import type { OverlayData } from "../overlay/data";
import type { ChampionRates } from "../model/reroll";

const data = {
  champions: [{ slug: "jax", name: "Jax", name_zh_TW: "劍姬", win_rate: null, tags: [] }],
  augments: [
    { slug: "tank-engine", name: "Tank Engine", name_zh_TW: "坦克引擎", rarity: "gold", win_rate: null, icon: "" },
    { slug: "heavy-hitter", name: "Heavy Hitter", rarity: "silver", win_rate: null, icon: "" },
  ],
  tiers: { provider: "aramkit", patch: "26.21", dataDate: null, champions: { jax: { "tank-engine": 2 } } },
} as unknown as OverlayData;

const game: LastGame = {
  gameId: "1",
  championSlug: "jax",
  won: true,
  augmentSlugs: ["tank-engine", "heavy-hitter", "brand-new"],
};

const rates = {
  provider: "aramkit",
  augments: { "tank-engine": { wr: 56.44 }, "brand-new": { wr: 51 } },
  tiers: { "brand-new": 4 },
  live: [{ slug: "brand-new", rarity: "gold", names: ["Brand New"] }],
} as unknown as ChampionRates;

describe("share card model", () => {
  it("lists the augments in order with tier, win rate and localized names", () => {
    const model = buildCardModel(game, data, rates, "zh-TW");
    expect(model.champion).toBe("劍姬");
    expect(model.won).toBe(true);
    expect(model.rows).toEqual([
      { slug: "tank-engine", name: "坦克引擎", tier: "S", winRate: 56.44 },
      { slug: "heavy-hitter", name: "Heavy Hitter", tier: null, winRate: null },
      { slug: "brand-new", name: "Brand New", tier: "B", winRate: 51 },
    ]);
  });

  it("falls back to the bundled tiers when the rates are missing, and then names no source", () => {
    const model = buildCardModel(game, data, null, "en");
    expect(model.rows[0]).toMatchObject({ tier: "S", winRate: null });
    expect(model.showSource).toBe(false);
  });

  it("names the source only when a number from the site is shown", () => {
    expect(buildCardModel(game, data, rates, "en").showSource).toBe(true);
  });

  it("shows an unknown champion and augment by slug rather than inventing a name", () => {
    const model = buildCardModel({ ...game, championSlug: "nobody", augmentSlugs: ["x"] }, data, null, "en");
    expect(model.champion).toBe("nobody");
    expect(model.rows[0]).toMatchObject({ name: "x", tier: null, winRate: null });
  });

  it("formats a rate with one decimal in the language", () => {
    expect(formatRate(56.44, "en")).toBe("56.4%");
    expect(formatRate(56.44, "de")).toBe("56,4%");
  });
});

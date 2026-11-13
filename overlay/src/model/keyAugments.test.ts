import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import { keyAugments, keyCore, playStyles } from "./keyAugments";
import type { AugmentRate } from "./reroll";

const rate = (wr: number, pr: number | null): AugmentRate => ({
  wr,
  pr,
  rarity: "gold",
  picks: {},
  prPicks: {},
  wrChange: null,
  prChange: null,
});

const core = (order: string[], wr: number, mostPlayed = false) => ({ wr, pr: 50, order, mostPlayed, boots: [], starters: [], later: [] });
const builds = parseBuilds({
  families: [
    { key: "tank", wr: 50, pr: 30, names: { en: "Tank", "zh-TW": "坦克" }, cores: [core(["3068", "3075", "3065"], 51, true)] },
    { key: "bruiser", wr: 51, pr: 62, names: { en: "Bruiser", "zh-TW": "戰士" }, cores: [core(["3078", "3053", "3065"], 52, true)] },
    { key: "crit", wr: 49, pr: 3, names: { en: "Crit" }, cores: [core(["3031", "3508", "3036"], 49, true)] },
  ],
  augments: {
    "tank-engine": {
      key: "tank",
      wr: 55,
      pr: 70,
      names: { en: "Tank" },
      cores: [core(["3075", "3068", "3065"], 56), core(["3068", "3075", "3065"], 54, true)],
    },
  },
  items: {},
}) as OverlayBuilds;

describe("keyAugments", () => {
  const augments = {
    "tank-engine": rate(54.3, 12.4),
    "heavy-hitter": rate(51, 9.7),
    deft: rate(49, 8),
    "slow-cook": rate(50, 5),
    bees: rate(61.2, 1.6),
    "lucky-streak": rate(70, 0.4),
    "no-pick-rate": rate(80, null),
    "not-this-patch": rate(65, 20),
  };
  const live = new Set(Object.keys(augments).filter((slug) => slug !== "not-this-patch"));

  it("lists the most taken, then the best by win rate among augments taken often enough", () => {
    const keys = keyAugments(augments, builds, live);
    expect(keys.map((k) => [k.slug, k.why])).toEqual([
      ["tank-engine", "played"],
      ["heavy-hitter", "played"],
      ["deft", "played"],
      ["bees", "best"],
      ["slow-cook", "best"],
    ]);
    expect(keys[0]).toMatchObject({ wr: 54.3, pr: 12.4 });
  });

  it("carries the build of the games that held the augment, null when the site sends none", () => {
    const keys = keyAugments(augments, builds, live);
    expect(keys[0].build?.key).toBe("tank");
    expect(keyCore(keys[0])).toEqual(["3075", "3068", "3065"]);
    expect(keys[1].build).toBeNull();
    expect(keyCore(keys[1])).toEqual([]);
  });

  it("reads every augment the rates hold when the live list is empty or missing", () => {
    expect(keyAugments(augments, null, new Set())[0].slug).toBe("not-this-patch");
    expect(keyAugments(augments, null)[0].slug).toBe("not-this-patch");
    expect(keyAugments({}, builds, live)).toEqual([]);
  });
});

describe("playStyles", () => {
  it("lists the build families played in at least 5% of games, most played first, in the player's language", () => {
    expect(playStyles(builds, "zh-TW")).toEqual([
      { key: "bruiser", name: "戰士", pr: 62, wr: 51 },
      { key: "tank", name: "坦克", pr: 30, wr: 50 },
    ]);
    expect(playStyles(builds, "ja").map((s) => s.name)).toEqual(["Bruiser", "Tank"]);
    expect(playStyles(null, "en")).toEqual([]);
  });
});

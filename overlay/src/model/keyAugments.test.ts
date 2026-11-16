import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import { STYLE_AUGMENTS, keyAugments, playStyles, styleBuilds } from "./keyAugments";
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
    expect(keys[0].build?.cores[0].order).toEqual(["3075", "3068", "3065"]);
    expect(keys[1].build).toBeNull();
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

describe("styleBuilds", () => {
  const augmentBuild = (key: string) => ({ key, wr: 50, pr: 50, names: { en: key }, cores: [core(["1001", "1002", "1003"], 50, true)] });
  const styled = parseBuilds({
    families: [
      { key: "tank", wr: 50, pr: 30, names: { en: "Tank" }, cores: [core(["3068", "3075", "3065"], 51), core(["3075", "3068", "3065"], 53, true)] },
      { key: "bruiser", wr: 51, pr: 62, names: { en: "Bruiser" }, cores: [core(["3078", "3053", "3065"], 52, true)] },
      { key: "crit", wr: 49, pr: 3, names: { en: "Crit" }, cores: [core(["3031", "3508", "3036"], 49, true)] },
    ],
    augments: {
      "tank-engine": augmentBuild("tank"),
      goliath: augmentBuild("tank"),
      "heavy-hitter": augmentBuild("bruiser"),
      deft: augmentBuild("bruiser"),
      "slow-cook": augmentBuild("bruiser"),
      bees: augmentBuild("bruiser"),
      "rare-win": augmentBuild("bruiser"),
      bonk: augmentBuild("crit"),
      "not-this-patch": augmentBuild("tank"),
    },
    items: {},
  }) as OverlayBuilds;
  const augments = {
    "tank-engine": rate(54.3, 12.4),
    goliath: rate(56, 3),
    "heavy-hitter": rate(51, 9.7),
    deft: rate(49, 8),
    "slow-cook": rate(50, 5),
    bees: rate(61.2, 1.6),
    "rare-win": rate(75, 0.5),
    bonk: rate(60, 20),
    "no-build": rate(58, 30),
    "no-pick-rate": rate(80, null),
    "not-this-patch": rate(65, 40),
  };
  const live = new Set(Object.keys(augments).filter((slug) => slug !== "not-this-patch"));

  it("gives each play style its most built core and the most taken augments whose games built it", () => {
    expect(styleBuilds(augments, styled, "en", live)).toEqual([
      {
        key: "bruiser",
        name: "Bruiser",
        pr: 62,
        wr: 51,
        core: ["3078", "3053", "3065"],
        coreWr: 52,
        augments: [
          { slug: "heavy-hitter", wr: 51, pr: 9.7, why: "played" },
          { slug: "deft", wr: 49, pr: 8, why: "played" },
          { slug: "slow-cook", wr: 50, pr: 5, why: "played" },
          // The best of the rest by win rate, among augments taken in 1%+ of games.
          { slug: "bees", wr: 61.2, pr: 1.6, why: "best" },
        ],
      },
      {
        key: "tank",
        name: "Tank",
        pr: 30,
        wr: 50,
        core: ["3075", "3068", "3065"],
        coreWr: 53,
        augments: [
          { slug: "tank-engine", wr: 54.3, pr: 12.4, why: "played" },
          { slug: "goliath", wr: 56, pr: 3, why: "played" },
        ],
      },
    ]);
  });

  it(`lists at most ${STYLE_AUGMENTS} most taken and one best a style, never one off this patch, without a build or under 1%, and no style under 5%`, () => {
    const rows = styleBuilds(augments, styled, "en", live);
    const slugs = rows.flatMap((row) => row.augments.map((augment) => augment.slug));
    expect(rows.every((row) => row.augments.length <= STYLE_AUGMENTS + 1)).toBe(true);
    expect(slugs).not.toContain("rare-win");
    expect(slugs).not.toContain("not-this-patch");
    expect(slugs).not.toContain("no-build");
    // Crit is 3% of games: not a listed style, so bonk (built as crit) is left out.
    expect(rows.map((row) => row.key)).not.toContain("crit");
    expect(slugs).not.toContain("bonk");
  });

  it("is empty without builds", () => {
    expect(styleBuilds(augments, null, "en", live)).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { buildStrip, parseBuilds, shopOpen, stripMode, type OverlayBuilds } from "./builds";

const names = (en: string, zh?: string) => (zh ? { en, "zh-TW": zh } : { en });
const body = {
  families: [
    {
      key: "crit",
      wr: 60.2,
      pr: 62.1,
      names: names("Crit", "暴擊"),
      cores: [
        {
          wr: 61.2,
          pr: 14.4,
          order: ["123430", "3153", "3031"],
          mostPlayed: false,
          boots: [{ item: "3006", wr: 63.3, pr: 57.2 }],
          starters: [{ items: ["1018", "1052"], wr: 62.2, pr: 28.5 }],
          later: [{ item: "6333", wr: 60.4, pr: 43.5 }],
        },
        {
          wr: 59.0,
          pr: 30.0,
          order: ["3031", "3046", "3036"],
          mostPlayed: true,
          boots: [],
          starters: [],
          later: [],
        },
      ],
    },
    { key: "bad", wr: 1, pr: 1, names: {}, cores: [{ wr: 1, pr: 1, order: ["x"] }] },
  ],
  items: {
    "123430": { names: names("Rite of Ruin", "毀滅儀式"), cost: 3000, ids: [123430] },
    "3153": { names: names("Blade of The Ruined King", "殞落王者之劍"), cost: 3200, ids: [3153, 223153] },
    "3031": { names: names("Infinity Edge", "無盡之刃"), cost: 3500, ids: [3031, 223031] },
    "3006": { names: names("Berserker's Greaves", "狂戰士脛甲"), cost: 1100, ids: [3006, 223006] },
    "6333": { names: names("Death's Dance"), cost: 3300, ids: [6333] },
    "1018": { names: names("Cloak of Agility"), cost: 600, ids: [1018] },
    "1052": { names: names("Amplifying Tome"), cost: 400, ids: [1052] },
    "3046": { names: names("Phantom Dancer"), cost: 2650, ids: [3046] },
    "3036": { names: names("Lord Dominik's Regards"), cost: 3000, ids: [3036] },
  },
};
const builds = parseBuilds(body) as OverlayBuilds;

describe("parseBuilds", () => {
  it("keeps well-formed families and cores", () => {
    expect(builds.families.map((f) => f.key)).toEqual(["crit"]);
    expect(builds.families[0].cores).toHaveLength(2);
    expect(builds.items["3031"].ids).toEqual([3031, 223031]);
  });

  it("is null without families", () => {
    expect(parseBuilds(null)).toBeNull();
    expect(parseBuilds({ families: [], items: {} })).toBeNull();
  });
});

describe("buildStrip", () => {
  it("starts with the best core of the most played family, its boots and starters", () => {
    const view = buildStrip(builds, [], "zh-TW", true)!;
    expect(view.family).toBe("暴擊");
    expect(view.core.map((i) => i.name)).toEqual(["毀滅儀式", "殞落王者之劍", "無盡之刃"]);
    expect(view.mostBuilt?.map((i) => i.id)).toEqual(["3031", "3046", "3036"]);
    expect(view.next).toEqual({ name: "毀滅儀式", cost: 3000 });
    expect(view.boots).toBe("狂戰士脛甲");
    expect(view.starter).toEqual(["Cloak of Agility", "Amplifying Tome"]);
  });

  it("marks held items under any id the game reports, and moves to the next", () => {
    // 223006 is the Mayhem copy of Berserker's Greaves.
    const view = buildStrip(builds, [123430, 223153, 223006], "en-US", false)!;
    expect(view.core.map((i) => i.held)).toEqual([true, true, false]);
    expect(view.next).toEqual({ name: "Infinity Edge", cost: 3500 });
    expect(view.boots).toBeNull();
    expect(view.starter).toBeNull();
  });

  it("follows the core the player is already building", () => {
    const view = buildStrip(builds, [3031, 3046], "en-US", false)!;
    expect(view.core.map((i) => i.id)).toEqual(["3031", "3046", "3036"]);
    expect(view.mostBuilt).toBeNull();
    expect(view.next?.name).toBe("Lord Dominik's Regards");
  });

  it("goes on to the later items once the core is done", () => {
    const view = buildStrip(builds, [123430, 3153, 3031], "en-US", false)!;
    expect(view.next).toEqual({ name: "Death's Dance", cost: 3300 });
  });
});

describe("shopOpen", () => {
  const live = (is_dead: boolean, game_time: number) => ({ is_dead, game_time });

  it("shows at the start of the game and while dead", () => {
    expect(shopOpen(live(false, 20), false)).toBe(true);
    expect(shopOpen(live(true, 600), false)).toBe(true);
    expect(shopOpen(live(false, 600), false)).toBe(false);
    expect(shopOpen(null, true)).toBe(false);
  });

  it("stays a moment after a respawn", () => {
    expect(shopOpen(live(false, 600), true)).toBe(true);
  });
});

describe("stripMode", () => {
  const next = { name: "Infinity Edge", cost: 3500 };

  it("is the whole strip while the player can shop", () => {
    expect(stripMode(true, next, 0)).toBe("full");
  });

  it("is the whole strip once the gold covers the next item", () => {
    expect(stripMode(false, next, 3500)).toBe("full");
    expect(stripMode(false, next, 5200)).toBe("full");
  });

  it("is the route alone otherwise, so the path stays on screen all game", () => {
    expect(stripMode(false, next, 3499)).toBe("compact");
    expect(stripMode(false, next, null)).toBe("compact");
    expect(stripMode(false, { name: "Cloak", cost: null }, 9000)).toBe("compact");
    expect(stripMode(false, null, 9000)).toBe("compact");
  });
});

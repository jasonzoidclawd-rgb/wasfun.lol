import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";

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

  it("parses fits by slug and defaults to empty for older answers", () => {
    expect(builds.fits).toEqual({});
    const withFits = parseBuilds({
      ...body,
      fits: {
        "tank-engine": [{ item: "6333", wr: 54.2, lift: 3.4 }],
        "bad_slug!": [{ item: "3031", wr: 50, lift: 1 }],
        "bad-rows": [{ item: "x", wr: 50, lift: 1 }],
      },
    })!;
    expect(withFits.fits).toEqual({
      "tank-engine": [{ item: "6333", wr: 54.2, lift: 3.4 }],
    });
  });
});

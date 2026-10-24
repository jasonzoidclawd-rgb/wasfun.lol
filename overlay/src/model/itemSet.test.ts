import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import { ITEM_SET_PREFIX, buildItemSets, mayhemItemId } from "./itemSet";

const names = (en: string, zh?: string) => (zh ? { en, "zh-TW": zh } : { en });
const row = (item: string, wr: number, pr: number) => ({ item, wr, pr });

const body = {
  families: [
    {
      key: "bruiser",
      wr: 47.4,
      pr: 7.8,
      names: names("Bruiser", "鬥士"),
      cores: [{ wr: 49.5, pr: 5.8, order: ["3078", "3004", "3031"], mostPlayed: true, boots: [], starters: [], later: [] }],
    },
    {
      key: "crit",
      wr: 48.6,
      pr: 77,
      names: names("Crit", "暴擊"),
      cores: [
        {
          wr: 50.7,
          pr: 25.6,
          order: ["3508", "3031", "3036"],
          mostPlayed: true,
          boots: [row("3008", 52.9, 34.8), row("0", 51, 30), row("3111", 50.9, 2.4), row("3158", 49.7, 27.1), row("3006", 48, 1)],
          starters: [{ items: ["2003", "2003", "3057"], wr: 53.4, pr: 20 }],
          later: [row("3146", 59.2, 5), row("6696", 58.8, 5), row("3036", 55, 5)],
        },
        {
          wr: 49.6,
          pr: 10.8,
          order: ["3508", "3161", "3031"],
          mostPlayed: false,
          boots: [row("3009", 51.7, 1.3)],
          starters: [],
          later: [],
        },
      ],
    },
    {
      key: "hybrid",
      wr: 49,
      pr: 0.3,
      names: names("Hybrid"),
      cores: [{ wr: 49, pr: 100, order: ["3508", "3161", "6653"], mostPlayed: true, boots: [], starters: [], later: [] }],
    },
  ],
  items: {
    "3508": { names: names("Essence Reaver"), cost: 3150, ids: [3508, 223508] },
    "3031": { names: names("Infinity Edge"), cost: 3500, ids: [3031, 223031, 773031] },
    "3036": { names: names("Lord Dominik's Regards"), cost: 3000, ids: [3036, 223036] },
    "3161": { names: names("Spear of Shojin"), cost: 3200, ids: [3161] },
    "3008": { names: names("Boots of Swiftness"), cost: 1000, ids: [3008] },
    "2003": { names: names("Health Potion"), cost: 50, ids: [2003, 772003, 773521] },
    "3057": { names: names("Sheen"), cost: 700, ids: [3057] },
  },
};
const builds = parseBuilds(body) as OverlayBuilds;

describe("mayhemItemId", () => {
  it("is the Mayhem copy (22xxxx) when the item has one, else the base id", () => {
    expect(mayhemItemId(builds, "3031")).toBe("223031");
    expect(mayhemItemId(builds, "3161")).toBe("3161");
    expect(mayhemItemId(builds, "2003")).toBe("2003");
  });

  it("keeps an id the item list does not know", () => {
    expect(mayhemItemId(builds, "9999")).toBe("9999");
  });
});

describe("buildItemSets", () => {
  const sets = buildItemSets(builds, "en-US");

  it("makes one set per family played at least 5% of the time, most played first", () => {
    expect(sets.map((set) => set.title)).toEqual([`${ITEM_SET_PREFIX}: Crit`, `${ITEM_SET_PREFIX}: Bruiser`]);
  });

  it("lays the first family out as start, boots, each core, then later items", () => {
    expect(sets[0].blocks.map((block) => block.type)).toEqual([
      "Start",
      "Boots",
      "Core build 1 · 50.7% WR · Most built",
      "Core build 2 · 49.6% WR",
      "Later",
    ]);
  });

  it("uses the Mayhem item ids and folds repeats into a count", () => {
    const [start, boots, core1, core2, later] = sets[0].blocks;
    expect(start.items).toEqual([{ id: "2003", count: 2 }, { id: "3057", count: 1 }]);
    expect(core1.items.map((item) => item.id)).toEqual(["223508", "223031", "223036"]);
    expect(core2.items.map((item) => item.id)).toEqual(["223508", "3161", "223031"]);
    expect(later.items.map((item) => item.id)).toEqual(["3146", "6696", "223036"]);
    expect(boots.items.map((item) => item.id)).toEqual(["3008", "3111", "3158"]);
  });

  it("leaves out boots the player skips and blocks with no items", () => {
    expect(sets[1].blocks.map((block) => block.type)).toEqual(["Core build 1 · 49.5% WR · Most built"]);
    expect(sets[0].blocks.flatMap((block) => block.items).some((item) => item.id === "0")).toBe(false);
  });

  it("speaks the client's language", () => {
    const zh = buildItemSets(builds, "zh-TW");
    expect(zh[0].title).toBe(`${ITEM_SET_PREFIX}: 暴擊`);
    expect(zh[0].blocks.map((block) => block.type)).toEqual([
      "開局",
      "鞋子",
      "核心路線 1 · 50.7% WR · 最多人出",
      "核心路線 2 · 49.6% WR",
      "後期",
    ]);
  });

  it("falls back to the most played family when none reaches 5%", () => {
    const rare = parseBuilds({ ...body, families: [body.families[2]] }) as OverlayBuilds;
    expect(buildItemSets(rare, "en-US").map((set) => set.title)).toEqual([`${ITEM_SET_PREFIX}: Hybrid`]);
  });

  it("is empty without builds", () => {
    expect(buildItemSets(null, "en-US")).toEqual([]);
  });
});

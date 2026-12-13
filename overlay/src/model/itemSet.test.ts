import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import {
  ITEM_SET_PREFIX,
  MAX_ITEM_SETS,
  TAKEN_MARK,
  buildItemSets,
  describeItemSetImport,
  importFollowUp,
  importKey,
  shopChampionAfter,
  type ImportOutcome,
} from "./itemSet";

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

describe("buildItemSets", () => {
  it("writes only actual items and unpadded headings, never sacrificial first icons", () => {
    const sets = buildItemSets(parseBuilds(body), "en");
    for (const block of sets.flatMap((set) => set.blocks)) {
      expect(block.type).toBe(block.type.trim());
      expect(block.items.length).toBeLessThanOrEqual(12);
      expect(new Set(block.items.map((item) => item.id)).size).toBe(block.items.length);
    }
    expect(sets[0].blocks[0].items).toEqual([
      { id: "2003", count: 2 },
      { id: "3057", count: 1 },
    ]);
    expect(sets[0].blocks[1].items[0]).toEqual({ id: "3008", count: 1 });
    expect(sets[0].blocks[2].items[0]).toEqual({ id: "3508", count: 1 });
  });

  const sets = buildItemSets(builds, "en-US");

  it("makes one set per family played at least 5% of the time, most played first", () => {
    expect(sets.map((set) => set.title)).toEqual([`${ITEM_SET_PREFIX}: Crit`, `${ITEM_SET_PREFIX}: Bruiser`]);
  });

  const headings = (set: { blocks: { type: string }[] }) => set.blocks.map((block) => block.type);

  it("lays the first family out as start, boots, each core, then later items", () => {
    expect(headings(sets[0])).toEqual([
      "Start · 53.4% WR",
      "Boots",
      "Core build 1 · 50.7% WR · Most built",
      "Core build 2 · 49.6% WR",
      "Later",
    ]);
  });

  it("writes each item under its base id only (the shop hides 22xxxx copies), and folds repeats into a count", () => {
    const [start, boots, core1, core2, later] = sets[0].blocks;
    const rest = (block: { items: { id: string; count: number }[] }) => block.items;
    expect(rest(start)).toEqual([{ id: "2003", count: 2 }, { id: "3057", count: 1 }]);
    expect(rest(core1).map((item) => item.id)).toEqual(["3508", "3031", "3036"]);
    expect(rest(core2).map((item) => item.id)).toEqual(["3508", "3161", "3031"]);
    // 3036 is already in the first core, so it is not offered again as a later buy.
    expect(rest(later).map((item) => item.id)).toEqual(["3146", "6696"]);
    expect(rest(boots).map((item) => item.id)).toEqual(["3008", "3111", "3158"]);
  });

  it("writes each block plainly, first item first", () => {
    const [start, boots, core1] = sets[0].blocks;
    expect(start.items[0]).toEqual({ id: "2003", count: 2 });
    expect(boots.items[0].id).toBe("3008");
    expect(core1.items[0].id).toBe("3508");
    sets.flatMap((set) => set.blocks).forEach((block) => expect(block.type).toBe(block.type.trim()));
  });

  it("leaves out boots the player skips and blocks with no items", () => {
    expect(headings(sets[1])).toEqual(["Core build 1 · 49.5% WR · Most built"]);
    expect(sets[0].blocks.flatMap((block) => block.items).some((item) => item.id === "0")).toBe(false);
  });

  it("speaks the client's language", () => {
    const zh = buildItemSets(builds, "zh-TW");
    expect(zh[0].title).toBe(`${ITEM_SET_PREFIX}: 暴擊`);
    expect(headings(zh[0])).toEqual([
      "開局 · 53.4% WR",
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

  it("never writes a 22xxxx copy, and keeps every block within the 12 items the app accepts", () => {
    const ids = ["3001", "3002", "3003", "3004", "3005", "3006", "3007", "3009"];
    const many = parseBuilds({
      families: [{ ...body.families[1], cores: [{ ...body.families[1].cores[0], later: ids.map((id) => row(id, 55, 5)) }] }],
      items: Object.fromEntries(ids.map((id) => [id, { names: names(id), cost: 3000, ids: [Number(id), 220000 + Number(id)] }])),
    }) as OverlayBuilds;
    const blocks = buildItemSets(many, "en-US")[0].blocks;
    const written = blocks.flatMap((block) => block.items.map((item) => Number(item.id)));
    expect(written.some((id) => id >= 220_000 && id <= 229_999)).toBe(false);
    expect(Math.max(...blocks.map((block) => block.items.length))).toBeLessThanOrEqual(12);
    expect(blocks.at(-1)!.items.map((item) => item.id)).toEqual(ids.slice(0, 6));
  });

  it("is empty without builds", () => {
    expect(buildItemSets(null, "en-US")).toEqual([]);
  });
});

describe("buildItemSets limits", () => {
  const family = (key: string, pr: number, cores = 1) => ({
    key,
    wr: 50,
    pr,
    names: names(key),
    cores: Array.from({ length: cores }, (_, index) => ({
      wr: 50,
      pr: 10,
      order: ["3508", "3031", "3036"],
      mostPlayed: index === 0,
      boots: [],
      starters: [],
      later: [],
    })),
  });

  it("writes at most four sets, the most played", () => {
    const many = parseBuilds({
      ...body,
      families: ["a", "b", "c", "d", "e", "f"].map((key, index) => family(key, 40 - index * 5)),
    }) as OverlayBuilds;
    expect(buildItemSets(many, "en-US").map((set) => set.title)).toEqual(
      ["a", "b", "c", "d"].map((key) => `${ITEM_SET_PREFIX}: ${key}`),
    );
  });

  it("keeps the blocks of a set within what the client takes", () => {
    const deep = parseBuilds({ ...body, families: [family("deep", 60, 15)] }) as OverlayBuilds;
    const [set] = buildItemSets(deep, "en-US");
    expect(set.blocks).toHaveLength(6);
  });
});

describe("importFollowUp", () => {
  const outcomes: Record<ImportOutcome, "done" | "retry" | "stop"> = {
    written: "done",
    unchanged: "done",
    unverified: "done",
    disabled: "done",
    restored: "stop",
    restoreFailed: "stop",
    championChanged: "stop",
    noSummoner: "stop",
    badRequest: "stop",
    notInChampSelect: "retry",
    notInGame: "stop",
    notPlaced: "stop",
    noChampion: "retry",
    clientUnavailable: "retry",
    chinaClient: "stop",
    listUnreadable: "retry",
    writeFailed: "retry",
  };

  it("is done once the sets are in or the player turned it off, stops where trying again cannot help, and retries the rest", () => {
    for (const [outcome, expected] of Object.entries(outcomes)) {
      expect(importFollowUp(outcome as ImportOutcome)).toBe(expected);
    }
  });

  it("stops on an answer it does not know", () => {
    expect(importFollowUp("somethingNew" as ImportOutcome)).toBe("stop");
  });
});

describe("importKey", () => {
  const sets = buildItemSets(builds, "en-US");

  it("is the same for the same champion and sets, and differs for either changing", () => {
    expect(importKey(901, sets)).toBe(importKey(901, buildItemSets(builds, "en-US")));
    expect(importKey(902, sets)).not.toBe(importKey(901, sets));
    expect(importKey(901, sets)).not.toBe(importKey(901, buildItemSets(builds, "zh-TW")));
  });
});

describe("describeItemSetImport", () => {
  it("says what is happening in a line for the diagnostics", () => {
    expect(describeItemSetImport({ step: "idle" })).toBe("not in champion select");
    expect(describeItemSetImport({ step: "waiting" })).toBe("waiting for the champion's builds");
    expect(describeItemSetImport({ step: "waiting", for: "champion" })).toBe("waiting for the champion pick");
    expect(describeItemSetImport({ step: "working", attempt: 2 })).toBe("writing (try 2)");
    expect(describeItemSetImport({ step: "answered", outcome: "written", sets: 2 })).toBe("2 sets written");
    expect(describeItemSetImport({ step: "answered", outcome: "unchanged", sets: 1 })).toBe("1 set already there");
    expect(describeItemSetImport({ step: "answered", outcome: "restored", sets: 2 })).toContain("put back");
    expect(describeItemSetImport({ step: "answered", outcome: "restoreFailed", sets: 2 })).toContain("refused");
    expect(describeItemSetImport({ step: "answered", outcome: "disabled", sets: 2 })).toBe("off in the tray");
    expect(describeItemSetImport({ step: "answered", outcome: "chinaClient", sets: 2 })).toBe("not written on the China client");
    expect(describeItemSetImport({ step: "answered", outcome: "listUnreadable", sets: 2 })).toBe("listUnreadable");
  });
});

describe("shopChampionAfter", () => {
  const answered = (outcome: ImportOutcome) => ({ step: "answered" as const, outcome, sets: 2 });

  it("is the champion whose sets just went in, or were already there", () => {
    expect(shopChampionAfter(answered("written"), "milio", null)).toBe("milio");
    expect(shopChampionAfter(answered("unchanged"), "milio", "garen")).toBe("milio");
    expect(shopChampionAfter(answered("unverified"), "milio", null)).toBe("milio");
  });

  it("is none once the sets were taken back or the player switched them off", () => {
    expect(shopChampionAfter(answered("restored"), "milio", "milio")).toBeNull();
    expect(shopChampionAfter(answered("disabled"), "milio", "garen")).toBeNull();
  });

  it("stays as it was while nothing is known, or a write failed", () => {
    expect(shopChampionAfter({ step: "idle" }, null, "milio")).toBe("milio");
    expect(shopChampionAfter({ step: "working", attempt: 1 }, "garen", "milio")).toBe("milio");
    expect(shopChampionAfter(answered("writeFailed"), "garen", "milio")).toBe("milio");
    expect(shopChampionAfter(answered("written"), null, "milio")).toBe("milio");
  });
});

describe("buildItemSets with key augments", () => {
  const withAugments = parseBuilds({
    ...body,
    augments: {
      bees: { ...body.families[1], key: "crit", pr: 100 },
      "tank-engine": { ...body.families[0], pr: 100 },
      "not-a-slug!": body.families[0],
    },
  }) as OverlayBuilds;

  it("adds one set per augment that has a build, after the play styles, titled with its name", () => {
    const sets = buildItemSets(withAugments, "zh-TW", [
      { slug: "bees", name: "小蜜蜂！" },
      { slug: "no-build", name: "無出裝" },
      { slug: "tank-engine", name: "坦克引擎" },
    ]);
    expect(sets.map((set) => set.title)).toEqual([
      `${ITEM_SET_PREFIX}: 暴擊`,
      `${ITEM_SET_PREFIX}: 鬥士`,
      `${ITEM_SET_PREFIX}: 增幅 · 小蜜蜂！`,
      `${ITEM_SET_PREFIX}: 增幅 · 坦克引擎`,
    ]);
    // The augment's set is its build laid out as a play style's is.
    expect(sets[2].blocks).toEqual(buildItemSets(withAugments, "zh-TW")[0].blocks);
  });

  it("keeps the play styles alone without augments, and drops a slug the answer could not hold", () => {
    expect(Object.keys(withAugments.augments).sort()).toEqual(["bees", "tank-engine"]);
    expect(buildItemSets(withAugments, "en").map((set) => set.title)).toEqual([
      `${ITEM_SET_PREFIX}: Crit`,
      `${ITEM_SET_PREFIX}: Bruiser`,
    ]);
  });

  it("writes at most four augment sets, never two with one title, and none for a blank name", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ slug: i % 2 ? "bees" : "tank-engine", name: `A${i}` }));
    const sets = buildItemSets(withAugments, "en", [{ slug: "bees", name: " " }, { slug: "bees", name: "BEES!" }, { slug: "bees", name: "BEES!" }, ...many]);
    expect(sets.map((set) => set.title).slice(2)).toEqual([
      `${ITEM_SET_PREFIX}: Augment · BEES!`,
      `${ITEM_SET_PREFIX}: Augment · A0`,
      `${ITEM_SET_PREFIX}: Augment · A1`,
      `${ITEM_SET_PREFIX}: Augment · A2`,
    ]);
    expect(sets.length).toBeLessThanOrEqual(8);
  });

  it("puts the augments taken in game first, marked, latest first, and does not repeat them below", () => {
    const keys = [
      { slug: "bees", name: "小蜜蜂！" },
      { slug: "tank-engine", name: "坦克引擎" },
    ];
    const sets = buildItemSets(withAugments, "zh-TW", keys, [
      { slug: "tank-engine", name: "坦克引擎" },
      { slug: "no-build", name: "無出裝" },
    ]);
    expect(sets.map((set) => set.title)).toEqual([
      `${ITEM_SET_PREFIX}: ${TAKEN_MARK} 增幅 · 坦克引擎`,
      `${ITEM_SET_PREFIX}: 暴擊`,
      `${ITEM_SET_PREFIX}: 鬥士`,
      `${ITEM_SET_PREFIX}: 增幅 · 小蜜蜂！`,
    ]);
    expect(sets[0].blocks).toEqual(buildItemSets(withAugments, "zh-TW", keys)[3].blocks);
  });

  it("never asks for more sets than the app writes, keeping the taken ones", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ slug: i % 2 ? "bees" : "tank-engine", name: `A${i}` }));
    const sets = buildItemSets(withAugments, "en", many, [
      { slug: "bees", name: "BEES!" },
      { slug: "tank-engine", name: "Tank Engine" },
    ]);
    expect(sets.length).toBeLessThanOrEqual(MAX_ITEM_SETS);
    expect(sets.slice(0, 2).map((set) => set.title)).toEqual([
      `${ITEM_SET_PREFIX}: ${TAKEN_MARK} Augment · BEES!`,
      `${ITEM_SET_PREFIX}: ${TAKEN_MARK} Augment · Tank Engine`,
    ]);
  });
});

describe("buildItemSets with play routes", () => {
  const routed = parseBuilds({
    ...body,
    augments: { bees: { ...body.families[1], key: "crit", pr: 100 }, "tank-engine": { ...body.families[0], pr: 100 } },
    routes: {
      patch: "26.23",
      list: [
        { id: 1, key: "crit", names: { en: "Crit", "zh-TW": "暴擊" }, pr: 44.6, core: ["3031", "6676", "3036"] },
        { id: 2, key: "ap", names: { en: "AP", "zh-TW": "法術" }, pr: 38.2, core: ["6653", "2503"] },
      ],
      augments: { bees: { route: 2, pr: 80 } },
    },
  }) as OverlayBuilds;

  it("writes a taken augment's set as its route's core, and none for an augment the routes do not assign", () => {
    const sets = buildItemSets(routed, "zh-TW", [], [
      { slug: "tank-engine", name: "坦克引擎" },
      { slug: "bees", name: "小蜜蜂！" },
    ]);
    expect(sets[0].title).toBe(`${ITEM_SET_PREFIX}: ${TAKEN_MARK} 增幅 · 小蜜蜂！`);
    expect(sets[0].blocks).toEqual([{ type: "核心路線 · 法術", items: [{ id: "6653", count: 1 }, { id: "2503", count: 1 }] }]);
    // ARAMKit's build for Tank Engine is not used while the champion has routes.
    expect(sets.filter((set) => set.title.includes("坦克引擎"))).toEqual([]);
  });
});

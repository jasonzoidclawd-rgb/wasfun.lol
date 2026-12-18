import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import {
  ITEM_SET_PREFIX,
  MAX_ITEM_SETS,
  TAKEN_MARK,
  buildItemSets,
  describeItemSetImport,
  hasAugmentSynergy,
  importFollowUp,
  importKey,
  normalizeShopItemId,
  shopChampionAfter,
  synergyItemsFor,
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
        // Ranked highest WR first, not mostPlayed
        {
          wr: 50.7,
          pr: 10.8,
          order: ["3508", "3161", "3031"],
          mostPlayed: false,
          boots: [row("3009", 51.7, 1.3)],
          starters: [{ items: ["2003", "2003", "3057"], wr: 53.4, pr: 20 }],
          later: [row("3153", 54.0, 5)],
        },
        // Most played core — should become Core build 1 in shop
        {
          wr: 49.6,
          pr: 25.6,
          order: ["3508", "3031", "3036"],
          mostPlayed: true,
          boots: [row("3008", 52.9, 34.8), row("0", 51, 30), row("3111", 50.9, 2.4), row("3158", 49.7, 27.1), row("3006", 48, 1)],
          starters: [
            { items: ["2003", "2003", "3057"], wr: 53.4, pr: 20 },
            { items: ["1038", "2003"], wr: 52.0, pr: 12 },
          ],
          later: [row("3146", 59.2, 5), row("6696", 58.8, 5), row("3036", 55, 5)],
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
    "3508": { names: names("Essence Reaver"), cost: 3150, ids: [3508, 223508], stats: ["CriticalStrike", "Damage"] },
    "3031": { names: names("Infinity Edge"), cost: 3500, ids: [3031, 223031, 773031], stats: ["CriticalStrike", "Damage"] },
    "3036": { names: names("Lord Dominik's Regards"), cost: 3000, ids: [3036, 223036], stats: ["CriticalStrike", "ArmorPenetration"] },
    "3161": { names: names("Spear of Shojin"), cost: 3200, ids: [3161], stats: ["Damage"] },
    "3008": { names: names("Boots of Swiftness"), cost: 1000, ids: [3008], stats: ["Boots"] },
    "2003": { names: names("Health Potion"), cost: 50, ids: [2003, 772003, 773521], stats: ["Consumable"] },
    "3057": { names: names("Sheen"), cost: 700, ids: [3057], stats: ["Damage"] },
    "1038": { names: names("B. F. Sword"), cost: 1300, ids: [1038], stats: ["Damage"] },
    "3153": { names: names("Blade of The Ruined King"), cost: 3200, ids: [3153], stats: ["Damage", "OnHit"] },
    "3146": { names: names("Hextech Gunblade"), cost: 3400, ids: [3146], stats: ["Damage", "SpellDamage"] },
    "6696": { names: names("Axiom Arc"), cost: 3000, ids: [6696], stats: ["Damage", "ArmorPenetration"] },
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
    expect(sets[0].blocks[2].items[0]).toEqual({ id: "3008", count: 1 });
    expect(sets[0].blocks[3].items.map((item) => item.id)).toEqual(["3508", "3031", "3036"]);
  });

  const sets = buildItemSets(builds, "en-US");

  it("makes one set per family played at least 5% of the time, most played first", () => {
    expect(sets.map((set) => set.title)).toEqual([`${ITEM_SET_PREFIX}: Crit`, `${ITEM_SET_PREFIX}: Bruiser`]);
  });

  const headings = (set: { blocks: { type: string }[] }) => set.blocks.map((block) => block.type);

  it("puts Start 1–2, Boots, Core 1 (Most built) first, Core 2 (highest WR distinct), then Later", () => {
    expect(headings(sets[0])).toEqual([
      "Start · 53.4% WR",
      "Start 2 · 52.0% WR",
      "Boots",
      "Core build 1 · 49.6% WR · Most built",
      "Core build 2 · 50.7% WR",
      "Later",
    ]);
  });

  it("folds repeats, puts Core 1 (Most built) items in order, and draws Later from primary + sibling cores", () => {
    const [start, start2, boots, core1, core2, later] = sets[0].blocks;
    const rest = (block: { items: { id: string; count: number }[] }) => block.items;
    expect(rest(start)).toEqual([{ id: "2003", count: 2 }, { id: "3057", count: 1 }]);
    expect(rest(start2)).toEqual([{ id: "1038", count: 1 }, { id: "2003", count: 1 }]);
    expect(rest(core1).map((item) => item.id)).toEqual(["3508", "3031", "3036"]);
    expect(rest(core2).map((item) => item.id)).toEqual(["3508", "3161", "3031"]);
    // 3036 is already in core1; 3153 comes from sibling core's later list.
    expect(rest(later).map((item) => item.id)).toEqual(["3146", "6696", "3153"]);
    expect(rest(boots).map((item) => item.id)).toEqual(["3008", "3111", "3158"]);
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
      "開局 2 · 52.0% WR",
      "鞋子",
      "核心路線 1 · 49.6% WR · 最多人出",
      "核心路線 2 · 50.7% WR",
      "後期",
    ]);
  });

  it("supplements Later up to 6 items from same-style pool without cross-style AP/AD pollution", () => {
    const hybrid = parseBuilds({
      families: [
        {
          key: "ap",
          wr: 51,
          pr: 50,
          names: names("AP"),
          cores: [
            {
              wr: 51,
              pr: 50,
              order: ["3118", "3089", "4645"],
              mostPlayed: true,
              boots: [],
              starters: [],
              later: [row("4646", 53, 5)],
            },
          ],
        },
        {
          key: "ad",
          wr: 49,
          pr: 40,
          names: names("AD"),
          cores: [
            {
              wr: 49,
              pr: 40,
              order: ["3078", "3004", "3031"],
              mostPlayed: true,
              boots: [],
              starters: [],
              later: [],
            },
          ],
        },
      ],
      pool: [
        { item: "6694", slot: 4, vs: 3.1 }, // AD/ArmorPen — should NOT enter AP Later
        { item: "3020", slot: 2, vs: 2.5 }, // Boots — should NOT enter Later
        { item: "3135", slot: 4, vs: 2.1 }, // Void Staff (SpellDamage/MagicPen) — SHOULD enter AP Later
        { item: "3157", slot: 5, vs: 1.8 }, // Zhonya's (SpellDamage) — SHOULD enter AP Later
      ],
      items: {
        "3118": { names: names("Malignance"), cost: 2700, ids: [3118], stats: ["SpellDamage", "Mana"] },
        "3089": { names: names("Deathcap"), cost: 3600, ids: [3089], stats: ["SpellDamage"] },
        "4645": { names: names("Shadowflame"), cost: 3200, ids: [4645], stats: ["SpellDamage", "MagicPenetration"] },
        "4646": { names: names("Stormsurge"), cost: 2900, ids: [4646], stats: ["SpellDamage"] },
        "6694": { names: names("Serylda's Grudge"), cost: 3000, ids: [6694], stats: ["Damage", "ArmorPenetration"] },
        "3020": { names: names("Sorcerer's Shoes"), cost: 1100, ids: [3020], stats: ["Boots"] },
        "3135": { names: names("Void Staff"), cost: 3000, ids: [3135], stats: ["SpellDamage", "MagicPenetration"] },
        "3157": { names: names("Zhonya's"), cost: 3250, ids: [3157], stats: ["SpellDamage", "Armor"] },
        "3078": { names: names("Trinity Force"), cost: 3333, ids: [3078], stats: ["Damage", "Health"] },
        "3004": { names: names("Manamune"), cost: 2900, ids: [3004], stats: ["Damage", "Mana"] },
        "3031": { names: names("Infinity Edge"), cost: 3500, ids: [3031], stats: ["CriticalStrike", "Damage"] },
      },
    }) as OverlayBuilds;

    const out = buildItemSets(hybrid, "en");
    const apLater = out[0].blocks.find((b) => b.type === "Later")!.items.map((i) => i.id);
    // 3004/3078 shares Mana? Notice Mana is intentionally checked when matching stats exist;
    // Serylda's (Damage/ArmorPen) does not overlap SpellDamage/Mana, Boots (3020) excluded.
    expect(apLater).toEqual(["4646", "3135", "3157"]);
  });

  it("normalizes unbuyable evolved Tear ids and 22xxxx Arena duplicates while keeping Mayhem-exclusive 22xxxx items", () => {
    const withEvolved = parseBuilds({
      families: [
        {
          key: "tank",
          wr: 52,
          pr: 80,
          names: names("Tank"),
          cores: [
            {
              wr: 52,
              pr: 80,
              order: ["3121", "223031", "223069"],
              mostPlayed: true,
              boots: [],
              starters: [],
              later: [{ item: "3040", wr: 55, pr: 10 }],
            },
          ],
        },
      ],
      items: {
        "3119": { names: names("Winter's Approach"), cost: 2400, ids: [3119, 3121], stats: ["Health", "Mana"] },
        "223031": { names: names("Infinity Edge"), cost: 3500, ids: [3031, 223031], stats: ["CriticalStrike"] },
        "223069": { names: names("Void Immolation"), cost: 6000, ids: [223069], stats: ["Health"] },
        "3003": { names: names("Archangel's Staff"), cost: 2900, ids: [3003, 3040], stats: ["SpellDamage", "Mana"] },
      },
    }) as OverlayBuilds;

    expect(normalizeShopItemId("3121", withEvolved)).toBe("3119");
    expect(normalizeShopItemId("223031", withEvolved)).toBe("3031");
    expect(normalizeShopItemId("223069", withEvolved)).toBe("223069");

    const built = buildItemSets(withEvolved, "en");
    expect(built[0].blocks[0].items.map((i) => i.id)).toEqual(["3119", "3031", "223069"]);
    expect(built[0].blocks[1].items.map((i) => i.id)).toEqual(["3003"]);
  });

  it("falls back to the most played family when none reaches 5%", () => {
    const rare = parseBuilds({ ...body, families: [body.families[2]] }) as OverlayBuilds;
    expect(buildItemSets(rare, "en-US").map((set) => set.title)).toEqual([`${ITEM_SET_PREFIX}: Hybrid`]);
  });

  it("caps Later at 6 items, blocks at 12 items, counts at 9, and titles at 120 chars", () => {
    const ids = ["3001", "3002", "3003", "3004", "3005", "3006", "3007", "3009"];
    const many = parseBuilds({
      families: [{ ...body.families[1], cores: [{ ...body.families[1].cores[1], later: ids.map((id) => row(id, 55, 5)) }] }],
      items: Object.fromEntries(ids.map((id) => [id, { names: names(id), cost: 3000, ids: [Number(id), 220000 + Number(id)] }])),
    }) as OverlayBuilds;
    const blocks = buildItemSets(many, "en-US")[0].blocks;
    expect(Math.max(...blocks.map((block) => block.items.length))).toBeLessThanOrEqual(12);
    expect(blocks.at(-1)!.items.map((item) => item.id)).toEqual(ids.slice(0, 6));

    const longNameSets = buildItemSets(builds, "en", [{ slug: "bruiser-alt", name: "X".repeat(200) }], []);
    for (const set of longNameSets) {
      expect([...set.title].length).toBeLessThanOrEqual(120);
      for (const b of set.blocks) expect([...b.type].length).toBeLessThanOrEqual(120);
    }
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
      wr: 50 - index * 0.5,
      pr: 10,
      order: index === 0 ? ["3508", "3031", "3036"] : ["3508", "3161", String(3000 + index)],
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

  it("keeps Core 1 (most built) and Core 2 (highest WR alternate) in one compact set", () => {
    const deep = parseBuilds({ ...body, families: [family("deep", 60, 15)] }) as OverlayBuilds;
    const [set] = buildItemSets(deep, "en-US");
    expect(set.blocks).toHaveLength(2);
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

describe("buildItemSets with key augments and synergy", () => {
  const distinctCoreFamily = {
    ...body.families[1],
    key: "crit",
    pr: 100,
    cores: [{ wr: 54, pr: 50, order: ["3508", "3146", "6696"], mostPlayed: true, boots: [], starters: [], later: [] }],
  };
  const withAugments = parseBuilds({
    ...body,
    fits: {
      bees: [{ item: "6696", wr: 56, lift: 3.1 }],
    },
    augments: {
      bees: { ...body.families[1], key: "crit", pr: 100 }, // same core as Crit style, but has fits synergy
      "tank-engine": { ...body.families[0], pr: 100 }, // same core as Bruiser style, NO synergy -> skipped unpicked
      "divergent-aug": distinctCoreFamily, // distinct core -> kept unpicked
      "not-a-slug!": body.families[0],
    },
  }) as OverlayBuilds;

  it("adds augment synergy block from builds.fits and kit tags, and skips duplicate unpicked augment sets without synergy", () => {
    const sets = buildItemSets(withAugments, "zh-TW", [
      { slug: "bees", name: "小蜜蜂！" },
      { slug: "tank-engine", name: "坦克引擎" },
      { slug: "divergent-aug", name: "分支增幅" },
      { slug: "no-build", name: "無出裝" },
    ]);
    // tank-engine (same core as Bruiser, no synergy) is pruned from unpicked dropdown sets!
    expect(sets.map((set) => set.title)).toEqual([
      `${ITEM_SET_PREFIX}: 暴擊`,
      `${ITEM_SET_PREFIX}: 鬥士`,
      `${ITEM_SET_PREFIX}: 增幅 · 小蜜蜂！`,
      `${ITEM_SET_PREFIX}: 增幅 · 分支增幅`,
    ]);
    expect(sets[2].blocks.at(-1)).toEqual({ type: "增幅搭配裝備", items: [{ id: "6696", count: 1 }] });
  });

  it("keeps taken augments first marked ★ even when they share a core, and attaches synergy of unbuilt taken augments to the top play style", () => {
    const withPool = parseBuilds({
      ...body,
      fits: { "no-build": [{ item: "3146", wr: 55, lift: 2.5 }] },
      pool: [{ item: "6696", slot: 4, vs: 1.5 }],
      augments: { "tank-engine": { ...body.families[0], pr: 100 } },
    }) as OverlayBuilds;

    const sets = buildItemSets(
      withPool,
      "zh-TW",
      [{ slug: "tank-engine", name: "坦克引擎" }],
      [
        { slug: "tank-engine", name: "坦克引擎" },
        { slug: "no-build", name: "無出裝", tags: ["crit"] },
      ],
    );
    expect(sets.map((set) => set.title)).toEqual([
      `${ITEM_SET_PREFIX}: ${TAKEN_MARK} 增幅 · 坦克引擎`,
      `${ITEM_SET_PREFIX}: 暴擊`,
      `${ITEM_SET_PREFIX}: 鬥士`,
    ]);
    // Top style set gets the synergy items from unbuilt taken augment "no-build" (excluding core items)
    expect(sets[1].blocks.at(-1)).toEqual({ type: "增幅搭配裝備", items: [{ id: "3146", count: 1 }] });
    expect(synergyItemsFor(withPool, [{ slug: "no-build", name: "No build", tags: ["crit"] }], new Set())).toEqual(["3146"]);
    expect(hasAugmentSynergy(withPool, [{ slug: "no-build", name: "No build" }])).toBe(true);
    expect(hasAugmentSynergy(withPool, [{ slug: "unknown", name: "Unknown" }])).toBe(false);
  });

  it("writes at most four augment sets, never two with one title, and none for a blank name", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ slug: "divergent-aug", name: `A${i}` }));
    const sets = buildItemSets(withAugments, "en", [
      { slug: "divergent-aug", name: " " },
      { slug: "divergent-aug", name: "Divergent" },
      { slug: "divergent-aug", name: "Divergent" },
      ...many,
    ]);
    expect(sets.map((set) => set.title).slice(2)).toEqual([
      `${ITEM_SET_PREFIX}: Augment · Divergent`,
      `${ITEM_SET_PREFIX}: Augment · A0`,
      `${ITEM_SET_PREFIX}: Augment · A1`,
      `${ITEM_SET_PREFIX}: Augment · A2`,
    ]);
    expect(sets.length).toBeLessThanOrEqual(8);
  });

  it("never asks for more sets than the app writes, keeping the taken ones", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ slug: "divergent-aug", name: `A${i}` }));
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
    families: [
      ...body.families,
      {
        key: "ap",
        wr: 51,
        pr: 20,
        names: names("AP", "法術"),
        cores: [
          {
            wr: 51,
            pr: 20,
            order: ["6653", "2503", "3089"],
            mostPlayed: true,
            boots: [row("3020", 52, 40)],
            starters: [{ items: ["3802"], wr: 52, pr: 50 }],
            later: [row("3157", 54, 15)],
          },
        ],
      },
    ],
    fits: { bees: [{ item: "3116", wr: 56, lift: 4.1 }] },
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

  it("enriches a routed augment set with matching style Start/Boots/Later plus Augment synergy, and excludes unassigned augments", () => {
    const sets = buildItemSets(routed, "zh-TW", [], [
      { slug: "tank-engine", name: "坦克引擎" },
      { slug: "bees", name: "小蜜蜂！" },
    ]);
    expect(sets[0].title).toBe(`${ITEM_SET_PREFIX}: ${TAKEN_MARK} 增幅 · 小蜜蜂！`);
    expect(sets[0].blocks).toEqual([
      { type: "開局 · 52.0% WR", items: [{ id: "3802", count: 1 }] },
      { type: "鞋子", items: [{ id: "3020", count: 1 }] },
      { type: "核心路線 · 法術", items: [{ id: "6653", count: 1 }, { id: "2503", count: 1 }] },
      { type: "後期", items: [{ id: "3157", count: 1 }] },
      { type: "增幅搭配裝備", items: [{ id: "3116", count: 1 }] },
    ]);
    // ARAMKit's build for Tank Engine is not used while the champion has routes.
    expect(sets.filter((set) => set.title.includes("坦克引擎"))).toEqual([]);
  });
});

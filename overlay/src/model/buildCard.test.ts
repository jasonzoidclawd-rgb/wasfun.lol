import { describe, expect, it } from "vitest";
import { parseBuilds, type OverlayBuilds } from "./builds";
import {
  BUILD_CARD_LINGER_MS,
  EARLY_GAME_SECONDS,
  buildCard,
  buildCardMode,
  buildCardShown,
  buildCardVisible,
  lingersAfter,
  buildCardWanted,
  cardItemIds,
  gameIds,
} from "./buildCard";

const names = (en: string, zh?: string) => (zh ? { en, "zh-TW": zh } : { en });
const row = (item: string, wr: number, pr: number) => ({ item, wr, pr });
const builds = parseBuilds({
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
        { wr: 49.6, pr: 10.8, order: ["3508", "3161", "3031"], mostPlayed: false, boots: [], starters: [], later: [] },
        {
          wr: 48.1,
          pr: 40.2,
          order: ["3031", "3508", "3031"],
          mostPlayed: true,
          boots: [row("0", 48, 30), row("3006", 49.1, 55.3)],
          starters: [{ items: ["1038", "2003"], wr: 48.3, pr: 60 }],
          later: [row("3036", 50.1, 30), row("3072", 49.2, 22), row("6333", 48.9, 20), row("3139", 48, 10)],
        },
      ],
    },
  ],
  items: {
    "3031": { names: names("Infinity Edge", "無盡之刃"), cost: 3450, ids: [3031, 223031] },
    "3508": { names: names("Essence Reaver", "精華掠奪者"), cost: 2900, ids: [3508, 223508] },
    "3161": { names: names("Spear of Shojin"), cost: 3100, ids: [3161] },
    "3006": { names: names("Berserker's Greaves", "狂戰士脛甲"), cost: 1100, ids: [3006, 223006] },
    "1038": { names: names("B. F. Sword"), cost: 1300, ids: [1038] },
    "2003": { names: names("Health Potion", "生命藥水"), cost: 50, ids: [2003] },
    "3036": { names: names("Lord Dominik's Regards"), cost: 3000, ids: [3036] },
    "3072": { names: names("Bloodthirster"), cost: 3400, ids: [3072] },
    "6333": { names: names("Death's Dance"), cost: 3300, ids: [6333] },
    "3139": { names: names("Mercurial Scimitar"), cost: 3300, ids: [3139] },
    "3078": { names: names("Trinity Force"), cost: 3333, ids: [3078] },
  },
}) as OverlayBuilds;

const live = (ids: number[], gold: number) => ({ items: ids.map((id, slot) => ({ id, count: 1, slot })), gold });

describe("buildCard", () => {
  it("shows the most played family's most played core, named in the player's language", () => {
    const card = buildCard(builds, "zh-TW", null, null);
    expect(card).not.toBeNull();
    expect(card!.family).toBe("暴擊");
    expect(card!.wr).toBe(48.1);
    expect(card!.share).toBe(77);
    expect(card!.mostPlayed).toBe(true);
    expect(card!.core.map((item) => item.name)).toEqual(["無盡之刃", "精華掠奪者", "無盡之刃"]);
    expect(card!.start.map((item) => item.name)).toEqual(["B. F. Sword", "生命藥水"]);
    expect(card!.boots?.name).toBe("狂戰士脛甲");
    expect(card!.later.map((item) => item.id)).toEqual(["3036", "3072", "6333"]);
    expect(card!.core[0].cost).toBe(3450);
    expect(card!.startWr).toBe(48.3);
    // The family's other core, listed under the one shown in buy order.
    expect(card!.cores).toHaveLength(1);
    expect(card!.cores[0]).toMatchObject({ wr: 49.6, share: 10.8, mostPlayed: false });
    expect(card!.cores[0].items.map((item) => item.name)).toEqual(["精華掠奪者", "Spear of Shojin", "無盡之刃"]);
  });

  it("marks nothing held and names no next item before the game", () => {
    const card = buildCard(builds, "en", null, null)!;
    expect(card.core.every((item) => !item.held)).toBe(true);
    expect(card.next).toBeNull();
    expect(card.heldCore).toBe(0);
  });

  it("matches held items under the game's ids, Mayhem copies included, and points at the next core item", () => {
    const card = buildCard(builds, "en", live([223031, 2003], 1200).items, 1200)!;
    expect(card.core.map((item) => item.held)).toEqual([true, false, false]);
    expect(card.heldCore).toBe(1);
    expect(card.next).toMatchObject({ id: "3508", name: "Essence Reaver", cost: 2900, affordable: false, short: 1700 });
    // The potion counts as a starter held, not a core item.
    expect(card.start.map((item) => item.held)).toEqual([false, true]);
  });

  it("counts a repeated core item once per copy held", () => {
    const one = buildCard(builds, "en", live([3031, 3508], 5000).items, 5000)!;
    expect(one.core.map((item) => item.held)).toEqual([true, true, false]);
    expect(one.next).toMatchObject({ id: "3031", affordable: true, short: 0 });
    const two = buildCard(builds, "en", live([3031, 3508, 223031], 100).items, 100)!;
    expect(two.core.every((item) => item.held)).toBe(true);
    // Core done: the next item comes from the later list.
    expect(two.next).toMatchObject({ id: "3036", short: 2900 });
  });

  it("leaves affordability unknown without a price or gold", () => {
    const noGold = buildCard(builds, "en", live([], Number.NaN).items, Number.NaN)!;
    expect(noGold.next).toMatchObject({ id: "3031", affordable: null, short: null });
  });

  it("is null without builds", () => {
    expect(buildCard(null, "en", null, null)).toBeNull();
  });

  it("lists every item once for icon fetching and falls back to the feed id for an unlisted item", () => {
    const card = buildCard(builds, "en", null, null)!;
    expect(cardItemIds(card)).toEqual(["1038", "2003", "3006", "3031", "3508", "3036", "3072", "6333", "3161"]);
    expect(gameIds(builds, "3031")).toEqual([3031, 223031]);
    expect(gameIds(builds, "9999")).toEqual([9999]);
  });

  it("matches evolved Tear ids (3121 -> 3119) defensively even if ids lacks them", () => {
    const tearBuilds = parseBuilds({
      families: [
        {
          key: "tank",
          wr: 52,
          pr: 80,
          names: names("Tank"),
          cores: [{ wr: 52, pr: 80, order: ["3119", "3065", "3075"], mostPlayed: true, boots: [], starters: [], later: [] }],
        },
      ],
      items: {
        "3119": { names: names("Winter's Approach"), cost: 2400, ids: [3119] },
        "3065": { names: names("Spirit Visage"), cost: 2900, ids: [3065] },
        "3075": { names: names("Thornmail"), cost: 2700, ids: [3075] },
      },
    }) as OverlayBuilds;
    const card = buildCard(tearBuilds, "en", live([3121], 3000).items, 3000)!;
    expect(card.core[0].held).toBe(true);
    expect(card.heldCore).toBe(1);
    expect(card.next?.id).toBe("3065");
  });

  it("pivots to a taken augment's route or augment build and surfaces synergy items", () => {
    const withAugment = parseBuilds({
      families: [
        ...builds.families,
        {
          key: "ap",
          wr: 51,
          pr: 15,
          names: names("AP", "法術"),
          cores: [
            {
              wr: 51,
              pr: 15,
              order: ["6653", "2503", "3089"],
              mostPlayed: true,
              boots: [row("3020", 52, 40)],
              starters: [{ items: ["2003"], wr: 50, pr: 30 }],
              later: [row("3157", 54, 10)],
            },
          ],
        },
      ],
      fits: {
        bees: [{ item: "3116", wr: 56, lift: 3.8 }],
      },
      augments: {
        bees: {
          key: "ap",
          wr: 55,
          pr: 100,
          names: names("AP", "法術"),
          cores: [
            {
              wr: 55,
              pr: 100,
              order: ["6653", "2503", "3089"],
              mostPlayed: true,
              boots: [row("3020", 52, 40)],
              starters: [],
              later: [row("3157", 54, 10)],
            },
          ],
        },
      },
      routes: {
        patch: "26.23",
        list: [
          { id: 1, key: "crit", names: names("Crit", "暴擊"), pr: 70, core: ["3031", "3508", "3036"] },
          { id: 2, key: "ap", names: names("AP", "法術"), pr: 30, core: ["6653", "2503"] },
        ],
        augments: { bees: { route: 2, pr: 80 } },
      },
      items: {
        ...builds.items,
        "6653": { names: names("Liandry's Torment", "黎安卓的折磨"), cost: 3000, ids: [6653] },
        "2503": { names: names("Blackfire Torch", "黑焰火炬"), cost: 2800, ids: [2503] },
        "3089": { names: names("Rabadon's Deathcap"), cost: 3600, ids: [3089] },
        "3020": { names: names("Sorcerer's Shoes"), cost: 1100, ids: [3020] },
        "3157": { names: names("Zhonya's Hourglass", "中婭沙漏"), cost: 3250, ids: [3157] },
        "3116": { names: names("Rylai's Crystal Scepter", "瑞萊的冰晶節杖"), cost: 2600, ids: [3116] },
      },
    }) as OverlayBuilds;

    const routedCard = buildCard(withAugment, "zh-TW", live([3116], 1000).items, 1000, {
      taken: [{ slug: "bees", name: "小蜜蜂！" }],
    })!;
    expect(routedCard.family).toBe("法術");
    expect(routedCard.augment).toBe("小蜜蜂！");
    expect(routedCard.ordered).toBe(false);
    expect(routedCard.core.map((c) => c.id)).toEqual(["6653", "2503"]);
    expect(routedCard.boots?.id).toBe("3020");
    expect(routedCard.synergy?.map((s) => ({ id: s.id, held: s.held }))).toEqual([{ id: "3116", held: true }]);
    expect(cardItemIds(routedCard)).toContain("3116");
  });
});

describe("buildCardWanted / buildCardVisible", () => {
  it("wants the card at the start of the game and while dead", () => {
    expect(buildCardWanted(null)).toBe(false);
    expect(buildCardWanted({ game_time: 10, is_dead: false })).toBe(true);
    expect(buildCardWanted({ game_time: EARLY_GAME_SECONDS, is_dead: false })).toBe(false);
    expect(buildCardWanted({ game_time: 900, is_dead: true })).toBe(true);
  });

  it("keeps the card up for the linger after it was last wanted", () => {
    expect(buildCardVisible(true, 0, 1000)).toBe(true);
    expect(buildCardVisible(false, 0, 1000)).toBe(false);
    expect(buildCardVisible(false, 1000, 1000 + BUILD_CARD_LINGER_MS - 1)).toBe(true);
    expect(buildCardVisible(false, 1000, 1000 + BUILD_CARD_LINGER_MS)).toBe(false);
  });
});

describe("buildCardMode / buildCardShown", () => {
  it("reads the app's words and treats anything else as auto", () => {
    expect(buildCardMode("always")).toBe("always");
    expect(buildCardMode("hidden")).toBe("hidden");
    expect(buildCardMode("auto")).toBe("auto");
    for (const word of [undefined, null, "", "Always", 3]) expect(buildCardMode(word)).toBe("auto");
  });

  it("auto shows at the shop moments, and not when the build is in the game's shop", () => {
    expect(buildCardShown("auto", true, false)).toBe(true);
    expect(buildCardShown("auto", true, true)).toBe(false);
    expect(buildCardShown("auto", false, false)).toBe(false);
  });

  it("always stays up at any time, even with the build in the shop", () => {
    for (const atShop of [true, false]) for (const inShop of [true, false]) expect(buildCardShown("always", atShop, inShop)).toBe(true);
  });

  it("hidden never shows", () => {
    for (const atShop of [true, false]) for (const inShop of [true, false]) expect(buildCardShown("hidden", atShop, inShop)).toBe(false);
  });
});

describe("lingersAfter", () => {
  it("lingers only when a wanted card stops being wanted", () => {
    expect(lingersAfter(true, false)).toBe(true);
    expect(lingersAfter(false, true)).toBe(false);
    expect(lingersAfter(false, false)).toBe(false);
    expect(lingersAfter(true, true)).toBe(false);
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  computeChampionRates,
  createChampionRatesDeps,
  liveAugments,
  handleChampionRates,
  RATES_LIMIT,
  type CatalogRow,
  type ChampionRatesDeps,
  type ChampionRatesFeed,
} from "../api/champion-rates";
import { computeOverlayBuilds, OVERLAY_LOCALES, type OverlayBuildLabels } from "../api/overlay-builds";
import type { ItemsFile } from "../items/catalog";
import { resetRateLimits } from "../api/rate-limit";
import { loadBuildFeed } from "../data/build-feed";

const feed: ChampionRatesFeed = {
  patch: "26.20",
  dataDate: "2026-10-17",
  provenance: { provider: "aramkit" },
  semantics: { "augments[].winRate": { status: "champion-specific" } },
  champions: {
    garen: {
      winRate: 52.34,
      augments: [
        {
          augmentId: "ARAM_TankEngine",
          winRate: 55.432,
          appearanceRate: 12.06,
          games: 9000,
          sourceTier: 2,
          stages: {
            "1": { winRate: 58.46, pickRate: 6.04, games: 3000 },
            "2": { winRate: 50, pickRate: 3.1, games: 399 },
            "4": { winRate: 52.04, pickRate: 1.96, games: 500 },
            "5": { winRate: 60, pickRate: 2, games: 900 },
          },
        },
        { augmentId: "ARAM_Deft", winRate: 47.05, appearanceRate: null, games: 400, sourceTier: 9 },
        { augmentId: "ARAM_Thin", winRate: 70, appearanceRate: 0.2, games: 399, sourceTier: 1 },
        { augmentId: "ARAM_Rare", winRate: 40, appearanceRate: 0.1, games: 120, sourceTier: 5 },
        { augmentId: "ARAM_NotInCatalog", winRate: 52, appearanceRate: 3, games: 5000 },
      ],
      augmentPairs: [
        { augments: ["ARAM_TankEngine", "ARAM_Rare"], games: 1000, pickRate: 0.5, winRate: 55 },
        { augments: ["ARAM_TankEngine", "ARAM_Deft"], games: 3000, pickRate: 1.5, winRate: 60.04 },
        { augments: ["ARAM_Deft", "ARAM_NotInCatalog"], games: 500, pickRate: 0.3, winRate: 50 },
        { augments: ["ARAM_TankEngine", "ARAM_Thin"], games: 300, pickRate: 0.2, winRate: 70 },
      ],
    },
  },
};
const route = (order: string[], games: number, winRate: number) => ({
  order,
  games,
  share: 60,
  winRate,
  starters: [
    { items: ["1055"], games: 3000, share: 50, winRate: 51 },
    { items: ["1036", "1036"], games: 300, share: 5, winRate: 70 },
  ],
  boots: [
    { item: "3047", games: 2000, share: 40, winRate: 50.04 },
    { item: "0", games: 1500, share: 30, winRate: 53.26 },
  ],
  later: [
    { item: "3300", games: 900, share: 20, winRate: 55.04 },
    { item: "3065", games: 120, share: 3, winRate: 70 },
  ],
});
feed.champions.garen.builds = {
  variant: "filtered",
  games: 20000,
  families: [
    {
      key: "bruiser",
      games: 18000,
      pickRate: 90,
      winRate: 51,
      cores: [
        { items: ["3078", "3053", "3065"], games: 9000, share: 50, winRate: 50.5, routes: [route(["3078", "3053", "3065"], 5400, 50.6)] },
        { items: ["6631", "3053", "3065"], games: 2000, share: 11, winRate: 53.27, routes: [route(["6631", "3065", "3053"], 1200, 53)] },
        { items: ["3071", "3053", "3065"], games: 300, share: 2, winRate: 60, routes: [route(["3071", "3053", "3065"], 200, 60)] },
      ],
    },
    { key: "tank", games: 350, pickRate: 1.8, winRate: 49, cores: [] },
  ],
  itemFits: {
    ARAM_Fit: [
      { item: "3053", games: 900, share: 10, winRate: 55.04, lift: 3.26 },
      { item: "1055", games: 100, share: 1, winRate: 70, lift: 9 },
    ],
    ARAM_Thin: [{ item: "3078", games: 50, share: 1, winRate: 60, lift: 2 }],
  },
  augmentBuilds: {
    ARAM_TankEngine: {
      games: 5000,
      families: [
        // Most played, but no core with 400 games: the next family is the build shown.
        { key: "tank", games: 3000, pickRate: 60, winRate: 52, cores: [{ items: ["3065", "3053", "3078"], games: 300, share: 10, winRate: 60, routes: [route(["3065", "3053", "3078"], 300, 60)] }] },
        {
          key: "bruiser",
          games: 2000,
          pickRate: 40,
          winRate: 55,
          cores: [
            { items: ["3078", "3053", "3065"], games: 1500, share: 75, winRate: 55.04, routes: [route(["3078", "3065", "3053"], 1500, 55)] },
            { items: ["6631", "3053", "3065"], games: 500, share: 25, winRate: 56, routes: [route(["6631", "3053", "3065"], 500, 56)] },
          ],
        },
      ],
    },
    ARAM_NotInCatalog: {
      games: 5000,
      families: [{ key: "bruiser", games: 5000, pickRate: 100, winRate: 50, cores: [{ items: ["3078", "3053", "3065"], games: 5000, share: 100, winRate: 50, routes: [route(["3078", "3053", "3065"], 5000, 50)] }] }],
    },
  },
  slots: {
    "1": [{ item: "1055", games: 9000, pickRate: 60, winRate: 50 }],
    "2": [
      { item: "3078", games: 6000, pickRate: 60, winRate: 51 },
      { item: "3053", games: 4000, pickRate: 40, winRate: 49 },
      { item: "3071", games: 100, pickRate: 1, winRate: 70 },
    ],
    "3": [
      { item: "3053", games: 5000, pickRate: 50, winRate: 56 },
      { item: "3065", games: 5000, pickRate: 50, winRate: 54 },
    ],
  },
};
const item = (id: number, name: string, zh: string, cost?: number, categories?: string[]) => ({
  id,
  name,
  name_zh_TW: zh,
  icon: `https://cdn.example/${id}.png`,
  cost,
  categories,
});
const itemsFile = {
  items: [
    item(3078, "Trinity Force", "三相之力", 3333, ["Damage", "Mana", "AttackSpeed"]),
    item(223078, "Trinity Force", "三相之力", 3333),
    item(3300, "Death's Dance", "死亡之舞", 3300),
    item(3053, "Sterak's Gage", "史特拉克的挑戰護手"),
    item(3065, "Spirit Visage", "振奮盔甲"),
    item(6631, "Stridebreaker", "破步者"),
    item(1055, "Doran's Blade", "多蘭之劍"),
    item(3047, "Plated Steelcaps", "鋼鐵護脛"),
  ],
  mayhemExclusive: [],
} as unknown as ItemsFile;
const labels = Object.fromEntries(
  OVERLAY_LOCALES.map((l) => [l, { noBoots: l === "zh-TW" ? "不出鞋" : "No boots", family: { bruiser: l === "zh-TW" ? "戰士" : "Bruiser" } }]),
) as unknown as OverlayBuildLabels;
const live = { availability: { status: "confirmed_live" } };
const catalog: CatalogRow[] = [
  { slug: "tank-engine", augmentId: "ARAM_TankEngine", rarity: "gold", name: "Tank Engine", name_zh_TW: "坦克引擎", name_zh_CN: "坦克引擎", ...live },
  { slug: "deft", augmentId: "ARAM_Deft", rarity: "silver", name: "Deft", ...live },
  { slug: "thin", augmentId: "ARAM_Thin", rarity: "prismatic", name: "Thin", availability: { status: "removed" } },
  { slug: "heavy-crown", rarity: "gold", name: "Heavy Crown", name_zh_TW: "沉重王冠", ...live },
  { slug: "rare", augmentId: "ARAM_Rare", rarity: "silver", name: "Rare", ...live },
];

const deps = (overrides: Partial<ChampionRatesDeps> = {}): ChampionRatesDeps => ({
  statsEnabled: () => true,
  feed: () => feed,
  catalog: () => catalog,
  buildNames: () => ({ items: itemsFile, labels }),
  gamePatch: () => "26.21",
  ...overrides,
});
const get = (query: string, address = "203.0.113.7") =>
  new Request(`https://wasfun.lol/api/overlay/champion-rates${query}`, {
    headers: { "x-forwarded-for": `${address}, 10.0.0.1` },
  });

beforeEach(() => resetRateLimits());

describe("computeChampionRates", () => {
  test("keeps rows with enough games, by augment slug, to one decimal", () => {
    expect(computeChampionRates(feed, catalog, "garen")).toEqual({
      provider: "aramkit",
      patch: "26.20",
      dataDate: "2026-10-17",
      champion: "garen",
      championWr: 52.3,
      // Every row at any games, the catalog's or not: the champion's own average.
      baselines: { all: 54.3, "1": 58.5, "2": 50, "4": 52 },
      augments: {
        "tank-engine": {
          wr: 55.4,
          pr: 12.1,
          rarity: "gold",
          tier: 2,
          picks: { "1": 58.5, "4": 52 },
          prPicks: { "1": 6, "4": 2 },
          conf: "solid",
          pickConf: { "1": "solid", "4": "thin" },
        },
        deft: { wr: 47.1, pr: null, rarity: "silver", tier: null, picks: {}, prPicks: {}, conf: "thin", pickConf: {} },
      },
      // Tiers at any games, live augments only: the reroll pool.
      pool: { "tank-engine": 2, rare: 5 },
      live: [
        { slug: "tank-engine", rarity: "gold", names: ["Tank Engine", "坦克引擎"] },
        { slug: "deft", rarity: "silver", names: ["Deft"] },
        { slug: "heavy-crown", rarity: "gold", names: ["Heavy Crown", "沉重王冠"] },
        { slug: "rare", rarity: "silver", names: ["Rare"] },
      ],
      // Pairs with enough games and both augments in the catalog, best first; `vs` is the
      // win rate minus the games-weighted win rate of every listed pair (58.6), as the
      // champion page shows it, never the champion's own win rate.
      pairs: [
        { augments: ["tank-engine", "deft"], wr: 60, vs: 1.5, conf: "solid", mostPlayed: true },
        { augments: ["tank-engine", "rare"], wr: 55, vs: -3.6, conf: "thin", mostPlayed: false },
      ],
      changeSince: null,
    });
  });

  test("serves no pairs when the champion has none", () => {
    const bare = { ...feed, champions: { garen: { ...feed.champions.garen, augmentPairs: undefined } } };
    expect(computeChampionRates(bare, catalog, "garen")?.pairs).toEqual([]);
  });

  test("lists each live augment's names in all 13 languages, once", () => {
    const names = {
      name: "Jeweled Gauntlet",
      name_zh_TW: "寶石手套",
      name_zh_CN: "珠光护手",
      name_ja: "ジュエル ガントレット",
      name_ko: "보석 건틀릿",
      name_es: "Guantelete Deslumbrante",
      name_pt_BR: "Manopla Adornada",
      name_de: "Juwelenbesetzter Handschuh",
      name_fr: "Gantelet précieux",
      name_ru: "Драгоценная перчатка",
      name_vi: "Găng Bảo Thạch",
      name_tr: "Mücevherli Eldiven",
      name_pl: "Brylantowa Rękawica",
    };
    const [augment] = liveAugments([
      { slug: "jeweled-gauntlet", rarity: "prismatic", ...names, ...live },
    ]);
    expect(augment.names).toEqual(Object.values(names));
    // A name the same in two languages is listed once.
    const [same] = liveAugments([
      { slug: "stats", rarity: "gold", name: "Stats", name_de: "Stats", name_fr: "Stats", name_es: "Estadísticas", ...live },
    ]);
    expect(same.names).toEqual(["Stats", "Estadísticas"]);
  });

  test("gives each row the move of its win rate and pick rate since the previous release, when measured", () => {
    const rates = computeChampionRates(feed, catalog, "garen", undefined, {
      since: "2026-10-15",
      byAugmentId: {
        ARAM_TankEngine: { wr: -1.3, pr: 0.25 },
        ARAM_Deft: { wr: 0.2 },
        ARAM_Rare: { wr: 2.2 },
        ARAM_NotInCatalog: { wr: 0.9 },
      },
    });
    expect(rates?.changeSince).toBe("2026-10-15");
    expect(rates?.augments["tank-engine"].wrChange).toBe(-1.3);
    expect(rates?.augments["tank-engine"].prChange).toBe(0.25);
    // A win-rate move alone: no pick-rate move is sent.
    expect(rates?.augments.deft.wrChange).toBe(0.2);
    expect(rates?.augments.deft).not.toHaveProperty("prChange");
    // A row under the games floor is not served at all.
    expect(rates?.augments.rare).toBeUndefined();
    // No change recorded for a row: the key is absent, not zero.
    const none = computeChampionRates(feed, catalog, "garen", undefined, { since: "2026-10-15", byAugmentId: {} });
    expect(none?.augments["tank-engine"]).not.toHaveProperty("wrChange");
    expect(none?.augments["tank-engine"]).not.toHaveProperty("prChange");
  });

  test("gives the pick rate at a pick under the same games floor as its win rate", () => {
    const rates = computeChampionRates(feed, catalog, "garen");
    // Pick 2 has 399 games, pick 5 is not a pick the overlay shows.
    expect(rates?.augments["tank-engine"].prPicks).toEqual({ "1": 6, "4": 2 });
    expect(Object.keys(rates!.augments["tank-engine"].prPicks)).toEqual(Object.keys(rates!.augments["tank-engine"].picks));
  });

  test("gives nothing when the rates are copies of the global rate", () => {
    const global = { ...feed, semantics: { "augments[].winRate": { status: "global-copy" } } };
    expect(computeChampionRates(global, catalog, "garen")).toBeNull();
    expect(computeChampionRates(feed, catalog, "teemo")).toBeNull();
  });

  test("serves every champion of the current feed", () => {
    const root = process.cwd();
    const live = JSON.parse(readFileSync(path.join(root, "data", "internal", "champion-build-feed.json"), "utf-8"));
    const augments = JSON.parse(readFileSync(path.join(root, "public", "data", "augments.json"), "utf-8")).augments;
    for (const champion of Object.keys(live.champions)) {
      const rates = computeChampionRates(live, augments, champion);
      expect(rates?.champion).toBe(champion);
      for (const rate of Object.values(rates?.augments ?? {})) {
        expect(rate.wr).toBeGreaterThan(0);
        expect(rate.wr).toBeLessThan(100);
        expect(rate.tier === null || (rate.tier >= 1 && rate.tier <= 5)).toBe(true);
        expect(Object.keys(rate.pickConf)).toEqual(Object.keys(rate.picks));
      }
      for (const pair of rates?.pairs ?? []) {
        expect(pair.wr).toBeGreaterThan(0);
        expect(pair.wr).toBeLessThan(100);
        expect(pair.augments[0]).not.toBe(pair.augments[1]);
      }
      // The champion's own average sits near its win rate (rows weight each game's four picks alike).
      expect(Math.abs(rates!.baselines.all - rates!.championWr!), champion).toBeLessThan(3);
      expect(rates?.live.length).toBeGreaterThan(150);
    }
  });
});

describe("computeOverlayBuilds", () => {
  const builds = computeOverlayBuilds(feed.champions.garen.builds, itemsFile, labels, 400)!;

  test("ranks cores by win rate among rows with enough games, in buy order, most played marked", () => {
    expect(builds.families.map((f) => f.key)).toEqual(["bruiser"]);
    const [family] = builds.families;
    expect(family.names["zh-TW"]).toBe("戰士");
    expect(family.cores.map((c) => c.order)).toEqual([
      ["6631", "3065", "3053"],
      ["3078", "3053", "3065"],
    ]);
    expect(family.cores.map((c) => c.mostPlayed)).toEqual([false, true]);
    expect(family.cores[0]).toMatchObject({ wr: 53.3, pr: 11 });
  });

  test("keeps boots (no boots included) and starters with enough games, best first", () => {
    const [core] = builds.families[0].cores;
    expect(core.boots).toEqual([
      { item: "0", wr: 53.3, pr: 30 },
      { item: "3047", wr: 50, pr: 40 },
    ]);
    expect(core.starters).toEqual([{ items: ["1055"], wr: 51, pr: 50 }]);
  });

  test("keeps items bought after the core with enough games, with cost and every id the game reports", () => {
    const [core] = builds.families[0].cores;
    expect(core.later.map((l) => l.item)).toEqual(["3300"]);
    expect(builds.items["3300"]).toMatchObject({ cost: 3300, ids: [3300] });
    expect(builds.items["0"]).toMatchObject({ cost: null, ids: [] });
  });

  test("names every item in the overlay's languages", () => {
    expect(builds.items["3078"]).toEqual({
      names: { en: "Trinity Force", "zh-TW": "三相之力", "zh-CN": "Trinity Force", ja: "Trinity Force", ko: "Trinity Force" },
      icon: "https://cdn.example/3078.png",
      cost: 3333,
      ids: [3078, 223078],
      stats: ["Damage", "Mana", "AttackSpeed"],
    });
    expect(builds.items["0"].names["zh-TW"]).toBe("不出鞋");
    expect(builds.items["3071"]).toBeUndefined();
  });

  test("lists the items that fit each augment, keyed by slug when known, enough games only, one decimal", () => {
    expect(builds.fits).toEqual({ ARAM_Fit: [{ item: "3053", wr: 55, lift: 3.3 }] });
    const withFit = {
      ...feed.champions.garen.builds!,
      itemFits: { ARAM_TankEngine: [{ item: "3053", games: 900, share: 10, winRate: 55.04, lift: 3.26 }] },
    };
    const slugOf = (augmentId: string) => catalog.find((row) => row.augmentId === augmentId)?.slug;
    const bySlug = computeOverlayBuilds(withFit, itemsFile, labels, 400, slugOf)!;
    expect(bySlug.fits).toEqual({ "tank-engine": [{ item: "3053", wr: 55, lift: 3.3 }] });
  });

  test("normalizes evolved Tear items (3121 -> 3119) for the shop and keeps evolved ids for inventory matching, with up to 6 later items", () => {
    const winterItems = {
      ...itemsFile,
      items: [
        ...itemsFile.items,
        item(3119, "Winter's Approach", "凜冬將至", 2400, ["Health", "Mana"]),
        item(3075, "Thornmail", "荊棘之甲"),
        item(3083, "Warmog's Armor", "好戰者鎧甲"),
        item(3742, "Dead Man's Plate", "死者肩甲"),
        item(4401, "Force of Nature", "自然之力"),
        item(2502, "Unending Despair", "無盡絕望"),
      ],
    } as unknown as ItemsFile;
    const feedWithTear = {
      families: [
        {
          key: "bruiser",
          games: 10000,
          pickRate: 100,
          winRate: 52,
          cores: [
            {
              items: ["3078", "3121", "3065"],
              games: 5000,
              share: 50,
              winRate: 52,
              routes: [
                {
                  order: ["3078", "3121", "3065"],
                  games: 5000,
                  share: 100,
                  winRate: 52,
                  starters: [],
                  boots: [],
                  later: [
                    { item: "3121", games: 1000, share: 20, winRate: 56 },
                    { item: "3119", games: 900, share: 18, winRate: 55 },
                    { item: "3075", games: 800, share: 16, winRate: 54 },
                    { item: "3083", games: 700, share: 14, winRate: 53 },
                    { item: "3742", games: 600, share: 12, winRate: 52.5 },
                    { item: "4401", games: 500, share: 10, winRate: 52 },
                    { item: "2502", games: 450, share: 9, winRate: 51 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const out = computeOverlayBuilds(feedWithTear, winterItems, labels, 400)!;
    const [core] = out.families[0].cores;
    expect(core.order).toEqual(["3078", "3119", "3065"]);
    // 3121 and 3119 collapse to one 3119 row, leaving room for 6 unique buyable later items.
    expect(core.later.map((row) => row.item)).toEqual(["3119", "3075", "3083", "3742", "4401", "2502"]);
    expect(out.items["3121"]).toBeUndefined();
    expect(out.items["3119"].ids).toContain(3121);
    expect(out.items["3119"].ids).toContain(3119);
  });

  test("pools the items bought in slots 2-6, each where most players buy it, best against its slot first", () => {
    // 3053: slot 3 (5,000 games) beats slot 2 (4,000); 3071 is under 400 games; slot 1 is starters.
    expect(builds.pool).toEqual([
      { item: "3053", slot: 3, vs: 1 },
      { item: "3078", slot: 2, vs: 0.6 },
      { item: "3065", slot: 3, vs: -1 },
    ]);
  });

  test("gives each augment the catalog knows the most played build of the games that held it", () => {
    const slugOf = (augmentId: string) => catalog.find((row) => row.augmentId === augmentId)?.slug;
    const withAugments = computeOverlayBuilds(feed.champions.garen.builds, itemsFile, labels, 400, slugOf)!;
    expect(Object.keys(withAugments.augments)).toEqual(["tank-engine"]);
    const family = withAugments.augments["tank-engine"];
    expect(family.key).toBe("bruiser");
    expect(family.names["zh-TW"]).toBe("戰士");
    expect(family.cores.map((c) => c.order)).toEqual([
      ["6631", "3053", "3065"],
      ["3078", "3065", "3053"],
    ]);
    expect(family.cores.map((c) => c.mostPlayed)).toEqual([false, true]);
    expect(family.cores[1]).toMatchObject({ wr: 55, pr: 75 });
    // Without a way to name augments, none are sent.
    expect(builds.augments).toEqual({});
  });

  test("gives nothing without builds", () => {
    expect(computeOverlayBuilds(undefined, itemsFile, labels, 400)).toBeNull();
    expect(computeOverlayBuilds({ families: [] }, itemsFile, labels, 400)).toBeNull();
  });

  test("builds every champion of the current feed, every item named", () => {
    const root = process.cwd();
    const live = JSON.parse(readFileSync(path.join(root, "data", "internal", "champion-build-feed.json"), "utf-8"));
    const items = JSON.parse(readFileSync(path.join(root, "public", "data", "items.json"), "utf-8")) as ItemsFile;
    for (const [champion, row] of Object.entries(live.champions as Record<string, { builds?: never }>)) {
      if (!row.builds) continue;
      const b = computeOverlayBuilds(row.builds, items, labels, 400);
      expect(b?.families.length, champion).toBeGreaterThan(0);
      for (const f of b!.families) {
        expect(f.cores.filter((c) => c.mostPlayed).length, champion).toBeLessThanOrEqual(1);
        for (const c of f.cores) {
          expect(c.order.length, champion).toBe(3);
          for (const id of [...c.order, ...c.boots.map((x) => x.item), ...c.starters.flatMap((s) => s.items)]) {
            expect(b!.items[id]?.names.en, `${champion} ${id}`).toBeTruthy();
          }
        }
      }
    }
  });
});

describe("handleChampionRates", () => {
  test("sends the offer-odds inputs only while the owner test switch is on", async () => {
    const offer = { patch: "26.23", rarityChain: { first: { gold: 1 }, next: {} }, cards: { deft: { rarity: "silver" as const, weight: 1.2 } } };
    const off = await handleChampionRates(get("?champion=garen"), deps({ offer: () => offer })).json();
    expect("offer" in off).toBe(false);
    resetRateLimits();
    const on = await handleChampionRates(get("?champion=garen"), deps({ offer: () => offer, offerOddsOn: () => true })).json();
    // the owner's block also carries every row's games for the expected-win-rate verdict (rerollEv.ts)
    expect(on.offer).toEqual({
      ...offer,
      values: {
        champion: null,
        cards: {
          "tank-engine": { wr: 55.432, games: 9000, picks: { "1": [58.46, 3000], "2": [50, 399], "4": [52.04, 500] } },
          deft: { wr: 47.05, games: 400 },
          thin: { wr: 70, games: 399 },
          rare: { wr: 40, games: 120 },
        },
        pairs: [
          { augments: ["tank-engine", "rare"], wr: 55, games: 1000 },
          { augments: ["tank-engine", "deft"], wr: 60.04, games: 3000 },
          { augments: ["tank-engine", "thin"], wr: 70, games: 300 },
        ],
      },
    });
    resetRateLimits();
    const none = await handleChampionRates(get("?champion=garen"), deps({ offer: () => null, offerOddsOn: () => true })).json();
    expect("offer" in none).toBe(false);
  });

  test("the switch reads WASFUN_OFFER_ODDS_OVERLAY and the real model has the champion's cards", () => {
    vi.stubEnv("WASFUN_OFFER_ODDS_OVERLAY", "");
    const real = createChampionRatesDeps();
    expect(real.offerOddsOn?.()).toBe(false);
    vi.stubEnv("WASFUN_OFFER_ODDS_OVERLAY", "1");
    expect(real.offerOddsOn?.()).toBe(true);
    vi.unstubAllEnvs();
    const yasuo = real.offer?.("yasuo");
    expect(yasuo?.patch).toMatch(/^\d+\.\d+$/);
    expect(Object.keys(yasuo?.cards ?? {}).length).toBeGreaterThan(50);
    expect(Object.values(yasuo?.cards ?? {}).every((card) => card.weight > 0)).toBe(true);
    expect(real.offer?.("not-a-champion")).toBeNull();
  });

  test("returns the champion's rates, cached only by the caller", async () => {
    const response = handleChampionRates(get("?champion=garen"), deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, max-age=600");
    const body = await response.json();
    expect(body.augments.deft).toEqual({
      wr: 47.1,
      pr: null,
      rarity: "silver",
      tier: null,
      picks: {},
      prPicks: {},
      conf: "thin",
      pickConf: {},
    });
    expect(body.changeSince).toBeNull();
    expect(body.builds.families[0].cores[0].order).toEqual(["6631", "3065", "3053"]);
    expect(body.gamePatch).toBe("26.21");
    expect(body.pool).toEqual({ "tank-engine": 2, rare: 5 });
  });

  test("sends the win-rate and pick-rate changes only while the file is for the feed being served", async () => {
    const file = {
      patch: "26.20",
      dataDate: "2026-10-17",
      since: "2026-10-15",
      changes: { garen: { ARAM_TankEngine: { wr: -1.3, pr: 0.25 } } },
    };
    const body = await handleChampionRates(get("?champion=garen"), deps({ changes: () => file })).json();
    expect(body.changeSince).toBe("2026-10-15");
    expect(body.augments["tank-engine"].wrChange).toBe(-1.3);
    expect(body.augments["tank-engine"].prChange).toBe(0.25);
    expect(body.augments.deft).not.toHaveProperty("wrChange");
    // A file made from another release (the feed moved on since the build) says nothing.
    resetRateLimits();
    const stale = await handleChampionRates(
      get("?champion=garen"),
      deps({ changes: () => ({ ...file, dataDate: "2026-10-10" }) }),
    ).json();
    expect(stale.changeSince).toBeNull();
    expect(stale.augments["tank-engine"]).not.toHaveProperty("wrChange");
    expect(stale.augments["tank-engine"]).not.toHaveProperty("prChange");
    // No file at all (a dev checkout, a failed build step): the same answer as before.
    resetRateLimits();
    const none = await handleChampionRates(get("?champion=garen"), deps({ changes: () => null })).json();
    expect(none.changeSince).toBeNull();
  });

  test("marks the release's new augments while the game is on that patch", async () => {
    const additions = () => ({ patch: "26.21", augmentIds: ["ARAM_Deft"] });
    const body = await handleChampionRates(get("?champion=garen"), deps({ additions })).json();
    expect(body.live.filter((a: { newThisPatch?: true }) => a.newThisPatch).map((a: { slug: string }) => a.slug)).toEqual([
      "deft",
    ]);
    resetRateLimits();
    const later = await handleChampionRates(get("?champion=garen"), deps({ additions, gamePatch: () => "26.22" })).json();
    expect(later.live.some((a: { newThisPatch?: true }) => a.newThisPatch)).toBe(false);
  });

  test("answers without builds when the item catalog cannot be read", async () => {
    const response = handleChampionRates(get("?champion=garen"), deps({ buildNames: () => null }));
    expect((await response.json()).builds).toBeNull();
  });

  test("the production feed is the shared cached parse, not a 45 MB re-read per request", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const first = createChampionRatesDeps().feed();
      expect(first).not.toBeNull();
      expect(createChampionRatesDeps().feed()).toBe(first);
      expect(loadBuildFeed()).toBe(first);
    } finally {
      vi.unstubAllEnvs();
    }
  }, 60000);

  test("the kill switch removes the rates", async () => {
    const response = handleChampionRates(get("?champion=garen"), deps({ statsEnabled: () => false }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "augment-stats-unavailable" });
  });

  test("rejects a malformed or unknown champion", () => {
    expect(handleChampionRates(get("?champion=../x"), deps()).status).toBe(400);
    expect(handleChampionRates(get(""), deps()).status).toBe(400);
    expect(handleChampionRates(get("?champion=teemo"), deps()).status).toBe(404);
  });

  test("answers no-stats when the feed cannot be read", () => {
    expect(handleChampionRates(get("?champion=garen"), deps({ feed: () => null })).status).toBe(503);
  });

  test("limits each address, so the whole table cannot be pulled in one go", () => {
    for (let i = 0; i < RATES_LIMIT.limit; i++) {
      expect(handleChampionRates(get("?champion=garen"), deps()).status).toBe(200);
    }
    const limited = handleChampionRates(get("?champion=garen"), deps());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(handleChampionRates(get("?champion=garen", "198.51.100.2"), deps()).status).toBe(200);
  });
});

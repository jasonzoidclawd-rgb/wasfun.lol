import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import { createChampionRatesDeps, handleChampionRates, type ChampionRatesDeps } from "../api/champion-rates";
import { OVERLAY_LOCALES, type OverlayBuildLabels } from "../api/overlay-builds";
import { computeOverlayRoutes, loadRouteLine, newestRoutesFile, routeFamily, type RouteLine } from "../api/overlay-routes";
import type { ItemsFile } from "../items/catalog";
import { resetRateLimits } from "../api/rate-limit";

const item = (id: number, name: string, zh: string, categories: string[]) => ({ id, name, name_zh_TW: zh, icon: null, categories });
const itemsFile = {
  items: [
    item(3031, "Infinity Edge", "無盡之刃", ["CriticalStrike", "Damage"]),
    item(6676, "The Collector", "蒐集者", ["Damage", "CriticalStrike", "ArmorPenetration"]),
    item(3036, "Lord Dominik's Regards", "多明尼克的問候", ["Damage", "CriticalStrike", "ArmorPenetration"]),
    item(6653, "Liandry's Torment", "黎安卓的折磨", ["Health", "SpellDamage"]),
    item(2503, "Blackfire Torch", "黑焰火炬", ["SpellDamage", "Mana"]),
    item(3089, "Rabadon's Deathcap", "死亡之帽", ["SpellDamage"]),
    item(4645, "Shadowflame", "黯影之炎", ["SpellDamage"]),
    item(6694, "Serylda's Grudge", "席利妲咒怨", ["Damage", "ArmorPenetration"]),
  ],
  mayhemExclusive: [],
} as unknown as ItemsFile;
const names = new Map(itemsFile.items.map((it) => [String(it.id), it]));
const itemName = (id: string, locale: string) =>
  locale === "zh-TW" ? (names.get(id) as { name_zh_TW?: string } | undefined)?.name_zh_TW : names.get(id)?.name;
const family: Record<string, Record<string, string>> = {
  en: { crit: "Crit", ap: "AP", lethality: "Lethality" },
  "zh-TW": { crit: "暴擊", ap: "法術", lethality: "穿甲" },
};
const familyLabel = (key: string, locale: string) => family[locale]?.[key];
const LOCALES = ["en", "zh-TW"] as const;

const route = (id: number, share: number, core: string[]) => ({ route_id: id, share_of_eligible: share, core_items: core, rows: 999 });
const line = (patch = "26.23"): RouteLine => ({
  champion_slug: "missfortune",
  routes: {
    patch,
    routes: [
      route(1, 0.44567, ["3031", "6676", "3036"]),
      route(2, 0.3824, ["6653", "2503", "3089"]),
      route(3, 0.104, ["6694", "6676"]),
    ],
    augment_routing: [
      { slug: "big-shot", route_id: 1, top_route_id: 1, top_route_rows: 314, champion_eligible_rows: 419 },
      { slug: "eureka", route_id: 2, top_route_id: 2, top_route_rows: 171, champion_eligible_rows: 189 },
      // No route stands out: the file says so and the overlay gets nothing.
      { slug: "donation", route_id: null, top_route_id: 1, top_route_rows: 50, champion_eligible_rows: 57 },
      // A route the file does not list is never pointed at.
      { slug: "ghost", route_id: 9, top_route_id: 9, top_route_rows: 40, champion_eligible_rows: 50 },
    ],
  },
});

describe("computeOverlayRoutes", () => {
  test("names each route by its family, shares as percents, only the augments the file assigns", () => {
    const routes = computeOverlayRoutes(line(), "26.23", LOCALES, itemsFile, itemName, familyLabel);
    expect(routes?.patch).toBe("26.23");
    expect(routes?.list).toEqual([
      { id: 1, key: "crit", names: { en: "Crit", "zh-TW": "暴擊" }, pr: 44.6, core: ["3031", "6676", "3036"] },
      { id: 2, key: "ap", names: { en: "AP", "zh-TW": "法術" }, pr: 38.2, core: ["6653", "2503", "3089"] },
      { id: 3, key: "lethality", names: { en: "Lethality", "zh-TW": "穿甲" }, pr: 10.4, core: ["6694", "6676"] },
    ]);
    expect(routes?.augments).toEqual({ "big-shot": { route: 1, pr: 74.9 }, eureka: { route: 2, pr: 90.5 } });
  });

  test("nothing while the file is for another patch than the game's, or the champion has one route", () => {
    expect(computeOverlayRoutes(line("26.22"), "26.23", LOCALES, itemsFile, itemName, familyLabel)).toBeNull();
    expect(computeOverlayRoutes(line(), null, LOCALES, itemsFile, itemName, familyLabel)).toBeNull();
    const single = line();
    single.routes!.routes = single.routes!.routes!.slice(0, 1);
    expect(computeOverlayRoutes(single, "26.23", LOCALES, itemsFile, itemName, familyLabel)).toBeNull();
  });

  test("two routes of one family are told apart by their first item; a core that says no family is named by it", () => {
    const twin = line();
    twin.routes!.routes = [route(1, 0.6, ["4645", "3089"]), route(2, 0.2, ["6653", "2503"]), route(3, 0.1, ["6694", "3031"])];
    const routes = computeOverlayRoutes(twin, "26.23", LOCALES, itemsFile, itemName, familyLabel)!;
    expect(routes.list.map((r) => r.names["zh-TW"])).toEqual(["法術・黯影之炎", "法術・黎安卓的折磨", "席利妲咒怨"]);
    expect(routes.list[2].key).toBeNull();
  });
});

describe("routeFamily", () => {
  const categoriesOf = (id: string) => (names.get(id)?.categories as string[] | undefined) ?? [];

  test("takes ARAMKit's family whose core shares the most items, before the shop categories", () => {
    const feed = { families: [{ key: "on_hit", cores: [{ items: ["3031", "6676", "1111"] }] }] };
    expect(routeFamily(["3031", "6676", "3036"], categoriesOf, feed)).toBe("on_hit");
    expect(routeFamily(["3031", "6676", "3036"], categoriesOf, null)).toBe("crit");
  });

  test("a tie or a single item says no family", () => {
    expect(routeFamily(["3031", "6653"], categoriesOf, null)).toBeNull();
  });
});

const labels = Object.fromEntries(
  OVERLAY_LOCALES.map((l) => [l, { noBoots: "No boots", family: { crit: l === "zh-TW" ? "暴擊" : "Crit", ap: "AP", lethality: "Lethality" } }]),
) as unknown as OverlayBuildLabels;

describe("handleChampionRates with routes", () => {
  beforeEach(() => resetRateLimits());
  const feed = {
    patch: "26.23",
    semantics: { "augments[].winRate": { status: "champion-specific" } },
    champions: {
      missfortune: {
        winRate: 50,
        augments: [],
        builds: {
          families: [
            {
              key: "ap",
              games: 9000,
              pickRate: 90,
              winRate: 51,
              cores: [{ items: ["6653", "2503", "3089"], games: 5000, share: 60, winRate: 51, routes: [{ order: ["2503", "6653", "3089"], games: 4000, share: 80, winRate: 51 }] }],
            },
          ],
        },
      },
    },
  };
  const deps = (overrides: Partial<ChampionRatesDeps> = {}): ChampionRatesDeps => ({
    statsEnabled: () => true,
    feed: () => feed as never,
    catalog: () => [{ slug: "big-shot", augmentId: "ARAM_BigShot", rarity: "gold", name: "Big Shot", availability: { status: "confirmed_live" } }],
    buildNames: () => ({ items: itemsFile, labels }),
    gamePatch: () => "26.23",
    routes: () => line(),
    ...overrides,
  });
  const get = () => new Request("https://wasfun.lol/api/overlay/champion-rates?champion=missfortune", { headers: { "x-forwarded-for": "203.0.113.9" } });

  test("the builds carry the routes, and every route item is named", async () => {
    const body = await handleChampionRates(get(), deps()).json();
    expect(body.builds.routes.list.map((r: { key: string }) => r.key)).toEqual(["crit", "ap", "lethality"]);
    expect(body.builds.routes.list[0].names["zh-TW"]).toBe("暴擊");
    expect(body.builds.routes.augments["big-shot"]).toEqual({ route: 1, pr: 74.9 });
    for (const id of ["3031", "6676", "3036", "6694"]) expect(body.builds.items[id]?.names.en).toBeTruthy();
  });

  test("no routes while the routes file is another patch's", async () => {
    const body = await handleChampionRates(get(), deps({ gamePatch: () => "26.24" })).json();
    expect(body.builds.routes).toBeNull();
  });
});

describe("the routes file", () => {
  test("the newest patch's all-champion file is read", () => {
    expect(newestRoutesFile(["26.9-all.jsonl", "26.23-pilot.jsonl", "26.23-all.jsonl", "26.10-all.jsonl"])).toBe("26.23-all.jsonl");
    expect(newestRoutesFile(["26.23-pilot.jsonl"])).toBeNull();
    const dir = mkdtempSync(path.join(os.tmpdir(), "routes-"));
    writeFileSync(path.join(dir, "26.23-all.jsonl"), `${JSON.stringify(line())}\nnot json\n`);
    expect(loadRouteLine("missfortune", dir)?.routes?.patch).toBe("26.23");
    expect(loadRouteLine("ahri", dir)).toBeNull();
  });

  test("Miss Fortune's real routes read as crit, AP and lethality, in every overlay language", async () => {
    const deps = createChampionRatesDeps();
    const patch = readFileSync(path.join(process.cwd(), "public", "data", "pipeline-status.json"), "utf-8");
    const status = JSON.parse(patch) as { structural: { patch: string } };
    const real = loadRouteLine("missfortune");
    if (!real || real.routes?.patch !== status.structural.patch) return; // a new patch before its routes are run
    const body = await handleChampionRates(get(), deps).json();
    const list = body.builds.routes.list as { key: string; names: Record<string, string> }[];
    expect(list.map((r) => r.key)).toEqual(["crit", "ap", "lethality"]);
    expect(list.map((r) => r.names["zh-TW"])).toEqual(["暴擊", "法術", "穿甲"]);
    for (const r of list) for (const locale of OVERLAY_LOCALES) expect(r.names[locale]).toBeTruthy();
  });
});

const get = () => new Request("https://wasfun.lol/api/overlay/champion-rates?champion=missfortune", { headers: { "x-forwarded-for": "203.0.113.10" } });

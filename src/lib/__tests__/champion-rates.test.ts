import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import {
  computeChampionRates,
  handleChampionRates,
  RATES_LIMIT,
  type CatalogRow,
  type ChampionRatesDeps,
  type ChampionRatesFeed,
} from "../api/champion-rates";
import { resetRateLimits } from "../api/rate-limit";

const feed: ChampionRatesFeed = {
  patch: "26.20",
  dataDate: "2026-10-17",
  provenance: { provider: "aramkit" },
  semantics: { "augments[].winRate": { status: "champion-specific" } },
  champions: {
    garen: {
      augments: [
        { augmentId: "ARAM_TankEngine", winRate: 55.432, appearanceRate: 12.06, games: 9000, sourceTier: 2 },
        { augmentId: "ARAM_Deft", winRate: 47.05, appearanceRate: null, games: 400, sourceTier: 9 },
        { augmentId: "ARAM_Thin", winRate: 70, appearanceRate: 0.2, games: 399 },
        { augmentId: "ARAM_NotInCatalog", winRate: 52, appearanceRate: 3, games: 5000 },
      ],
    },
  },
};
const live = { availability: { status: "confirmed_live" } };
const catalog: CatalogRow[] = [
  { slug: "tank-engine", augmentId: "ARAM_TankEngine", rarity: "gold", name: "Tank Engine", name_zh_TW: "坦克引擎", name_zh_CN: "坦克引擎", ...live },
  { slug: "deft", augmentId: "ARAM_Deft", rarity: "silver", name: "Deft", ...live },
  { slug: "thin", augmentId: "ARAM_Thin", rarity: "prismatic", name: "Thin", availability: { status: "removed" } },
  { slug: "heavy-crown", rarity: "gold", name: "Heavy Crown", name_zh_TW: "沉重王冠", ...live },
];

const deps = (overrides: Partial<ChampionRatesDeps> = {}): ChampionRatesDeps => ({
  statsEnabled: () => true,
  feed: () => feed,
  catalog: () => catalog,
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
      augments: {
        "tank-engine": { wr: 55.4, pr: 12.1, rarity: "gold", tier: 2 },
        deft: { wr: 47.1, pr: null, rarity: "silver", tier: null },
      },
      live: [
        { slug: "tank-engine", rarity: "gold", names: ["Tank Engine", "坦克引擎"] },
        { slug: "deft", rarity: "silver", names: ["Deft"] },
        { slug: "heavy-crown", rarity: "gold", names: ["Heavy Crown", "沉重王冠"] },
      ],
    });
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
      }
      expect(rates?.live.length).toBeGreaterThan(150);
    }
  });
});

describe("handleChampionRates", () => {
  test("returns the champion's rates, cached only by the caller", async () => {
    const response = handleChampionRates(get("?champion=garen"), deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, max-age=600");
    expect((await response.json()).augments.deft).toEqual({ wr: 47.1, pr: null, rarity: "silver", tier: null });
  });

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

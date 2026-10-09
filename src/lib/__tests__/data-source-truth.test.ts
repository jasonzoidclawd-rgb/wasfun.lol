import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ATTRIBUTION,
  buildApiIndexCopy,
  buildAttribution,
  servesChampionStatistics,
} from "@/lib/api/public-catalog";
import { SITE_URL } from "@/lib/site";
import { getCatalogStatsProvider } from "@/lib/data/catalog-provider";
import { describeCatalogSource } from "@/lib/data/stats-provider-shared";
import { GET as apiIndex } from "@/app/api/v1/route";
import { GET as apiResource } from "@/app/api/v1/[resource]/route";

/**
 * What wasfun.lol says about where its numbers come from must match what the
 * sources say about themselves. arammayhem.com/data/ states its stats come from
 * ARAM: Mayhem games on Tencent's China servers and are not global, and it
 * publishes no game counts; wasfun has not verified the region claim. The
 * /api/v1 surface must not grant reuse rights over third-party statistics or
 * Riot's game data.
 */
const ROOT = process.cwd();
const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ko"] as const;
type Locale = (typeof LOCALES)[number];
const messages = (l: string) => JSON.parse(readFileSync(path.join(ROOT, "messages", `${l}.json`), "utf-8"));
const source = (p: string) => readFileSync(path.join(ROOT, p), "utf-8");

/** The arammayhem-variant strings that describe the source's population. */
const SOURCE_KEYS: Array<[string, string, { gameCounts: boolean }]> = [
  ["common", "dataSource_arammayhem", { gameCounts: true }],
  ["method", "sources_p_arammayhem", { gameCounts: true }],
  ["method", "provenance_arammayhem", { gameCounts: false }],
  ["planMeter", "footnote_arammayhem", { gameCounts: true }],
  ["memberPage", "faqDataA_arammayhem", { gameCounts: true }],
];

/** Claims that the source does not say where its numbers come from (stale since arammayhem.com/data/). */
const UNNAMED_CLAIM: Record<Locale, RegExp> = {
  en: /doesn[’']t name|does not name|doesn[’']t say where|does not say where|source unstated|unnamed|appear to cover/i,
  "zh-TW": /未註明|未說明|沒有說明|未注明|似乎|看起來/,
  "zh-CN": /未注明|未说明|没有说明|似乎|看起来/,
  ja: /出所[^。]*(公開していません|非公開)|出典[^。]*(示していません|未記載)|とみられ|ようです/,
  ko: /출처[^.]*(밝히지 않|미기재|비공개|공개하지 않)|보입니다|보이지만/,
};
const TENCENT_OR_CHINA: Record<Locale, RegExp> = {
  en: /Tencent|China/,
  "zh-TW": /騰訊|中國/,
  "zh-CN": /腾讯|中国|国服/,
  ja: /テンセント|中国/,
  ko: /텐센트|중국/,
};
const NOT_GLOBAL: Record<Locale, RegExp> = {
  en: /not global/i,
  "zh-TW": /並非全球|非全球/,
  "zh-CN": /并非全球|非全球/,
  ja: /全世界の(?:データ|もの)ではな/,
  ko: /글로벌/,
};
const UNVERIFIED: Record<Locale, RegExp> = {
  en: /not verified|haven[’']t been able to verify|have not verified/i,
  "zh-TW": /證實/,
  "zh-CN": /证实/,
  ja: /未確認|確認できて(?:い)?ません/,
  ko: /미확인|확인하지 못/,
};
const GAME_COUNTS: Record<Locale, RegExp> = {
  en: /game counts/i,
  "zh-TW": /場次|場數/,
  "zh-CN": /场次|场数/,
  ja: /試合数/,
  ko: /게임 수/,
};

/** "Game data comes from <statistics provider>": the provider supplies statistics; game data is Riot's. */
const GAME_DATA_FROM_PROVIDER: Record<Locale, RegExp> = {
  en: /game data is sourced from (arammayhem|ARAMGG)/i,
  "zh-TW": /遊戲資料來源為 ?(arammayhem|ARAMGG)/,
  "zh-CN": /游戏数据来源为 ?(arammayhem|ARAMGG)/,
  ja: /ゲームデータは ?(arammayhem|ARAMGG)/,
  ko: /게임 데이터는 ?(arammayhem|ARAMGG)/,
};

describe("arammayhem source copy says what the source says", () => {
  for (const locale of LOCALES) {
    const m = messages(locale);

    it(`${locale}: no arammayhem variant claims the source is unnamed`, () => {
      const offenders: string[] = [];
      const walk = (prefix: string, v: unknown) => {
        if (typeof v === "string") {
          if (prefix.endsWith("_arammayhem") && UNNAMED_CLAIM[locale].test(v)) offenders.push(prefix);
        } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(`${prefix}.${k}`, x);
      };
      for (const [ns, body] of Object.entries(m)) walk(ns, body);
      expect(offenders).toEqual([]);
    });

    it(`${locale}: the source strings name Tencent's China servers, not global, unverified by us`, () => {
      for (const [ns, key, { gameCounts }] of SOURCE_KEYS) {
        const text: string = m[ns][key];
        expect(text, `${ns}.${key}`).toMatch(/arammayhem\.com/);
        expect(text, `${ns}.${key}`).toMatch(TENCENT_OR_CHINA[locale]);
        expect(text, `${ns}.${key}`).toMatch(NOT_GLOBAL[locale]);
        expect(text, `${ns}.${key}`).toMatch(UNVERIFIED[locale]);
        if (gameCounts) expect(text, `${ns}.${key} keeps the game-count caveat`).toMatch(GAME_COUNTS[locale]);
      }
    });

    it(`${locale}: the contact page credits statistics, not game data, to the provider`, () => {
      for (const key of ["dataBody_arammayhem", "dataBody_aramgg"]) {
        const text: string = m.contact[key];
        expect(text, `contact.${key}`).not.toMatch(GAME_DATA_FROM_PROVIDER[locale]);
        expect(text, `contact.${key}`).toMatch(/Data Dragon/);
      }
    });

    it(`${locale}: the Riot FAQ answers name Riot's game data, a third-party stats site and manual inputs`, () => {
      for (const [ns, key] of [["members", "faq3A"], ["memberPage", "faqRiotA"]]) {
        const text: string = m[ns][key];
        expect(text, `${ns}.${key}`).not.toMatch(/public data|公開資料|公开数据|公開データ|공개 데이터/);
        expect(text, `${ns}.${key}`).toMatch(/Riot/);
        expect(text, `${ns}.${key} names the Method page`).toContain(m.tiers.howWeRank);
        expect(text, `${ns}.${key}`).not.toMatch(/arammayhem|aramgg/i);
      }
    });
  }
});

describe("the provider credit links to the provider", () => {
  it("Footer and DataProvenance wrap the dataSource sentence in a link to provider.url", () => {
    for (const file of ["src/components/ui/Footer.tsx", "src/components/ui/DataProvenance.tsx"]) {
      expect(source(file), file).toMatch(/<a\s+href=\{provider\.url\}[\s\S]{0,200}providerMessageKey\("dataSource"/);
    }
  });

  it("the Method page renders the 'Data: <provider>' credit as a link to provider.url", () => {
    const page = source("src/app/[locale]/method/page.tsx");
    expect(page).toMatch(/t\.rich\(providerMessageKey\("provenance", provider\)/);
    expect(page).toMatch(/href=\{provider\.url\}/);
    for (const locale of LOCALES) {
      const m = messages(locale);
      expect(m.method.provenance_arammayhem, locale).toMatch(/<source>arammayhem\.com<\/source>/);
      expect(m.method.provenance_aramgg, locale).toMatch(/<source>ARAMGG<\/source>/);
    }
  });
});

describe("/api/v1 attribution is truthful", () => {
  const provider = getCatalogStatsProvider();

  it("grants no reuse rights and names Riot's game data and the statistics provider", () => {
    const { license } = ATTRIBUTION;
    expect(license).not.toMatch(/free to use/i);
    expect(license).not.toMatch(/derived from public/i);
    expect(license).toContain(provider.name);
    expect(license).toContain(provider.url);
    expect(license).toMatch(/cannot license/i);
    expect(license).toMatch(/Riot Games/);
    expect(license).toMatch(/Data Dragon/);
    expect(license).toMatch(/CommunityDragon/);
    expect(license).toMatch(/not endorsed by or affiliated with Riot Games/);
    expect(license).toMatch(/wiki\.leagueoflegends\.com/);
    expect(ATTRIBUTION.wiki).toMatchObject({
      url: "https://wiki.leagueoflegends.com",
      covers: "wikiDescription, wikiNotes, wikiPassives",
    });
  });

  it("follows the promoted provider: ARAMGG is named once meta.json names it", () => {
    const gg = buildAttribution(describeCatalogSource("https://aramgg.com"));
    expect(gg.license).toContain("ARAMGG");
    expect(gg.license).toContain("https://aramgg.com");
    expect(gg.license).not.toMatch(/arammayhem/i);
    expect(gg.statistics).toMatchObject({ provider: "ARAMGG", url: "https://aramgg.com" });
    const legacy = buildAttribution(describeCatalogSource("https://arammayhem.com"));
    expect(legacy.license).toContain("arammayhem.com");
    expect(legacy.statistics).toMatchObject({ provider: "arammayhem.com", url: "https://arammayhem.com" });
  });

  it("while arammayhem.com is the provider, the API copy is unchanged: it serves that provider's champion statistics", () => {
    // Owner decision 2026-10-09: arammayhem's champion statistics stay in /api/v1.
    const legacy = describeCatalogSource("https://arammayhem.com");
    expect(buildAttribution(legacy)).toEqual({
      source: "wasfun.lol",
      url: SITE_URL,
      license:
        "No reuse rights are granted for third-party data served here. Game data (champion, augment and item " +
        "names, text and icons) belongs to Riot Games, via Data Dragon and CommunityDragon, and is subject to " +
        "Riot Games' terms. Champion win rates, pick rates, tiers and ranks come from arammayhem.com " +
        "(https://arammayhem.com); its terms apply, and wasfun.lol cannot license them. wasfun.lol is not " +
        "endorsed by or affiliated with Riot Games. Wiki-sourced fields (wikiDescription, wikiNotes, " +
        "wikiPassives) come from the League of Legends Wiki (https://wiki.leagueoflegends.com); its terms apply.",
      gameData: { owner: "Riot Games", via: ["Data Dragon", "CommunityDragon"], terms: "Riot Games' terms apply" },
      statistics: {
        provider: "arammayhem.com",
        url: "https://arammayhem.com",
        covers: "champion win rates, pick rates, tiers and ranks",
        terms: "arammayhem.com's terms apply; wasfun.lol cannot license this data",
      },
      wiki: {
        source: "League of Legends Wiki",
        url: "https://wiki.leagueoflegends.com",
        covers: "wikiDescription, wikiNotes, wikiPassives",
        terms: "the wiki's terms apply; wasfun.lol cannot license this text",
      },
    });
    expect(buildApiIndexCopy(legacy)).toEqual({
      description:
        "CORS-enabled, read-only JSON for League of Legends ARAM Mayhem: champion win rates, tiers and ranks " +
        "(statistics from arammayhem.com), augments, an S-tier combo teaser, items, and patch notes. Augment " +
        "win rates, fit scores and the full combo set are not exposed.",
      attributionExample: `Data: arammayhem.com (https://arammayhem.com) · Game data: Riot Games · via wasfun.lol (${SITE_URL})`,
    });
    expect(servesChampionStatistics(legacy)).toBe(true);
  });

  // Ledger #21: no raw or bulk ARAMGG data in /api/v1. The exporter keeps champion
  // statistics out of public/data for any source but arammayhem.com, so the copy
  // must not say the API serves them; they are on wasfun.lol pages only.
  for (const [label, source] of [
    ["ARAMGG", "https://aramgg.com"],
    ["an unknown host", "https://www.arammayhem.com"],
    ["a missing source", undefined],
  ] as const) {
    it(`with ${label} as the source, the API claims no champion statistics and credits them to the pages`, () => {
      const p = describeCatalogSource(source);
      const attribution = buildAttribution(p);
      const legacy = buildAttribution(describeCatalogSource("https://arammayhem.com"));
      expect(attribution.license).not.toMatch(/Champion win rates, pick rates, tiers and ranks come from/);
      expect(attribution.license).toMatch(/This API serves no champion win rates, pick rates, tiers or ranks/);
      expect(attribution.license).toMatch(/shown on wasfun\.lol pages only/);
      expect(attribution.license).toContain(`${p.name} (${p.url})`);
      expect(attribution.license).toMatch(/cannot license/i);
      expect(attribution.license).toMatch(/not endorsed by or affiliated with Riot Games/);
      expect(attribution.statistics).toMatchObject({ provider: p.name, url: p.url });
      expect(attribution.statistics.covers).not.toBe(legacy.statistics.covers);
      expect(attribution.statistics.covers).toMatch(/wasfun\.lol pages only, not served by this API/);
      // Response keys stay backward compatible.
      expect(Object.keys(attribution)).toEqual(Object.keys(legacy));
      expect(Object.keys(attribution.statistics)).toEqual(Object.keys(legacy.statistics));
      expect(servesChampionStatistics(p)).toBe(false);
      const copy = buildApiIndexCopy(p);
      expect(copy.description).toMatch(/the champion roster without statistics/);
      expect(copy.description).not.toMatch(/: champion win rates, tiers and ranks/);
      expect(copy.description).toMatch(/shown on wasfun\.lol pages only/);
      expect(copy.description).toMatch(/augment win rates, fit scores and the full combo set are not exposed/i);
      // Nothing the API serves comes from the provider, so the example does not credit it.
      expect(copy.attributionExample).toBe(`Game data: Riot Games · via wasfun.lol (${SITE_URL})`);
    });
  }

  it("the live index serves the current provider's copy and keeps every key", async () => {
    const body = await (await apiIndex()).json();
    for (const key of ["source", "url", "license", "version", "description", "endpoints", "attributionExample"]) {
      expect(body, `index keeps ${key}`).toHaveProperty(key);
    }
    expect(body.license).toBe(ATTRIBUTION.license);
    expect(body.description).toBe(buildApiIndexCopy(provider).description);
    expect(body.attributionExample).toBe(buildApiIndexCopy(provider).attributionExample);
    expect(body.description).not.toMatch(/free to use/i);
    expect(body.description).not.toMatch(/\(win-rates/i);
    expect(body.description).toMatch(/champion win rates/i);
    expect(body.description).toContain(provider.name);
    expect(body.attributionExample).not.toMatch(/^Data by wasfun\.lol/);
  });

  it("the live copy matches the live catalog: it claims champion statistics only while the rows carry them", async () => {
    const res = await apiResource(new Request("http://localhost/api/v1/champions"), {
      params: Promise.resolve({ resource: "champions" }),
    });
    const { champions } = (await res.json()) as { champions: Array<Record<string, unknown>> };
    const carried = champions.filter((c) => "win_rate" in c || "tier" in c || "rank" in c || "pick_rate" in c);
    expect([0, champions.length]).toContain(carried.length);
    expect(servesChampionStatistics(provider)).toBe(carried.length > 0);
  });

  it("every resource response carries the same attribution keys as before", async () => {
    const res = await apiResource(new Request("http://localhost/api/v1/champions"), {
      params: Promise.resolve({ resource: "champions" }),
    });
    const body = await res.json();
    expect(body.license).toBe(ATTRIBUTION.license);
    expect(body.source).toBe("wasfun.lol");
    expect(body).toHaveProperty("url");
    expect(body.statistics).toMatchObject({ provider: provider.name, url: provider.url });
    expect(Array.isArray(body.champions)).toBe(true);
  });
});

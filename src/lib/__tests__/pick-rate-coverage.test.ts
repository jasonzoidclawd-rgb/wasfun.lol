import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  hasPickRateCoverage,
  pickRateCoverage,
  pickRateCoverageLevel,
} from "@/lib/champions/pick-rate-coverage";
import { buildChampionDetailJsonLd } from "@/lib/seo/champion-detail";
import type { ChampionDetailChampion } from "@/lib/champions/detail-data";
import { withChampionCatalogStats } from "@/lib/champions/catalog-stats";

const locales = ["en", "zh-TW", "zh-CN", "ja", "ko"] as const;

type Champ = { slug: string; pick_rate: number | null; win_rate: number | null };

/** The live roster as pages render it: public rows plus the server-side statistics. */
function readChampions(): Champ[] {
  return withChampionCatalogStats(
    JSON.parse(readFileSync(path.join(process.cwd(), "public/data/champions.json"), "utf-8"))
      .champions as { slug: string }[],
  );
}

function readSource(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf-8");
}

function readMessages(locale: string): Record<string, Record<string, string>> {
  return JSON.parse(
    readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf-8"),
  );
}

const NONE: Champ[] = [
  { slug: "a", pick_rate: null, win_rate: 52 },
  { slug: "b", pick_rate: null, win_rate: 49 },
];
const PARTIAL: Champ[] = [
  { slug: "a", pick_rate: 14.2, win_rate: 52 },
  { slug: "b", pick_rate: null, win_rate: 49 },
];
const FULL: Champ[] = [
  { slug: "a", pick_rate: 14.2, win_rate: 52 },
  { slug: "b", pick_rate: 3.1, win_rate: 49 },
];

describe("pick-rate coverage measurement", () => {
  test("coverage is measured from the roster, not assumed", () => {
    expect(pickRateCoverage(NONE)).toBe(0);
    expect(pickRateCoverage(PARTIAL)).toBe(0.5);
    expect(pickRateCoverage(FULL)).toBe(1);
  });

  test("surfaces toggle on any coverage at all, not on full coverage", () => {
    expect(hasPickRateCoverage(NONE)).toBe(false);
    expect(hasPickRateCoverage(PARTIAL)).toBe(true);
    expect(hasPickRateCoverage(FULL)).toBe(true);
  });

  test("an empty roster is zero coverage, never a division by zero", () => {
    expect(pickRateCoverage([])).toBe(0);
    expect(hasPickRateCoverage([])).toBe(false);
  });

  test("a zero pick rate is a value, not a missing one", () => {
    expect(hasPickRateCoverage([{ pick_rate: 0 }])).toBe(true);
    expect(pickRateCoverageLevel([{ pick_rate: 0 }])).toBe("full");
    expect(pickRateCoverageLevel([{ pick_rate: 0 }, { pick_rate: null }])).toBe(
      "partial",
    );
  });

  test("coverage resolves to exactly one of none / partial / full", () => {
    expect(pickRateCoverageLevel([])).toBe("none");
    // 0/N
    expect(pickRateCoverageLevel(NONE)).toBe("none");
    // 1/N
    expect(pickRateCoverageLevel(PARTIAL)).toBe("partial");
    expect(
      pickRateCoverageLevel([
        { pick_rate: 1 },
        { pick_rate: null },
        { pick_rate: null },
      ]),
    ).toBe("partial");
    // N/N
    expect(pickRateCoverageLevel(FULL)).toBe("full");
  });

  test("partial coverage still shows the values the roster holds", () => {
    // The level only changes what the page ADVERTISES. Anything that renders a
    // value stays on `hasPickRateCoverage`, so real numbers are never hidden.
    expect(pickRateCoverageLevel(PARTIAL)).toBe("partial");
    expect(hasPickRateCoverage(PARTIAL)).toBe(true);
  });

  test("the live roster's coverage decides what the site currently shows", () => {
    const champions = readChampions();
    const coverage = pickRateCoverage(champions);

    expect(champions.length).toBeGreaterThan(0);
    expect(coverage).toBeGreaterThanOrEqual(0);
    expect(coverage).toBeLessThanOrEqual(1);
    // Whatever the source publishes today, the two must agree.
    expect(hasPickRateCoverage(champions)).toBe(coverage > 0);
  });
});

describe("pick-rate surfaces are coverage-gated", () => {
  test("the champions table hides the column when nothing is covered", () => {
    const source = readSource("src/components/champions/ChampionsIndex.tsx");

    expect(source).toContain("hasPickRateCoverage(champions)");
    expect(source).toContain("{showPickRate ? (");
    // Both the header and the cell sit behind the same flag: the column is
    // never emitted unconditionally again.
    expect(source).toMatch(/showPickRate[\s\S]{0,80}h: "Pick%"/);
    expect(source).not.toMatch(/^\s*\{ h: "Pick%", hide: "mobile" as const \},\s*$/m);
  });

  test("the homepage drops the pick stat instead of labelling an em-dash", () => {
    const source = readSource("src/components/dashboard/HeroMover.tsx");

    expect(source).toContain("champion.pick_rate != null ? (");
    // The "— pick" placeholder is gone: no em-dash is rendered beside the
    // pick-rate label any more.
    expect(source).not.toMatch(/pick_rate[\s\S]{0,60}"—"/);
  });

  test("the champions index meta description is chosen by coverage level", () => {
    const source = readSource("src/app/[locale]/champions/(list)/page.tsx");

    expect(source).toContain("pickRateCoverageLevel(champions)");
    expect(source).toContain('none: t("metaDescriptionNoPickRate")');
    expect(source).toContain('partial: t("metaDescriptionPartialPickRate")');
    expect(source).toContain('full: t("metaDescription")');
  });

  test("each coverage level gets a truthful meta description in every locale", () => {
    const claims: Record<(typeof locales)[number], RegExp> = {
      en: /pick rate/i,
      "zh-TW": /選用率/,
      "zh-CN": /选取率/,
      ja: /ピック率/,
      ko: /선택률|픽률/,
    };
    // "where available" and its locale equivalents — the hedge that makes a
    // partial claim true.
    const hedges: Record<(typeof locales)[number], RegExp> = {
      en: /where available/i,
      "zh-TW": /可取得/,
      "zh-CN": /可获取/,
      ja: /取得できる範囲/,
      ko: /제공되는 범위/,
    };

    for (const locale of locales) {
      const champion = readMessages(locale).champion;
      const none = champion.metaDescriptionNoPickRate;
      const partial = champion.metaDescriptionPartialPickRate;
      const full = champion.metaDescription;

      for (const [name, value] of [
        ["none", none],
        ["partial", partial],
        ["full", full],
      ] as const) {
        expect(value, `${locale}.${name}`).toEqual(expect.any(String));
        expect(value!.trim(), `${locale}.${name}`).not.toBe("");
      }
      // none: no pick-rate claim at all.
      expect(none, locale).not.toMatch(claims[locale]);
      // partial: claims pick rates, but hedged.
      expect(partial, locale).toMatch(claims[locale]);
      expect(partial, locale).toMatch(hedges[locale]);
      // full: the plain claim, unhedged.
      expect(full, locale).toMatch(claims[locale]);
      expect(full, locale).not.toMatch(hedges[locale]);
      // All three are distinct sentences.
      expect(new Set([none, partial, full]).size, locale).toBe(3);
    }
  });

  test("the per-champion 'unavailable' note only appears under partial coverage", () => {
    // The champion header (shared by the Overview and Plan tabs) renders the statistics.
    const source = readSource("src/components/champions/ChampionHeader.tsx");

    expect(source).toContain("const pickRateTracked = hasPickRateCoverage(champions)");
    expect(source).toContain("{!hasPickRate && pickRateTracked && hasAnyStatistic && (");
  });
});

describe("pick-rate structured data follows the value", () => {
  const champion = (pick_rate: number | null): ChampionDetailChampion =>
    ({
      slug: "brand",
      name: "Brand",
      icon: "/icon.png",
      tier: "S",
      rank: 4,
      win_rate: 52.62,
      pick_rate,
    }) as ChampionDetailChampion;

  const options = {
    url: "https://wasfun.lol/champions/brand",
    homeUrl: "https://wasfun.lol",
    championsUrl: "https://wasfun.lol/champions",
    championsLabel: "Champions",
    name: "Brand",
  };

  function properties(pick_rate: number | null): string[] {
    const graph = buildChampionDetailJsonLd(champion(pick_rate), "en", options)[
      "@graph"
    ] as Array<Record<string, unknown>>;
    const person = graph.find((node) => node["@type"] === "Person")!;
    const additional = (person.additionalProperty ?? []) as Array<{ name: string }>;
    return additional.map((property) => property.name);
  }

  test("no pick-rate property is emitted without a pick rate", () => {
    expect(properties(null)).not.toContain("Public pick rate");
    expect(properties(null)).toContain("Public win rate");
  });

  test("the property returns on its own when the value does", () => {
    expect(properties(14.22)).toContain("Public pick rate");
  });

  test("the live roster emits no pick-rate property while coverage is zero", () => {
    const champions = readChampions();
    if (hasPickRateCoverage(champions)) return;

    for (const row of champions.slice(0, 20)) {
      expect(properties(row.pick_rate), row.slug).not.toContain("Public pick rate");
    }
  });
});

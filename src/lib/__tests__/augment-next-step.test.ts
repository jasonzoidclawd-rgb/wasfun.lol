import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { loadMostPlayedChampions } from "@/lib/augments/augment-champions";

const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr", "ru", "vi", "tr", "pl"];

/**
 * Vitals 2026-11-21..25: 8.3 clicks to another page per 100 augment page views
 * (champion pages 37). The augment page's header ends with a next step: the
 * build plans of the champions that play the augment most.
 */
describe("augment page next step", () => {
  afterEach(() => vi.unstubAllEnvs());

  const page = read("src/app/[locale]/augments/[slug]/page.tsx");
  const block = page.slice(page.indexOf('data-track-section="next"'), page.indexOf("</nav>"));

  test("sits in the header, above the key points, as its own tracked block", () => {
    const next = page.indexOf('data-track-section="next"');
    expect(next).toBeGreaterThan(page.indexOf('data-track-section="header"'));
    expect(next).toBeLessThan(page.indexOf("</section>", page.indexOf('data-track-section="header"')));
    expect(next).toBeLessThan(page.indexOf('data-track-section="key-points"'));
  });

  test("links each champion's build plan and shows no rate", () => {
    expect(block).toContain("href={`/champions/${c.slug}/plan`}");
    for (const rate of [/\bwr\b/, /winRate/, /formatDecimal/, /percent\(/, /\bgames\b/]) expect(block).not.toMatch(rate);
  });

  test("goes away with the augment-stats kill switch", () => {
    vi.stubEnv("WASFUN_AUGMENT_STATS", "off");
    expect(loadMostPlayedChampions("WeaponOfDestiny")).toEqual([]);
  });

  test("every language has its three strings with their placeholders", () => {
    for (const locale of LOCALES) {
      const m = JSON.parse(read(`messages/${locale}.json`)).augments;
      expect(m.nextTitle, `${locale} nextTitle`).toContain("{name}");
      expect(m.nextPlan, `${locale} nextPlan`).toContain("{champion}");
      expect(m.nextSource, `${locale} nextSource`).toContain("{source}");
    }
  });

  test("is in the site-changes ledger with the metric it should move", () => {
    const { changes } = JSON.parse(read("src/lib/vitals/site-changes.json")) as { changes: { id: string; template: string; metrics: string[] }[] };
    const row = changes.find((c) => c.id === "augment next step");
    expect(row?.template).toBe("augment");
    expect(row?.metrics).toEqual(expect.arrayContaining(["next_page", "section:next"]));
  });
});

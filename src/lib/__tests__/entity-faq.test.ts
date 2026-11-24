import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { bestPickRound } from "@/lib/augments/augment-champions";
import { buildFaqJsonLd, longDate } from "@/lib/seo/faq";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr", "ru", "tr", "pl", "vi"];

describe("entity FAQ", () => {
  test("FAQPage JSON-LD carries the rendered questions and answers word for word", () => {
    const items = [
      { question: "Is Brand good in ARAM Mayhem?", answer: "Brand in ARAM Mayhem patch 26.21: S tier, 53.1% win rate, 9.0% pick rate." },
      { question: "How current are these numbers?", answer: "They come from ARAMKit and were last refreshed on October 28, 2026." },
    ];
    const data = buildFaqJsonLd(items, "https://wasfun.lol/champions/brand", "en");
    expect(data).toMatchObject({ "@type": "FAQPage", "@id": "https://wasfun.lol/champions/brand#faq", inLanguage: "en" });
    expect(data.mainEntity).toEqual(
      items.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })),
    );
  });

  test("dates read in the page's language, on the UTC day, and junk gives none", () => {
    expect(longDate("2026-10-28T23:59:59+00:00", "en")).toBe("October 28, 2026");
    expect(longDate("2026-10-28", "zh-TW")).toBe("2026年10月28日");
    expect(longDate("2026-10-28", "de")).toBe("28. Oktober 2026");
    expect(longDate(undefined, "en")).toBeNull();
    expect(longDate("26.21", "en")).toBeNull();
  });

  test("the best pick is named only when it beats the augment overall by half a point", () => {
    const rounds = [
      { pick: 1, share: 70, wr: 52.0 },
      { pick: 2, share: 30, wr: 53.4 },
      { pick: 3, share: 0, wr: null },
    ];
    expect(bestPickRound(rounds, 52.5)?.pick).toBe(2);
    expect(bestPickRound(rounds, 53.0)).toBeNull();
    expect(bestPickRound([], 50)).toBeNull();
  });

  test("asks anyone who quotes the numbers to name the patch and link the page", () => {
    const faq = read("src/components/seo/EntityFaq.tsx");
    expect(faq).toContain('t("cite", { url })');
    const en = JSON.parse(read("messages/en.json")).faq as Record<string, string>;
    expect(en.cite).toContain("{url}");
  });

  test("every language has every FAQ string, with the same placeholders as English", () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const en = JSON.parse(read("messages/en.json")).faq as Record<string, string>;
    for (const locale of LOCALES) {
      const faq = JSON.parse(read(`messages/${locale}.json`)).faq as Record<string, string>;
      expect(Object.keys(faq).sort(), locale).toEqual(Object.keys(en).sort());
      for (const [key, text] of Object.entries(en)) expect(placeholders(faq[key]), `${locale}.${key}`).toEqual(placeholders(text));
    }
  });

  test("no FAQ string can render a game count", () => {
    for (const locale of LOCALES) {
      const text = Object.values(JSON.parse(read(`messages/${locale}.json`)).faq as Record<string, string>).join(" ");
      expect(text, locale).not.toMatch(/games|場對局|场对局|試合|게임/);
    }
  });

  // A reader (or an AI answer quoting the page) can read the numbers anywhere; what
  // only this site does is rank the three cards they were offered. The FAQ names
  // that tool and its address, so an answer that quotes it gives a reason to visit.
  test("champion and augment FAQs point to the Pick screen by its address", () => {
    const champion = read("src/app/[locale]/champions/[slug]/champion-detail.tsx");
    expect(champion).toContain('tq("championPickQ"');
    expect(champion).toMatch(/tq\("championPickA", \{ url: localizedUrl\(`\/pick\/\$\{champ\.slug\}`/);
    const augment = read("src/app/[locale]/augments/[slug]/page.tsx");
    expect(augment).toContain('tq("augmentOfferedQ"');
    expect(augment).toMatch(/tq\("augmentOfferedA", \{ url: localizedUrl\("\/pick"/);
  });

  // Search Console, Nov 4-10 2026: "how does weapon of destiny work", "weapon of destiny scaling"
  // and "best item for weapon of destiny" reached the page at positions 7-9 and nobody clicked.
  // The page answers both in its own words, the effect first.
  test("an augment's FAQ opens with what it does and names what its best champions build", () => {
    const augment = read("src/app/[locale]/augments/[slug]/page.tsx");
    expect(augment).toMatch(/faq\.unshift\(\{ question: tq\("augmentWorkQ"/);
    expect(augment).toContain('tq("augmentBuildsQ"');
    // the answer says whose builds they are (games with the augment, or the champion's own) in the section's words
    expect(augment).toMatch(/tq\("augmentBuildsRow"[\s\S]{0,400}t\(whoBuildsLead,/);
    expect(augment).toMatch(/<AugmentChampionBuilds[^>]*name=\{augmentName\} rows=\{whoBuilds\} lead=\{whoBuildsLead\} \/>/);
    // "how current are these numbers" still needs a number above it
    expect(augment.indexOf("const faqDate")).toBeLessThan(augment.indexOf("faq.unshift("));
  });

  // The effect answer quotes Riot's and the wiki's text ("0.67% critical strike damage per 1%"),
  // which is not a statistic of ours: like every other quoted game text it is marked, so the
  // rendered-HTML lint reads it as game text. No other answer is.
  test("only the quoted effect answer is marked as game text", () => {
    const augment = read("src/app/[locale]/augments/[slug]/page.tsx");
    expect(augment).toMatch(/faq\.unshift\(\{ question: tq\("augmentWorkQ"[^\n]*answer: effectAnswer, gameText: true \}\)/);
    expect(augment.match(/gameText: true/g)).toHaveLength(1);
    expect(read("src/app/[locale]/champions/[slug]/champion-detail.tsx")).not.toContain("gameText: true");
    expect(read("src/components/seo/EntityFaq.tsx")).toContain("data-game-text={item.gameText}");
    const data = buildFaqJsonLd([{ question: "How does Twin Fire work?", answer: "1 per 33.33% critical strike chance.", gameText: true }], "https://wasfun.lol/augments/twin-fire", "en");
    expect(data.mainEntity).toEqual([{ "@type": "Question", name: "How does Twin Fire work?", acceptedAnswer: { "@type": "Answer", text: "1 per 33.33% critical strike chance." } }]);
  });

  test("champion and augment pages render the FAQ before related guides", () => {
    for (const file of ["src/app/[locale]/champions/[slug]/champion-detail.tsx", "src/app/[locale]/augments/[slug]/page.tsx"]) {
      const source = read(file);
      expect(source).toContain("<EntityFaq");
      expect(source.indexOf("<EntityFaq")).toBeLessThan(source.indexOf("<RelatedGuides"));
    }
  });
});

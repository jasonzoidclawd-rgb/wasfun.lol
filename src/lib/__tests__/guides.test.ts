import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { GUIDES } from "@/content/guides";
import { routing } from "@/i18n/routing";
import { getGuide, guideParams, guidesMentioning, listGuides, type Guide } from "@/lib/guides/catalog";
import { mentionedEntities, parseGuideBody, parseInline } from "@/lib/guides/markdown";
import { computeCombo, computeComboRounds, type ComboFeed } from "@/lib/guides/combo";
import { computeRoleAugments, type RoleAugmentsFeed } from "@/lib/guides/role-augments";
import { buildGuideJsonLd } from "@/lib/seo/guide";
import { languageAlternates } from "@/lib/site";

const publicJson = (file: string) => JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", file), "utf-8"));

describe("guide Markdown", () => {
  test("inline: bold, links and entities between text", () => {
    expect(parseInline("Take **{{augment:bees}}** on [Kai'Sa](/champions/kaisa), not {{champion:ashe}}.")).toEqual([
      { kind: "text", text: "Take " },
      { kind: "strong", text: "{{augment:bees}}" },
      { kind: "text", text: " on " },
      { kind: "link", text: "Kai'Sa", href: "/champions/kaisa" },
      { kind: "text", text: ", not " },
      { kind: "champion", slug: "ashe" },
      { kind: "text", text: "." },
    ]);
  });

  test("blocks: headings, paragraphs, lists, tables, notes and embeds", () => {
    const blocks = parseGuideBody(`
## Why {{augment:king-me}} loses

First line
second line.

- one
- two

1. first
2. second

| A | B |
|---|---|
| {{champion:vayne}} | x |

> Written for 26.21.

{{role-augments:marksman:best}}
`);
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "paragraph", "list", "list", "table", "note", "embed"]);
    expect(blocks[0]).toMatchObject({ level: 2, id: "why-king-me-loses" });
    expect(blocks[1]).toEqual({ kind: "paragraph", content: [{ kind: "text", text: "First line second line." }] });
    expect(blocks[3]).toMatchObject({ ordered: true });
    expect(blocks[6]).toEqual({ kind: "embed", name: "role-augments", args: ["marksman", "best"] });
    // YouTube ids are case-sensitive and may hold underscores
    expect(parseGuideBody("{{video:3v7mq5UpW_0:128:157}}")).toEqual([{ kind: "embed", name: "video", args: ["3v7mq5UpW_0", "128", "157"] }]);
    // an entity alone on a line is a paragraph, never a live block
    expect(parseGuideBody("{{augment:bees}}")).toEqual([{ kind: "paragraph", content: [{ kind: "augment", slug: "bees" }] }]);
    const { augments, champions } = mentionedEntities(blocks);
    expect([...augments]).toEqual(["king-me"]);
    expect([...champions]).toEqual(["vayne"]);
  });
});

describe("class augment tables", () => {
  const feed: RoleAugmentsFeed = {
    semantics: { "augments[].winRate": { status: "champion-specific" } },
    champions: {
      a: { winRate: 50, games: 1000, augments: [{ augmentId: "x", winRate: 60, games: 500 }, { augmentId: "y", winRate: 40, games: 500 }, { augmentId: "solo", winRate: 80, games: 500 }] },
      b: { winRate: 50, games: 1000, augments: [{ augmentId: "x", winRate: 56, games: 500 }, { augmentId: "y", winRate: 44, games: 500 }] },
      c: { winRate: 50, games: 1000, augments: [{ augmentId: "x", winRate: 58, games: 1000 }, { augmentId: "y", winRate: 42, games: 100 }] },
      other: { winRate: 50, games: 1000, augments: [{ augmentId: "y", winRate: 90, games: 5000 }] },
    },
  };

  test("pools the class's champions, needs a third of them (at least 3), and skips thin rows", () => {
    const result = computeRoleAugments(feed, ["a", "b", "c"], { minGames: 400 });
    expect(result.available).toBe(true);
    if (!result.available) return;
    expect(result.baseline).toBe(50);
    // x: (300 + 280 + 580) / 2000; y has only two qualifying champions; solo one
    expect(result.best).toEqual([{ augmentId: "x", wr: 58, lift: 8, champions: 3 }]);
    expect(result.worst).toEqual([{ augmentId: "x", wr: 58, lift: 8, champions: 3 }]);
  });

  test("not available without champion-specific rates or champions", () => {
    expect(computeRoleAugments({ ...feed, semantics: {} }, ["a"])).toEqual({ available: false, reason: "no-champion-rates" });
    expect(computeRoleAugments(feed, ["nobody"])).toEqual({ available: false, reason: "no-champions" });
  });
});

describe("combo block", () => {
  const feed: ComboFeed = {
    semantics: { "augments[].winRate": { status: "champion-specific" } },
    champions: {
      rumble: {
        winRate: 49.6,
        games: 100000,
        augments: [
          { augmentId: "WeaponOfDestiny", winRate: 54.38, games: 5000 },
          { augmentId: "BEES", winRate: 53.0, games: 20000 },
          { augmentId: "Thin", winRate: 70, games: 100 },
          { augmentId: "KingMe", winRate: 40, games: 3000 },
        ],
      },
    },
  };

  test("the champion's own rate with the augment, its gap to the champion and its rank", () => {
    expect(computeCombo(feed, "rumble", "BEES", { minGames: 400 })).toEqual({
      available: true,
      wr: 53,
      championWr: 49.6,
      lift: 3.4,
      games: 20000,
      rank: 2,
      ranked: 3,
    });
  });

  test("by pick: the augment's rate and rank at each pick, and that pick's best augment", () => {
    const staged: ComboFeed & { champions: Record<string, { augments: { augmentId: string; stages: Record<string, { winRate: number; games: number }> }[] }> } = {
      semantics: feed.semantics,
      champions: {
        rumble: {
          augments: [
            { augmentId: "WeaponOfDestiny", stages: { "1": { winRate: 55.5, games: 3000 } } },
            { augmentId: "BEES", stages: { "1": { winRate: 53.7, games: 8000 }, "3": { winRate: 52.7, games: 5000 } } },
            { augmentId: "Thin", stages: { "3": { winRate: 70, games: 50 } } },
          ],
        },
      },
    };
    expect(computeComboRounds(staged, "rumble", "BEES", { minGames: 400 })).toEqual({
      available: true,
      rounds: [
        { pick: 1, wr: 53.7, rank: 2, ranked: 2, best: { augmentId: "WeaponOfDestiny", wr: 55.5 } },
        { pick: 3, wr: 52.7, rank: 1, ranked: 1, best: { augmentId: "BEES", wr: 52.7 } },
      ],
    });
    expect(computeComboRounds(staged, "rumble", "Nope")).toEqual({ available: false, reason: "no-row" });
  });

  test("not available without champion rates, the champion, or enough games", () => {
    expect(computeCombo({ ...feed, semantics: {} }, "rumble", "BEES")).toEqual({ available: false, reason: "no-champion-rates" });
    expect(computeCombo(feed, "nobody", "BEES")).toEqual({ available: false, reason: "no-champion" });
    expect(computeCombo(feed, "rumble", "Thin", { minGames: 400 })).toEqual({ available: false, reason: "no-row" });
  });
});

describe("guide catalog", () => {
  const fixture: Guide[] = [
    { slug: "old", published: "2026-10-01", patch: "26.20", translations: { en: { title: "Old", description: "d", body: "{{champion:ashe}}" } } },
    {
      slug: "new",
      published: "2026-10-20",
      updated: "2026-10-28",
      patch: "26.21",
      translations: { en: { title: "New", description: "d", body: "{{augment:bees}}" }, de: { title: "Neu", description: "d", body: "x" } },
    },
  ];

  test("lists a language's guides newest first and only in the languages they are written in", () => {
    expect(listGuides("en", fixture).map((g) => g.slug)).toEqual(["new", "old"]);
    expect(listGuides("de", fixture).map((g) => g.slug)).toEqual(["new"]);
    expect(listGuides("ko", fixture)).toEqual([]);
    expect(getGuide("old", "de", fixture)).toBeNull();
    expect(getGuide("new", "de", fixture)?.locales).toEqual(["en", "de"]);
    expect(guideParams(fixture)).toEqual([{ locale: "en", slug: "old" }, { locale: "en", slug: "new" }, { locale: "de", slug: "new" }]);
    expect(guidesMentioning("augment", "bees", "en", fixture).map((g) => g.slug)).toEqual(["new"]);
    expect(guidesMentioning("augment", "bees", "de", fixture)).toEqual([]);
  });

  test("hreflang lists only the guide's languages, x-default the English one", () => {
    expect(languageAlternates("/guides/new", ["en", "de"])).toEqual({
      en: expect.stringContaining("/guides/new"),
      de: expect.stringContaining("/de/guides/new"),
      "x-default": expect.not.stringContaining("/de/"),
    });
    expect(languageAlternates("/guides/x", ["de"])["x-default"]).toContain("/de/guides/x");
  });

  test("Article JSON-LD carries the guide's dates and breadcrumbs", () => {
    const jsonLd = buildGuideJsonLd({
      url: "https://wasfun.lol/guides/new",
      homeUrl: "https://wasfun.lol",
      guidesUrl: "https://wasfun.lol/guides",
      guidesLabel: "Guides",
      title: "New",
      description: "d",
      locale: "en",
      published: "2026-10-20",
      updated: "2026-10-28",
      siteName: "wasfun.lol",
    });
    const graph = jsonLd["@graph"] as Record<string, unknown>[];
    expect(graph.map((n) => n["@type"])).toEqual(["Article", "BreadcrumbList"]);
    expect(graph[0]).toMatchObject({ headline: "New", datePublished: "2026-10-20", dateModified: "2026-10-28", inLanguage: "en" });
  });
});

describe("published guides", () => {
  const augments = new Set<string>(publicJson("augments.json").augments.map((a: { slug: string }) => a.slug));
  const champions = new Set<string>(publicJson("champions.json").champions.map((c: { slug: string }) => c.slug));
  const ROLES = new Set(["assassin", "fighter", "mage", "marksman", "support", "tank"]);

  test("slugs are unique and URL-safe", () => {
    const slugs = GUIDES.map((g) => g.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  for (const guide of GUIDES) {
    test(`${guide.slug}: dates, languages, entities and embeds are valid`, () => {
      expect(guide.published).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (guide.updated) expect(guide.updated >= guide.published).toBe(true);
      // English first: the fallback list for languages without guides links to it
      expect(guide.translations.en).toBeDefined();
      for (const [locale, translation] of Object.entries(guide.translations)) {
        expect(routing.locales).toContain(locale);
        expect(translation!.title.trim()).not.toBe("");
        expect(translation!.description.length).toBeLessThanOrEqual(200);
        const blocks = parseGuideBody(translation!.body);
        const named = mentionedEntities(blocks);
        for (const slug of named.augments) expect(augments, `${locale}: augment ${slug}`).toContain(slug);
        for (const slug of named.champions) expect(champions, `${locale}: champion ${slug}`).toContain(slug);
        for (const block of blocks) {
          if (block.kind !== "embed") continue;
          expect(["role-augments", "combo", "combo-rounds", "video"]).toContain(block.name);
          if (block.name === "video") {
            // YouTube id, then the start and end of the clip in seconds
            expect(block.args).toHaveLength(3);
            expect(block.args[0]).toMatch(/^[A-Za-z0-9_-]{11}$/);
            expect(block.args[1]).toMatch(/^\d+$/);
            expect(block.args[2]).toMatch(/^\d+$/);
            expect(Number(block.args[2])).toBeGreaterThan(Number(block.args[1]));
            continue;
          }
          if (block.name === "combo" || block.name === "combo-rounds") {
            expect(block.args).toHaveLength(2);
            expect(champions, `${locale}: combo champion ${block.args[0]}`).toContain(block.args[0]);
            expect(augments, `${locale}: combo augment ${block.args[1]}`).toContain(block.args[1]);
            continue;
          }
          expect(ROLES).toContain(block.args[0]);
          expect(["best", "worst"]).toContain(block.args[1]);
        }
        // no stray shortcode left unparsed (a typo renders as raw braces)
        expect(JSON.stringify(blocks)).not.toMatch(/\{\{/);
      }
    });

    // Owner, 2026-11-04: a guide states the number or leaves the claim out. See the Guide type.
    test(`${guide.slug}: never assigns the reader homework`, () => {
      const HOMEWORK =
        /practice tool|target dummy|training dummy|test (it|this|them|these) yourself|riot'?s text does not give|練習模式|练习模式|訓練模式|训练模式|練習工具|练习工具|木樁|木桩|自己測|自己测|プラクティス|練習モード|연습 모드/i;
      for (const [locale, translation] of Object.entries(guide.translations)) {
        expect(translation!.body, locale).not.toMatch(HOMEWORK);
        expect(translation!.description, locale).not.toMatch(HOMEWORK);
      }
    });

    test(`${guide.slug}: every language has the same live tables and entities`, () => {
      const shape = (locale: string) => {
        const blocks = parseGuideBody(guide.translations[locale as keyof typeof guide.translations]!.body);
        const named = mentionedEntities(blocks);
        return {
          embeds: blocks.filter((b) => b.kind === "embed"),
          augments: [...named.augments].sort(),
          champions: [...named.champions].sort(),
        };
      };
      const en = shape("en");
      for (const locale of Object.keys(guide.translations)) expect(shape(locale), locale).toEqual(en);
    });
  }
});

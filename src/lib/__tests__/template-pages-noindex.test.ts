import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => Object.assign((key: string) => key, { rich: (key: string) => key, has: () => true }),
  setRequestLocale: () => undefined,
}));

import { generateMetadata as augmentMetadata } from "@/app/[locale]/augments/[slug]/page";
import { generateMetadata as planMetadata } from "@/app/[locale]/champions/[slug]/plan/page";
import { generateMetadata as itemMetadata } from "@/app/[locale]/items/[identifier]/page";
import { sitemapSections } from "@/lib/sitemap/entries";
import { KEPT_BY_SEARCH, augmentHasOwnText, augmentIndexable } from "@/lib/seo/indexing";
import { itemIdentifier, type ItemsFile } from "@/lib/items/catalog";
import { routing } from "@/i18n/routing";

/**
 * AdSense turned the site down a third time on 2026-12-09 ("Meet AdSense
 * program policies"). Owner decision that day: pages whose text is the LoL
 * Wiki's plus our template, in 13 languages, leave Google's index and the
 * sitemap, except those Google already sends visitors to.
 */
const ROOT = process.cwd();
const readJson = <T>(file: string): T => JSON.parse(readFileSync(path.join(ROOT, file), "utf-8")) as T;

type Augment = { slug: string; augmentId?: string; wikiDescription?: string; availability?: { status?: string } };
const augments = readJson<{ augments: Augment[] }>("public/data/augments.json").augments;
const items = readJson<ItemsFile>("public/data/items.json");
const champions = readJson<{ champions: { slug: string }[] }>("public/data/champions.json").champions;

const withText = augments.find((a) => augmentHasOwnText(a))!;
const liveTemplate = augments.find((a) => a.availability?.status === "confirmed_live" && !augmentIndexable(a))!;
const notLive = augments.find((a) => a.availability?.status !== "confirmed_live" && !augmentIndexable(a))!;
const exclusiveIds = new Set(items.mayhemExclusive.flatMap((i) => itemIdentifier(i) ?? []));
const srItem = items.items.find((i) => !i.slug && i.id != null && !exclusiveIds.has(String(i.id)) && !KEPT_BY_SEARCH.has(`/items/${i.id}`))!;
const exclusiveItem = items.mayhemExclusive.find((i) => itemIdentifier(i))!;
const planChampion = champions.find((c) => !KEPT_BY_SEARCH.has(`/champions/${c.slug}/plan`))!;

const params = <T extends object>(value: T) => ({ params: Promise.resolve({ locale: "ko", ...value }) });

describe("data-template pages stay out of Google's index", () => {
  test("the fixtures exist in the current data", () => {
    expect(withText && liveTemplate && notLive && srItem && exclusiveItem && planChampion).toBeTruthy();
  });

  test("an augment page with our own key points is indexed", async () => {
    expect((await augmentMetadata(params({ slug: withText.slug }))).robots).toBeUndefined();
  });

  test("a live augment page with only wiki text and template is noindex but followed", async () => {
    expect((await augmentMetadata(params({ slug: liveTemplate.slug }))).robots).toMatchObject({ index: false, follow: true });
  });

  test("a removed or disabled augment's page is noindex, even if it once received search clicks", async () => {
    expect((await augmentMetadata(params({ slug: notLive.slug }))).robots).toMatchObject({ index: false, follow: true });
    const retiredKept = augments.filter(
      (a) => a.availability?.status !== "confirmed_live" && KEPT_BY_SEARCH.has(`/augments/${a.slug}`),
    );
    expect(retiredKept.length).toBeGreaterThan(0);
    for (const aug of retiredKept) {
      expect(augmentIndexable(aug), aug.slug).toBe(false);
      expect((await augmentMetadata(params({ slug: aug.slug }))).robots).toMatchObject({ index: false, follow: true });
    }
  });

  test("a champion Plan tab is noindex", async () => {
    expect((await planMetadata(params({ slug: planChampion.slug }))).robots).toMatchObject({ index: false, follow: true });
  });

  test("a Summoner's Rift item page is noindex; a Mayhem item page is indexed", async () => {
    expect((await itemMetadata(params({ identifier: String(srItem.id) }))).robots).toMatchObject({ index: false, follow: true });
    expect((await itemMetadata(params({ identifier: itemIdentifier(exclusiveItem)! }))).robots).toBeUndefined();
  });

  test("the sitemap lists exactly the indexable augment pages and no unkept Plan tab", async () => {
    const sections = await sitemapSections();
    const route = (url: string) => new URL(url).pathname.replace(/^\/[a-z]{2}(-[A-Z]{2})?(?=\/|$)/, "");
    const augmentRoutes = new Set(sections.augments.map((e) => route(e.url)));
    expect([...augmentRoutes].sort()).toEqual(augments.filter(augmentIndexable).map((a) => `/augments/${a.slug}`).sort());
    expect(sections.augments).toHaveLength(augmentRoutes.size * routing.locales.length);
    const plans = sections.champions.map((e) => route(e.url)).filter((p) => p.endsWith("/plan"));
    expect(plans.every((p) => KEPT_BY_SEARCH.has(p))).toBe(true);
  });

  test("every kept path names a page that exists", () => {
    const slugs = new Set(augments.map((a) => a.slug));
    const champs = new Set(champions.map((c) => c.slug));
    for (const p of KEPT_BY_SEARCH) {
      const [, section, id, tab] = p.split("/");
      if (section === "augments") expect(slugs.has(id), p).toBe(true);
      else if (section === "champions") expect(champs.has(id) && tab === "plan", p).toBe(true);
      else expect(section, p).toBe("items");
    }
  });
});

describe("LoL Wiki text carries its licence", () => {
  test("every language has the attribution line, naming CC BY-SA", () => {
    for (const locale of routing.locales) {
      const messages = readJson<{ augments: Record<string, string> }>(`messages/${locale}.json`);
      expect(messages.augments.detailWikiLicense, locale).toContain("CC BY-SA");
    }
  });

  test("the augment page puts it under each block of wiki text", () => {
    const source = readFileSync(path.join(ROOT, "src/app/[locale]/augments/[slug]/page.tsx"), "utf-8");
    const blocks = source.match(/<WikiText /g) ?? [];
    const notices = source.match(/<WikiLicense /g) ?? [];
    expect(blocks.length).toBeGreaterThan(0);
    expect(notices).toHaveLength(blocks.length);
  });
});

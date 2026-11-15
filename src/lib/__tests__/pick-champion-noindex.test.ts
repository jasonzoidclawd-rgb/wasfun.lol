import { describe, expect, test, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: () => undefined,
}));

import { generateMetadata } from "@/app/[locale]/pick/[slug]/page";
import { sitemapEntries } from "@/lib/sitemap/entries";

/**
 * One Pick screen per champion and language (2,249 URLs) drew no search
 * impressions at all (Search Console 2026-10-25 to 11-10) while Google crawled
 * the site a few dozen pages a day. They stay usable and linked, but out of the
 * index, so the crawl goes to the augment pages that earn the clicks.
 */
describe("per-champion Pick screens stay out of search", () => {
  test("each one is noindex but still followed", async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: "zh-TW", slug: "ahri" }) });
    expect(meta.robots).toMatchObject({ index: false, follow: true });
    expect(meta.title).toBeDefined();
  });

  test("the sitemap lists the Pick screen once per language, no champion pages", async () => {
    const paths = (await sitemapEntries()).map((entry) => new URL(entry.url).pathname.replace(/^\/[a-z]{2}(-[A-Z]{2})?(?=\/|$)/, ""));
    expect(paths.filter((p) => p.startsWith("/pick/"))).toEqual([]);
    expect(paths.filter((p) => p === "/pick")).toHaveLength(13);
  });
});

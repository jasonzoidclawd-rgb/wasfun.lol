import { describe, expect, test } from "vitest";
import { routing } from "@/i18n/routing";
import { languageLinks } from "@/lib/i18n/language-links";

describe("footer language links", () => {
  test("one plain link per language, to the same page, on the URL the sitemap and canonical use", () => {
    const links = languageLinks("/champions/ahri");
    expect(links.map((link) => link.locale)).toEqual([...routing.locales]);
    const href = Object.fromEntries(links.map((link) => [link.locale, link.href]));
    // English has no prefix: /en/... would answer with a redirect
    expect(href.en).toBe("/champions/ahri");
    expect(href["zh-TW"]).toBe("/zh-TW/champions/ahri");
    expect(href.pl).toBe("/pl/champions/ahri");
  });

  test("the home page links to each language's home", () => {
    const href = Object.fromEntries(languageLinks("/").map((link) => [link.locale, link.href]));
    expect(href.en).toBe("/");
    expect(href.ko).toBe("/ko");
  });

  test("a guide is written in some languages only, so its page links to each language's guide list", () => {
    const links = languageLinks("/guides/dr-mundo-bees");
    expect(links.every((link) => link.path === "/guides")).toBe(true);
    expect(links.find((link) => link.locale === "ja")?.href).toBe("/ja/guides");
    // the list itself exists everywhere
    expect(languageLinks("/guides").find((link) => link.locale === "ja")?.href).toBe("/ja/guides");
  });
});

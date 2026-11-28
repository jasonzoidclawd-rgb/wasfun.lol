import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { routing } from "@/i18n/routing";
import { languageLinks, languageSwitchPath } from "@/lib/i18n/language-links";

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

describe("the navbar's language menu", () => {
  // A guide in English only had no German page, and the menu sent readers to
  // /de/guides/dr-mundo-bees, a 404 (Neon audit A5).
  test("switches through the same paths as the footer links", () => {
    const navbar = readFileSync(path.join(process.cwd(), "src/components/ui/Navbar.tsx"), "utf-8");
    expect(navbar).toContain("languageSwitchPath(pathname)");
    expect(navbar).not.toMatch(/router\.replace\(`\$\{pathname\}/);
    expect(languageSwitchPath("/guides/dr-mundo-bees")).toBe("/guides");
    expect(languageSwitchPath("/champions/ahri")).toBe("/champions/ahri");
    expect(languageSwitchPath("")).toBe("/");
  });
});

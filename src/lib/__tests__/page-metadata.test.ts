import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { routing } from "@/i18n/routing";
import { DEFAULT_OG_IMAGE, openGraphLocale, pageMetadata } from "@/lib/seo/page-metadata";
import { languageAlternates, localizedUrl } from "@/lib/site";

const APP_DIR = path.join(process.cwd(), "src/app/[locale]");

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return pageFiles(full);
    return entry === "page.tsx" ? [full] : [];
  });
}

describe("pageMetadata", () => {
  const meta = pageMetadata({
    locale: "zh-TW",
    path: "/champions/ahri",
    title: "阿璃",
    description: "描述",
  });

  test("canonical and og:url are the page itself, in its own language", () => {
    expect(meta.alternates?.canonical).toBe(localizedUrl("/champions/ahri", "zh-TW"));
    expect((meta.openGraph as { url?: string }).url).toBe(localizedUrl("/champions/ahri", "zh-TW"));
  });

  test("keeps the share image, site name and type that a bare openGraph object drops", () => {
    const og = meta.openGraph as { images?: unknown[]; siteName?: string; type?: string };
    expect(og.images).toEqual([DEFAULT_OG_IMAGE]);
    expect(og.siteName).toBe("wasfun.lol");
    expect(og.type).toBe("website");
    expect((meta.twitter as { images?: unknown[] }).images).toEqual([DEFAULT_OG_IMAGE.url]);
  });

  test("og:locale uses language_TERRITORY and lists every other language", () => {
    const og = meta.openGraph as { locale?: string; alternateLocale?: string[] };
    expect(og.locale).toBe("zh_TW");
    expect(og.alternateLocale).toHaveLength(routing.locales.length - 1);
    expect(og.alternateLocale).not.toContain("zh_TW");
    for (const locale of routing.locales) expect(openGraphLocale(locale)).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
  });

  test("a page without its own description leaves the layout's in place", () => {
    const bare = pageMetadata({ locale: "en", path: "/terms", title: "Terms" });
    expect("description" in bare).toBe(false);
    expect("description" in (bare.openGraph as object)).toBe(false);
  });
});

describe("hreflang alternates", () => {
  test("cover every language plus x-default on the unprefixed English URL", () => {
    const alternates = languageAlternates("/tier-list");
    for (const locale of routing.locales) expect(alternates[locale]).toBe(localizedUrl("/tier-list", locale));
    expect(alternates["x-default"]).toBe(localizedUrl("/tier-list", "en"));
  });
});

describe("every localized page builds its metadata through pageMetadata", () => {
  // A page that writes its own metadata object inherits the layout's og:url
  // (the home page) and loses the share image; redirect-only and private pages
  // have no metadata of their own.
  const files = pageFiles(APP_DIR);

  test("finds the page files", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  for (const file of files) {
    const own = readFileSync(file, "utf8");
    if (!/generateMetadata|export const metadata/.test(own)) continue;
    // a route that shares its page with another (champions/[slug] and its /pool)
    // builds the metadata in a sibling module
    const shared = [...own.matchAll(/from "(\.\.?\/[^"]+)"/g)].map((match) => {
      const base = path.resolve(path.dirname(file), match[1]);
      return [".tsx", ".ts"].map((ext) => base + ext).find((candidate) => existsSync(candidate));
    });
    const source = [own, ...shared.flatMap((candidate) => (candidate ? [readFileSync(candidate, "utf8")] : []))].join("\n");
    test(path.relative(APP_DIR, file), () => {
      expect(source).toMatch(/pageMetadata\(/);
      expect(source).not.toMatch(/openGraph:/);
    });
  }
});

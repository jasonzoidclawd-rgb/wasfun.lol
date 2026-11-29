/**
 * Gear affiliate links (owner decision 2026-11-28: try affiliate links for 60
 * days). Off unless NEXT_PUBLIC_WASFUN_AFFILIATE is "on"; only https links on
 * Amazon or Shopee Taiwan hosts show, each marked sponsored, and the block
 * always carries the disclosure. Copy lives in all 13 languages.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { affiliateLink, gearLinks, type GearItem } from "@/lib/affiliate/config";
import { affiliateEnabled } from "@/lib/plans/flags";
import gear from "@/lib/affiliate/gear.json";
import locales from "@/i18n/locales.json";

afterEach(() => vi.unstubAllEnvs());

const ITEMS: GearItem[] = [
  { id: "mouse", label: "Mouse X", url: "https://amzn.to/abc123" },
  { id: "headset", label: "Headset Y", url: "https://s.shopee.tw/xyz", locales: ["zh-TW"] },
  { id: "bad", label: "Bad", url: "https://evil.example/amzn.to/abc" },
];

describe("affiliateLink: only https links on allowed shop hosts", () => {
  test.each([
    "https://amzn.to/abc123",
    "https://www.amazon.com/dp/B000000000?tag=wasfun-20",
    "https://www.amazon.co.jp/dp/B000000000?tag=wasfun-22",
    "https://s.shopee.tw/AbC123",
    "https://shopee.tw/product/1/2",
  ])("accepts %s", (url) => expect(affiliateLink(url)).toBe(new URL(url).toString()));

  test.each([
    undefined,
    "",
    "http://amzn.to/abc",
    "https://amzn.to/",
    "https://amzn.to.evil.example/abc",
    "https://user:pass@amzn.to/abc",
    "https://amzn.to:8443/abc",
    "javascript:alert(1)",
  ])("rejects %s", (url) => expect(affiliateLink(url)).toBeNull());
});

describe("gearLinks", () => {
  test("shows nothing while the flag is off", () => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_AFFILIATE", "");
    expect(affiliateEnabled()).toBe(false);
    expect(gearLinks("en", ITEMS)).toEqual([]);
  });

  test("with the flag on, keeps valid links for the visitor's language only", () => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_AFFILIATE", "on");
    expect(gearLinks("en", ITEMS).map((g) => g.id)).toEqual(["mouse"]);
    expect(gearLinks("zh-TW", ITEMS).map((g) => g.id)).toEqual(["mouse", "headset"]);
  });

  test("the checked-in list names only allowed links", () => {
    for (const item of gear as GearItem[]) expect(affiliateLink(item.url), item.id).not.toBeNull();
  });
});

describe("copy", () => {
  test("every language has the gear heading, intro and disclosure", () => {
    for (const { code } of locales.locales as { code: string }[]) {
      const m = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${code}.json`), "utf8"));
      for (const key of ["gearTitle", "gearIntro", "gearDisclosure"]) expect(m.about?.[key], `${code} ${key}`).toBeTruthy();
    }
  });

  test("the About page marks every gear link sponsored and shows the disclosure with it", () => {
    const page = readFileSync(path.join(process.cwd(), "src/components/legal/GearLinks.tsx"), "utf8");
    expect(page).toContain('rel="sponsored noopener noreferrer"');
    expect(page).toContain('t("gearDisclosure")');
  });
});

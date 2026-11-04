/**
 * The Donate button: off unless the owner flips NEXT_PUBLIC_WASFUN_DONATE to
 * "on" AND NEXT_PUBLIC_DONATE_URL is an allowed https tip-jar link. Copy lives
 * in all 13 languages.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("next-intl", () => ({ useTranslations: () => (k: string) => k }));

import { DonateButton } from "@/components/ui/DonateButton";
import { donateHref, donateLink } from "@/lib/donate/config";
import { donateEnabled } from "@/lib/plans/flags";
import locales from "@/i18n/locales.json";

afterEach(() => vi.unstubAllEnvs());

const KOFI = "https://ko-fi.com/wasfun";

describe("donateLink: only allowed https tip-jar links", () => {
  test.each([
    KOFI,
    "https://www.buymeacoffee.com/wasfun",
    "https://paypal.me/wasfun",
    "https://github.com/sponsors/someone",
    "https://p.ecpay.com.tw/ABC123",
  ])("accepts %s", (url) => {
    expect(donateLink(url)).toBe(url);
  });

  test.each([
    undefined,
    "",
    "   ",
    "not a url",
    "http://ko-fi.com/wasfun",
    "https://ko-fi.com",
    "https://ko-fi.com/",
    "https://ko-fi.com.evil.example/wasfun",
    "https://evil.example/ko-fi.com/wasfun",
    "https://user:pass@ko-fi.com/wasfun",
    "https://ko-fi.com:8443/wasfun",
    "https://github.com/jasonzoidclawd-rgb/wasfun.lol",
    "javascript:alert(1)",
  ])("rejects %s", (url) => {
    expect(donateLink(url as string | undefined)).toBeNull();
  });
});

describe("donate flag: off unless exactly \"on\" and a valid link is set", () => {
  test("unset, \"true\" or a bad link keeps the button hidden", () => {
    vi.stubEnv("NEXT_PUBLIC_DONATE_URL", KOFI);
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", undefined as unknown as string);
    expect([donateEnabled(), donateHref()]).toEqual([false, null]);
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", "true");
    expect([donateEnabled(), donateHref()]).toEqual([false, null]);
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", "on");
    vi.stubEnv("NEXT_PUBLIC_DONATE_URL", "http://ko-fi.com/wasfun");
    expect(donateHref()).toBeNull();
    expect(renderToStaticMarkup(createElement(DonateButton))).toBe("");
  });

  test("on with a valid link renders one external link that opens a new tab", () => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", "on");
    vi.stubEnv("NEXT_PUBLIC_DONATE_URL", KOFI);
    const html = renderToStaticMarkup(createElement(DonateButton));
    expect(html).toContain(`href="${KOFI}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("donate");
  });

  test("production default: nothing in the repo turns it on", () => {
    const root = process.cwd();
    for (const f of [".env", ".env.production", "vercel.json"]) {
      let text = "";
      try {
        text = readFileSync(path.join(root, f), "utf8");
      } catch {
        continue;
      }
      expect(text).not.toMatch(/NEXT_PUBLIC_WASFUN_DONATE\s*=\s*"?on/);
    }
  });
});

describe("donate copy in every language", () => {
  const codes = (locales.locales as Array<{ code: string }>).map((l) => l.code);
  test.each(codes)("%s has the button label, the joke and the free note", (code) => {
    const m = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${code}.json`), "utf8"));
    for (const v of [m.nav.donate, m.nav.donateHint, m.footer.donateFree]) {
      expect(typeof v).toBe("string");
      expect(v.trim().length).toBeGreaterThan(0);
      expect(v).not.toMatch(/\d+\s*games/i);
    }
    // the header label stays short enough for the desktop header
    expect([...m.nav.donate].length).toBeLessThanOrEqual(10);
  });
});

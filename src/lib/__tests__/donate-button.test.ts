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
vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/" }));

import { DonateButton, DonateFloat } from "@/components/ui/DonateButton";
import { MUMMY_GRID, MummySprite } from "@/components/ui/MummySprite";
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
    expect(renderToStaticMarkup(createElement(DonateFloat))).toBe("");
  });

  test("on with a valid link renders one external link that opens a new tab", () => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", "on");
    vi.stubEnv("NEXT_PUBLIC_DONATE_URL", KOFI);
    const html = renderToStaticMarkup(createElement(DonateButton));
    expect(html).toContain(`href="${KOFI}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("donate");
    expect(html.match(/<a /g)).toHaveLength(1);
    // the hover bubble names the joke, the free note and where the link leaves to
    expect(html).toContain("donateHint");
    expect(html).toContain("donateNote");
    expect(html).toContain("ko-fi.com");
    expect(html).toContain('aria-label="donate: donateHint"');
    expect(html).not.toContain("title=");
  });

  test("the corner mascot is a button that opens the bubble first: no outbound link until then", () => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", "on");
    vi.stubEnv("NEXT_PUBLIC_DONATE_URL", KOFI);
    const html = renderToStaticMarkup(createElement(DonateFloat));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="donate-bubble"');
    expect(html).toContain('aria-label="donate: donateHint"');
    expect(html).not.toContain("href=");
  });

  test("the mascot is one decorative inline SVG on a pixel grid, with no image request", () => {
    const html = renderToStaticMarkup(createElement(MummySprite));
    expect(html).toContain('aria-hidden="true"');
    // the header slot the old seal used: 52 x 36, so the header does not shift
    expect(MUMMY_GRID).toEqual({ width: 52, height: 36 });
    expect(html).toContain(`viewBox="0 0 ${MUMMY_GRID.width} ${MUMMY_GRID.height}"`);
    expect(html).not.toMatch(/<image|href=|url\(/);
    for (const part of ["mm-still", "mm-eyes", "mm-hope", "mm-coin", "mm-reach", "mm-flap-a", "mm-flap-b", "mm-fly-a", "mm-fly-b"]) {
      expect(html).toContain(`class="${part}"`);
    }
    // every rect sits on whole grid pixels inside the 52 x 36 box, in every pose
    for (const variant of ["a", "b", "c"] as const) {
      const pose = renderToStaticMarkup(createElement(MummySprite, { variant }));
      for (const m of pose.matchAll(/x="([^"]+)" y="([^"]+)" width="([^"]+)"/g)) {
        const [x, y, w] = m.slice(1, 4).map(Number);
        expect([x, y, w].every(Number.isInteger)).toBe(true);
        expect(x >= 0 && y >= 0 && x + w <= MUMMY_GRID.width && y < MUMMY_GRID.height).toBe(true);
      }
      expect(pose).not.toContain('fill="undefined"');
    }
  });

  test("mascot motion stops under prefers-reduced-motion", () => {
    const css = readFileSync(path.join(process.cwd(), "src/styles/globals.css"), "utf8");
    const block = css.slice(css.indexOf(".donate-bubble {"));
    expect(block).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.mummy-sprite \*[^}]*\.donate-bubble \{ animation: none; \}/);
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
  test.each(codes)("%s has the button label, the joke, the free note and the bubble buttons", (code) => {
    const m = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${code}.json`), "utf8"));
    for (const v of [m.nav.donate, m.nav.donateHint, m.nav.donateNote, m.nav.donateCta, m.nav.donateLater]) {
      expect(typeof v).toBe("string");
      expect(v.trim().length).toBeGreaterThan(0);
      expect(v).not.toMatch(/\d+\s*games/i);
    }
    // the header label stays short enough for the desktop header
    expect([...m.nav.donate].length).toBeLessThanOrEqual(10);
    // the bubble's two buttons each stay on one line on a 360 px phone
    expect([...m.nav.donateCta].length).toBeLessThanOrEqual(24);
    expect([...m.nav.donateLater].length).toBeLessThanOrEqual(18);
  });
});

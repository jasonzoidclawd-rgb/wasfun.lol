/**
 * The Donate button: on with the owner's Ko-fi page unless
 * NEXT_PUBLIC_WASFUN_DONATE is "off"; NEXT_PUBLIC_DONATE_URL may replace the
 * link with another allowed https tip-jar link. Copy lives in all 13 languages.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("next-intl", () => ({ useTranslations: () => (k: string) => k }));
vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/" }));

import { DonateButton, DonateFloat } from "@/components/ui/DonateButton";
import { MUMMY_FRAME, MummySprite } from "@/components/ui/MummySprite";
import { donateHref, donateLink, OWNER_DONATE_URL } from "@/lib/donate/config";
import { donateEnabled } from "@/lib/plans/flags";
import locales from "@/i18n/locales.json";

afterEach(() => vi.unstubAllEnvs());

const globalsCss = () => readFileSync(path.join(process.cwd(), "src/styles/globals.css"), "utf8");
/** The mascot's CSS, written by scripts/draw_donate_mascot.py between its markers. */
const mascotCss = () => {
  const css = globalsCss();
  const [start, end] = [css.indexOf("/* mascot:frames:start"), css.indexOf("/* mascot:frames:end */")];
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return css.slice(start, end);
};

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

describe("donate: on with the owner's Ko-fi unless switched off", () => {
  test("by default the button goes to the owner's Ko-fi page (owner decision 2026-11-26)", () => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", undefined as unknown as string);
    vi.stubEnv("NEXT_PUBLIC_DONATE_URL", undefined as unknown as string);
    expect(OWNER_DONATE_URL).toBe("https://ko-fi.com/thanksforyoursupport");
    expect([donateEnabled(), donateHref()]).toEqual([true, OWNER_DONATE_URL]);
  });

  test("\"off\" hides it; an environment link replaces the default; a bad one hides it", () => {
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", "off");
    expect([donateEnabled(), donateHref()]).toEqual([false, null]);
    expect(renderToStaticMarkup(createElement(DonateButton))).toBe("");
    expect(renderToStaticMarkup(createElement(DonateFloat))).toBe("");
    vi.stubEnv("NEXT_PUBLIC_WASFUN_DONATE", "on");
    vi.stubEnv("NEXT_PUBLIC_DONATE_URL", KOFI);
    expect(donateHref()).toBe(KOFI);
    vi.stubEnv("NEXT_PUBLIC_DONATE_URL", "http://ko-fi.com/wasfun");
    expect(donateHref()).toBeNull();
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

  test("the mascot is one decorative sprite: every frame whole, inside one small sheet", () => {
    expect(renderToStaticMarkup(createElement(MummySprite))).toBe('<span aria-hidden="true" class="mummy-sprite"></span>');
    // the header slot the old seal used: 52 x 36, so the header does not shift
    expect(MUMMY_FRAME).toEqual({ width: 52, height: 36 });
    const sheet = readFileSync(path.join(process.cwd(), "src/styles/mascot/mummy-sheet.png"));
    const [w, h] = [sheet.readUInt32BE(16), sheet.readUInt32BE(20)]; // PNG IHDR
    expect(h).toBe(MUMMY_FRAME.height);
    expect(w % MUMMY_FRAME.width).toBe(0);
    expect(sheet.length).toBeLessThan(8 * 1024);
    const block = mascotCss();
    expect(block).toContain(`width: ${MUMMY_FRAME.width}px; height: ${MUMMY_FRAME.height}px;`);
    expect(block).toContain(`url("./mascot/mummy-sheet.png")`);
    expect(block).toContain(`/ ${w}px ${h}px no-repeat`);
    expect(block).toContain("image-rendering: pixelated");
    // every frame a keyframe or the still shows starts on a frame edge inside the sheet
    const shown = [...block.matchAll(/(?:background-position: |url\("[^"]+"\) )(-?\d+)px 0/g)].map((m) => Number(m[1]));
    expect(shown.length).toBeGreaterThan(30);
    for (const x of shown) {
      expect(x <= 0 && x % MUMMY_FRAME.width === 0 && MUMMY_FRAME.width - x <= w).toBe(true);
    }
    // hovering plays the startle once, then the coin loop
    expect(block).toMatch(/\.mascot-host:is\(:hover, :focus-visible, \[data-happy\]\) \.mummy-sprite \{ animation: mm-hope-in \d+ms steps\(1, end\) forwards, mm-hope \d+ms steps\(1, end\) \d+ms infinite; \}/);
  });

  test("mascot motion stops under prefers-reduced-motion", () => {
    expect(mascotCss()).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.mummy-sprite, \.mascot-host:is\(:hover, :focus-visible, \[data-happy\]\) \.mummy-sprite \{ animation: none; \}/,
    );
    expect(globalsCss()).toContain("@media (prefers-reduced-motion: reduce) { .donate-bubble { animation: none; } }");
  });

  test("the committed default link passes the same host check as any other", () => {
    expect(donateLink(OWNER_DONATE_URL)).toBe(OWNER_DONATE_URL);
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

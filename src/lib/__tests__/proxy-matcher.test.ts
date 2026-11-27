import { describe, expect, test } from "vitest";
// Next's own compiler for `config.matcher`, so this checks the paths Next really runs the proxy on.
import { getMiddlewareMatchers } from "next/dist/build/analysis/get-page-static-info.js";
import { config } from "@/proxy";
import { routing } from "@/i18n/routing";

const matchers = getMiddlewareMatchers(config.matcher, {} as never);
const runs = (path: string) => matchers.some((m: { regexp: string }) => new RegExp(m.regexp).test(path));

describe("the paths the proxy runs on", () => {
  // A patch note's version has a dot, which the page matcher skips (it stands for a
  // file). /en/patch-notes/26.22 answered 200 instead of redirecting to the
  // unprefixed URL, and www.wasfun.lol served it without redirecting (Neon audit A2).
  test("every patch note, in every language", () => {
    expect(runs("/patch-notes/26.22")).toBe(true);
    for (const locale of routing.locales) expect(runs(`/${locale}/patch-notes/26.22`), locale).toBe(true);
    expect(runs("/en/augments")).toBe(true);
  });

  test("not files", () => {
    expect(runs("/og.png")).toBe(false);
    expect(runs("/_next/static/chunks/app.js")).toBe(false);
  });
});

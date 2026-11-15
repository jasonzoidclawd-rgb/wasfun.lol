import { describe, expect, test } from "vitest";
import { NextRequest } from "next/server";
import proxy from "@/proxy";

/**
 * Cloudflare never caches a response that sets a cookie. next-intl used to set
 * NEXT_LOCALE on every page whose language differed from the request's
 * Accept-Language, and a crawler sends none, so Googlebot was answered by the
 * Mac mini on every localized page (measured 2026-11-13: BYPASS +
 * set-cookie). Unprefixed English paths also redirected by Accept-Language,
 * which is why the cache rule had to skip them. Only the bare home page still
 * picks a language for a first-time visitor.
 */
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const get = (url: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(url, { headers: { "user-agent": GOOGLEBOT, ...headers } }));

describe("page responses are cacheable by Cloudflare", () => {
  test.each([
    ["https://wasfun.lol/zh-TW/augments/bees", {}],
    ["https://wasfun.lol/zh-TW/augments/bees", { "accept-language": "en-US,en;q=0.9" }],
    ["https://wasfun.lol/ko/champions/ahri", {}],
    ["https://wasfun.lol/augments/bees", {}],
    ["https://wasfun.lol/augments/bees", { "accept-language": "zh-TW,zh;q=0.9" }],
    ["https://wasfun.lol/augments/bees", { cookie: "NEXT_LOCALE=ko" }],
  ])("%s %j: no cookie, no redirect", async (url, headers) => {
    const response = await get(url, headers);
    expect(response.headers.get("set-cookie") ?? "").not.toContain("NEXT_LOCALE");
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
  });

  test("the bare home page still sends a first-time visitor to their language", async () => {
    const response = await get("https://wasfun.lol/", { "accept-language": "zh-TW,zh;q=0.9" });
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/zh-TW");
  });

  test("the home page keeps a language the visitor picked", async () => {
    const response = await get("https://wasfun.lol/", { "accept-language": "zh-TW,zh;q=0.9", cookie: "NEXT_LOCALE=en" });
    expect(response.headers.get("location")).toBeNull();
  });
});

import { describe, expect, test } from "vitest";
import { NextRequest } from "next/server";
import proxy from "@/proxy";

/**
 * Owner-only pages under /admin (not locale-routed) must reach their own route:
 * the language middleware rewrote /admin/offer-odds into a locale path that has
 * no page, so the owner saw a 404 (found 2026-12-09 in next dev). They are never
 * cached or indexed.
 */
describe("owner-only admin pages", () => {
  test.each(["/admin/vitals", "/admin/offer-odds"])("%s skips the language middleware and is private", async (path) => {
    const response = await proxy(new NextRequest(`https://wasfun.lol${path}`));
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});

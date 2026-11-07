import { describe, expect, test } from "vitest";
import robots from "@/app/robots";

const disallow = [robots().rules].flat().flatMap((rule) => [rule.disallow ?? []].flat());

describe("robots.txt", () => {
  test("keeps crawlers off the router's page-data requests", () => {
    expect(disallow).toEqual(expect.arrayContaining(["/*?_rsc=", "/*&_rsc="]));
  });

  test("disallows account and admin under every language prefix", () => {
    expect(disallow).toEqual(expect.arrayContaining(["/account", "/admin", "/tr/account", "/zh-TW/admin"]));
  });

  test("never blocks the static assets pages need to render", () => {
    expect(disallow.some((path) => path.startsWith("/_next"))).toBe(false);
  });
});

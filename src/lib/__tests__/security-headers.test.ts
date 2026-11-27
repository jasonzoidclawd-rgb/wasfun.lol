import { describe, expect, test } from "vitest";
import nextConfig, { SECURITY_HEADERS } from "../../../next.config";

// Red-team run 2026-11-27: no security header on any page, so /account and
// /admin/vitals could be framed by another site.
describe("security headers", () => {
  const byKey = new Map(SECURITY_HEADERS.map((h) => [h.key.toLowerCase(), h.value]));

  test("no other site may frame a page", () => {
    expect(byKey.get("content-security-policy")).toBe("frame-ancestors 'self'");
    expect(byKey.get("x-frame-options")).toBe("SAMEORIGIN");
  });

  test("the CSP carries no script rule that could blank the page", () => {
    expect(byKey.get("content-security-policy")).not.toMatch(/script-src|default-src/);
  });

  test("sniffing, referrer and HTTPS are pinned", () => {
    expect(byKey.get("x-content-type-options")).toBe("nosniff");
    expect(byKey.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(byKey.get("strict-transport-security")).toBe("max-age=31536000");
  });

  test("every path gets them and Next.js is not announced", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers!();
    expect(rules).toEqual([{ source: "/:path*", headers: SECURITY_HEADERS }]);
  });
});

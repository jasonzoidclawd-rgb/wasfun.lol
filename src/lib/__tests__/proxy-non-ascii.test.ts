import { describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next-intl/middleware", () => ({ default: () => () => undefined }));

describe("paths no route can have", () => {
  test("a path with characters outside ASCII is recognised, encoded or not", async () => {
    const { isNonAsciiPath } = await import("@/proxy");
    expect(isNonAsciiPath("/sitemap.xml%EF%BC%8C%E4%BB%A5%E5%8F%8A")).toBe(true);
    expect(isNonAsciiPath("/augments/%E4%BB%A5")).toBe(true);
    expect(isNonAsciiPath("/augments/以")).toBe(true);
    expect(isNonAsciiPath("/augments/bad%E4")).toBe(true);
    expect(isNonAsciiPath("/zh-TW/augments/jeweled-gauntlet")).toBe(false);
    expect(isNonAsciiPath("/patch-notes/26.22")).toBe(false);
  });

  test("answers 404 before any page renders (Vercel 500s on them otherwise)", async () => {
    const { default: proxy, config } = await import("@/proxy");
    const response = await proxy(new NextRequest("https://wasfun.lol/sitemap.xml%EF%BC%8C%E4%BB%A5%E5%8F%8A"));
    expect(response.status).toBe(404);
    // a dotted path skips the page matcher, so the encoded-byte one must still reach the proxy
    const encoded = new RegExp(`^${config.matcher[2]}$`);
    expect(encoded.test("/sitemap.xml%EF%BC%8C")).toBe(true);
    expect(encoded.test("/augments/jeweled-gauntlet")).toBe(false);
  });
});

import { afterEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

const intl = vi.fn(() => undefined);
vi.mock("next-intl/middleware", () => ({ default: () => intl }));

const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  intl.mockClear();
});

describe("sitemap and robots.txt fetches", () => {
  test("the files a crawler asks for are recognised", async () => {
    const { isCrawlFile } = await import("@/proxy");
    for (const path of ["/robots.txt", "/sitemap.xml", "/sitemaps/pages.xml", "/sitemaps/champions.xml"]) expect(isCrawlFile(path)).toBe(true);
    for (const path of ["/", "/champions/ahri", "/sitemaps/pages.xml/extra", "/og.png", "/zh-TW/sitemap.xml"]) expect(isCrawlFile(path)).toBe(false);
  });

  test("each fetch leaves one line in the web log and is served untouched", async () => {
    vi.stubEnv("WASFUN_CLIENT_IP_HEADER", "cf-connecting-ip");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { default: proxy } = await import("@/proxy");
    const response = await proxy(
      new NextRequest("https://wasfun.lol/sitemaps/pages.xml", { headers: { "user-agent": GOOGLEBOT, "cf-connecting-ip": "66.249.66.1" } }),
    );
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie")).toBeNull();
    // the language middleware would redirect or set a cookie: these files have no language
    expect(intl).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0][0]);
    expect(line.startsWith("crawl-file ")).toBe(true);
    const entry = JSON.parse(line.slice("crawl-file ".length));
    expect(entry).toMatchObject({ path: "/sitemaps/pages.xml", ip: "66.249.66.1", ua: GOOGLEBOT });
    expect(Number.isNaN(Date.parse(entry.at))).toBe(false);
  });

  test("the proxy runs on them: the page matcher skips every dotted path", async () => {
    const { config } = await import("@/proxy");
    const matches = (path: string) => config.matcher.some((pattern) => new RegExp(`^${pattern.replace(":path*", ".*")}$`).test(path));
    for (const path of ["/robots.txt", "/sitemap.xml", "/sitemaps/pages.xml"]) expect(matches(path)).toBe(true);
    expect(matches("/og.png")).toBe(false);
  });

  test("www answers with the bare domain's file, like every page", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { default: proxy } = await import("@/proxy");
    const response = await proxy(new NextRequest("https://www.wasfun.lol/sitemap.xml", { headers: { host: "www.wasfun.lol" } }));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://wasfun.lol/sitemap.xml");
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { OverlayDownloadButtons, visitorPlatform } from "@/components/overlay/OverlayDownloadButtons";
import type { OverlayPlatform } from "@/lib/api/downloads";

const labels = {
  windows: { label: "Download for Windows", note: "Windows 10 or 11" },
  mac: { label: "Download for Mac", note: "Apple silicon" },
};
const html = (platforms: OverlayPlatform[], preferred: OverlayPlatform | null) =>
  renderToStaticMarkup(createElement(OverlayDownloadButtons, { platforms, preferred, labels }));

describe("OverlayDownloadButtons", () => {
  test("one button per configured platform, each through the download route", () => {
    const markup = html(["windows", "mac"], null);
    expect(markup).toContain('href="/api/downloads/overlay?platform=windows"');
    expect(markup).toContain('href="/api/downloads/overlay?platform=mac"');
    expect(markup).toContain("Windows 10 or 11");
    expect(html(["windows"], "mac")).not.toContain("platform=mac");
  });

  test("the visitor's own computer comes first and filled, Windows when unknown", () => {
    const first = (markup: string) => /data-platform="(\w+)" class="bc-dl bc-dl-primary"/.exec(markup)?.[1];
    expect(first(html(["windows", "mac"], "mac"))).toBe("mac");
    expect(html(["windows", "mac"], "mac").indexOf("platform=mac")).toBeLessThan(
      html(["windows", "mac"], "mac").indexOf("platform=windows"),
    );
    expect(first(html(["windows", "mac"], null))).toBe("windows");
    expect(first(html(["windows"], "mac"))).toBe("windows");
    expect(html(["windows", "mac"], null).match(/bc-dl-primary/g)).toHaveLength(1);
  });
});

describe("visitorPlatform", () => {
  test("reads Windows and Mac browsers, and nothing else", () => {
    expect(visitorPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130")).toBe("windows");
    expect(visitorPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605")).toBe("mac");
    expect(visitorPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604")).toBeNull();
    expect(visitorPlatform("Mozilla/5.0 (Linux; Android 15) Chrome/130")).toBeNull();
    expect(visitorPlatform(null)).toBeNull();
  });
});

import { describe, expect, test } from "vitest";
import { guideLinkLocale } from "@/lib/guides/link-locale";

describe("guide card links", () => {
  test("a guide in the page's own language links without a language switch (no /en/ redirect hop)", () => {
    expect(guideLinkLocale("en", "en")).toBeUndefined();
    expect(guideLinkLocale("zh-TW", "zh-TW")).toBeUndefined();
  });

  test("a guide shown in another language switches to it", () => {
    expect(guideLinkLocale("en", "zh-TW")).toBe("en");
    expect(guideLinkLocale("zh-TW", "en")).toBe("zh-TW");
  });
});

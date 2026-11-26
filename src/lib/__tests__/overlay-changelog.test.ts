import { describe, expect, it } from "vitest";
import { OVERLAY_CHANGELOG, changelogFor } from "@/lib/overlay/changelog";

const rank = (version: string) => {
  const [a, b, c] = version.split(".").map(Number);
  return a * 1e6 + b * 1e3 + c;
};

describe("overlay changelog", () => {
  it("lists each version once, newest first, with a real date", () => {
    const versions = OVERLAY_CHANGELOG.map((entry) => entry.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (let i = 1; i < OVERLAY_CHANGELOG.length; i++) {
      expect(rank(OVERLAY_CHANGELOG[i - 1].version)).toBeGreaterThan(rank(OVERLAY_CHANGELOG[i].version));
      expect(OVERLAY_CHANGELOG[i - 1].date >= OVERLAY_CHANGELOG[i].date).toBe(true);
    }
    for (const entry of OVERLAY_CHANGELOG) {
      expect(entry.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(`${entry.date}T00:00:00Z`))).toBe(false);
    }
  });

  it("has the same number of lines in every language, none empty", () => {
    for (const entry of OVERLAY_CHANGELOG) {
      const { en, "zh-TW": tw, "zh-CN": cn } = entry.items;
      expect(en.length).toBeGreaterThan(0);
      expect(tw).toHaveLength(en.length);
      expect(cn).toHaveLength(en.length);
      for (const line of [...en, ...tw, ...cn]) expect(line.trim().length).toBeGreaterThan(10);
    }
  });

  it("shows English in a language without its own text", () => {
    expect(changelogFor("de")[0].items).toEqual(OVERLAY_CHANGELOG[0].items.en);
    expect(changelogFor("zh-TW")[0].items).toEqual(OVERLAY_CHANGELOG[0].items["zh-TW"]);
  });
});

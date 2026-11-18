import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GUIDE_LANGUAGES } from "../setup/strings";
import { SHARING_STRINGS } from "./strings";

describe("sharing strings", () => {
  it("says the same things, filled, in every language", () => {
    const english = SHARING_STRINGS.en;
    for (const language of GUIDE_LANGUAGES) {
      const strings = SHARING_STRINGS[language];
      expect(Object.keys(strings), language).toEqual(Object.keys(english));
      expect(strings.sent.length, language).toBe(english.sent.length);
      expect(strings.never.length, language).toBe(english.never.length);
      const all = Object.values(strings).flat();
      expect(all.every((text) => text.trim().length > 0), language).toBe(true);
    }
  });

  it("states the daily cap collector.rs enforces: own, teammates' and wide-lane games", () => {
    const collector = readFileSync(new URL("../../src-tauri/src/collector.rs", import.meta.url), "utf-8");
    const limit = (name: string) => Number(new RegExp(`pub const ${name}: u16 = (\\d+);`).exec(collector)?.[1]);
    const cap = String(limit("DAILY_EXPORT_LIMIT") + limit("TEAMMATE_DAILY_LIMIT") + limit("WIDE_DAILY_LIMIT"));
    expect(cap).toBe("1000");
    for (const language of GUIDE_LANGUAGES) {
      expect(SHARING_STRINGS[language].how, language).toContain(cap);
    }
  });

  it("points at the tray item by the name the tray shows (tray.rs)", () => {
    for (const language of GUIDE_LANGUAGES) {
      expect(SHARING_STRINGS[language].required, language).toContain("Game sharing…");
    }
  });
});

import { describe, expect, it } from "vitest";
import { GUIDE_LANGUAGES } from "../setup/strings";
import { GAME_CARD_STRINGS, SOURCE_NAME } from "./strings";

describe("share card strings", () => {
  it("says the same things, filled, in every language", () => {
    const english = GAME_CARD_STRINGS.en;
    for (const language of GUIDE_LANGUAGES) {
      const strings = GAME_CARD_STRINGS[language];
      expect(Object.keys(strings), language).toEqual(Object.keys(english));
      expect(Object.values(strings).every((text) => text.trim().length > 0), language).toBe(true);
      expect(strings.saved, language).toContain("{path}");
    }
  });

  it("uses the owner's zh-TW words and names the source as the site does", () => {
    expect(GAME_CARD_STRINGS["zh-TW"].augments).toContain("增幅裝置");
    expect(SOURCE_NAME).toBe("ARAMKit data via wasfun.lol");
  });
});

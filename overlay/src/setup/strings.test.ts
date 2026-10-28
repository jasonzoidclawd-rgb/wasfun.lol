import { describe, expect, it } from "vitest";
import { GUIDE_LANGUAGES, pickLanguage, STRINGS, withLanguage, type GuideStrings } from "./strings";

const leaves = (strings: GuideStrings): string[] => {
  const out: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(strings);
  return out;
};

describe("guide strings", () => {
  it("has every string, filled, in every language", () => {
    const english = leaves(STRINGS.en).length;
    for (const language of GUIDE_LANGUAGES) {
      const all = leaves(STRINGS[language]);
      expect(all.length, language).toBe(english);
      expect(all.every((text) => text.trim().length > 0), language).toBe(true);
    }
  });

  it("gives every language the same number of steps, and the language marker where English has it", () => {
    for (const language of GUIDE_LANGUAGES) {
      const strings = STRINGS[language];
      expect(strings.windowMode.steps.length, language).toBe(STRINGS.en.windowMode.steps.length);
      expect(strings.clientLanguage.steps.length, language).toBe(STRINGS.en.clientLanguage.steps.length);
      expect(strings.ocr.steps.length, language).toBe(STRINGS.en.ocr.steps.length);
      expect(strings.screenRecording.steps.length, language).toBe(STRINGS.en.screenRecording.steps.length);
      expect(strings.clientLanguage.title, language).toContain("{language}");
      expect(strings.ocr.title, language).toContain("{language}");
      expect(strings.ocr.steps.join(" "), language).toContain("{language}");
      expect(strings.ocr.titleAny, language).not.toContain("{language}");
    }
  });

  it("names every card language, with no one the same as another", () => {
    for (const language of GUIDE_LANGUAGES) {
      const names = Object.values(STRINGS[language].languages);
      expect(new Set(names).size, language).toBe(names.length);
    }
  });
});

describe("pickLanguage", () => {
  it("prefers the client's language", () => {
    expect(pickLanguage("ko", "en-US")).toBe("ko");
    expect(pickLanguage("zh-TW", "ja-JP")).toBe("zh-TW");
  });

  it("falls back to the PC's language, telling Traditional from Simplified Chinese", () => {
    expect(pickLanguage(null, "zh-Hant-TW")).toBe("zh-TW");
    expect(pickLanguage(null, "zh-TW")).toBe("zh-TW");
    expect(pickLanguage(null, "zh-HK")).toBe("zh-TW");
    expect(pickLanguage(null, "zh-CN")).toBe("zh-CN");
    expect(pickLanguage(null, "zh-Hans-CN")).toBe("zh-CN");
    expect(pickLanguage(null, "ja")).toBe("ja");
    expect(pickLanguage(null, "ko-KR")).toBe("ko");
  });

  it("falls back to English for anything else", () => {
    expect(pickLanguage(null, "de-DE")).toBe("en");
    expect(pickLanguage("de", "")).toBe("en");
  });
});

describe("withLanguage", () => {
  it("fills every marker", () => {
    expect(withLanguage("Add {language}, then {language}", "Korean")).toBe("Add Korean, then Korean");
  });
});

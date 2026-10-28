import { describe, expect, it } from "vitest";
import {
  GUIDE_LANGUAGES,
  languageLabel,
  NATIVE_LANGUAGE_NAMES,
  pickLanguage,
  STRINGS,
  withLanguage,
  withLanguages,
  type GuideStrings,
} from "./strings";

const leaves = (strings: GuideStrings): string[] => {
  const out: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  // The language names are listed where a block spells them out; the rest come from the browser.
  walk({ ...strings, languages: undefined });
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

  it("names every card language in every guide language, with no one the same as another", () => {
    for (const guide of GUIDE_LANGUAGES) {
      const names = GUIDE_LANGUAGES.map((code) => languageLabel(guide, code));
      expect(names.every((name) => name && name.trim().length > 0), guide).toBe(true);
      expect(new Set(names).size, guide).toBe(names.length);
    }
  });

  it("spells out the language names it has in its own words", () => {
    expect(languageLabel("zh-TW", "ja")).toBe("日文");
    expect(languageLabel("en", "ko")).toBe("Korean");
    expect(languageLabel("de", "ru")).toBe("Russisch");
    expect(languageLabel("de", "pt-BR")).toBe("Portugiesisch (Brasilien)");
    expect(languageLabel("tr", "vi")).toBe("Vietnamca");
    expect(languageLabel("en", "it")).toBeNull();
    expect(languageLabel("en", null)).toBeNull();
  });

  it("lists the languages the card names are read in", () => {
    for (const language of GUIDE_LANGUAGES) {
      expect(STRINGS[language].clientLanguage.why, language).toContain("{languages}");
      expect(STRINGS[language].clientLanguage.why, language).toContain("13");
    }
    expect(NATIVE_LANGUAGE_NAMES.split(", ")).toHaveLength(13);
    expect(withLanguages(STRINGS.de.clientLanguage.why)).toBe(
      `Augment-Namen werden in 13 Sprachen erkannt: ${NATIVE_LANGUAGE_NAMES}.`,
    );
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

  it("speaks the other languages the client or the PC is set to", () => {
    expect(pickLanguage("de", "en-US")).toBe("de");
    expect(pickLanguage("pt-BR", "")).toBe("pt-BR");
    expect(pickLanguage(null, "de-DE")).toBe("de");
    expect(pickLanguage(null, "pt-PT")).toBe("pt-BR");
    expect(pickLanguage(null, "vi-VN")).toBe("vi");
    expect(pickLanguage(null, "pl")).toBe("pl");
  });

  it("falls back to English for anything else", () => {
    expect(pickLanguage(null, "it-IT")).toBe("en");
    expect(pickLanguage(null, "")).toBe("en");
    expect(pickLanguage("it", "")).toBe("en");
  });
});

describe("withLanguage", () => {
  it("fills every marker", () => {
    expect(withLanguage("Add {language}, then {language}", "Korean")).toBe("Add Korean, then Korean");
  });
});
